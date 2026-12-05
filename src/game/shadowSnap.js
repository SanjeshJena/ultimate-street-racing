// Shadow "shimmer" fix. The sun's shadow camera follows the car; when it moves by arbitrary amounts every shadow edge
// re-rasterises differently each frame and crawls/flickers (looks like blurry, unstable shadows). Moving it only in whole
// shadow-map texels, measured along the light's own right/up axes, makes the edges stay put. Pure maths (arrays in, array out).
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Light view axes for a light at `sunDir` (unit vector from the target TOWARD the sun) with world up = +Y. */
export function lightAxes(sunDir) {
  const f = norm([-sunDir[0], -sunDir[1], -sunDir[2]]);
  let right = cross(f, [0, 1, 0]);
  if (Math.hypot(...right) < 1e-6) right = [1, 0, 0];                 // light straight above: any horizontal axis works
  right = norm(right);
  return { right, up: norm(cross(right, f)) };
}

/** Snap `target` [x,y,z] so that its coordinates along the light's right/up axes are multiples of `texel` (world metres per shadow texel). */
export function snapToTexelGrid(target, sunDir, texel) {
  if (!(texel > 0)) return [target[0], target[1], target[2]];
  const { right, up } = lightAxes(sunDir);
  const a = dot(target, right), b = dot(target, up);
  const da = Math.round(a / texel) * texel - a, db = Math.round(b / texel) * texel - b;
  return [target[0] + right[0] * da + up[0] * db, target[1] + right[1] * da + up[1] * db, target[2] + right[2] * da + up[2] * db];
}
