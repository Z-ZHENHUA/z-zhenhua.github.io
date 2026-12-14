// 假数据：没接 MiniMax 接口时，用这些函数代替模型输出，跑通整个流程。
// 输出格式和真模型约定的一样，接入后只换 api.js 里的实现。

// 识别衣物属性（代替多模态模型）：按照片比例放一个 T 恤的关键点。
// known：用户填的是哪个尺寸；填裤长、腰宽就当裤子认。
export function mockRecognize(id, img, known) {
  const w = img.naturalWidth, h = img.naturalHeight;
  if (known === "裤长" || known === "腰宽") return mockPants(id, img, w, h);
  // 假设衣服居中平铺，衣身高约占照片 85%，宽高比约 0.85；胸宽约为衣长的 0.75，可裁区域在胸宽以内
  const gh = 0.85 * h;
  const gw = Math.min(0.98 * w, gh * 0.85);
  const x0 = (w - gw) / 2, y0 = (h - gh) / 2;
  const P = (fx, fy) => [Math.round(x0 + fx * gw), Math.round(y0 + fy * gh)];
  return {
    id,
    type: "T恤",
    fabric: "棉",
    color: sampleColor(img),
    pattern: "胸前印花",
    imageSize: { w, h },
    keypoints: {
      collarTop: P(0.5, 0.0),
      hemCenter: P(0.5, 1.0),
      shoulderLeft: P(0.12, 0.06),
      shoulderRight: P(0.88, 0.06),
      chestLeft: P(0.06, 0.3),
      chestRight: P(0.94, 0.3),
    },
    usableRegion: {
      x: Math.round(x0 + 0.07 * gw), y: Math.round(y0 + 0.12 * gh),
      w: Math.round(0.86 * gw), h: Math.round(0.84 * gh),
    },
  };
}

// 裤子：可裁区域是罩住两条裤腿的方框，avoid 是方框里不能裁的地方（门襟口袋那一截、两腿中间的空档）
function mockPants(id, img, w, h) {
  const gh = 0.88 * h, gw = Math.min(0.96 * w, gh * 0.5), x0 = (w - gw) / 2, y0 = (h - gh) / 2;
  const P = (fx, fy) => [Math.round(x0 + fx * gw), Math.round(y0 + fy * gh)];
  const R = (fx, fy, fw, fh) => ({ x: Math.round(x0 + fx * gw), y: Math.round(y0 + fy * gh), w: Math.round(fw * gw), h: Math.round(fh * gh) });
  return {
    id, type: "裤子", fabric: "棉", color: sampleColor(img), pattern: "纯色", imageSize: { w, h },
    keypoints: { waistLeft: P(0.12, 0), waistRight: P(0.88, 0), hemLeft: P(0.04, 1), hemRight: P(0.96, 1) },
    usableRegion: R(0.08, 0.3, 0.84, 0.67),
    avoid: [R(0.42, 0.3, 0.16, 0.67)],
  };
}

function sampleColor(img) {
  const c = document.createElement("canvas");
  c.width = c.height = 8;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, img.naturalWidth * 0.35, img.naturalHeight * 0.35, img.naturalWidth * 0.3, img.naturalHeight * 0.3, 0, 0, 8, 8);
  const d = ctx.getImageData(0, 0, 8, 8).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4;
  return colorName(r / n, g / n, b / n);
}

function colorName(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 25) return max > 200 ? "白色" : max < 60 ? "黑色" : "灰色";
  if (r >= g && r >= b) return g > 150 ? "黄色" : "红色";
  if (g >= r && g >= b) return "绿色";
  return "蓝色";
}

// 构图：每种件数有几种布局，「换一个」时轮换。坐标单位 cm，画面 40×50。
const LAYOUTS = {
  1: [[[0, 0, 40, 50]]],
  2: [
    [[0, 0, 20, 50], [20, 0, 20, 50]],
    [[0, 0, 40, 25], [0, 25, 40, 25]],
    [[0, 0, 40, 30], [0, 30, 40, 20]],
  ],
  3: [
    [[0, 0, 20, 50], [20, 0, 20, 25], [20, 25, 20, 25]],
    [[0, 0, 40, 20], [0, 20, 20, 30], [20, 20, 20, 30]],
    [[0, 0, 40, 17], [0, 17, 40, 16], [0, 33, 40, 17]],
  ],
  4: [
    [[0, 0, 20, 25], [20, 0, 20, 25], [0, 25, 20, 25], [20, 25, 20, 25]],
    [[0, 0, 40, 15], [0, 15, 20, 20], [20, 15, 20, 20], [0, 35, 40, 15]],
    [[0, 0, 15, 50], [15, 0, 25, 18], [15, 18, 25, 16], [15, 34, 25, 16]],
  ],
};

const NAMES = "ABCDEFGH";

// 生成挂画方案（代替语言模型）：选布局；有主图案的衣服让图案居中，没有的从可用区域中间裁。
// requiredCutSize 从程序模块传进来，保证裁片尺寸和模板一致。
export function mockPlan(garments, variant, frame, requiredCutSize) {
  const n = garments.length;
  const options = LAYOUTS[n];
  const layout = options[variant % options.length];
  const pieces = layout.map(([x, y, w, h], i) => {
    const g = garments[i % n];
    const piece = { id: NAMES[i], garmentId: g.id, canvasRect: { x, y, w, h }, cutOrigin: { x: 0, y: 0 } };
    const cut = requiredCutSize(piece, frame);
    const u = g.usableRegionCm;
    const clamp = (v, max) => round1(Math.min(Math.max(0, v), Math.max(0, max)));
    if (g.focusCm) {
      // 有主图案：让图案落在这块布露出画面部分的中间
      const inL = x === 0 ? frame.depth : 1, inT = y === 0 ? frame.depth : 1;
      piece.cutOrigin = { x: clamp(g.focusCm.x - inL - w / 2, u.w - cut.w), y: clamp(g.focusCm.y - inT - h / 2, u.h - cut.h) };
    } else {
      piece.cutOrigin = { x: clamp((u.w - cut.w) / 2, u.w - cut.w), y: clamp((u.h - cut.h) / 2.4, u.h - cut.h) };
    }
    return piece;
  });
  const desc = {
    1: "整件衣服的正面铺满画面，保留胸前图案作为主体。",
    2: "两件衣服左右或上下撞色拼接。",
    3: "一件衣服做大块底色，另外两件做小块点缀。",
    4: "四件衣服分区拼接，形成色块构图。",
  }[n];
  return { pieces, composition: desc, layoutIndex: variant % options.length, layoutCount: options.length };
}

// 生成分步指导（代替语言模型）。拼合步骤来自所选构图模板卡片
export function mockGuide(plan, garments, frame) {
  const steps = [];
  const apps = plan.appliques || [];
  const allIds = [...plan.pieces.map(p => p.id), ...apps.map(a => a.id)];
  const tools = ["40×50 cm 油画框一个", "打印好的裁剪模板（按 100% 实际大小打印）", "剪刀、珠针、熨斗", "针线或缝纫机", "钉枪或布用胶"];
  if (apps.length) tools.splice(3, 0, "热熔衬（布店或网上买，单面带胶）");
  steps.push({ title: "准备材料和工具", items: tools, focus: null });
  garments.forEach((g, gi) => {
    const ps = plan.pieces.filter(p => p.garmentId === g.id).map(p => p.id);
    const as = apps.filter(a => a.garmentId === g.id).map(a => a.id);
    const items = [
      "把衣服熨平，正面朝上平铺在桌上。",
      "先用尺子量模板上的 100 mm 校准线，确认打印比例正确。",
    ];
    if (ps.length) items.push(`把纸样 ${ps.join("、")} 照上面的图摆到衣服上，用珠针固定。`);
    if (as.length) items.push(`贴布 ${as.join("、")} 要框住图案：纸样对准图案再固定。`);
    items.push("沿外侧实线剪下，只剪一层布。");
    // cut：这一步裁哪件衣服。页面据此画「在这件衣服的哪里剪」（12-10）
    steps.push({ title: `裁剪第 ${gi + 1} 件衣服`, items, focus: [...ps, ...as], cut: g.id });
  });
  if (plan.pieces.length > 1) {
    steps.push({
      title: `拼底布：${plan.template?.name || "按画面位置拼接"}`,
      items: [
        "把底布按效果图的位置摆好，对一下编号。",
        "相邻两块正面相对，沿虚线（1 cm 缝份）缝合；每条缝都是直线。",
        ...(plan.template?.steps || []).filter(t => !t.includes("贴布") && !t.includes("徽章") && !t.includes("热熔衬")),
      ],
      focus: plan.pieces.map(p => p.id),
    });
    steps.push({ title: "熨开缝份", items: ["把布翻到反面，缝份向两边熨开，让正面平整。"], focus: null });
  }
  if (apps.length) {
    steps.push({
      title: "烫贴布",
      items: [
        "把热熔衬带胶的一面贴在贴布背面，用熨斗压 10～15 秒（不来回推），放凉后撕掉衬纸。",
        "按效果图把贴布摆到底布上，确认位置后用熨斗压牢。",
        "沿贴布边缘用锯齿线车一圈，或者手缝一圈，防止脱线。",
      ],
      focus: apps.map(a => a.id),
    });
  }
  steps.push({
    title: "绷到油画框上",
    items: [
      "把布正面朝上盖在油画框正面，对齐画面位置。",
      `四边各多出约 ${frame.depth} cm，折到框的侧边。`,
      "先固定四条边的中点，再向四个角依次固定。",
      "用钉枪钉在侧边，或者用布用胶粘在侧边，不翻到背面。",
    ],
    focus: null,
  });
  steps.push({ title: "处理四个角", items: ["角上多出的布向内折成斜角，压平后固定在侧边。", "检查正面是否平整，拉紧松的地方。"], focus: null });
  steps.push({ title: "挂上墙", items: ["在框背后装挂钩或直接挂在钉子上。", "做好了。"], focus: allIds });
  return steps;
}

function round1(v) { return Math.round(v * 10) / 10; }
