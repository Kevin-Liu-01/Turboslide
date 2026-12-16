/**
 * The safe triangle of a submenu (docs/REBUILD.md 2.4 E3): while a submenu is open, a pointer that
 * crosses other rows of its parent on the way to it keeps it open. The pointer is on its way when
 * its newest position lies in the triangle from an earlier position to the submenu's near edge,
 * the edge that faces the pointer, widened by `slack` pixels past its two corners. Pure, so
 * menu-aim.test.ts pins it; Menu.tsx feeds it the pointer's last positions and the submenu's box.
 */
export type AimPoint = { x: number; y: number };
export type AimBox = { left: number; top: number; right: number; bottom: number };

/** How long the parent waits on a row the pointer crossed while aiming before it acts on it. */
export const AIM_HOLD_MS = 200;

const side = (p: AimPoint, a: AimPoint, b: AimPoint): number =>
  (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y);

/** True when `p` lies inside or on the triangle a, b, c. */
export function inTriangle(p: AimPoint, a: AimPoint, b: AimPoint, c: AimPoint): boolean {
  const d1 = side(p, a, b);
  const d2 = side(p, b, c);
  const d3 = side(p, c, a);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}

/** True when the move from `from` to `to` heads into `box` through its near edge. */
export function aimsAt(from: AimPoint, to: AimPoint, box: AimBox, slack = 4): boolean {
  if (from.x === to.x && from.y === to.y) return false;
  const toRight = (box.left + box.right) / 2 >= from.x;
  const edge = toRight ? box.left : box.right;
  /* moving away from the edge is never aiming, whatever the triangle's shape */
  if (toRight ? to.x < from.x : to.x > from.x) return false;
  return inTriangle(to, from, { x: edge, y: box.top - slack }, { x: edge, y: box.bottom + slack });
}
