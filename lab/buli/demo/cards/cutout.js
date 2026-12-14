// 剪纸（马蒂斯晚年剪纸、阿尔普、中国民间剪纸）补充的 10 张卡片。色块做底，贴自由形状的剪形。
import { W, H, RECT, rect, ring, grid, bands, rot, acc, finish, A } from "../lib/cut.js";

const BASE = [{ poly: RECT, role: 0 }];
const T = "先把底色块缝好。";
const S2 = "剪形先烫热熔衬再剪，弧线慢慢剪；按效果图摆好烫牢，沿边缘缝一圈。";
const third = (n, alt) => (n >= 3 ? 2 : alt);

export default finish([
  {
    id: "snail", style: "cutout", name: "蜗牛", counts: [2, 3, 4], difficulty: "入门",
    desc: "一圈色块从中心盘旋向外，像马蒂斯 1953 年的《蜗牛》，外面围一圈色边。",
    suits: "三四件颜色鲜明的纯色衣服",
    presets: [{ border: true }, { border: false }],
    build: (p, n) => {
      const regions = p.border
        ? [...ring([0, 0, W, H], [4, 4, 32, 42]).map(poly => ({ poly, role: 1 })), { poly: rect(4, 4, 32, 42), role: 0 }]
        : BASE;
      const s = p.border ? 1.55 : 1.7, cx = p.border ? 20 : 18.5, appliques = [];
      for (let k = 0; k < 8; k++) {
        const th = 0.3 + k * 0.9, r = 3 + s * k;
        appliques.push(A("quad", [cx + r * Math.cos(th), 25 + r * Math.sin(th) * 1.2], 5 + k * 0.8, 4.5 + k * 0.7, acc(k, n), th * 180 / Math.PI));
      }
      return { regions, appliques };
    },
    steps: [T, "色块从中心那块开始，一块块往外绕着烫，彼此留一两厘米的缝；沿边缘缝一圈。"],
  },
  {
    id: "polynesia", style: "cutout", name: "棋盘剪影", counts: [2, 3, 4], difficulty: "入门",
    desc: "两种颜色的方格交错，每格里贴一片叶子、海藻或星星，像马蒂斯 1946 年的《波利尼西亚·海》。",
    suits: "两件颜色接近的纯色做方格（比如两种蓝），一件浅色做剪形",
    presets: [{ rows: 3 }, { rows: 2 }],
    build: (p, n) => {
      const ys = p.rows === 3 ? [0, 50 / 3, 100 / 3, 50] : [0, 25, 50];
      const cells = grid([0, 20, 40], ys);
      const shapes = ["leaf", "seaweed", "star", "coral", "leaf", "seaweed"], angles = [15, -10, 0, 0, -25, 20];
      const sz = p.rows === 3 ? 13 : 18;
      return {
        regions: cells.map(({ i, j, poly }) => ({ poly, role: (i + j) % 2 })),
        appliques: cells.map(({ i, j }, k) => {
          const role = n >= 3 ? 2 + (k % (n - 2)) : 1 - ((i + j) % 2);
          const c = [10 + 20 * i, (ys[j] + ys[j + 1]) / 2], s = shapes[k];
          return A(s, c, s === "star" || s === "coral" ? sz * 0.8 : sz * 0.62, s === "star" || s === "coral" ? sz * 0.8 : sz, role, angles[k]);
        }),
      };
    },
    steps: ["先把方格按行缝好，再把几行上下缝起来，交点对准。", S2],
  },
  {
    id: "sheaf", style: "cutout", name: "麦束", counts: [2, 3, 4], difficulty: "入门",
    desc: "一把叶子从底边一点向上散开，像马蒂斯 1953 年的《麦束》。",
    suits: "一件浅色做底，两三件颜色鲜明的做叶子",
    presets: [{ o: [20, 46], angles: [-66, -44, -22, 0, 22, 44, 66], lens: [17, 20, 22, 24, 22, 20, 17] }, { o: [5, 46], angles: [8, 26, 44, 62, 80], lens: [26, 28, 26, 22, 18], split: true }],
    build: (p, n) => ({
      regions: p.split ? [{ poly: rect(0, 0, W, 30), role: 0 }, { poly: rect(0, 30, W, 20), role: 1 }] : BASE,
      appliques: p.angles.map((a, k) => {
        const h = p.lens[k], [dx, dy] = rot([0, -(h / 2 + 1)], a);
        return A("leaf", [p.o[0] + dx, p.o[1] + dy], 7, h, acc(k, n), a);
      }),
    }),
    steps: [T, "叶子根部都汇到同一点，先烫中间的，再往两边烫；沿边缘缝一圈。"],
  },
  {
    id: "icarus", style: "cutout", name: "心与星", counts: [2, 3, 4], difficulty: "入门",
    desc: "一个人形、一颗红心、几颗星星，像马蒂斯 1947 年《爵士》里的《伊卡洛斯》。",
    suits: "一件深色做底，一件红色做心，一件黄色或浅色做星星",
    presets: [{ body: true }, { body: false }],
    build: (p, n) => {
      const stars = [[7, 8, 7], [33, 7, 6], [8, 40, 6], [33, 38, 7], [31, 22, 5]];
      const appliques = p.body
        ? [A("pebble", [20, 26], 13, 30, acc(0, n)), A("heart", [20.5, 20], 6, 6, n >= 3 ? acc(1, n) : 0)]
        : [A("heart", [20, 25], 17, 16, acc(0, n))];
      stars.forEach(([x, y, d]) => appliques.push(A("star", [x, y], d, d, acc(p.body ? 2 : 1, n))));
      return { regions: p.body ? BASE : [{ poly: rect(0, 0, W, 32), role: 0 }, { poly: rect(0, 32, W, 18), role: 1 }], appliques };
    },
    steps: [T, S2, "心要压在人形胸口，先烫人形再烫心。"],
  },
  {
    id: "vine", style: "cutout", name: "竖藤", counts: [2, 3, 4], difficulty: "入门",
    desc: "三根竖条做底，只在中间那根上一左一右攀上去几片叶子，两边留白，像马蒂斯晚年竖幅的植物剪纸。",
    suits: "两件纯色做底，一件颜色鲜明的做叶子",
    presets: [{ xs: [0, 12, 28, 40], shape: "leaf" }, { xs: [0, 10, 30, 40], shape: "seaweed" }],
    build: (p, n) => {
      const regions = bands(RECT, 0, [p.xs[1], p.xs[2] - p.xs[1], W - p.xs[2]]).map((poly, i) => ({ poly, role: i === 1 ? 1 : 0 }));
      const appliques = [];
      for (let k = 0; k < 6; k++) {
        const side = k % 2 ? 1 : -1;
        appliques.push(p.shape === "leaf"
          ? A("leaf", [20 + side * 3.2, 9 + 6.6 * k], 6, 11, third(n, 0), side * 35)
          : A("seaweed", [20 + side * 4, 10 + 6.2 * k], 6, 12, third(n, 0), side * 50));
      }
      appliques.push(A("star", [6, 8], 6, 6, 1));
      return { regions, appliques };
    },
    steps: ["三根竖条左右缝好。", "叶子从下往上，一左一右沿中线烫上去；沿边缘缝一圈。"],
  },
  {
    id: "parakeet", style: "cutout", name: "满幅叶子", counts: [2, 3, 4], difficulty: "入门",
    desc: "一大片浅底上散满了叶子、珊瑚和星星，像马蒂斯 1952 年的《鹦鹉与美人鱼》。",
    suits: "一件浅色做底，两三件颜色鲜明的做剪形",
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n) => {
      const regions = p.k ? [{ poly: rect(0, 0, 22, H), role: 0 }, { poly: rect(22, 0, 18, H), role: 1 }] : BASE;
      const pos = [[10, 8], [29, 10], [18, 19], [33, 24], [8, 27], [22, 33], [12, 41], [31, 42]];
      const shapes = p.k ? ["coral", "leaf", "star", "leaf", "leaf", "coral", "seaweed", "star"] : ["leaf", "coral", "leaf", "star", "seaweed", "leaf", "coral", "leaf"];
      const sz = { leaf: [7, 13], coral: [9, 9], star: [8, 8], seaweed: [7, 12] }, ang = [20, 0, -35, 10, 15, 60, 0, -20];
      return { regions, appliques: pos.map((c, k) => A(shapes[k], c, ...sz[shapes[k]], acc(k, n), ang[k])) };
    },
    steps: [T, S2],
  },
  {
    id: "arp", style: "cutout", name: "圆团", counts: [2, 3, 4], difficulty: "入门",
    desc: "几团软软的、像鹅卵石的形状叠在一起，像让·阿尔普 1920–30 年代的有机形。",
    suits: "一件做底，两三件颜色柔和的做圆团",
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n) => {
      const sets = [
        [[17, 22, 22, 18, 20, 0], [27, 33, 14, 17, -15, 1], [10, 40, 9, 8, 30, 2], [31, 10, 6, 6, 0, 0]],
        [[23, 18, 20, 16, -25, 1], [14, 31, 17, 20, 10, 0], [29, 39, 10, 9, 0, 2], [9, 9, 7, 6, 40, 2]],
      ];
      return { regions: p.k ? [{ poly: rect(0, 0, W, 27), role: 0 }, { poly: rect(0, 27, W, 23), role: 1 }] : BASE, appliques: sets[p.k].map(([x, y, w, h, a, r]) => A("pebble", [x, y], w, h, acc(r, n), a)) };
    },
    steps: [T, S2],
  },
  {
    id: "rosette", style: "cutout", name: "团花", counts: [2, 3, 4], difficulty: "进阶",
    desc: "正中一朵大团花，四角配小角花，像中国民间剪纸里的团花和角花。",
    suits: "一件做底，一件红色或其他喜庆颜色做团花",
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n) => p.k === 0
      ? { regions: BASE, appliques: [A("rosette", [20, 24], 28, 28, acc(0, n)), ...[[6, 6], [34, 6], [6, 44], [34, 44]].map(c => A("rosette", c, 7, 7, acc(1, n)))] }
      : {
        regions: bands(RECT, 90, [15, 20, 15]).map((poly, i) => ({ poly, role: i === 1 ? 1 : 0 })),
        appliques: [A("rosette", [20, 25], 18, 18, third(n, 0)), A("rosette", [9, 8], 9, 9, 1), A("rosette", [31, 42], 9, 9, 1)],
      },
    steps: [T, "团花对折两次再剪，花瓣更对称；烫热熔衬后贴在正中，沿边缘缝一圈。"],
  },
  {
    id: "wave", style: "cutout", name: "浪", counts: [2, 3], difficulty: "入门",
    desc: "一道起伏的大浪横过画面，上面挂一个圆，像马蒂斯 1952 年的《浪》。",
    suits: "一件浅色做底，一件蓝色做浪，一件暖色做太阳",
    presets: [{ up: true }, { up: false }],
    build: (p, n) => ({
      regions: BASE,
      appliques: p.up
        ? [A("wave", [20, 38], 38, 18, acc(0, n)), A("circle", [29, 12], 9, 9, acc(1, n))]
        : [A("wave", [20, 12], 38, 18, acc(0, n), 180), A("circle", [12, 38], 9, 9, acc(1, n))],
    }),
    steps: [T, "浪是一整块，起伏的边慢慢剪；烫热熔衬后对齐画面两边，沿边缘缝一圈。"],
  },
  {
    id: "notan", style: "cutout", name: "阴阳剪", counts: [2, 3, 4], difficulty: "入门",
    desc: "底布一半深一半浅，同一种形状在两边颜色互换，像日本「浓淡」构图练习那样一正一反。",
    suits: "一件深色、一件浅色，颜色反差越大越好",
    presets: [{ v: true }, { v: false }],
    build: (p, n) => {
      const regions = p.v ? [{ poly: rect(0, 0, 20, H), role: 0 }, { poly: rect(20, 0, 20, H), role: 1 }] : [{ poly: rect(0, 0, W, 25), role: 0 }, { poly: rect(0, 25, W, 25), role: 1 }];
      const appliques = p.v
        ? [A("leaf", [10, 24], 11, 28, 1, 12), A("leaf", [30, 26], 11, 28, 0, -12), A("star", [10, 44], 7, 7, 1), A("star", [30, 7], 7, 7, 0)]
        : [A("seaweed", [14, 12.5], 10, 26, 1, 90), A("seaweed", [26, 37.5], 10, 26, 0, 90), A("star", [33, 12], 7, 7, 1), A("star", [7, 38], 7, 7, 0)];
      if (n >= 3) appliques.push(A("circle", p.v ? [20, 12] : [20, 25], 7, 7, 2));
      return { regions, appliques };
    },
    steps: ["先把深浅两块底布缝起来。", "两边的剪形用对方的颜色，位置大致对称；烫牢后沿边缘缝一圈。"],
  },
]);
