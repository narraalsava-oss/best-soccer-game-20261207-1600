// GARUDA STREET CUP — match.js
// One clear job: one 3v3 match. Kick-off, free-ball dribbling, charged shots,
// passing, slide tackles, keeper dives, goals, the 2:00 clock, golden goal,
// and the final whistle. The tournament shell lives in game.js; this file
// only knows how to play — and end — a match.

import { PITCH, BALL, PLAYER, SHOT, KEEPER, MATCH_SECONDS, DT, VIEW_H } from './config.js';
import { Ball, PlayerBody, separatePlayers, clamp, dist } from './physics.js';
import { Brain, possession, planKeeperDive } from './ai.js';
import { range, chance } from './random.js';

export const PHASE = {
  PLAY: 'play',
  GOAL: 'goal', // celebration freeze + banner, clock stopped
  END: 'end',
};

export class Match {
  constructor(rng, homeTeam, awayTeam, awaySkill, sound, onEnd) {
    this.rng = rng;
    this.homeTeam = homeTeam;
    this.awayTeam = awayTeam;
    this.awaySkill = awaySkill;
    this.sound = sound;
    this.onEnd = onEnd;
    this.ball = new Ball(rng);
    this.players = [];
    this.brains = new Map();
    this.score = { home: 0, away: 0 };
    this.clock = MATCH_SECONDS;
    this.goldenGoal = false;
    this.phase = PHASE.PLAY;
    this.phaseT = 0;
    this.goalScorer = null;
    this.charge = 0; // 0..1 while the player holds shoot
    this.charging = false;
    this.kickoffTeam = 'home';
    this.controlled = null;
    this.stats = {
      shots: { home: 0, away: 0 },
      onTarget: { home: 0, away: 0 },
      saves: { home: 0, away: 0 },
      possession: { home: 0, away: 0 },
    };
    this.keeperDive = { home: null, away: null }; // pending dive plans
    this.shotCount = 0; // every struck shot gets one number
    this.saveAttemptedFor = -1; // the keeper rolls ONCE per shot, not per step
    this.goalFlash = 0; // screen shake timer
    this.confetti = []; // {x,y,vx,vy,color,life}
    this.netRipple = 0;
    this.lastEvent = null; // 'goal-home' | 'goal-away' | 'save-home' | 'save-away' | null
    this.buildSquads();
    this.kickoff('home');
  }

  buildSquads() {
    const cy = PITCH.y + PITCH.h / 2;
    const cx = PITCH.x + PITCH.w / 2;
    const mk = (team, role, x, y, num) => {
      const p = new PlayerBody(team, role, x, y);
      p.number = num;
      this.players.push(p);
      this.brains.set(p, new Brain(this.rng, team === 'away' ? this.awaySkill : 1.0));
      return p;
    };
    mk('home', 'keeper', PITCH.x + 30, cy, 1);
    mk('home', 'out', cx - 170, cy - 90, 7);
    mk('home', 'out', cx - 170, cy + 90, 9);
    mk('away', 'keeper', PITCH.x + PITCH.w - 30, cy, 1);
    mk('away', 'out', cx + 170, cy - 90, 7);
    mk('away', 'out', cx + 170, cy + 90, 9);
    this.controlled = this.players[1]; // home striker to start
  }

  kickoff(team) {
    const cy = PITCH.y + PITCH.h / 2;
    const cx = PITCH.x + PITCH.w / 2;
    this.ball.reset(cx, cy);
    this.kickoffTeam = team;
    for (const p of this.players) {
      p.vx = 0; p.vy = 0; p.slideT = 0; p.recoverT = 0; p.diveT = 0;
      p.face = p.team === 'home' ? 0 : Math.PI;
    }
    // Formation: the kicking team's striker starts ON the ball, and the
    // opponents must stay outside the centre circle — the human gets the
    // first touch, not an instant AI steal at kick-off.
    const [hk, h1, h2, ak, a1, a2] = this.players;
    hk.x = PITCH.x + 30; hk.y = cy;
    ak.x = PITCH.x + PITCH.w - 30; ak.y = cy;
    if (team === 'home') {
      h1.x = cx - 26; h1.y = cy;
      h2.x = cx - 210; h2.y = cy + 120;
      a1.x = cx + 210; a1.y = cy - 90;
      a2.x = cx + 210; a2.y = cy + 90;
    } else {
      a1.x = cx + 26; a1.y = cy;
      a2.x = cx + 210; a2.y = cy - 120;
      h1.x = cx - 210; h1.y = cy + 90;
      h2.x = cx - 210; h2.y = cy - 90;
    }
    this.controlled = h1; // you always start on the ball
    this.phase = PHASE.PLAY;
    this.phaseT = 0;
    this.charge = 0;
    this.charging = false;
    this.keeperDive.home = null;
    this.keeperDive.away = null;
  }

  homePlayers() { return this.players.filter((p) => p.team === 'home'); }
  awayPlayers() { return this.players.filter((p) => p.team === 'away'); }
  outfielders(team) { return this.players.filter((p) => p.team === team && p.role === 'out'); }

  // Who is nearest the ball on a team (outfield only)?
  nearestOut(team) {
    let best = null, bestD = 1e9;
    for (const p of this.outfielders(team)) {
      const d = dist(p.x, p.y, this.ball.x, this.ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  // --- player actions (called from the game loop) ---

  // Hold-to-charge shooting. Call every step with the shoot key state.
  updateCharge(shootHeld, aimX, aimY) {
    if (this.phase !== PHASE.PLAY) return;
    if (shootHeld && !this.charging && this.controlled) {
      // Only start charging when we plausibly have the ball.
      const d = dist(this.controlled.x, this.controlled.y, this.ball.x, this.ball.y);
      if (d < BALL.touchRadius + 26) this.charging = true;
    }
    if (this.charging) {
      this.charge = Math.min(1, this.charge + DT / SHOT.chargeTime);
      if (!shootHeld) {
        this.releaseShot(aimX, aimY);
        this.charging = false;
        this.charge = 0;
      }
    }
  }

  releaseShot(aimX, aimY) {
    const me = this.controlled;
    if (!me) return;
    const d = dist(me.x, me.y, this.ball.x, this.ball.y);
    if (d > BALL.touchRadius + 30) return; // lost the ball mid-charge: no shot
    const power = 0.25 + 0.75 * this.charge;
    const speed = SHOT.minSpeed + (SHOT.maxSpeed - SHOT.minSpeed) * power;
    let dx = aimX - this.ball.x, dy = aimY - this.ball.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    // Overcharge (>85%): swerve + aim error. Power is a gamble, not a gift.
    if (this.charge > SHOT.swerveStart) {
      const over = (this.charge - SHOT.swerveStart) / (1 - SHOT.swerveStart);
      const err = (this.rng() * 2 - 1) * SHOT.spreadMax * over;
      const c = Math.cos(err), s = Math.sin(err);
      const ndx = dx * c - dy * s, ndy = dx * s + dy * c;
      dx = ndx; dy = ndy;
      this.ball.swerve = (this.rng() > 0.5 ? 1 : -1) * SHOT.swerveMax * over;
      this.ball.heightV = 1.6 * over;
    }
    this.ball.vx = dx * speed;
    this.ball.vy = dy * speed;
    this.ball.lastTouch = 'home';
    this.shotCount++;
    me.kickT = PLAYER.kickFollowThrough;
    me.face = Math.atan2(dy, dx);
    this.stats.shots.home++;
    this.sound.thump(0.4 + 0.6 * power);
    // The away keeper reads the shot — after a human reaction delay.
    const goalX = PITCH.x + PITCH.w;
    const goalY = PITCH.y + PITCH.h / 2;
    const keeper = this.players[3];
    this.keeperDive.away = {
      ...planKeeperDive(this.rng, this.awaySkill, keeper, this.ball, goalX, goalY, speed),
      started: false,
    };
  }

  // One-touch pass to the best mate in the aim direction.
  passBall(aimX, aimY) {
    const me = this.controlled;
    if (!me || this.phase !== PHASE.PLAY) return;
    const d = dist(me.x, me.y, this.ball.x, this.ball.y);
    if (d > BALL.touchRadius + 30) return;
    const mates = this.outfielders('home').filter((p) => p !== me);
    if (!mates.length) return;
    let dx = aimX - me.x, dy = aimY - me.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    let best = null, bestScore = -1e9;
    for (const m of mates) {
      const mdx = m.x - me.x, mdy = m.y - me.y;
      const mlen = Math.hypot(mdx, mdy) || 1;
      const align = (mdx * dx + mdy * dy) / mlen; // 1 = straight ahead
      const score = align * 2 - mlen / 900;
      if (score > bestScore) { bestScore = score; best = m; }
    }
    if (!best) return;
    // Lead the receiver: pass where they will be.
    const lead = 0.22;
    const tx = best.x + best.vx * lead, ty = best.y + best.vy * lead;
    const pdx = tx - this.ball.x, pdy = ty - this.ball.y;
    const plen = Math.hypot(pdx, pdy) || 1;
    const speed = clamp(plen * 2.6, 380, 760);
    this.ball.vx = (pdx / plen) * speed;
    this.ball.vy = (pdy / plen) * speed;
    this.ball.lastTouch = 'home';
    me.kickT = PLAYER.kickFollowThrough;
    this.controlled = best; // switch to the receiver
    this.sound.thump(0.25);
  }

  slideTackle() {
    const me = this.controlled;
    if (!me || this.phase !== PHASE.PLAY) return;
    if (me.startSlide()) this.sound.thump(0.15);
  }

  // --- the fixed step ---

  step(input) {
    if (this.phase === PHASE.END) return;
    if (this.phase === PHASE.GOAL) {
      this.phaseT += DT;
      this.updateConfetti(DT);
      if (this.goalFlash > 0) this.goalFlash -= DT;
      if (this.netRipple > 0) this.netRipple -= DT * 1.4;
      // Freeze-frame for 0.35s, then the banner, then kick-off again.
      if (this.phaseT > 2.1) {
        if (this.goldenGoal) { this.finish(); return; }
        this.kickoff(this.goalScorer === 'home' ? 'away' : 'home');
      }
      return;
    }

    // Clock runs only while the ball is live.
    this.clock -= DT;
    if (this.clock <= 0) {
      this.clock = 0;
      if (this.score.home !== this.score.away) { this.finish(); return; }
      if (!this.goldenGoal) {
        this.goldenGoal = true;
        this.sound.whistle(2);
      }
    }

    const poss = possession(this.ball, this.players);
    if (poss !== 'loose') this.stats.possession[poss] += DT;

    // --- the controlled player (you) ---
    const me = this.controlled;
    const mv = input.moveVector();
    const wantsSprint = input.down('shift');
    const sprinting = me.updateStamina(wantsSprint, DT, this.homeTeam.stamina);
    if (!me.down && !me.sliding) {
      me.moveToward(mv.x, mv.y, mv.active ? 1 : 0, sprinting, DT, this.homeTeam.pace);
    } else if (me.sliding) {
      me.integrate(DT);
    }
    // Slide wins the ball if it connects.
    if (me.sliding) {
      const d = dist(me.x, me.y, this.ball.x, this.ball.y);
      if (d < PLAYER.slideWinRadius + BALL.r) {
        const sp = Math.hypot(this.ball.vx, this.ball.vy);
        const kx = Math.cos(me.face), ky = Math.sin(me.face);
        this.ball.vx = kx * 360 + this.rng() * 60 - 30;
        this.ball.vy = ky * 360 + this.rng() * 60 - 30;
        this.ball.lastTouch = 'home';
        me.slideT = 0;
        me.vx *= 0.3; me.vy *= 0.3; // won it: kill the slide's speed
        this.sound.thump(0.3);
      } else if (me.slideT <= 0 && me.recoverT <= 0) {
        me.recoverT = PLAYER.slideRecover; // missed: flat on the ground
      }
    }
    // Dribbling: soft touches, ball stays free.
    this.dribble(me, sprinting, poss);
    me.tickTimers(DT); // slide / recovery / touch cooldowns all tick here
    // Charge / release the shot. Aim: move direction, else straight at goal.
    let aimX = PITCH.x + PITCH.w, aimY = PITCH.y + PITCH.h / 2;
    if (mv.active) {
      aimX = this.ball.x + mv.x * 200;
      aimY = this.ball.y + mv.y * 200;
    }
    this.updateCharge(input.down(' ', 'j'), aimX, aimY);
    if (input.pressed('k', 's')) this.passBall(aimX, aimY);
    if (input.pressed('l', 'a')) this.slideTackle();

    // --- AI players ---
    for (const p of this.players) {
      if (p === me) { p.tickTimers(DT); continue; }
      const brain = this.brains.get(p);
      const goalX = p.team === 'home' ? PITCH.x + PITCH.w : PITCH.x;
      const goalY = PITCH.y + PITCH.h / 2;
      const mates = this.players.filter((q) => q.team === p.team);
      const foes = this.players.filter((q) => q.team !== p.team);
      const plan = brain.decide(p, this.ball, mates, foes, goalX, goalY, DT);
      const pace = (p.team === 'home' ? this.homeTeam.pace : 1.0) * (p.role === 'keeper' ? 0.9 : 1);
      const stam = p.team === 'home' ? this.homeTeam.stamina : 1.0;
      const aiSprint = plan.sprint && p.updateStamina(true, DT, stam);
      if (p.role === 'keeper' && p.diveT > 0) {
        p.integrate(DT); // mid-dive: the dive's own velocity rules, not the brain
      } else if (!p.down && !p.sliding) {
        const throttle = (plan.mx || plan.my) ? (plan.throttle ?? 1) : 0;
        p.moveToward(plan.mx, plan.my, throttle, aiSprint, DT, pace);
      } else if (p.sliding) {
        p.integrate(DT);
      }
      // AI carrier dribbles and shoots.
      if (p.role === 'out') this.dribble(p, aiSprint, poss);
      if (plan.action === 'shoot' && p.team === 'away') this.aiShoot(p);
      if (plan.action === 'pass' && p.team === 'away') this.aiPass(p);
      if (plan.action === 'slide') {
        if (p.startSlide()) { /* AI slide */ }
      }
      if (p.sliding) {
        const d = dist(p.x, p.y, this.ball.x, this.ball.y);
        if (d < PLAYER.slideWinRadius + BALL.r) {
          this.ball.vx = Math.cos(p.face) * 360;
          this.ball.vy = Math.sin(p.face) * 360;
          this.ball.lastTouch = p.team;
          p.slideT = 0;
          p.vx *= 0.3; p.vy *= 0.3;
        } else if (p.slideT <= 0 && p.recoverT <= 0) {
          p.recoverT = PLAYER.slideRecover;
        }
      }
      p.tickTimers(DT);
    }

    // Keepers: dives and catches.
    this.updateKeeper(this.players[0], 'home');
    this.updateKeeper(this.players[3], 'away');

    // Separate overlapping players.
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        separatePlayers(this.players[i], this.players[j]);
      }
    }

    this.ball.step(DT);
    this.checkGoal();
    this.autoSwitch(poss);
    this.updateCrowd();
  }

  // Soft touch: while a player runs with the ball close, nudge it along.
  // The ball stays a free body — a tackle or a heavy sprint touch can still
  // knock it loose — but it no longer lags behind the dribble.
  // Possession matters: only the possessing team's players (or anyone, when
  // the ball is loose) may dribble it. A defender who runs into the
  // opponent's ball pokes it loose instead of gluing onto it — otherwise a
  // pressing defender's touch fights the carrier's and the ball ping-pongs.
  dribble(p, sprinting, poss) {
    if (p.role === 'keeper' || p.down) return;
    const d = dist(p.x, p.y, this.ball.x, this.ball.y);
    if (d > BALL.touchRadius || p.touchCd > 0) return;
    if (poss !== 'loose' && p.team !== poss) {
      const dx = this.ball.x - p.x, dy = this.ball.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      this.ball.vx += (dx / len) * 300;
      this.ball.vy += (dy / len) * 300;
      this.ball.lastTouch = null;
      p.touchCd = 0.5; // one poke per half-second, not a glue
      return;
    }
    const ballSpeed = Math.hypot(this.ball.vx, this.ball.vy);
    if (ballSpeed > 620) return; // too hot to control
    const pSpeed = Math.hypot(p.vx, p.vy);
    if (pSpeed < 30) return;
    // Blend the ball's velocity toward the carrier's, with a small forward
    // nudge. The ball stays a free body — a tackle or a heavy sprint touch
    // can still knock it loose — but it no longer lags behind the dribble.
    const blend = sprinting ? 0.22 : 0.32;
    this.ball.vx += (p.vx - this.ball.vx) * blend;
    this.ball.vy += (p.vy - this.ball.vy) * blend;
    const dx = p.vx / (pSpeed || 1), dy = p.vy / (pSpeed || 1);
    const ahead = sprinting ? 60 : 26; // sprinting = heavier touches
    this.ball.vx += dx * ahead * 0.09;
    this.ball.vy += dy * ahead * 0.09;
    // First-touch wobble, scaled by ball speed — heavy touches get loose.
    const wob = BALL.firstTouchError * (ballSpeed / 500) * (sprinting ? 1.6 : 1);
    this.ball.vx += (this.rng() * 2 - 1) * wob * 0.09;
    this.ball.vy += (this.rng() * 2 - 1) * wob * 0.09;
    this.ball.lastTouch = p.team;
    p.touchCd = BALL.touchInterval;
  }

  aiShoot(p) {
    const goalX = PITCH.x, goalY = PITCH.y + PITCH.h / 2;
    const d = dist(p.x, p.y, this.ball.x, this.ball.y);
    if (d > BALL.touchRadius + 30) return;
    const dGoal = dist(this.ball.x, this.ball.y, goalX, goalY);
    const power = clamp(1 - dGoal / 700, 0.35, 0.95) * this.awaySkill;
    const speed = SHOT.minSpeed + (SHOT.maxSpeed - SHOT.minSpeed) * power;
    const aimErr = range(this.rng, -0.09, 0.09) * (1.3 - this.awaySkill * 0.3);
    let dx = goalX - this.ball.x, dy = goalY - this.ball.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const c = Math.cos(aimErr), s = Math.sin(aimErr);
    const ndx = dx * c - dy * s, ndy = dx * s + dy * c;
    this.ball.vx = ndx * speed;
    this.ball.vy = ndy * speed;
    this.ball.lastTouch = 'away';
    this.shotCount++;
    p.kickT = PLAYER.kickFollowThrough;
    this.stats.shots.away++;
    this.sound.thump(0.5);
    // Our keeper reads it late, like a human.
    const keeper = this.players[0];
    this.keeperDive.home = {
      ...planKeeperDive(this.rng, 1.0, keeper, this.ball, PITCH.x, goalY, speed),
      started: false,
    };
  }

  aiPass(p) {
    const mates = this.outfielders('away').filter((q) => q !== p);
    if (!mates.length) return;
    const d = dist(p.x, p.y, this.ball.x, this.ball.y);
    if (d > BALL.touchRadius + 30) return;
    const m = mates[Math.floor(this.rng() * mates.length)];
    const dx = m.x - this.ball.x, dy = m.y - this.ball.y;
    const len = Math.hypot(dx, dy) || 1;
    const speed = clamp(len * 2.4, 360, 700);
    this.ball.vx = (dx / len) * speed;
    this.ball.vy = (dy / len) * speed;
    this.ball.lastTouch = 'away';
    p.kickT = PLAYER.kickFollowThrough;
  }

  // Keeper: pending dive after the reaction delay, then the dive itself;
  // plus catching slow balls that come straight at the gloves.
  updateKeeper(keeper, team) {
    const dive = this.keeperDive[team];
    const goalX = team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
    if (dive) {
      dive.delay -= DT;
      if (dive.delay <= 0 && !dive.started) {
        dive.started = true;
        keeper.diveT = 0.5;
        keeper.diveDir = Math.sign(dive.diveY - keeper.y) || 1;
        const dy = dive.diveY - keeper.y;
        const distY = Math.abs(dy);
        keeper.vy = (dy / (distY || 1)) * KEEPER.diveSpeed;
        keeper.vx = (goalX > keeper.x ? 1 : -1) * 60;
      }
      if (dive.started && keeper.diveT <= 0) {
        this.keeperDive[team] = null;
      }
    }
    // A diving or standing keeper blocks the ball if it reaches the gloves.
    // A hard shot gets ONE save roll — rolling every step would make the
    // keeper save nearly everything that comes close. A slow ball rolling
    // at the gloves is simply collected.
    const d = dist(keeper.x, keeper.y, this.ball.x, this.ball.y);
    const ballSpeed = Math.hypot(this.ball.vx, this.ball.vy);
    const towardGoal = team === 'home' ? this.ball.vx < -60 : this.ball.vx > 60;
    if (d < PLAYER.r + BALL.r + 4 && ballSpeed > 60 && towardGoal) {
      let saved;
      if (ballSpeed > 500) {
        if (this.saveAttemptedFor === this.shotCount) return; // already rolled
        this.saveAttemptedFor = this.shotCount;
        const saveOdds = SHOT.keeperSaveBase * (team === 'away' ? this.awaySkill : 1.0);
        saved = chance(this.rng, saveOdds);
        if (!saved) {
          // Beaten, but the keeper got a touch: deflect the ball slightly.
          this.ball.vy += (this.rng() * 2 - 1) * 130;
          return;
        }
      } else {
        saved = true;
      }
      if (saved) {
        this.stats.saves[team]++;
        this.lastEvent = team === 'home' ? 'save-home' : 'save-away';
        this.sound.groan();
        if (chance(this.rng, KEEPER.spillChance)) {
          // Spill: the ball pops loose in front of goal. Scramble!
          this.ball.vx = (this.rng() * 2 - 1) * 320;
          this.ball.vy = (this.rng() > 0.5 ? 1 : -1) * range(this.rng, 140, 320);
          this.ball.lastTouch = null;
        } else {
          // Caught: keeper holds it, then bowls it out after a beat.
          this.ball.vx = 0; this.ball.vy = 0;
          this.ball.x = keeper.x + (team === 'home' ? 26 : -26);
          this.ball.y = keeper.y;
          this.ball.lastTouch = team;
          this.distributeKeeper(keeper, team);
        }
        this.keeperDive[team] = null;
      }
    }
  }

  // Keeper bowls the ball out to a mate up the pitch.
  distributeKeeper(keeper, team) {
    const mates = this.outfielders(team);
    if (!mates.length) return;
    const m = mates[Math.floor(this.rng() * mates.length)];
    const dx = m.x - this.ball.x, dy = m.y - this.ball.y;
    const len = Math.hypot(dx, dy) || 1;
    this.ball.vx = (dx / len) * 460;
    this.ball.vy = (dy / len) * 460;
    this.ball.lastTouch = team;
  }

  checkGoal() {
    const gy0 = PITCH.y + PITCH.h / 2 - PITCH.goalMouth / 2;
    const gy1 = PITCH.y + PITCH.h / 2 + PITCH.goalMouth / 2;
    const inMouth = this.ball.y > gy0 && this.ball.y < gy1;
    if (!inMouth) return;
    if (this.ball.x < PITCH.x - 2) {
      this.goal('away');
    } else if (this.ball.x > PITCH.x + PITCH.w + 2) {
      this.goal('home');
    }
  }

  goal(team) {
    if (this.phase !== PHASE.PLAY) return;
    this.score[team]++;
    this.goalScorer = team;
    this.phase = PHASE.GOAL;
    this.phaseT = 0;
    this.goalFlash = 0.45;
    this.netRipple = 1;
    this.lastEvent = team === 'home' ? 'goal-home' : 'goal-away';
    this.stats.onTarget[team === 'home' ? 'home' : 'away']++;
    this.sound.cheer();
    this.sound.whistle(1);
    // Confetti burst from the goal that was scored on.
    const gx = team === 'home' ? PITCH.x + PITCH.w : PITCH.x;
    const gy = PITCH.y + PITCH.h / 2;
    const colors = ['#ffd23e', '#e23b3b', '#2f7de1', '#1fae6b', '#ffffff', '#ff8c1a'];
    for (let i = 0; i < 160; i++) {
      this.confetti.push({
        x: gx, y: gy,
        vx: range(this.rng, -260, 260),
        vy: range(this.rng, -420, -60),
        color: colors[Math.floor(this.rng() * colors.length)],
        life: range(this.rng, 0.9, 1.8),
        size: range(this.rng, 3, 7),
      });
    }
  }

  updateConfetti(dt) {
    for (const c of this.confetti) {
      c.vy += 520 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.life -= dt;
    }
    this.confetti = this.confetti.filter((c) => c.life > 0 && c.y < VIEW_H + 20);
  }

  // Auto-switch: control the outfielder closest to the ball when defending
  // or when the ball is loose; keep the carrier when we have it.
  autoSwitch(poss) {
    if (this.phase !== PHASE.PLAY) return;
    if (this.controlled && this.controlled.down) {
      const next = this.nearestOut('home');
      if (next && next !== this.controlled) this.controlled = next;
      return;
    }
    if (poss === 'home') {
      // Control the carrier.
      let carrier = null, bestD = 1e9;
      for (const p of this.outfielders('home')) {
        const d = dist(p.x, p.y, this.ball.x, this.ball.y);
        if (d < bestD) { bestD = d; carrier = p; }
      }
      if (carrier && bestD < BALL.touchRadius + 26) this.controlled = carrier;
    } else {
      const near = this.nearestOut('home');
      if (near && near !== this.controlled) {
        const cd = dist(this.controlled.x, this.controlled.y, this.ball.x, this.ball.y);
        const nd = dist(near.x, near.y, this.ball.x, this.ball.y);
        if (nd < cd - 24) this.controlled = near;
      }
    }
  }

  updateCrowd() {
    // Crowd swells as the ball nears either goal.
    const dHome = Math.abs(this.ball.x - PITCH.x);
    const dAway = Math.abs(this.ball.x - (PITCH.x + PITCH.w));
    const near = Math.min(dHome, dAway);
    const level = 0.05 + Math.max(0, 1 - near / 420) * 0.25;
    this.sound.setCrowd(level);
  }

  finish() {
    this.phase = PHASE.END;
    this.phaseT = 0;
    this.sound.whistle(3);
    if (this.onEnd) this.onEnd(this.result());
  }

  result() {
    return {
      home: this.score.home,
      away: this.score.away,
      winner: this.score.home > this.score.away ? 'home' : this.score.home < this.score.away ? 'away' : 'draw',
      goldenGoal: this.goldenGoal,
      stats: this.stats,
    };
  }
}
