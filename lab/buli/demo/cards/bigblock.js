// 大色块（硬边绘画、色域绘画）补充的 8 张卡片。只用 2～3 件衣服，块少、缝少。
import { W, H, RECT, rect, bands, ring, grid, mirrorX, mirrorY, finish, A } from "../lib/cut.js";

const third = (n, alt) => (n >= 3 ? 2 : alt); // 第三件衣服；只有 2 件时用 alt

export default finish([
  {
    id: "albers", style: "bigblock", name: "方中方", counts: [2, 3], difficulty: "进阶",
    desc: "大方块套中方块、中方块套小方块，都往下沉一点，像阿尔伯斯的《向正方形致敬》。颜色越接近越耐看。",
    suits: "两三件深浅不同的纯色衣服",
    presets: [
      { levels: [[5, 11, 30, 35], [10, 22, 20, 20]] },
      { levels: [[3, 7, 34, 40], [9, 19, 22, 24]] },
    ],
    build: (p, n) => {
      const boxes = [[0, 0, W, H], ...p.levels], roles = [0, 1, third(n, 0)], regions = [];
      for (let i = 0; i < boxes.length - 1; i++) ring(boxes[i], boxes[i + 1]).forEach(poly => regions.push({ poly, role: roles[i] }));
      const [x, y, w, h] = boxes.at(-1);
      regions.push({ poly: rect(x, y, w, h), role: roles[boxes.length - 1] });
      return { regions, appliques: [] };
    },
    steps: ["从最里面的方块开始：先缝上下两条，再缝左右两条，一圈一圈往外加。", "极简构图最怕歪，每缝一圈都用尺子量一下四边是否等宽。"],
  },
  {
    id: "chevron", style: "bigblock", name: "人字", counts: [2, 3], difficulty: "进阶",
    desc: "几道宽窄不一的 V 字色带从两边汇到中线，像肯尼斯·诺兰的人字形画。",
    suits: "两三件颜色反差大的纯色衣服",
    presets: [{ up: false, ratios: [2.2, 1, 1.2, 1, 2.4] }, { up: true, ratios: [2.6, 1.2, 1, 2.2] }],
    build: (p, n) => {
      const a = 63.43; // 斜线坡度 1:2，V 字浅一些，每条色带都不太高，布容易排
      const L = bands(rect(0, 0, W / 2, H), p.up ? a : -a, p.ratios);
      const R = bands(rect(W / 2, 0, W / 2, H), p.up ? 180 - a : a - 180, p.ratios);
      const regions = [];
      L.forEach((poly, i) => regions.push({ poly, role: i % n }, { poly: R[i], role: i % n }));
      return { regions, appliques: [] };
    },
    steps: ["左右两半分别把斜条按编号缝好。", "再沿中线把左右两半缝起来，每道 V 字的尖要对准，缝前用珠针别住每个交点。"],
  },
  {
    id: "target", style: "bigblock", name: "靶心", counts: [2, 3], difficulty: "入门",
    desc: "一整块底色上叠几个同心圆，像肯尼斯·诺兰早期的靶心画，简单又醒目。",
    suits: "两三件纯色衣服，深浅分明",
    presets: [{ split: false }, { split: true }],
    build: (p, n) => {
      const regions = p.split
        ? [{ poly: rect(0, 0, W, 32), role: 0 }, { poly: rect(0, 32, W, 18), role: third(n, 1) }]
        : [{ poly: RECT, role: 0 }];
      const c = p.split ? [15, 21] : [20, 24], s = p.split ? 0.75 : 1;
      return {
        regions,
        appliques: [A("circle", c, 30 * s, 30 * s, 1), A("circle", c, 19 * s, 19 * s, p.split ? 0 : third(n, 0)), A("circle", c, 8 * s, 8 * s, 1)],
      };
    },
    steps: ["底布准备好。", "圆形贴布背面烫热熔衬，从大到小一层层叠上去，圆心对准，沿边缘缝一圈。"],
  },
  {
    id: "curve", style: "bigblock", name: "半圆", counts: [2, 3], difficulty: "入门",
    desc: "一块大半圆压在底色上，只有一条弧线，像埃尔斯沃斯·凯利晚年的曲线画。",
    suits: "两件对比强烈的纯色衣服",
    presets: [{ side: false }, { side: true }],
    build: (p, n) => {
      if (!p.side) {
        const appliques = [A("halfdisc", [20, 39], 36, 18, 1)];
        if (n >= 3) appliques.push(A("halfdisc", [20, 44], 16, 8, 2));
        return { regions: [{ poly: RECT, role: 0 }], appliques };
      }
      return {
        regions: [{ poly: rect(0, 0, 24, H), role: 0 }, { poly: rect(24, 0, 16, H), role: third(n, 1) }],
        appliques: [A("halfdisc", [11, 25], 36, 18, 1, 90)],
      };
    },
    steps: ["底布准备好。", "半圆贴布背面烫热熔衬，弧线慢慢剪顺；直边对齐效果图的位置烫牢，沿边缘缝一圈。"],
  },
  {
    id: "rothko-margin", style: "bigblock", name: "留白边", counts: [2, 3], difficulty: "入门",
    desc: "四周一圈窄窄的浅色边，中间是一两块深色色域，像罗斯科晚年的《黑与灰》系列。",
    suits: "一件浅色做边，一两件深色、灰色做中间",
    presets: [{ b: 3, cut: 29 }, { b: 4, cut: 22 }],
    build: (p, n) => {
      const { b } = p;
      const regions = ring([0, 0, W, H], [b, b, W - 2 * b, H - 2 * b]).map(poly => ({ poly, role: 0 }));
      if (n >= 3) regions.push({ poly: rect(b, b, W - 2 * b, p.cut - b), role: 1 }, { poly: rect(b, p.cut, W - 2 * b, H - b - p.cut), role: 2 });
      else regions.push({ poly: rect(b, b, W - 2 * b, H - 2 * b), role: 1 });
      return { regions, appliques: [] };
    },
    steps: ["中间的色域先缝好。", "再缝上下两条边、左右两条边；边很窄，绷框后大部分会翻到侧面，正面只露一条细线。"],
  },
  {
    id: "reinhardt", style: "bigblock", name: "隐十字", counts: [2, 3], difficulty: "入门",
    desc: "九宫格里藏一个宽十字，颜色只差一点点，要走近才看得出，像莱因哈特的黑画。",
    suits: "两三件颜色很接近的深色衣服（黑、藏青、深灰）",
    presets: [{ xs: [0, 40 / 3, 80 / 3, 40], ys: [0, 50 / 3, 100 / 3, 50] }, { xs: [0, 12, 28, 40], ys: [0, 13, 26, 50] }],
    build: (p, n) => ({
      regions: grid(p.xs, p.ys).map(({ i, j, poly }) => ({ poly, role: i === 1 ? 1 : j === 1 ? third(n, 1) : 0 })),
      appliques: [],
    }),
    steps: ["先把每一行三块左右缝好，再把三行上下缝起来；交点要对准。"],
  },
  {
    id: "halley", style: "bigblock", name: "窗与线", counts: [2, 3], difficulty: "入门",
    desc: "一块方「窗」伸出两条「管线」通到画边，像彼得·哈雷的《细胞与管道》。",
    suits: "一件做底，一件亮色做方块，第三件做管线",
    presets: [{ flip: false }, { flip: true }],
    build: (p, n) => {
      const pipe = third(n, 1);
      const parts = [
        [rect(0, 0, 40, 12), 0], [rect(0, 12, 8, 38), 0], [rect(8, 12, 18, 18), 1],
        [rect(26, 12, 14, 7), 0], [rect(26, 19, 14, 4), pipe], [rect(26, 23, 14, 7), 0],
        [rect(8, 30, 7, 20), 0], [rect(15, 30, 4, 20), pipe], [rect(19, 30, 21, 20), 0],
      ];
      return { regions: parts.map(([poly, role]) => ({ poly: p.flip ? mirrorX(mirrorY(poly)) : poly, role })), appliques: [] };
    },
    steps: ["先把方块右边的三块（含横管线）上下缝好，再和方块、左侧长条缝起来。", "下面三块（含竖管线）左右缝好后，接到上半部分，最后加最上面的横条。"],
  },
  {
    id: "diebenkorn", style: "bigblock", name: "抱角", counts: [2, 3], difficulty: "入门",
    desc: "一大块色域占住画面，上边和侧边各留一条色带把它抱住，像迪本科恩的《海洋公园》。",
    suits: "一件大面积的纯色，一两件做色带",
    presets: [{ x: 9, y: 12, flip: false }, { x: 13, y: 8, flip: true }],
    build: (p, n) => {
      const { x, y } = p;
      const parts = [[rect(x, y, W - x, H - y), 0], [rect(x, 0, W - x, y), 1], [rect(0, y, x, H - y), 1], [rect(0, 0, x, y), third(n, 0)]];
      return { regions: parts.map(([poly, role]) => ({ poly: p.flip ? mirrorX(poly) : poly, role })), appliques: [] };
    },
    steps: ["角上的小块和上边色带先缝好；侧边色带和大色域缝好；最后把两部分缝起来。"],
  },
]);
