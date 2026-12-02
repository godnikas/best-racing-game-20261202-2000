# Ember Coast Grand Prix

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/godnikas/best-racing-game-20261202-2000/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/godnikas/best-racing-game-20261202-2000/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A complete top-down racing game for the make.fun "Make the best racing game"
bounty. Three laps of the Ember Coast circuit — a long start straight, a
hairpin, an S-curve and a fast top loop past the lake — against five rival
drivers who brake for corners, hold their own lines and keep the field close.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080). No network, no build step, no install.

- **↑ / W** accelerate · **↓ / S** brake / reverse · **← → / A D** steer
- **Enter / click** to start · **P** pause · **R** restart · **M** mute

The HUD shows the lap counter, your position in the field, a speedometer,
race / last / best lap times and a live minimap. The countdown lights, a
final-lap call, skid marks, dust and a synth engine note round out the feel.

## Layout

- `main.ts` — the entry program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` with the vendored library.
- `game/index.html` + `game/src/` — the game itself, split by job:
  `config.js` (tuning), `track.js` (the circuit spline), `car.js` (physics),
  `ai.js` (rival drivers), `race.js` (laps, positions, timing), `render.js`
  (world, cars, HUD), `audio.js` (synthesised sound), `input.js`,
  `shots.js` (deterministic screenshot scenes), `main.js` (boot + loop).
- `screenshots/` — four real renders of the game: the race, the grid, a
  late-race battle and the results.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `shots.json` — how each screenshot was staged (`?shot=…&seed=7`).
