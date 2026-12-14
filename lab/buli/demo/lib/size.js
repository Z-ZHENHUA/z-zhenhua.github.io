const measurementPoints = {
  衣长: ['collarTop', 'hemCenter'],
  肩宽: ['shoulderLeft', 'shoulderRight'],
  胸宽: ['chestLeft', 'chestRight'],
};
// 裤子：认出腰的两端就按裤子量。裤长量外侧，从腰头到裤脚
const pantsPoints = {
  裤长: ['waistLeft', 'hemLeft'],
  腰宽: ['waistLeft', 'waistRight'],
};

function isPixelPoint(point) {
  return Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

export function estimateSizes(garment, known) {
  const { name, cm } = known ?? {};
  if (!Object.hasOwn(measurementPoints, name) && !Object.hasOwn(pantsPoints, name)) {
    throw new Error('已知尺寸请选择衣长、肩宽、胸宽、裤长或腰宽');
  }
  if (!Number.isFinite(cm) || cm < 10 || cm > 200) {
    throw new Error(`已知${name}必须在 10～200 cm 之间`);
  }

  const points = garment.keypoints?.waistLeft ? pantsPoints : measurementPoints;
  const distancesPx = {};
  for (const [measurement, [startName, endName]] of Object.entries(points)) {
    const start = garment.keypoints?.[startName];
    const end = garment.keypoints?.[endName];
    distancesPx[measurement] = isPixelPoint(start) && isPixelPoint(end)
      ? Math.hypot(end[0] - start[0], end[1] - start[1])
      : null;
  }
  if (distancesPx[name] == null) {
    throw new Error(`照片上找不到${name}对应的位置，请换一个已知尺寸`);
  }
  if (distancesPx[name] === 0) {
    throw new Error(`照片上的${name}两个关键点重合，请换一个已知尺寸`);
  }

  const cmPerPx = cm / distancesPx[name];
  const measurements = {};
  for (const [measurement, distancePx] of Object.entries(distancesPx)) {
    measurements[measurement] = distancePx === null
      ? null
      : Math.round(distancePx * cmPerPx * 10) / 10;
  }
  const { x, y, w, h } = garment.usableRegion;
  return {
    cmPerPx,
    measurements,
    usableRegionCm: { x: x * cmPerPx, y: y * cmPerPx, w: w * cmPerPx, h: h * cmPerPx },
  };
}
