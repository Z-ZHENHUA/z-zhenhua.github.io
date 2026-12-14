// 出方案：分两层。
//   1. layoutPlan(garments, spec, frame, seam)：只管排料和组装方案。给定卡片、排法、衣服顺序和逐块改动，
//      算出每块布从衣服上哪里裁；放不下时返回结构化原因（哪件衣服、哪块布、需要多大、还剩多大）。
//   2. mockPolyPlan(garments, variant, frame, seam, styleId)：规则版，按打分挑卡片，调用 layoutPlan。
// 接入模型后，「选卡片、填参数、分配衣服」交给 Agent，「从哪里裁」仍由程序算。

import { TEMPLATES, TEMPLATE_BY_ID } from "./templates.js";
import { STYLE_BY_ID } from "./styles.js?v=2";
import { cutPolygon, appliqueOutline } from "./lib/geometry.js";
import { SHAPES } from "./lib/cut.js";
import { presetsOf } from "./lib/variants.js";

const CELL = 0.5; // 占用网格，cm

function bb(poly) {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys), maxX = Math.max(...xs), maxY = Math.max(...ys);
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function centroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    const f = x0 * y1 - x1 * y0; a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  return [cx / (3 * a), cy / (3 * a)];
}
// 多边形碰到的网格格子（相对多边形自身坐标）。格子中心离多边形不到半条对角线就算碰到，
// 这样尖角、细边擦过的格子也不会漏掉，保证裁片之间不重叠
function segDist([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function cellsOf(poly) {
  const b = bb(poly), cells = [], R = CELL * 0.72;
  for (let x = Math.floor(b.minX / CELL) - 1; x <= Math.ceil(b.maxX / CELL) + 1; x++)
    for (let y = Math.floor(b.minY / CELL) - 1; y <= Math.ceil(b.maxY / CELL) + 1; y++) {
      const c = [(x + 0.5) * CELL, (y + 0.5) * CELL];
      if (inside(c, poly) || poly.some((p, i) => segDist(c, p, poly[(i + 1) % poly.length]) < R)) cells.push([x, y]);
    }
  return cells;
}
const r1 = (v) => Math.round(v * 10) / 10;

// 占用网格里最大的空矩形（cm），放不下时用来告诉对方「剩下的地方最大只有这么大」
function maxFreeRect(occ, cols, rows) {
  const h = new Int32Array(cols), st = [];
  let best = { w: 0, h: 0, area: 0 };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) h[x] = occ[y * cols + x] ? 0 : h[x] + 1;
    for (let x = 0; x <= cols; x++) {
      const cur = x < cols ? h[x] : 0;
      let start = x;
      while (st.length && st[st.length - 1].h >= cur) {
        const top = st.pop();
        const width = x - top.i, height = top.h;
        if (width * height > best.area) best = { w: width * CELL, h: height * CELL, area: width * height };
        start = top.i;
      }
      if (cur > 0) st.push({ i: start, h: cur });
    }
  }
  return best.area ? { w: r1(best.w), h: r1(best.h) } : null;
}

// 在一件衣服的可用区域里放下一组「裁片轮廓」，返回每个的平移量；放不下返回 null
// blocked：一开始就占掉的区域（要避开的印花），[{x,y,w,h}]
function placeAll(items, u, blocked = []) {
  const r = placeAllDetailed(items, u, blocked);
  return r.pos || null;
}
// 和 placeAll 一样排，但放不下时带回原因：这块布需要多大、这件衣服能裁多大、剩下最大的空位多大
function placeAllDetailed(items, u, blocked = []) {
  const cols = Math.ceil(u.w / CELL), rows = Math.ceil(u.h / CELL);
  const occ = new Uint8Array(cols * rows);
  for (const r of blocked)
    for (let X = Math.max(0, Math.floor(r.x / CELL)); X < Math.min(cols, Math.ceil((r.x + r.w) / CELL)); X++)
      for (let Y = Math.max(0, Math.floor(r.y / CELL)); Y < Math.min(rows, Math.ceil((r.y + r.h) / CELL)); Y++) occ[Y * cols + X] = 1;
  const result = [];
  for (const it of items) {
    // it.shape：裁片轮廓（以「平移量 = 0」时的坐标）；it.pref：希望的平移量；it.fixed：必须放在 pref
    const b = bb(it.shape), cells = cellsOf(it.shape);
    const lo = [-b.minX, -b.minY], hi = [u.w - b.maxX, u.h - b.maxY];
    const need = { w: r1(b.w), h: r1(b.h) }, avail = { w: r1(u.w), h: r1(u.h) };
    if (hi[0] < lo[0] - 1e-6 || hi[1] < lo[1] - 1e-6) return { fail: { kind: "too-big", need, avail, item: it } };
    const clampP = (v, i) => Math.min(Math.max(v, lo[i]), hi[i]);
    // 平移量取网格的整数倍，栅格位置和实际位置才对得上
    const g0 = [Math.ceil((lo[0] - 1e-6) / CELL) * CELL, Math.ceil((lo[1] - 1e-6) / CELL) * CELL];
    if (g0[0] > hi[0] + 1e-6 || g0[1] > hi[1] + 1e-6) return { fail: { kind: "too-big", need, avail, item: it } };
    const snapP = (v, i) => Math.min(Math.max(Math.round(v / CELL) * CELL, g0[i]), Math.floor((hi[i] + 1e-6) / CELL) * CELL);
    const pref = [snapP(clampP(it.pref[0], 0), 0), snapP(clampP(it.pref[1], 1), 1)];
    const cands = [];
    if (it.fixed) cands.push(pref);
    else {
      for (let x = g0[0]; x <= hi[0] + 1e-6; x += CELL) for (let y = g0[1]; y <= hi[1] + 1e-6; y += CELL) cands.push([x, y]);
      cands.sort((a, c) => Math.hypot(a[0] - pref[0], a[1] - pref[1]) - Math.hypot(c[0] - pref[0], c[1] - pref[1]));
    }
    let ok = null;
    for (const [ox, oy] of cands) {
      const sx = Math.round(ox / CELL), sy = Math.round(oy / CELL);
      let free = true;
      for (const [cx, cy] of cells) {
        const X = cx + sx, Y = cy + sy;
        if (X < 0 || Y < 0 || X >= cols || Y >= rows) continue; // 边界由 lo/hi 保证
        if (occ[Y * cols + X]) { free = false; break; }
      }
      if (free) { ok = [ox, oy]; for (const [cx, cy] of cells) { const X = cx + sx, Y = cy + sy; if (X >= 0 && Y >= 0 && X < cols && Y < rows) occ[Y * cols + X] = 1; } break; }
    }
    if (!ok) {
      let free = 0;
      for (let i = 0; i < occ.length; i++) if (!occ[i]) free++;
      return { fail: { kind: "no-room", need, avail, maxFreeCm: maxFreeRect(occ, cols, rows), freeAreaCm2: Math.round(free * CELL * CELL), item: it } };
    }
    result.push(ok);
  }
  return { pos: result };
}

const has = (g, words) => words.some(w => (g.pattern || "").includes(w));

// 给模板打分：模拟大模型「看衣服选构图」
function rankCombos(garments, styleId, seed, seen = []) {
  const n = garments.length;
  const focus = garments.some(g => g.focusCm);
  const striped = garments.some(g => has(g, ["条纹", "格子"]));
  const combos = [];
  for (const t of TEMPLATES) {
    if (t.style !== styleId || !t.counts.includes(n)) continue;
    if (t.needsFocus && !focus) continue;
    let score = 0;
    if (focus && ["bands-window", "log-cabin", "diagonal-badge", "mondrian", "gift", "diamond", "whole"].includes(t.id)) score += 2;
    if (striped && ["stripes", "pinwheel", "sunrise", "spotlight", "gift"].includes(t.id)) score += 1.5;
    if (n === 4 && ["log-cabin", "pinwheel", "mondrian", "spotlight"].includes(t.id)) score += 1;
    if (n === 2 && ["diagonal-badge", "stripes", "diamond"].includes(t.id)) score += 1;
    // 这位用户以前见过的卡片往后排
    const old = seen.filter(id => id === t.id).length;
    presetsOf(t, seed).forEach((p, k) => combos.push({ t, p, k, score: score + (focus && p.app ? 1.5 : 0) - k * 0.1 - old * 2 }));
  }
  // 同分时让不同模板交替出现，「换一个」更有变化
  combos.sort((a, b) => b.score - a.score || a.k - b.k);
  return combos;
}

function describe(t, order, n, usedApplique) {
  const name = (g) => `${g.color || ""}${g.type || "衣服"}`;
  const f = order[0];
  let why = "";
  if (t.id === "whole") why = `${name(f)}的${f.pattern || "图案"}放在画面中间。`;
  else if (usedApplique) why = `${name(f)}的${f.pattern || "主图案"}剪下来做贴布，其他衣服做底。`;
  else if (["log-cabin", "mondrian"].includes(t.id) && f.focusCm) why = `${name(f)}的${f.pattern || "主图案"}放在最显眼的那块，其他衣服围着它。`;
  else why = `${order.map(name).join("、")}轮流排开，靠颜色反差出效果。`;
  return why;
}

const gName = (g) => `${g.color || ""}${g.type || "衣服"}`;
const isFocusRole = (role) => role === "focal" || (typeof role === "string" && role[0] === "f");
const SIMPLE_SHAPES = ["rect", "circle", "rounded"];
// 剪形本来的宽高比（宽 / 高）。没写的按 1。叶子这类细长的形状撑成正方形就认不出来了
const ASPECT = { leaf: 0.42, seaweed: 0.5, halfdisc: 2, wave: 2.1, cross: 1 };
const sized = (shape, size) => { const k = ASPECT[shape] ?? 1; return k >= 1 ? [r1(size), r1(size / k)] : [r1(size * k), r1(size)]; };

// 逐块改动（mods）怎么写：
//   { piece: "A", garmentId: "g2" }                     某块底布换一件衣服
//   { applique: "P1", garmentId?: "g2", shape?: "star" | "rect" | "circle" | "rounded",
//     scale?: 0.8, dx?: 2, dy?: -3, remove?: true }    某块贴布换衣服、换形状、缩放、挪位置、去掉
//   { add: "leaf", garmentId: "g2", x: 28, y: 14, size: 10, angle: 30 }   新加一块贴布：形状、来自哪件、中心位置、大小（cm）
function applyMods(pieces, apps, mods, garments) {
  const ids = new Set(garments.map(g => g.id));
  for (const m of mods) {
    if (!m || typeof m !== "object") return "改动不是对象";
    if (m.piece) {
      const pc = pieces.find(x => x.id === m.piece);
      if (!pc) return `没有 ${m.piece} 这块底布`;
      if (!ids.has(m.garmentId)) return `没有 ${m.garmentId} 这件衣服`;
      pc.garmentId = m.garmentId;
      continue;
    }
    if (m.add) {
      if (!ids.has(m.garmentId)) return `没有 ${m.garmentId} 这件衣服`;
      if (!SHAPES[m.add] && !SIMPLE_SHAPES.includes(m.add)) return `不认识的贴布形状 ${m.add}`;
      const size = Number(m.size ?? 9), x = Number(m.x ?? 20), y = Number(m.y ?? 25);
      if (!(size >= 4 && size <= 24)) return "新加的贴布大小要在 4～24 cm 之间";
      if (x - size / 2 < 0.5 || x + size / 2 > 39.5 || y - size / 2 < 0.5 || y + size / 2 > 49.5) return "新加的贴布会超出画面（画面宽 40、高 50 cm，x 和 y 是贴布中心）";
      const no = Math.max(0, ...apps.map(a => +a.id.slice(1) || 0)) + 1;
      apps.push({ id: `P${no}`, garmentId: m.garmentId, shape: SHAPES[m.add] ? "poly" : m.add, center: [r1(x), r1(y)], w: sized(m.add, size)[0], h: sized(m.add, size)[1], ...((m.angle ?? (m.add === "leaf" ? 32 : 0)) ? { angle: Number(m.angle ?? 32) } : {}), ...(SHAPES[m.add] ? { points: SHAPES[m.add] } : {}), src: [0, 0], role: null });
      continue;
    }
    if (m.applique) {
      const a = apps.find(x => x.id === m.applique);
      if (!a) return `没有 ${m.applique} 这块贴布`;
      if (m.remove) { apps.splice(apps.indexOf(a), 1); continue; }
      if (m.garmentId != null) {
        if (!ids.has(m.garmentId)) return `没有 ${m.garmentId} 这件衣服`;
        a.garmentId = m.garmentId;
      }
      if (m.shape != null) {
        if (SHAPES[m.shape]) { a.shape = "poly"; a.points = SHAPES[m.shape]; [a.w, a.h] = sized(m.shape, Math.max(a.w, a.h)); if (m.shape === "leaf" && !a.angle) a.angle = 32; }
        else if (SIMPLE_SHAPES.includes(m.shape)) { a.shape = m.shape; delete a.points; }
        else return `不认识的贴布形状 ${m.shape}`;
      }
      if (m.scale != null) {
        if (!(m.scale > 0)) return "缩放倍数要大于 0";
        a.w = r1(a.w * m.scale); a.h = r1(a.h * m.scale);
      }
      if (m.dx != null || m.dy != null) a.center = [r1(a.center[0] + (m.dx || 0)), r1(a.center[1] + (m.dy || 0))];
      if (a.shape === "circle") a.h = a.w; // 圆形必须宽高相等
      continue;
    }
    return "改动要写 piece（底布）、applique（贴布）或 add（新加贴布）";
  }
  return null;
}

// 只管排料和组装方案：给定卡片、排法、衣服顺序和逐块改动，返回方案或结构化的不通过原因。
// garments：[{ id, usableRegionCm, avoidCm, focusCm, pattern, color, type, isPants }]
// spec：{ styleId, templateId, presetIndex, seed, order: [衣服 id], mods: [...] }
// seed：这一次出方案用的变体编号（lib/variants.js）；没有就只用卡片自带的排法
// 返回 { ok: true, plan } 或 { ok: false, reason }
// reason：{ kind, message, garmentId, garmentIndex, garmentName, pieceId, pieceKind, needCm, availCm, maxFreeCm, freeAreaCm2 }
export function layoutPlan(garments, spec, frame, seam = 1) {
  const n = garments.length;
  const fail = (reason) => ({ ok: false, reason: { message: "", ...reason } });
  const styleId = spec?.styleId || "classic";
  const style = STYLE_BY_ID[styleId];
  if (!style) return fail({ kind: "bad-style", message: `没有「${styleId}」这个方向` });
  const t = TEMPLATE_BY_ID[spec?.templateId];
  if (!t) return fail({ kind: "bad-card", message: `没有「${spec?.templateId}」这张构图卡片` });
  if (t.style !== styleId) return fail({ kind: "card-style", message: `「${t.name}」不属于「${style.name}」方向` });
  if (!t.counts.includes(n)) return fail({ kind: "card-count", message: `「${t.name}」只适合 ${t.counts.join("、")} 件衣服，现在是 ${n} 件` });

  const byId = new Map(garments.map(g => [g.id, g]));
  const orderIds = Array.isArray(spec.order) && spec.order.length ? spec.order : style.order(garments).map(g => g.id);
  const order = orderIds.map(id => byId.get(id));
  if (order.some(g => !g) || new Set(orderIds).size !== n || order.length !== n) {
    return fail({ kind: "bad-order", message: `衣服顺序要正好是这 ${n} 件衣服各一次` });
  }
  const focusList = order.filter(g => g.focusCm);
  if (t.needsFocus && !focusList.length) return fail({ kind: "card-needs-focus", message: `「${t.name}」需要至少一件有印花、字母或口袋的衣服` });

  const k = spec.presetIndex ?? 0;
  const P = presetsOf(t, spec.seed);
  const p = P[k];
  if (!p) return fail({ kind: "bad-preset", message: `「${t.name}」只有 ${P.length} 种排法（序号 0～${P.length - 1}）` });

  const hasFocus = styleId === "classic" ? !!order[0].focusCm : focusList.length > 0;
  const { regions, appliques } = t.build(p, n, hasFocus, { focusCount: focusList.length });
  // role：数字按排序轮换；"focal" 是有主图案的那件；"f0"、"f1"… 是第几件有主图案的衣服（没有就不贴）
  const gOf = (role) => {
    if (role === "focal") return styleId === "classic" ? order[0] : focusList[0];
    if (typeof role === "string" && role[0] === "f") return focusList[+role.slice(1)];
    return order[role % n];
  };

  const pieces = regions.map((r, i) => ({ id: String.fromCharCode(65 + i), garmentId: gOf(r.role).id, polygon: r.poly, role: r.role, offset: { x: 0, y: 0 } }));
  const apps = appliques.filter(a => gOf(a.role)).map((a, i) => ({
    id: `P${i + 1}`, garmentId: gOf(a.role).id, shape: a.shape, center: a.center, w: a.w, h: a.h,
    ...(a.angle ? { angle: a.angle } : {}), ...(a.points ? { points: a.points } : {}),
    src: [0, 0], role: a.role,
  }));

  const modWhy = applyMods(pieces, apps, spec.mods || [], garments);
  if (modWhy) return fail({ kind: "bad-mod", message: modWhy });

  const used = new Set([...pieces.map(x => x.garmentId), ...apps.map(x => x.garmentId)]);
  if (used.size < n) {
    const unused = garments.filter(g => !used.has(g.id));
    return fail({
      kind: "unused",
      message: `${unused.map(gName).join("、")}没用上：这张卡片里没有它的位置，可以换一张卡片或调衣服顺序`,
      garmentId: unused[0]?.id, garmentIndex: garments.indexOf(unused[0]) + 1, garmentName: unused[0] ? gName(unused[0]) : null,
    });
  }

  for (const g of garments) {
    const u = g.usableRegionCm;
    const items = [];
    // 贴布：主图案贴布固定在图案位置
    for (const a of apps.filter(a => a.garmentId === g.id)) {
      const fixed = isFocusRole(a.role) && !!g.focusCm;
      const src = fixed ? [g.focusCm.x, g.focusCm.y] : [0, 0]; // 不是主图案的，从角上开始排，少把布切碎
      const outline = appliqueOutline({ ...a, center: [0, 0] });
      items.push({ ref: a, kind: "app", id: a.id, shape: outline, pref: src, fixed });
    }
    // 底布：主图案那块让图案落在这块的中心；其他块从中间开始找
    const ps = pieces.filter(x => x.garmentId === g.id).sort((a, b) => (b.role === "focal") - (a.role === "focal") || bb(b.polygon).w * bb(b.polygon).h - bb(a.polygon).w * bb(a.polygon).h);
    for (const pc of ps) {
      const pb = bb(pc.polygon);
      const cut = cutPolygon(pc, frame, seam).map(([x, y]) => [x - pb.minX, y - pb.minY]);
      let pref = [0, 0]; // 从左上角开始找位置（先放中间会把剩下的布切碎）
      const focalHere = pc.role === "focal" && g.focusCm && !apps.some(a => a.garmentId === g.id && a.role === "focal");
      if (focalHere) { const c = centroid(pc.polygon); pref = [g.focusCm.x - (c[0] - pb.minX), g.focusCm.y - (c[1] - pb.minY)]; }
      items.push({ ref: pc, kind: "piece", id: pc.id, shape: cut, pref });
    }
    // 要避开印花的方向：把主图案周围 18×18 cm 先占掉（主图案本身做贴布的除外）
    const usesFocus = apps.some(a => a.garmentId === g.id && isFocusRole(a.role));
    const blocked = [...(g.avoidCm || []), ...(style.avoidPrint && g.focusCm && !usesFocus ? [{ x: g.focusCm.x - 9, y: g.focusCm.y - 9, w: 18, h: 18 }] : [])]; // avoidCm：裤子两腿中间的空档、口袋
    const placed = placeAllDetailed(items, u, blocked);
    if (!placed.pos) {
      const f = placed.fail, it = f.item;
      const where = `衣服 ${garments.indexOf(g) + 1}（${gName(g)}）`;
      const what = `${it.kind === "app" ? "贴布" : "底布"} ${it.id}`;
      return fail({
        kind: f.kind,
        garmentId: g.id, garmentIndex: garments.indexOf(g) + 1, garmentName: gName(g),
        pieceId: it.id, pieceKind: it.kind === "app" ? "贴布" : "底布",
        needCm: f.need, availCm: f.avail, maxFreeCm: f.maxFreeCm ?? null, freeAreaCm2: f.freeAreaCm2 ?? null,
        message: f.kind === "too-big"
          ? `${where}放不下${what}：需要 ${f.need.w}×${f.need.h} cm，这件衣服最多只能裁 ${f.avail.w}×${f.avail.h} cm`
          : `${where}放不下${what}：需要 ${f.need.w}×${f.need.h} cm，这件衣服能裁 ${f.avail.w}×${f.avail.h} cm，`
            + (f.maxFreeCm ? `剩下的地方最大只有 ${f.maxFreeCm.w}×${f.maxFreeCm.h} cm` : `剩下的地方约 ${f.freeAreaCm2} cm²`),
      });
    }
    placed.pos.forEach(([ox, oy], i) => {
      const it = items[i];
      // 不取整：取整可能把贴在边上的裁片推出可裁区域
      if (it.kind === "app") it.ref.src = [ox, oy];
      else it.ref.offset = { x: ox, y: oy };
    });
  }

  return {
    ok: true,
    plan: {
      style: { id: style.id, name: style.name, from: style.from },
      template: { id: t.id, name: t.name, difficulty: t.difficulty, desc: t.desc, steps: t.steps },
      composition: `「${t.name}」：${t.desc}`,
      reason: styleId === "classic" ? describe(t, order, n, apps.some(a => a.role === "focal")) : style.reason(t, order),
      pieces: pieces.map(({ role, ...x }) => x),
      appliques: apps.map(({ role, ...x }) => x),
    },
  };
}

// garments：[{ id, usableRegionCm, avoidCm, focusCm, pattern, color, type }]
// styleId：用户选的方向（styles.js）。模型只在这个方向的构图卡片里选
export function mockPolyPlan(garments, variant, frame, seam = 1, styleId = "classic", opts = {}) {
  const n = garments.length;
  const style = STYLE_BY_ID[styleId];
  const combos = rankCombos(garments, styleId, opts.seed, opts.seen);
  const order = style.order(garments);
  const tried = [];
  if (!combos.length) return { error: true, tried: [`「${style.name}」没有适合 ${n} 件衣服的构图`] };
  for (let attempt = 0; attempt < combos.length; attempt++) {
    const idx = (variant + attempt) % combos.length;
    const { t, k } = combos[idx];
    const r = layoutPlan(garments, { styleId, templateId: t.id, presetIndex: k, seed: opts.seed, order: order.map(g => g.id) }, frame, seam);
    if (!r.ok) {
      tried.push(r.reason.kind === "unused" ? `${t.name}：有衣服没用上` : `${t.name}：衣服 ${r.reason.garmentIndex} 的布不够`);
      continue;
    }
    return { ...r.plan, layoutIndex: idx, layoutCount: combos.length, tried };
  }
  return { error: true, tried };
}
