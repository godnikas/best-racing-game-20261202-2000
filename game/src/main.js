// Boot and the one loop: input is read every frame, the race advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play,
// paused and results.
//
// ?seed=N fixes the grid and the rivals' lines. ?shot=grid|race|battle|finish
// (with &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { BEST_KEY, DRIVERS, STEP } from './config.js';
import { createRandom } from './random.js';
import { countdownLights, createRace, playerCar, stepRace, PHASE_COUNTDOWN, PHASE_DONE, PHASE_RACE, resetRace } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const rng = createRandom(seed);
const race = createRace(DRIVERS, seed);
const renderer = createRenderer(canvas, createRandom(seed ^ 0x9e3779b9));
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off: the best time then lasts this visit only.
  }
}

function announce(text) {
  status.textContent = text;
}

function runShot(name) {
  const scene = stageShot(name, race, rng);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, readBest());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLights = 0;
  let finishedJingle = false;
  const prevPos = new Map();

  function startRace() {
    resetRace(race, rng);
    prevPos.clear();
    for (const car of race.cars) prevPos.set(car, { x: car.x, y: car.y });
    screen = SCREEN_PLAY;
    finishedJingle = false;
    lastLights = 0;
    announce('Race started. Three laps of the Ember Coast circuit.');
    audio.unlock();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    if (input.consume(ACTION_MUTE)) audio.toggleMute();
    if (screen === SCREEN_TITLE) {
      if (input.consume(ACTION_CONFIRM)) startRace();
    } else if (screen === SCREEN_PLAY) {
      if (input.consume(ACTION_PAUSE)) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (input.consume(ACTION_RESTART)) {
        startRace();
      } else {
        accumulator += elapsed;
        while (accumulator >= STEP) {
          accumulator -= STEP;
          const drive = race.phase === PHASE_COUNTDOWN ? { throttle: 0, brake: 0, steer: 0 } : input.drive();
          const events = stepRace(race, drive, rng);
          for (const [car, ev] of events) {
            const prev = prevPos.get(car) ?? { x: car.x, y: car.y };
            if (ev.skid) renderer.addSkid(car, prev.x, prev.y);
            if (ev.dust) renderer.addDust(car);
            if (ev.hitWall) audio.wall();
            prevPos.set(car, { x: car.x, y: car.y });
          }
          const lights = countdownLights(race);
          if (race.phase === PHASE_COUNTDOWN && lights !== lastLights) {
            lastLights = lights;
            audio.count();
          }
          if (race.phase === PHASE_RACE && lastLights !== -1) {
            lastLights = -1;
            audio.count(true);
          }
        }
        const player = playerCar(race);
        audio.engine(player.speed, race.phase === PHASE_RACE);
        audio.skid(player.skidding && race.phase === PHASE_RACE);
        if (race.phase === PHASE_DONE && !finishedJingle) {
          finishedJingle = true;
          audio.finish();
          const ms = player.finishMs ?? race.timeMs;
          if (!best || ms < best) {
            best = ms;
            saveBest(ms);
          }
          screen = SCREEN_OVER;
          announce(`Race over. You finished in ${ms} milliseconds. Press R to race again.`);
        }
      }
    } else if (screen === SCREEN_PAUSED) {
      if (input.consume(ACTION_PAUSE)) {
        screen = SCREEN_PLAY;
        last = performance.now();
        accumulator = 0;
      } else if (input.consume(ACTION_RESTART)) {
        startRace();
      }
    } else if (screen === SCREEN_OVER) {
      if (input.consume(ACTION_RESTART) || input.consume(ACTION_CONFIRM)) startRace();
    }
    renderer.draw(race, screen, best);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
