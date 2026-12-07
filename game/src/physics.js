// GARUDA STREET CUP — physics.js
// One clear job: move bodies honestly. The ball is a free body with velocity,
// friction and bounce — it is NEVER snapped to a player's feet. Players have
// acceleration, deceleration and a turning radius that grows with speed, so
// nobody flips 180 degrees at full sprint.

import { PITCH, BALL, PLAYER } from './config.js';

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// The ball: position, velocity, spin (swerve) and a "height" for chip shots.
// Height is visual only — the ball's shadow shrinks as it rises — but a high
// ball still bounces off the posts the same way.
export class Ball {
  constructor(rng) {
    this.rng = rng;
    this.reset(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2);
  }

  reset(x, y) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.swerve = 0; // px/s^2 sideways curve, decays fast
    this.height = 0; // 0..1, visual arc on hard shots
    this.heightV = 0;
    this.lastTouch = null; // 'home' | 'away' | null — who touched it last
    this.spin = 0;
  }

  // One fixed step. Friction, swerve, wall and post bounces, goal-mouth gap.
  step(dt) {
    // Swerve curves the flight, then dies away.
    if (this.swerve !== 0) {
      const px = -this.vy, py = this.vx;
      const len = Math.hypot(px, py) || 1;
      this.vx += (px / len) * this.swerve * dt;
      this.vy += (py / len) * this.swerve * dt;
      this.swerve *= Math.pow(0.12, dt);
    }
    // Grass friction.
    const f = Math.exp(-BALL.friction * dt);
    this.vx *= f; this.vy *= f;
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > BALL.maxSpeed) {
      this.vx *= BALL.maxSpeed / speed;
      this.vy *= BALL.maxSpeed / speed;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Height arc on a hard shot.
    if (this.height > 0 || this.heightV > 0) {
      this.height += this.heightV * dt;
      this.heightV -= 2.6 * dt;
      if (this.height < 0) { this.height = 0; this.heightV = 0; }
    }
    this.spin += speed * dt * 0.02;

    // Walls: bounce everywhere except the goal mouths. Inside a mouth the
    // ball runs free into the net — the match's goal check fires first.
    const gy0 = PITCH.y + PITCH.h / 2 - PITCH.goalMouth / 2;
    const gy1 = PITCH.y + PITCH.h / 2 + PITCH.goalMouth / 2;
    const inMouth = this.y > gy0 && this.y < gy1;
    if (this.x - BALL.r < PITCH.x && !inMouth) {
      this.x = PITCH.x + BALL.r;
      this.vx = Math.abs(this.vx) * BALL.wallBounce;
    }
    if (this.x + BALL.r > PITCH.x + PITCH.w && !inMouth) {
      this.x = PITCH.x + PITCH.w - BALL.r;
      this.vx = -Math.abs(this.vx) * BALL.wallBounce;
    }
    if (this.y - BALL.r < PITCH.y) {
      this.y = PITCH.y + BALL.r;
      this.vy = Math.abs(this.vy) * BALL.wallBounce;
    }
    if (this.y + BALL.r > PITCH.y + PITCH.h) {
      this.y = PITCH.y + PITCH.h - BALL.r;
      this.vy = -Math.abs(this.vy) * BALL.wallBounce;
    }
    // Goal posts: small circles at the mouth corners — the ball pings off them.
    for (const px of [PITCH.x, PITCH.x + PITCH.w]) {
      for (const py of [gy0, gy1]) {
        const dx = this.x - px, dy = this.y - py;
        const d = Math.hypot(dx, dy);
        const min = BALL.r + 4;
        if (d > 0.01 && d < min) {
          const nx = dx / d, ny = dy / d;
          this.x = px + nx * min;
          this.y = py + ny * min;
          const dot = this.vx * nx + this.vy * ny;
          if (dot < 0) {
            this.vx -= 2 * dot * nx * BALL.postBounce;
            this.vy -= 2 * dot * ny * BALL.postBounce;
          }
        }
      }
    }
    // The net stops a goal ball so it settles inside the goal.
    const netBack = PITCH.goalDepth - 6;
    if (this.x < PITCH.x - netBack) { this.x = PITCH.x - netBack; this.vx = Math.abs(this.vx) * 0.2; }
    if (this.x > PITCH.x + PITCH.w + netBack) { this.x = PITCH.x + PITCH.w + netBack; this.vx = -Math.abs(this.vx) * 0.2; }
  }
}

// A player: a body with momentum. accel toward the wanted direction, a
// turning radius that grows with speed, and a visible lean + run phase.
export class PlayerBody {
  constructor(team, role, x, y) {
    this.team = team; // 'home' | 'away'
    this.role = role; // 'keeper' | 'out'
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.face = team === 'home' ? 0 : Math.PI; // facing angle
    this.speed = 0;
    this.runPhase = 0;
    this.lean = 0;
    this.stamina = PLAYER.staminaMax;
    this.slideT = 0; // >0 while sliding
    this.recoverT = 0; // >0 while down after a missed slide
    this.slideCd = 0;
    this.kickT = 0; // follow-through timer after a kick
    this.diveT = 0; // keeper dive timer
    this.diveDir = 0;
    this.touchCd = 0;
    this.number = 0;
  }

  get down() {
    return this.recoverT > 0;
  }

  get sliding() {
    return this.slideT > 0;
  }

  // Move toward (mx, my) at a fraction of top speed. Returns nothing; the
  // body integrates with accel/decel curves and a speed-based turn limit.
  moveToward(mx, my, throttle, sprinting, dt, paceMult) {
    if (this.down) { this.integrate(dt); return; }
    const top = PLAYER.topSpeed * paceMult * (sprinting ? PLAYER.sprintMult : 1);
    const wantX = mx * top * throttle;
    const wantY = my * top * throttle;
    // Turning radius grows with speed: at full sprint you cannot snap around.
    const curSpeed = Math.hypot(this.vx, this.vy);
    const turnLimit = PLAYER.accel * (1 - 0.55 * Math.min(1, curSpeed / (PLAYER.topSpeed * PLAYER.sprintMult)));
    let ax = wantX - this.vx;
    let ay = wantY - this.vy;
    const aLen = Math.hypot(ax, ay);
    const maxA = (throttle > 0.05 ? turnLimit : PLAYER.decel) * dt;
    if (aLen > maxA && aLen > 0.001) {
      ax = (ax / aLen) * maxA;
      ay = (ay / aLen) * maxA;
    }
    this.vx += ax;
    this.vy += ay;
    this.integrate(dt);
    // Facing follows velocity, eased — the body leans into the turn.
    const sp = Math.hypot(this.vx, this.vy);
    this.speed = sp;
    if (sp > 24) {
      const target = Math.atan2(this.vy, this.vx);
      let d = target - this.face;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.face += d * Math.min(1, dt * 14);
      this.lean = clamp(d * 2.2, -0.5, 0.5);
    } else {
      this.lean *= Math.pow(0.001, dt);
    }
    this.runPhase += sp * dt * 0.045;
  }

  integrate(dt) {
    // A player flat on the ground after a missed slide grinds to a stop.
    if (this.down) {
      const f = Math.exp(-3.2 * dt);
      this.vx *= f; this.vy *= f;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Stay inside the pitch. Keepers may step a little into their own goal.
    const xMin = this.role === 'keeper' ? PITCH.x - PITCH.goalDepth + 12 : PITCH.x + PLAYER.r;
    const xMax = this.role === 'keeper' ? PITCH.x + PITCH.w + PITCH.goalDepth - 12 : PITCH.x + PITCH.w - PLAYER.r;
    this.x = clamp(this.x, xMin, xMax);
    this.y = clamp(this.y, PITCH.y + PLAYER.r, PITCH.y + PITCH.h - PLAYER.r);
  }

  // Start a slide in the current facing direction.
  startSlide() {
    if (this.slideCd > 0 || this.down || this.sliding) return false;
    this.slideT = PLAYER.slideTime;
    this.slideCd = PLAYER.slideTime + PLAYER.slideRecover + PLAYER.slideCooldown;
    const sp = PLAYER.slideSpeed;
    this.vx = Math.cos(this.face) * sp;
    this.vy = Math.sin(this.face) * sp;
    return true;
  }

  tickTimers(dt) {
    if (this.slideT > 0) this.slideT -= dt;
    if (this.recoverT > 0) this.recoverT -= dt;
    if (this.slideCd > 0) this.slideCd -= dt;
    if (this.kickT > 0) this.kickT -= dt;
    if (this.diveT > 0) this.diveT -= dt;
    if (this.touchCd > 0) this.touchCd -= dt;
  }

  // Stamina: sprint drains, jogging refills. Returns whether sprint is on.
  updateStamina(wantsSprint, dt, staminaMult) {
    const sprinting = wantsSprint && this.stamina > 0;
    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - PLAYER.staminaDrain * dt);
    } else {
      this.stamina = Math.min(PLAYER.staminaMax, this.stamina + PLAYER.staminaRegen * staminaMult * dt);
    }
    return sprinting;
  }
}

// Push two overlapping players apart — no walking through each other.
export function separatePlayers(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = PLAYER.r * 2 - 2;
  if (d > 0.01 && d < min) {
    const push = (min - d) / 2;
    const nx = dx / d, ny = dy / d;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
  }
}
