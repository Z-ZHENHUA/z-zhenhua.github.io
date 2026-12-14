// 布哩 Ply · 旧衣改造助手：页面流程（第二十七版，12-11 接 Agent、加识别确认和对话修改）
// 流程：首页 → 选衣服（我的衣橱）→ [识别确认] → 改成什么 → 效果图（Agent 出三幅，挑一幅、和布哩对话修改）→ 确认方案 → 纸样 → 制作 → 完成
// 另有三类状态页：加载（布哩在想）、空状态、出错。菜单里的「界面一览」可以直接打开它们。
// 衣服 1～4 固定对应靛蓝、砖红、芥末黄、灰绿，效果图、纸样、指导里都用同一个颜色。
// 识别、出方案、改方案都走 api.js；效果图、纸样、PDF 是程序真算出来的。
import { recognizeGarment, generateGuide, streamPlan, PlanError, PLAN_ERR_TEXT, photoForAgent, modelInfo, USE_MOCK_RECOGNIZE, demoCombos, demoHasMore, demoChatOptions, demoChatHint, demoNote } from "./api.js?v=demo12132316";
import { estimateSizes } from "./lib/size.js?v=2";
import { validatePolyPlan, buildPolyTemplate, renderPolyPdf } from "./lib/poly-template.js";
import { MiniPDF } from "./lib/mini-pdf.js?v=1";
import { cutPolygon, bbox, appliqueOutline } from "./lib/geometry.js";
import { drawEffect } from "./render.js?v=2";
import { buildGuide } from "./lib/guide.js?v=41";
import { mockPolyPlan } from "./planner.js?v=3";
import { STYLES, STYLE_BY_ID } from "./styles.js?v=3";
import { saveMine, listMine, removeMine, clearMine } from "./lib/store.js?v=1";

// 12-12：「选风格」和「效果图」合成一页（第 3 步），第 4 步不再单独出现，顶栏进度跳过它
const STEP_T = ["", "选衣服", "改成什么", "挑一幅画", "挑一幅画", "确认方案", "纸样", "跟着做", "完成"];
const BACK = [null, 0, 1, 2, 3, 3, 5, 6, null];
const FLOW_N = 6; // 顶栏进度：选衣服到跟着做，共 6 段（第 4 步并进第 3 步）
const SHOWN = (n) => (n >= 4 ? n - 1 : n); // 内部步骤号 → 顶栏显示的第几步
const KNOWN = ["衣长", "肩宽", "胸宽", "裤长", "腰宽"];
const SEAM = 1;
// 效果图的边框：五种可选（效果图永远是「带框挂在墙上」，不再分画面 / 挂墙两种视图）
const FRAMES = [
  { id: "oak", name: "原木" },
  { id: "walnut", name: "胡桃木" },
  { id: "white", name: "纯白" },
  { id: "brass", name: "黄铜" },
  { id: "linen", name: "靛蓝布" },
];
const MAX = 4;    // 衣服件数上限
const GCOLORS = ["#34506F", "#B5573C", "#C99A3C", "#7E9279"];
const A = "assets/ui/";
// 布哩的姿势图（12-12 夜，反重力用 Nano Banana 照封面布哩生成，抠成透明底）：缝布 / 开心 / 被线缠住，只轻轻浮动
const plyAnim = (name, cls = "") => `<img class="plyst ${cls}" src="${A}gen-anim/ply-${name}-still.png" alt="" aria-hidden="true">`;

const ICON = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  down: '<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 015.5 7h2l1.5-2h6L16.5 7h2A1.5 1.5 0 0120 8.5v9a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 17.5z"/><circle cx="12" cy="13" r="3.5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  print: '<path d="M7 9V4h10v5M7 17H5a1 1 0 01-1-1v-6a1 1 0 011-1h14a1 1 0 011 1v6a1 1 0 01-1 1h-2"/><rect x="7" y="14" width="10" height="6" rx="1"/>',
  refresh: '<path d="M19 12a7 7 0 11-2.05-4.95M19 4v4h-4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  frame: '<rect x="5" y="3.5" width="14" height="17" rx="1"/><rect x="8" y="6.5" width="8" height="11"/>',
  wall: '<path d="M3 20h18M6 20v-3h12v3"/><rect x="8" y="4" width="8" height="9" rx=".5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  layers: '<path d="M12 4l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4M4 16l8 4 8-4"/>',
  scissors: '<circle cx="6.5" cy="17" r="2.5"/><circle cx="17.5" cy="17" r="2.5"/><path d="M8.3 15.3L17 4M15.7 15.3L7 4"/>',
  iron: '<path d="M3 17h17a1 1 0 001-1 7 7 0 00-7-7H8L6 6H4"/><path d="M8 13h.01"/>',
  needle: '<path d="M5 19L18 6"/><ellipse cx="18.5" cy="5.5" rx="1.2" ry="2.2" transform="rotate(45 18.5 5.5)"/><path d="M3 21c3-1 3-4 6-4"/>',
  staple: '<rect x="3" y="9" width="18" height="6" rx="2"/><path d="M7 9V7h10v2"/>',
  sheet: '<path d="M7 3.5h7l4 4V20a.5.5 0 01-.5.5h-10A.5.5 0 017 20z"/><path d="M14 3.5V8h4"/>',
  book: '<path d="M5 5a2 2 0 012-2h11v15H7a2 2 0 00-2 2zM5 20a2 2 0 002 2h11"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5a2.5 2.5 0 015 .3c0 1.7-2.5 2-2.5 3.7M12 16.5h.01"/>',
  chat: '<path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-8l-4 3v-3H5a1 1 0 01-1-1V6a1 1 0 011-1z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',
  pillow: '<path d="M5 7c2-1.5 12-1.5 14 0 1.5 3 1.5 7 0 10-2 1.5-12 1.5-14 0-1.5-3-1.5-7 0-10z"/><path d="M9 12h6" stroke-dasharray="1.5 2"/>',
  tote: '<path d="M5 9h14l-1 11H6z"/><path d="M9 9V7a3 3 0 016 0v2"/>',
  coaster: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="5" stroke-dasharray="1.5 2"/>',
  save: '<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5"/><path d="M5 15v3.5A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5V15"/>',
  home: '<path d="M4 11l8-6.5 8 6.5M6 9.5V20h12V9.5"/>',
};
const ic = (k, cls = "") => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

// 「关于布哩」里那两行：按现在的实际情况写。假模型（FAKE_MODEL=1）时如实写「当前是演示用的假模型」。
function modelLines() {
  const rec = USE_MOCK_RECOGNIZE ? "规则模拟" : modelInfo.recognizeFake ? "假模型" : modelInfo.recognizeModel || "MiniMax 模型";
  const plan = modelInfo.planFake ? "假模型" : modelInfo.planModel || "MiniMax 模型";
  const fake = modelInfo.recognizeFake || modelInfo.planFake;
  return { rec, plan, fake };
}

const app = document.getElementById("app");
const topEl = document.getElementById("top");
const shell = document.getElementById("shell");
const S = newState();
let lastStep = -1;
let cur = null;
// 电脑上手机壳固定 390×844，按窗口高度等比缩小，比例不变；窄屏（真手机）铺满，不缩放
function fitShell() {
  const k = innerWidth <= 500 ? 1 : Math.min(1, (innerHeight - 40) / 844, (innerWidth - 40) / 390);
  shell.style.zoom = k === 1 ? "" : k.toFixed(3);
  shell.style.setProperty("--sh", shell.clientHeight + "px"); // 主角的高度按手机壳的实际高度算
  fitAll();
}
// 画布按容器里能放下的最大尺寸显示（保持比例）；窗口变了就重算
function fitCanvas(cv, box, pad = 22) {
  if (!cv || !box || !cv.width) return;
  const k = Math.min((box.clientWidth - pad) / cv.width, (box.clientHeight - pad) / cv.height);
  if (!(k > 0)) return;
  cv.style.width = Math.max(1, Math.round(cv.width * k)) + "px";
  cv.style.height = Math.max(1, Math.round(cv.height * k)) + "px";
}
function fitAll() { cur?.querySelectorAll("canvas[data-fit]").forEach(cv => fitCanvas(cv, cv.closest(".hang, .fig"))); }
addEventListener("resize", fitShell);
fitShell();

function newState() {
  return { step: 0, special: null, cat: "全部", moreOpen: false, picked: [], garments: [], frame: { w: 40, h: 50, depth: 2.5 },
    item: "hanging", frameStyle: "oak", seed: Math.floor(Math.random() * 2 ** 31), previews: null, seenStyles: [], styleIdx: 0, plan: null, variant: 0, focus: null,
    closetOpen: false, paper: "A4", pages: null, guide: null, guideIdx: 0, doneSteps: {}, errors: [], saved: false,
    // Agent：会话、当前方案编号、每一版（退回上一版用）
    sessionId: null, curPlanId: null, versions: [], planMore: false, chatBusy: false, confirmQueue: null, confirmIdx: 0 };
}

// ---------- 埋点 ----------
function track(event, data = {}) {
  try { // 存储满、无痕模式、记录坏了都不能挡住按钮
    const rec = { t: new Date().toISOString(), event, ...data };
    const all = JSON.parse(localStorage.getItem("wjqy-events") || "[]");
    all.push(rec); localStorage.setItem("wjqy-events", JSON.stringify(all.slice(-500)));
  } catch {}
}
async function timed(node, fn) {
  const t0 = performance.now();
  try { const r = await fn(); track("model_call", { node, ms: Math.round(performance.now() - t0), ok: true }); return r; }
  catch (e) { track("model_call", { node, ms: Math.round(performance.now() - t0), ok: false, error: e.message }); throw e; }
}

// ---------- 小工具 ----------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const gIdx = (id) => S.garments.findIndex(g => g.id === id);
const gColor = (id) => GCOLORS[Math.max(0, gIdx(id)) % 4];
const gLabel = (g) => g.name || `衣服 ${gIdx(g.id) + 1}`;
// 流程页的开头：标题 22 / 500 / 字距 .06em 居中，下面一行 13px 的说明；right 是右上角的图标按钮，link 是标题下面的一行文字链接
const lead = (t, sub = "", right = "", link = "") => `<div class="lead u"><h1 class="lead__t">${t}</h1>${sub ? `<p class="lead__s">${sub}</p>` : ""}${link}${right ? `<span class="lead__r">${right}</span>` : ""}</div>`;
function toast(text, icon = "check") {
  shell.querySelectorAll(".toast").forEach(n => n.remove());
  const t = document.createElement("div");
  t.className = "toast"; t.innerHTML = ic(icon) + esc(text);
  shell.appendChild(t); setTimeout(() => t.remove(), 2500);
}
function inPoly([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const apName = (a) => ({ circle: "圆形", rounded: "圆角方形", rect: "方形" }[a.shape] || "剪形");

// 效果图：render.js 画好后裁掉四周的透明边，只留画面（点选坐标同步平移）
function drawArt(canvas, plan, garments, opts = {}) {
  const tmp = document.createElement("canvas");
  const labels = drawEffect(tmp, plan, garments, S.frame, { colors: GCOLORS, tight: true, labelScale: 2, ...opts });
  const cut = opts.bare ? 26 : 22; // bare：连最外圈的墨线框一起裁掉，放进实木画框里用
  canvas.width = tmp.width - cut * 2; canvas.height = tmp.height - cut * 2;
  canvas.getContext("2d").drawImage(tmp, -cut, -cut);
  return labels.map(l => ({ ...l, poly: l.poly.map(([x, y]) => [x - cut, y - cut]) }));
}

// ---------- 样例库 ----------
let SAMPLES = [];
const samplesReady = fetch("samples/samples.json?v=21", { cache: "no-store" }).then(r => r.ok ? r.json() : []).then(d => (SAMPLES = d)).catch(() => (SAMPLES = []));
const loadImg = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error("图片加载失败")); im.src = src; });
const imgCache = {};
async function sampleGarment(sid, i) {
  const x = SAMPLES.find(y => y.id === sid);
  const img = imgCache[sid] ||= await loadImg(`samples/${x.file}`);
  const recog = structuredClone(x.recog); recog.id = `g${i + 1}`;
  const g = { id: `g${i + 1}`, sample: sid, name: x.name, url: img.src, img, recog, knownName: x.known.name, knownCm: String(x.known.cm) };
  computeSizes(g);
  return g;
}
function computeSizes(g) {
  try { g.sizes = estimateSizes(g.recog, { name: g.knownName, cm: parseFloat(g.knownCm) }); g.sizeError = null; }
  catch (e) { g.sizes = null; g.sizeError = e.message; }
}
function gsOf(garments = S.garments) {
  return garments.map(g => {
    const u = g.recog.usableRegion, k = g.sizes.cmPerPx, f = g.recog.focus;
    // isPants 看关键点，不看 avoid：avoid 是「这里不能裁」的小矩形，衬衫的门襟、口袋也会返回，不能当成裤子的记号
    return { id: g.id, usableRegionCm: g.sizes.usableRegionCm, avoidCm: (g.recog.avoid || []).map(r => ({ x: (r.x - u.x) * k, y: (r.y - u.y) * k, w: r.w * k, h: r.h * k })), focusCm: f ? { x: (f[0] - u.x) * k, y: (f[1] - u.y) * k } : null, type: g.recog.type, color: g.recog.color, pattern: g.recog.pattern, isPants: !!g.recog.keypoints?.waistLeft };
  });
}

// ---------- 顶栏：透明，中间一根针脚进度线（走过的部分靛蓝，针停在当前位置），不显示「1/7」 ----------
function header() {
  const home = S.step === 0 && !S.special;
  shell.classList.toggle("on-home", home);
  topEl.className = "top" + (home ? " top--home" : "");
  if (home) {
    topEl.innerHTML = `<div class="cap"><button class="iconbtn" id="menu" aria-label="菜单">${ic("menu")}</button>
      <span class="cap__title">旧衣改造助手</span><button class="iconbtn" id="more" aria-label="更多">${ic("more")}</button></div>`;
    topEl.querySelector("#menu").onclick = openMenu;
    topEl.querySelector("#more").onclick = openMore;
    return;
  }
  if (S.special) {
    topEl.innerHTML = `<div class="nav"><button class="iconbtn" id="back" aria-label="返回">${ic("back")}</button><div class="nav__title">${esc(S.special.title)}</div><span></span></div>`;
    topEl.querySelector("#back").onclick = () => { const b = S.special.back; S.special = null; b ? b() : render({ anim: "back" }); };
    return;
  }
  const n = S.step, d = SHOWN(n), inFlow = n >= 1 && n <= 7, guide = n === 7 && S.guide;
  const back = BACK[n] != null ? `<button class="iconbtn" id="back" aria-label="返回">${ic("back")}</button>` : `<button class="iconbtn" id="home" aria-label="回首页">${ic("home")}</button>`;
  // 跟着做：同一根针脚线，分成一段一段，点哪段去哪步
  const line = guide
    ? `<div class="gline" style="--n:${S.guide.length};--at:${S.guideIdx}" role="progressbar" aria-valuemin="1" aria-valuemax="${S.guide.length}" aria-valuenow="${S.guideIdx + 1}" aria-label="制作步骤，共 ${S.guide.length} 步">${S.guide.map((x, k) => `<button class="${k <= S.guideIdx ? "on" : S.doneSteps[k] ? "was" : ""} ${k && S.guide[k - 1].phase !== x.phase ? "gap" : ""}" data-st="${k}" aria-label="第 ${k + 1} 步：${esc(x.title)}"></button>`).join("")}<i class="nline__needle">${NEEDLE}</i></div>`
    : inFlow
      ? `<div class="nline nav__line" style="--p:${((d - 1) / (FLOW_N - 1)).toFixed(3)}" role="progressbar" aria-valuemin="1" aria-valuemax="${FLOW_N}" aria-valuenow="${d}" aria-label="第 ${d} 步，共 ${FLOW_N} 步：${STEP_T[n]}"><i class="nline__sewn"></i><i class="nline__needle">${NEEDLE}</i></div>`
      : `<div></div>`;
  topEl.innerHTML = `<div class="nav">${back}${line}<span class="nav__sp"></span></div>
    <p class="sr-only">${guide ? `制作第 ${S.guideIdx + 1} 步，共 ${S.guide.length} 步：${esc(S.guide[S.guideIdx].title)}` : inFlow ? `第 ${d} 步，共 ${FLOW_N} 步：${STEP_T[n]}` : STEP_T[n] || ""}</p>`;
  topEl.querySelectorAll("[data-st]").forEach(x => x.onclick = () => { S.guideIdx = +x.dataset.st; S.cutFocus = null; render({ anim: "fade" }); });
  const b = topEl.querySelector("#back");
  if (b) b.onclick = () => (n === 1 && S.closetOpen) ? (nav++, S.closetOpen = false, render({ anim: "back" })) : go(BACK[n]);
  const h = topEl.querySelector("#home");
  if (h) h.onclick = () => { nav++; abortPlan(); Object.assign(S, newState()); render(); };
  setTimeout(syncGuard, 0);
}

// ---------- 渲染：一屏一步 ----------
function mount(dir) {
  const el = document.createElement("section");
  el.className = `scr in-${dir}`;
  const old = cur;
  app.appendChild(el);
  if (old) { old.classList.add("out"); setTimeout(() => old.remove(), 280); }
  app.querySelectorAll(".scr.out").forEach(n => { if (n !== old) n.remove(); });
  cur = el;
  return el;
}
function addTileTip() {
  if (S.pages.some(x => x.items.some(it => it.tile))) S.guide.find(x => x.kind === "paper").items.push("分成几张打的大布块，把十字标记对齐，粘成一整张。");
}
// 做手工要两三个小时，中途切走、刷新也不能丢：从确认方案到跟着做，每换一屏存一次
const DRAFT = "ply-draft";
function saveDraft() {
  if (!(S.step >= 5 && S.step <= 7) || !S.plan || S.special) return;
  try { localStorage.setItem(DRAFT, JSON.stringify({ v: 1, t: Date.now(), step: S.step, picked: S.picked, plan: S.plan, name: workName(), style: S.style,
    frameStyle: S.frameStyle, paper: S.paper, guideIdx: S.guideIdx, doneSteps: S.doneSteps, pdfDone: !!S.pdfDone, total: S.guide?.length || 0 })); } catch {}
}
const readDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT) || "null"); return d?.v === 1 && d.plan ? d : null; } catch { return null; } };
const dropDraft = () => { try { localStorage.removeItem(DRAFT); } catch {} };
async function resumeDraft(d) {
  const t = ++nav;
  const l = loading("把上次的那幅拿出来", ["找到你选的衣服", "铺开上次的方案"]);
  try {
    await Promise.all([samplesReady, cutsReady]);
    const gs = await Promise.all(d.picked.map((id, i) => id.startsWith("u") ? shotGarment(id, i) : sampleGarment(id, i)));
    if (gs.some(g => !g.recog || !g.sizes)) throw new Error("衣服找不到了");
    await l.done();
    if (t !== nav) return;
    Object.assign(S, newState(), { picked: d.picked, garments: gs, plan: d.plan, style: d.style, frameStyle: d.frameStyle, paper: d.paper,
      versions: [{ plan: d.plan, name: d.name }], guideIdx: d.guideIdx || 0, doneSteps: d.doneSteps || {}, pdfDone: d.pdfDone, saved: false });
    if (d.step >= 6) { S.pages = buildPolyTemplate(S.plan, S.frame, SEAM, garmentNames(), S.paper); S.guide = buildGuide(S.plan, S.garments, S.frame, SEAM); addTileTip(); }
    // 续做后点「再改改」回到效果图：直接显示这一幅，不重新花钱出一批（会话已经过期，想改就在那页重新拼）
    S.previews = [{ planId: null, name: d.name, plan: d.plan, versions: S.versions }]; S.styleIdx = 0;
    track("resume_draft", { step: d.step, guideIdx: d.guideIdx });
    go(d.step);
  } catch (e) {
    if (t !== nav) return;
    dropDraft(); track("resume_fail", { msg: e.message });
    Object.assign(S, newState()); render(); toast("上次那幅找不回来了，重新开始一幅吧", "info");
  }
}
function render({ anim } = {}) {
  closeSheet();
  header();
  const dir = anim || (S.step > lastStep ? "fwd" : S.step < lastStep ? "back" : "fade");
  const el = mount(dir);
  lastStep = S.step;
  if (S.step !== 7 || S.special) wakeLock(false); // 制作页自己申请常亮，其他页释放
  saveDraft();
  const fn = S.special ? S.special.draw : SCREENS[S.step];
  stagger(el);
  Promise.resolve(fn(el)).then(() => { stagger(el);  }).catch(err => { console.error(err); showError("crash", { detail: err.message }); });
}
// 主角（.u--hero）先到，文字后到
function stagger(el) { let i = 0; el.querySelectorAll(".u").forEach(n => n.style.setProperty("--i", n.classList.contains("u--hero") ? 0 : Math.min(++i, 8))); }
// nav：每换一屏加 1。异步的活（识别、出纸样、等方案）做完要跳页前先看一眼 nav 变没变，用户已经走了就不再把人拽回来
let nav = 0;
function go(step) { nav++; abortPlan(); S.step = step; S.errors = []; S.special = null; render(); }
// 手机的返回手势 / 返回键（12-12）：不在首页、或开着弹窗时，历史里垫一层；按返回就做页面里的「返回」，不直接退出网页
let guarded = false;
const IS_WX = /MicroMessenger/i.test(navigator.userAgent);
const IS_TOUCH = matchMedia("(pointer: coarse)").matches;
function syncGuard() {
  const need = !(S.step === 0 && !S.special) || !!shell.querySelector(".sheet");
  if (need && !guarded) { try { history.pushState({ ply: 1 }, ""); guarded = true; } catch {} }
}
addEventListener("popstate", () => {
  guarded = false;
  if (shell.querySelector(".sheet")) closeSheet();
  else if (S.step === 0 && !S.special) { history.back(); return; } // 首页：真的退出
  else if (S.step === 7 && !S.special && S.guideIdx > 0) { S.guideIdx--; S.cutFocus = null; render({ anim: "back" }); }
  else (topEl.querySelector("#back") || topEl.querySelector("#home"))?.click();
  setTimeout(syncGuard, 0);
});
// 一屏的骨架：中间滚动，底部操作栏固定
const frame = (main, bar = "") => `<div class="scr__main">${main}</div>${bar ? `<div class="scr__bar">${bar}</div>` : ""}`;

// ---------- 加载：布哩在中间浮着，下面一条缝线一针一针缝过去 ----------
// 12-10 ZH 嫌原来的（虚线圈 + 打勾清单）难看，重做：和首页同一个布哩视频、同一种柔光；
// 进度是一条缝线，缝到哪一步，线下面只显示这一步在做什么。
const NEEDLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21L19.5 4.5"/><ellipse cx="20" cy="4" rx="1.3" ry="2.4" transform="rotate(45 20 4)"/></svg>';
// 等待页的小布球：一打开就把视频下好放在内存里，等待页一出来就能看到它
let plyLoop = "assets/ply-loop.mp4";
fetch(plyLoop).then(r => r.ok ? r.blob() : null).then(b => { if (b) plyLoop = URL.createObjectURL(b); }).catch(() => {});
function loading(title, ticks = [], sub = "") {
  closeSheet();
  const el = mount("fade");
  const steps = ticks.length ? ticks : [sub || "马上就好"];
  el.innerHTML = `<div class="load">
    <div class="load__stage"><i class="load__glow"></i>
      <video class="load__ply" src="${plyLoop}" muted autoplay loop playsinline aria-hidden="true"></video>
      <i class="load__shadow"></i></div>
    <p class="load__t">${esc(title)}</p>
    <div class="nline" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="0">
      <i class="nline__sewn"></i><i class="nline__needle">${NEEDLE}</i></div>
    <p class="load__tick" aria-live="polite"><span>${esc(steps[0])}</span></p>
    <p class="load__n">1 / ${steps.length}</p></div>`;
  const v = el.querySelector("video"); v.muted = true; v.play().catch(() => {});
  const line = el.querySelector(".nline"), tick = el.querySelector(".load__tick"), num = el.querySelector(".load__n");
  let k = 0;
  const show = (i, frac) => {
    line.style.setProperty("--p", frac); line.setAttribute("aria-valuenow", i);
    if (i < steps.length) { tick.innerHTML = `<span>${esc(steps[i])}</span>`; num.textContent = `${i + 1} / ${steps.length}`; }
  };
  requestAnimationFrame(() => show(0, .5 / steps.length));
  const timer = setInterval(() => { if (!el.isConnected) return clearInterval(timer); if (k < steps.length - 1) { k++; show(k, (k + .5) / steps.length); } }, 700);
  return { async done() {
    clearInterval(timer);
    while (k < steps.length - 1) { k++; show(k, (k + .5) / steps.length); await wait(220); }
    show(steps.length, 1); tick.innerHTML = "<span>好了</span>"; num.textContent = "";
    await wait(420);
  } };
}

// ---------- 等待页：布哩 + 针线不变；下面一句主话 + 最近 3 条真实步骤（淡出上移） ----------
// 句子只来自服务器发来的事件（runTurn 的 emit），不写死假进度；句子里用真实衣服名。
const WAIT_FIRST = "先看看这几件衣服的颜色和大小。";
function planWait(title) {
  closeSheet();
  const el = mount("fade");
  el.innerHTML = `<div class="load">
    <div class="load__stage"><i class="load__glow"></i>
      <video class="load__ply" src="${plyLoop}" muted autoplay loop playsinline aria-hidden="true"></video>
      <i class="load__shadow"></i></div>
    <p class="load__t">${esc(title)}</p>
    <div class="nline" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i class="nline__sewn"></i><i class="nline__needle">${NEEDLE}</i></div>
    <p class="load__now" aria-live="polite"><span>${esc(WAIT_FIRST)}</span></p>
    <ol class="load__hist"></ol></div>`;
  const v = el.querySelector("video"); v.muted = true; v.play().catch(() => {});
  const line = el.querySelector(".nline"), now = el.querySelector(".load__now"), hist = el.querySelector(".load__hist");
  let last = WAIT_FIRST, n = 0, quiet = 0, calmI = 0;
  requestAnimationFrame(() => { line.style.setProperty("--p", .06); });
  const calm = ["这几件花色挺丰富，我多试了几种拼法。", "再等我一下，正在比哪种更好看。", "快好了，在把布料算准。"];
  const idle = setInterval(() => {
    if (!el.isConnected) return clearInterval(idle);
    if (++quiet >= 12) { quiet = 0; this_push(calm[calmI++ % calm.length], true); }
  }, 1000);
  const this_push = (text, soft) => api.push(text, soft);
  const api = {
    el,
    push(text, soft = false) {
      if (!soft) quiet = 0;
      if (!text || text === last) return;
      // 上一句主话退到下面那一摞里（淡出上移），只留最近 3 条
      const li = document.createElement("li");
      li.innerHTML = `<span>${esc(last)}</span>`;
      hist.prepend(li);
      // 只留最近 3 条：多出来的旧步骤淡出上移
      for (const old of [...hist.children].slice(3)) { old.classList.add("out"); setTimeout(() => old.remove(), 300); }
      last = text;
      now.innerHTML = `<span>${esc(text)}</span>`;
      n++;
      const p = Math.min(.9, .1 + n * .12);
      line.style.setProperty("--p", p); line.setAttribute("aria-valuenow", Math.round(p * 100));
    },
  };
  return api;
}
// 事件 → 一句人话（文案第 8 条，句子里换成真实衣服名）。prevFail：上一条是试排失败，这次是换了一件再试。
let okCount = 0; // 这一轮排成功了几幅（等待页按第几幅来说）
const NTH = ["第一幅", "第二幅", "第三幅", "第四幅", "第五幅"];
function stepText(e, prevFail) {
  if (!e || !e.tool) return null; // 模型的备注（note）没有工具名，不算一步
  const g = e.garmentName || (e.garments && e.garments[0]) || "";
  switch (e.tool) {
    case "lookup_garment": return g ? `看看${g}的颜色和大小。` : WAIT_FIRST;
    case "list_cards": return "给这几块布挑合适的拼法。";
    case "try_layout":
      if (!e.ok) return `${g || "这件衣服"}布不够大，换个拼法。`;
      okCount++;
      if (okCount < 0) return prevFail ? "换了个拼法，这次布够裁了。" : "新拼法排好了，布料刚好够裁。"; // 对话修改：只有一幅
      return prevFail ? `换了个拼法，${NTH[okCount - 1] || "这一幅"}布够裁了。` : `${NTH[okCount - 1] || "又一幅"}排好了，布料刚好够裁。`;
    case "modify_plan": return e.ok ? "按你的意思调好了，布够裁。" : `${g || "这件衣服"}布不够这么改，我再想想。`;
    case "submit": return null; // 提交成功不说，等结果里按实际幅数说
    default: return null;
  }
}
const plansLine = (n) => (n >= 3 ? "三幅都拼好了，拿给你看看。" : n === 2 ? "两幅都拼好了，拿给你看看。" : n === 1 ? "拼好一幅，拿给你看看。" : "这几块布还差一点，拼不满一幅画。");

// 正在进行的出方案请求：用户返回、离开等待页时中断（服务器在连接断开后也不再调模型）
let planAbort = null;
function abortPlan() { if (planAbort) { planAbort.abort(); planAbort = null; } }
// 衣服的 cm 数据 + 504 px 的 JPEG 照片
function planBody() {
  return {
    garments: gsOf().map((g, i) => ({ ...g, photo: S.garments[i]?.img ? photoForAgent(S.garments[i].img) : null })),
    frame: S.frame, seam: SEAM, seen: seenCards(), picked: S.picked,
  };
}
// 发请求并把每一步翻译成句子。返回 { r, w }；出错抛出去（AbortError 表示用户走了，调用方不显示错误）
async function askAgent(path, body, title) {
  okCount = 0;
  const w = planWait(title);
  const ac = planAbort = new AbortController();
  let prevFail = false;
  try {
    const r = await streamPlan(path, body, {
      signal: ac.signal,
      onEvent: (e) => { const t = stepText(e, prevFail); if (e.tool === "try_layout") prevFail = !e.ok; if (t) w.push(t); },
    });
    return { r, w };
  } finally { if (planAbort === ac) planAbort = null; }
}

// ---------- 出方案出错：一句人话 + 「再试一次」（12-12 ZH 定：不再给「先看程序排的」） ----------
function showPlanError(err) {
  const kind = err instanceof PlanError ? err.kind : "server";
  track("plan_error", { kind });
  if (kind === "session") { S.sessionId = null; S.planMore = false; } // 会话过期：再试就重新出一批
  const text = err instanceof PlanError ? err.message : PLAN_ERR_TEXT.server;
  S.special = {
    title: "拼画", back: () => { S.special = null; go(1); },
    draw: (root) => {
      root.innerHTML = `<div class="state state--err">
        <div class="state__pic">${plyAnim("oops")}</div>
        <p class="h2">这次没拼出来</p><p class="body">${esc(text)}</p>
        <div class="state__act"><button class="btn btn--primary btn--pill" id="retry">再试一次</button></div></div>`;
      root.querySelector("#retry").onclick = () => { S.special = null; S.previews = null; S.plan = null; render({ anim: "fade" }); };
    },
  };
  render({ anim: "fade" });
}

// ---------- 出错 ----------
const ERRORS = {
  recognize: { title: "照片我没看清", text: "把衣服正面朝上铺平，光线亮一点，从正上方拍全。", code: "没看清衣服的轮廓",
    acts: [["primary", "重新拍一件", () => { go(1); openShoot(); }], ["ghost", "回衣橱换一件", () => go(1)]] },
  plan: { title: "这几块布不够拼一幅画", text: "能裁的布铺不满 40×50 cm 的画框，添一件大点的旧衣服再试试。", code: "能裁的面积不够",
    acts: [["primary", "回去加衣服", () => go(1)], ["ghost", "再拼一次", () => go(3)]] },
  network: { title: "网络断了一下", text: "检查一下网络，再回到纸样那里试试。", code: "网络没连上",
    acts: [["primary", "回到纸样", () => render({ anim: "back" })]] },
  crash: { title: "我被线头缠住了", text: "这里出了点小岔子。你做到的进度还在，退回上一步再试就好。", code: "这一步暂时打不开",
    acts: [["primary", "回到上一步", () => go(BACK[S.step] ?? 0)], ["ghost", "回首页", () => { Object.assign(S, newState()); render(); }]] },
};
function errorHtml(kind, detail) {
  const e = ERRORS[kind];
  return `<div class="state state--err">
    <div class="state__pic">${plyAnim("oops")}</div>
    <p class="h2">${esc(e.title)}</p><p class="body">${esc(e.text)}</p>
    <span class="state__code">${esc(detail || e.code)}</span>
    <div class="state__act">${e.acts.map(([k, t], i) => k === "primary" ? `<button class="btn btn--primary btn--pill" data-act="${i}">${esc(t)}</button>` : `<button class="link" data-act="${i}">${esc(t)}</button>`).join("")}</div></div>`;
}
// 出错页左上角的返回：照片没看清、网络问题留在原步骤；布不够回到效果图；其他回上一步
const ERR_BACK = { recognize: () => render({ anim: "back" }), plan: () => go(3), network: () => render({ anim: "back" }), crash: () => go(BACK[S.step] ?? 0) };
function showError(kind, { detail, title } = {}) {
  track("error_page", { kind });
  S.special = { title: title || STEP_T[S.step] || "出错了", back: title ? null : ERR_BACK[kind], draw: (root) => {
    root.innerHTML = errorHtml(kind, detail);
    root.querySelectorAll("[data-act]").forEach(b => b.onclick = () => { S.special = null; ERRORS[kind].acts[+b.dataset.act][2](); });
  } };
  header();
  const el = mount("fade");
  S.special.draw(el);
}

// ---------- 空状态 ----------
const EMPTY_PIC = `<img src="${A}prop-folded.png" alt="">`; // 和首页同一件叠好的旧衣
const emptyHtml = (title, text, btn) => `<div class="empty u"><div class="empty__pic">${EMPTY_PIC}</div><p class="h2">${esc(title)}</p><p class="body">${esc(text)}</p>${btn ? `<button class="btn btn--primary btn--pill" id="emptyBtn">${esc(btn)}</button>` : ""}</div>`;

// ---------- 弹出层 ----------
function openSheet(html, cls = "") {
  closeSheet();
  const el = document.createElement("div");
  el.className = "sheet";
  el.innerHTML = `<div class="sheet__panel ${cls}"><i class="sheet__grab"></i>${html}</div>`;
  el.addEventListener("click", (e) => { if (e.target === el) closeSheet(); });
  shell.appendChild(el);
  el.querySelectorAll("[data-close]").forEach(b => b.onclick = closeSheet);
  syncGuard();
  return el;
}
function closeSheet() { shell.querySelectorAll(".sheet").forEach(n => n.remove()); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
const sheetHead = (title) => `<div class="sheet__head"><p class="h2">${esc(title)}</p><button class="iconbtn" data-close aria-label="关闭">${ic("close")}</button></div>`;

const SCREENS = [screenHome, screenDemoPick, screenMake, screenStyle, screenStyle, screenConfirm, screenPattern, screenGuide, screenDone];

// ================= 1 首页 =================
// 首页的布哩是视频（MiniMax-H3 生成，5 秒无缝循环）
const plyVid = document.createElement("video");
Object.assign(plyVid, { src: "assets/ply-loop.mp4", muted: true, loop: true, playsInline: true, preload: "auto" });
plyVid.setAttribute("muted", ""); plyVid.setAttribute("playsinline", "");
// 不再逐帧跟踪遮罩（原来在 96×96 的小图上量布哩，边缘每帧跳 2～4 像素，羽化只有 7 像素，所以布哩旁边一闪一闪）。
// 现在：视频先把米色底调成白（styles 里的 #plylevels 滤镜），再正片叠底到页面上，白底就消失了；
// 外面再罩一个固定的大椭圆软遮罩，盖住布哩上下浮动的整个范围。遮罩不动，就不会闪。

// 首页：干净，只有布哩和它的道具（12-09 ZH：首页不放作品条、不放步骤说明）。
// 道具按透视来摆，三层往布哩收：远处在上面，小、虚、淡；中间贴着布哩两侧；近处在下面，大、实、影子重，
// 被屏幕边裁掉一部分，像伸出屏幕。几条斜线（尺子、剪刀、布卷）都指向布哩，视线收在它身上。
// x、y 是道具中心在场景里的位置（按 390×780 的场景写，单位像素，换算成百分比），w 是宽度，r 是角度，
// z 决定前后：1 远、2 中（在布哩身后）、3 前（压在布哩前面）、4 最近（在标题后面、按钮后面）。
// 数组顺序就是同一层里的叠放顺序。
const PROPS = [
  // 场景按 390×844 整屏写（顶上灵动岛后面也是场景）。中间一条竖轴留给布哩、字标、slogan、按钮，安安静静；
  // 道具只在两边和四角：左边贴着布哩一团重的，右边只撒几件小的；四角两件最大的压住画面边框。
  { f: "tool-button", x: 70, y: 142, w: 20, r: 0, z: 1 },
  { f: "tool-scissors", x: 92, y: 214, w: 50, r: -32, z: 2 },
  { f: "tool-spool", x: 50, y: 336, w: 92, r: 6, z: 3 },
  { f: "prop-folded", x: 74, y: 440, w: 64, r: -6, z: 3 },
  { f: "prop-thimble", x: 38, y: 548, w: 26, r: -10, z: 1 },
  { f: "tool-needle", x: 302, y: 150, w: 24, r: 40, z: 1 },
  { f: "tool-button", x: 352, y: 232, w: 15, r: 20, z: 1 },
  { f: "tool-ruler", x: 338, y: 342, w: 78, r: -40, z: 2 },
  { f: "tool-button", x: 354, y: 478, w: 20, r: 20, z: 1 },
  { f: "tool-scraps", x: 342, y: 600, w: 30, r: 12, z: 1 },
  { f: "prop-bolt", x: 14, y: 768, w: 176, r: 24, z: 4 },
  { f: "prop-box", x: 300, y: 790, w: 54, r: -8, z: 3 },
  { f: "prop-yarn", x: 372, y: 742, w: 92, r: 0, z: 4 },
];
const DEPTH = { 1: 3, 2: 6, 3: 10, 4: 18 }; // 视差：越近跟着手指或鼠标挪得越多

let WORKS = null;
// 「看看能做成什么」（菜单里）：用样例库的衣服按不同风格真拼出来，打开时才算
const SHOWCASE = [
  { ids: ["s03", "s02", "s06"], style: "bigblock" }, { ids: ["s01", "s04", "s06"], style: "collage" },
  { ids: ["s05", "s02", "s03"], style: "improv" }, { ids: ["s04", "s03", "s06"], style: "float" },
  { ids: ["s02", "s06", "s03"], style: "cutout" }, { ids: ["s06", "s03", "s05", "s01"], style: "classic" },
];
async function buildShowcase() {
  if (WORKS) return WORKS;
  await samplesReady;
  if (!SAMPLES.length) return (WORKS = []);
  const out = [];
  for (const sc of SHOWCASE) {
    if (out.length >= 4) break;
    const gs = await Promise.all(sc.ids.map((id, i) => sampleGarment(id, i)));
    if (gs.some(g => g.sizeError)) continue;
    const plain = gsOf(gs);
    for (let v = 0; v < 4; v++) {
      const plan = mockPolyPlan(plain, v, S.frame, SEAM, sc.style);
      if (!plan.error && validatePolyPlan(plan, plain, S.frame, SEAM).ok) { out.push({ ...sc, plan, garments: gs }); break; }
    }
  }
  return (WORKS = out);
}
function drawWork(canvas, w) {
  const keep = S.garments; S.garments = w.garments; // 颜色按这组衣服算
  drawArt(canvas, w.plan, w.garments);
  S.garments = keep;
}

// 视差：鼠标或手指在屏幕上移动时，各层按远近挪不同的距离；不动的时候自己慢慢晃，空间感一直在
let par = { x: 0, y: 0, tx: 0, ty: 0, last: 0 };
shell.addEventListener("pointermove", (e) => {
  const r = shell.getBoundingClientRect();
  par.tx = ((e.clientX - r.left) / r.width - .5) * 2; par.ty = ((e.clientY - r.top) / r.height - .5) * 2; par.last = performance.now();
});
function parallax(t) {
  requestAnimationFrame(parallax);
  const home = cur && cur.querySelector(".home");
  if (!home) return;
  if (t - par.last > 2500) { par.tx = Math.sin(t / 2600) * .55; par.ty = Math.cos(t / 3400) * .35; } // 没人动时的慢晃
  par.x += (par.tx - par.x) * .06; par.y += (par.ty - par.y) * .06;
  home.style.setProperty("--px", par.x.toFixed(3)); home.style.setProperty("--py", par.y.toFixed(3));
}
requestAnimationFrame(parallax);

function screenHome(root) {
  const W = 390, H = 844;
  root.classList.add("scr--home");
  root.innerHTML = `<div class="scr__main scr__main--home">
    <div class="home">
      <i class="home__light"></i>
      ${PROPS.map((p, i) => `<img class="prop prop--z${p.z}" src="${A}${p.f}.png" alt="" style="--x:${(p.x / W * 100).toFixed(2)}%;--y:${(p.y / H * 100).toFixed(2)}%;--w:${(p.w / W * 100).toFixed(2)}%;--r:${p.r}deg;--dp:${DEPTH[p.z]};--d:${(-i * .9).toFixed(1)}s">`).join("")}
      <div class="hero__ply" id="ply"></div>
      <i class="hero__tap" id="plytap" title="点一下布哩"></i>
      <i class="home__mist"></i>
      <h1 class="home__title u"><img class="wordmark" src="${A}wordmark.png" alt="布哩"><span class="slogan">旧衣服交给我，<br>让它换个样子回到家里。</span><span class="demo-pill">试玩版 · 方案为真实调用 MiniMax 模型的结果回放</span></h1>
    </div></div>
    <div class="scr__bar scr__bar--home">${(() => {
      const d = readDraft();
      if (!d) return "";
      const where = d.step === 7 && d.total ? `做到第 ${(d.guideIdx || 0) + 1} / ${d.total} 步` : d.step === 6 ? "纸样排好了" : "方案定好了";
      return `<button class="resume u" id="resume"><span><b>接着做「${esc(d.name)}」</b><small>${where}</small></span>${ic("next")}</button>`;
    })()}<button class="btn btn--primary btn--pill" id="start">开始改造</button></div>`;
  const box = root.querySelector("#ply");
  box.appendChild(plyVid);
  plyVid.play().catch(() => {});
  root.querySelector("#plytap").onclick = () => {
    box.classList.remove("jump"); void box.offsetWidth; box.classList.add("jump");
    const near = [...root.querySelectorAll(".prop--z2, .prop--z3")]; // 布哩一跳，身边的道具跟着弹一下
    near.forEach((el, k) => { el.classList.remove("hop"); void el.offsetWidth; el.style.setProperty("--hd", `${k * 50}ms`); el.classList.add("hop"); });
    track("ply_tap");
  };
  root.querySelector("#start").onclick = () => { track("start"); go(1); };
  const rs = root.querySelector("#resume");
  if (rs) rs.onclick = () => resumeDraft(readDraft());
}

async function openGallery() {
  const ws = await buildShowcase();
  const el = openSheet(`${sheetHead("看看能做成什么")}<div class="sheet__body">
    <p class="body" style="margin-bottom:14px">这些挂画，都是用真旧衣服按不同风格拼出来的。</p>
    <div class="mine">${ws.map((w, i) => `<div class="work" data-w="${i}"><div class="work__art"><canvas></canvas></div><p class="work__t">${esc(STYLE_BY_ID[w.style].name)}</p><p class="work__s">${w.garments.map(g => g.name).join("、")}</p></div>`).join("")}</div></div>`);
  el.querySelectorAll("[data-w]").forEach(n => { drawWork(n.querySelector("canvas"), ws[+n.dataset.w]); n.onclick = () => openWork(+n.dataset.w); });
}
function openWork(i) {
  const w = WORKS[i], st = STYLE_BY_ID[w.style];
  const el = openSheet(`${sheetHead(st.name)}<div class="sheet__body">
    <div class="big"><canvas></canvas></div>
    <p class="body" style="margin-top:14px">${esc(st.blurb)}</p>
    <div class="src" style="margin-top:14px">${w.garments.map((g, k) => `<div class="srow" style="--c:${GCOLORS[k]}"><i class="srow__img" style="background-image:url(${g.url})"></i><div class="srow__t"><b>${esc(g.name)}</b><span>${esc(g.recog.fabric || "")}</span></div></div>`).join("")}</div>
  </div><div class="sheet__foot"><button class="btn btn--primary" id="useMine">我也做一幅</button></div>`);
  drawWork(el.querySelector("canvas"), w);
  el.querySelector("#useMine").onclick = () => { closeSheet(); go(1); };
}

// ---------- 菜单 ----------
function openMenu() {
  const n = myWorks().length;
  const el = openSheet(`${sheetHead("布哩")}<div class="sheet__body"><div class="list menu">
    <div class="li" data-m="mine"><span class="li__ic">${ic("heart")}</span><span class="li__t">我的作品</span><span class="li__r">${n ? `${n} 幅 ` : ""}${ic("next")}</span></div>
    <div class="li" data-m="gallery"><span class="li__ic">${ic("eye")}</span><span class="li__t">看看能做成什么</span><span class="li__r">${ic("next")}</span></div>
    <div class="li" data-m="help"><span class="li__ic">${ic("help")}</span><span class="li__t">怎么用</span><span class="li__r">${ic("next")}</span></div>
    <div class="li" data-m="about"><span class="li__ic">${ic("info")}</span><span class="li__t">关于布哩</span><span class="li__r">${ic("next")}</span></div>
    <div class="li" data-m="fb"><span class="li__ic">${ic("chat")}</span><span class="li__t">说说感受</span><span class="li__r">${ic("next")}</span></div>
  </div></div>`);
  const act = { mine: openMine, gallery: openGallery, help: openHelp, about: openAbout, fb: () => openFeedback("menu") };
  el.querySelectorAll("[data-m]").forEach(r => r.onclick = () => act[r.dataset.m]());
}
// 「更多」：给朋友看的只有「说说感受」和「清空本机记录」；地址带 ?dev 才有界面一览、导出埋点（12-12 朋友试用前收起来）
const DEV = new URLSearchParams(location.search).has("dev");
function openMore() {
  const el = openSheet(`${sheetHead("更多")}<div class="sheet__body"><div class="list menu">
    <div class="li" data-m="fb"><span class="li__ic">${ic("chat")}</span><span class="li__t">说说感受<small>好用、卡住、想要什么，都告诉布哩</small></span><span class="li__r">${ic("next")}</span></div>
    ${DEV ? `<div class="li" data-m="states"><span class="li__ic">${ic("layers")}</span><span class="li__t">界面一览<small>加载、空状态、出错这些页面</small></span><span class="li__r">${ic("next")}</span></div>
    <div class="li" data-m="log"><span class="li__ic">${ic("down")}</span><span class="li__t">导出埋点日志<small>每一步的点击和模型调用耗时</small></span><span class="li__r">${ic("next")}</span></div>` : ""}
    <div class="li" data-m="clear"><span class="li__ic">${ic("trash")}</span><span class="li__t">清空本机记录<small>自己拍的衣服、我的作品、使用记录</small></span><span class="li__r">${ic("next")}</span></div>
  </div></div>`);
  el.querySelector('[data-m="fb"]').onclick = () => openFeedback("more");
  el.querySelector('[data-m="states"]')?.addEventListener("click", openStates);
  el.querySelector('[data-m="log"]')?.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([localStorage.getItem("wjqy-events") || "[]"], { type: "application/json" }));
    a.download = "布哩-埋点日志.json"; a.click(); toast("已导出埋点日志");
  });
  el.querySelector('[data-m="clear"]').onclick = () => {
    const c = openSheet(`${sheetHead("清空本机记录？")}<div class="sheet__body"><p class="body">自己拍的衣服、我的作品、没做完的那幅和使用记录，都会从这台手机上删掉，删了找不回来。</p></div>
      <div class="sheet__foot"><div class="row" style="width:100%"><button class="btn btn--secondary" data-close>先不清</button><button class="btn btn--primary" id="clrYes">清空</button></div></div>`);
    c.querySelector("#clrYes").onclick = async () => {
      localStorage.removeItem("ply-works"); localStorage.removeItem("wjqy-events"); localStorage.removeItem("ply-seen"); dropDraft();
      for (const u of MINE.splice(0)) URL.revokeObjectURL(u.url); // 自己拍的衣服也一起清掉
      S.picked = S.picked.filter(id => !id.startsWith("u"));
      await clearMine().catch(() => {});
      closeSheet(); toast("本机记录已清空");
      if (S.step <= 1) rerender();
    };
  };
}
// 说说感受：朋友试用时直接写给布哩，发到服务器存成一条（不含照片）；可以顺带附上这次的操作记录
const MOODS = [["love", "很喜欢"], ["ok", "还不错"], ["meh", "有点难用"]];
function openFeedback(from = "") {
  toast("试玩版不收集反馈，谢谢你愿意说！", "info"); return;
  let mood = "";
  const el = openSheet(`${sheetHead("说说感受")}<div class="sheet__body">
    <div class="fb__hi"><p>用起来怎么样？哪里顺手、哪里卡住了，我都想听。</p></div>
    <div class="fb__moods" role="radiogroup" aria-label="整体感觉">${MOODS.map(([k, t]) => `<button class="fb__mood" data-mood="${k}" role="radio" aria-checked="false">${t}</button>`).join("")}</div>
    <textarea class="fb__text" id="fbText" maxlength="2000" rows="4" placeholder="比如：拍照那步不知道要量什么……"></textarea>
    <input class="fb__who" id="fbWho" maxlength="40" placeholder="怎么称呼你（可以不填）">
    <label class="fb__log"><input type="checkbox" id="fbLog" checked> 附上这次的操作记录（不含照片）</label>
    <p class="known__err" id="fbErr" role="alert"></p>
  </div><div class="sheet__foot"><button class="btn btn--primary" id="fbGo">发给布哩</button></div>`);
  el.querySelectorAll("[data-mood]").forEach(b => b.onclick = () => {
    mood = b.dataset.mood;
    el.querySelectorAll("[data-mood]").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
    // 布哩跟着你选的心情换表情、换一句话
    const [pose, line] = { love: ["happy", "太好了！哪里最喜欢？"], ok: ["look", "哪里还能更好，告诉我。"], meh: ["think", "哪一步卡住了？我记下来改。"] }[mood];
    el.querySelector(".fb__hi p").textContent = line;
  });
  const go = el.querySelector("#fbGo"), err = el.querySelector("#fbErr");
  go.onclick = async () => {
    const text = el.querySelector("#fbText").value.trim();
    if (!text && !mood) { err.textContent = "选一个感觉，或者写一句再发。"; return; }
    let events = [];
    if (el.querySelector("#fbLog").checked) { try { events = JSON.parse(localStorage.getItem("wjqy-events") || "[]").slice(-300); } catch {} }
    go.disabled = true; go.textContent = "正在发…"; err.textContent = "";
    try {
      const r = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mood, text, who: el.querySelector("#fbWho").value.trim(), step: from || STEP_T[S.step] || "", work: S.plan ? workName() : "", events }) });
      if (!r.ok) throw new Error();
      track("feedback", { mood, len: text.length, from });
      closeSheet(); toast("收到啦，谢谢你！");
    } catch { go.disabled = false; go.textContent = "发给布哩"; err.textContent = "没发出去，检查一下网络再试。"; }
  };
}
function openHelp() {
  openSheet(`${sheetHead("怎么用")}<div class="sheet__body"><div class="list faq">
    <div><b>要准备什么？</b><p>1～4 件不穿的旧衣服、一个 40×50 cm 的油画内框，再加布剪刀、珠针、熨斗、针线（或缝纫机）和钉枪（或布用胶）。画里有贴布的，再备一张双面热熔衬。</p></div>
    <div><b>衣服怎么拍？</b><p>把衣服正面朝上铺平在地板或床上，手机举到正上方拍全，光线亮一点。再告诉我一个尺寸就行，比如上衣的衣长、裤子的裤长；手边没尺子，选个常见尺寸也可以。</p></div>
    <div><b>画出来的样子准吗？</b><p>画面直接取自你拍的布料，和纸样按同一套尺寸算出来，剪好缝好基本就是这个样子。尺寸是估的，动剪刀前用尺子核一下更稳。</p></div>
    <div><b>纸样怎么打印？</b><p>下载 PDF，打印选「实际大小」（100%）。打好先量左下角 10 cm 的校准线，差 2 mm 以内就准了，再动剪刀。在微信里点下载，会给你一个纸样链接，复制到浏览器或电脑上打开就能下。</p></div>
    <div><b>没做过针线活能做吗？</b><p>能。全程只缝直线，每一步都有图，新手一般一个半到三个小时做完，看画面复杂不复杂。确认方案以后中途走开也没关系，回到首页能接着做。</p></div>
  </div></div>`);
}
function openAbout() {
  const m = modelLines();
  openSheet(`${sheetHead("关于布哩")}<div class="sheet__body" style="text-align:center">
    <i class="done__ply" style="background-image:url(${A}ply-hello.jpg);animation:none"></i>
    <img src="${A}wordmark.png" alt="布哩" style="height:52px;margin:6px auto 10px">
    <p class="body">我是布哩，一个旧衣改造助手。拍下不穿的旧衣服，我帮你想好怎么拼、算准 1:1 纸样，再陪你一步步做出来。</p>
    <div class="list" style="margin-top:18px;text-align:left">
      <div class="li"><span class="li__t">现在能做</span><span class="li__r">布艺挂画（帆布包等在打样）</span></div>
      <div class="li"><span class="li__t">识别衣服</span><span class="li__r">${esc(m.rec)}</span></div>
      <div class="li"><span class="li__t">拼画和修改</span><span class="li__r">${esc(m.plan)}</span></div>
      <div class="li"><span class="li__t">试玩版</span><span class="li__r">方案是预先真实调用的回放</span></div>
    </div></div>`);
}
// 我的作品：完成页自动存一张缩略图在本机
const myWorks = () => { try { return JSON.parse(localStorage.getItem("ply-works") || "[]"); } catch { return []; } };
// 一轮花了多少：用时、模型来回几轮、读进 / 写出多少 token（埋点用）
const turnCost = (r) => ({ ms: r.ms ?? null, rounds: r.rounds ?? null, tokIn: r.usage?.prompt_tokens ?? null, tokOut: r.usage?.completion_tokens ?? null, model: r.model || null });
// 这位用户看过的构图卡片（只存卡片编号，最近 60 个）：下次出方案时发给布哩，见过的往后排
const seenCards = () => { try { return JSON.parse(localStorage.getItem("ply-seen") || "[]"); } catch { return []; } };
function rememberCards(plans) {
  const ids = plans.map(p => p?.template?.id).filter(Boolean);
  if (!ids.length) return;
  try { localStorage.setItem("ply-seen", JSON.stringify([...seenCards(), ...ids].slice(-60))); } catch {}
}
function openMine() {
  const ws = myWorks();
  const el = openSheet(`${sheetHead("我的作品")}<div class="sheet__body">${ws.length
    ? `<div class="mine">${ws.map(w => `<div class="work"><div class="work__art"><img src="${w.img}" alt=""></div><p class="work__t">${esc(w.style)}</p><p class="work__s">${esc(w.date)} · ${w.n} 件旧衣</p></div>`).join("")}</div>`
      : emptyHtml("还没有作品", "做完第一幅挂画，就会放在这里。", "现在就做一幅")}</div>`);
  const b = el.querySelector("#emptyBtn");
  if (b) b.onclick = () => { closeSheet(); go(1); };
}
// 界面一览：直接打开各个状态页，方便检查
function openStates() {
  const L = [["load", "加载中 · 布哩在拼"], ["empty-mine", "空状态 · 我的作品"], ["empty-style", "空状态 · 布料不够"], ["empty-upload", "空状态 · 衣橱是空的"],
    ["recognize", "出错 · 照片没看清"], ["plan", "出错 · 布不够"], ["network", "出错 · 网络"], ["crash", "出错 · 页面意外"]];
  const el = openSheet(`${sheetHead("界面一览")}<div class="sheet__body"><div class="list menu">${L.map(([k, t]) => `<div class="li" data-s="${k}"><span class="li__t">${t}</span><span class="li__r">${ic("next")}</span></div>`).join("")}</div></div>`);
  el.querySelectorAll("[data-s]").forEach(r => r.onclick = () => demoState(r.dataset.s));
}
function demoState(k) {
  closeSheet();
  if (ERRORS[k]) return showError(k, { title: "界面一览" });
  if (k === "load") {
    const l = loading("我在看每件衣服能裁哪里", ["认出衣服的类型和面料", "找出能裁的平整区域", "按你给的尺寸推算大小"]);
    S.special = { title: "界面一览", draw: (r) => {} }; header();
    setTimeout(() => l.done().then(() => { if (S.special?.title === "界面一览") { S.special = null; render({ anim: "back" }); } }), 2600);
    return;
  }
  if (k === "empty-mine") return openMine();
  const map = {
    "empty-style": ["这几块布还差一点", "能裁的面积太小，拼不满 40×50 cm 的画框，换件大一点的衣服试试。", "回去换衣服"],
    "empty-upload": ["衣橱还是空的", "拍一件不穿的旧衣服放进来，1～4 件都行。", "去拍一件"],
  }[k];
  S.special = { title: "界面一览", draw: (root) => {
    root.innerHTML = frame(`<div style="height:100%;display:grid;place-items:center">${emptyHtml(...map)}</div>`);
    root.querySelector("#emptyBtn").onclick = () => { S.special = null; go(1); };
  } };
  render({ anim: "fade" });
}

// ================= 2 选衣服：我的衣橱 =================
// 只有一个衣橱（12-10 ZH）：样例衣服当作已经拍好放进来的；「拍一件」是单独的按钮，拍完放进同一个衣橱。
// 拍的衣服存在 MINE 里，「再做一幅」也不清空；识别要等用的时候才做，所以没有分类，只在「全部」里出现。
const CATS = ["全部", "T 恤", "衬衫", "裤子", "卫衣", "Polo 衫"];
const catOf = (t = "") => /polo/i.test(t) ? "Polo 衫" : /裤/.test(t) ? "裤子" : /卫衣|帽衫/.test(t) ? "卫衣" : /衬衫/.test(t) ? "衬衫" : /T ?恤|短袖/i.test(t) ? "T 恤" : null;
const MINE = [];
let shotN = 0;
// 自己拍的衣服存本机（lib/store.js）：照片 blob、识别结果、确认后的框和尺寸，刷新后还在
const mineRec = (u) => ({ id: u.id, name: u.name, blob: u.blob, knownName: u.knownName, knownCm: u.knownCm, recog: u.recog || null, confirmed: !!u.confirmed, at: u.at || Date.now() });
async function restoreMine() {
  let recs = [];
  try { recs = await listMine(); } catch { recs = []; }
  for (const r of recs) {
    if (MINE.some(x => x.id === r.id) || !r.blob) continue;
    const url = URL.createObjectURL(r.blob);
    try { const img = await loadImg(url); MINE.push({ id: r.id, name: r.name, url, img, blob: r.blob, knownName: r.knownName, knownCm: r.knownCm, recog: r.recog || null, confirmed: !!r.confirmed, at: r.at }); }
    catch { URL.revokeObjectURL(url); }
  }
  shotN = MINE.reduce((m, u) => Math.max(m, +String(u.id).replace(/\D/g, "") || 0), 0);
}
async function dropMine(id) {
  const k = MINE.findIndex(x => x.id === id);
  if (k >= 0) { URL.revokeObjectURL(MINE[k].url); MINE.splice(k, 1); }
  S.picked = S.picked.filter(x => x !== id);
  try { await removeMine(id); } catch {}
}
// 抠好的衣服（samples/cut/NN.webp，透明底）：20 张来自同一比例的照片（620/1448），按同一个倍率显示就是真实的大小关系
const CUTS = {}; // 样例 id -> { url, w, h }
const cutsReady = samplesReady.then(() => Promise.all(SAMPLES.map(x => {
  const url = `samples/cut/${x.file.replace(/\.\w+$/, ".webp")}`;
  return loadImg(url).then(im => { CUTS[x.id] = { url, w: im.naturalWidth, h: im.naturalHeight }; }).catch(() => {});
})));
const cutMaxW = () => Math.max(1, ...Object.values(CUTS).map(c => c.w));
const cutMaxH = () => Math.max(1, ...Object.values(CUTS).map(c => c.h));
// 小图位置（衣橱、底部托盘、效果图来源、裁剪步骤标题）用抠图；自己拍的没有抠图，用圆角小照片
const cutOf = (g) => (g && g.sample && CUTS[g.sample]) || null;
function closet() {
  return [
    ...MINE.map(u => ({ id: u.id, name: u.name, url: u.url, cat: catOf(u.recog?.type), mine: true, cut: null })),
    ...SAMPLES.map(x => ({ id: x.id, name: x.name, url: `samples/${x.file}`, cat: x.cat, cut: CUTS[x.id] || null })),
  ];
}
const thumbOf = (it, cls) => it.cut ? `<img class="${cls}" src="${it.cut.url}" alt="">` : `<span class="${cls} ph" style="background-image:url(${esc(it.url)})"></span>`;
// 托盘旁边布哩说的话：跟着选了几件、选的是什么变
function trayLine(list) {
  const n = list.length, pants = n && list.every(it => /裤/.test(it.name || ""));
  if (!n) return ["look", "挑 2～4 件颜色不一样的，拼出来最好看。"];
  if (pants) return ["think", "裤腿比较窄，搭一件上衣更好拼。"];
  if (n === 1) return ["look", "再加一件不同颜色的，更有层次。"];
  if (n < MAX) return ["happy", "这几块布挺搭，可以交给我了。"];
  return ["happy", "选满了，交给我吧。"];
}
function trayHtml(list) {
  const [pose, line] = trayLine(list);
  return `<div class="tray"><div class="tray__slots">${Array.from({ length: MAX }, (_, i) => {
    const it = list[i];
    return it ? `<button class="tray__s on" data-untray="${it.id}" style="--c:${GCOLORS[i]}" aria-label="取消选择 ${esc(it.name)}">${thumbOf(it, "tray__img")}<i>${i + 1}</i></button>` : `<span class="tray__s"></span>`;
  }).join("")}</div><div class="tray__ply"><p>${line}</p></div></div>`;
}
// 「拍一件」卡片里点缀的道具，和首页同一套图；只摆在取景框外面，大的压着卡片边
const CAM_PROPS = [
  { f: "tool-scissors", at: "right:16px;top:20px", w: 36, r: 28 },
  { f: "tool-button", at: "left:24px;top:34px", w: 20, r: 0 },
  { f: "tool-spool", at: "left:-30px;top:150px", w: 78, r: 8 },
  { f: "tool-ruler", at: "right:-26px;top:186px", w: 76, r: -52 },
  { f: "tool-scraps", at: "left:26px;bottom:34px", w: 58, r: -14 },
  { f: "tool-needle", at: "right:34px;bottom:40px", w: 34, r: 12 },
];
async function screenGarments(root) {
  await (S.closetOpen ? Promise.all([samplesReady, cutsReady]) : samplesReady); // 入口页只要知道有几件，不等抠图
  const all = closet();
  S.picked = S.picked.filter(id => all.some(x => x.id === id)).slice(0, MAX);
  const n = S.picked.length;
  const list = S.cat === "全部" ? all : all.filter(x => x.cat === S.cat || (x.mine && !x.cat));
  // 12-10：两层。第一层是入口：大的「拍一件」+「我的衣橱」；点进衣橱才是挑衣服的网格
  if (!S.closetOpen) {
    const mine = all.filter(x => x.mine).length;
    root.innerHTML = frame(`
      ${lead("放几件旧衣服进来")}
      <button class="cam u u--hero" id="shoot" aria-label="拍一件旧衣服">
        <span class="cam__props" aria-hidden="true">${CAM_PROPS.map((x, i) => `<img src="${A}${x.f}.png" alt="" style="${x.at};width:${x.w}px;--r:${x.r}deg;--d:${-i * 1.1}s">`).join("")}</span>
        <span class="cam__vf" aria-hidden="true"><i></i><i></i><i></i><i></i>
          <img class="cam__fold" src="${A}fold-plain.png?v=1" alt="">
        </span>
        <span class="cam__shutter" aria-hidden="true"><i></i></span>
        <span class="cam__label">铺平，正面朝上拍一件</span>
      </button>
      <button class="entry u" id="openCloset">
        <span class="entry__rail" aria-hidden="true"><img src="${A}closet-rail.png?v=5" alt=""></span>
        <span class="entry__t"><b>从我的衣橱选</b><small>${n ? `已选 ${n} 件` : `${all.length} 件可选${mine ? `（含你拍的 ${mine} 件）` : "，可以先拿示例衣服试试"}`}</small></span>
        ${ic("next")}
      </button>`,
      n ? `<button class="btn btn--primary btn--pill" id="next">交给布哩看看</button>` : "");
    root.querySelector("#shoot").onclick = openShoot;
    root.querySelector("#openCloset").onclick = () => { S.closetOpen = true; track("open_closet"); render({ anim: "fwd" }); };
    const nx = root.querySelector("#next");
    if (nx) nx.onclick = usePicked;
    return;
  }
  root.innerHTML = frame(`
    ${lead("我的衣橱", "", `<button class="iconbtn iconbtn--soft" id="shoot" aria-label="拍一件">${ic("camera")}</button>`)}
    ${all.length ? `<div class="cats u" role="tablist">${CATS.map(c => `<button class="${c === S.cat ? "on" : ""}" data-cat="${c}" role="tab" aria-selected="${c === S.cat}">${c}</button>`).join("")}</div>
    ${list.length ? `<div class="closet u u--hero" style="--cutw:${cutMaxW()};--ar:${(cutMaxH() / cutMaxW()).toFixed(3)}">${list.map(x => {
      const k = S.picked.indexOf(x.id);
      return `<div class="cell"><button class="cloth ${k >= 0 ? "on" : ""}" data-sp="${x.id}" ${x.mine ? 'data-mine="1"' : ""} style="--c:${GCOLORS[Math.max(0, k)]}" role="checkbox" aria-checked="${k >= 0}" aria-label="${esc(x.name)}" title="${esc(x.name)}">
        ${x.cut ? `<img class="cloth__cut" src="${x.cut.url}" alt="" style="--nw:${x.cut.w}">` : `<span class="cloth__ph" style="background-image:url(${esc(x.url)})"></span>`}
        <span class="cloth__n">${k >= 0 ? k + 1 : ""}</span></button>
        ${x.mine ? `<button class="cell__more" data-del="${x.id}" aria-label="删除 ${esc(x.name)}">${ic("more")}</button>` : ""}</div>`;
    }).join("")}</div>` : `<p class="catempty u">这个分类下还没有衣服。</p>`}`
    : emptyHtml("衣橱还是空的", "拍一件不穿的旧衣服放进来，1～4 件都行。", "拍一件")}
    ${S.errors.length ? `<div class="note u">${ic("warn")}<span>${S.errors.map(esc).join("<br>")}</span></div>` : ""}`,
    `${trayHtml(S.picked.map(id => all.find(x => x.id === id)))}
     <button class="btn btn--primary btn--pill" id="next" ${n ? "" : "disabled"}>${n ? `交给布哩看看` : "先选一件衣服"}</button>`);
  root.querySelector(".scr__main").classList.add("scr__main--top");
  root.querySelector("#shoot").onclick = openShoot;
  const eb = root.querySelector("#emptyBtn");
  if (eb) eb.onclick = openShoot;
  root.querySelectorAll("[data-cat]").forEach(b => b.onclick = () => {
    if (S.cat === b.dataset.cat) return;
    S.cat = b.dataset.cat; track("closet_cat", { cat: S.cat }); rerender();
  });
  root.querySelectorAll("[data-sp]").forEach(el => el.onclick = () => {
    const id = el.dataset.sp, k = S.picked.indexOf(id);
    S.errors = [];
    if (k >= 0) S.picked.splice(k, 1);
    else if (S.picked.length < MAX) S.picked.push(id);
    else { toast(`一次最多 ${MAX} 件，先取消一件再换吧`, "info"); return; }
    track("pick_garment", { id, on: k < 0 });
    rerender();
  });
  // 自己拍的衣服可以删：点左上角的小菜单，或长按
  root.querySelectorAll("[data-del]").forEach(b => b.onclick = (e) => { e.stopPropagation(); askDelete(b.dataset.del); });
  root.querySelectorAll('[data-mine="1"]').forEach(el => {
    let t = 0, fired = false;
    const stop = () => { clearTimeout(t); t = 0; };
    el.addEventListener("pointerdown", () => { fired = false; t = setTimeout(() => { t = 0; fired = true; askDelete(el.dataset.sp); }, 600); });
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) el.addEventListener(ev, stop);
    el.addEventListener("click", (e) => { if (fired) { e.stopImmediatePropagation(); fired = false; } }, true);
  });
  root.querySelectorAll("[data-untray]").forEach(b => b.onclick = () => { S.picked = S.picked.filter(x => x !== b.dataset.untray); track("pick_garment", { id: b.dataset.untray, on: false, from: "tray" }); rerender(); });
  root.querySelector("#next").onclick = usePicked;
}
function askDelete(id) {
  const it = closet().find(x => x.id === id);
  if (!it) return;
  const el = openSheet(`${sheetHead("删掉这件衣服？")}<div class="sheet__body"><p class="body">照片和记下的尺寸会一起删掉。</p></div>
    <div class="sheet__foot"><div class="row" style="width:100%"><button class="btn btn--secondary" data-close>先留着</button><button class="btn btn--primary" id="delYes">删除</button></div></div>`);
  el.querySelector("#delYes").onclick = async () => {
    closeSheet(); await dropMine(id); track("delete_mine", { id }); rerender(); toast("已删除");
  };
}
// 同一屏里改了选择：原地重画，不走进场动画，保留滚动位置
function rerender() {
  const main = cur.querySelector(".scr__main"), y = main ? main.scrollTop : 0;
  cur.classList.remove("in-fwd", "in-back", "in-fade");
  cur.querySelectorAll(".u").forEach(n => n.classList.remove("u"));
  const fn = S.special ? S.special.draw : SCREENS[S.step];
  Promise.resolve(fn(cur)).then(() => {
    cur.querySelectorAll(".u").forEach(n => n.style.animation = "none");
    const m = cur.querySelector(".scr__main"); if (m) m.scrollTop = y;
  });
}
// 拍一件：拍照或从相册选，再填一个知道的尺寸，放进衣橱，顺手帮你选上。replaceId：重拍时替换掉原来那件
function openShoot({ replaceId = null, onDone = null } = {}) {
  const d = { url: null, img: null, blob: null, knownName: KNOWN[0], knownCm: "" };
  const el = openSheet(`${sheetHead("拍一件")}<div class="sheet__body">
    <div class="snap" id="drop">
      <label class="snap__tap"><input type="file" accept="image/*" capture="environment" aria-label="拍照">
        <span class="snap__vf" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span class="snap__hint">铺平，正面朝上，从正上方拍</span>
        <span class="snap__shutter" aria-hidden="true"><i></i></span><span class="snap__re" aria-hidden="true">重拍</span></label>
      <label class="snap__album"><input type="file" accept="image/*" aria-label="从相册选">相册</label>
    </div>
    <div class="known"><span>我知道它的</span>
      <span class="known__sel"><select aria-label="已知尺寸">${KNOWN.map(k => `<option>${k}</option>`).join("")}</select>${ic("next")}</span>
      <span class="known__num"><input type="number" inputmode="decimal" placeholder="填数字" aria-label="尺寸数值">cm</span></div>
    <div class="known__ref" id="ref"></div>
    <p class="known__err" id="err" role="alert"></p>
    <div class="shoot__ply"><p id="sline">铺平拍一张，再告诉我一个大概尺寸。</p></div>
    <p class="known__note">照片存在这台手机里；识别和拼画时会发给 MiniMax 模型，布哩的服务器不保存。</p>
  </div><div class="sheet__foot"><button class="btn btn--primary" id="add" disabled>放进衣橱</button></div>`);
  const drop = el.querySelector("#drop"), add = el.querySelector("#add"), err = el.querySelector("#err"), cm = el.querySelector("input[type=number]");
  const sline = el.querySelector("#sline"), ref = el.querySelector("#ref");
  const plyLine = () => {
    const [pose, t] = !d.img ? ["look", "铺平拍一张，再告诉我一个大概尺寸。"] : !cm.value ? ["think", "照片收到了。手边没尺子，点一个常见尺寸也行。"] : ["happy", "记下了，放进衣橱吧。"];
    sline.textContent = t;
  };
  // 手边没卷尺：按选的那一项给几个常见尺寸，一点就填（看效果图够用，下剪前再量准）
  const REF = { 衣长: [["T 恤", 68], ["衬衫", 74], ["卫衣", 66]], 肩宽: [["T 恤", 44], ["衬衫", 46]], 胸宽: [["T 恤", 52], ["衬衫", 54]], 裤长: [["长裤", 100], ["短裤", 50]], 腰宽: [["裤子", 40]] };
  const drawRef = () => {
    ref.innerHTML = `${/宽/.test(d.knownName) ? `<span class="known__how">平铺量一边，不是绕一圈</span>` : ""}<span>没尺子？</span>${(REF[d.knownName] || []).map(([t, v]) => `<button data-ref="${v}">${t} 约 ${v}</button>`).join("")}`;
    ref.querySelectorAll("[data-ref]").forEach(b => b.onclick = () => { cm.value = b.dataset.ref; d.knownCm = cm.value; check(); });
  };
  const check = () => { add.disabled = !d.img || !cm.value; plyLine(); };
  drawRef();
  el.querySelectorAll("input[type=file]").forEach(inp => inp.onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    e.target.value = ""; // 重拍时选同一张也能触发
    d.url = URL.createObjectURL(f); d.blob = f;
    loadImg(d.url).then(img => {
      d.img = img; drop.classList.add("has"); drop.style.backgroundImage = `url(${d.url})`; err.textContent = "";
      track("upload_photo", { w: img.naturalWidth, h: img.naturalHeight }); check();
    }).catch(() => { err.textContent = "这张图打不开，换一张试试。"; });
  });
  el.querySelector("select").onchange = (e) => { d.knownName = e.target.value; drawRef(); };
  cm.oninput = () => { d.knownCm = cm.value; check(); };
  add.onclick = async () => {
    const v = parseFloat(d.knownCm);
    if (!(v >= 10 && v <= 200)) { err.textContent = "填 10～200 cm 之间的数字。"; return; }
    if (Math.min(d.img.naturalWidth, d.img.naturalHeight) < 400) { err.textContent = "这张照片太小、看不清，换一张清楚点的。"; return; }
    const id = `u${++shotN}`;
    const u = { id, name: `我的旧衣 ${shotN}`, ...d, recog: null, confirmed: false, at: Date.now() };
    if (replaceId) await dropMine(replaceId);
    MINE.unshift(u);
    saveMine(mineRec(u)).catch(() => {});
    if (S.picked.length < MAX) S.picked.push(id);
    S.cat = "全部"; S.errors = [];
    track("add_to_closet", { id });
    closeSheet();
    if (onDone) return onDone(u);
    S.closetOpen = true; rerender(); toast(S.picked.includes(id) ? "放进衣橱，也帮你选上了" : "放进衣橱了（已选满 4 件）");
  };
}
const RECOG_TICKS = ["看看衣服的颜色和面料", "标出平整好裁的布面", "按你填的尺寸算出大小"];
async function shotGarment(id, i) {
  const u = MINE.find(x => x.id === id);
  const g = { id: `g${i + 1}`, name: u.name, url: u.url, img: u.img, knownName: u.knownName, knownCm: u.knownCm, mine: u };
  if (u.recog) g.recog = structuredClone(u.recog); // 已经识别过（存本机）：不重复花钱
  else {
    try {
      g.recog = await timed("recognize", () => recognizeGarment(g.id, g.img, g.knownName));
      u.recog = structuredClone(g.recog); saveMine(mineRec(u)).catch(() => {});
    } catch (e) { g.recogError = e; } // 识别失败不整页报错：在确认页给「重新拍」「从选择里去掉」
  }
  if (g.recog) {
    const pants = !!g.recog.keypoints?.waistLeft, pantsKey = ["裤长", "腰宽"].includes(g.knownName);
    if (pants !== pantsKey) { // 认出来的类型和填的尺寸对不上：长度换长度，宽度换宽度
      const wide = ["肩宽", "胸宽", "腰宽"].includes(g.knownName);
      g.knownName = pants ? (wide ? "腰宽" : "裤长") : (wide ? "胸宽" : "衣长");
      u.knownName = g.knownName; g.switched = true; saveMine(mineRec(u)).catch(() => {});
    }
    computeSizes(g);
  }
  return g;
}
async function usePicked() {
  const t = ++nav;
  const fresh = S.picked.some(id => id.startsWith("u") && !MINE.find(x => x.id === id)?.recog); // 有没识别过的才要真等
  const l = loading("我在看每件衣服能裁哪里", RECOG_TICKS);
  try {
    const [gs] = await Promise.all([Promise.all(S.picked.map((id, i) => id.startsWith("u") ? shotGarment(id, i) : sampleGarment(id, i))), wait(fresh ? 1600 : 700)]);
    if (t !== nav) return; // 用户已经返回了
    S.garments = gs;
    track("use_garments", { ids: S.picked.join(","), count: gs.length });
    await l.done();
    if (t !== nav) return;
  } catch (e) { if (t !== nav) return; return showError("recognize", { detail: e.message }); }
  // 只对自己拍的衣服逐件确认；已经确认过的不再问第二次；样例不出现
  const todo = S.garments.filter(g => g.mine && (!g.recog || !g.mine.confirmed || g.sizeError));
  if (todo.length) return startConfirm(todo);
  const bad = S.garments.find(g => g.sizeError);
  if (bad) return showError("recognize", { detail: `${bad.name}：${bad.sizeError}` });
  resetPlan(); go(2);
}

// ---------- 识别确认：照片铺满主区，画能裁的框（四边、四角可拖）和用户填的尺寸线（两端可拖，数字可改） ----------
// 拖完立即用 lib/size.js 的 estimateSizes 重算，框的大小实时写成「能裁 46×58 cm」。
const MEASURE = { 衣长: ["collarTop", "hemCenter"], 肩宽: ["shoulderLeft", "shoulderRight"], 胸宽: ["chestLeft", "chestRight"], 裤长: ["waistLeft", "hemLeft"], 腰宽: ["waistLeft", "waistRight"] };
const BOX_HANDLES = [["n", "上边"], ["s", "下边"], ["w", "左边"], ["e", "右边"], ["nw", "左上角"], ["ne", "右上角"], ["sw", "左下角"], ["se", "右下角"]];
function startConfirm(list) {
  S.confirmQueue = list; S.confirmIdx = 0;
  S.special = { title: "", back: () => { S.special = null; S.confirmQueue = null; go(1); }, draw: screenConfirmGarment };
  render({ anim: "fade" });
}
function finishConfirm() {
  S.special = null; S.confirmQueue = null; S.confirmIdx = 0;
  const bad = S.garments.find(g => g.sizeError);
  if (bad) return showError("recognize", { detail: `${bad.name}：${bad.sizeError}` });
  resetPlan(); go(2);
}
function screenConfirmGarment(root) {
  const g = S.confirmQueue[S.confirmIdx], u = g.mine, img = g.img, W = img.naturalWidth, H = img.naturalHeight;
  const fail = g.recogError
    ? (g.recogError.kind === "no-garment" ? "照片里没看到铺平的衣服，抚平后再拍一张吧。" : g.recogError.kind === "network" ? PLAN_ERR_TEXT.network : "这张照片我没看清，重新拍一张试试。")
    : g.sizeError ? "这张照片上算不出尺寸，拍完整一点再试试。" : null;
  root.innerHTML = frame(`
    ${lead(S.confirmQueue.length > 1 ? `核对第 ${S.confirmIdx + 1} / ${S.confirmQueue.length} 件` : "看看能裁的范围", g.switched ? `我认出这是${g.recog.keypoints?.waistLeft ? "裤子" : "上衣"}，帮你换成了「${g.knownName}」。数字还是你填的 ${g.knownCm} cm，不对就点线上的数字改。` : "框里是能裁的布，边角、尺寸线和数字都能调。")}
    <div class="crop u u--hero" id="crop" style="--ar:${(W / H).toFixed(4)}">
      <img class="crop__img" src="${esc(g.url)}" alt="">
      ${fail ? `<p class="crop__msg">${esc(fail)}</p>` : `<div class="crop__box" id="box"></div>
      <div class="crop__line" id="line"><i class="crop__seg"></i><i class="crop__end" data-e="a" tabindex="0" role="button" aria-label="尺寸线起点，方向键微调"></i><i class="crop__end" data-e="b" tabindex="0" role="button" aria-label="尺寸线终点，方向键微调"></i>
        <button class="crop__lab" id="lab" aria-label="改这个尺寸的数值"></button></div>`}
    </div>
    <p class="crop__size u" id="size" aria-live="polite"></p>`,
    fail ? `<button class="btn btn--primary btn--pill" id="re">重新拍</button><button class="link" id="drop">先去掉这件</button>`
      : `<button class="btn btn--primary btn--pill" id="ok">没问题，继续</button><button class="link" id="re">重新拍</button>`);
  const crop = root.querySelector("#crop"), main = root.querySelector(".scr__main");
  // 照片铺满主区：按标题和按钮之间剩下的高度算显示多大
  const avail = Math.max(180, main.clientHeight - root.querySelector(".lead").offsetHeight - root.querySelector("#size").offsetHeight - 40);
  const cw = Math.max(120, Math.min(main.clientWidth - 40, avail * W / H));
  crop.style.width = Math.round(cw) + "px";
  root.querySelector("#re").onclick = () => openShoot({ replaceId: u.id, onDone: () => usePicked() });
  const drop = root.querySelector("#drop");
  if (drop) drop.onclick = async () => {
    track("drop_garment", { id: u.id }); await dropMine(u.id);
    if (!S.picked.length) { S.special = null; S.confirmQueue = null; S.closetOpen = true; go(1); toast("去掉了，再挑一件吧", "info"); return; }
    usePicked();
  };
  if (fail) return;

  const k = cw / W, U = g.recog.usableRegion, MIN = Math.round(W * 0.08);
  const [aName, bName] = MEASURE[g.knownName], box = root.querySelector("#box"), lineEl = root.querySelector("#line"), sizeEl = root.querySelector("#size"), lab = root.querySelector("#lab");
  box.innerHTML = BOX_HANDLES.map(([h, label]) => `<i class="crop__h crop__h--${h}" data-h="${h}" tabindex="0" role="button" aria-label="${label}，方向键微调"></i>`).join("");
  const paint = () => {
    box.style.cssText = `left:${(U.x * k).toFixed(1)}px;top:${(U.y * k).toFixed(1)}px;width:${(U.w * k).toFixed(1)}px;height:${(U.h * k).toFixed(1)}px`;
    const a = g.recog.keypoints[aName], b = g.recog.keypoints[bName];
    const len = Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * k), rot = Math.atan2((b[1] - a[1]) * k, (b[0] - a[0]) * k);
    lineEl.style.cssText = `--ax:${(a[0] * k).toFixed(1)}px;--ay:${(a[1] * k).toFixed(1)}px;--bx:${(b[0] * k).toFixed(1)}px;--by:${(b[1] * k).toFixed(1)}px;--len:${len.toFixed(1)}px;--rot:${rot.toFixed(4)}rad`;
    lab.innerHTML = `${esc(g.knownName)} <b>${esc(g.knownCm)}</b> cm`;
  };
  const recompute = () => {
    computeSizes(g); // lib/size.js 的 estimateSizes
    const r = g.sizes?.usableRegionCm;
    sizeEl.textContent = r ? `能裁 ${Math.round(r.w)}×${Math.round(r.h)} cm${Math.min(r.w, r.h) < 18 ? "，有点小，最好再搭一件" : ""}` : (g.sizeError || "算不出大小");
  };
  const clampBox = () => {
    U.w = Math.max(MIN, Math.min(U.w, W)); U.h = Math.max(MIN, Math.min(U.h, H));
    U.x = Math.max(0, Math.min(U.x, W - U.w)); U.y = Math.max(0, Math.min(U.y, H - U.h));
  };
  const applyBox = (h) => (U0, _ka, _kb, dx, dy) => {
    let { x, y, w, h: hh } = U0;
    if (h.includes("w")) { x += dx; w -= dx; }
    if (h.includes("e")) w += dx;
    if (h.includes("n")) { y += dy; hh -= dy; }
    if (h.includes("s")) hh += dy;
    U.x = x; U.y = y; U.w = w; U.h = hh;
  };
  const applyEnd = (which) => (_U0, ka, kb, dx, dy) => {
    const p = which === "a" ? ka : kb;
    g.recog.keypoints[which === "a" ? aName : bName] = [Math.max(0, Math.min(W, p[0] + dx)), Math.max(0, Math.min(H, p[1] + dy))];
  };
  // 拖（热区 44 px）和键盘方向键微调
  const bind = (el, apply) => {
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch {}
      const x0 = e.clientX, y0 = e.clientY, U0 = { ...U }, ka = [...g.recog.keypoints[aName]], kb = [...g.recog.keypoints[bName]];
      const move = (ev) => { apply(U0, ka, kb, (ev.clientX - x0) / k, (ev.clientY - y0) / k); clampBox(); paint(); recompute(); };
      const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); recompute(); };
      el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    });
    el.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      const step = (e.shiftKey ? 10 : 2) * W / 100;
      apply({ ...U }, [...g.recog.keypoints[aName]], [...g.recog.keypoints[bName]], d[0] * step, d[1] * step);
      clampBox(); paint(); recompute();
    });
  };
  box.querySelectorAll("[data-h]").forEach(el => bind(el, applyBox(el.dataset.h)));
  lineEl.querySelectorAll("[data-e]").forEach(el => bind(el, applyEnd(el.dataset.e)));
  // 点数字可改
  lab.onclick = () => {
    lab.innerHTML = `${esc(g.knownName)} <input type="number" inputmode="decimal" value="${esc(g.knownCm)}" min="10" max="200" aria-label="尺寸数值"> cm`;
    const inp = lab.querySelector("input");
    inp.addEventListener("click", (e) => e.stopPropagation());
    inp.focus(); inp.select();
    const commit = () => {
      const v = parseFloat(inp.value);
      if (v >= 10 && v <= 200) { g.knownCm = String(v); u.knownCm = g.knownCm; }
      paint(); recompute();
    };
    inp.addEventListener("blur", commit);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); });
  };
  paint(); recompute();
  root.querySelector("#ok").onclick = () => {
    u.recog = structuredClone(g.recog); u.confirmed = true; u.knownCm = g.knownCm;
    saveMine(mineRec(u)).catch(() => {});
    track("confirm_garment", { id: u.id, w: Math.round(g.sizes?.usableRegionCm.w || 0), h: Math.round(g.sizes?.usableRegionCm.h || 0) });
    S.confirmIdx++;
    if (S.confirmIdx < S.confirmQueue.length) render({ anim: "fade" }); else finishConfirm();
  };
}
// seed：这一轮用哪组卡片变体（程序排的退路用；Agent 那边由服务器每次另取）
function resetPlan() { S.seed = Math.floor(Math.random() * 2 ** 31); S.previews = null; S.seenStyles = []; S.styleIdx = 0; S.plan = null; S.pages = null; S.guide = null; S.focus = null; S.saved = false;
  S.sessionId = null; S.curPlanId = null; S.versions = []; S.planMore = false; S.chatBusy = false; S.effectHello = false; S.pdfDone = false; }

// ================= 3 改成什么 =================
// 12-10 ZH：帆布包留着，抱枕套换成台灯，杯垫换成旧衣圣诞树，下面加一条折起来的「还有更多」；风格挪到下一步单独选。
const ITEMS = [
  { id: "hanging", name: "布艺挂画", sub: "40×50 cm，新手两三个小时", img: `${A}set-hanging.jpg` },
  { id: "tote", name: "帆布包", img: `${A}set-tote.jpg`, soon: true },
  { id: "lamp", name: "拼布台灯", img: `${A}set-lamp.jpg`, soon: true },
  { id: "tree", name: "旧衣圣诞树", img: `${A}set-tree.jpg`, soon: true },
];
const MORE_ITEMS = ["抱枕套", "杯垫", "桌旗", "收纳筐", "宠物垫"];
function screenMake(root) {
  root.innerHTML = frame(`
    ${lead("改成什么", "选好要做的，我来拼三幅给你挑")}
    <div class="items u u--hero">${ITEMS.map(it => `<button class="item ${it.id === S.item ? "on" : ""} ${it.soon ? "soon" : ""}" data-item="${it.id}" ${it.soon ? 'aria-disabled="true"' : `aria-pressed="${it.id === S.item}"`}>
      <span class="item__pic" style="background-image:url(${it.img})"></span>
      <span class="item__t"><b>${it.name}${it.soon ? "<em>打样中</em>" : ""}</b>${it.soon ? "" : `<span>${it.sub}</span>`}</span></button>`).join("")}</div>
    <div class="fold u ${S.moreOpen ? "open" : ""}">
      <button class="fold__h" id="fold" aria-expanded="${!!S.moreOpen}"><span class="fold__dots"><i></i><i></i><i></i></span>
        <span class="fold__t"><b>还有更多</b><small>正在打样</small></span><span class="fold__ar">${ic("next")}</span></button>
      <div class="fold__b"><div class="fold__chips">${MORE_ITEMS.map(t => `<span>${t}</span>`).join("")}</div>
        <p>这些我也在学，做好了第一时间告诉你。</p></div></div>`,
    `<div class="mkbub" id="mkbub" aria-live="polite"><p></p></div>
     <button class="btn btn--primary btn--pill" id="next">让布哩拼三幅</button>`);
  root.querySelectorAll("[data-item]").forEach(b => b.onclick = () => {
    const it = ITEMS.find(x => x.id === b.dataset.item);
    if (it.soon) {
      track("item_soon", { item: it.id });
      const bub = root.querySelector("#mkbub");
      bub.querySelector("p").textContent = `${it.name}我还在打样，记下你想做这个了。先从挂画开始吧。`;
      bub.classList.remove("is-on"); void bub.offsetWidth; bub.classList.add("is-on");
      clearTimeout(bub._t); bub._t = setTimeout(() => bub.classList.remove("is-on"), 3200);
    }
  });
  root.querySelector("#fold").onclick = () => { S.moreOpen = !S.moreOpen; track("more_items", { open: S.moreOpen }); rerender(); };
  root.querySelector("#next").onclick = () => { track("choose_item", { item: S.item }); go(3); };
}

// ================= 3 效果图（12-12 起和选风格合成一页） =================
async function screenStyle(root) {
  if (!S.previews) {
    // Agent 出方案（或换一批）：等待页只显示服务器发来的真实步骤
    const more = !!S.sessionId && S.planMore;
    let r, w;
    try { ({ r, w } = await askAgent(more ? "/api/plan/chat" : "/api/plan", more ? { sessionId: S.sessionId, kind: "more" } : planBody(), more ? "回放另一次真实调用" : "回放真实调用的过程")); }
    catch (e) { if (e?.name === "AbortError") return; return showPlanError(e); }
    if (r.nofit) { S.previews = []; S.sessionId = null; track("plan_nofit"); return render({ anim: "fade" }); }
    if (!r.ok || !r.plans?.length) return showPlanError(new PlanError("server", r.message || ""));
    S.sessionId = r.sessionId; S.planMore = false;
    S.previews = r.plans.map(p => ({ planId: p.planId, name: p.name, desc: p.desc, reason: p.reason, plan: p.plan }));
    rememberCards(S.previews.map(x => x.plan));
    S.styleIdx = 0; S.plan = null;
    track("style_previews", { n: S.previews.length, fake: !!r.fake, more, plans: S.previews.map(p => `${p.name}（${p.plan.template?.id}）`).join("、"), ...turnCost(r) });
    w.push(plansLine(S.previews.length));
    const t = nav;
    await wait(700);
    if (t !== nav) return;
    return render({ anim: "fade" });
  }
  const pv = S.previews;
  if (!pv.length) {
    root.innerHTML = frame(`<div class="emptywrap">${emptyHtml("布还差一点", S.garments.every(g => g.recog.keypoints?.waistLeft) ? "裤腿比较窄，铺不满一整幅画，再添一件上衣试试。" : "手头的布还不够铺满一幅画，再添一件大点的衣服试试。", "回去加衣服")}</div>`);
    root.querySelector("#emptyBtn").onclick = () => go(1);
    return;
  }
  // 每一幅各自记着改过的每一版（退回上一版用）；当前看的是哪一幅，S.versions 就指向它的那一串
  pv.forEach(x => { x.versions ??= [{ planId: x.planId, plan: x.plan, name: x.name, desc: x.desc, reply: "" }]; });
  if (!(S.styleIdx < pv.length)) S.styleIdx = 0;
  pickPreview(S.styleIdx);
  return screenEffect(root);
}
function pickPreview(k) {
  const x = S.previews[k];
  S.styleIdx = k; S.versions = x.versions;
  const v = x.versions.at(-1);
  S.plan = v.plan; S.curPlanId = v.planId; S.style = v.plan.style.id; S.focus = null;
}

// ================= 3 效果图：挑一幅，和布哩说一句就能改 =================
// 上面一幅大画，下面一排小图换着看，再下面一句话改。改的时候布哩从画框右下角出来，画上走一道金线；改完从布哩那里一圈圈亮开。
const clipAlt = (s) => {
  const t = [...String(s || "").trim()];
  if (t.length <= 60) return t.join("");
  const cut = t.slice(0, 60).join("");
  const i = Math.max(...["，", "。", "；", "、", "？", "！"].map(c => cut.lastIndexOf(c)));
  return i >= 12 ? cut.slice(0, i + 1) : cut; // 超过 60 字就截到标点处
};
const PLY_POSE = { think: "ply-think-cut.png", happy: "ply-happy-cut.png", look: "ply-look-cut.png", magic: "ply-magic-cut.png", work: "ply-work-cut.png", hello: "ply-hello-cut.png" };
Object.values(PLY_POSE).forEach(f => { const i = new Image(); i.src = A + f; }); // 先下载，出场时不闪
async function screenEffect(root) {
  if (!S.plan || !S.previews?.length) return go(3);
  const pv = S.previews, p = S.plan, cur = S.versions.at(-1);
  root.innerHTML = frame(`
    ${lead(esc(cur.name || p.style.name), esc(demoNote()))}
    <div class="hang hang--fill u u--hero" id="hang"><div class="frame frame--${S.frameStyle}" id="fr"><canvas id="fx" class="fx-main" data-fit></canvas>
</div></div>
    ${pv.length > 1 ? `<div class="pick u"><div class="pick__minis" role="radiogroup" aria-label="方案">${pv.map((x, k) => `<button class="mini mini--s" data-k="${k}" role="radio" aria-checked="${k === S.styleIdx}" aria-label="${esc(x.versions.at(-1).name || x.name)}"><span class="frame frame--${S.frameStyle}"><canvas></canvas></span></button>`).join("")}</div></div>` : ""}
    <div class="chat u" id="chat"><p class="chat__said" id="said"></p><p class="chat__say" id="say" aria-live="polite"></p><div class="chat__work" id="work" aria-live="polite">${plyAnim("sew", "plyst--sew")}<p><span id="workT"></span><i class="dots"><b></b><b></b><b></b></i></p></div><p class="from__t" id="hint"></p></div>
    <div class="talk u" id="talk"><div class="dchips" id="dchips"></div>
      <div class="talk__bar"><input type="text" id="talkIn" maxlength="60" placeholder="试玩版只能说录过的那几句" aria-label="想怎么改，说一句就行">
        <button class="talk__send" id="talkGo" aria-label="发送">${ic("next")}</button>
        <button class="talk__cancel" id="talkStop" hidden aria-label="取消这次修改">取消</button></div>
    </div>`,
    `<button class="btn btn--primary btn--pill" id="ok">就要这一幅</button>
     <span class="barlinks"><button class="link" id="more" ${demoHasMore() ? "" : "hidden"}>${ic("refresh")}换一批</button><button class="link" id="undo" ${S.versions.length > 1 ? "" : "hidden"}>退回上一版</button></span>`);
  root.querySelector(".scr__main").classList.add("scr__main--fill");
  const hang = root.querySelector("#hang"), fr = root.querySelector("#fr"), hint = root.querySelector("#hint"), said = root.querySelector("#said"), say = root.querySelector("#say"), chat = root.querySelector("#chat");
  const work = root.querySelector("#work"), bub = root.querySelector("#workT");
  const last = S.versions.at(-1);
  if (last?.said) { said.textContent = last.said; say.textContent = last.reply; }
  else if (pv[S.styleIdx]?.reason) { say.textContent = pv[S.styleIdx].reason; say.classList.add("is-note"); } // 布哩说这一幅为什么适合你的衣服
  const input = root.querySelector("#talkIn"), goBtn = root.querySelector("#talkGo"), stopBtn = root.querySelector("#talkStop");
  const okBtn = root.querySelector("#ok"), moreBtn = root.querySelector("#more"), undoBtn = root.querySelector("#undo");
  let cv = root.querySelector("#fx"), labels = [], chatAc = null, busy = false, plyTimer = 0;
  const listOf = (plan) => [...plan.pieces.map(x => ({ ...x, kind: "底布" })), ...(plan.appliques || []).map(x => ({ ...x, kind: "贴布" }))];
  // S.focus：点中的是一块布（编号）或一件衣服（id），画面上只亮它
  const paint = (canvas = cv, plan = S.plan) => {
    const list = listOf(plan);
    const x = list.find(y => y.id === S.focus), g = S.garments.find(y => y.id === (x ? x.garmentId : S.focus));
    labels = drawArt(canvas, plan, S.garments, { focus: x ? [x.id] : g ? list.filter(y => y.garmentId === g.id).map(y => y.id) : null, bare: true, onlyFocusLabels: true });
    fitCanvas(canvas, hang);
    chat.classList.toggle("is-from", !!g);
    const pic = g ? thumbOf({ cut: cutOf(g), url: g.url }, "from__img") : "";
    if (x) {
      const c = x.kind === "裁片" ? bbox(cutPolygon(x, S.frame, SEAM)) : null;
      hint.innerHTML = `${pic}<span><b>${esc(gLabel(g))}</b><small>${x.kind} ${x.id}，${c ? `${c.w.toFixed(1)}×${c.h.toFixed(1)}` : `${x.w}×${x.h}`} cm</small></span>`;
    } else hint.innerHTML = "";
  };
  const focus = (id) => { S.focus = id === S.focus ? null : id; if (S.focus) track("focus_piece", { piece: S.focus }); paint(); };
  paint();
  // 画的大小跟着剩下的空间走：下面的回复多一行、少一行，画就跟着缩放，输入条始终在一屏里
  const ro = new ResizeObserver(() => { if (!root.isConnected) return ro.disconnect(); fr.querySelectorAll("canvas.fx-main").forEach(c => fitCanvas(c, hang)); });
  ro.observe(hang);
  // 小图：点一下换成那一幅（各自改过的版本跟着走）
  const drawMini = (k) => { const el = root.querySelector(`[data-k="${k}"] canvas`); if (el) drawArt(el, pv[k].versions.at(-1).plan, S.garments, { bare: true }); };
  root.querySelectorAll("[data-k]").forEach(el => {
    drawMini(+el.dataset.k);
    el.classList.toggle("on", +el.dataset.k === S.styleIdx);
    el.onclick = () => { if (busy || +el.dataset.k === S.styleIdx) return; pickPreview(+el.dataset.k); track("switch_plan", { rank: S.styleIdx }); render({ anim: "fade" }); };
  });
  hang.addEventListener("click", (e) => {
    if (e.target.tagName !== "CANVAS" || busy) return;
    const r = e.target.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * e.target.width, y = (e.clientY - r.top) / r.height * e.target.height;
    const hit = [...labels].reverse().find(l => inPoly([x, y], l.poly));
    if (hit) focus(hit.id);
  });
  // 改的时候：画面淡一点，画下面一行字说布哩在做什么（12-12 ZH：不要角落弹出的布哩和光晕，太怪）
  const ply = (pose, text = "") => { if (text) bub.textContent = text; };
  const plyAway = () => {};
  // 改完：新画淡入
  let swapT = 0;
  const swapArt = (plan) => {
    clearTimeout(swapT); // 连点「退回」：上一次没揭完的直接收尾，框里永远只留当前这张
    const prev = fr.querySelector("canvas.fx-new");
    if (prev) { fr.querySelectorAll("canvas.fx-main:not(.fx-new)").forEach(c => c.remove()); prev.classList.remove("fx-new", "in"); cv = prev; }
    const old = fr.querySelector("canvas.fx-main");
    const nc = document.createElement("canvas");
    nc.className = "fx-main fx-new";
    nc.style.width = old.style.width; nc.style.height = old.style.height;
    old.after(nc);
    paint(nc, plan);
    requestAnimationFrame(() => requestAnimationFrame(() => nc.classList.add("in")));
    swapT = setTimeout(() => { old.remove(); nc.classList.remove("fx-new", "in"); cv = nc; }, 1000);
    drawMini(S.styleIdx);
  };
  const setName = () => { const t = root.querySelector("h1"); if (t) t.textContent = S.versions.at(-1)?.name || cur.name; };
  const setBusy = (on, text = "") => {
    busy = S.chatBusy = on;
    hang.classList.toggle("is-busy", on); work.classList.toggle("is-on", on);
    okBtn.disabled = on; moreBtn.disabled = on;
    root.querySelectorAll("[data-k]").forEach(b => (b.disabled = on));
    if (stopBtn) stopBtn.hidden = !on;
    if (goBtn) goBtn.hidden = on;
    if (on) { S.focus = null; paint(); hint.innerHTML = ""; said.textContent = text; say.textContent = ""; say.classList.remove("is-note"); ply("think", "我来看看怎么调。"); }
  };
  const send = async (text, kind = "modify") => {
    if (busy) return;
    if (kind === "modify") { text = [...String(text || "").trim()].slice(0, 60).join(""); if (!text) { input?.focus(); return; } input.value = ""; }
    if (!S.sessionId) {
      say.innerHTML = `${esc(PLAN_ERR_TEXT.session)}<button class="chat__alt" id="replan">重新拼一批</button>`;
      root.querySelector("#replan").onclick = () => { S.previews = null; S.plan = null; render({ anim: "fade" }); };
      return;
    }
    const ac = chatAc = planAbort = new AbortController();
    setBusy(true, text); refreshChips();
    let prevFail = false, outcome = null;
    try {
      const r = await streamPlan("/api/plan/chat", { sessionId: S.sessionId, kind, planId: S.curPlanId, text }, {
        signal: ac.signal,
        onEvent: (e) => { okCount = -99; const t = stepText(e, prevFail); if (e.tool === "try_layout" || e.tool === "modify_plan") prevFail = !e.ok; if (t) bub.textContent = t; },
      });
      if (r.plan) {
        S.plan = r.plan; S.curPlanId = r.planId; S.style = r.plan.style.id; S.focus = null;
        S.versions.push({ planId: r.planId, plan: r.plan, name: r.name || S.versions.at(-1)?.name || cur.name, desc: cur.desc, said: text, reply: r.reply || "改好了，你看看。" });
        setName();
        swapArt(r.plan);
        said.textContent = text;
        say.textContent = r.reply || "改好了，你看看。"; // 布哩的回复留在画下面一行
        outcome = ["happy", "改好了，你看看。"];
        undoBtn.hidden = S.versions.length < 2; refreshChips();
        rememberCards([r.plan]);
        track("chat_change", { kind, said: text, reply: r.reply || "", planId: r.planId, card: r.plan.template?.id, ...turnCost(r) });
      } else if (r.cannot) {
        say.innerHTML = `${esc(r.cannot)}${r.alternative ? `<button class="chat__alt" id="alt">${esc(clipAlt(r.alternative))}</button>` : ""}`;
        const alt = root.querySelector("#alt");
        if (alt) alt.onclick = () => send(alt.textContent); // 点了把它当作下一句话发出去
        outcome = ["look", r.alternative ? "这样不太行，下面有个别的办法。" : "这样不太行，看看下面的原因。"];
        track("chat_cannot", { kind, said: text, cannot: r.cannot, alternative: r.alternative || "", ...turnCost(r) });
      } else if (r.ask) {
        say.textContent = r.ask; input?.focus(); // 反问：显示问句，输入条聚焦
        outcome = ["look", "想问你一句。"];
        track("chat_ask", { kind, said: text, ask: r.ask, ...turnCost(r) });
      } else {
        say.textContent = r.message || "这句我没改出来，换个说法再试试。"; outcome = ["look", ""];
        track("chat_none", { kind, said: text, ...turnCost(r) });
      }
    } catch (e) {
      if (e?.name === "AbortError") say.textContent = "好，这次先不改了。";
      else if (e?.kind === "session") {
        S.sessionId = null; S.planMore = false; outcome = ["look", ""];
        say.innerHTML = `${esc(e.message)}<button class="chat__alt" id="replan">重新拼一批</button>`;
        root.querySelector("#replan").onclick = () => { S.previews = null; S.plan = null; render({ anim: "fade" }); };
        track("chat_error", { kind: "session", said: text });
      }
      else { say.textContent = e instanceof PlanError ? e.message : PLAN_ERR_TEXT.server; outcome = ["look", ""]; track("chat_error", { kind: e?.kind || "server", said: text }); }
    } finally {
      chatAc = null; setBusy(false); refreshChips();
      bub.textContent = "";
    }
  };
  // 试玩版：当前这一版录过的那句修改做成可点的句子
  const refreshChips = () => {
    const box = root.querySelector("#dchips"); if (!box) return;
    const opts = busy ? [] : demoChatOptions(S.curPlanId), note = busy || opts.length ? "" : demoChatHint(S.curPlanId);
    box.innerHTML = opts.map(t => `<button class="dchip">${esc(t)}</button>`).join("") + (note ? `<span class="dchips__note">${esc(note)}</span>` : "");
    box.querySelectorAll(".dchip").forEach(b => b.onclick = () => send(b.textContent));
  };
  refreshChips();
  goBtn.onclick = () => send(input.value);
  if (!S.sessionId && !last?.said) { say.textContent = "这是上次那幅。想大改的话，点「换一批」我重新拼。"; say.classList.add("is-note"); }
  stopBtn.onclick = () => chatAc?.abort(); // 输入条可以取消
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    if (e.isComposing || e.keyCode === 229) return; // 中文输入法组字时按回车不能误发
    e.preventDefault(); send(input.value);
  });
  input.addEventListener("input", () => { if ([...input.value].length > 60) input.value = [...input.value].slice(0, 60).join(""); });
  // 键盘弹出时输入条不能被挡住（visualViewport）
  const vv = window.visualViewport;
  const fitKb = () => {
    if (!root.isConnected) { vv?.removeEventListener("resize", fitKb); return; }
    if (!vv || !root.isConnected) return;
    const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop);
    root.style.setProperty("--kb", kb + "px");
    if (kb > 40) root.querySelector("#talk")?.scrollIntoView({ block: "end" });
  };
  input.addEventListener("focus", () => { vv?.addEventListener("resize", fitKb); fitKb(); });
  input.addEventListener("blur", () => { vv?.removeEventListener("resize", fitKb); root.style.setProperty("--kb", "0px"); });
  // 退回上一版：本机留着每一版；之后改的那一句会把这一版的 planId 一起带给服务器
  undoBtn.onclick = () => {
    if (busy || S.versions.length < 2) return;
    S.versions.pop();
    const v = S.versions.at(-1);
    S.plan = v.plan; S.curPlanId = v.planId; S.style = v.plan.style.id; S.focus = null;
    setName(); swapArt(v.plan);
    said.textContent = ""; say.textContent = "回到上一版了。";
    undoBtn.hidden = S.versions.length < 2; refreshChips();
    track("chat_undo", { planId: v.planId });
  };
  const doMore = () => { track("more_styles", { from: pv.map(x => x.versions.at(-1).name).join(",") }); S.planMore = !!S.sessionId; S.previews = null; S.plan = null; render({ anim: "fade" }); };
  moreBtn.onclick = () => {
    if (busy) return;
    if (!pv.some(x => x.versions.length > 1)) return doMore();
    const c = openSheet(`${sheetHead("换一批？")}<div class="sheet__body"><p class="body">刚才改过的那几版会一起换掉，回不来了。</p></div>
      <div class="sheet__foot"><div class="row" style="width:100%"><button class="btn btn--secondary" data-close>先留着</button><button class="btn btn--primary" id="moreYes">换一批</button></div></div>`);
    c.querySelector("#moreYes").onclick = () => { closeSheet(); doMore(); };
  };
  okBtn.onclick = () => {
    track("choose_style", { rank: S.styleIdx, planId: S.curPlanId, edits: S.versions.length - 1 });
    track("confirm_effect", { planId: S.curPlanId }); S.pages = null; S.guide = null; go(5);
  };
}

// ================= 6 确认方案 =================
const garmentNames = () => Object.fromEntries(S.garments.map((g, i) => [g.id, `Garment ${i + 1}`]));
function estimate(p) {
  const n = p.pieces.length + (p.appliques || []).length * 1.5;
  const lv = n <= 4 ? "入门" : n <= 8 ? "进阶" : "挑战";
  const min = 70 + p.pieces.length * 14 + (p.appliques || []).length * 18;
  return { lv, time: min < 90 ? `约 ${Math.round(min / 10) * 10} 分钟` : `约 ${(Math.round(min / 30) / 2).toString()} 小时` };
}
// 12-12 晚 ZH：不要「下剪前再看一眼」；这一页做成一张工作台：画放中间，纸样、裁好的布、针线摆在旁边，
// 每样东西旁边写着它对应的数（几张纸样、几块布、要多久），一眼看到要做多少事。画框也在这一页选。
function screenConfirm(root) {
  const p = S.plan, st = STYLE_BY_ID[S.style], est = estimate(p);
  const pages = buildPolyTemplate(p, S.frame, SEAM, garmentNames(), S.paper);
  const apps = (p.appliques || []).length;
  const mats = matsOf(p, pages.length);
  const name = S.versions.at(-1)?.name || st.name;
  const nG = new Set([...p.pieces, ...(p.appliques || [])].map(x => x.garmentId)).size;
  const tag = (cls, b, t) => `<span class="dtag dtag--${cls}"><b>${b}</b>${t}</span>`;
  root.innerHTML = frame(`
    ${lead(esc(name), "挑个配框看看效果，确认就出 1:1 纸样")}
    <div class="bench u u--hero" id="bench">
      <img class="bench__p bench__p--pat" src="${A}kit-pattern.webp" alt="">
      <img class="bench__p bench__p--sc" src="${A}tool-scissors.png" alt="">
      <img class="bench__p bench__p--cuts" src="${A}prop-cuts.png" alt="">
      <img class="bench__p bench__p--spool" src="${A}tool-spool.png" alt="">
      <div class="bench__hang" id="dhang"><div class="frame frame--${S.frameStyle}" id="dfr"><canvas id="th" data-fit></canvas></div></div>
      ${tag("pat", `${pages.length} 张 ${S.paper}`, "纸样")}
      ${tag("cuts", `${p.pieces.length + apps} 块布`, `从 ${nG} 件衣服上裁`)}
      ${tag("time", est.time, est.lv)}
    </div>
    <div class="opts u">
      <span class="opts__k">配框预览</span>
      <div class="fpick" role="radiogroup" aria-label="画框">${FRAMES.map(f => `<button class="fpick__b${f.id === S.frameStyle ? " on" : ""}" data-frame="${f.id}" role="radio" aria-checked="${f.id === S.frameStyle}"><i class="fchip__sw fchip__sw--${f.id}"></i><span>${f.name}</span></button>`).join("")}</div>
      <span class="opts__k">打印纸张</span>
      <div class="seg seg--s" role="radiogroup" aria-label="纸样打印在"><button class="${S.paper === "A4" ? "on" : ""}" data-paper="A4" role="radio" aria-checked="${S.paper === "A4"}">A4</button><button class="${S.paper === "A3" ? "on" : ""}" data-paper="A3" role="radio" aria-checked="${S.paper === "A3"}">A3</button></div>
    </div>
    <button class="link u" id="mats">材料和工具 · ${mats.length} 样${ic("next")}</button>`,
    `<button class="btn btn--primary btn--pill" id="ok">确认，出纸样</button>
     <button class="link" id="edit">再改改</button>`);
  root.querySelector(".scr__main").classList.add("scr__main--fill");
  const cv = root.querySelector("#th"), dh = root.querySelector("#dhang");
  drawArt(cv, p, S.garments, { bare: true });
  fitCanvas(cv, dh);
  const ro = new ResizeObserver(() => { if (!root.isConnected) return ro.disconnect(); fitCanvas(cv, dh); });
  ro.observe(dh);
  // 选画框：每个都写着名字，宽度固定，换了也不挪位置；画上的框当场换
  root.querySelectorAll("[data-frame]").forEach(b => b.onclick = () => {
    S.frameStyle = b.dataset.frame; track("pick_frame", { frame: S.frameStyle }); saveDraft();
    root.querySelector("#dfr").className = `frame frame--${S.frameStyle}`;
    root.querySelectorAll("[data-frame]").forEach(x => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", on); });
  });
  root.querySelector("#mats").onclick = () => { track("open_mats"); openSheet(`${sheetHead("材料和工具")}<div class="sheet__body"><div class="list">${mats.map(([i, t, d, more]) => `<div class="li"><span class="li__ic">${ic(i)}</span><span class="li__t">${esc(t)}<small>${esc(more || d)}</small></span></div>`).join("")}</div></div>`); };
  root.querySelectorAll("[data-paper]").forEach(b => b.onclick = () => { S.paper = b.dataset.paper; track("switch_paper", { paper: S.paper }); saveDraft(); rerender(); });
  root.querySelector("#edit").onclick = () => go(3);
  root.querySelector("#ok").onclick = () => { track("confirm_plan", { template: p.template.id, paper: S.paper, frame: S.frameStyle }); S.pages = null; S.guide = null; go(6); };
}

// ================= 7 纸样 =================
// 那叠纸上面放内容最多、方向一致的三张（第 1 张可能只有一小块贴布，看着是空的）；返回页码，最满的在前
function fullPages(pg) {
  const fill = (x) => x.items.reduce((t, it) => t + (it.wMm || 0) * (it.hMm || 0), 0) / (x.widthMm * x.heightMm);
  const ls = pg.map((x, i) => ({ i, f: fill(x), l: x.widthMm > x.heightMm })).sort((a, b) => b.f - a.f);
  return ls.filter(x => x.l === ls[0].l).slice(0, 3).map(x => x.i); // 只放和最满那张同方向的，横竖混着放会盖住下面一排
}
async function screenPattern(root) {
  if (!S.pages) {
    const t = nav;
    const l = loading("我在排 1:1 纸样", ["每块底布外圈多留 1 cm 缝边", "按衣服分张排进纸里", "整理好每一步的图解"]);
    await wait(800);
    if (t !== nav) return;
    // 步骤和每步的图由程序按方案算（lib/guide.js）；以后接模型，只让它润色每步的文字
    S.pages = buildPolyTemplate(S.plan, S.frame, SEAM, garmentNames(), S.paper); S.guide = buildGuide(S.plan, S.garments, S.frame, SEAM);
    addTileTip();
    await l.done();
    if (t !== nav) return;
    return render({ anim: "fade" });
  }
  const pg = S.pages;
  const top = fullPages(pg);
  root.innerHTML = frame(`
    ${lead("这幅画的纸样", `1:1 实际大小，共 ${pg.length} 张 ${S.paper}`)}
    <button class="pstack u u--hero" id="open0" style="--ar:${(pg[top[0]].widthMm / pg[top[0]].heightMm).toFixed(3)}" aria-label="看第 ${top[0] + 1} 张大图">${top.map(i => pg[i]).reverse().map((x, i, arr) => `<span class="pstack__p" style="--i:${arr.length - 1 - i}"><canvas data-ps="${pg.indexOf(x)}"></canvas></span>`).join("")}</button>
    <div class="pstrip u">${pg.map((x, i) => `<button class="pstrip__p" data-pg="${i}" style="--c:${GCOLORS[gIdx(x.garmentId)]}" aria-label="第 ${i + 1} 张：${esc(gLabel(S.garments[gIdx(x.garmentId)]))}"><canvas></canvas><span>${i + 1}</span></button>`).join("")}</div>
    <div class="plegend u">${S.garments.map((g, k) => `<span class="plegend__g" style="--c:${GCOLORS[k]}">${thumbOf({ cut: cutOf(g), url: g.url }, "plegend__img")}<b>Garment ${k + 1}</b></span>`).join("")}</div>
    <p class="ptip u">PDF 上的 Garment 1、2… 对应上面这几件。打印选「实际大小」，先量左下角 10 cm 校准线。</p>`,
    S.pdfDone ? `<button class="btn btn--primary btn--pill" id="next">开始制作</button>
     <button class="link" id="pdf">${ic("down")}再下载一次</button>`
    : `<button class="btn btn--primary btn--pill" id="pdf">${ic("down")}下载纸样 PDF</button>
     <button class="link" id="next">先看怎么做</button>`);
  root.querySelector("#open0").onclick = () => openPage(top[0]);
  root.querySelectorAll("[data-ps]").forEach(c => drawPage(c, pg[+c.dataset.ps], 0.9));
  root.querySelectorAll("[data-pg]").forEach(el => { drawPage(el.querySelector("canvas"), pg[+el.dataset.pg], 0.3); el.onclick = () => openPage(+el.dataset.pg); });
  root.querySelector("#pdf").onclick = (e) => downloadPdf(e.currentTarget);
  root.querySelector("#next").onclick = () => { S.guideIdx = 0; S.doneSteps = {}; track("start_guide", { steps: S.guide.length }); go(7); };
}
// 下纸样 PDF：本机生成（lib/mini-pdf.js），不用联网。微信里存不了文件，给一张说明；手机浏览器能分享文件的，直接发出去
async function downloadPdf(btn) {
  const name = `布哩-${workName()}-纸样.pdf`;
  if (false) { // 试玩版没有服务器，微信里也走普通下载。原来：微信：服务器临时放一份，给链接（跳到浏览器后手机里的进度不在了，所以不能让人「去浏览器再点一次」）
    track("pdf_wechat");
    const el = openSheet(`${sheetHead("把纸样带出微信")}<div class="sheet__body">
      <div class="fb__hi"><p>微信里存不了 PDF。我把纸样放成一个链接，复制到手机浏览器或电脑上打开，就能下载打印。</p></div>
      <input class="linkbox" id="pdfLink" readonly value="正在生成链接…" aria-label="纸样下载链接">
      <p class="cap-t" style="margin-top:8px">链接保留 2 小时。复制不了的话，长按上面的链接全选复制。</p></div>
      <div class="sheet__foot"><button class="btn btn--primary" id="cpLink" disabled>复制链接</button></div>`);
    const box = el.querySelector("#pdfLink"), cp = el.querySelector("#cpLink");
    try {
      const r = await fetch(`/api/pdf?name=${encodeURIComponent(name)}`, { method: "POST", body: renderPolyPdf(S.pages, MiniPDF).output() });
      const j = await r.json(); if (!j.ok) throw new Error(j.error);
      box.value = new URL(j.url, location.href).href; cp.disabled = false;
      S.pdfDone = true; saveDraft();
    } catch { box.value = "链接没生成出来，检查一下网络再试"; return; }
    cp.onclick = async () => {
      try { await navigator.clipboard.writeText(box.value); toast("链接已复制"); }
      catch { box.focus(); box.select(); try { document.execCommand("copy"); toast("链接已复制"); } catch { toast("长按链接复制吧", "info"); } }
    };
    return;
  }
  if (btn) btn.dataset.state = "loading";
  try {
    const doc = renderPolyPdf(S.pages, MiniPDF);
    const file = new File([doc.output()], name, { type: "application/pdf" });
    if (IS_TOUCH && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); }
      catch (e) { if (e?.name === "AbortError") { if (btn) delete btn.dataset.state; return; } doc.save(name); }
    } else doc.save(name);
    S.pdfDone = true; saveDraft();
    track("download_template", { pages: S.pages.length });
    toast(`纸样已生成，共 ${S.pages.length} 张`);
    if (S.step === 6 && !S.special) rerender();
  } catch (err) { showError("crash", { detail: err.message }); }
  if (btn) delete btn.dataset.state;
}
// 存图：电脑上直接下载；手机和微信里弹出大图，长按保存（微信不认下载链接），能分享的再给一个「发给朋友」
function saveImage(canvas, name) {
  const url = canvas.toDataURL("image/png");
  if (!IS_TOUCH && !IS_WX) { const a = document.createElement("a"); a.href = url; a.download = name; a.click(); toast("图片已保存"); return; }
  const el = openSheet(`${sheetHead("长按图片保存")}<div class="sheet__body"><img class="savepic" src="${url}" alt="${esc(name)}"><p class="cap-t" style="margin-top:10px;text-align:center">长按图片，存到相册或直接发给朋友</p></div>
    <div class="sheet__foot" hidden><button class="btn btn--primary" id="shareImg">发给朋友</button></div>`);
  if (IS_WX || !navigator.canShare) return;
  canvas.toBlob((b) => {
    if (!b) return;
    const f = new File([b], name, { type: "image/png" });
    if (!navigator.canShare({ files: [f] })) return;
    el.querySelector(".sheet__foot").hidden = false;
    el.querySelector("#shareImg").onclick = () => navigator.share({ files: [f] }).catch(() => {});
  }, "image/png");
}
function openPage(i) {
  const x = S.pages[i], k = gIdx(x.garmentId);
  const el = openSheet(`${sheetHead(`${gLabel(S.garments[k])} · 第 ${i + 1} 张`)}<div class="sheet__body"><div class="big"><canvas></canvas></div>
    <p class="cap-t" style="margin-top:10px">${x.paper} · ${x.items.map(it => it.pieceId).join("、")}</p></div>
    <div class="sheet__foot"><button class="btn btn--secondary" id="pdf2">${ic("down")}下载整套 PDF</button></div>`);
  drawPage(el.querySelector("canvas"), x, 2);
  el.querySelector("#pdf2").onclick = (e) => downloadPdf(e.currentTarget);
}
// 纸样缩略图：画真的裁剪线（实线）和缝线（虚线），颜色跟衣服走
function drawPage(canvas, pg, s) {
  const dpr = 2;
  canvas.width = pg.widthMm * s * dpr; canvas.height = pg.heightMm * s * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, pg.widthMm * s, pg.heightMm * s);
  const c = gColor(pg.garmentId);
  // 纸样纸的 1 cm 浅网格，每 5 cm 深一点
  for (let mm = 10; mm < Math.max(pg.widthMm, pg.heightMm); mm += 10) {
    ctx.strokeStyle = mm % 50 ? "rgba(52,80,111,.06)" : "rgba(52,80,111,.13)"; ctx.lineWidth = .6;
    if (mm < pg.widthMm) { ctx.beginPath(); ctx.moveTo(mm * s, 0); ctx.lineTo(mm * s, pg.heightMm * s); ctx.stroke(); }
    if (mm < pg.heightMm) { ctx.beginPath(); ctx.moveTo(0, mm * s); ctx.lineTo(pg.widthMm * s, mm * s); ctx.stroke(); }
  }
  // 校准线
  ctx.strokeStyle = "#24211D"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(10 * s, (pg.heightMm - 8) * s); ctx.lineTo(110 * s, (pg.heightMm - 8) * s); ctx.stroke();
  for (const it of pg.items) {
    const sym = Object.getOwnPropertySymbols(it)[0], d = sym ? it[sym] : null;
    ctx.save();
    ctx.beginPath(); ctx.rect(it.xMm * s, it.yMm * s, it.wMm * s, it.hMm * s); ctx.clip();
    const ox = (it.xMm - (d?.leftMm || 0)) * s, oy = (it.yMm - (d?.topMm || 0)) * s;
    const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y], j) => (j ? ctx.lineTo : ctx.moveTo).call(ctx, ox + x * s, oy + y * s)); ctx.closePath(); };
    if (d?.outline?.length) {
      path(d.outline); ctx.globalAlpha = it.kind === "applique" ? .2 : .1; ctx.fillStyle = c; ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, s * .9); ctx.setLineDash([]); ctx.stroke();
      if (d.stitchOutline?.length) { path(d.stitchOutline); ctx.setLineDash([4 * s, 3 * s]); ctx.lineWidth = Math.max(.8, s * .6); ctx.stroke(); ctx.setLineDash([]); }
    } else { ctx.strokeStyle = c; ctx.strokeRect(it.xMm * s, it.yMm * s, it.wMm * s, it.hMm * s); }
    ctx.restore();
    if (it.tile) { // 分张的大裁片：四角画对齐用的十字
      ctx.strokeStyle = c; ctx.lineWidth = 1; const k = 6 * s;
      for (const [x, y] of [[it.xMm, it.yMm], [it.xMm + it.wMm, it.yMm], [it.xMm, it.yMm + it.hMm], [it.xMm + it.wMm, it.yMm + it.hMm]]) {
        ctx.beginPath(); ctx.moveTo(x * s - k, y * s); ctx.lineTo(x * s + k, y * s); ctx.moveTo(x * s, y * s - k); ctx.lineTo(x * s, y * s + k); ctx.stroke();
      }
    }
    ctx.fillStyle = c; ctx.font = `600 ${Math.round(10 + s * 9)}px -apple-system, sans-serif`;
    ctx.fillText(it.pieceId + (it.tile ? ` ${it.tile.index}/${it.tile.total}` : ""), it.xMm * s + 6 * s + 3, it.yMm * s + 16 * s + 8);
  }
}

// ================= 8 跟着做 =================
let lock = null;
async function wakeLock(on) {
  try {
    if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => (lock = null)); }
    else if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}
// 12-10 ZH：每一步都要有自己的图，不能都放成品挂画。步骤由 lib/guide.js 按方案真算出来：
// 准备 → 打印纸样 → 一件一件裁（衣服照片上画纸样摆哪）→ 一轮一轮拼底布（画这一轮缝哪几条线）→ 烫贴布 → 绷框三步 → 挂上墙。
// 裁剪图：这件衣服的照片上，画出每块纸样摆在哪、剪刀走哪条线。
// 位置和效果图用同一套换算：画面上的点 p（cm）对应照片上的 usableRegion 左上 + (p - anchor + src) / cmPerPx。
function cutShapes(g) {
  const k = g.sizes.cmPerPx, u = g.recog.usableRegion;
  const map = (poly, anchor, src) => poly.map(([x, y]) => [u.x + (x - anchor[0] + src[0]) / k, u.y + (y - anchor[1] + src[1]) / k]);
  const out = [];
  for (const p of S.plan.pieces.filter(x => x.garmentId === g.id)) {
    const b = bbox(p.polygon), an = [b.minX, b.minY], src = [p.offset.x, p.offset.y], c = bbox(cutPolygon(p, S.frame, SEAM));
    out.push({ id: p.id, cut: map(cutPolygon(p, S.frame, SEAM), an, src), sew: map(p.polygon, an, src), size: `${c.w.toFixed(1)}×${c.h.toFixed(1)} cm`, kind: "底布", area: c.w * c.h });
  }
  for (const a of (S.plan.appliques || []).filter(x => x.garmentId === g.id)) {
    out.push({ id: a.id, cut: map(appliqueOutline(a, 64), a.center, a.src), sew: null, size: `${apName(a)} ${a.w}×${a.h} cm`, kind: "贴布", area: 0 });
  }
  return out;
}
function drawCutMap(canvas, g, shapes, color, focus) {
  const img = g.img, all = shapes.flatMap(s => s.cut);
  const kp = Object.values(g.recog.keypoints || {}), pts = [...all, ...kp];
  let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
  const m = 0.08 * Math.max(x1 - x0, y1 - y0);
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(img.naturalWidth, x1 + m); y1 = Math.min(img.naturalHeight, y1 + m);
  // 放宽到 7:6，正好铺满卡片；纸样一块都不裁掉
  const want = (y1 - y0) * 7 / 6, lack = want - (x1 - x0);
  if (lack > 0) { x0 = Math.max(0, x0 - lack / 2); x1 = Math.min(img.naturalWidth, x0 + want); x0 = Math.max(0, x1 - want); }
  const sc = 700 / (x1 - x0), W = canvas.width = 700, H = canvas.height = Math.round((y1 - y0) * sc);
  const ctx = canvas.getContext("2d");
  const P = ([x, y]) => [(x - x0) * sc, (y - y0) * sc];
  const path = (poly) => { poly.forEach((q, i) => { const [x, y] = P(q); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); };
  ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, W, H);
  ctx.beginPath(); ctx.rect(0, 0, W, H); shapes.forEach(s => path(s.cut));
  ctx.fillStyle = "rgba(246, 242, 234, .62)"; ctx.fill("evenodd");
  // 纸样：半透明白纸盖在布上，看得出「这里放一张纸样」
  const lw = Math.max(2, W / 260);
  for (const s of shapes) {
    const on = !focus || focus === s.id;
    ctx.save(); ctx.globalAlpha = on ? 1 : .4;
    ctx.beginPath(); path(s.cut); ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fill();
    ctx.lineWidth = lw * 2.4; ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.stroke();
    ctx.lineWidth = lw * 1.3; ctx.strokeStyle = color; ctx.stroke();
    if (s.sew) { ctx.beginPath(); path(s.sew); ctx.setLineDash([lw * 3, lw * 2.4]); ctx.lineWidth = lw * .8; ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.stroke(); ctx.setLineDash([]); }
    const c = s.cut.reduce((a, q) => [a[0] + q[0] / s.cut.length, a[1] + q[1] / s.cut.length], [0, 0]);
    const [cx, cy] = P(c), r = Math.max(16, W / 28) * (focus === s.id ? 1.15 : 1);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = "#fff"; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = `600 ${Math.round(r * 1.05)}px -apple-system, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(s.id, cx, cy + 1);
    ctx.restore();
  }
}
// 拼底布这一轮：已经拿出来的布块亮着、其余淡掉，这一轮要缝的线用深色虚线 + 白边标出来
const ART_PX = (cm) => 2 + cm * 15; // drawArt 画布上 cm → 像素（render.js 每 cm 15 像素，留边 24 再裁掉 22）
function drawSew(canvas, st) {
  drawArt(canvas, { ...S.plan, appliques: [] }, S.garments, { focus: st.done, labelScale: 1.7, onlyFocusLabels: true });
  const ctx = canvas.getContext("2d");
  ctx.lineCap = "round";
  for (const j of st.joins) for (const [a, b] of j.seams) {
    ctx.beginPath(); ctx.moveTo(ART_PX(a[0]), ART_PX(a[1])); ctx.lineTo(ART_PX(b[0]), ART_PX(b[1]));
    ctx.setLineDash([]); ctx.lineWidth = 15; ctx.strokeStyle = "rgba(255,255,255,.92)"; ctx.stroke();
    ctx.setLineDash([16, 11]); ctx.lineWidth = 6; ctx.strokeStyle = "#24211D"; ctx.stroke();
  }
  ctx.setLineDash([]);
}
// 绷框：布摊开，中间是画面，四周多出来的是要翻到框侧面的边（为了看得清，画得比实际宽一点）。
// center：四个中点 1～4；out：从中点往角钉；corner：四个角折三角。
function drawWrap(canvas, stage) {
  const art = document.createElement("canvas");
  drawArt(art, S.plan, S.garments, {});
  const fw = 600, fh = 750, F = 66, W = canvas.width = fw + F * 2, H = canvas.height = fh + F * 2;
  const ctx = canvas.getContext("2d");
  const sx = 2, sy = 2; // 画面在 art 上的起点
  ctx.drawImage(art, sx, sy, fw, fh, F, F, fw, fh);
  // 四边多出来的布：把画面边上的布翻过来接上，看着像同一块布往外延伸
  const e = 6;
  const flip = (kx, ky, x, y, w, h, dx, dy) => { ctx.save(); ctx.translate(dx + (kx < 0 ? w : 0), dy + (ky < 0 ? h : 0)); ctx.scale(kx, ky); ctx.drawImage(art, x, y, w, h, 0, 0, w, h); ctx.restore(); };
  flip(1, -1, sx, sy + e, fw, F, F, 0); flip(1, -1, sx, sy + fh - e - F, fw, F, F, F + fh);
  flip(-1, 1, sx + e, sy, F, fh, 0, F); flip(-1, 1, sx + fw - e - F, sy, F, fh, F + fw, F);
  [[sx + e, sy + e, 0, 0], [sx + fw - e - F, sy + e, F + fw, 0], [sx + e, sy + fh - e - F, 0, F + fh], [sx + fw - e - F, sy + fh - e - F, F + fw, F + fh]].forEach(([a, b, x, y]) => flip(-1, -1, a, b, F, F, x, y));
  ctx.drawImage(art, sx + 2, sy + 2, fw - 4, fh - 4, F, F, fw, fh); // 画面本身也去掉外圈的框线
  // 四边是翻到侧面的部分：压暗一点
  ctx.fillStyle = "rgba(36,33,29,.32)";
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(F, F, fw, fh); ctx.fill("evenodd");
  ctx.setLineDash([14, 10]); ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.strokeRect(F, F, fw, fh); ctx.setLineDash([]);
  const dot = (x, y, n, on) => {
    ctx.beginPath(); ctx.arc(x, y, 22, 0, 7); ctx.fillStyle = on ? "#B5573C" : "rgba(255,255,255,.85)"; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke();
    ctx.fillStyle = on ? "#fff" : "#6E675E"; ctx.font = "600 22px -apple-system, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(n, x, y + 1);
  };
  const arrow = (x1, y1, x2, y2) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineWidth = 4; ctx.strokeStyle = "#fff"; ctx.stroke();
    const a = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - 14 * Math.cos(a - .5), y2 - 14 * Math.sin(a - .5)); ctx.lineTo(x2 - 14 * Math.cos(a + .5), y2 - 14 * Math.sin(a + .5)); ctx.closePath(); ctx.fillStyle = "#fff"; ctx.fill();
  };
  const h = F / 2, cx = W / 2, cy = H / 2;
  const mids = [[cx, h], [cx, H - h], [h, cy], [W - h, cy]];
  if (stage === "center") {
    arrow(cx, F + 90, cx, F + 30); arrow(cx, F + fh - 90, cx, F + fh - 30); arrow(F + 90, cy, F + 30, cy); arrow(F + fw - 90, cy, F + fw - 30, cy);
    mids.forEach(([x, y], i) => dot(x, y, i + 1, true));
  } else if (stage === "out") {
    mids.forEach(([x, y], i) => dot(x, y, i + 1, false));
    let n = 5;
    for (const k of [1, 2]) {
      for (const [x, y, hz] of [[cx, h, 1], [cx, H - h, 1], [h, cy, 0], [W - h, cy, 0]]) {
        const d = k * (hz ? 130 : 160);
        const pts = hz ? [[x - d, y], [x + d, y]] : [[x, y - d], [x, y + d]];
        pts.forEach(([px, py]) => dot(px, py, n++, true));
      }
    }
    ctx.globalAlpha = .9;
    arrow(cx + 30, h, cx + 100, h); arrow(cx - 30, h, cx - 100, h); arrow(h, cy - 30, h, cy - 120); arrow(h, cy + 30, h, cy + 120);
    ctx.globalAlpha = 1;
  } else {
    [[0, 0], [F + fw, 0], [0, F + fh], [F + fw, F + fh]].forEach(([x, y]) => {
      ctx.fillStyle = "rgba(181,87,60,.55)"; ctx.fillRect(x, y, F, F);
      ctx.beginPath();
      const inX = x === 0 ? F : x, inY = y === 0 ? F : y, outX = x === 0 ? 0 : x + F, outY = y === 0 ? 0 : y + F;
      ctx.moveTo(inX, inY); ctx.lineTo(outX, outY); ctx.setLineDash([8, 7]); ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke(); ctx.setLineDash([]);
    });
    mids.forEach(([x, y], i) => dot(x, y, "", false));
  }
}
// [图标, 名字, 短说明（格子里用）, 长说明（弹窗里用）]
function matsOf(p, nPages) {
  const apps = (p.appliques || []).length;
  return [
    ["frame", "油画内框", "40×50 cm", "40×50 cm，厚约 2.5 cm，网上搜「油画内框」；想加外框可以另配"],
    ["sheet", "1:1 纸样", `${nPages} 张 ${S.paper}`, `${nPages} 张 ${S.paper}，打印选「实际大小」，家里或打印店都行`],
    ["scissors", "布剪刀、珠针", "裁布和固定", "裁布和固定，珠针可以用大头针代替"],
    ["needle", "针线或缝纫机", "全程只缝直线"],
    ["iron", "熨斗", "熨平布面和接缝"],
    ...(apps ? [["layers", "双面热熔衬", "带衬纸，烫贴布用", `双面带胶、带衬纸，用来把 ${apps} 块贴布烫到底布上`]] : []),
    ["staple", "钉枪或布用胶", "把布固定在内框上", "把布固定在内框上；更推荐钉枪，好拉紧，也能拆了重钉"],
  ];
}
// 「把东西备齐」用实物图（assets/ui/kit-*.webp）；图加载不出来时退回线性图标
const KIT = { frame: "frame", sheet: "pattern", scissors: "scissors", needle: "needle", iron: "iron", layers: "fusible", staple: "stapler" };
const kitImg = (k) => `<span class="gmat__ph"><img src="${A}kit-${KIT[k] || k}.webp" alt="" onerror="this.parentNode.classList.add('noimg');this.remove()">${ic(k)}</span>`;
function guideFigure(st) {
  const fig = (body, key = "", cls = "") => `<div class="fig u u--hero ${cls}">${body}</div>${key ? `<div class="gkey u">${key}</div>` : ""}`;
  if (st.kind === "prep") return `<div class="gmats u u--hero">${matsOf(S.plan, S.pages.length).map(([i, t, d]) => `<div class="gmat">${kitImg(i)}<b>${esc(t)}</b><small>${esc(d)}</small></div>`).join("")}</div>`;
  if (st.kind === "paper") return `<div class="fig u u--hero"><div class="papers ${S.pages[fullPages(S.pages)[0]].widthMm > S.pages[fullPages(S.pages)[0]].heightMm ? "papers--l" : ""}">${fullPages(S.pages).reverse().map((k, i) => `<div class="pg__paper" style="--c:${gColor(S.pages[k].garmentId)};--i:${i}"><canvas data-gp="${k}"></canvas></div>`).join("")}</div></div><div class="gkey u"><span>共 ${S.pages.length} 张 ${S.paper}</span><button class="link gkey__r" id="gpdf">${ic("down")}下载纸样</button></div>`;
  if (st.kind === "cut") {
    const g = S.garments.find(x => x.id === st.cut), color = gColor(g.id), shapes = cutShapes(g), f = shapes.find(x => x.id === S.cutFocus);
    return fig(`<canvas id="cut" data-fit></canvas>`, `${st.order.map(id => `<button class="cutp ${S.cutFocus === id ? "on" : ""}" data-cp="${id}" style="--c:${color}" aria-label="${id}">${id}</button>`).join("")}<span class="gkey__r">${f ? `${f.kind} ${esc(f.size)}` : `<i class="k1" style="--c:${color}"></i>沿外圈实线剪`}</span>`, "fig--photo");
  }
  if (st.kind === "sew") return fig(`<canvas id="gfx" data-fit></canvas>`, `<i class="k3"></i>这一轮要缝的线`);
  if (st.kind === "frame") return fig(`<canvas id="gfx" data-fit></canvas>`, `<i class="k4"></i>深色外圈翻到木框侧面`);
  if (st.kind === "hang") return `<div class="hang u u--hero" style="--hh:.44"><div class="frame frame--${S.frameStyle}"><canvas id="gfx" data-fit></canvas></div></div>`;
  return fig(`<canvas id="gfx" data-fit></canvas>`);
}
// 跟着做：每一步布哩在旁边小声提醒一句（避坑或打气），表情跟着这一步换
function plyTip(st, i, n) {
  if (st.kind === "prep") return ["look", "东西备齐再开工，中途就不用停下来找。"];
  if (st.kind === "paper") return ["look", "打印前确认选了「实际大小」，这步错了后面都会差。"];
  if (st.kind === "cut") return ["work", "纸样编号和图对上了再剪，每块布只有这一次。"];
  if (st.kind === "sew") return i >= n / 2 ? ["happy", "过半了，底布的样子出来了。"] : ["work", "慢一点没关系，缝歪了拆掉重来就好。"];
  if (st.kind === "app") return ["think", "熨斗往下压，别来回推，贴布才不会跑。"];
  if (st.kind === "frame") return st.stage === "center" ? ["work", "先钉四个中点，画面就不会歪。"] : st.stage === "out" ? ["work", "上下左右轮着钉，布才绷得匀。"] : ["think", "角像包礼物一样折，慢慢来。"];
  if (st.kind === "hang") return ["happy", "最后一步了，挂上去看看。"];
  return null;
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.step === 7 && !S.special) wakeLock(true); });
function screenGuide(root) {
  const steps = S.guide, i = Math.max(0, Math.min(S.guideIdx, steps.length - 1)), st = steps[i], last = i === steps.length - 1;
  const cg = st.cut ? S.garments.find(x => x.id === st.cut) : null, cut = cg ? cutOf(cg) : null;
  root.innerHTML = frame(`
    <div class="gt u"><p>${esc(st.phase)}</p><h1>${cut ? `<img class="gt__cut" src="${cut.url}" alt="">` : ""}${esc(st.title)}</h1></div>
    ${guideFigure(st)}
    ${(() => { const t = plyTip(st, i, steps.length); return t ? `<p class="gply u">${t[1]}</p>` : ""; })()}
    <ol class="ol u">${st.items.map(t => `<li>${esc(t)}</li>`).join("")}</ol>`,
    `<button class="btn btn--primary btn--pill" id="next">${last ? "做好了" : "下一步"}</button>
     <button class="link" id="prev">${i === 0 ? "看纸样" : "上一步"}</button>`);
  const gfx = root.querySelector("#gfx");
  if (st.kind === "paper") { root.querySelectorAll("[data-gp]").forEach(c => drawPage(c, S.pages[+c.dataset.gp], 0.62)); root.querySelector("#gpdf").onclick = (e) => downloadPdf(e.currentTarget); }
  if (st.kind === "cut") {
    const g = S.garments.find(x => x.id === st.cut);
    drawCutMap(root.querySelector("#cut"), g, cutShapes(g), gColor(g.id), S.cutFocus);
    root.querySelectorAll("[data-cp]").forEach(b => b.onclick = () => { S.cutFocus = S.cutFocus === b.dataset.cp ? null : b.dataset.cp; track("cut_focus", { piece: S.cutFocus }); rerender(); });
  }
  if (st.kind === "sew") drawSew(gfx, st);
  if (st.kind === "app") drawArt(gfx, S.plan, S.garments, { focus: [...S.plan.pieces.map(p => p.id), ...st.order], labelScale: 1.7, labelOnly: st.order });
  if (st.kind === "frame") drawWrap(gfx, st.stage);
  if (st.kind === "hang") drawArt(gfx, S.plan, S.garments, { bare: true });
  fitAll();
  wakeLock(true); // 做的时候屏幕不熄
  track("guide_view", { step: i + 1, total: steps.length, kind: st.kind });
  root.querySelector("#prev").onclick = () => { S.cutFocus = null; if (i === 0) go(6); else { S.guideIdx = i - 1; render({ anim: "back" }); } };
  root.querySelector("#next").onclick = () => {
    S.doneSteps[i] = true; S.cutFocus = null;
    track("guide_next", { step: i + 1 });
    if (last) { track("complete_last_step"); go(8); } else { S.guideIdx = i + 1; render({ anim: "fwd" }); }
  };
}

// ================= 9 完成 =================
// 画名：和效果图页上写的同一个（对话修改后可能换过名字）
const workName = () => S.versions.at(-1)?.name || S.previews?.[S.styleIdx]?.name || STYLE_BY_ID[S.style].name;
// 12-12：完成页布哩出来庆祝（开心跳两下，旁边一句话），几颗纽扣从上面落下来；「保存图片」存一张能直接发朋友圈的分享图
const FRAME_GRAD = { oak: ["#C7A878", "#9C7B4C", "#B8976A"], walnut: ["#6E4F38", "#4A3222", "#5E4130"], white: ["#FFFFFF", "#EDE8E0", "#F7F4EE"], brass: ["#E3C27A", "#A8823C", "#D0AC62"], linen: ["#4A6684", "#34506F", "#3F5B79"] };
const loadA = (f) => loadImg(A + f).catch(() => null);
async function shareCard(art) {
  const W = 1080, H = 1440, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#F5F0E6"); bg.addColorStop(1, "#E9E1D2"); x.fillStyle = bg; x.fillRect(0, 0, W, H);
  // 画 + 画框
  const maxW = 640, maxH = 800, k = Math.min(maxW / art.width, maxH / art.height), aw = art.width * k, ah = art.height * k, fp = 26;
  const ax = (W - aw) / 2, ay = 110;
  x.save(); x.shadowColor = "rgba(40,22,8,.35)"; x.shadowBlur = 50; x.shadowOffsetX = 18; x.shadowOffsetY = 30;
  const g = FRAME_GRAD[S.frameStyle] || FRAME_GRAD.oak, fg = x.createLinearGradient(ax - fp, ay - fp, ax + aw + fp, ay + ah + fp);
  fg.addColorStop(0, g[0]); fg.addColorStop(.45, g[1]); fg.addColorStop(1, g[2]); x.fillStyle = fg; x.fillRect(ax - fp, ay - fp, aw + fp * 2, ah + fp * 2); x.restore();
  x.drawImage(art, ax, ay, aw, ah);
  // 名字和一句话
  x.textAlign = "center"; x.fillStyle = "#24211D"; x.font = "500 58px -apple-system, 'PingFang SC', sans-serif";
  x.fillText(workName(), W / 2, ay + ah + fp + 120);
  x.fillStyle = "#8A8277"; x.font = "34px -apple-system, 'PingFang SC', sans-serif";
  x.fillText(`用 ${S.garments.length} 件旧衣服拼成的布艺挂画`, W / 2, ay + ah + fp + 176);
  // 原来的那几件旧衣服：排成一行小图
  const olds = await Promise.all(S.garments.map(g => { const c = cutOf(g); return loadImg(c ? c.url : g.url).catch(() => null); }));
  const sz = 96, gap = 26, row = olds.length * sz + (olds.length - 1) * gap, oy = ay + ah + fp + 210;
  olds.forEach((im, i) => {
    if (!im) return;
    const kk = Math.min(sz / im.width, sz / im.height), w = im.width * kk, h = im.height * kk, ox = (W - row) / 2 + i * (sz + gap);
    x.save(); x.shadowColor = "rgba(40,22,8,.2)"; x.shadowBlur = 10; x.shadowOffsetY = 4;
    x.drawImage(im, ox + (sz - w) / 2, oy + (sz - h) / 2, w, h); x.restore();
  });
  // 布哩和字标
  const wm = await loadA("wordmark.png");
  if (wm) { const wh = 64, ww = wh * wm.width / wm.height; x.globalAlpha = .9; x.drawImage(wm, (W - ww) / 2, H - 120, ww, wh); x.globalAlpha = 1; }
  return c;
}
function screenDone(root) {
  const p = S.plan;
  root.innerHTML = frame(`
    ${lead("挂上墙啦", `${S.garments.length} 件旧衣服，换了个样子回到家里。`)}
    <div class="hang hang--done u u--hero" style="--hh:.5;--rest:390px"><div class="frame frame--${S.frameStyle}"><canvas id="fin" data-fit></canvas></div>
      ${plyAnim("cheer", "plyst--done")}</div>`,
    `<button class="btn btn--primary btn--pill" id="again">再做一幅</button>
     <span class="barlinks"><button class="link" id="save">${ic("save")}保存分享图</button><button class="link" id="fb">说说感受</button></span>`);
  const cv = root.querySelector("#fin");
  dropDraft();
  drawArt(cv, p, S.garments, { bare: true });
  fitCanvas(cv, cv.closest(".hang"));
  // 布哩坐在画框上沿的右边（放在画框外面，正片叠底才融得进底色）
  const pd = root.querySelector(".plyst--done"), fd = cv.closest(".frame"), hd = cv.closest(".hang");
  const placePly = () => { const a = fd.getBoundingClientRect(), b = hd.getBoundingClientRect(), z = b.width / hd.offsetWidth || 1;
    pd.style.left = `${(a.right - b.left) / z - pd.offsetWidth * .96}px`; pd.style.top = `${(a.top - b.top) / z - pd.offsetHeight * .84}px`; };
  requestAnimationFrame(placePly); setTimeout(placePly, 700);
  if (!S.saved) { // 存进「我的作品」（本机）
    const t = document.createElement("canvas"); t.width = 240; t.height = Math.round(240 * cv.height / cv.width);
    t.getContext("2d").drawImage(cv, 0, 0, t.width, t.height);
    const ws = myWorks();
    ws.unshift({ img: t.toDataURL("image/jpeg", .82), style: workName(), n: S.garments.length, date: new Date().toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }) });
    try { localStorage.setItem("ply-works", JSON.stringify(ws.slice(0, 12))); } catch {}
    S.saved = true;
  }
  root.querySelector("#save").onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { saveImage(await shareCard(cv), `布哩-${workName()}.png`); track("save_image"); }
    finally { b.disabled = false; }
  };
  root.querySelector("#fb").onclick = () => openFeedback("done");
  root.querySelector("#again").onclick = () => { Object.assign(S, newState()); go(1); };
}

// 先把本机存着的、自己拍的衣服读回来，再画第一屏
restoreMine().catch(() => {}).finally(() => render());

// ================= 试玩版：选衣服这一步只给录过真实结果的几组 =================
async function screenDemoPick(root) {
  await samplesReady;
  const byId = Object.fromEntries(SAMPLES.map(x => [x.id, x]));
  const combos = demoCombos();
  const on = combos.findIndex(c => c.sids.join() === S.picked.join());
  root.innerHTML = frame(`
    ${lead("试试这几件", "试玩版只开放录过真实结果的两组衣服。方案都是预先真实调用 MiniMax 模型生成、录下来的，这里是回放，不联网也不花钱。")}
    <div class="dcombos u u--hero" role="radiogroup" aria-label="衣服组合">${combos.map((c, k) => `
      <button class="dcombo ${k === on ? "on" : ""}" data-c="${k}" role="radio" aria-checked="${k === on}">
        <span class="dcombo__pics">${c.sids.map(id => `<img src="samples/${byId[id].file}" alt="${esc(byId[id].name)}">`).join("")}</span>
        <span class="dcombo__t"><b>${c.sids.map(id => esc(byId[id].name)).join(" + ")}</b>
          <small>${esc(c.meta)}</small></span>
      </button>`).join("")}</div>
    <p class="dcombo__foot u">自己拍旧衣服、实时出方案要在正式版里用。</p>`,
    `<button class="btn btn--primary btn--pill" id="next" ${on < 0 ? "disabled" : ""}>用这几件</button>`);
  root.querySelectorAll("[data-c]").forEach(b => b.onclick = () => {
    S.picked = [...combos[+b.dataset.c].sids];
    root.querySelectorAll("[data-c]").forEach(x => { const y = x === b; x.classList.toggle("on", y); x.setAttribute("aria-checked", y); });
    root.querySelector("#next").disabled = false;
  });
  root.querySelector("#next").onclick = () => { if (S.picked.length) { track("demo_pick", { ids: S.picked.join(",") }); usePicked(); } };
}
