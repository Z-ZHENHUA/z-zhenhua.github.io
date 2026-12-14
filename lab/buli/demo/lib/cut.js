// 构图卡片用的几何小工具：切凸多边形、条带、扇形、网格，以及贴布用的自由形状。
// 坐标单位 cm，画面 40×50，原点左上角。

export const W = 40, H = 50;
export const RECT = [[0, 0], [W, 0], [W, H], [0, H]];

// ---------- 几何小工具 ----------
// 用半平面 a·x + b·y <= c 裁凸多边形（Sutherland–Hodgman）
export function clipHalf(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const fp = a * p[0] + b * p[1] - c, fq = a * q[0] + b * q[1] - c;
    if (fp <= 1e-9) out.push(p);
    if ((fp < -1e-9 && fq > 1e-9) || (fp > 1e-9 && fq < -1e-9)) {
      const t = fp / (fp - fq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return dedupe(out);
}
export function dedupe(poly) {
  const r = [];
  for (const p of poly) {
    const last = r[r.length - 1];
    if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 1e-6) r.push(p);
  }
  if (r.length > 1 && Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < 1e-6) r.pop();
  return r.map(([x, y]) => [round6(x), round6(y)]); // 不能粗略取整：相邻两块的公共边会对不齐，留出细缝
}
export const round2 = (v) => Math.round(v * 100) / 100;
export const round6 = (v) => Math.round(v * 1e6) / 1e6;
export const area = (p) => Math.abs(p.reduce((t, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return t + x * v - u * y; }, 0)) / 2;
export const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

// 把多边形按方向 (dx,dy) 上的比例切成平行条带
export function bands(poly, angleDeg, ratios) {
  const t = angleDeg * Math.PI / 180;
  const nx = Math.cos(t), ny = Math.sin(t); // 条带的法线方向
  const proj = poly.map(([x, y]) => x * nx + y * ny);
  const lo = Math.min(...proj), hi = Math.max(...proj);
  const sum = ratios.reduce((a, b) => a + b, 0);
  const out = [];
  let acc = lo;
  ratios.forEach((r, i) => {
    const a = acc, b = i === ratios.length - 1 ? hi : acc + (hi - lo) * r / sum;
    let p = clipHalf(poly, nx, ny, b);       // n·x <= b
    p = clipHalf(p, -nx, -ny, -a);           // n·x >= a
    if (p.length >= 3) out.push(p);
    acc = b;
  });
  return out;
}

// 从点 o 出发的射线把多边形切成扇形。角度按数学方向（从 +x 逆时针，向上为正），从大到小排列
export function fan(poly, o, anglesDeg) {
  const dir = (a) => [Math.cos(a * Math.PI / 180), -Math.sin(a * Math.PI / 180)]; // 画面 y 向下
  const out = [];
  for (let i = 0; i < anglesDeg.length - 1; i++) {
    const [dx1, dy1] = dir(anglesDeg[i]), [dx2, dy2] = dir(anglesDeg[i + 1]);
    // cross(d1, p-o) >= 0 且 cross(d2, p-o) <= 0
    let p = clipHalf(poly, dy1, -dx1, dy1 * o[0] - dx1 * o[1]);
    p = clipHalf(p, -dy2, dx2, -dy2 * o[0] + dx2 * o[1]);
    if (p.length >= 3) out.push(p);
  }
  return out;
}

// 矩形沿对角线分成两个三角形；dir=0 左上-右下，dir=1 右上-左下
export function hst(x, y, w, h, dir) {
  return dir === 0
    ? [[[x, y], [x + w, y], [x + w, y + h]], [[x, y], [x + w, y + h], [x, y + h]]]
    : [[[x, y], [x + w, y], [x, y + h]], [[x + w, y], [x + w, y + h], [x, y + h]]];
}

// 用一条直线（过 p1、p2）把凸多边形切成两块：[左侧, 右侧]（沿 p1→p2 方向看）
export function splitByLine(poly, [x1, y1], [x2, y2]) {
  const a = y2 - y1, b = -(x2 - x1), c = a * x1 + b * y1;
  return [clipHalf(poly, a, b, c), clipHalf(poly, -a, -b, -c)].filter(p => p.length >= 3);
}
// 第 k 个「点缀色」：避开第 0 件（底布那件）
export const acc = (k, n) => (n > 1 ? 1 + (k % (n - 1)) : 0);

// 有机形状（马蒂斯剪纸用），点归一化到 [-0.5, 0.5]
export const SHAPES = {
  // 海藻：一根茎，两侧交替长出圆钝的叶片
  seaweed: (() => {
    const N = 48, R = [], L = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, taper = Math.pow(Math.sin(Math.PI * t), 0.6);
      R.push([(0.16 + 0.34 * Math.max(0, Math.sin(4 * Math.PI * t))) * taper, t - 0.5]);
      L.push([-(0.16 + 0.34 * Math.max(0, -Math.sin(4 * Math.PI * t))) * taper, t - 0.5]);
    }
    return dedupe([...R, ...L.reverse()]).map(([x, y]) => [x, y]);
  })(),
  // 叶子：两头尖的柳叶形，靠叶柄那头略宽；边是顺的，好剪也好缝
  leaf: (() => {
    const N = 36, R = [], L = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, w = 0.5 * Math.sin(Math.PI * Math.pow(t, 1.25));
      R.push([w, t - 0.5]);
      L.push([-w * 0.9, t - 0.5]);
    }
    return dedupe([...R, ...L.reverse()]);
  })(),
  // 星：五个圆钝的角
  star: Array.from({ length: 60 }, (_, i) => {
    const th = (i / 60) * 2 * Math.PI - Math.PI / 2;
    const r = 0.24 + 0.26 * Math.pow((1 + Math.cos(5 * (th + Math.PI / 2))) / 2, 1.4);
    return [r * Math.cos(th), r * Math.sin(th)];
  }),
  // 珊瑚：一团起伏的轮廓
  coral: Array.from({ length: 60 }, (_, i) => {
    const th = (i / 60) * 2 * Math.PI;
    const r = 0.5 * (0.72 + 0.28 * Math.sin(4 * th + 0.6));
    return [r * Math.cos(th), r * Math.sin(th)];
  }),
};
export const organic = (name, center, w, h, role, angle = 0) => ({ role, shape: "poly", points: SHAPES[name], center, w, h, angle });


// ---------- 补充卡片用的工具（12-06 第四版） ----------
// 统一成和 rect() 一样的顶点方向（有向面积为正）
export function norm(poly) {
  const s = poly.reduce((t, [x, y], i) => { const [u, v] = poly[(i + 1) % poly.length]; return t + x * v - u * y; }, 0);
  return s < 0 ? [...poly].reverse() : poly;
}
// 用一条直线把一组凸多边形都切开（线没穿过的保持不变）
export function cutAll(polys, p1, p2) {
  return polys.flatMap(p => { const parts = splitByLine(p, p1, p2); return parts.length ? parts : [p]; }).filter(p => area(p) > 1e-6);
}
// 网格：xs、ys 是分界线位置
export function grid(xs, ys) {
  const out = [];
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) out.push({ i, j, poly: rect(xs[i], ys[j], xs[i + 1] - xs[i], ys[j + 1] - ys[j]) });
  return out;
}
// 外框 o 和里面的框 c 之间的一圈，切成上、下、左、右四块矩形
export function ring(o, c) {
  const [ox, oy, ow, oh] = o, [cx, cy, cw, ch] = c, out = [];
  if (cy > oy) out.push(rect(ox, oy, ow, cy - oy));
  if (cy + ch < oy + oh) out.push(rect(ox, cy + ch, ow, oy + oh - cy - ch));
  if (cx > ox) out.push(rect(ox, cy, cx - ox, ch));
  if (cx + cw < ox + ow) out.push(rect(cx + cw, cy, ox + ow - cx - cw, ch));
  return out;
}
// 一刀一刀横切竖切（褓子、砌砖用）：spec = ["v" | "h", 位置, 左/上, 右/下]，叶子写 null
export function guillotine([x, y, w, h], spec, out = []) {
  if (!spec) { out.push(rect(x, y, w, h)); return out; }
  const [dir, at, a, b] = spec;
  if (dir === "v") { guillotine([x, y, at, h], a, out); guillotine([x + at, y, w - at, h], b, out); }
  else { guillotine([x, y, w, at], a, out); guillotine([x, y + at, w, h - at], b, out); }
  return out;
}
// 左右或上下镜像
export const mirrorX = (poly) => norm(poly.map(([x, y]) => [W - x, y]));
export const mirrorY = (poly) => norm(poly.map(([x, y]) => [x, H - y]));
// 点绕原点顺时针转 deg 度（画面 y 向下）
export const rot = ([x, y], deg) => { const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [x * c - y * s, x * s + y * c]; };

// 更多贴布形状，点归一化到 [-0.5, 0.5]
const ring60 = (f, n = 60) => Array.from({ length: n }, (_, i) => { const th = (i / n) * 2 * Math.PI; const r = f(th); return [r * Math.cos(th), r * Math.sin(th)]; });
Object.assign(SHAPES, {
  heart: (() => {
    const pts = Array.from({ length: 56 }, (_, i) => { const t = (i / 56) * 2 * Math.PI; return [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; });
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2, sx = Math.max(...xs) - Math.min(...xs), sy = Math.max(...ys) - Math.min(...ys);
    return pts.map(([x, y]) => [(x - cx) / sx, (y - cy) / sy]);
  })(),
  pebble: ring60(th => 0.5 * (0.86 + 0.1 * Math.sin(2 * th + 0.5) + 0.04 * Math.sin(3 * th + 1.3))),
  rosette: ring60(th => 0.5 * (0.7 + 0.3 * Math.pow(Math.abs(Math.cos(4 * th)), 0.6)), 96),
  // 浪：上沿两个圆鼓鼓的浪头，下沿平
  wave: (() => {
    const top = Array.from({ length: 49 }, (_, i) => { const u = i / 48 - 0.5, f = 0.5 + 0.5 * Math.cos(2 * Math.PI * 2 * (u + 0.25)); return [u, 0.15 - 0.65 * Math.pow(f, 0.35)]; });
    return [...top, [0.5, 0.5], [-0.5, 0.5]];
  })(),
  cross: [[-1 / 6, -0.5], [1 / 6, -0.5], [1 / 6, -1 / 6], [0.5, -1 / 6], [0.5, 1 / 6], [1 / 6, 1 / 6], [1 / 6, 0.5], [-1 / 6, 0.5], [-1 / 6, 1 / 6], [-0.5, 1 / 6], [-0.5, -1 / 6], [-1 / 6, -1 / 6]],
  tri: [[0, -0.5], [0.5, 0.5], [-0.5, 0.5]],
  halfdisc: Array.from({ length: 33 }, (_, i) => { const t = Math.PI * i / 32; return [0.5 * Math.cos(t), 0.5 - Math.sin(t)]; }),
  quad: [[-0.5, -0.44], [0.46, -0.5], [0.5, 0.47], [-0.43, 0.5]],
  trap: [[-0.3, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]],
});
// 卡片收尾：底布统一顶点方向
// 卡片收尾：底布统一顶点方向；有衣服没用上时，把后面几块贴布改用那件衣服（印花拼贴除外，印花贴布不能换）
export const finish = (cards) => cards.map(t => ({ ...t, build: (...a) => {
  const r = t.build(...a), n = a[1];
  const regions = r.regions.map(x => ({ ...x, poly: norm(x.poly) }));
  let appliques = r.appliques;
  if (t.style !== "collage") {
    const used = new Set([...regions, ...appliques].filter(x => typeof x.role === "number").map(x => x.role % n));
    const missing = Array.from({ length: n }, (_, i) => i).filter(i => !used.has(i));
    appliques = appliques.map(x => ({ ...x }));
    for (let k = appliques.length - 1; k >= 0 && missing.length; k--) {
      const x = appliques[k], same = appliques.filter(y => y.role === x.role).length + regions.filter(y => y.role === x.role).length;
      if (typeof x.role === "number" && same > 1) x.role = missing.shift();
    }
  }
  return { ...r, regions, appliques };
} }));
// 贴布简写：A("rect"|"circle"|"rounded", 中心, 宽, 高, 衣服, 角度)
export const A = (shape, center, w, h, role, angle = 0) => (SHAPES[shape] ? organic(shape, center, w, h, role, angle) : { role, shape, center, w, h, ...(angle ? { angle } : {}) });
