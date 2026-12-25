type Point = { x: number; y: number };
type Rect = { top: number; bottom: number; left: number; right: number };

const cross = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

// True when the pointer moved from `from` into the triangle between `from`
// and the nearest vertical edge of `rect` (the submenu "safe triangle").
export function isMovingTowardRect(from: Point, to: Point, rect: Rect) {
  if (from.x === to.x && from.y === to.y) return false;

  let edgeX: number;
  if (from.x >= rect.right) edgeX = rect.right;
  else if (from.x <= rect.left) edgeX = rect.left;
  else return false;

  const top = { x: edgeX, y: rect.top };
  const bottom = { x: edgeX, y: rect.bottom };
  const d1 = cross(from, top, to);
  const d2 = cross(top, bottom, to);
  const d3 = cross(bottom, from, to);
  const hasNegative = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPositive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNegative && hasPositive);
}
