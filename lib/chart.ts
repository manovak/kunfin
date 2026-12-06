// A smooth line through chart points (the result card's month line): a monotone cubic curve (Fritsch–Carlson), which
// never overshoots its points, so a month at zero isn't drawn as a loss and a flat stretch stays flat.
export type Point = [x: number, y: number];

// Each segment between neighbouring points as a cubic Bézier: its two control points and its end.
export function smoothSegments(points: Point[]): [Point, Point, Point][] {
  const n = points.length;
  if (n < 2) return [];
  const width = points.slice(1).map(([x], i) => x - points[i][0]);
  const slope = points.slice(1).map(([, y], i) => (y - points[i][1]) / width[i]);
  // The tangent at each point: the mean of the slopes beside it, level where the line turns.
  const tangent = points.map((_, i) => (i === 0 ? slope[0] : i === n - 1 ? slope[n - 2] : slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const size = a * a + b * b;
    if (size > 9) {
      tangent[i] = (3 * a * slope[i]) / Math.sqrt(size);
      tangent[i + 1] = (3 * b * slope[i]) / Math.sqrt(size);
    }
  }
  return points.slice(1).map(([x, y], i): [Point, Point, Point] => {
    const [x0, y0] = points[i];
    const third = width[i] / 3;
    return [[x0 + third, y0 + tangent[i] * third], [x - third, y - tangent[i + 1] * third], [x, y]];
  });
}

const round = (n: number) => Math.round(n * 100) / 100;
const pair = ([x, y]: Point) => `${round(x)} ${round(y)}`;

// An SVG path along the curve from point `from` to point `to` (the whole line by default): parts of one line join up
// exactly, so its months so far and its months ahead can be drawn in two styles.
export function smoothPath(points: Point[], from = 0, to = points.length - 1): string {
  const segments = smoothSegments(points).slice(from, to);
  return `M${pair(points[from])}${segments.map(([c1, c2, end]) => `C${pair(c1)} ${pair(c2)} ${pair(end)}`).join("")}`;
}

