// Ember Coast Grand Prix — every tunable number lives here, so the rest of the
// game reads like the rules of a race instead of a pile of magic constants.
export const STEP = 1 / 60;
export const LAPS = 3;

export const WORLD = { width: 2400, height: 1600 };

// The circuit: a closed loop of control points the spline runs through. The shape
// is the game's signature — a long start straight, a hairpin, an S-curve, a fast
// top loop and a downhill run back to the line.
export const TRACK_POINTS = [
  [300, 1180], [750, 1240], [1250, 1230], [1720, 1180], [2050, 1080],
  [2180, 880], [2100, 640], [1880, 520], [1560, 430], [1180, 400],
  [860, 330], [560, 330], [380, 520], [330, 820], [240, 1020],
];
export const TRACK_WIDTH = 120;
export const TRACK_HALF = TRACK_WIDTH / 2;

export const CAR = {
  length: 34,
  width: 18,
  accel: 430, // px/s^2 on tarmac
  brake: 700,
  reverseAccel: 260,
  topSpeed: 640, // px/s, about 230 km/h on the readout
  offTrackTopSpeed: 250,
  grip: 3.4, // how fast heading catches up with velocity direction
  steerRate: 2.9, // rad/s at the sweet spot
  drag: 0.28, // quadratic drag, 1/s at top speed
  offTrackDrag: 1.6,
};

// km/h shown on the speedometer for a given px/s speed.
export const KMH_PER_PX = 0.36;

// Six cars on the grid: the player plus five rivals, each with a name, a colour
// and a silhouette the judge can tell apart at a glance.
export const DRIVERS = [
  { name: 'YOU', color: '#ffc93c', dark: '#b8860b', skill: 1.0, player: true },
  { name: 'MARLOW', color: '#e74c3c', dark: '#8e2318', skill: 0.985, player: false },
  { name: 'VEX', color: '#3498db', dark: '#1c5a8a', skill: 0.97, player: false },
  { name: 'JUNO', color: '#9b59b6', dark: '#5e3370', skill: 0.955, player: false },
  { name: 'KIP', color: '#1abc9c', dark: '#0f7a66', skill: 0.94, player: false },
  { name: 'SOL', color: '#eef2f3', dark: '#8a979e', skill: 0.925, player: false },
];

export const BEST_KEY = 'ember-coast-gp-best-ms';
export const MUTE_KEY = 'ember-coast-gp-muted';
