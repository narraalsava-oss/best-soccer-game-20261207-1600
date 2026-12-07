// GARUDA STREET CUP — config.js
// One clear job: every tunable number, team, and tournament rung in one place.
// Nothing here reads the clock or the network; the match seeds its RNG from these.

// Logical canvas size. The page scales the canvas to fit the window.
export const VIEW_W = 1280;
export const VIEW_H = 720;

// Pitch: top-down street court under floodlights. Goals sit on the left/right edges.
export const PITCH = {
  x: 96, y: 96, w: 1088, h: 528,
  goalDepth: 34, goalMouth: 132, // goal mouth height in px
  lineWidth: 4,
};

// Fixed timestep (seconds). Game logic never depends on wall time.
export const DT = 1 / 60;
export const MATCH_SECONDS = 120; // 2:00, then golden goal if tied

export const BALL = {
  r: 9,
  friction: 0.42, // per-second velocity decay on grass (multiplier per second)
  wallBounce: 0.62,
  postBounce: 0.78,
  maxSpeed: 1180,
  // Dribbling is a soft touch, never a snap: the ball keeps its own velocity.
  touchImpulse: 150, // px/s added toward the carrier's move direction, per touch
  touchInterval: 0.09, // seconds between touches while dribbling
  touchRadius: 30, // ball must be this close to be dribbled
  heavyTouchBonus: 1.9, // sprinting with the ball pushes it further ahead
  firstTouchError: 26, // px/s of random wobble on a touch, scaled by ball speed
};

export const PLAYER = {
  r: 15,
  accel: 1500, // px/s^2 — top speed reached in ~0.35s
  decel: 2100, // stop in ~0.25s
  topSpeed: 300,
  sprintMult: 1.42,
  turnRadiusBase: 26, // turning radius grows with speed
  staminaMax: 100,
  staminaDrain: 42, // per second while sprinting
  staminaRegen: 26, // per second while jogging
  staminaSprintMin: 12, // need at least this much to start a sprint
  slideSpeed: 660,
  slideTime: 0.42,
  slideRecover: 0.6, // flat on the ground after a missed slide
  slideCooldown: 0.9,
  slideWinRadius: 34,
  kickFollowThrough: 0.18,
};

export const SHOT = {
  chargeTime: 0.95, // seconds of holding to reach 100%
  minSpeed: 420,
  maxSpeed: 1080,
  swerveStart: 0.85, // above this charge the shot swerves but loses accuracy
  swerveMax: 170, // px/s^2 of sideways curve at full charge
  spreadMax: 0.14, // radians of aim error at full charge
  keeperSaveBase: 0.38, // keeper's save rate on a well-placed on-target shot
  aiShootRange: 300, // AI shoots when this close to goal
  aiShootChance: 0.55, // per decision tick inside range
};

export const KEEPER = {
  reactionMin: 0.15, // seconds after the shot before the dive starts
  reactionMax: 0.25,
  diveSpeed: 560,
  guessWrong: 0.22, // dives the wrong side entirely
  lineOffset: 42, // stands this far off the goal line
  spillChance: 0.18, // a saved ball spills loose instead of being caught
};

// Six street teams. Stats are small multipliers, not scripts: pace / power / stamina.
export const TEAMS = [
  { id: 'garuda', name: 'GARUDA MERAH', short: 'GRD', color: '#e23b3b', trim: '#ffffff', pace: 1.0, power: 1.0, stamina: 1.0, trait: 'Balanced — no weakness' },
  { id: 'macan', name: 'MACAN KEMAYORAN', short: 'MKN', color: '#ff8c1a', trim: '#1c1c1c', pace: 0.96, power: 1.14, stamina: 1.0, trait: 'Power — thunder shots' },
  { id: 'elang', name: 'ELANG JAWA', short: 'ELJ', color: '#2f7de1', trim: '#ffd23e', pace: 1.14, power: 0.94, stamina: 0.98, trait: 'Pace — blistering wingers' },
  { id: 'banteng', name: 'BANTENG SOLO', short: 'BSL', color: '#7a4a21', trim: '#f5e6c8', pace: 0.98, power: 1.04, stamina: 1.18, trait: 'Stamina — never stops running' },
  { id: 'naga', name: 'NAGA BANDUNG', short: 'NGB', color: '#1fae6b', trim: '#0d2b1a', pace: 1.02, power: 1.1, stamina: 0.96, trait: 'Shooting — curls it top bins' },
  { id: 'ombak', name: 'OMBAK BALI', short: 'OMB', color: '#12b5a5', trim: '#fff3b0', pace: 1.05, power: 0.96, stamina: 1.06, trait: 'Passing — one-touch triangles' },
];

// The tournament ladder: four rounds, rising AI skill. Win and advance; lose and retry.
export const LADDER = [
  { round: 1, name: 'QUARTER-FINAL', opp: 'KAMPUNG UNITED', oppShort: 'KPG', oppColor: '#8d6e63', skill: 0.72, trait: 'Rookie street side' },
  { round: 2, name: 'SEMI-FINAL', opp: 'PASAR MINGGU FC', oppShort: 'PSM', oppColor: '#6a4fa3', skill: 0.86, trait: 'Fast wingers, leaky keeper' },
  { round: 3, name: 'THE FINAL', opp: 'JAKARTA NIGHT OWLS', oppShort: 'JNO', oppColor: '#37474f', skill: 1.0, trait: 'Brick-wall keeper' },
  { round: 4, name: 'CHAMPIONS NIGHT', opp: 'GARUDA ALL-STARS', oppShort: 'GAS', oppColor: '#b71c1c', skill: 1.14, trait: 'Long-shot specialists' },
];

export const CROWD = {
  rows: 3,
  perRow: 46,
  cheerBase: 0.05, // ambient crowd level
};

// Colours for the night court.
export const COLORS = {
  grassA: '#2e7d32',
  grassB: '#2a7230',
  grassEdge: '#1b5e20',
  line: 'rgba(255,255,255,0.85)',
  night: '#0b1026',
  stand: '#141a33',
  flood: 'rgba(255,244,180,0.16)',
  net: 'rgba(255,255,255,0.75)',
  hudBg: 'rgba(8,12,28,0.82)',
  hudLine: 'rgba(255,255,255,0.22)',
  gold: '#ffd23e',
  white: '#ffffff',
};
