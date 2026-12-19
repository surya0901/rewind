// A rolling recording of the recent past, for rewinding.
//
// The world's state is a fixed number of floats (positions, velocities, a
// timer). Snapshots are stored back to back in ONE Float32Array used as a
// ring buffer: when it is full, the newest snapshot overwrites the oldest.
// Memory use is fixed from the start, nothing is allocated while playing,
// and the recording always covers the most recent N seconds.
//
// Why record instead of running the physics backwards? Because physics is
// not reversible in practice. A ball that bounced off a wall and one that
// came from further away can be in the same place with the same velocity,
// and floating point error grows with every reversed step. A recording is
// exact by construction.

export class Timeline {
  constructor({ stateSize, seconds = 6, rate = 30 }) {
    this.stateSize = stateSize;
    this.rate = rate;                         // snapshots per second
    this.capacity = Math.ceil(seconds * rate);
    this.data = new Float32Array(this.capacity * stateSize);
    this.clear();
  }

  clear() {
    this.start = 0;       // slot holding the oldest snapshot
    this.count = 0;       // how many snapshots are stored
    this.cursor = 0;      // position while rewinding, in snapshots from the oldest. May be fractional.
    this.rewinding = false;
  }

  // Seconds of history that can still be rewound through.
  get available() {
    const position = this.rewinding ? this.cursor : this.count - 1;
    return Math.max(0, position) / this.rate;
  }

  #slot(index) {
    return ((this.start + index) % this.capacity) * this.stateSize;
  }

  // Append the current state. `write(array, offset)` fills stateSize floats.
  record(write) {
    if (this.rewinding) this.resume();
    if (this.count === this.capacity) {
      this.start = (this.start + 1) % this.capacity;   // drop the oldest
      this.count--;
    }
    write(this.data, this.#slot(this.count));
    this.count++;
  }

  // Step backwards by `seconds` and hand the state at that moment to
  // `read(array, offsetA, offsetB, mix)`. The cursor usually lands between
  // two snapshots, so the reader blends them: mix 0 is all A, 1 is all B.
  // Returns false once the oldest snapshot is reached.
  rewind(seconds, read) {
    if (this.count === 0) return false;
    if (!this.rewinding) {
      this.rewinding = true;
      this.cursor = this.count - 1;
    }
    this.cursor = Math.max(0, this.cursor - seconds * this.rate);
    const a = Math.floor(this.cursor);
    const b = Math.min(a + 1, this.count - 1);
    read(this.data, this.#slot(a), this.#slot(b), this.cursor - a);
    return this.cursor > 0;
  }

  // Stop rewinding and continue from the cursor. Everything after it is
  // discarded: that future did not happen any more.
  resume() {
    if (!this.rewinding) return;
    this.count = Math.floor(this.cursor) + 1;
    this.rewinding = false;
  }
}
