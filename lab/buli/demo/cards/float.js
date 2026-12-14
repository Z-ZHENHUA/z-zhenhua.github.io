// 漂浮几何（至上主义、构成主义、包豪斯）补充的 10 张卡片。浅色做底，其他衣服剪成几何形漂在上面。
import { W, H, RECT, rect, rot, acc, finish, A } from "../lib/cut.js";

const BASE = [{ poly: RECT, role: 0 }];
const T = "这一幅的底布只有一两块，先把底布准备好。";
const S2 = "贴布背面烫热熔衬，按效果图的角度摆好，从大到小一块块烫上去，再沿边缘缝一圈。";
// 绕画面中心 (cx, cy) 把一组贴布整体转 deg 度
const turn = (apps, deg, c = [20, 25]) => apps.map(a => { const [x, y] = rot([a.center[0] - c[0], a.center[1] - c[1]], deg); return { ...a, center: [c[0] + x, c[1] + y], angle: (a.angle || 0) + deg }; });

export default finish([
  {
    id: "black-square", style: "float", name: "一块方", counts: [2, 3], difficulty: "入门",
    desc: "大片浅底上只放一块方，旁边一个小圆点，像马列维奇 1915 年的《黑色正方形》《红色正方形》。",
    suits: "一件浅色纯色衣服做底，一件深色或红色做方块",
    presets: [{ skew: false }, { skew: true }],
    build: (p, n) => ({
      regions: BASE,
      appliques: p.skew
        ? [A("quad", [19, 23], 21, 21, acc(0, n)), A("circle", [9, 41], 5, 5, acc(1, n))]
        : [A("rect", [20, 22], 22, 22, acc(0, n)), A("circle", [31, 42], 5, 5, acc(1, n))],
    }),
    steps: [T, S2],
  },
  {
    id: "black-cross", style: "float", name: "十字", counts: [2, 3], difficulty: "入门",
    desc: "浅底上一个粗十字，正放或微微倾斜，像马列维奇 1915 年的《黑色十字》。",
    suits: "一件浅色做底，一件深色做十字",
    presets: [{ tilt: 0 }, { tilt: -12 }],
    build: (p, n) => ({
      regions: BASE,
      appliques: p.tilt
        ? [A("cross", [21, 25], 24, 28, acc(0, n), p.tilt), A("rect", [31, 9], 6, 6, acc(1, n), p.tilt)]
        : [A("cross", [20, 24], 26, 26, acc(0, n)), A("rect", [32, 42], 5, 5, acc(1, n))],
    }),
    steps: [T, "十字贴布整块剪，不要拼；背面烫热熔衬后烫在画面中央，沿边缘缝一圈。"],
  },
  {
    id: "airplane", style: "float", name: "发射", counts: [2, 3, 4], difficulty: "入门",
    desc: "几根长条从一个角往外扇形散开，像马列维奇 1915 年的《飞机飞行》。",
    suits: "一件浅色做底，两三件深色、亮色做长条",
    presets: [{ o: [8, 42], base: 25 }, { o: [32, 8], base: 205 }],
    build: (p, n) => {
      const bars = [[0, 26, 4], [13, 20, 3], [27, 14, 5], [40, 22, 3]];
      const appliques = bars.map(([da, len, w], k) => {
        const a = (p.base + da) * Math.PI / 180, d = len / 2 + 2;
        return A("rect", [p.o[0] + Math.cos(a) * d, p.o[1] - Math.sin(a) * d], len, w, acc(k, n), -(p.base + da));
      });
      const far = p.base < 180 ? [[31, 11], [24, 8]] : [[9, 39], [16, 43]];
      appliques.push(A("circle", far[0], 6, 6, acc(1, n)), A("rect", far[1], 5, 5, acc(2, n)));
      return { regions: BASE, appliques };
    },
    steps: [T, S2, "几根长条的一头叠在一起，先烫最长的那根。"],
  },
  {
    id: "balance", style: "float", name: "天平", counts: [2, 3, 4], difficulty: "入门",
    desc: "一根长杆斜着挑起一个大圆和两根小条，像莫霍利-纳吉 1920 年代的构成主义平衡构图。",
    suits: "一件浅色做底，两三件深色、亮色做杆、圆和小条",
    presets: [{ flip: false }, { flip: true }],
    build: (p, n) => {
      let appliques = [
        A("rect", [20, 26], 32, 3, acc(0, n), -12), A("circle", [9, 37], 12, 12, acc(1, n)),
        A("rect", [31, 15], 4, 10, acc(2, n), -12), A("rect", [36, 16], 4, 7, acc(1, n), -12),
      ];
      if (p.flip) appliques = appliques.map(a => ({ ...a, center: [W - a.center[0], a.center[1]], ...(a.angle ? { angle: -a.angle } : {}) }));
      return { regions: BASE, appliques };
    },
    steps: [T, S2],
  },
  {
    id: "red-wedge", style: "float", name: "红楔", counts: [2, 3, 4], difficulty: "进阶",
    desc: "底布一半浅一半深，一个尖三角从浅的一边刺进深色那边的白圆，像利西茨基 1919 年的《用红楔打击白军》。",
    suits: "一件浅色、一件深色做底，一件红色或亮色做三角",
    presets: [{ v: true }, { v: false }],
    build: (p, n) => p.v
      ? {
        regions: [{ poly: rect(0, 0, 22, H), role: 0 }, { poly: rect(22, 0, 18, H), role: acc(0, n) }],
        appliques: [A("circle", [31, 22], 13, 13, 0), A("tri", [17, 24], 11, 20, acc(1, n), 90), A("rect", [8, 40], 8, 3, acc(1, n), -30), A("rect", [32, 41], 6, 3, 0, 20)],
      }
      : {
        regions: [{ poly: rect(0, 0, W, 28), role: 0 }, { poly: rect(0, 28, W, 22), role: acc(0, n) }],
        appliques: [A("circle", [22, 38], 12, 12, 0), A("tri", [20, 24], 11, 20, acc(1, n), 180), A("rect", [8, 10], 9, 3, acc(1, n), 25), A("rect", [33, 43], 6, 3, 0, -15)],
      },
    steps: ["先把浅色和深色两块底布缝起来。", "白圆先烫上去，再烫三角：三角的尖要刺进圆里。最后烫两根小条，沿边缘缝一圈。"],
  },
  {
    id: "circles", style: "float", name: "几个圆", counts: [2, 3, 4], difficulty: "入门",
    desc: "大大小小的圆浮在底上，有的互相压着，像康定斯基 1926 年的《几个圆》。",
    suits: "一件做底，两三件颜色鲜明的做圆",
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n) => {
      const sets = [
        [[16, 22, 17, 0], [27, 13, 8, 1], [26, 30, 10, 2], [10, 38, 6, 1], [31, 41, 7, 0], [8, 9, 4.5, 2], [20, 45, 4, 1]],
        [[24, 29, 19, 0], [12, 15, 9, 1], [11, 30, 6, 2], [31, 12, 7, 2], [17, 42, 8, 1], [33, 43, 5, 0], [21, 9, 4, 0]],
      ];
      return { regions: BASE, appliques: sets[p.k].map(([x, y, d, r]) => A("circle", [x, y], d, d, acc(r, n))) };
    },
    steps: [T, "圆形贴布背面烫热熔衬，先烫最大的，被压住的先烫；沿边缘缝一圈。"],
  },
  {
    id: "popova", style: "float", name: "叠片", counts: [2, 3, 4], difficulty: "入门",
    desc: "三四块大的梯形、三角形、长条互相叠压，像波波娃 1916–1918 年的《绘画式建筑》。",
    suits: "一件浅色做底，两三件颜色不同的做大块",
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n) => {
      const sets = [
        [["trap", 17, 21, 22, 28, -14, 0], ["tri", 26, 30, 20, 24, 18, 1], ["rect", 21, 33, 8, 28, -38, 2], ["rect", 31, 10, 7, 7, -14, 1]],
        [["trap", 23, 27, 24, 26, 12, 1], ["tri", 14, 18, 18, 22, -20, 0], ["rect", 18, 32, 26, 6, -25, 2], ["circle", 31, 11, 7, 7, 0, 0]],
      ];
      return { regions: BASE, appliques: sets[p.k].map(([s, x, y, w, h, a, r]) => A(s, [x, y], w, h, acc(r, n), a)) };
    },
    steps: [T, "大块贴布按编号先后烫：先烫压在下面的，再烫上面的；最后沿边缘缝一圈。"],
  },
  {
    id: "proun", style: "float", name: "叠塔", counts: [2, 3, 4], difficulty: "入门",
    desc: "几块方块、长条从下往上错开叠成一座塔，顶上悬一个圆，像利西茨基 1919–1924 年的《普朗》。",
    suits: "一件浅色做底，两三件深色、亮色做方块",
    presets: [{ tilt: 0 }, { tilt: 8 }],
    build: (p, n) => {
      const apps = [A("rect", [20, 42], 22, 6, acc(0, n)), A("rect", [15, 34], 12, 10, acc(1, n)), A("rect", [23, 27], 16, 4, acc(2, n)), A("rect", [18, 19], 8, 12, acc(0, n)), A("circle", [26, 8], 6, 6, acc(1, n))];
      return { regions: BASE, appliques: p.tilt ? turn(apps, p.tilt) : apps };
    },
    steps: [T, "从最下面一块开始往上烫，每块和下面一块错开一点；沿边缘缝一圈。"],
  },
  {
    id: "eight-red", style: "float", name: "八块红", counts: [2, 3, 4], difficulty: "入门",
    desc: "八块同色的小长方块，各斜一点点，松松地聚成一团，像马列维奇 1915 年的《八个红色长方形》。",
    suits: "一件浅色做底，一件红色或其他亮色做小方块",
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n) => {
      const sizes = [[9, 4], [7, 3], [6, 3.5], [10, 3], [5, 3], [8, 3], [6, 4], [7, 3.5]];
      const angles = [-18, -22, -15, -25, -20, -12, -28, -17];
      const pos = p.k === 0
        ? [[12, 12], [22, 15], [30, 20], [15, 23], [25, 27], [11, 33], [21, 37], [29, 42]]
        : [[28, 9], [17, 13], [31, 19], [21, 22], [10, 27], [27, 31], [16, 36], [24, 43]];
      return { regions: BASE, appliques: pos.map((c, k) => A("rect", c, ...sizes[k], n >= 3 && k % 3 === 2 ? acc(1, n) : acc(0, n), angles[k] * (p.k ? -1 : 1))) };
    },
    steps: [T, "八块小方块先全部烫好热熔衬再剪，剪得一样大小更好看；按效果图角度烫上，沿边缘缝一圈。"],
  },
  {
    id: "rodchenko", style: "float", name: "井字", counts: [2, 3, 4], difficulty: "进阶",
    desc: "几根长条横竖交错成一个井字，交点压两个小方块，像罗德琴科约 1920 年的线条构成。",
    suits: "一件浅色做底，两件深色、亮色做横条和竖条",
    presets: [{ tilt: 0 }, { tilt: 20 }],
    build: (p, n) => {
      const apps = [
        A("rect", [12, 25], 3, 30, acc(0, n)), A("rect", [20, 24], 3, 34, acc(0, n)), A("rect", [29, 27], 3, 28, acc(0, n)),
        A("rect", [20, 18], 28, 3, acc(1, n)), A("rect", [21, 33], 26, 3, acc(1, n)),
        A("rounded", [20, 18], 6, 6, acc(2, n)), A("rounded", [29, 33], 6, 6, acc(2, n)),
      ];
      return { regions: BASE, appliques: p.tilt ? turn(apps, p.tilt) : apps };
    },
    steps: [T, "先烫三根竖条，再烫两根横条压在上面，最后烫交点的小方块；条很窄，烫的时候用尺子比直。"],
  },
]);
