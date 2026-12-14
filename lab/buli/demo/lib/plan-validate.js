const overlapToleranceCm = 0.01;
const roundingToleranceCm = 1e-9;

export function getCutInsets(piece, frame, seam = 1) {
  const { x, y, w, h } = piece.canvasRect;
  const isFold = {
    left: Math.abs(x) <= roundingToleranceCm,
    top: Math.abs(y) <= roundingToleranceCm,
    right: Math.abs(x + w - frame.w) <= roundingToleranceCm,
    bottom: Math.abs(y + h - frame.h) <= roundingToleranceCm,
  };
  const insetsCm = {};
  for (const edge of Object.keys(isFold)) {
    insetsCm[edge] = isFold[edge] ? frame.depth : seam;
  }
  return { insetsCm, isFold };
}

export function requiredCutSize(piece, frame, seam = 1) {
  const { insetsCm } = getCutInsets(piece, frame, seam);
  const { w, h } = piece.canvasRect;
  return { w: w + insetsCm.left + insetsCm.right, h: h + insetsCm.top + insetsCm.bottom };
}

function formatNumber(value) {
  return value < 0.0001 ? '<0.0001' : String(Number(value.toFixed(4)));
}

function checkBounds(errors, label, rect, widthCm, heightCm) {
  const overflowCm = {
    左侧: -rect.x,
    上侧: -rect.y,
    右侧: rect.x + rect.w - widthCm,
    下侧: rect.y + rect.h - heightCm,
  };
  for (const [edge, distanceCm] of Object.entries(overflowCm)) {
    if (distanceCm > roundingToleranceCm) {
      errors.push(`${label}${edge}超出 ${formatNumber(distanceCm)} cm`);
    }
  }
}

function isPositiveSize({ w, h }) {
  return Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0;
}

function findUncoveredArea(rects, frame) {
  const clamp = (coordinateCm, limitCm) => Math.max(0, Math.min(limitCm, coordinateCm));
  const edges = rects.map(({ x, y, w, h }) => ({
    left: clamp(x, frame.w), right: clamp(x + w, frame.w),
    top: clamp(y, frame.h), bottom: clamp(y + h, frame.h),
  }));
  const xEdgesCm = [...new Set([0, frame.w, ...edges.flatMap(({ left, right }) => [left, right])])]
    .sort((a, b) => a - b);
  edges.sort((a, b) => a.top - b.top);

  // 逐条统计未覆盖区域，避免重叠面积抵消空隙。
  let areaCm2 = 0;
  let firstGap;
  function recordGap(xCm, yCm, wCm, hCm) {
    if (hCm > roundingToleranceCm) {
      areaCm2 += wCm * hCm;
      firstGap ??= { xCm, yCm, wCm, hCm };
    }
  }
  for (let column = 1; column < xEdgesCm.length; column += 1) {
    const leftCm = xEdgesCm[column - 1];
    const rightCm = xEdgesCm[column];
    const widthCm = rightCm - leftCm;
    if (widthCm <= roundingToleranceCm) continue;

    let coveredToCm = 0;
    for (const rect of edges) {
      if (rect.left > leftCm || rect.right < rightCm) continue;
      recordGap(leftCm, coveredToCm, widthCm, rect.top - coveredToCm);
      coveredToCm = Math.max(coveredToCm, rect.bottom);
    }
    recordGap(leftCm, coveredToCm, widthCm, frame.h - coveredToCm);
  }
  return { areaCm2, firstGap };
}

export function validatePlan(plan, garmentsWithSizes, frame, seam = 1) {
  const errors = [];
  if (!frame || !isPositiveSize(frame) || !Number.isFinite(frame.depth) || frame.depth < 0) {
    return { ok: false, errors: ['画框宽、高须为正数，厚度须为非负数（cm）'] };
  }
  if (!Number.isFinite(seam) || seam < 0) {
    return { ok: false, errors: ['缝份须为非负数（cm）'] };
  }

  const garments = new Map(garmentsWithSizes.map(garment => [garment.id, garment]));
  const unusedGarments = new Set(garments.keys());
  const layout = [];
  for (const piece of plan.pieces) {
    const { id, garmentId, canvasRect, cutOrigin } = piece;
    const garment = garments.get(garmentId);
    if (garment) {
      unusedGarments.delete(garmentId);
    } else {
      errors.push(`裁片 ${id} 对应的衣服 ${garmentId} 不存在`);
    }

    if (!canvasRect || !isPositiveSize(canvasRect)
        || !Number.isFinite(canvasRect.x) || !Number.isFinite(canvasRect.y)) {
      errors.push(`裁片 ${id} 的画面坐标或尺寸无效（cm）`);
      continue;
    }
    checkBounds(errors, `裁片 ${id} 在画面`, canvasRect, frame.w, frame.h);
    layout.push(piece);

    if (!garment) continue;
    const region = garment.usableRegionCm;
    if (!region || !isPositiveSize(region)) {
      errors.push(`裁片 ${id} 对应的衣服 ${garmentId} 可用区域尺寸无效（cm）`);
      continue;
    }
    if (!cutOrigin || !Number.isFinite(cutOrigin.x) || !Number.isFinite(cutOrigin.y)) {
      errors.push(`裁片 ${id} 在衣服 ${garmentId} 上的裁剪起点无效（cm）`);
      continue;
    }
    const cutSize = requiredCutSize(piece, frame, seam);
    checkBounds(errors, `裁片 ${id} 在衣服 ${garmentId} 可用区域`,
      { ...cutOrigin, ...cutSize }, region.w, region.h);
  }

  for (const [index, piece] of layout.entries()) {
    const a = piece.canvasRect;
    for (let next = index + 1; next < layout.length; next += 1) {
      const other = layout[next];
      const b = other.canvasRect;
      const widthCm = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const heightCm = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      const limitCm = overlapToleranceCm + roundingToleranceCm;
      if (widthCm > limitCm && heightCm > limitCm) {
        errors.push(`裁片 ${piece.id} 与 ${other.id} 重叠 ${formatNumber(widthCm)} × ${formatNumber(heightCm)} cm`);
      }
    }
  }

  const { areaCm2, firstGap } = findUncoveredArea(layout.map(piece => piece.canvasRect), frame);
  if (firstGap) {
    const { xCm, yCm, wCm, hCm } = firstGap;
    const xText = xCm === 0 ? '0' : formatNumber(xCm);
    const yText = yCm === 0 ? '0' : formatNumber(yCm);
    errors.push(`画面尚有 ${formatNumber(areaCm2)} cm² 未铺满，第一处空隙在 (${xText}, ${yText}) cm，大小 ${formatNumber(wCm)} × ${formatNumber(hCm)} cm`);
  }
  for (const id of unusedGarments) {
    errors.push(`衣服 ${id} 未使用`);
  }
  return { ok: errors.length === 0, errors };
}
