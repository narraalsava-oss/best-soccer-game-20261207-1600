// GARUDA STREET CUP — ai.js
// One clear job: decide what the non-controlled players do, every ~100ms.
// No rubber-banding, no ball magnetism, no scripted positioning. The keeper
// positions on the ball-goal line and dives 150-250ms AFTER reading a shot —
// and guesses the wrong side sometimes, like a human.

import { PITCH, KEEPER, SHOT, PLAYER } from './config.js';
import { clamp, dist } from './physics.js';
import { range, chance } from './random.js';

// Who has the ball? 'home' | 'away' | 'loose'. A team "has" it when its
// player is within touch radius and the ball is slow enough to control.
export function possession(ball, players) {
  let best = null;
  let bestD = 1e9;
  for (const p of players) {
    if (p.role === 'keeper') continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best && bestD < 34 && Math.hypot(ball.vx, ball.vy) < 420) return best.team;
  return 'loose';
}

// The AI brain: one decide() per player per tick, returning a move vector,
// a sprint flag, and an action ('shoot' | 'pass' | 'slide' | null).
export class Brain {
  constructor(rng, skill) {
    this.rng = rng;
    this.skill = skill; // 0.72 .. 1.14 — scales speed, decisions, keeper saves
    this.decideT = 0;
    this.plan = { mx: 0, my: 0, sprint: false, action: null, tx: 0, ty: 0, throttle: 1 };
  }

  // Decide for `me` given the match snapshot. `mates` are same-team players,
  // `foes` the other team, `goalX` the x of the goal `me` attacks.
  decide(me, ball, mates, foes, goalX, goalY, dt) {
    this.decideT -= dt;
    if (this.decideT > 0) return this.plan;
    this.decideT = 0.1 + this.rng() * 0.05; // a decision every ~100ms
    const plan = this.plan;
    plan.action = null;
    plan.sprint = false;
    plan.throttle = 1; // goTo / decideKeeper may lower this to ease in
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const myDist = dist(me.x, me.y, ball.x, ball.y);
    const poss = possession(ball, [...mates, ...foes]);
    const weHaveIt = poss === me.team;
    const theyHaveIt = poss !== 'loose' && poss !== me.team;

    if (me.role === 'keeper') {
      // The keeper guards its OWN goal, not the one the team attacks.
      const ownGoalX = me.team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
      this.decideKeeper(me, ball, ownGoalX, plan);
      return plan;
    }

    if (weHaveIt) {
      // I am the carrier — or my mate is. Carrier: drive at goal, shoot in range.
      const carrier = this.nearestToBall(mates, ball);
      if (carrier === me) {
        const dGoal = dist(me.x, me.y, goalX, goalY);
        const aimX = goalX, aimY = goalY + range(this.rng, -30, 30);
        const dx = aimX - me.x, dy = aimY - me.y;
        const len = Math.hypot(dx, dy) || 1;
        plan.mx = dx / len; plan.my = dy / len;
        plan.tx = aimX; plan.ty = aimY;
        // Sprint into space when the lane is open.
        const nearestFoe = this.nearestToBall(foes, ball);
        plan.sprint = nearestFoe && dist(nearestFoe.x, nearestFoe.y, me.x, me.y) > 120;
        if (dGoal < SHOT.aiShootRange * this.skill && chance(this.rng, SHOT.aiShootChance * this.skill)) {
          plan.action = 'shoot';
        } else if (chance(this.rng, 0.08)) {
          plan.action = 'pass'; // keep the defence honest
        }
      } else {
        // Off the ball: run into open space ahead of the carrier, toward goal.
        const gx = carrier.x + (goalX - carrier.x) * 0.45;
        const gy = goalY + (me.number === 2 ? -110 : 110) * (this.rng() > 0.5 ? 1 : -1);
        this.goTo(me, gx, gy, plan);
      }
      return plan;
    }

    if (theyHaveIt) {
      // Press: the nearest mate jockeys the carrier from the goal side —
      // close enough to threaten, never glued on top of them. The other
      // covers the goal. A defender glued to the carrier makes dribbling
      // impossible and the ball ping-pong between two touches.
      const carrier = this.nearestToBall(foes, ball);
      const nearestMate = this.nearestToBall(mates, ball);
      if (nearestMate === me) {
        const ourGoalX = me.team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
        const ourGoalY = PITCH.y + PITCH.h / 2;
        const gdx = ourGoalX - carrier.x, gdy = ourGoalY - carrier.y;
        const glen = Math.hypot(gdx, gdy) || 1;
        const gx = carrier.x + (gdx / glen) * 46;
        const gy = carrier.y + (gdy / glen) * 46;
        this.goTo(me, gx, gy, plan);
        plan.sprint = myDist > 160;
        if (myDist < 42 && chance(this.rng, 0.35 * this.skill)) plan.action = 'slide';
      } else {
        // Goal-side cover: between the ball and our goal.
        const ourGoalX = me.team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
        const gx = ball.x + (ourGoalX - ball.x) * 0.35;
        const gy = ball.y + (PITCH.y + PITCH.h / 2 - ball.y) * 0.2;
        this.goTo(me, gx, gy, plan);
      }
      return plan;
    }

    // Loose ball: nearest chases it, the other spreads wide for the rebound.
    const nearestMate = this.nearestToBall(mates, ball);
    if (nearestMate === me) {
      const lead = 0.12; // meet the ball where it will be, not where it is
      this.goTo(me, ball.x + ball.vx * lead, ball.y + ball.vy * lead, plan);
      plan.sprint = myDist > 110;
    } else {
      const gx = ball.x + (goalX - ball.x) * 0.3;
      const gy = PITCH.y + PITCH.h * (me.number === 2 ? 0.3 : 0.7);
      this.goTo(me, gx, gy, plan);
    }
    return plan;
  }

  decideKeeper(me, ball, goalX, plan) {
    // Stand on the ball-goal line, a step off the line, tracking the ball.
    const goalY = PITCH.y + PITCH.h / 2;
    const dirX = goalX - me.x;
    const t = clamp((ball.x - goalX) / (PITCH.w * 0.6), -1, 1);
    const targetY = goalY + (ball.y - goalY) * 0.35;
    const targetX = goalX + (me.team === 'home' ? KEEPER.lineOffset : -KEEPER.lineOffset);
    const dx = targetX - me.x, dy = targetY - me.y;
    const len = Math.hypot(dx, dy);
    if (len > 6) {
      plan.mx = dx / len; plan.my = dy / len;
      plan.throttle = clamp(len / 80, 0.2, 1); // ease in, don't overshoot
    } else {
      plan.mx = 0; plan.my = 0;
      plan.throttle = 0;
    }
    plan.sprint = false;
    plan.action = null;
  }

  goTo(me, gx, gy, plan) {
    const dx = gx - me.x, dy = gy - me.y;
    const len = Math.hypot(dx, dy);
    if (len < 12) { plan.mx = 0; plan.my = 0; plan.throttle = 0; return; }
    plan.mx = dx / len; plan.my = dy / len;
    plan.tx = gx; plan.ty = gy;
    // Slow down as you arrive, so players settle on their spot instead of
    // overshooting it and ping-ponging around it at full speed.
    plan.throttle = clamp(len / 90, 0.25, 1);
  }

  nearestToBall(list, ball) {
    let best = null, bestD = 1e9;
    for (const p of list) {
      if (p.role === 'keeper') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }
}

// The keeper's dive: called when a shot is struck toward `goalX`.
// Returns the dive target and timing — the keeper only starts moving after
// its human reaction delay, and sometimes guesses the wrong side outright.
export function planKeeperDive(rng, skill, keeper, ball, goalX, goalY, shotSpeed) {
  const reaction = range(rng, KEEPER.reactionMin, KEEPER.reactionMax);
  // Where will the ball cross the goal line?
  const vx = ball.vx;
  let crossY = ball.y;
  if (Math.abs(vx) > 40) {
    const t = (goalX - ball.x) / vx;
    crossY = ball.y + ball.vy * t;
  }
  let diveY = crossY;
  if (chance(rng, KEEPER.guessWrong)) {
    // Wrong side entirely: dive away from the ball's crossing point.
    const gy = PITCH.y + PITCH.h / 2;
    diveY = gy + (gy - crossY) * 0.8 + range(rng, -40, 40);
  } else {
    diveY = crossY + range(rng, -26, 26) * (1.2 - skill * 0.4);
  }
  diveY = clamp(diveY, PITCH.y + PITCH.h / 2 - PITCH.goalMouth / 2 - 20, PITCH.y + PITCH.h / 2 + PITCH.goalMouth / 2 + 20);
  return { reaction, diveY, delay: reaction };
}
