import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timeline } from '../src/timeline.js';
import { HAZARD_R, HEIGHT, PLAYER_R, PLAYER_SPEED, REWIND_MAX, STATE_SIZE, STEP, WIDTH, World, seeded } from '../src/world.js';

// A one-number "world" makes the timeline's behaviour easy to read.
const tape = (seconds = 1, rate = 10) => new Timeline({ stateSize: 1, seconds, rate });
const put = (timeline, value) => timeline.record((array, offset) => (array[offset] = value));
const back = (timeline, seconds) => {
  let seen;
  const more = timeline.rewind(seconds, (array, a, b, mix) => (seen = array[a] + (array[b] - array[a]) * mix));
  return { seen, more };
};
const near = (a, b, eps = 1e-4) => Math.abs(a - b) < eps;

test('rewinding replays values in reverse', () => {
  const t = tape();
  for (let v = 0; v < 6; v++) put(t, v);                 // 0..5 at 10 per second
  assert.ok(near(back(t, 0.1).seen, 4));
  assert.ok(near(back(t, 0.1).seen, 3));
  assert.ok(near(back(t, 0.2).seen, 1));
});

test('positions between snapshots are interpolated', () => {
  const t = tape();
  for (let v = 0; v < 6; v++) put(t, v * 10);
  assert.ok(near(back(t, 0.05).seen, 45));
  assert.ok(near(back(t, 0.12).seen, 33));
});

test('cannot rewind past the oldest snapshot', () => {
  const t = tape();
  for (let v = 0; v < 4; v++) put(t, v);
  const result = back(t, 99);
  assert.equal(result.seen, 0);
  assert.equal(result.more, false);
  assert.equal(t.available, 0);
});

test('when full, the oldest snapshot is overwritten and memory does not grow', () => {
  const t = tape(1, 10);                                  // room for 10
  const size = t.data.length;
  for (let v = 0; v < 25; v++) put(t, v);
  assert.equal(t.count, 10);
  assert.equal(t.data.length, size);
  assert.equal(back(t, 99).seen, 15, 'history now starts at 15');
});

test('resuming after a rewind discards the abandoned future', () => {
  const t = tape();
  for (let v = 0; v < 8; v++) put(t, v);
  back(t, 0.3);                                           // back to 4
  put(t, 100);                                            // a new timeline from here
  assert.ok(near(back(t, 0.1).seen, 4));
  assert.equal(t.count, 6, '0..4 and 100');
});

test('available history shrinks while rewinding and grows while recording', () => {
  const t = tape(2, 10);
  for (let v = 0; v < 11; v++) put(t, v);
  assert.ok(near(t.available, 1.0));
  back(t, 0.4);
  assert.ok(near(t.available, 0.6));
});

test('an empty timeline refuses to rewind', () => {
  assert.equal(tape().rewind(1, () => assert.fail('must not be called')), false);
});

test('world state round trips through a snapshot', () => {
  const world = new World(seeded(4));
  for (let i = 0; i < 300; i++) world.step({ x: 1, y: -1 });
  const buffer = new Float32Array(STATE_SIZE);
  world.write(buffer, 0);

  const copy = new World(seeded(99));
  copy.read(buffer, 0, 0, 0);
  assert.ok(near(copy.player.x, world.player.x, 1e-3));
  world.hazards.forEach((h, i) => {
    assert.ok(near(copy.hazards[i].x, h.x, 1e-3) && near(copy.hazards[i].vy, h.vy, 1e-3));
  });
});

test('rewinding the real world returns it to where it was', () => {
  const world = new World(seeded(7));
  const timeline = new Timeline({ stateSize: STATE_SIZE, seconds: 6, rate: 30 });
  const marks = [];
  for (let i = 0; i < 120 * 3; i++) {
    world.hit = false;                                    // ignore collisions: this test is about the recording
    world.step({ x: Math.sin(i / 40) > 0 ? 1 : -1, y: 0 });
    if (i % 4 === 0) timeline.record((a, o) => world.write(a, o));
    if (i === 116) marks.push({ x: world.player.x, hx: world.hazards[0].x, hy: world.hazards[0].y });
  }
  // Snapshots are taken every 4th step, so step 116 is snapshot 29 and the latest is 89. Go back 60.
  timeline.rewind(60 / 30, (a, x, y, m) => world.read(a, x, y, m));
  // Exact apart from Float32 rounding.
  assert.ok(near(world.player.x, marks[0].x, 1e-2));
  assert.ok(near(world.hazards[0].x, marks[0].hx, 1e-2) && near(world.hazards[0].y, marks[0].hy, 1e-2));
});

test('velocity is never blended to a standstill across a bounce', () => {
  const a = new World(seeded(1));
  const buffer = new Float32Array(STATE_SIZE * 2);
  a.hazards[0].vx = 120;
  a.write(buffer, 0);
  a.hazards[0].vx = -120;                                 // after a bounce
  a.write(buffer, STATE_SIZE);
  a.read(buffer, 0, STATE_SIZE, 0.5);
  assert.equal(a.hazards[0].vx, 120);
});

test('diagonal movement is no faster than straight', () => {
  const straight = new World(seeded(1));
  const diagonal = new World(seeded(1));
  straight.step({ x: 1, y: 0 });
  diagonal.step({ x: 1, y: 1 });
  const moved = (w) => Math.hypot(w.player.x - WIDTH / 2, w.player.y - HEIGHT / 2);
  assert.ok(near(moved(straight), PLAYER_SPEED * STEP, 1e-9));
  assert.ok(near(moved(diagonal), PLAYER_SPEED * STEP, 1e-9));
});

test('everything stays inside the arena', () => {
  const world = new World(seeded(3));
  for (let i = 0; i < 120 * 30; i++) {
    world.hit = false;
    world.step({ x: 1, y: 1 });
    assert.ok(world.player.x <= WIDTH - PLAYER_R && world.player.y <= HEIGHT - PLAYER_R);
    for (const h of world.hazards) {
      assert.ok(h.x >= HAZARD_R - 1e-6 && h.x <= WIDTH - HAZARD_R + 1e-6);
      assert.ok(h.y >= HAZARD_R - 1e-6 && h.y <= HEIGHT - HAZARD_R + 1e-6);
    }
  }
});

test('a hit freezes the world, and the meter refills only up to its cap', () => {
  const world = new World(seeded(2));
  assert.equal(world.touching(), false, 'never hit at the very start');
  world.hazards[0].x = world.player.x;
  world.hazards[0].y = world.player.y;
  world.hazards[0].vx = world.hazards[0].vy = 0;
  world.step({ x: 0, y: 0 });
  assert.equal(world.hit, true);
  const frozen = world.survived;
  world.step({ x: 1, y: 0 });
  assert.equal(world.survived, frozen);

  const calm = new World(seeded(2));
  calm.hazards.forEach((h) => { h.x = HAZARD_R; h.y = HAZARD_R; h.vx = h.vy = 0; });
  for (let i = 0; i < 120 * 30; i++) calm.step({ x: 0, y: 0 });
  assert.equal(calm.meter, REWIND_MAX);
});

test('the same seed builds the same world', () => {
  const a = new World(seeded(11));
  const b = new World(seeded(11));
  for (let i = 0; i < 500; i++) { a.step({ x: 0, y: 1 }); b.step({ x: 0, y: 1 }); }
  assert.deepEqual(a.hazards, b.hazards);
});
