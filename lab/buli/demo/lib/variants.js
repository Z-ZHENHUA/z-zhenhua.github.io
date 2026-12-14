// 构图卡片的变体：同一张卡片每次出方案时随机变出几种排法，避免用户多生成几次就看到一模一样的分块。
// 三种变法，变完都要过几何检查（铺满画面、没有尖角和窄块、贴布不出界、每件衣服都用上），不过的丢掉：
//   1. 镜像：左右翻、上下翻、都翻（所有卡片都能用）
//   2. 拉伸：只由横平竖直的块组成的卡片，横竖各取两个点随机挪一挪，块的比例就变了
//   3. 微调：卡片自己写了 vary(p, rand) 的，按它给的范围改角度、比例、位置
// 没有 seed（测试、卡片检查、首页样张）时原样返回卡片自带的排法，结果和以前完全一样。
import { appliqueOutline } from "./geometry.js";

const W = 40, H = 50;
const MAX_VARIANTS = 4;   // 每张卡片每次最多加几种变体
const MIN_ANGLE = 29.5, MIN_WIDTH = 2.5;

// ---------- 随机数：同一个 seed 结果固定，服务器和浏览器算出来一样 ----------
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashStr = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

// ---------- 几何检查（和 lib/check-cards.mjs 同一套标准） ----------
const sArea = (p) => p.reduce((t, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return t + x * v - u * y; }, 0) / 2;
const minAngle = (p) => Math.min(...p.map((b, i) => {
  const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length];
  const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v)))) * 180 / Math.PI;
}));
const minWidth = (p) => Math.min(...p.map((a, i) => {
  const b = p[(i + 1) % p.length], d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...d);
  if (L < 1e-9) return Infinity;
  const nx = -d[1] / L, ny = d[0] / L, pr = p.map(q => q[0] * nx + q[1] * ny);
  return Math.max(...pr) - Math.min(...pr);
}));
// 一种排法的几项指标：最小角、最窄处、是否铺满、贴布是否出界、用上几件衣服
function stats(r, n) {
  let tot = 0, minA = Infinity, minW = Infinity, bad = false;
  for (const x of r.regions) {
    if (x.poly.length < 3 || x.poly.some(([u, v]) => !Number.isFinite(u) || !Number.isFinite(v))) { bad = true; continue; }
    tot += Math.abs(sArea(x.poly));
    minA = Math.min(minA, minAngle(x.poly)); minW = Math.min(minW, minWidth(x.poly));
  }
  let appIn = true;
  for (const a of r.appliques) {
    const o = appliqueOutline(a, 32), xs = o.map(q => q[0]), ys = o.map(q => q[1]);
    if (Math.min(...xs) < 0.5 || Math.max(...xs) > W - 0.5 || Math.min(...ys) < 0.5 || Math.max(...ys) > H - 0.5) appIn = false;
  }
  // "focal" 在经典方向里就是第 1 件衣服
  const used = new Set([...r.regions, ...r.appliques].map(x => (x.role === "focal" ? 0 : x.role)).filter(v => typeof v === "number").map(v => v % n)).size;
  return { full: !bad && Math.abs(tot - W * H) < 0.05, minA, minW, appIn, used };
}
// 变体要过标准（没有小于 30° 的尖角、窄于 2.5 cm 的块）；原卡片本来就达不到的那项，不能比原卡片更差
function variantOk(t, p, base) {
  try {
    for (const n of t.counts) for (const fc of [Math.min(n, 3), 0]) {
      if (t.needsFocus && !fc) continue;
      const v = stats(t.build(p, n, fc > 0, { focusCount: fc }), n), o = stats(t.build(base, n, fc > 0, { focusCount: fc }), n);
      if (!v.full) return false;
      if (v.minA < Math.min(MIN_ANGLE, o.minA - 0.5) || v.minW < Math.min(MIN_WIDTH, o.minW - 0.1)) return false;
      if (o.appIn && !v.appIn) return false;
      if (v.used < o.used) return false;
    }
    return true;
  } catch { return false; }
}

// ---------- 把变法套到 build() 的结果上 ----------
// 分段线性、单调的坐标映射：knots 是 [[原坐标, 新坐标], …]，两端固定在 0 和 L
const warp1 = (knots, L) => (v) => {
  const k = [[0, 0], ...knots, [L, L]];
  for (let i = 1; i < k.length; i++) if (v <= k[i][0] + 1e-9) {
    const [a, a2] = k[i - 1], [b, b2] = k[i];
    return b - a < 1e-9 ? b2 : a2 + (v - a) * (b2 - a2) / (b - a);
  }
  return v;
};
const r6 = (v) => Math.round(v * 1e6) / 1e6;
function applyVariant(r, v) {
  const fx0 = v.wx ? warp1(v.wx, W) : (x) => x, fy0 = v.wy ? warp1(v.wy, H) : (y) => y;
  const fx = (x) => (v.mx ? W - fx0(x) : fx0(x)), fy = (y) => (v.my ? H - fy0(y) : fy0(y));
  const flip = !!v.mx !== !!v.my; // 只翻一个方向时，顶点顺序和贴布角度要反过来
  const regions = r.regions.map(x => {
    let poly = x.poly.map(([a, b]) => [r6(fx(a)), r6(fy(b))]);
    if (sArea(poly) < 0) poly = poly.reverse();
    return { ...x, poly };
  });
  const appliques = r.appliques.map(a => {
    const o = { ...a, center: [fx(a.center[0]), fy(a.center[1])] };
    if (flip && a.angle) o.angle = -a.angle;
    if (a.points && (v.mx || v.my)) o.points = a.points.map(([u, w]) => [v.mx ? -u : u, v.my ? -w : w]);
    return o;
  });
  return { ...r, regions, appliques };
}
// 每张卡片的 build 都包一层：排法里带 _v 就套变法，不带就和原来一样
export function withVariants(build) {
  if (build.__variants) return build;
  const wrapped = (p, ...a) => {
    if (!p || !p._v) return build(p, ...a);
    const { _v, ...base } = p;
    return applyVariant(build(base, ...a), _v);
  };
  wrapped.__variants = true;
  return wrapped;
}

// 卡片里所有底布都是横平竖直的块，才能拉伸
function axisAligned(t, p) {
  try {
    const n = t.counts[t.counts.length - 1];
    const r = t.build(p, n, true, { focusCount: Math.min(n, 3) });
    return r.regions.every(x => x.poly.every(([a, b], i) => {
      const [c, d] = x.poly[(i + 1) % x.poly.length];
      return Math.abs(a - c) < 1e-6 || Math.abs(b - d) < 1e-6;
    }));
  } catch { return false; }
}
// 横向（或纵向）取两个点，各挪 ±15% 左右，保持单调
function randWarp(rand, L) {
  const a = L * (0.25 + 0.15 * rand()), b = L * (0.6 + 0.15 * rand());
  const a2 = a + L * 0.15 * (rand() * 2 - 1), b2 = b + L * 0.15 * (rand() * 2 - 1);
  return a2 > 2 && b2 > a2 + 2 && b2 < L - 2 ? [[a, a2], [b, b2]] : null;
}

// ---------- 对外：这张卡片这一次能用的排法 ----------
const CACHE = new Map();
export function presetsOf(t, seed) {
  if (seed == null) return t.presets;
  const key = `${t.id}|${seed}`;
  if (CACHE.has(key)) return CACHE.get(key);
  if (CACHE.size > 3000) CACHE.clear();
  const rand = rng(hashStr(t.id) ^ seed);
  const range = (lo, hi) => lo + (hi - lo) * rand();
  const cands = [];
  t.presets.forEach((p) => {
    const base = p;
    const rect = axisAligned(t, base);
    const mirrors = [{ mx: 1 }, { my: 1 }, { mx: 1, my: 1 }];
    for (const m of mirrors) cands.push({ ...base, _v: m, _base: base });
    for (let i = 0; i < 3; i++) {
      const tuned = t.vary ? t.vary(base, range) : base;
      const m = mirrors[Math.floor(rand() * 4) % 4] || {};
      const v = { ...m };
      if (rect) { const wx = randWarp(rand, W), wy = randWarp(rand, H); if (wx) v.wx = wx; if (wy) v.wy = wy; }
      if (t.vary || v.wx || v.wy) cands.push({ ...tuned, _v: v, _base: base });
    }
  });
  // 打乱后挑能过检查的前几种
  for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
  // 长得和已有排法一样的不要（对称的卡片翻过来还是它自己）
  const sig = (p) => {
    try {
      const n = t.counts[t.counts.length - 1], r = t.build(p, n, true, { focusCount: Math.min(n, 3) });
      const pt = ([x, y]) => `${Math.round(x)},${Math.round(y)}`;
      return [...r.regions.map(x => `${x.role}:${x.poly.map(pt).sort().join(" ")}`).sort(), ...r.appliques.map(a => `${a.role}@${pt(a.center)}`).sort()].join("|");
    } catch { return Math.random(); }
  };
  const seen = new Set(t.presets.map(sig)), picked = [];
  for (const { _base, ...c } of cands) {
    if (picked.length >= MAX_VARIANTS) break;
    const k = sig(c);
    if (seen.has(k) || !variantOk(t, c, _base)) continue;
    seen.add(k); picked.push(c);
  }
  // 原来的排法和变体混在一起再打乱：模型和程序拿到的第一种不总是原来那张
  const all = [...t.presets, ...picked];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  CACHE.set(key, all);
  return all;
}
