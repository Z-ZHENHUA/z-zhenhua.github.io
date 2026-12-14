// 本地生成纸样 PDF（12-12 起替换 jsdelivr 上的 jsPDF：国内网络加载不稳，朋友测试时会下不了纸样）。
// 只实现 renderPolyPdf 用到的那几样：加页、画线、线宽、虚线、英文字（Helvetica）、字宽、保存。
// 单位和 jsPDF 一样用毫米，左上角为原点；写进 PDF 时换成点（1 mm = 72/25.4 pt）、原点换到左下角。
const PT = 72 / 25.4;
// Helvetica 字宽（每 1000 单位），ASCII 32～126
const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722,
  667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556,
  333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const n = (v) => (Math.round(v * 1000) / 1000).toString();
const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, "?");
const esc = (s) => ascii(s).replace(/[\\()]/g, (c) => "\\" + c);

function sizeOf(format, orientation) {
  let [w, h] = format;
  if (orientation === "landscape" && w < h) [w, h] = [h, w];
  if (orientation === "portrait" && w > h) [w, h] = [h, w];
  return [w, h];
}

export class MiniPDF {
  constructor({ format = [210, 297], orientation = "portrait" } = {}) {
    this.pages = [];
    this.fontSize = 16;
    this.addPage(format, orientation);
  }
  addPage(format = [210, 297], orientation = "portrait") {
    const [w, h] = sizeOf(format, orientation);
    this.cur = { w, h, ops: ["0 G", "0 g"] };
    this.pages.push(this.cur);
    this.setLineWidth(this.lw ?? 0.2);
    return this;
  }
  setLineWidth(mm) { this.lw = mm; this.cur.ops.push(`${n(mm * PT)} w`); return this; }
  setLineDashPattern(arr = [], phase = 0) { this.cur.ops.push(`[${arr.map(x => n(x * PT)).join(" ")}] ${n(phase * PT)} d`); return this; }
  setFontSize(pt) { this.fontSize = pt; return this; }
  getTextWidth(s) { // 毫米
    let u = 0;
    for (const ch of ascii(s)) u += HW[ch.charCodeAt(0) - 32] ?? 556;
    return u * this.fontSize / 1000 / PT;
  }
  line(x1, y1, x2, y2) {
    const H = this.cur.h;
    this.cur.ops.push(`${n(x1 * PT)} ${n((H - y1) * PT)} m ${n(x2 * PT)} ${n((H - y2) * PT)} l S`);
    return this;
  }
  text(str, x, y, { align = "left", baseline = "alphabetic", angle = 0 } = {}) {
    const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const w = this.getTextWidth(str) * PT, fs = this.fontSize;
    let dx = align === "center" ? -w / 2 : align === "right" ? -w : 0;
    let dy = baseline === "middle" ? -fs * 0.35 : baseline === "top" ? -fs * 0.72 : 0; // 往基线下方挪
    const px = x * PT + dx * c - dy * s, py = (this.cur.h - y) * PT + dx * s + dy * c;
    this.cur.ops.push(`BT /F1 ${n(fs)} Tf ${n(c)} ${n(s)} ${n(-s)} ${n(c)} ${n(px)} ${n(py)} Tm (${esc(str)}) Tj ET`);
    return this;
  }
  output() {
    const objs = [];
    const add = (body) => { objs.push(body); return objs.length; };
    add("<< /Type /Catalog /Pages 2 0 R >>");
    add(null); // 2：页面树，最后填
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const kids = [];
    for (const p of this.pages) {
      const stream = p.ops.join("\n");
      const c = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(p.w * PT)} ${n(p.h * PT)}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${c} 0 R >>`));
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
    let out = "%PDF-1.4\n";
    const offs = [];
    objs.forEach((b, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
    const x = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("")}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
    return out;
  }
  save(name) {
    const url = URL.createObjectURL(new Blob([this.output()], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}
