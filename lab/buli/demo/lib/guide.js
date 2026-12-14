// 制作步骤：按方案的几何真算出「先做什么、后做什么」（12-10 ZH：不能每步都只放一张成品挂画）。
// 顺序：准备 → 打印并剪纸样 → 一件一件裁衣服 → 一轮一轮拼底布 → 烫贴布 → 绷框（先中点、再往角、最后折角）→ 挂上墙。
//
// 拼底布的顺序怎么来：拼布只能缝直线，所以把整块底布当成「最后一刀切开的两半」往下拆——
// 找一条直线，让所有布块都完整地落在它的一边（直线 = 某块布的一条边所在的线），两边各自再拆，直到只剩单块。
// 缝的时候倒过来：先缝最底层的两两相邻，再把小块缝成大块，最后一条缝就是第一刀那条线。
// 同一层的缝放进同一步（「这一轮」），每一轮都画出这一轮要缝的线。
// 有的构图拆不开（风车那种互相咬住的），就退回「从最大的一块开始，每次加一块和它共用边最长的」。
import { bbox, polygonArea, appliqueOutline } from "./geometry.js";

const EPS = 0.05; // cm

// ---------- 几何小工具 ----------
function edgesOf(poly) { return poly.map((p, i) => [p, poly[(i + 1) % poly.length]]); }
function lineOf([a, b]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  const nx = -dy / L, ny = dx / L;
  // 规范化方向，让同一条线只有一种写法
  const s = (nx < -1e-9 || (Math.abs(nx) < 1e-9 && ny < 0)) ? -1 : 1;
  return { nx: nx * s, ny: ny * s, c: (nx * a[0] + ny * a[1]) * s };
}
const distTo = (L, p) => L.nx * p[0] + L.ny * p[1] - L.c;
const onLine = (L, [a, b]) => Math.abs(distTo(L, a)) < EPS && Math.abs(distTo(L, b)) < EPS;
const tOf = (L, p) => -L.ny * p[0] + L.nx * p[1];             // 沿线方向的坐标
const ptAt = (L, t) => [L.nx * L.c - L.ny * t, L.ny * L.c + L.nx * t];

// 两组布块之间共用的缝：两边各取落在同一条线上的边，求重叠的那段
export function sharedSeams(A, B) {
  const out = [];
  for (const pa of A) for (const ea of edgesOf(pa.polygon)) {
    const L = lineOf(ea);
    const ta = [tOf(L, ea[0]), tOf(L, ea[1])].sort((x, y) => x - y);
    for (const pb of B) for (const eb of edgesOf(pb.polygon)) {
      if (!onLine(L, eb)) continue;
      const tb = [tOf(L, eb[0]), tOf(L, eb[1])].sort((x, y) => x - y);
      const lo = Math.max(ta[0], tb[0]), hi = Math.min(ta[1], tb[1]);
      if (hi - lo > EPS) out.push([ptAt(L, lo), ptAt(L, hi)]);
    }
  }
  return mergeSegs(out);
}
// 同一条线上首尾相接的小段合成一段，图上画出来是一整条缝
function mergeSegs(segs) {
  const groups = [];
  for (const s of segs) {
    const L = lineOf(s);
    let g = groups.find(x => Math.abs(x.L.nx - L.nx) < 1e-6 && Math.abs(x.L.ny - L.ny) < 1e-6 && Math.abs(x.L.c - L.c) < EPS);
    if (!g) groups.push(g = { L, iv: [] });
    g.iv.push([tOf(g.L, s[0]), tOf(g.L, s[1])].sort((a, b) => a - b));
  }
  const res = [];
  for (const g of groups) {
    g.iv.sort((a, b) => a[0] - b[0]);
    let cur = null;
    for (const iv of g.iv) {
      if (cur && iv[0] <= cur[1] + EPS) cur[1] = Math.max(cur[1], iv[1]);
      else { if (cur) res.push(cur.map(t => ptAt(g.L, t))); cur = [...iv]; }
    }
    if (cur) res.push(cur.map(t => ptAt(g.L, t)));
  }
  return res;
}

// ---------- 拆成一棵「怎么缝」的树 ----------
function sideOf(piece, L) {
  let pos = false, neg = false;
  for (const p of piece.polygon) { const d = distTo(L, p); if (d > EPS) pos = true; else if (d < -EPS) neg = true; }
  return pos && neg ? 0 : pos ? 1 : -1;
}
function split(group) {
  if (group.length === 1) return { leaf: group[0], h: 0 };
  const seen = new Set(); let best = null;
  for (const p of group) for (const e of edgesOf(p.polygon)) {
    const L = lineOf(e), key = `${L.nx.toFixed(4)},${L.ny.toFixed(4)},${L.c.toFixed(2)}`;
    if (seen.has(key)) continue; seen.add(key);
    const A = [], B = []; let ok = true;
    for (const q of group) { const s = sideOf(q, L); if (!s) { ok = false; break; } (s > 0 ? A : B).push(q); }
    if (!ok || !A.length || !B.length) continue;
    const score = Math.max(A.length, B.length) * 1000 - sharedSeams(A, B).reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
    if (!best || score < best.score) best = { A, B, score };
  }
  if (!best) return greedy(group);
  const a = split(best.A), b = split(best.B);
  return { a, b, h: Math.max(a.h, b.h) + 1 };
}
// 拆不开的一组：从最大的一块开始，每次加一块和已经缝好的部分共用边最长的
function greedy(group) {
  const rest = [...group].sort((x, y) => polygonArea(y.polygon) - polygonArea(x.polygon));
  let node = { leaf: rest.shift(), h: 0 };
  const members = (n) => n.leaf ? [n.leaf] : [...members(n.a), ...members(n.b)];
  while (rest.length) {
    const cur = members(node);
    const len = (p) => sharedSeams(cur, [p]).reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
    rest.sort((x, y) => len(y) - len(x));
    const p = rest.shift();
    node = { a: node, b: { leaf: p, h: 0 }, h: node.h + 1, hard: true };
  }
  return node;
}
const ids = (n) => n.leaf ? [n.leaf.id] : [...ids(n.a), ...ids(n.b)];
const pcs = (n) => n.leaf ? [n.leaf] : [...pcs(n.a), ...pcs(n.b)];

// 拼底布的几轮：每轮是一组「把这两块缝起来」
export function sewRounds(pieces) {
  if (pieces.length < 2) return [];
  const tree = split(pieces);
  const rounds = [];
  const walk = (n) => {
    if (n.leaf) return;
    walk(n.a); walk(n.b);
    let A = ids(n.a).sort(), B = ids(n.b).sort();
    if (B[0] < A[0]) [A, B] = [B, A]; // 「A 和 B」比「B 和 A」好读
    (rounds[n.h - 1] ||= []).push({ a: A, b: B, seams: sharedSeams(pcs(n.a), pcs(n.b)), hard: !!n.hard });
  };
  walk(tree);
  return rounds.filter(Boolean);
}

// 一组布块怎么叫：单块就叫编号，几块缝好的叫「A+B」，太多就说几块
export function groupName(list) {
  if (list.length === 1) return list[0];
  if (list.length <= 4) return list.join("+");
  return `拼好的 ${list.length} 块`;
}

// ---------- 整套步骤 ----------
export function buildGuide(plan, garments, frame, seam = 1) {
  const steps = [];
  const apps = plan.appliques || [];
  steps.push({ kind: "prep", phase: "准备", title: "把东西备齐",
    items: ["衣服洗净晾干，熨平褶皱，裁起来才准。", "腾出一张宽敞平整的桌面。"] });
  steps.push({ kind: "paper", phase: "准备", title: "打印纸样，剪下来",
    items: ["打印选「实际大小」（100%），别选自动缩放。", "先量左下角的校准线，9.8～10.2 cm 就算准。", "沿最外圈实线剪下来，编号留着别剪掉。"] });

  let cutN = 0;
  garments.forEach((g, gi) => {
    const mineP = plan.pieces.filter(p => p.garmentId === g.id).sort((a, b) => polygonArea(b.polygon) - polygonArea(a.polygon));
    const mineA = apps.filter(a => a.garmentId === g.id);
    if (!mineP.length && !mineA.length) return;
    const order = [...mineP.map(p => p.id), ...mineA.map(a => a.id)];
    const items = ["衣服正面朝上铺平，照图放好纸样，用珠针别住。"];
    if (mineA.length) {
      items.push(`${mineP.length ? `${mineA.map(a => a.id).join("、")} 是贴布` : "这件都是贴布"}：先在那块布背面烫上双面热熔衬，衬纸先别撕。`);
      items.push("沿外圈实线剪，只剪最上面一层；纸样留着认编号。");
    } else items.push(mineP.length > 1 ? `沿外圈实线剪，只剪最上面一层，先剪最大的 ${mineP[0].id}。` : "沿外圈实线剪，只剪最上面一层，别把背面一起剪透。", "纸样先别取，留着认编号。");
    cutN++; // 没用到的衣服跳过，序号仍然连着
    steps.push({ kind: "cut", phase: "裁剪", title: `裁第 ${cutN} 件：${g.name || `衣服 ${gi + 1}`}`, items, cut: g.id, order });
  });

  const rounds = sewRounds(plan.pieces);
  const sewn = [];
  rounds.forEach((r, ri) => {
    const last = ri === rounds.length - 1;
    const items = [`${r.map(j => `${groupName(j.a)} 接 ${groupName(j.b)}`).join("、").replaceAll("块 接", "块接")}。`, `两块布正面朝里叠齐，别好珠针，沿虚线（离边 ${seam} cm）缝直线。`];
    if (r.some(j => j.hard)) items.push("缝到拐角先把针扎在布里，转个方向再接着缝。");
    items.push(last ? "翻到背面，把接缝多出的布向两边摊开熨平，整片底布就拼好了。" : "翻到背面，把接缝多出的布向两边摊开熨平。");
    r.forEach(j => sewn.push(...j.a, ...j.b));
    steps.push({ kind: "sew", phase: "拼底布", title: rounds.length === 1 ? "把底布缝起来" : `拼底布 · 第 ${ri + 1} 轮`,
      items, joins: r, done: [...new Set(sewn)], round: ri + 1, rounds: rounds.length });
  });

  if (apps.length) {
    const ord = [...apps].sort((a, b) => b.w * b.h - a.w * a.h);
    steps.push({ kind: "app", phase: "贴布", title: "把贴布烫上去", order: ord.map(a => a.id),
      items: [
        `底布正面朝上铺平，照图摆贴布${ord.length > 1 ? `，先定最大的 ${ord[0].id}` : ""}。`,
        "撕掉贴布背面的衬纸，胶面朝下放稳，熨斗压住 10～15 秒，别来回推。",
        "等完全凉透，沿贴布边缘缝一圈，好看又不脱线。",
      ] });
  }

  steps.push({ kind: "frame", stage: "center", phase: "绷框", title: "先钉四条边的中点",
    items: [`画布正面朝下铺平，内框居中压上去，四边各留 ${frame.depth} cm 包边。`, "把布边翻到木框侧面，轻轻拉紧。", "按 1、2、3、4 的顺序在四个中点各钉一颗；用胶就先粘这四处。"] });
  steps.push({ kind: "frame", stage: "out", phase: "绷框", title: "从中点往四个角钉",
    items: ["从中点往两边，每隔 4～5 cm 钉一颗。", "四条边轮流钉，布才不会歪。", "离角 5 cm 停下。"] });
  steps.push({ kind: "frame", stage: "corner", phase: "绷框", title: "把四个角折好",
    items: ["角上多出的布先往里折成三角，再像包礼物一样折平。", "按紧压平，在侧面钉牢。", "翻到正面看一眼，哪里松了就起钉拉紧重钉。"] });
  steps.push({ kind: "hang", phase: "完成", title: "挂上墙", items: ["框背后装个挂钩，或者直接挂在钉子上。这面墙从此有一块是你的旧衣服。"] });
  return steps;
}
