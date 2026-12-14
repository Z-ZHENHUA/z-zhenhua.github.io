// 即兴拼缝（Gee's Bend 被面、朝鲜褓子、日本襤褸、美国南方弦拼）补充的 9 张卡片。宽窄不一、微微歪斜是故意的。
import { W, H, RECT, rect, grid, bands, hst, splitByLine, cutAll, guillotine, mirrorX, mirrorY, acc, finish, A } from "../lib/cut.js";

const mid = (poly, i) => poly.reduce((s, q) => s + q[i], 0) / poly.length;
// 切成两半后按位置排好：竖着切返回 [左, 右]，横着切返回 [上, 下]
const split2 = (poly, a, b, axis) => splitByLine(poly, a, b).sort((u, v) => mid(u, axis) - mid(v, axis));

const ROW = "先按编号把每一行（或每一列）缝好，再把几行拼起来；歪斜是故意的，不用对齐。";

export default finish([
  {
    id: "bricks", style: "improv", name: "砌砖", counts: [2, 3, 4], difficulty: "入门",
    desc: "一排排宽窄不一的「砖」，上下两排的竖缝错开，像 Gee's Bend 的「砌砖」被面。",
    suits: "颜色杂、件数多的旧衣，牛仔、条纹、格子都好",
    presets: [
      { ys: [0, 12, 22, 34, 42, 50], cuts: [[[14, 15], [29, 28]], [[7, 6], [21, 22], [33, 34]], [[18, 19]], [[10, 9], [25, 26]], [[16, 15], [31, 32]]] },
      { ys: [0, 9, 21, 30, 41, 50], cuts: [[[20, 21]], [[9, 8], [26, 27]], [[15, 16], [31, 30]], [[6, 7], [22, 21]], [[13, 12], [28, 29]]] },
    ],
    build: (p, n) => {
      const regions = [];
      p.cuts.forEach((cs, r) => {
        const y0 = p.ys[r], y1 = p.ys[r + 1];
        let rest = rect(0, y0, W, y1 - y0);
        cs.forEach(([xt, xb], k) => {
          const [l, rr] = split2(rest, [xt, y0], [xb, y1], 0);
          regions.push({ poly: l, role: (r * 2 + k) % n }); rest = rr;
        });
        regions.push({ poly: rest, role: (r * 2 + cs.length) % n });
      });
      return { regions, appliques: [] };
    },
    steps: [ROW],
  },
  {
    id: "workclothes", style: "improv", name: "工作服", counts: [2, 3, 4], difficulty: "入门",
    desc: "中间一块由几根布条拼成，四周四块大布像风车一样围着它，像 Annie Mae Young 约 1976 年的工作服被面。",
    suits: "牛仔、工装、厚棉这类耐穿的旧衣",
    presets: [
      { c: [12, 15, 16, 20], strips: "v", ws: [4, 5, 3, 4], frame: [[0, 0, 28, 15], [28, 0, 12, 35], [12, 35, 28, 15], [0, 15, 12, 35]] },
      { c: [15, 12, 14, 22], strips: "h", ws: [5, 6, 4, 7], frame: [[0, 0, 29, 12], [29, 0, 11, 34], [15, 34, 25, 16], [0, 12, 15, 38]] },
    ],
    build: (p, n) => {
      const [x, y, w, h] = p.c, regions = p.frame.map((f, k) => ({ poly: rect(...f), role: k % n }));
      let at = 0;
      p.ws.forEach((s, k) => {
        regions.push({ poly: p.strips === "v" ? rect(x + at, y, s, h) : rect(x, y + at, w, s), role: (k + 1) % n }); at += s;
      });
      return { regions, appliques: [] };
    },
    steps: ["先把中间的几根布条缝成一块。", "再按编号把四块大布一块块接上去：先接上面，再接右边、下面、左边。"],
  },
  {
    id: "bojagi", style: "improv", name: "褓子", counts: [2, 3, 4], difficulty: "入门",
    desc: "大大小小的方块一刀一刀拼起来，像朝鲜王朝的「褓子」包袱布，安静、有秩序。",
    suits: "几件颜色淡雅、薄一点的旧衣",
    presets: [
      { spec: ["v", 16, ["h", 22, ["h", 9, null, null], ["v", 7, null, ["h", 15, null, null]]], ["h", 13, ["v", 11, null, null], ["h", 20, ["v", 14, null, null], ["v", 9, null, null]]]] },
      { spec: ["h", 18, ["v", 25, ["h", 8, null, null], ["v", 7, null, null]], ["v", 13, ["h", 19, null, ["v", 6, null, null]], ["h", 11, ["v", 15, null, null], ["v", 10, null, null]]]] },
    ],
    build: (p, n) => ({ regions: guillotine([0, 0, W, H], p.spec).map((poly, k) => ({ poly, role: (k * (n === 2 ? 1 : 2) + Math.floor(k / n)) % n })), appliques: [] }),
    steps: ["从最小的方块开始，两两缝成一块，再一层层拼大；每道缝都熨平。"],
  },
  {
    id: "boro", style: "improv", name: "叠补", counts: [2, 3, 4], difficulty: "入门",
    desc: "一整块底布上叠满大大小小的方补丁，再用平针密密缝过，像日本的「襤褸」补丁布。",
    suits: "一件牛仔或深蓝做底，其余越旧越好",
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n) => {
      const sets = [
        [[11, 10, 14, 10], [28, 8, 9, 12], [19, 21, 18, 8], [8, 30, 10, 13], [27, 33, 15, 14], [17, 44, 20, 7], [35, 22, 6, 9]],
        [[29, 11, 14, 12], [11, 9, 10, 9], [15, 23, 16, 10], [31, 27, 9, 14], [10, 37, 12, 12], [25, 42, 18, 9], [21, 31, 7, 7]],
      ];
      return { regions: [{ poly: RECT, role: 0 }], appliques: sets[p.k].map(([x, y, w, h], k) => A("rect", [x, y], w, h, acc(k, n))) };
    },
    steps: ["底布准备好。", "补丁按编号先后叠上去（可以不烫热熔衬，直接用珠针别住）。", "用粗线、平针（刺子绣的针法）横着一行行密密缝过整幅，补丁就固定住了。"],
  },
  {
    id: "wonky-hst", style: "improv", name: "乱三角", counts: [2, 3, 4], difficulty: "入门",
    desc: "大小不一的格子各沿一条对角线分成两个三角，方向随手，像 Gee's Bend 的半方三角被面。",
    suits: "颜色反差大的几件",
    presets: [{ xs: [0, 22, 40], ys: [0, 18, 33, 50], dirs: [0, 1, 1, 0, 1, 1] }, { xs: [0, 15, 40], ys: [0, 20, 35, 50], dirs: [1, 0, 0, 0, 1, 0] }],
    build: (p, n) => {
      const regions = [];
      grid(p.xs, p.ys).forEach(({ poly }, k) => {
        const [x0, y0] = poly[0], [x1, y1] = poly[2];
        const [a, b] = hst(x0, y0, x1 - x0, y1 - y0, p.dirs[k]);
        const r1 = k % n, r2 = (r1 + 1 + (k % 2 && n > 2 ? 1 : 0)) % n;
        regions.push({ poly: a, role: r1 }, { poly: b, role: r2 });
      });
      return { regions, appliques: [] };
    },
    steps: ["每个格子先把两块三角沿斜边缝好；斜边多用珠针。", ROW],
  },
  {
    id: "string", style: "improv", name: "弦拼", counts: [2, 3, 4], difficulty: "进阶",
    desc: "四个方块里各有几根斜条，相邻方块斜的方向相反，像美国南方用碎布条拼的「弦拼」被面。",
    suits: "条纹、格子、杂色碎料",
    presets: [{ r: [1, 1.3, 1] }, { r: [1.4, 0.9, 1.2] }],
    build: (p, n) => {
      const regions = [];
      grid([0, 20, 40], [0, 25, 50]).forEach(({ i, j, poly }, k) => bands(poly, (i + j) % 2 ? -45 : 45, p.r).forEach((q, s) => regions.push({ poly: q, role: (k + s) % n })));
      return { regions, appliques: [] };
    },
    steps: ["每个方块先把几根斜条缝好，斜边容易拉长，缝前多用珠针。", "四个方块两两缝成两排，再把两排缝起来。"],
  },
  {
    id: "wonky-grid", style: "improv", name: "歪格子", counts: [2, 3, 4], difficulty: "入门",
    desc: "横竖几道缝都歪一点，九个格子没有一个是方的，像 Gee's Bend 的「块与条」被面。",
    suits: "颜色杂、件数多的旧衣",
    presets: [
      { lines: [[[13, 0], [15, 50]], [[27, 0], [24, 50]], [[0, 17], [40, 14]], [[0, 34], [40, 37]]] },
      { lines: [[[16, 0], [12, 50]], [[29, 0], [30, 50]], [[0, 12], [40, 19]], [[0, 30], [40, 27]]] },
    ],
    build: (p, n) => {
      let polys = [RECT];
      p.lines.forEach(([a, b]) => { polys = cutAll(polys, a, b); });
      return {
        regions: polys.map(poly => {
          const cx = poly.reduce((s, q) => s + q[0], 0) / poly.length, cy = poly.reduce((s, q) => s + q[1], 0) / poly.length;
          const col = cx < 14 ? 0 : cx < 27 ? 1 : 2, row = cy < 16 ? 0 : cy < 33 ? 1 : 2;
          return { poly, role: (col + row * (n === 2 ? 1 : 2)) % n };
        }),
        appliques: [],
      };
    },
    steps: ["先把每一列三块上下缝好，再把三列左右缝起来；缝本来就是歪的，对不齐没关系。"],
  },
  {
    id: "half-log", style: "improv", name: "半木屋", counts: [2, 3, 4], difficulty: "入门",
    desc: "从一个角上的小块开始，只往上和往右轮流加布条，像 Gee's Bend 被面里的「半木屋」变体。",
    suits: "颜色杂的几件，有一件深色做起点",
    presets: [{ start: [12, 16], logs: [6, 8, 5, 7, 9, 6], flip: false }, { start: [14, 12], logs: [8, 5, 9, 6, 7, 5], flip: true }],
    build: (p, n) => {
      let x1 = p.start[0], y0 = H - p.start[1], k = 0, ring = 1;
      const regions = [{ poly: rect(0, y0, x1, H - y0), role: 0 }];
      const snap = (v, e) => (Math.abs(e - v) < 4 ? e : v);
      while (x1 < W || y0 > 0) {
        if (y0 > 0) { const t = snap(Math.max(0, y0 - p.logs[k++ % p.logs.length]), 0); regions.push({ poly: rect(0, t, x1, y0 - t), role: ring % n }); y0 = t; }
        if (x1 < W) { const r = snap(Math.min(W, x1 + p.logs[k++ % p.logs.length]), W); regions.push({ poly: rect(x1, y0, r - x1, H - y0), role: ring % n }); x1 = r; }
        ring++;
      }
      return { regions: p.flip ? regions.map(r => ({ ...r, poly: mirrorX(mirrorY(r.poly)) })) : regions, appliques: [] };
    },
    steps: ["从角上的小块开始，按编号先在上边接一条、再在右边接一条，一层层往外长；每接一条熨平。"],
  },
  {
    id: "string-columns", style: "improv", name: "条和碎", counts: [2, 3, 4], difficulty: "进阶",
    desc: "整条的竖布和碎布拼成的竖条一宽一窄交替，像 Jessie T. Pettway 1950 年代的《粗条与碎拼条》。",
    suits: "两件整块的旧衣做宽条，其余碎料拼窄条",
    presets: [
      { xs: [0, 9, 15, 25, 31, 40], cuts: [[[8, 10], [17, 15], [25, 27], [34, 33], [42, 44]], [[6, 5], [15, 17], [23, 22], [31, 33], [40, 39]]] },
      { xs: [0, 12, 18, 28, 34, 40], cuts: [[[10, 9], [19, 21], [29, 28], [38, 40]], [[7, 9], [16, 15], [26, 27], [35, 34], [44, 43]]] },
    ],
    build: (p, n) => {
      const regions = [];
      for (let c = 0; c < p.xs.length - 1; c++) {
        const x0 = p.xs[c], x1 = p.xs[c + 1];
        if (c % 2 === 0) { regions.push({ poly: rect(x0, 0, x1 - x0, H), role: (c / 2) % Math.min(n, 2) }); continue; }
        let rest = rect(x0, 0, x1 - x0, H);
        p.cuts[(c - 1) / 2].forEach(([yl, yr], k) => {
          const [top, bot] = split2(rest, [x0 - 1, yl], [x1 + 1, yr], 1);
          regions.push({ poly: top, role: (k + c) % n }); rest = bot;
        });
        regions.push({ poly: rest, role: (p.cuts[(c - 1) / 2].length + c) % n });
      }
      return { regions, appliques: [] };
    },
    steps: ["两根碎拼条先各自从上到下缝好。", "再从左到右把宽条和碎拼条缝在一起。"],
  },
]);
