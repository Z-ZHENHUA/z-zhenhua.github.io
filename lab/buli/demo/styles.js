// 方向（第一层）：用户先选一个方向，进去后由模型（现在是 planner.js 模拟）在这个方向的构图卡片里出方案。
// 每个方向是一组规则：衣服要满足什么门槛、衣服怎么排序（谁做底、谁做点缀）、要不要避开印花，以及给用户看的说明。
// 颜色和图案现在读识别结果里的文字；以后可以改成程序在可裁区域里统计颜色。

const txt = (g) => `${g.color || ""} ${g.pattern || ""}`;
const isPrint = (g) => /印花|字母|图案|插画|logo/i.test(g.pattern || "") || !!g.focusCm && !/纯色/.test(g.pattern || "");
const isPlain = (g) => /纯色/.test(g.pattern || "") || !/条纹|格|印花|花/.test(g.pattern || "");
const isLight = (g) => /白|米|浅|灰|奶/.test(g.color || "");
const isVivid = (g) => /红|黄|橙|绿|蓝|粉|紫/.test(g.color || "") && !/藏青|深/.test(g.color || "");
const isRough = (g) => /牛仔|条纹|格/.test(txt(g)) || /衬衫|卫衣/.test(g.type || "");
const size = (g) => g.isPants ? -5 : g.usableRegionCm.w * g.usableRegionCm.h / 2000; // 能不能当大底布；裤腿不够宽，排到最后做小块（裤子看关键点，不看 avoid）
const nameOf = (g) => `${(g.color || "").split(/[、,，]/)[0]}${g.type || "衣服"}`;

// 稳定排序：按打分从高到低，同分保持原顺序
const by = (f) => (a, b) => f(b) - f(a);

// 风格名 12-10 改：ZH 嫌原来的名字太平，请 Gemini 起了两轮，第二轮的意象名采用；sub 是一句话说清长什么样，from 留作「灵感」小字
export const STYLES = [
  {
    id: "classic", name: "晴日小镇", sub: "斜条和风车拼得齐整又热闹", from: "传统拼布块",
    blurb: "斜条、风车、回字框这些经典拼布几何，排得工整明快，带着手作的热闹。",
    check: () => ({ ok: true }),
    score: () => 1,
    order: (gs) => [...gs].sort(by(g => (g.focusCm ? 1 : 0))),
    reason: (t, o) => `「${t.name}」：${t.desc}`,
  },
  {
    id: "bigblock", name: "白墙午后", sub: "只拼两三块大布，安静显布料", from: "硬边绘画 · 色域绘画",
    blurb: "只留两三大块颜色、几条直缝。画面安静利落，最衬旧衣本身的颜色和纹理。",
    avoidPrint: true,
    check: (gs) => gs.length < 2 ? { ok: false, why: "至少要 2 件衣服" }
      : gs.length > 3 ? { ok: false, why: "块很少，最多用 3 件衣服" }
      : gs.some(isPlain) ? { ok: true } : { ok: false, why: "需要至少一件纯色衣服" },
    score: (gs) => 1 + gs.filter(isPlain).length * 0.8 - gs.filter(isPrint).length * 0.3,
    order: (gs) => [...gs].sort(by(g => (isPlain(g) ? 2 : 0) - (g.focusCm ? 1.5 : 0) + size(g))),
    reason: (t, o) => `${nameOf(o[0])}做大面积的底，${o.slice(1).map(nameOf).join("、")}做窄条或切角；印花的地方避开不用。`,
  },
  {
    id: "float", name: "云间散步", sub: "浅底漂着方块和圆，轻快灵动", from: "至上主义（马列维奇）",
    blurb: "一整片浅色铺底，方块、细条和圆点散落其间，轻盈透气，像风吹过留白。",
    avoidPrint: true,
    check: (gs) => gs.length < 2 ? { ok: false, why: "至少要 2 件衣服" }
      : gs.some(isLight) ? { ok: true } : { ok: false, why: "需要一件白、米、浅灰或浅蓝的衣服做底" },
    score: (gs) => (gs.some(g => isLight(g) && isPlain(g)) ? 2.2 : 1) + gs.filter(isVivid).length * 0.3,
    order: (gs) => [...gs].sort(by(g => (isLight(g) ? 4 : 0) + (isPlain(g) ? 2 : 0) + size(g) * (g.isPants ? 2 : 1))),
    reason: (t, o) => `${nameOf(o[0])}整片做底，${o.slice(1).map(nameOf).join("、")}剪成方块、长条、圆这些几何形漂在上面；印花的地方避开不用。`,
  },
  {
    id: "cutout", name: "夏夜花园", sub: "大色块上贴剪出的星星和花叶", from: "马蒂斯晚年剪纸",
    blurb: "在大色块上贴出剪纸般的叶子、星星和浪花。哪怕都是素色旧衣，也能剪出一个主角。",
    avoidPrint: true,
    check: (gs) => gs.length < 2 ? { ok: false, why: "至少要 2 件衣服" } : { ok: true },
    score: (gs) => 1 + gs.filter(isVivid).length * 0.5 + gs.filter(isPlain).length * 0.3,
    order: (gs) => [...gs].sort(by(g => (isPlain(g) ? 2 : 0) + (isVivid(g) ? 1 : 0) - (g.focusCm ? 2.5 : 0) + size(g))), // 有印花的不做底，免得要避开的那块占掉底布
    reason: (t, o) => `${o.slice(0, 2).map(nameOf).join("和")}做底色，${nameOf(o[Math.min(2, o.length - 1)])}剪成叶子、星星这类剪形贴上去。`,
  },
  {
    id: "collage", name: "口袋秘密", sub: "旧印花和口袋，歪歪斜斜贴上去", from: "立体主义贴纸拼贴 · 波普",
    blurb: "把衣服上舍不得扔的印花、字母、口袋剪下来，错落贴在色块上，替旧衣服留住记忆。",
    check: (gs) => gs.length < 2 ? { ok: false, why: "至少要 2 件衣服" }
      : gs.some(g => g.focusCm) ? { ok: true } : { ok: false, why: "需要至少一件有印花、字母或口袋的衣服" },
    score: (gs) => 1 + gs.filter(g => g.focusCm).length * 0.9,
    order: (gs) => [...gs].sort(by(g => (g.focusCm ? 0 : 2) + (isPlain(g) ? 1 : 0) - (g.isPants ? 5 : 0))), // 没有印花的做底
    reason: (t, o) => {
      const f = o.filter(g => g.focusCm);
      return `${f.map(g => `${nameOf(g)}的${(g.pattern || "图案").replace(/^纯色，?/, "")}`).join("、")}剪下来做贴布，压在色块上。`;
    },
  },
  {
    id: "improv", name: "旷野晚风", sub: "宽窄布条随性歪拼，越旧越好看", from: "美国 Gee's Bend 被面",
    blurb: "宽窄不一、微微倾斜的布条自由相接，不求齐整，反倒松弛耐看。越旧越杂的衣服越有味道。",
    check: (gs) => gs.length < 2 ? { ok: false, why: "至少要 2 件衣服" } : { ok: true },
    score: (gs) => 1 + gs.filter(isRough).length * 0.5 + (gs.length >= 3 ? 0.5 : 0),
    order: (gs) => [...gs],
    reason: (t, o) => `${o.map(nameOf).join("、")}轮流排开，宽窄和歪斜是故意的。`,
  },
];

export const STYLE_BY_ID = Object.fromEntries(STYLES.map(s => [s.id, s]));
