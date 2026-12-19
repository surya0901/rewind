import Phaser from 'phaser';
import { Timeline } from './timeline.js';
import { HAZARD_R, HEIGHT, PLAYER_R, REWIND_MAX, STATE_SIZE, STEP, WIDTH, World } from './world.js';

const BG = 0x14161a;
const INK = 0xece8de;
const RED = 0xe0665a;
const TEAL = 0x55b8a6;
const DIM = 0x3a3f47;
const RECORD_EVERY = 4;      // record one snapshot per 4 physics steps: 30 a second
const REWIND_SPEED = 1.6;    // time runs backwards a little faster than it ran forwards

class Play extends Phaser.Scene {
  create() {
    this.restart();
    this.gfx = this.add.graphics();
    const font = { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', color: '#ece8de' };
    this.time_text = this.add.text(20, 14, '', { ...font, fontSize: '22px' });
    this.best_text = this.add.text(WIDTH - 20, 18, '', { ...font, fontSize: '13px', color: '#8b9099' }).setOrigin(1, 0);
    this.note = this.add.text(WIDTH / 2, HEIGHT - 26, '', { ...font, fontSize: '13px', color: '#8b9099' }).setOrigin(0.5);
    this.banner = this.add.text(WIDTH / 2, HEIGHT / 2, '', { ...font, fontSize: '18px', align: 'center', lineSpacing: 8 }).setOrigin(0.5);

    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,R');
    this.best = 0;
  }

  restart() {
    this.world = new World();
    this.timeline = new Timeline({ stateSize: STATE_SIZE, seconds: 8, rate: 120 / RECORD_EVERY });
    this.carry = 0;
    this.steps = 0;
    this.rewinding = false;
    this.trail = [];          // recent player positions, for the ghost trail while rewinding
  }

  update(_time, delta) {
    const k = this.keys;
    const elapsed = Math.min(delta / 1000, 0.1);
    const world = this.world;

    if (Phaser.Input.Keyboard.JustDown(k.R)) this.restart();

    const wantsRewind = (k.SPACE.isDown || k.SHIFT.isDown) && world.meter > 0 && this.timeline.available > 0;

    if (wantsRewind) {
      this.rewinding = true;
      const amount = Math.min(elapsed * REWIND_SPEED, world.meter);
      world.meter -= amount;
      this.timeline.rewind(amount, (a, x, y, m) => world.read(a, x, y, m));
      this.trail.push({ x: world.player.x, y: world.player.y });
      if (this.trail.length > 24) this.trail.shift();
    } else {
      if (this.rewinding) {
        // Let go: carry on from here. The timeline drops the future that was undone.
        this.timeline.resume();
        this.rewinding = false;
        this.trail.length = 0;
        this.carry = 0;
      }
      const input = {
        x: (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0),
        y: (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0),
      };
      this.carry += elapsed;
      while (this.carry >= STEP) {
        this.carry -= STEP;
        if (world.hit) break;
        world.step(input);
        if (++this.steps % RECORD_EVERY === 0) this.timeline.record((a, o) => world.write(a, o));
      }
    }

    this.best = Math.max(this.best, world.survived);
    this.draw();
  }

  draw() {
    const { world } = this;
    const g = this.gfx.clear();

    g.lineStyle(2, DIM).strokeRect(1, 1, WIDTH - 2, HEIGHT - 2);

    for (const [i, p] of this.trail.entries()) {
      g.fillStyle(TEAL, (i / this.trail.length) * 0.35).fillCircle(p.x, p.y, PLAYER_R);
    }
    for (const h of world.hazards) g.fillStyle(RED).fillCircle(h.x, h.y, HAZARD_R);
    g.fillStyle(world.hit ? RED : this.rewinding ? TEAL : INK).fillCircle(world.player.x, world.player.y, PLAYER_R);

    // Rewind meter along the bottom edge.
    const full = WIDTH - 40;
    g.fillStyle(DIM).fillRect(20, HEIGHT - 10, full, 4);
    g.fillStyle(TEAL).fillRect(20, HEIGHT - 10, full * (world.meter / REWIND_MAX), 4);

    this.time_text.setText(`${world.survived.toFixed(1)}s`);
    this.best_text.setText(`best ${this.best.toFixed(1)}s`);
    this.note.setText(this.rewinding ? '<< rewinding' : 'WASD or arrows to move   hold space to rewind   R restarts');
    this.banner.setText(
      world.hit
        ? world.meter > 0.05 ? 'Hit.\nHold space to take it back.' : 'Hit, and out of rewind.\nPress R to start again.'
        : '',
    );
  }
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: BG,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [Play],
});

if (import.meta.env.DEV) window.__rewind = game;
