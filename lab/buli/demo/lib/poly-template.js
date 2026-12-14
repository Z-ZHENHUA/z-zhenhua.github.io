import { appliqueOutline, bbox, cutPolygon, edgeOffsets, pointInPolygon, polygonArea } from './geometry.js';

const gridCm = 0.25;
const toleranceCm = 1e-8;
const marginMm = 10;
const gapMm = 5;
const overlapMm = 10;
const roundingToleranceMm = 1e-8;
const renderDetails = Symbol('裁剪线绘制信息');
const paperSizesMm = { A4: [210, 297], A3: [297, 420] };

function isPoint(point) {
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
}

function isConvex(poly) {
  if (!Array.isArray(poly) || poly.length < 3 || !poly.every(isPoint)) return false;
  if (new Set(poly.map(point => point.join(','))).size !== poly.length || !polygonArea(poly)) return false;

  // 每条边必须把其余顶点留在同一侧，且各边方向一致。
  let side = 0;
  return poly.every(([x, y], i) => {
    const [nextX, nextY] = poly[(i + 1) % poly.length];
    const dx = nextX - x;
    const dy = nextY - y;
    const tolerance = toleranceCm * Math.hypot(dx, dy);
    return poly.every(([px, py]) => {
      const turn = dx * (py - y) - dy * (px - x);
      if (Math.abs(turn) <= tolerance) return true;
      if (!side) side = Math.sign(turn);
      return Math.sign(turn) === side;
    });
  });
}

function overflow(bounds, region, shiftX = 0, shiftY = 0) {
  const sides = [
    ['左', -bounds.minX - shiftX], ['上', -bounds.minY - shiftY],
    ['右', bounds.maxX + shiftX - region.w], ['下', bounds.maxY + shiftY - region.h],
  ];
  return sides.filter(([, amount]) => amount > toleranceCm)
    .map(([side, amount]) => `${side}侧超出 ${amount.toFixed(1)} cm`).join('、');
}

function checkCoverage(polygons, frame, errors) {
  let gapCount = 0;
  let overlapCount = 0;
  let firstGap;
  let firstOverlap;
  for (let top = 0; top < frame.h; top += gridCm) {
    const y = (top + Math.min(top + gridCm, frame.h)) / 2;
    for (let left = 0; left < frame.w; left += gridCm) {
      const x = (left + Math.min(left + gridCm, frame.w)) / 2;
      const point = [x, y];
      let owner;
      let conflict;
      let onEdge = false;
      for (const { polygon, bounds, name } of polygons) {
        if (x < bounds.minX - toleranceCm || x > bounds.maxX + toleranceCm
          || y < bounds.minY - toleranceCm || y > bounds.maxY + toleranceCm) continue;
        if (pointInPolygon(point, polygon, false)) {
          if (owner !== undefined) {
            conflict = name;
            break;
          }
          owner = name;
        } else if (owner === undefined && !onEdge) {
          onEdge = pointInPolygon(point, polygon);
        }
      }
      if (conflict !== undefined) {
        overlapCount += 1;
        firstOverlap ??= { point, owner, conflict };
      } else if (owner === undefined && !onEdge) {
        gapCount += 1;
        firstGap ??= point;
      }
    }
  }

  const position = ([x, y]) => `（${x.toFixed(1)}, ${y.toFixed(1)}）cm`;
  if (firstGap) {
    errors.push(`底布分区有留缝，共 ${gapCount} 个采样格，首个中心在 ${position(firstGap)}。`);
  }
  if (firstOverlap) {
    const { point, owner, conflict } = firstOverlap;
    errors.push(`底布分区有重叠，共 ${overlapCount} 个采样格，${owner}和${conflict}在 ${position(point)} 重叠。`);
  }
}

// 同一件衣服上的裁剪轮廓不能互相重叠（Claude 补，12-06）
function checkSameGarmentOverlap(plan, byId, frame, seam, errors) {
  const shapes = [];
  for (const piece of plan.pieces) {
    if (!byId.has(piece.garmentId)) continue;
    let cut;
    try { cut = cutPolygon(piece, frame, seam); } catch { continue; }
    const b = bbox(piece.polygon);
    shapes.push({ garmentId: piece.garmentId, name: `底布 ${piece.id}`, poly: cut.map(([x, y]) => [x - b.minX + piece.offset.x, y - b.minY + piece.offset.y]) });
  }
  for (const a of plan.appliques) {
    if (!byId.has(a.garmentId) || !isPoint(a.src) || !isPoint(a.center)) continue;
    shapes.push({ garmentId: a.garmentId, name: `贴布 ${a.id}`, poly: appliqueOutline(a).map(([x, y]) => [x - a.center[0] + a.src[0], y - a.center[1] + a.src[1]]) });
  }
  for (let i = 0; i < shapes.length; i += 1) {
    for (let j = i + 1; j < shapes.length; j += 1) {
      const A = shapes[i], B = shapes[j];
      if (A.garmentId !== B.garmentId) continue;
      const ba = bbox(A.poly), bb = bbox(B.poly);
      const x0 = Math.max(ba.minX, bb.minX), x1 = Math.min(ba.maxX, bb.maxX);
      const y0 = Math.max(ba.minY, bb.minY), y1 = Math.min(ba.maxY, bb.maxY);
      if (x1 - x0 <= gridCm || y1 - y0 <= gridCm) continue;
      let hit = false;
      for (let x = x0 + gridCm / 2; x < x1 && !hit; x += gridCm) {
        for (let y = y0 + gridCm / 2; y < y1 && !hit; y += gridCm) {
          hit = pointInPolygon([x, y], A.poly, false) && pointInPolygon([x, y], B.poly, false);
        }
      }
      if (hit) errors.push(`衣服 ${byId.get(A.garmentId).number} 上，${A.name}和${B.name}的裁剪轮廓重叠。`);
    }
  }
}

export function validatePolyPlan(plan, garments, frame, seam = 1) {
  const errors = [];
  const byId = new Map(garments.map((garment, index) => [garment.id, { garment, number: index + 1 }]));
  const used = new Set();
  const polygons = [];

  function findGarment(item, label) {
    const entry = byId.get(item.garmentId);
    if (entry) used.add(item.garmentId);
    else errors.push(`${label}对应的衣服不存在（${item.garmentId}）。`);
    return entry;
  }

  for (const piece of plan.pieces) {
    const { polygon, offset } = piece;
    const label = `底布 ${piece.id}`;
    const entry = findGarment(piece, label);
    const name = entry ? `${label}（衣服 ${entry.number}）` : label;
    if (!isConvex(polygon)) {
      errors.push(`${name}必须是至少有 3 个有效顶点的凸多边形。`);
      continue;
    }
    const bounds = bbox(polygon);
    polygons.push({ polygon, bounds, name });
    const outsideFrame = overflow(bounds, frame);
    if (outsideFrame) errors.push(`${name}超出画面，${outsideFrame}。`);
    if (!entry) continue;
    if (!Number.isFinite(offset?.x) || !Number.isFinite(offset?.y)) {
      errors.push(`${name}在衣服上的偏移无效。`);
      continue;
    }
    let cut;
    try {
      cut = cutPolygon(piece, frame, seam);
    } catch (error) {
      errors.push(`${name}无法生成裁剪轮廓，${error.message}`);
      continue;
    }
    const outsideGarment = overflow(bbox(cut), entry.garment.usableRegionCm,
      offset.x - bounds.minX, offset.y - bounds.minY);
    if (outsideGarment) errors.push(`${name}的裁剪轮廓超出衣服可用区域，${outsideGarment}。`);
  }

  if (polygons.length === plan.pieces.length) checkCoverage(polygons, frame, errors);

  for (const applique of plan.appliques) {
    const { shape, center, w, h, src } = applique;
    const label = `贴布 ${applique.id}`;
    const entry = findGarment(applique, label);
    const name = entry ? `${label}（衣服 ${entry.number}）` : label;
    if (!['rect', 'circle', 'rounded', 'poly'].includes(shape) || !isPoint(center)
      || (shape === 'poly' && !(Array.isArray(applique.points) && applique.points.length >= 3 && applique.points.every(isPoint)))
      || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0
      || (shape === 'circle' && Math.abs(w - h) > toleranceCm)) {
      errors.push(`${name}的形状、中心或尺寸无效。`);
      continue;
    }
    const bounds = bbox(appliqueOutline(applique));
    const outsideFrame = overflow(bounds, frame);
    if (outsideFrame) errors.push(`${name}超出画面，${outsideFrame}。`);
    if (!entry) continue;
    if (!isPoint(src)) {
      errors.push(`${name}在衣服上的中心无效。`);
      continue;
    }
    const outsideGarment = overflow(bounds, entry.garment.usableRegionCm,
      src[0] - center[0], src[1] - center[1]);
    if (outsideGarment) errors.push(`${name}的裁剪轮廓超出衣服可用区域，${outsideGarment}。`);
  }

  for (const [index, garment] of garments.entries()) {
    if (!used.has(garment.id)) errors.push(`衣服 ${index + 1} 未使用。`);
  }
  checkSameGarmentOverlap(plan, byId, frame, seam, errors);
  return { ok: errors.length === 0, errors };
}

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

function makeCut(pieceId, kind, outline, stitchOutline = [], isFold = []) {
  const { minX, minY, w, h } = bbox(outline);
  const toMm = ([x, y]) => [(x - minX) * 10, (y - minY) * 10];
  const id = String(pieceId).replace(/[^a-z0-9 _-]/gi, '?');
  return {
    pieceId, kind, cutWmm: w * 10, cutHmm: h * 10,
    label: `${id} cut ${w.toFixed(1)} x ${h.toFixed(1)} cm`,
    outline: outline.map(toMm), stitchOutline: stitchOutline.map(toMm), isFold,
  };
}

function makeItem(cut, xMm, yMm, view) {
  const { pieceId, kind, cutWmm, cutHmm, label, outline, stitchOutline, isFold } = cut;
  const item = {
    pieceId, kind, xMm, yMm,
    wMm: view?.wMm ?? cutWmm, hMm: view?.hMm ?? cutHmm,
    cutWmm, cutHmm, label, tile: view?.tile ?? null,
  };
  // 多边形以整块裁片的外接矩形左上角为原点。
  Object.defineProperty(item, renderDetails, {
    value: { outline, stitchOutline, isFold, leftMm: view?.leftMm ?? 0, topMm: view?.topMm ?? 0 },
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

export function buildPolyTemplate(plan, frame, seam = 1, garmentNames = {}, paper = 'A4') {
  const optionsA4 = paperOptions('A4');
  const optionsA3 = paperOptions('A3');
  const groups = new Map();
  function addCut(garmentId, cut) {
    if (!groups.has(garmentId)) groups.set(garmentId, []);
    groups.get(garmentId).push(cut);
  }

  for (const piece of plan.pieces) {
    const { isFold } = edgeOffsets(piece.polygon, frame, seam);
    addCut(piece.garmentId, makeCut(piece.id, 'piece', cutPolygon(piece, frame, seam), piece.polygon, isFold));
  }
  for (const applique of plan.appliques) {
    addCut(applique.garmentId, makeCut(applique.id, 'applique', appliqueOutline(applique)));
  }

  const pages = [];
  let garmentNumber = 0;
  for (const [garmentId, cuts] of groups) {
    garmentNumber += 1;
    const name = Object.hasOwn(garmentNames, garmentId) ? garmentNames[garmentId] : `衣服 ${garmentNumber}`;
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

function clipLine([x1, y1], [x2, y2], left, top, right, bottom) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let from = 0;
  let to = 1;
  for (const [origin, delta, min, max] of [[x1, dx, left, right], [y1, dy, top, bottom]]) {
    if (delta === 0) {
      if (origin < min || origin > max) return null;
      continue;
    }
    const a = (min - origin) / delta;
    const b = (max - origin) / delta;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
    if (to <= from) return null;
  }
  return [x1 + from * dx, y1 + from * dy, x1 + to * dx, y1 + to * dy];
}

function drawOutline(doc, polygon, item, details, edgeLabel) {
  const { xMm, yMm, wMm, hMm } = item;
  const { leftMm, topMm } = details;
  for (const [i, start] of polygon.entries()) {
    const end = polygon[(i + 1) % polygon.length];
    const line = item.tile ? clipLine(start, end, leftMm, topMm, leftMm + wMm, topMm + hMm)
      : [...start, ...end];
    if (!line) continue;
    const [x1, y1, x2, y2] = line;
    const pageLine = [x1 - leftMm + xMm, y1 - topMm + yMm, x2 - leftMm + xMm, y2 - topMm + yMm];
    doc.line(...pageLine);
    edgeLabel?.(pageLine, i);
  }
}

function drawFoldLabel(doc, item, [x1, y1, x2, y2], innerX, innerY) {
  const label = 'Fold to side';
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length <= roundingToleranceMm) return;
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const direction = dy * (innerX - midX) - dx * (innerY - midY) > 0 ? -1 : 1;
  const x = midX + direction * 2 * dy / length;
  const y = midY - direction * 2 * dx / length;
  const { xMm, yMm, wMm, hMm } = item;
  const padX = Math.min(1.5, wMm / 2);
  const padY = Math.min(1.5, hMm / 2);
  doc.setFontSize(7);
  doc.setFontSize(Math.min(7, 7 * length / (doc.getTextWidth(label) + 2)));
  doc.text(label,
    Math.max(xMm + padX, Math.min(xMm + wMm - padX, x)),
    Math.max(yMm + padY, Math.min(yMm + hMm - padY, y)),
    { align: 'center', baseline: 'middle', angle: Math.abs(dx) >= Math.abs(dy) ? 0 : 90 });
}

function drawStitchOutline(doc, item, details) {
  const { stitchOutline, isFold, leftMm, topMm } = details;
  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of stitchOutline) {
    sumX += x;
    sumY += y;
  }
  const innerX = sumX / stitchOutline.length - leftMm + item.xMm;
  const innerY = sumY / stitchOutline.length - topMm + item.yMm;
  doc.setLineDashPattern([2, 1], 0);
  drawOutline(doc, stitchOutline, item, details, (line, i) => {
    if (isFold[i]) drawFoldLabel(doc, item, line, innerX, innerY);
  });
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
      const [offsetX, offsetY] = positionsMm[edge];
      const x = xMm + offsetX;
      const y = yMm + offsetY;
      doc.line(x - armMm, y, x + armMm, y);
      doc.line(x, y - armMm, x, y + armMm);
    }
  }
}

function drawItemLabel(doc, item, label, yOffsetMm, heightMm) {
  doc.setFontSize(8);
  const labelWidthMm = doc.getTextWidth(label);
  doc.setFontSize(Math.min(8, 8 * item.wMm / (labelWidthMm + 4), 2 * heightMm));
  doc.text(label, item.xMm + item.wMm / 2, item.yMm + yOffsetMm, { align: 'center' });
}

export function renderPolyPdf(pages, jsPDF) {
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
      if (!details) throw new Error('请将 buildPolyTemplate 返回的页面直接传入 renderPolyPdf。');
      drawOutline(doc, details.outline, item, details);
      if (item.kind === 'piece') drawStitchOutline(doc, item, details);
      if (item.tile) drawAlignmentMarks(doc, item);

      const firstLabelY = Math.min(5, item.hMm / 2);
      const isApplique = item.kind === 'applique';
      drawItemLabel(doc, item, item.label, firstLabelY, isApplique ? item.hMm / 2 : item.hMm);
      if (isApplique) {
        drawItemLabel(doc, item, 'applique (fusible)', Math.min(9, item.hMm * 0.85), item.hMm / 2);
      }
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
