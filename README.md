# Rewind

**[Live demo](https://surya0901.github.io/rewind/)**

A small dodge game with one twist: hold space and time runs backwards. Get hit, rewind a second, and try a different way.

![The player mid rewind, with a fading trail showing the path being undone](docs/rewinding.png)

```
npm install
npm run dev
npm test
```

WASD or arrow keys move. Hold space (or shift) to rewind. R restarts. The bar along the bottom is how much rewind you have left. It drains while you rewind and refills slowly while you play.

Based on the [Codédex time travel tutorial](https://www.codedex.io/projects/add-time-travel-to-games-with-phaser) for Phaser 3. The tutorial stores recent positions in an array. This version records the whole world into a fixed block of memory, and both the recorder and the game are plain modules with no Phaser in them.

## How the rewind works

**Record, do not reverse.** It is tempting to rewind by running the physics backwards. That does not work. A ball that just bounced off a wall and a ball that came from further away can have the same position and velocity, so the past cannot be recovered from the present, and rounding error grows with every reversed step. Recording snapshots is exact by construction.

**A ring buffer in one typed array.** The world is 32 numbers: player position, position and velocity for seven hazards, time survived and the rewind meter. [`src/timeline.js`](src/timeline.js) stores 30 snapshots a second for the last 8 seconds, back to back in a single `Float32Array` of 7,680 floats. When it fills up, the newest snapshot overwrites the oldest. Memory is fixed from the first frame and nothing is allocated during play.

**Interpolation.** Snapshots are 1/30 of a second apart but the screen redraws 60 or more times a second, so the rewind position usually falls between two snapshots. Positions are blended between them, which is why rewinding looks smooth and not like a slideshow.

**Velocities are not blended.** If a ball bounced between two snapshots, its velocity is +120 in one and -120 in the other. The average is 0, a ball that would hang in the air when play resumes. The earlier snapshot's velocity is used as it is, and a test pins that down.

**Letting go branches the timeline.** When you release space, everything recorded after that point is thrown away, because that future no longer happened. Recording continues from where you are.

## The game underneath

[`src/world.js`](src/world.js) is a fixed-step simulation that takes its random source as a parameter. Details worth knowing:

- Diagonal movement is normalised. Without that, holding two keys moves 41 percent faster than holding one.
- Hazards that cross a wall are put back inside by the amount they overshot, so they do not lose distance or get stuck in the wall.
- A hit freezes the world instead of ending the game, so there is something to rewind out of.

## Tests

Fourteen tests, none needing a browser. The timeline is tested with a one-number "world", which makes the cases easy to read: replay in reverse, interpolation, the oldest-snapshot limit, overwrite when full, and discarding the future on resume. The world tests cover snapshot round trips, rewinding the real simulation back to a known position, the velocity case above, arena bounds, and that a seed reproduces the same world.

The Phaser scene was then driven in a real browser: move right, rewind, confirm the player is back at the start, force a collision, rewind out of it.
