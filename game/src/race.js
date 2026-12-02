// The race itself: the countdown, laps, positions and times. A car laps when
// its raced distance passes another whole lap of the track; positions are by
// distance raced, finishers first by their finish time.
import { LAPS, STEP } from './config.js';
import { createCar, stepCar } from './car.js';
import { buildTrack } from './track.js';
import { driveAI } from './ai.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_DONE = 'done';

export function createRace(drivers, seed) {
  const track = buildTrack();
  const cars = drivers.map((d, i) => createCar(d, track, i));
  return {
    track,
    cars,
    seed,
    phase: PHASE_COUNTDOWN,
    countdown: 3.6, // three lights, then GO
    timeMs: 0,
    lapLength: track.length,
    results: [], // drivers in finish order
    message: null, // { text, until } banner, e.g. FINAL LAP
    messageUntil: 0,
  };
}

function showMessage(race, text, seconds) {
  race.message = text;
  race.messageUntil = race.timeMs + seconds * 1000;
}

/** The lights: 3, 2, 1, then GO. Returns the light count lit right now. */
export function countdownLights(race) {
  if (race.phase !== PHASE_COUNTDOWN) return 0;
  const t = 3.6 - race.countdown;
  return Math.min(3, Math.floor(t / 1.0) + 1);
}

export function playerCar(race) {
  return race.cars.find((c) => c.driver.player);
}

/** Positions right now: cars sorted by distance raced, finishers first. */
export function standings(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.total - a.total;
  });
}

export function positionOf(race, car) {
  return standings(race).indexOf(car) + 1;
}

function formatMs(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const tenth = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${tenth}`;
}
export { formatMs };

/**
 * One fixed step of the race. `playerDrive` is the player's input (ignored
 * until GO); `rng` feeds the AI drivers. Returns per-car events for effects.
 */
export function stepRace(race, playerDrive, rng) {
  const events = new Map();
  if (race.phase === PHASE_COUNTDOWN) {
    race.countdown -= STEP;
    if (race.countdown <= 0) {
      race.phase = PHASE_RACE;
      race.countdown = 0;
    }
    return events;
  }
  if (race.phase === PHASE_DONE) return events;
  race.timeMs += STEP * 1000;

  const player = playerCar(race);
  for (const car of race.cars) {
    if (car.finished) continue;
    const drive = car.driver.player
      ? playerDrive
      : driveAI(car, race.track, rng, player.total);
    events.set(car, stepCar(car, drive, STEP, race.track));

    // Lap bookkeeping: a lap ends when raced distance passes a whole lap.
    const lapNow = Math.floor(car.total / race.lapLength) + 1;
    if (lapNow > car.lap && !car.finished) {
      const lapMs = race.timeMs - car.lapStart;
      car.lapTimes.push(lapMs);
      if (car.bestLap === null || lapMs < car.bestLap) car.bestLap = lapMs;
      car.lapStart = race.timeMs;
      car.lap = lapNow;
      if (car.driver.player) {
        if (lapNow > LAPS) {
          car.finished = true;
          car.finishMs = race.timeMs;
          race.results.push(car);
        } else if (lapNow === LAPS) showMessage(race, 'FINAL LAP', 2.5);
        else showMessage(race, `LAP ${lapNow}`, 1.6);
      } else if (lapNow > LAPS) {
        car.finished = true;
        car.finishMs = race.timeMs;
        race.results.push(car);
      }
    }
  }

  if (race.cars.every((c) => c.finished)) race.phase = PHASE_DONE;
  if (race.message && race.timeMs > race.messageUntil) race.message = null;
  return events;
}

/** Restart the same grid with a fresh race. */
export function resetRace(race, rng) {
  const fresh = createRace(race.cars.map((c) => c.driver), race.seed);
  Object.assign(race, fresh);
  return race;
}
