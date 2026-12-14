import { getCutInsets, requiredCutSize } from './plan-validate.js';

const marginMm = 10;
const gapMm = 5;
const overlapMm = 10;
const roundingToleranceMm = 1e-8;
const renderDetails = Symbol('裁剪线绘制信息');
const paperSizesMm = { A4: [210, 297], A3: [297, 420] };

function paperOptions(paper) {
  const [shortMm, longMm] = paperSizesMm[paper];
  return [
    { paper, orientation: 'portrait', widthMm: shortMm, heightMm: longMm },
    { paper, orientation: 'landscape', widthMm: longMm, heightMm: shortMm },
  ];
}

function fits(cut, page) {
  return cut.cutWmm <= page.widthMm - 2 * marginMm + roundingToleranceMm
    && cut.cutHmm <= page.heightMm - 2 * marginMm + roundingToleranceMm;
}

function makeItem(cut, xMm, yMm, view) {
  const { pieceId, cutWmm, cutHmm, label, insetsCm, isFold } = cut;
  const item = {
    pieceId, xMm, yMm,
    wMm: view?.wMm ?? cutWmm,
    hMm: view?.hMm ?? cutHmm,
    cutWmm, cutHmm, label,
    tile: view?.tile ?? null,
  };
  // 绘制信息随对象传递，保持页面数据字段不变。
  Object.defineProperty(item, renderDetails, {
    value: { insetsCm, isFold, leftMm: view?.leftMm ?? 0, topMm: view?.topMm ?? 0 },
  });
  return item;
}

function packShelf(cuts, page) {
  const placements = [];
  let nextXmm = marginMm;
  let shelfYmm = marginMm;
  let shelfHeightMm = 0;
  const rightMm = page.widthMm - marginMm;
  const bottomMm = page.heightMm - marginMm;

  for (const cut of cuts) {
    if (!fits(cut, page)) continue;
    const newShelf = cut.cutWmm > rightMm - nextXmm + roundingToleranceMm;
    const xMm = newShelf ? marginMm : nextXmm;
    const yMm = newShelf ? shelfYmm + shelfHeightMm + gapMm : shelfYmm;
    if (cut.cutHmm > bottomMm - yMm + roundingToleranceMm) continue;

    placements.push({ cut, xMm, yMm });
    nextXmm = xMm + cut.cutWmm + gapMm;
    shelfYmm = yMm;
    shelfHeightMm = newShelf ? cut.cutHmm : Math.max(shelfHeightMm, cut.cutHmm);
  }
  return placements;
}

function packPaper(cuts, options, addPage) {
  let remaining = [...cuts].sort((a, b) => b.cutHmm - a.cutHmm);
  const [portrait, landscape] = options;
  while (remaining.length) {
    const portraitItems = packShelf(remaining, portrait);
    const landscapeItems = packShelf(remaining, landscape);
    const useLandscape = landscapeItems.length > portraitItems.length;
    const placements = useLandscape ? landscapeItems : portraitItems;
    const placed = new Set(placements.map(({ cut }) => cut));
    addPage(useLandscape ? landscape : portrait,
      placements.map(({ cut, xMm, yMm }) => makeItem(cut, xMm, yMm)));
    remaining = remaining.filter(cut => !placed.has(cut));
  }
}

function tilesAlong(lengthMm, pageLengthMm) {
  const usableMm = pageLengthMm - 2 * marginMm;
  const count = Math.max(1, Math.ceil(
    (lengthMm - overlapMm - roundingToleranceMm) / (usableMm - overlapMm),
  ));
  const tileLengthMm = (lengthMm + (count - 1) * overlapMm) / count;
  return { count, tileLengthMm, stepMm: tileLengthMm - overlapMm };
}

function tileCut(cut, options, addPage) {
  const layouts = options.map(page => {
    const horizontal = tilesAlong(cut.cutWmm, page.widthMm);
    const vertical = tilesAlong(cut.cutHmm, page.heightMm);
    return { page, horizontal, vertical, total: horizontal.count * vertical.count };
  });
  const { page, horizontal, vertical, total } = layouts[0].total <= layouts[1].total
    ? layouts[0] : layouts[1];

  for (let row = 0; row < vertical.count; row += 1) {
    for (let column = 0; column < horizontal.count; column += 1) {
      const overlapEdges = [];
      if (column > 0) overlapEdges.push('left');
      if (column + 1 < horizontal.count) overlapEdges.push('right');
      if (row > 0) overlapEdges.push('top');
      if (row + 1 < vertical.count) overlapEdges.push('bottom');

      const tile = { index: row * horizontal.count + column + 1, total, overlapEdges };
      const item = makeItem(cut, marginMm, marginMm, {
        leftMm: column * horizontal.stepMm,
        topMm: row * vertical.stepMm,
        wMm: horizontal.tileLengthMm,
        hMm: vertical.tileLengthMm,
        tile,
      });
      addPage(page, [item], ` · 第 ${tile.index}/${tile.total} 张`);
    }
  }
}

// paper：'A4' 只用 A4，放不下的裁片分成几张 A4 拼接（默认，家用打印机）；'A3' 放不下 A4 时改用 A3。
export function buildTemplate(plan, frame, seam = 1, garmentNames = {}, paper = 'A4') {
  const optionsA4 = paperOptions('A4');
  const optionsA3 = paperOptions('A3');
  const groups = new Map();
  for (const piece of plan.pieces) {
    const { w, h } = requiredCutSize(piece, frame, seam);
    const cut = {
      pieceId: piece.id,
      cutWmm: w * 10,
      cutHmm: h * 10,
      label: `${piece.id} 裁片 ${w.toFixed(1)}×${h.toFixed(1)} cm`,
      ...getCutInsets(piece, frame, seam),
    };
    if (!groups.has(piece.garmentId)) groups.set(piece.garmentId, []);
    groups.get(piece.garmentId).push(cut);
  }

  const pages = [];
  let garmentNumber = 0;
  for (const [garmentId, cuts] of groups) {
    garmentNumber += 1;
    const name = Object.hasOwn(garmentNames, garmentId)
      ? garmentNames[garmentId] : `衣服 ${garmentNumber}`;
    let pageNumber = 0;
    function addPage(page, items, suffix = '') {
      pageNumber += 1;
      pages.push({ ...page, garmentId, title: `${name} · 第 ${pageNumber} 页${suffix}`, items });
    }

    const cutsA4 = [];
    const cutsA3 = [];
    const tiledCuts = [];
    for (const cut of cuts) {
      if (optionsA4.some(page => fits(cut, page))) cutsA4.push(cut);
      else if (paper === 'A3' && optionsA3.some(page => fits(cut, page))) cutsA3.push(cut);
      else tiledCuts.push(cut);
    }

    packPaper(cutsA4, optionsA4, addPage);
    packPaper(cutsA3, optionsA3, addPage);
    for (const cut of tiledCuts) tileCut(cut, paper === 'A3' ? optionsA3 : optionsA4, addPage);
  }
  return pages;
}

function drawFoldLabel(doc, xMm, yMm, lengthMm, angle) {
  const label = 'Fold to side';
  doc.setFontSize(7);
  doc.setFontSize(Math.min(7, 7 * lengthMm / (doc.getTextWidth(label) + 2)));
  doc.text(label, xMm, yMm, { align: 'center', baseline: 'middle', angle });
}

function drawInnerLines(doc, item, details) {
  const { xMm, yMm, wMm, hMm, cutWmm, cutHmm } = item;
  const { insetsCm, isFold, leftMm, topMm } = details;
  const rightMm = leftMm + wMm;
  const bottomMm = topMm + hMm;
  const x1Mm = insetsCm.left * 10;
  const x2Mm = cutWmm - insetsCm.right * 10;
  const y1Mm = insetsCm.top * 10;
  const y2Mm = cutHmm - insetsCm.bottom * 10;

  // 缝线按整块裁片定位，再截取本页能看到的部分。
  doc.setLineDashPattern([2, 1], 0);
  for (const [edge, lineMm, direction] of [['top', y1Mm, -1], ['bottom', y2Mm, 1]]) {
    const startMm = Math.max(leftMm, x1Mm);
    const endMm = Math.min(rightMm, x2Mm);
    if (insetsCm[edge] === 0 || lineMm < topMm || lineMm > bottomMm || endMm <= startMm) continue;
    const y = yMm + lineMm - topMm;
    doc.line(xMm + startMm - leftMm, y, xMm + endMm - leftMm, y);
    if (isFold[edge]) {
      const textY = Math.max(yMm + 1.5, Math.min(yMm + hMm - 1.5, y + direction * 2));
      drawFoldLabel(doc, xMm + (startMm + endMm) / 2 - leftMm, textY, endMm - startMm, 0);
    }
  }
  for (const [edge, lineMm, direction] of [['left', x1Mm, -1], ['right', x2Mm, 1]]) {
    const startMm = Math.max(topMm, y1Mm);
    const endMm = Math.min(bottomMm, y2Mm);
    if (insetsCm[edge] === 0 || lineMm < leftMm || lineMm > rightMm || endMm <= startMm) continue;
    const x = xMm + lineMm - leftMm;
    doc.line(x, yMm + startMm - topMm, x, yMm + endMm - topMm);
    if (isFold[edge]) {
      const textX = Math.max(xMm + 1.5, Math.min(xMm + wMm - 1.5, x + direction * 2));
      drawFoldLabel(doc, textX, yMm + (startMm + endMm) / 2 - topMm, endMm - startMm, 90);
    }
  }
  doc.setLineDashPattern([], 0);
}

function drawAlignmentMarks(doc, item) {
  const { xMm, yMm, wMm, hMm, tile } = item;
  const middleMm = overlapMm / 2;
  const armMm = Math.min(2, wMm / 5, hMm / 5);
  for (const edge of tile.overlapEdges) {
    for (const fraction of [0.25, 0.75]) {
      const positionsMm = {
        left: [middleMm, hMm * fraction], right: [wMm - middleMm, hMm * fraction],
        top: [wMm * fraction, middleMm], bottom: [wMm * fraction, hMm - middleMm],
      };
      const [xOffsetMm, yOffsetMm] = positionsMm[edge];
      const x = xMm + xOffsetMm;
      const y = yMm + yOffsetMm;
      doc.line(x - armMm, y, x + armMm, y);
      doc.line(x, y - armMm, x, y + armMm);
    }
  }
}

export function renderPdf(pages, jsPDF) {
  const firstPage = pages[0];
  const doc = new jsPDF({
    unit: 'mm', precision: 6,
    format: firstPage ? [firstPage.widthMm, firstPage.heightMm] : paperSizesMm.A4,
    orientation: firstPage?.orientation ?? 'portrait',
  });
  const garmentNumbers = new Map();
  const garmentPageCounts = new Map();
  for (const [index, page] of pages.entries()) {
    const { widthMm, heightMm, orientation, garmentId } = page;
    if (index > 0) doc.addPage([widthMm, heightMm], orientation);
    if (!garmentNumbers.has(garmentId)) garmentNumbers.set(garmentId, garmentNumbers.size + 1);
    const pageNumber = (garmentPageCounts.get(garmentId) ?? 0) + 1;
    garmentPageCounts.set(garmentId, pageNumber);
    const tile = page.items[0]?.tile;
    const sheetLabel = tile ? `  Sheet ${tile.index}/${tile.total}` : '';
    doc.setFontSize(10);
    doc.text(`Garment ${garmentNumbers.get(garmentId)}  Page ${pageNumber}${sheetLabel}`, marginMm, 6);

    doc.setLineWidth(0.2);
    for (const item of page.items) {
      const details = item[renderDetails];
      if (!details) throw new Error('请将 buildTemplate 返回的页面直接传入 renderPdf');
      doc.rect(item.xMm, item.yMm, item.wMm, item.hMm);
      drawInnerLines(doc, item, details);
      if (item.tile) drawAlignmentMarks(doc, item);

      const id = String(item.pieceId).replace(/[^a-z0-9 _-]/gi, '?');
      const widthCm = (item.cutWmm / 10).toFixed(1);
      const heightCm = (item.cutHmm / 10).toFixed(1);
      const label = `${id} cut ${widthCm} x ${heightCm} cm`;
      doc.setFontSize(8);
      const labelWidthMm = doc.getTextWidth(label);
      doc.setFontSize(Math.min(8, 8 * item.wMm / (labelWidthMm + 4), 2 * item.hMm));
      doc.text(label, item.xMm + item.wMm / 2, item.yMm + Math.min(5, item.hMm / 2), { align: 'center' });
    }

    const calibrationYmm = heightMm - 5;
    const calibrationEndMm = marginMm + 100;
    doc.line(marginMm, calibrationYmm, calibrationEndMm, calibrationYmm);
    doc.line(marginMm, calibrationYmm - 1, marginMm, calibrationYmm + 1);
    doc.line(calibrationEndMm, calibrationYmm - 1, calibrationEndMm, calibrationYmm + 1);
    doc.setFontSize(8);
    doc.text('100 mm', calibrationEndMm + 3, calibrationYmm + 1);
  }
  return doc;
}
