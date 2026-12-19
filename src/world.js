// The game world: one player dodging bouncing hazards. No Phaser in here.
// State can be written to and read from a flat array of floats, which is
// what lets Timeline record it cheaply.

export const WIDTH = 720;
export const HEIGHT = 480;
export const STEP = 1 / 120;
export const PLAYER_R = 11;
export const HAZARD_R = 13;
export const PLAYER_SPEED = 260;
export const HAZARDS = 7;
export const REWIND_MAX = 4;        // seconds of rewind the meter holds
export const REWIND_REFILL = 0.25;  // seconds of rewind earned per second played

// player x, y  +  4 per hazard  +  survived time  +  rewind meter
export const STATE_SIZE = 2 + HAZARDS * 4 + 2;

export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  constructor(rand = Math.random) {
    this.player = { x: WIDTH / 2, y: HEIGHT / 2 };
    this.hazards = Array.from({ length: HAZARDS }, (_, i) => {
      // Start hazards around the edge, each heading in its own direction, so
      // the player is never hit in the first instant.
      const angle = rand() * Math.PI * 2;
      const speed = 110 + rand() * 90 + i * 8;
      const edge = i % 4;
      return {
        x: edge === 0 ? HAZARD_R : edge === 1 ? WIDTH - HAZARD_R : HAZARD_R + rand() * (WIDTH - 2 * HAZARD_R),
        y: edge === 2 ? HAZARD_R : edge === 3 ? HEIGHT - HAZARD_R : HAZARD_R + rand() * (HEIGHT - 2 * HAZARD_R),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
      };
    });
    this.survived = 0;
    this.meter = REWIND_MAX / 2;
    this.hit = false;
  }

  // input: { x, y } each -1, 0 or 1.
  step(input) {
    if (this.hit) return;
    const { player } = this;

    // Without normalising, moving diagonally would be 41% faster than moving straight.
    const length = Math.hypot(input.x, input.y) || 1;
    player.x += (input.x / length) * PLAYER_SPEED * STEP;
    player.y += (input.y / length) * PLAYER_SPEED * STEP;
    player.x = Math.min(WIDTH - PLAYER_R, Math.max(PLAYER_R, player.x));
    player.y = Math.min(HEIGHT - PLAYER_R, Math.max(PLAYER_R, player.y));

    for (const h of this.hazards) {
      h.x += h.vx * STEP;
      h.y += h.vy * STEP;
      // Reflect off the walls, putting the ball back inside by the overshoot.
      if (h.x < HAZARD_R) { h.x = 2 * HAZARD_R - h.x; h.vx = -h.vx; }
      if (h.x > WIDTH - HAZARD_R) { h.x = 2 * (WIDTH - HAZARD_R) - h.x; h.vx = -h.vx; }
      if (h.y < HAZARD_R) { h.y = 2 * HAZARD_R - h.y; h.vy = -h.vy; }
      if (h.y > HEIGHT - HAZARD_R) { h.y = 2 * (HEIGHT - HAZARD_R) - h.y; h.vy = -h.vy; }
    }

    this.survived += STEP;
    this.meter = Math.min(REWIND_MAX, this.meter + REWIND_REFILL * STEP);
    this.hit = this.touching();
  }

  touching() {
    const reach = PLAYER_R + HAZARD_R;
    return this.hazards.some((h) => (h.x - this.player.x) ** 2 + (h.y - this.player.y) ** 2 < reach * reach);
  }

  write(array, offset) {
    let i = offset;
    array[i++] = this.player.x;
    array[i++] = this.player.y;
    for (const h of this.hazards) {
      array[i++] = h.x;
      array[i++] = h.y;
      array[i++] = h.vx;
      array[i++] = h.vy;
    }
    array[i++] = this.survived;
    array[i++] = this.meter;
  }

  // Restore from a blend of two snapshots.
  read(array, a, b, mix) {
    const at = (k) => array[a + k] + (array[b + k] - array[a + k]) * mix;
    let k = 0;
    this.player.x = at(k++);
    this.player.y = at(k++);
    for (const h of this.hazards) {
      h.x = at(k++);
      h.y = at(k++);
      // Velocities are NOT blended. Between two snapshots a ball may have
      // bounced, and halfway between +120 and -120 is 0: a ball that would
      // then sit still. Take the earlier snapshot's velocity as it is.
      h.vx = array[a + k++];
      h.vy = array[a + k++];
    }
    this.survived = at(k++);
    k++; // the meter is spent by rewinding, not restored by it
    this.hit = false;
  }
}
