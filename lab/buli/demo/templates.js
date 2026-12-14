// 构图模板库：每张卡片是一种构图方法。
// 大模型（现在由 planner.js 模拟）根据衣服选卡片、填参数、决定哪件衣服放哪；
// 卡片里的 build() 把参数变成具体的凸多边形分区，保证分区正好铺满画面、全是直线缝。
// 坐标单位 cm，画面 40×50，原点左上角。几何小工具在 lib/cut.js，各方向补充的卡片在 cards/ 里。

import { W, H, RECT, clipHalf, dedupe, area, rect, bands, fan, hst, splitByLine, acc, SHAPES, organic } from "./lib/cut.js";
import BIGBLOCK from "./cards/bigblock.js";
import FLOAT from "./cards/float.js";
import CUTOUT from "./cards/cutout.js";
import COLLAGE from "./cards/collage.js";
import IMPROV from "./cards/improv.js";
import { withVariants } from "./lib/variants.js";

// ---------- 模板卡片 ----------
// region：{ poly, role }。role = "focal"（放主图案的那块）| 数字（第几种布，按衣服轮换）
// applique：{ role: "focal", shape, center, w, h }
export const TEMPLATES = [
  {
    id: "whole", name: "整块留图", style: "classic", counts: [1], difficulty: "入门",
    desc: "一件衣服的正面铺满画面，主图案放在视觉中心。",
    suits: "有大印花或有纪念意义的单件衣服",
    presets: [{}],
    build: () => ({ regions: [{ poly: RECT, role: "focal" }], appliques: [] }),
    steps: ["这一幅只有一整块布，不用拼接，直接绷框。"],
  },
  {
    id: "stripes", name: "斜条", style: "classic", counts: [2, 3, 4], difficulty: "入门",
    desc: "几件衣服切成平行斜条，像一面旗帜，撞色越强越好看。",
    suits: "纯色、条纹；颜色反差大的几件",
    presets: [
      { angle: 55, ratios: [1, 1.3, 0.8, 1.4, 1], app: { shape: "rounded", center: [20, 21], w: 15, h: 15 } },
      { angle: 120, ratios: [1.2, 0.7, 1, 0.7, 1.2] },
      { angle: 70, ratios: [2, 1, 1, 2], app: { shape: "circle", center: [21, 24], w: 15, h: 15 } },
    ],
    vary: (p, r) => ({ ...p, angle: p.angle + r(-10, 10), ratios: p.ratios.map(x => x * r(0.75, 1.3)) }),
    // app：有主图案时，把它剪成贴布「斜中带正」地压在画面上（Gemini 的点子）
    build: (p, n, hasFocus) => ({
      regions: bands(RECT, p.angle, p.ratios).map((poly, i) => ({ poly, role: i % Math.max(n, 2) })),
      appliques: p.app && hasFocus ? [{ role: "focal", ...p.app }] : [],
    }),
    steps: ["把斜条按编号顺序两两缝合，拼成一大块。", "斜边容易被拉长，缝之前用珠针多固定几处。", "有贴布的话，背面烫热熔衬，端正地压在画面上，沿边缘缝一圈。"],
  },
  {
    id: "bands-window", name: "色带开窗", style: "classic", counts: [2, 3, 4], difficulty: "入门",
    desc: "其他衣服做横向色带当底，主图案剪下来做贴布，像一扇窗挂在中间。",
    suits: "其中一件有印花、字母或口袋，其他是纯色或条纹",
    needsFocus: true,
    presets: [
      { ratios: [1, 1.6, 1, 1.4], shape: "rounded", aw: 16, ah: 16, cy: 21 },
      { ratios: [2, 1, 2], shape: "circle", aw: 15, ah: 15, cy: 22 },
    ],
    vary: (p, r) => ({ ...p, ratios: p.ratios.map(x => x * r(0.7, 1.35)), cy: p.cy + r(-3, 4) }),
    build: (p, n) => ({
      regions: bands(RECT, 90, p.ratios).map((poly, i) => ({ poly, role: 1 + (i % Math.max(n - 1, 1)) })),
      appliques: [{ role: "focal", shape: p.shape, center: [W / 2, p.cy], w: p.aw, h: p.ah }],
    }),
    steps: ["先把横向色带按编号从上到下缝成一大块底布。", "贴布背面烫上热熔衬，按效果图位置烫在底布上，再沿边缘用锯齿线或手缝固定。"],
  },
  {
    id: "pinwheel", name: "风车", style: "classic", counts: [2, 3, 4], difficulty: "进阶",
    desc: "传统拼布的半方三角拼成风车，四片叶子转起来，背景用一件衣服统一。",
    suits: "一件做背景（纯色），其他几件做叶子（颜色鲜明）",
    presets: [{ cols: 2, rows: 2 }],
    build: (p, n) => {
      const cw = W / 2, ch = H / 2, regions = [];
      // 四个格子的对角线方向交替，组成风车
      const dirs = [[0, 1], [1, 0]];
      let leaf = 0;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
        const [t1, t2] = hst(c * cw, r * ch, cw, ch, dirs[r][c]);
        // 每格一片叶子、一片背景；叶子轮流用不同的衣服
        const leafFirst = (r + c) % 2 === 0;
        const leafRole = n > 1 ? 1 + (leaf++ % (n - 1)) : 0;
        regions.push({ poly: leafFirst ? t1 : t2, role: leafRole });
        regions.push({ poly: leafFirst ? t2 : t1, role: 0 });
      }
      return { regions, appliques: [] };
    },
    steps: ["每个方格里的两块三角先沿斜边缝好，得到 4 个方格。", "按效果图把 4 个方格两两缝成上下两排，再把两排缝起来；中心四个角要对准。"],
  },
  {
    id: "log-cabin", name: "小木屋", style: "classic", counts: [2, 3, 4], difficulty: "入门",
    desc: "传统拼布「小木屋」：主图案放在中心，其他衣服的布条一圈圈围着它。",
    suits: "一件有印花放中心，其他几件做外圈布条",
    presets: [{ cw: 16, ch: 18, log: 6 }, { cw: 20, ch: 22, log: 5 }],
    vary: (p, r) => ({ cw: p.cw + r(-3, 3), ch: p.ch + r(-3, 3), log: p.log + r(-1, 1.5) }),
    build: (p, n) => {
      // 中心块居中偏上，四周按 上→右→下→左 一圈圈加布条，最后一圈补齐到画面边缘
      let x0 = (W - p.cw) / 2, y0 = (H - p.ch) / 2 - 2, x1 = x0 + p.cw, y1 = y0 + p.ch;
      const regions = [{ poly: rect(x0, y0, p.cw, p.ch), role: "focal" }];
      let k = 0;
      const role = () => (n > 1 ? 1 + (k++ % (n - 1)) : 0);
      while (x0 > 0.01 || y0 > 0.01 || x1 < W - 0.01 || y1 < H - 0.01) {
        // 离边缘不到 0.8 条宽时直接补到边，避免出现很窄的布条
        const snap = (v, edge) => (Math.abs(edge - v) < p.log * 0.8 ? edge : v);
        const T = snap(Math.max(0, y0 - p.log), 0), R = snap(Math.min(W, x1 + p.log), W), B = snap(Math.min(H, y1 + p.log), H), L = snap(Math.max(0, x0 - p.log), 0);
        if (T < y0) { regions.push({ poly: rect(x0, T, x1 - x0, y0 - T), role: role() }); y0 = T; }
        if (R > x1) { regions.push({ poly: rect(x1, y0, R - x1, y1 - y0), role: role() }); x1 = R; }
        if (B > y1) { regions.push({ poly: rect(x0, y1, x1 - x0, B - y1), role: role() }); y1 = B; }
        if (L < x0) { regions.push({ poly: rect(L, y0, x0 - L, y1 - y0), role: role() }); x0 = L; }
      }
      return { regions, appliques: [] };
    },
    steps: ["从中心块开始，按编号顺序把布条一条条缝上去：每缝一条，熨平再缝下一条。"],
  },
  {
    id: "sunrise", name: "日出", style: "classic", counts: [2, 3, 4], difficulty: "进阶",
    desc: "从底边一点向上放射出几道光，有大印花的那件做成贴布的太阳。",
    suits: "颜色暖、鲜明的几件；有印花更好",
    presets: [
      { ox: 20, angles: [180, 150, 122, 98, 76, 52, 25, 0], sun: true },
      { ox: 12, angles: [180, 120, 90, 68, 48, 30, 14, 0], sun: false },
    ],
    // 两端的 180° 和 0° 不动，中间几道光各转 ±6°，再排好序
    vary: (p, r) => ({ ...p, ox: p.ox + r(-5, 5), angles: [p.angles[0], ...p.angles.slice(1, -1).map(a => a + r(-6, 6)).sort((a, b) => b - a), p.angles.at(-1)] }),
    build: (p, n, hasFocus) => {
      // 射线角度按数学方向（从 +x 逆时针），画面 y 向下，所以用 -sin
      const o = [p.ox, H];
      const regions = fan(RECT, o, p.angles).map((poly, i) => ({ poly, role: i % Math.max(n, 2) }));
      const appliques = p.sun && hasFocus ? [{ role: "focal", shape: "circle", center: [p.ox, H - 9], w: 14, h: 14 }] : [];
      return { regions, appliques };
    },
    steps: ["从左到右按编号把扇形两两缝合；所有缝线都汇到底边同一点，那一点要对准。"],
  },
  {
    id: "mondrian", name: "色块构成", style: "classic", counts: [2, 3, 4], difficulty: "入门",
    desc: "大小不一的矩形色块，像蒙德里安的画；最大的一块留给主图案。",
    suits: "颜色干净的纯色衣服，配一件有图案的",
    presets: [{ v: 24, h1: 30, h2: 18, v2: 32 }, { v: 15, h1: 20, h2: 32, v2: 28 }],
    build: (p, n) => ({
      // 竖切一刀分左右；左边横切；右边横切后，下半再竖切
      regions: [
        { poly: rect(0, 0, p.v, p.h1), role: "focal" },
        { poly: rect(0, p.h1, p.v, H - p.h1), role: 1 },
        { poly: rect(p.v, 0, W - p.v, p.h2), role: 2 },
        { poly: rect(p.v, p.h2, p.v2 - p.v, H - p.h2), role: 3 },
        { poly: rect(p.v2, p.h2, W - p.v2, H - p.h2), role: 1 },
      ],
      appliques: [],
    }),
    steps: ["先把同一列的色块上下缝好，再把几列左右缝起来。"],
  },
  {
    id: "diagonal-badge", name: "对角徽章", style: "classic", counts: [2, 3], difficulty: "入门",
    desc: "画面沿对角线一分为二，两件衣服各占一半，主图案做成圆形徽章压在分界线上。",
    suits: "两件反差大的纯色或条纹，加一件有印花或字母",
    needsFocus: true,
    presets: [{ dir: 1, r: 14 }, { dir: 0, r: 12 }],
    build: (p, n) => {
      const [a, b] = hst(0, 0, W, H, p.dir);
      return {
        regions: [{ poly: a, role: n >= 3 ? 1 : 0 }, { poly: b, role: n >= 3 ? 2 : 1 }],
        appliques: [{ role: "focal", shape: "circle", center: [W / 2, H / 2], w: p.r, h: p.r }],
      };
    },
    steps: ["沿对角线把两块三角缝起来，斜边先用珠针固定，防止拉长。", "徽章背面烫热熔衬，压在对角线正中，沿边缘缝一圈。"],
  },
  {
    id: "spotlight", name: "聚光束", style: "classic", counts: [2, 3, 4], difficulty: "入门",
    desc: "几道宽窄不一的光束从画框外斜射进来，有海报一样的透视感。",
    suits: "纯色、条纹、格子交替；颜色有深有浅",
    presets: [
      // 焦点在画框左外侧；角度按数学方向，从大到小
      { o: [-25, 12], angles: [40, 17, 4, -9, -24, -60], app: { shape: "circle", center: [28, 31], w: 14, h: 14 } },
      { o: [62, 44], angles: [215, 182, 166, 150, 134, 100] },
    ],
    vary: (p, r) => ({ ...p, o: [p.o[0] + r(-4, 4), p.o[1] + r(-6, 6)], angles: [p.angles[0], ...p.angles.slice(1, -1).map(a => a + r(-3, 3)).sort((a, b) => b - a), p.angles.at(-1)] }),
    build: (p, n, hasFocus) => ({
      regions: fan(RECT, p.o, p.angles).map((poly, i) => ({ poly, role: i % Math.max(n, 2) })),
      appliques: p.app && hasFocus ? [{ role: "focal", ...p.app }] : [], // 被「照亮」的主角
    }),
    steps: ["光束都朝一个方向，按编号从一边到另一边两两缝合。", "斜边容易被拉长，缝之前用珠针多固定几处。", "有贴布的话，背面烫热熔衬，压在光束最宽的一头，沿边缘缝一圈。"],
  },
  {
    id: "diamond", name: "框中菱镜", style: "classic", counts: [2, 3, 4], difficulty: "进阶",
    desc: "一块大菱形嵌在画面中央，四个角用对比色托起，有装饰艺术的味道。",
    suits: "两三件撞色的纯色或格子；有印花的那件做菱形中心的贴布",
    presets: [
      { t: [0.5, 0.5, 0.5, 0.5], split: false },
      { t: [0.42, 0.56, 0.6, 0.45], split: true },
    ],
    vary: (p, r) => ({ ...p, t: p.t.map(x => x + r(-0.08, 0.08)) }),
    build: (p, n, hasFocus) => {
      // 上、右、下、左四条边上各取一个点，连成内接四边形
      const [tt, tr, tb, tl] = p.t;
      const T = [W * tt, 0], R = [W, H * tr], B = [W * tb, H], L = [0, H * tl];
      const corner = (q) => ({ poly: q, role: 0 });
      const regions = [
        corner([[0, 0], T, L]), corner([T, [W, 0], R]), corner([R, [W, H], B]), corner([B, [0, H], L]),
      ];
      const mid = n > 1 ? 1 : 0, mid2 = n > 2 ? 2 : mid;
      if (p.split) regions.push({ poly: [T, R, B], role: mid }, { poly: [T, B, L], role: mid2 });
      else regions.push({ poly: [T, R, B, L], role: mid });
      if (n === 4) regions[1].role = regions[3].role = 3; // 4 件时四个角两两换色
      const appliques = hasFocus ? [{ role: "focal", shape: "circle", center: [W / 2, H / 2], w: 14, h: 14 }] : [];
      return { regions, appliques };
    },
    steps: ["先把左上、右下两个角缝到菱形上，再缝右上、左下两个角；四条都是长斜缝，缝前多用珠针。", "主图案贴布烫上热熔衬，贴在菱形正中，沿边缘缝一圈。"],
  },
  {
    id: "gift", name: "纪念礼盒", style: "classic", counts: [2, 3, 4], difficulty: "入门",
    desc: "一横一竖两条丝带把画面包成一份礼物，主图案做成丝带结。",
    suits: "一件亮色、条纹或格子做丝带，其他几件做盒面；有印花的做丝带结",
    presets: [{ x: 24, y: 28, rw: 6 }, { x: 13, y: 17, rw: 5 }],
    build: (p, n, hasFocus) => {
      const { x, y, rw } = p, y2 = y + rw, x2 = x + rw;
      let k = 0;
      const box = () => (n > 1 ? 1 + (k++ % (n - 1)) : 0);
      const regions = [
        { poly: rect(0, 0, x, y), role: box() }, { poly: rect(x, 0, rw, y), role: 0 }, { poly: rect(x2, 0, W - x2, y), role: box() },
        { poly: rect(0, y, W, rw), role: 0 },
        { poly: rect(0, y2, x, H - y2), role: box() }, { poly: rect(x, y2, rw, H - y2), role: 0 }, { poly: rect(x2, y2, W - x2, H - y2), role: box() },
      ];
      const appliques = hasFocus ? [{ role: "focal", shape: "rounded", center: [x + rw / 2, y + rw / 2], w: 13, h: 13 }] : [];
      return { regions, appliques };
    },
    steps: ["上面三块左右缝成一排，下面三块也缝成一排；再把两排分别缝到中间的横丝带上，竖丝带要上下对齐。", "丝带结贴布烫上热熔衬，压在丝带交叉处，沿边缘缝一圈。"],
  },
];


// ---------- 大色块（硬边绘画、色域绘画） ----------
TEMPLATES.push(
  {
    id: "zip", style: "bigblock", name: "拉链", counts: [2, 3], difficulty: "入门",
    desc: "一大片颜色被一两条窄竖条劈开，像巴尼特·纽曼的「拉链」画，安静又有张力。",
    suits: "纯色、水洗旧棉；颜色可以很接近",
    presets: [{ zips: [[26, 3.5]] }, { zips: [[9, 3], [29, 2.5]] }],
    vary: (p, r) => ({ zips: p.zips.map(([x, w]) => [x + r(-4, 4), w + r(-0.5, 1)]) }),
    build: (p, n) => {
      const regions = []; let x = 0, k = 0;
      for (const [zx, zw] of p.zips) {
        regions.push({ poly: rect(x, 0, zx - x, H), role: k === 0 || n < 3 ? 0 : 2 });
        regions.push({ poly: rect(zx, 0, zw, H), role: 1 });
        x = zx + zw; k++;
      }
      regions.push({ poly: rect(x, 0, W - x, H), role: n >= 3 && p.zips.length === 1 ? 2 : 0 });
      return { regions, appliques: [] };
    },
    steps: ["先把窄竖条和左边的大块缝起来，再缝右边的大块；窄条容易歪，缝前用尺子画好线。"],
  },
  {
    id: "fields", style: "bigblock", name: "上下色域", counts: [2, 3], difficulty: "入门",
    desc: "上下两三块大色域，中间夹一条窄色带，像罗斯科的画那样安静。",
    suits: "颜色相近、深浅不同的几件纯色衣服",
    presets: [{ ratios: [29, 4, 17] }, { ratios: [15, 31, 4] }],
    vary: (p, r) => ({ ratios: p.ratios.map(x => (x <= 5 ? x + r(-0.5, 1) : x * r(0.8, 1.25))) }),
    build: (p, n) => ({
      regions: bands(RECT, 90, p.ratios).map((poly, i) => ({ poly, role: p.ratios[i] <= 5 ? 1 : (i === 0 || n < 3 ? 0 : 2) })),
      appliques: [],
    }),
    steps: ["从上到下按编号把色块缝起来。"],
  },
  {
    id: "wedge", style: "bigblock", name: "斜切", counts: [2, 3], difficulty: "入门",
    desc: "一刀斜线切掉一个角，两块大颜色硬碰硬，像埃尔斯沃斯·凯利的硬边画。",
    suits: "两三件对比强烈的纯色衣服",
    presets: [{ a: [14, 0], b: [40, 33] }, { a: [0, 20], b: [27, 50] }],
    // 斜线的两个端点沿着各自所在的边滑动
    vary: (p, r) => ({ a: p.a[1] === 0 ? [p.a[0] + r(-5, 5), 0] : [0, p.a[1] + r(-5, 5)], b: p.b[0] === 40 ? [40, p.b[1] + r(-5, 5)] : [p.b[0] + r(-5, 5), 50] }),
    build: (p, n) => {
      const parts = splitByLine(RECT, p.a, p.b).sort((u, v) => area(v) - area(u)); // 大块在前
      const regions = [{ poly: parts[0], role: 0 }, { poly: parts[1], role: 1 }];
      if (n >= 3) {
        // 第三件：在大块的对角再切掉一个小角
        const cut = p.a[1] === 0 ? [[0, 38], [11, 50]] : [[25, 0], [40, 12]];
        const two = splitByLine(parts[0], ...cut).sort((u, v) => area(v) - area(u));
        if (two.length === 2) regions.splice(0, 1, { poly: two[0], role: 0 }, { poly: two[1], role: 2 });
      }
      return { regions, appliques: [] };
    },
    steps: ["沿斜线把两块缝起来；斜边先用珠针多固定几处，防止拉长。"],
  },
);

// ---------- 漂浮几何（至上主义） ----------
TEMPLATES.push(
  {
    id: "float", style: "float", name: "漂浮", counts: [2, 3, 4], difficulty: "入门",
    desc: "一整片浅色做底，几块倾斜的方块和长条漂在上面，像马列维奇的至上主义构图。",
    suits: "一件浅色纯色衣服做底，几件深色、亮色衣服剪成方块和长条",
    presets: [
      { tilt: -28, base: "whole" },
      { tilt: 22, base: "side" },
    ],
    build: (p, n) => {
      const t = p.tilt;
      const regions = p.base === "whole"
        ? [{ poly: RECT, role: 0 }]
        : [{ poly: rect(0, 0, 31, H), role: 0 }, { poly: rect(31, 0, 9, H), role: acc(2, n) }];
      const appliques = [
        { role: acc(0, n), shape: "rect", center: [17, 17], w: 16, h: 6, angle: t },
        { role: acc(1, n), shape: "rect", center: [23, 27], w: 9, h: 9, angle: t },
        { role: acc(0, n), shape: "rect", center: [15, 35], w: 20, h: 2.5, angle: t },
        { role: acc(2, n), shape: "rect", center: [26, 41], w: 6, h: 3.5, angle: t },
        { role: acc(1, n), shape: "circle", center: [27, 10], w: 5, h: 5 },
      ];
      return { regions, appliques };
    },
    steps: ["这一幅的底布只有一两块，先把底布准备好。", "贴布背面烫热熔衬，按效果图的角度摆好，从大到小一块块烫上去，再沿边缘缝一圈。"],
  },
);

// ---------- 剪纸（马蒂斯） ----------
TEMPLATES.push(
  {
    id: "cutout", style: "cutout", name: "剪纸", counts: [2, 3, 4], difficulty: "入门",
    desc: "两三块大色底上，贴着剪出来的海藻、叶子和星星，像马蒂斯晚年的剪纸。",
    suits: "颜色明快的纯色衣服；没有印花也能做出主角",
    presets: [{ layout: "v" }, { layout: "h" }],
    build: (p, n) => {
      const c = n >= 3 ? 2 : null; // 第三件做剪形
      if (p.layout === "v") {
        return {
          regions: [{ poly: rect(0, 0, 22, H), role: 0 }, { poly: rect(22, 0, 18, H), role: 1 }],
          appliques: [
            organic("seaweed", [11, 25], 14, 34, c ?? 1, 0),
            organic("leaf", [31, 15], 10, 19, c ?? 0, 18),
            organic("star", [31, 38], 11, 11, n >= 4 ? 3 : (c ?? 0)),
          ],
        };
      }
      return {
        regions: bands(RECT, 90, [19, 13, 18]).map((poly, i) => ({ poly, role: i === 1 ? 1 : 0 })),
        appliques: [
          organic("coral", [11, 10], 13, 13, c ?? 1),
          organic("leaf", [29, 25], 9, 19, n >= 4 ? 3 : 0, 70),
          organic("seaweed", [12, 40], 10, 17, c ?? 1, 90),
          organic("star", [31, 41], 10, 10, c ?? 1),
        ],
      };
    },
    steps: ["先把底色块缝好。", "剪形先烫热熔衬再剪，弧线慢慢剪；按效果图摆好烫牢，沿边缘缝一圈。"],
  },
);

// ---------- 印花拼贴（立体主义贴纸拼贴、波普） ----------
TEMPLATES.push(
  {
    id: "collage", style: "collage", name: "印花拼贴", counts: [2, 3, 4], difficulty: "入门",
    desc: "几件衣服上舍不得扔的印花、口袋、字母剪下来，歪歪斜斜贴在色块上，像一面贴满纪念的墙。",
    suits: "至少一件有印花、字母、口袋的衣服",
    needsFocus: true,
    presets: [{ layout: "a" }, { layout: "b" }],
    build: (p, n, hasFocus, ctx = {}) => {
      const fc = ctx.focusCount ?? 1;
      const regions = p.layout === "a"
        ? [{ poly: rect(0, 0, 17, H), role: 0 }, { poly: rect(17, 0, 23, 30), role: 1 % n }, { poly: rect(17, 30, 23, 20), role: n >= 3 ? 2 : 0 }]
        : bands(RECT, 100, [1, 1.2, 1]).map((poly, i) => ({ poly, role: i % Math.max(Math.min(n, 3), 2) }));
      const spots = p.layout === "a"
        ? [[[23, 17], "rounded", 16, 16, -5], [[11, 37], "rect", 12, 12, 7], [[31, 41], "circle", 11, 11, 0]]
        : [[[20, 24], "rounded", 17, 17, 4], [[11, 41], "rect", 11, 11, -8], [[31, 9], "rect", 10, 10, 10]];
      const appliques = spots.slice(0, Math.max(1, fc)).map(([center, shape, w, h, angle], k) => ({ role: `f${k}`, shape, center, w, h, angle }));
      return { regions, appliques };
    },
    steps: ["先把底色块缝好。", "印花贴布背面烫热熔衬，按效果图的角度摆好，压过拼缝也没关系；烫牢后沿边缘缝一圈。"],
  },
);

// ---------- 即兴拼缝（Gee's Bend 被面） ----------
TEMPLATES.push(
  {
    id: "bars", style: "improv", name: "粗条", counts: [2, 3, 4], difficulty: "入门",
    desc: "几根宽窄不一、微微歪斜的竖条，每条中间又接了一段，像阿拉巴马 Gee's Bend 的被面，粗犷随性。",
    suits: "牛仔、条纹、格子、杂色旧衣，越有穿着痕迹越好",
    presets: [
      { top: [0, 8, 17, 23, 33, 40], bot: [0, 9.5, 15.5, 24.5, 31.5, 40], cuts: [[22, 25], [31, 28], [14, 18], [36, 33], [20, 23]] },
      { top: [0, 11, 16, 28, 40], bot: [0, 9, 17.5, 26, 40], cuts: [[30, 27], [17, 21], [33, 35], [19, 16]] },
    ],
    build: (p, n) => {
      const regions = [];
      for (let i = 0; i < p.top.length - 1; i++) {
        const bar = [[p.top[i], 0], [p.top[i + 1], 0], [p.bot[i + 1], H], [p.bot[i], H]];
        const [yl, yr] = p.cuts[i];
        const parts = splitByLine(bar, [p.top[i] - 5, yl], [p.top[i + 1] + 5, yr]);
        // splitByLine 返回 [左侧, 右侧]：从左往右看，左侧是上半段
        parts.forEach((poly, j) => regions.push({ poly, role: (i + j * (n === 2 ? 1 : 2)) % n }));
      }
      return { regions, appliques: [] };
    },
    steps: ["每根竖条先把上下两段缝起来，得到几根长条。", "再从左到右把长条缝在一起；歪斜是故意的，不用对齐。"],
  },
  {
    id: "housetop", style: "improv", name: "偏心屋顶", counts: [2, 3, 4], difficulty: "入门",
    desc: "Gee's Bend 最经典的「屋顶」图案：一圈圈宽窄不一的边框，从偏心的一块往外长，被画框截掉一边。",
    suits: "颜色杂、件数多的旧衣",
    presets: [{ x: 22, y: 25, w: 10, h: 12, logs: [4, 8, 5, 9] }, { x: 8, y: 10, w: 12, h: 11, logs: [7, 4, 9, 6] }],
    vary: (p, r) => ({ x: p.x + r(-4, 4), y: p.y + r(-4, 4), w: p.w + r(-2, 2), h: p.h + r(-2, 2), logs: p.logs.map(l => l + r(-1.5, 1.5)) }),
    build: (p, n) => {
      let x0 = p.x, y0 = p.y, x1 = p.x + p.w, y1 = p.y + p.h;
      const regions = [{ poly: rect(x0, y0, p.w, p.h), role: n > 1 ? 1 : 0 }];
      let ring = 0;
      while (x0 > 0.01 || y0 > 0.01 || x1 < W - 0.01 || y1 < H - 0.01) {
        const L = p.logs[ring % p.logs.length], role = ring % n;
        const snap = (v, edge) => (Math.abs(edge - v) < 4 ? edge : v);
        const T = snap(Math.max(0, y0 - L), 0), R = snap(Math.min(W, x1 + L), W), B = snap(Math.min(H, y1 + L), H), Lx = snap(Math.max(0, x0 - L), 0);
        if (T < y0) { regions.push({ poly: rect(x0, T, x1 - x0, y0 - T), role }); y0 = T; }
        if (R > x1) { regions.push({ poly: rect(x1, y0, R - x1, y1 - y0), role }); x1 = R; }
        if (B > y1) { regions.push({ poly: rect(x0, y1, x1 - x0, B - y1), role }); y1 = B; }
        if (Lx < x0) { regions.push({ poly: rect(Lx, y0, x0 - Lx, y1 - y0), role }); x0 = Lx; }
        ring++;
      }
      return { regions, appliques: [] };
    },
    steps: ["从中间那块开始，按编号一圈圈往外缝：每缝一条，熨平再缝下一条。"],
  },
);

TEMPLATES.push(...BIGBLOCK, ...FLOAT, ...CUTOUT, ...COLLAGE, ...IMPROV);
// 每张卡片的 build 包一层，好接受变体排法（镜像、拉伸、微调，见 lib/variants.js）
for (const t of TEMPLATES) t.build = withVariants(t.build);

export const TEMPLATE_BY_ID = Object.fromEntries(TEMPLATES.map(t => [t.id, t]));
