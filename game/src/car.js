// One racing car: arcade physics with a drift feel. The car has a heading and a
// speed along it; steering at speed slides the tail out, grass kills speed, and
// the track edge pushes back instead of stopping the car dead.
import { CAR, KMH_PER_PX } from './config.js';
import { nearestSample, sampleDelta } from './track.js';

export function createCar(driver, track, gridIndex) {
  // Grid slots: two columns behind the line, staggered, each placed on the
  // centreline itself (walked back along the samples, so a curved approach
  // still puts every car on the road), facing down the straight.
  const col = gridIndex % 2;
  const row = Math.floor(gridIndex / 2);
  const back = 46 + row * 52;
  const side = (col === 0 ? -1 : 1) * 28;
  const stepsBack = Math.round(back / 4); // centreline samples are ~4 px apart
  const slot = track.samples[(track.count - stepsBack) % track.count];
  const x = slot.x + slot.nx * side;
  const y = slot.y + slot.ny * side;
  return {
    driver,
    x, y,
    // Face down the start straight (the line's own heading), not along the
    // curved approach the back rows sit on — or every car drives off the road.
    angle: track.samples[0].heading,
    speed: 0,
    drift: 0, // sideways slide, px/s, for the drift feel and skid marks
    sample: (track.count - stepsBack) % track.count,
    lateral: side,
    total: -back, // distance raced so far; the line is at 0
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    finishMs: null,
    offTrack: false,
    skidding: false,
    bump: 0, // shake after a wall hit, decays
    wrongWay: false,
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Advance one car one fixed step. `drive` is { throttle, brake, steer } with
 * steer in [-1, 1]. Returns an event bag the race loop turns into skid marks,
 * dust and sound: { skid, dust, hitWall }.
 */
export function stepCar(car, drive, dt, track) {
  const events = { skid: false, dust: false, hitWall: false };
  const near = nearestSample(track, car.x, car.y, car.sample);
  const offTrack = Math.abs(near.lateral) > track.half - 6;
  car.offTrack = offTrack;
  car.sample = near.index;
  car.lateral = near.lateral;

  const top = offTrack ? CAR.offTrackTopSpeed : CAR.topSpeed;
  if (drive.throttle > 0) car.speed += CAR.accel * drive.throttle * dt * (car.speed < 0 ? 1.6 : 1);
  if (drive.brake > 0) {
    if (car.speed > 5) car.speed -= CAR.brake * drive.brake * dt;
    else car.speed -= CAR.reverseAccel * drive.brake * dt;
  }
  // Drag grows with speed; grass drags much harder.
  const drag = CAR.drag * (car.speed / CAR.topSpeed) + (offTrack ? CAR.offTrackDrag : 0);
  car.speed -= car.speed * drag * dt;
  if (car.speed > top) car.speed = Math.max(top, car.speed - CAR.brake * dt);
  if (car.speed < -140) car.speed = -140;
  if (Math.abs(car.speed) < 4 && drive.throttle === 0 && drive.brake === 0) car.speed = 0;

  // Steering bites hardest at middling speed and fades near standstill and at
  // the very top end; hard steering at speed breaks the rear loose.
  const speedAbs = Math.abs(car.speed);
  const steerAuthority = clamp(speedAbs / 90, 0, 1) * (1 - clamp((speedAbs - 380) / 420, 0, 0.45));
  const turn = drive.steer * CAR.steerRate * steerAuthority * Math.sign(car.speed || 1);
  car.angle += turn * dt;
  const sliding = Math.abs(drive.steer) > 0.65 && speedAbs > 300 && !offTrack;
  const targetDrift = sliding ? drive.steer * speedAbs * 0.22 : 0;
  car.drift += (targetDrift - car.drift) * Math.min(1, dt * (sliding ? 6 : 9));
  car.skidding = sliding && Math.abs(car.drift) > 30;

  // Move: forward along the heading, sideways along the drift.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  car.x += (fx * car.speed - fy * car.drift) * dt;
  car.y += (fy * car.speed + fx * car.drift) * dt;

  // The edge: past the kerb the car is shoved back to the line and keeps its
  // speed, so it grinds along the wall instead of stopping dead — the speed
  // penalty lands once per hit (the bump cooldown), not every step, or the car
  // could never steer back onto the road.
  const after = nearestSample(track, car.x, car.y, car.sample);
  const limit = track.half + 14;
  if (Math.abs(after.lateral) > limit) {
    const sign = after.lateral > 0 ? 1 : -1;
    const s = track.samples[after.index];
    const push = after.lateral - sign * limit;
    car.x -= s.nx * push;
    car.y -= s.ny * push;
    if (Math.abs(car.speed) > 120 && car.bump <= 0) {
      events.hitWall = true;
      car.bump = 0.35;
      car.speed *= 0.75;
    }
    car.drift *= 0.7;
  }
  car.bump = Math.max(0, car.bump - dt);

  if (offTrack && speedAbs > 120) events.dust = true;
  if (car.skidding) events.skid = true;

  // Race progress: distance along the lap, accumulated through the wrap.
  const d = sampleDelta(track, car.sample, after.index);
  car.sample = after.index;
  car.total += d;
  car.wrongWay = d < -2 && speedAbs > 60;

  return events;
}

/** Speedometer reading, km/h. */
export function kmh(car) {
  return Math.round(Math.abs(car.speed) * KMH_PER_PX);
}
