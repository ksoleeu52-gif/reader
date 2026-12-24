// Geometry for the page curl: the page folds along a line, and the folded part is its mirror image.
type P = [number, number];

/** Keeps the part of a rectangle on one side of a line through `m` with normal `n`. */
function half(w: number, h: number, m: P, n: P, side: 1 | -1): P[] {
  const pts: P[] = [[0, 0], [w, 0], [w, h], [0, h]];
  const d = (p: P) => ((p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1]) * side;
  const out: P[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % 4];
    const da = d(a);
    const db = d(b);
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}
const poly = (p: P[]) => (p.length > 2 ? `polygon(${p.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')})` : 'polygon(0 0,0 0,0 0)');

/**
 * @param t 0 is flat, 1 is fully turned.
 * @param tilt -1 lifts from the top corner, 1 from the bottom corner, 0 folds straight.
 */
export function curl(w: number, h: number, t: number, tilt: number) {
  const fx = w * (1 - t);
  const angle = Math.sin(Math.PI * Math.min(1, t * 1.05)) * 0.3 * tilt;
  const n: P = [Math.cos(angle), Math.sin(angle)];
  // Pivot at the height where the page is held, so the fold stays under the finger.
  const m: P = [fx, h * (0.5 + 0.4 * tilt)];
  const k = m[0] * n[0] + m[1] * n[1];
  const matrix = `matrix(${1 - 2 * n[0] * n[0]},${-2 * n[0] * n[1]},${-2 * n[0] * n[1]},${1 - 2 * n[1] * n[1]},${2 * k * n[0]},${2 * k * n[1]})`;
  // Gradients run along the fold's normal; `at` is where the fold sits on that gradient line.
  const deg = (Math.atan2(n[0], -n[1]) * 180) / Math.PI;
  const len = Math.abs(w * n[0]) + Math.abs(h * n[1]);
  const at = len / 2 + (m[0] - w / 2) * n[0] + (m[1] - h / 2) * n[1];
  return { stay: poly(half(w, h, m, n, -1)), folded: poly(half(w, h, m, n, 1)), matrix, deg, at };
}
