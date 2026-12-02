// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled into a
// dense centreline. Every sample knows its position, heading, normal, curvature
// and distance along the lap, so cars, AI and the renderer all ask the same track.
import { TRACK_HALF, TRACK_POINTS, TRACK_WIDTH } from './config.js';

const SAMPLE_STEP = 4; // px between centreline samples

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled centreline once; the race, the AI and the renderer share it. */
export function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Resample to even spacing so "one sample" always means the same distance.
  const samples = [];
  let acc = 0;
  let prev = raw[0];
  for (let i = 1; i <= raw.length; i += 1) {
    const p = raw[i % raw.length];
    acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
    if (acc >= SAMPLE_STEP) {
      samples.push({ x: p[0], y: p[1] });
      acc = 0;
    }
  }
  // Start/finish belongs on the long bottom straight, facing east — not on
  // the curve into it, or the grid would face off the road. Rotate the samples
  // so index 0 is the point nearest the middle of that straight.
  let startIdx = 0;
  let startD = Infinity;
  samples.forEach((s, i) => {
    const d = (s.x - 900) * (s.x - 900) + (s.y - 1245) * (s.y - 1245);
    if (d < startD) {
      startD = d;
      startIdx = i;
    }
  });
  samples.push(...samples.splice(0, startIdx));

  const count = samples.length;
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const seg = Math.hypot(dx, dy);
    a.heading = Math.atan2(dy, dx);
    a.nx = -Math.sin(a.heading);
    a.ny = Math.cos(a.heading);
    a.dist = length;
    length += seg;
  }
  for (let i = 0; i < count; i += 1) {
    const prevH = samples[(i - 1 + count) % count].heading;
    const nextH = samples[(i + 1) % count].heading;
    let dh = nextH - prevH;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    // Curvature as the turn rate over the two neighbouring segments.
    samples[i].curve = dh / (2 * SAMPLE_STEP);
    // A kerb where the road bends hard: the renderer paints red/white there.
    samples[i].kerb = Math.abs(samples[i].curve) > 0.0016;
  }
  return { samples, count, length, width: TRACK_WIDTH, half: TRACK_HALF };
}

/**
 * Nearest centreline sample to (x, y), searched in a window around `hint` so a
 * car can never jump across the track. Returns { index, lateral, along } where
 * lateral is signed distance from the centreline and along is distance along it.
 */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  const WINDOW = 90;
  let best = hint;
  let bestD = Infinity;
  for (let k = -WINDOW; k <= WINDOW; k += 1) {
    const i = (hint + k + count) % count;
    const s = samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const s = samples[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, lateral, along: s.dist, dist: Math.sqrt(bestD) };
}

/** Signed progress delta when a car moves from sample `from` to sample `to`. */
export function sampleDelta(track, from, to) {
  let d = to - from;
  const half = track.count / 2;
  if (d > half) d -= track.count;
  if (d < -half) d += track.count;
  return d * SAMPLE_STEP;
}

/** Centreline point `ahead` px beyond sample `index`, with a lateral offset. */
export function pointAhead(track, index, ahead, lateral = 0) {
  const steps = Math.round(ahead / SAMPLE_STEP);
  const s = track.samples[(index + steps + track.count) % track.count];
  return { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral, heading: s.heading, curve: s.curve };
}

/** The sharpest curvature in the next `ahead` px: the AI brakes for this. */
export function maxCurveAhead(track, index, ahead) {
  const steps = Math.round(ahead / SAMPLE_STEP);
  let worst = 0;
  for (let i = 0; i < steps; i += 1) {
    const c = Math.abs(track.samples[(index + i) % track.count].curve);
    if (c > worst) worst = c;
  }
  return worst;
}
