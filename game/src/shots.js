// The screenshot scenes behind ?shot=grid|race|battle|finish. Each one plays the
// real race forward from a fresh grid for a fixed number of steps, the player car
// steered by the same AI driver as the rivals, so every frame is what a real
// race looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { driveAI } from './ai.js';
import { stepRace, PHASE_DONE } from './race.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const GRID_SECONDS = 1.2; // lights up, cars on the grid
const RACE_SECONDS = 38; // mid-pack, lap 2
const BATTLE_SECONDS = 68; // late race, field spread out
const FINISH_LIMIT_SECONDS = 900; // until the player crosses the line
const IDLE = { throttle: 0, brake: 0, steer: 0 };

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * Any unknown name stages the grid.
 */
export function stageShot(name, race, rng) {
  const player = race.cars.find((c) => c.driver.player);
  const run = (seconds, stopEarly) => {
    const steps = Math.floor(seconds / STEP);
    for (let i = 0; i < steps; i += 1) {
      const drive = driveAI(player, race.track, rng, null);
      stepRace(race, drive, rng);
      if (stopEarly && stopEarly()) break;
    }
  };
  if (name === 'race') {
    run(RACE_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'battle') {
    run(BATTLE_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'finish') {
    // Run until every car is home, so the results table shows real times.
    run(FINISH_LIMIT_SECONDS, () => race.phase === PHASE_DONE);
    // If the autopilot somehow never finishes, settle for the late race.
    return { screen: race.phase === PHASE_DONE ? SCREEN_OVER : SCREEN_PLAY };
  }
  // grid: hold the lights, cars waiting on the line — drawn as a race frame
  // (the HUD paints the countdown lights over it).
  run(GRID_SECONDS);
  return { screen: SCREEN_PLAY };
}
