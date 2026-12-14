// 试玩版的模型调用层：不联网、不调 MiniMax，也没有 API Key。
// 出方案、换一批、一句话修改，都是把预先真实调用 MiniMax 模型时录下来的结果（replay-data.js）按原来的步骤回放一遍。
// 识别衣服用样例衣服本来就有的标注数据（samples/samples.json），不调用识别模型；自己拍照在试玩版里关掉了。
// 纸样、裁剪、分步指导都是程序按方案算的，和正常版一样。

import { mockGuide } from "./mock.js?v=2";
import { mockPolyPlan } from "./planner.js?v=3";
import { RECORDINGS, COMBOS } from "./replay-data.js?v=12132316";

export const DEMO = true;
export const USE_MOCK_RECOGNIZE = false;
export const USE_MOCK_PLAN = false;

const wait = (ms) => new Promise(r => setTimeout(r, ms));
// 试玩版不把照片发给任何模型，不用转图
export const photoForAgent = () => null;

const recogError = (kind, message) => Object.assign(new Error(message), { kind });
export const modelInfo = { recognizeFake: false, recognizeModel: "样例衣服的标注数据（试玩版不调用）", planFake: false, planModel: null };

export async function recognizeGarment() {
  throw recogError("other", "试玩版只能用录好结果的几组样例衣服，拍照识别要在正式版里用。");
}

export const PLAN_ERR_TEXT = {
  network: "网络没连上，检查一下再试。",
  key: "布哩的服务暂时连不上，麻烦告诉发你链接的朋友。",
  balance: "布哩今天的额度用完了，麻烦告诉发你链接的朋友。",
  timeout: "我想得太久，没赶上。再点一次试试。",
  session: "隔得有点久，刚才的方案过期了，重新拼一批吧。",
  server: "这组衣服在试玩版里没有录好的结果，回去换一组试试。",
};
export class PlanError extends Error {
  constructor(kind, detail = "") { super(PLAN_ERR_TEXT[kind] || PLAN_ERR_TEXT.server); this.kind = kind; this.detail = detail; }
}

// ---------- 回放 ----------
let combo = null, runIdx = 0, cur = null;
const comboOf = (picked = []) => COMBOS.find(c => c.sids.join() === picked.join()) || null;
const norm = (s) => String(s || "").replace(/[\s，。,.!！？?、；;：:「」"']/g, "");

export const demoCombos = () => COMBOS;
export const demoHasMore = () => !!combo && combo.runs.length > 1;
// 当前这一版能说的那句（录过的修改都是接着上一句改的，所以一版只有一句）
export function demoChatOptions(planId) {
  if (!cur) return [];
  const c = cur.chats.find(x => x.base === planId);
  return c ? [c.text] : [];
}
export const demoNote = () => cur ? `试玩版：回放 ${cur.date} ${cur.model} 的真实结果` : "试玩版：回放真实模型结果";
export const demoChatHint = (planId) => {
  if (!cur) return "";
  if (demoChatOptions(planId).length) return "";
  const resultOf = (c) => c.lines.findLast(o => o.type === "result")?.planId;
  if (cur.chats.some(c => resultOf(c) === planId)) return "录过的修改都放完了。可以点「退回上一版」对比，或者就要这一幅。";
  return cur.chats.length ? `这一版没有录过修改。录过的修改在「${cur.chats[0].planName}」那一幅上。` : "这一批没有录过修改。";
};

function abortable(ms, signal) {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(new DOMException("已取消", "AbortError"));
    const t = setTimeout(ok, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); no(new DOMException("已取消", "AbortError")); }, { once: true });
  });
}

// 按原来的顺序一步步放：每一步之间停一会儿（真实用时写在 ms 里，回放压缩到几秒）
async function play(lines, { signal, onEvent, gap }) {
  let result = null;
  await abortable(500, signal);
  for (const o of lines) {
    if (o.type === "event") { onEvent?.(o); await abortable(gap, signal); }
    else if (o.type === "result") result = structuredClone(o);
  }
  return result;
}

// path：/api/plan（出方案）或 /api/plan/chat（换一批、一句话修改），和正常版的接口一样
export async function streamPlan(path, body = {}, { signal, onEvent } = {}) {
  let lines = null, gap = 650;
  if (path === "/api/plan") {
    combo = comboOf(body.picked);
    if (!combo) throw new PlanError("server");
    runIdx = 0; cur = RECORDINGS[combo.runs[0]]; lines = cur.plan;
  } else if (body.kind === "more") {
    if (!combo) throw new PlanError("session");
    runIdx = (runIdx + 1) % combo.runs.length; cur = RECORDINGS[combo.runs[runIdx]]; lines = cur.plan;
  } else {
    if (!cur) throw new PlanError("session");
    const c = cur.chats.find(x => x.base === body.planId && norm(x.text) === norm(body.text));
    if (!c) {
      await abortable(400, signal);
      const opts = demoChatOptions(body.planId);
      return { type: "result", ok: true, sessionId: cur.sessionId,
        cannot: opts.length ? "试玩版只录了真实调用过的这几句修改，点上面那句试试。" : (demoChatHint(body.planId) || "试玩版只录了真实调用过的这几句修改。") };
    }
    lines = c.lines; gap = 750;
  }
  const result = await play(lines, { signal, onEvent, gap });
  if (!result) throw new PlanError("network");
  if (result.model) modelInfo.planModel = `${result.model}（试玩版为回放）`;
  return result;
}

export async function generatePlan(garments, variant, frame, seam, style, opts) {
  await wait(900);
  return mockPolyPlan(garments, variant, frame, seam, style, opts);
}
export async function generateGuide(plan, garments, frame) {
  await wait(500); return mockGuide(plan, garments, frame);
}
