// 效果图：按方案把每块布在照片上的区域取出来，拼到 40×50 cm 的画面里。
// 布块本身是照片（真实材料）。接缝是一道浅浅的凹痕，贴布有厚度、有投影、边上一圈手缝线，
// 编号圆点用这件衣服的颜色。
// 和裁剪模板用同一份方案，所以两者一定对得上。
import { bbox, appliqueOutline } from "./lib/geometry.js";

const S_PX = 15; // 每 cm 多少像素
const INK = "#1E1B18";

function pathPoly(ctx, poly, fx, fy) {
  ctx.beginPath();
  poly.forEach(([x, y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, fx + x * S_PX, fy + y * S_PX));
  ctx.closePath();
}
function centroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    const f = x0 * y1 - x1 * y0; a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  return Math.abs(a) < 1e-9 ? poly[0] : [cx / (3 * a), cy / (3 * a)];
}
const toPx = (poly, fx, fy) => poly.map(([x, y]) => [fx + x * S_PX, fy + y * S_PX]);

// 把整张照片放到画布上：画面上的点 p（cm）对应衣服可用区域里的点 p - anchor + src（cm）
function drawPhoto(ctx, g, anchor, src, fx, fy) {
  const k = 1 / g.sizes.cmPerPx, u = g.recog.usableRegion;
  ctx.translate(fx + S_PX * (anchor[0] - src[0] - u.x / k), fy + S_PX * (anchor[1] - src[1] - u.y / k));
  ctx.scale(S_PX / k, S_PX / k);
  ctx.drawImage(g.img, 0, 0);
}

// 块的边缘往里压暗一点：布缝进去以后边上会微微凹下去
function creaseInside(ctx, poly, fx, fy, width, alpha) {
  ctx.save();
  pathPoly(ctx, poly, fx, fy); ctx.clip();
  ctx.shadowColor = `rgba(46, 30, 14, ${alpha})`; ctx.shadowBlur = width * 1.6;
  ctx.strokeStyle = `rgba(46, 30, 14, ${alpha * 0.55})`; ctx.lineWidth = width * 0.5; ctx.lineJoin = "round";
  pathPoly(ctx, poly, fx, fy); ctx.stroke(); ctx.stroke();
  ctx.restore();
}

// 贴布边上的一圈手缝线：沿轮廓往里 inset 像素走线，尖角处放不下就跳过
function stitchLine(poly, fx, fy, inset) {
  const pts = toPx(poly, fx, fy), n = pts.length;
  const area = pts.reduce((t, [x, y], i) => { const [u, v] = pts[(i + 1) % n]; return t + x * v - u * y; }, 0);
  const sgn = area > 0 ? 1 : -1, out = [];
  const distTo = (x, y) => {
    let m = Infinity;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return m;
  };
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n], L = Math.hypot(bx - ax, by - ay) || 1;
    const nx = -(by - ay) / L * sgn, ny = (bx - ax) / L * sgn;
    for (let d = 0; d < L; d += 1.5) {
      const x = ax + (bx - ax) * d / L + nx * inset, y = ay + (by - ay) * d / L + ny * inset;
      out.push(distTo(x, y) > inset - 0.6 ? [x, y] : null);
    }
  }
  return out;
}
function drawStitches(ctx, poly, fx, fy, { inset = 6, dash = 8, gap = 5 } = {}) {
  const line = stitchLine(poly, fx, fy, inset);
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = 1.9; ctx.strokeStyle = "#F6EFE0";
  ctx.shadowColor = "rgba(40, 26, 12, .55)"; ctx.shadowBlur = 1.5; ctx.shadowOffsetY = 1;
  let run = 0, prev = null, pen = false;
  ctx.beginPath();
  for (const p of line) {
    if (!p) { prev = null; pen = false; continue; }
    const step = prev ? Math.hypot(p[0] - prev[0], p[1] - prev[1]) : 0;
    if (step > 6) pen = false;
    run += step;
    if (run % (dash + gap) < dash) { if (pen) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); pen = true; } else pen = false;
    prev = p;
  }
  ctx.stroke();
  ctx.restore();
}

// 画效果图。
// focus：要高亮的布块 id 列表（选中某块、或者指导页用），不在列表里的会变淡并显示编号。
// colors：每件衣服的颜色（按衣服顺序），用来画编号圆点。
// tight：画布只比画框大一圈，不留大片留白。
// 返回每块在画布上的位置和轮廓，方案页用它做点选联动。
export function drawEffect(canvas, plan, garments, frame, { focus = null, colors = null, wall = true, tight = false, labelScale = 1, onlyFocusLabels = false, labelOnly = null } = {}) {
  const fw = frame.w * S_PX, fh = frame.h * S_PX;
  const pad = tight ? 24 : wall ? 150 : 0;
  const W = canvas.width = Math.round(fw + pad * 2), H = canvas.height = Math.round(fh + pad * 2);
  const ctx = canvas.getContext("2d");
  if (wall && !tight) { ctx.fillStyle = "#FAF8F4"; ctx.fillRect(0, 0, W, H); } else ctx.clearRect(0, 0, W, H);

  const fx = pad, fy = pad;

  const byId = Object.fromEntries(garments.map(g => [g.id, g]));
  const colorOf = (gid) => colors?.[garments.findIndex(g => g.id === gid)] || "#27408B";
  const dim = (id) => focus && !focus.includes(id);
  const labels = [];

  ctx.fillStyle = "#fff"; ctx.fillRect(fx, fy, fw, fh);

  // 底布
  for (const p of plan.pieces) {
    const g = byId[p.garmentId], b = bbox(p.polygon);
    ctx.save();
    pathPoly(ctx, p.polygon, fx, fy); ctx.clip();
    drawPhoto(ctx, g, [b.minX, b.minY], [p.offset.x, p.offset.y], fx, fy);
    ctx.restore();
    if (dim(p.id)) { ctx.fillStyle = "rgba(250,248,244,0.78)"; pathPoly(ctx, p.polygon, fx, fy); ctx.fill(); }
    const c = centroid(p.polygon);
    labels.push({ id: p.id, garmentId: p.garmentId, cx: fx + c[0] * S_PX, cy: fy + c[1] * S_PX, poly: toPx(p.polygon, fx, fy) });
  }
  // 底布之间不画深色接缝线（12-12 夜 ZH：分界线的深色沟边效果不好），靠布料本身的颜色、纹理分开

  // 贴布：压在底布上，有一点厚度
  for (const a of plan.appliques || []) {
    const g = byId[a.garmentId], out = appliqueOutline(a, 64);
    ctx.save(); // 投影不能画到画框外面
    ctx.beginPath(); ctx.rect(fx, fy, fw, fh); ctx.clip();
    ctx.shadowColor = "rgba(44, 28, 12, .5)"; ctx.shadowBlur = 9; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#CFC4B0"; pathPoly(ctx, out, fx, fy); ctx.fill();
    ctx.restore();
    ctx.save();
    pathPoly(ctx, out, fx, fy); ctx.clip();
    drawPhoto(ctx, g, a.center, a.src, fx, fy);
    ctx.restore();
    if (dim(a.id)) { ctx.fillStyle = "rgba(250,248,244,0.78)"; pathPoly(ctx, out, fx, fy); ctx.fill(); }
    creaseInside(ctx, out, fx, fy, 4, dim(a.id) ? 0.14 : 0.4);
    if (!dim(a.id)) drawStitches(ctx, out, fx, fy);
    labels.push({ id: a.id, garmentId: a.garmentId, cx: fx + a.center[0] * S_PX, cy: fy + a.center[1] * S_PX, poly: toPx(out, fx, fy) });
  }

  // 编号（选中某块或指导页才显示）
  if (focus) {
    const ls = labelScale; // 画布缩得很小显示时，把编号放大，免得看不清
    ctx.font = `600 ${Math.round(24 * ls)}px -apple-system, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const l of labels) {
      const on = focus.includes(l.id);
      if (labelOnly && !labelOnly.includes(l.id)) continue;
      if (onlyFocusLabels && !on) continue; // 小图上只标要看的那几块，其他的编号挤在一起看不清
      ctx.fillStyle = on ? colorOf(l.garmentId) : "#fff";
      ctx.beginPath(); ctx.arc(l.cx, l.cy, 19 * ls, 0, 7); ctx.fill();
      ctx.strokeStyle = on ? "#fff" : INK; ctx.lineWidth = 2 * ls; ctx.stroke();
      ctx.fillStyle = on ? "#fff" : INK; ctx.fillText(l.id, l.cx, l.cy + 1);
    }
    ctx.textAlign = "start"; ctx.textBaseline = "alphabetic";
  }

  // 画框线
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(fx, fy, fw, fh);
  return labels;
}
