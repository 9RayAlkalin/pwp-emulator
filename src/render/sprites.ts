interface Bounds { left: number; right: number; top: number; bottom: number; }

// Conservative bound for any rotation. Horizontal shear extends the local
// half width; flipping the sprite vertically changes no extent. Include a
// small pixel margin for antialiasing at the viewport edge.
export function noteSpriteInBounds(bounds: Bounds, point: readonly [number, number], width: number, height: number, skew = 0): boolean {
  const halfHeight = Math.abs(height) / 2;
  const extent = Math.abs(width) / 2 + halfHeight * (1 + (skew ? Math.abs(Math.tan(skew * Math.PI / 180)) : 0)) + 2;
  const [x, y] = point;
  return !(x + extent < bounds.left || x - extent > bounds.right || y + extent < bounds.top || y - extent > bounds.bottom);
}
