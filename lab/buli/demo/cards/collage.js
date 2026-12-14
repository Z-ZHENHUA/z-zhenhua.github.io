// 印花拼贴（立体主义纸拼贴、达达、波普、纪念衫被面）补充的 10 张卡片。
// 每件有印花的衣服把印花剪成贴布（role f0、f1、f2），没有印花的衣服做底和配角。
import { W, H, RECT, rect, grid, bands, fan, splitByLine, cutAll, rot, finish, A } from "../lib/cut.js";

const T = "先把底色块缝好。";
const S2 = "印花贴布背面烫热熔衬，按效果图的角度摆好，压过拼缝也没关系；烫牢后沿边缘缝一圈。";
// 前 fc 个位置放印花，其余位置 fill 决定：放配角色块（返回贴布）或空着（返回 null）
const prints = (spots, fc, fill = () => null) => spots.map(([shape, c, w, h, a = 0], k) => (k < fc ? A(shape, c, w, h, `f${k}`, a) : fill(k, c, a))).filter(Boolean);
const fcOf = (ctx) => Math.min(3, Math.max(1, ctx.focusCount ?? 1));

export default finish([
  {
    id: "tee-grid", style: "collage", name: "纪念四格", counts: [2, 3, 4], difficulty: "入门",
    desc: "画面分成整齐的方格，每格正中框一块印花，像美国家庭用旧 T 恤拼的纪念被，也像沃霍尔的网格。",
    suits: "两三件有印花或字母的 T 恤，一件纯色",
    needsFocus: true,
    presets: [{ rows: 2 }, { rows: 3 }],
    build: (p, n, hf, ctx = {}) => {
      const fc = fcOf(ctx);
      if (p.rows === 2) {
        const cells = grid([0, 20, 40], [0, 25, 50]);
        return {
          regions: cells.map(({ i, j, poly }) => ({ poly, role: n >= 3 && i + j === 2 ? 2 : (i + j) % 2 })),
          appliques: prints(cells.map(({ i, j }) => ["rect", [10 + 20 * i, 12.5 + 25 * j], 13, 15]), fc, (k, c) => A("rounded", c, 9, 9, 1 - (k % 2))),
        };
      }
      const rows = bands(RECT, 90, [1, 1, 1]);
      return {
        regions: rows.map((poly, i) => ({ poly, role: i % Math.min(n, 2) })),
        appliques: prints([0, 1, 2].map(i => ["rect", [20, 50 / 6 * (2 * i + 1)], 15, 12]), fc, (k, c) => A("circle", c, 8, 8, (k + 1) % 2)),
      };
    },
    steps: [T, "印花贴布剪成一样大的方块，端正地贴在每格正中；沿边缘缝一圈。"],
  },
  {
    id: "crazy", style: "collage", name: "碎片拼", counts: [2, 3, 4], difficulty: "进阶",
    desc: "几刀乱切把底布分成大小不一的碎片，印花斜着压在缝上，像维多利亚时代的「疯狂拼布」。",
    suits: "颜色、花纹都杂的几件，至少一件有印花",
    needsFocus: true,
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n, hf, ctx = {}) => {
      const lines = p.k === 0
        ? [[[0, 8], [40, 30]], [[10, 0], [28, 50]], [[0, 36], [40, 44]], [[25, 0], [40, 18]]]
        : [[[0, 30], [40, 12]], [[30, 0], [14, 50]], [[0, 12], [16, 0]], [[0, 44], [40, 38]]];
      let polys = [RECT];
      lines.forEach(([a, b]) => { polys = cutAll(polys, a, b); });
      const spots = p.k === 0
        ? [["rounded", [17, 18], 14, 14, -12], ["rect", [28, 36], 12, 12, 15], ["rect", [10, 40], 10, 10, -8]]
        : [["rounded", [21, 24], 14, 14, 10], ["rect", [10, 38], 12, 12, -14], ["rect", [31, 9], 10, 10, 8]];
      return {
        regions: polys.map((poly, i) => ({ poly, role: i % n })),
        appliques: [...prints(spots, fcOf(ctx)), A("circle", p.k ? [33, 42] : [33, 12], 5, 5, 1 % n)],
      };
    },
    steps: ["碎片底布按编号一块块缝起来，先缝成几大块，再把大块拼在一起。", S2],
  },
  {
    id: "merz", style: "collage", name: "阶梯叠贴", counts: [2, 3, 4], difficulty: "入门",
    desc: "印花和几条纯色布条从左上到右下一级级叠压，横平竖直里带一点歪，像施维特斯 1919 年起的《默茨》拼贴。",
    suits: "一两件纯色做底和布条，一到三件有印花",
    needsFocus: true,
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n, hf, ctx = {}) => {
      const regions = p.k === 0 ? [{ poly: rect(0, 0, W, 25), role: 0 }, { poly: rect(0, 25, W, 25), role: 1 % n }] : [{ poly: rect(0, 0, 22, H), role: 0 }, { poly: rect(22, 0, 18, H), role: 1 % n }];
      const bars = p.k === 0
        ? [A("rect", [14, 9], 20, 6, n >= 3 ? 2 : 1, 3), A("rect", [33, 15], 7, 18, 0, -3), A("rect", [17, 43], 16, 5, n >= 3 ? 2 : 0, 4)]
        : [A("rect", [9, 26], 6, 30, n >= 3 ? 2 : 1, -2), A("rect", [27, 9], 18, 6, 0, 4), A("rect", [25, 44], 14, 5, n >= 3 ? 2 : 0, -3)];
      const spots = p.k === 0
        ? [["rect", [13, 18], 13, 13, -6], ["rect", [22, 28], 12, 11, 5], ["rect", [30, 38], 11, 11, -4]]
        : [["rect", [28, 17], 13, 13, 5], ["rect", [19, 28], 12, 12, -6], ["rect", [28, 37], 10, 10, 4]];
      return { regions, appliques: [...bars, ...prints(spots, fcOf(ctx))] };
    },
    steps: [T, "先烫纯色布条，再按编号从上往下烫印花，每块压住上一块的一角；沿边缘缝一圈。"],
  },
  {
    id: "guitar", style: "collage", name: "吉他", counts: [2, 3, 4], difficulty: "入门",
    desc: "几块斜切的色面，一根琴颈、一个圆洞，再贴一块印花，像毕加索 1912–1913 年的纸拼贴《吉他》。",
    suits: "两三件纯色、条纹做底，一件有印花",
    needsFocus: true,
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n, hf, ctx = {}) => {
      let polys = [RECT];
      const lines = p.k === 0 ? [[[0, 18], [40, 34]], [[24, 0], [20, 50]]] : [[[0, 34], [40, 16]], [[14, 0], [19, 50]]];
      lines.forEach(([a, b]) => { polys = cutAll(polys, a, b); });
      const m = p.k ? -1 : 1, X = (x) => (p.k ? W - x : x);
      return {
        regions: polys.map((poly, i) => ({ poly, role: i % n })),
        appliques: [
          A("rect", [X(22), 15], 5, 26, n >= 3 ? 2 : 0, -8 * m), A("circle", [X(28), 25], 8, 8, n >= 3 ? 2 : 1),
          ...prints([["rect", [X(19), 34], 16, 18, 6 * m], ["rect", [X(8), 10], 10, 12, -10 * m], ["rect", [X(33), 44], 9, 9, 12 * m]], fcOf(ctx)),
        ],
      };
    },
    steps: ["四块斜切的底布先两两缝好，再拼成一整块；斜边多用珠针。", "先烫琴颈和圆洞，再烫印花；沿边缘缝一圈。"],
  },
  {
    id: "stamps", style: "collage", name: "邮票", counts: [2, 3, 4], difficulty: "入门",
    desc: "一张张小方块像邮票一样排成几行，每张都斜一点点；印花放在最前面几张。",
    suits: "一件纯色做底，其余的有印花、条纹、格子都行",
    needsFocus: true,
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n, hf, ctx = {}) => {
      const xs = [9, 20, 31], ys = p.k ? [12, 27, 42] : [10, 23, 36];
      const ang = [-4, 3, -2, 5, -5, 2, 4, -3];
      const spots = [];
      for (const y of ys) for (const x of xs) if (spots.length < 8) spots.push(["rect", [x, y], 9, 10, ang[spots.length]]);
      return { regions: [{ poly: RECT, role: 0 }], appliques: prints(spots, fcOf(ctx), (k, c, a) => A("rounded", c, 9, 10, n > 1 ? 1 + (k % (n - 1)) : 0, a)) };
    },
    steps: [T, "邮票都剪成一样大小，按行排好再烫，每张斜一点点；沿边缘缝一圈。"],
  },
  {
    id: "patches", style: "collage", name: "补丁墙", counts: [2, 3, 4], difficulty: "入门",
    desc: "印花剪成补丁，大角度斜着缝在一整块底布上，旁边配几个小徽章，像朋克夹克上的补丁。",
    suits: "一件牛仔或深色纯色做底，一到三件有印花",
    needsFocus: true,
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n, hf, ctx = {}) => {
      const spots = p.k === 0
        ? [["rounded", [14, 15], 15, 15, -15], ["rect", [28, 30], 12, 12, 20], ["circle", [12, 38], 11, 11]]
        : [["rect", [26, 14], 15, 13, 18], ["rounded", [13, 29], 13, 13, -22], ["circle", [28, 40], 11, 11]];
      const acc = (k) => (n > 1 ? 1 + (k % (n - 1)) : 0);
      const badges = p.k === 0
        ? [A("circle", [31, 10], 6, 6, acc(0)), A("rounded", [25, 44], 7, 7, acc(1), 30), A("circle", [6, 26], 5, 5, acc(2))]
        : [A("circle", [9, 9], 6, 6, acc(0)), A("rounded", [33, 27], 7, 7, acc(1), -25), A("circle", [12, 44], 5, 5, acc(2))];
      return { regions: [{ poly: RECT, role: 0 }], appliques: [...prints(spots, fcOf(ctx)), ...badges] };
    },
    steps: [T, S2, "补丁边缘可以用粗线、对比色线缝，更像补丁。"],
  },
  {
    id: "pocket", style: "collage", name: "开口袋", counts: [2, 3, 4], difficulty: "入门",
    desc: "印花剪下来缝成真的口袋，上边留口，可以插一张照片、一张纸条。",
    suits: "一两件纯色做底，一到三件有印花或带口袋的衣服",
    needsFocus: true,
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n, hf, ctx = {}) => ({
      regions: p.k === 0 ? [{ poly: rect(0, 0, W, 30), role: 0 }, { poly: rect(0, 30, W, 20), role: 1 % n }] : [{ poly: rect(0, 0, 26, H), role: 0 }, { poly: rect(26, 0, 14, H), role: 1 % n }],
      appliques: prints(p.k === 0
        ? [["rect", [20, 20], 16, 17], ["rect", [9, 40], 11, 12], ["rect", [31, 40], 10, 11]]
        : [["rect", [13, 24], 16, 18], ["rect", [33, 14], 10, 11], ["rect", [33, 36], 10, 11]], fcOf(ctx)),
    }),
    steps: [T, "口袋贴布四边先锁边或折边，背面不要烫热熔衬，只缝左、右、下三边，上边留口。"],
  },
  {
    id: "newspaper", style: "collage", name: "报纸版面", counts: [2, 3, 4], difficulty: "入门",
    desc: "顶上一条「报头」，下面左边一张大图、右边一栏小图，像毕加索、格里斯 1912–1914 年拼贴里的报纸版面。",
    suits: "一件条纹或纯色做报头，一到三件有印花",
    needsFocus: true,
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n, hf, ctx = {}) => {
      const X = (x) => (p.k ? W - x : x), R = (x, y, w, h) => (p.k ? rect(W - x - w, y, w, h) : rect(x, y, w, h));
      return {
        regions: [{ poly: R(0, 0, 40, 12), role: 0 }, { poly: R(0, 12, 26, 38), role: 1 % n }, { poly: R(26, 12, 14, 38), role: n >= 3 ? 2 : 0 }],
        appliques: [A("rect", [20, 6], 28, 5, 1 % n), ...prints([["rect", [X(13), 30], 18, 18], ["rect", [X(33), 22], 9, 9], ["rect", [X(33), 36], 9, 9]], fcOf(ctx))],
      };
    },
    steps: [T, "报头布条和印花都端正地贴，像排版一样对齐；沿边缘缝一圈。"],
  },
  {
    id: "burst", style: "collage", name: "爆炸框", counts: [2, 3, 4], difficulty: "进阶",
    desc: "底布从中心放射成一圈尖角，印花压在正中，像利希滕斯坦漫画里「砰！」的爆炸框。",
    suits: "两件颜色反差大的纯色或条纹，一件有大印花",
    needsFocus: true,
    presets: [{ c: [20, 24], k: 8 }, { c: [22, 22], k: 6 }],
    build: (p, n, hf, ctx = {}) => {
      const step = 360 / p.k, angles = Array.from({ length: p.k + 1 }, (_, i) => 360 + step / 2 - i * step);
      const regions = fan(RECT, p.c, angles).map((poly, i) => ({ poly, role: n >= 3 && i % 3 === 2 ? 2 : i % 2 }));
      return { regions, appliques: prints([["rounded", p.c, 18, 18], ["rect", [8, 9], 9, 9, 12], ["rect", [32, 43], 9, 9, -12]], fcOf(ctx)) };
    },
    steps: ["放射的几块按顺序两两缝合，所有尖都汇到中心；中心会被印花盖住，不用对得很准。", S2],
  },
  {
    id: "polaroid", style: "collage", name: "相框", counts: [2, 3, 4], difficulty: "入门",
    desc: "每块印花先贴在一块浅色布上当相框（下边留宽一点），再斜着摆，像墙上的拍立得照片。",
    suits: "一件浅色做相框，一件做底，一到三件有印花",
    needsFocus: true,
    presets: [{ k: 0 }, { k: 1 }],
    build: (p, n, hf, ctx = {}) => {
      const regions = splitByLine(RECT, ...(p.k ? [[0, 12], [40, 38]] : [[0, 40], [40, 10]])).map((poly, i) => ({ poly, role: i ? 1 % n : 0 }));
      const spots = p.k ? [[[26, 16], 7], [[13, 26], -6], [[27, 38], 4]] : [[[14, 16], -8], [[27, 28], 7], [[13, 38], 4]];
      const frame = n >= 3 ? 2 : 0, appliques = [];
      spots.slice(0, fcOf(ctx)).forEach(([c, a], k) => {
        const [dx, dy] = rot([0, -1.5], a);
        appliques.push(A("rect", c, 17, 20, frame, a), A("rect", [c[0] + dx, c[1] + dy], 13, 13, `f${k}`, a));
      });
      return { regions, appliques };
    },
    steps: ["先把两块底布沿斜线缝好。", "先烫相框布，再把印花烫在相框上偏上的位置；沿边缘缝一圈。"],
  },
]);
