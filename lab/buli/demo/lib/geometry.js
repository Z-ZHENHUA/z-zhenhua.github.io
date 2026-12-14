const boundaryToleranceCm = 0.01;
const pointToleranceCm = 1e-9;

function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

function signedDoubleArea(poly) {
  if (poly.length < 3) return 0;
  const [x0, y0] = poly[0];
  let area = 0;
  for (let i = 1; i < poly.length - 1; i += 1) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[i + 1];
    area += cross(x1 - x0, y1 - y0, x2 - x0, y2 - y0);
  }
  return area;
}

export function polygonArea(poly) {
  return Math.abs(signedDoubleArea(poly)) / 2;
}

export function bbox(poly) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of poly) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

export function pointInPolygon([x, y], poly, includeBoundary = true) {
  let inside = false;
  for (let i = 0; i < poly.length; i += 1) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const dx = bx - ax;
    const dy = by - ay;
    const tolerance = pointToleranceCm;
    if (x >= Math.min(ax, bx) - tolerance && x <= Math.max(ax, bx) + tolerance
      && y >= Math.min(ay, by) - tolerance && y <= Math.max(ay, by) + tolerance
      && Math.abs(cross(dx, dy, x - ax, y - ay)) <= tolerance * Math.hypot(dx, dy)) {
      return includeBoundary;
    }
    if ((ay > y) !== (by > y) && x < ax + dx * (y - ay) / dy) inside = !inside;
  }
  return inside;
}

export function edgeOffsets(poly, frame, seam = 1) {
  const sides = [[0, 0], [0, frame.w], [1, 0], [1, frame.h]];
  const isFold = poly.map((start, i) => {
    const end = poly[(i + 1) % poly.length];
    return sides.some(([axis, coordinate]) =>
      Math.abs(start[axis] - coordinate) <= boundaryToleranceCm + pointToleranceCm
      && Math.abs(end[axis] - coordinate) <= boundaryToleranceCm + pointToleranceCm);
  });
  const distances = isFold.map(fold => fold ? frame.depth : seam);
  return { distances, isFold };
}

export function offsetPolygon(poly, distances) {
  const winding = Math.sign(signedDoubleArea(poly));
  if (!winding) throw new Error('多边形面积必须大于零。');

  const edges = poly.map(([x, y], i) => {
    const [nextX, nextY] = poly[(i + 1) % poly.length];
    const length = Math.hypot(nextX - x, nextY - y);
    if (!length) throw new Error('多边形有重复的相邻顶点。');
    const dx = (nextX - x) / length;
    const dy = (nextY - y) / length;
    const shift = winding * distances[i];
    return { dx, dy, shiftX: dy * shift, shiftY: -dx * shift };
  });

  return poly.map(([x, y], i) => {
    const before = edges[(i + edges.length - 1) % edges.length];
    const after = edges[i];
    const deltaX = after.shiftX - before.shiftX;
    const deltaY = after.shiftY - before.shiftY;
    const denominator = cross(before.dx, before.dy, after.dx, after.dy);
    if (denominator === 0) {
      // 同一直线上的相邻顶点随边平移。
      if (Math.hypot(deltaX, deltaY) <= pointToleranceCm) {
        return [x + after.shiftX, y + after.shiftY];
      }
      throw new Error('相邻平行边外扩后没有交点。');
    }
    const along = cross(deltaX, deltaY, after.dx, after.dy) / denominator;
    return [x + before.shiftX + along * before.dx, y + before.shiftY + along * before.dy];
  });
}

export function cutPolygon(piece, frame, seam = 1) {
  const { distances } = edgeOffsets(piece.polygon, frame, seam);
  return offsetPolygon(piece.polygon, distances);
}

// 贴布轮廓。angle：顺时针旋转角度（度）；shape 为 'poly' 时，points 是归一化到 [-0.5, 0.5] 的轮廓点，按 w、h 缩放
// （旋转和自由形状由 Claude 补，12-06）
export function appliqueOutline(applique, segments = 32) {
  const outline = baseOutline(applique, segments);
  const angle = applique.angle || 0;
  if (!angle) return outline;
  const [cx, cy] = applique.center;
  const t = angle * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return outline.map(([px, py]) => {
    const dx = px - cx, dy = py - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  });
}

function baseOutline({ shape, center: [x, y], w, h, points }, segments) {
  if (shape === 'poly') return points.map(([u, v]) => [x + u * w, y + v * h]);
  const left = x - w / 2;
  const right = x + w / 2;
  const top = y - h / 2;
  const bottom = y + h / 2;
  if (shape === 'rect') return [[left, top], [right, top], [right, bottom], [left, bottom]];
  if (shape === 'circle') {
    const count = Math.max(3, Math.floor(segments));
    return Array.from({ length: count }, (_, i) => {
      const angle = 2 * Math.PI * i / count;
      return [x + w / 2 * Math.cos(angle), y + w / 2 * Math.sin(angle)];
    });
  }
  if (shape !== 'rounded') throw new Error(`未知的贴布形状 ${shape}。`);

  const radius = Math.min(w, h) * 0.2;
  const count = Math.max(2, Math.ceil(segments / 4));
  const centers = [
    [right - radius, top + radius], [right - radius, bottom - radius],
    [left + radius, bottom - radius], [left + radius, top + radius],
  ];
  return centers.flatMap(([cx, cy], corner) => Array.from({ length: count }, (_, i) => {
    const angle = (corner - 1 + i / (count - 1)) * Math.PI / 2;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  }));
}
