// The rival drivers: each follows the racing line, brakes for the corner ahead,
// and eases off or pushes a little to keep the field close — a race that stays
// a race for all three laps. The same driver steers the player in screenshot
// scenes, so the cover shot is a real race, not a pose.
import { CAR } from './config.js';
import { maxCurveAhead, pointAhead } from './track.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Drive `car` toward the racing line. `rivalTotal` is the player car's total
 * distance, for the rubber band; pass null and the driver just races flat out.
 */
export function driveAI(car, track, rng, rivalTotal = null) {
  const speed = Math.abs(car.speed);
  const look = 60 + speed * 0.55;
  // Each driver holds their own line: a fixed offset that wanders slowly, so
  // the cars spread across the road instead of queuing nose to tail.
  if (car.lineOffset === undefined) {
    car.lineOffset = rng.range(-26, 26);
    car.lineTimer = 0;
  }
  car.lineTimer -= 1 / 60;
  if (car.lineTimer <= 0) {
    car.lineTimer = rng.range(4, 9);
    car.lineTarget = clamp(car.lineOffset + rng.range(-18, 18), -34, 34);
  }
  const offset = car.lineTarget ?? car.lineOffset;
  const target = pointAhead(track, car.sample, look, offset);

  const wantHeading = Math.atan2(target.y - car.y, target.x - car.x);
  const steer = clamp(angleDiff(wantHeading, car.angle) * 2.4, -1, 1);

  // Brake for the corner ahead: the sharper the bend, the slower the target.
  const curve = maxCurveAhead(track, car.sample, 150 + speed * 0.5);
  const cornerSpeed = clamp(620 - curve * 95000, 190, 620);
  let targetSpeed = cornerSpeed * car.driver.skill;

  // Rubber band: a rival far ahead cruises, one far behind finds a little extra.
  if (rivalTotal !== null) {
    const gap = rivalTotal - car.total;
    if (gap < -320) targetSpeed *= 0.92;
    else if (gap > 420) targetSpeed *= 1.06;
  }

  const throttle = speed < targetSpeed ? 1 : 0;
  const brake = speed > targetSpeed + 25 ? 1 : 0;
  return { throttle, brake, steer };
}
