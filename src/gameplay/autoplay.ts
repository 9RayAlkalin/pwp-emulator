import type { RuntimeNote } from './types';

// Draw order and time order differ. Only dispatch newly crossed notes and
// recheck notes whose animated line or Lua overlay delayed their hit sound.
export class AutoplayNotes {
  private next = 0;
  private readonly order: number[];
  private readonly waiting: number[] = [];
  private readonly ready: number[] = [];
  constructor(private readonly notes: readonly RuntimeNote[]) {
    this.order = notes.map((_, i) => i).sort((a, b) => notes[a].sect - notes[b].sect || a - b);
  }
  reset(before = -Infinity): void {
    let lo = 0, hi = this.order.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.notes[this.order[mid]].sect < before) lo = mid + 1;
      else hi = mid;
    }
    this.next = lo;
    this.waiting.length = this.ready.length = 0;
  }
  advance(time: number, eligible: (note: RuntimeNote) => boolean, hit: (note: RuntimeNote) => void): void {
    const waiting = this.waiting, ready = this.ready;
    ready.length = 0;
    let keep = 0;
    for (let i = 0; i < waiting.length; i++) {
      const id = waiting[i], note = this.notes[id];
      if (note.clicked) continue;
      if (note.sect < time && eligible(note)) ready.push(id);
      else waiting[keep++] = id;
    }
    waiting.length = keep;
    while (this.next < this.order.length) {
      const id = this.order[this.next], note = this.notes[id];
      if (!(note.sect < time)) break;
      this.next++;
      if (note.clicked) continue;
      if (eligible(note)) ready.push(id);
      else waiting.push(id);
    }
    if (ready.length > 1) ready.sort((a, b) => a - b);
    for (const id of ready) {
      const note = this.notes[id];
      hit(note);
      note.clicked = true;
    }
  }
}
