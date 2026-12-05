import { expect, it } from 'vitest';
import { AutoplayNotes } from '../../src/gameplay/autoplay';
import type { RuntimeNote } from '../../src/gameplay/types';

function note(sect: number): RuntimeNote {
  return { sect, secht: 0, hold_end_time: sect, type: 1, is_hold: false, is_above: true, clicked: false,
    time: sect, holdTime: 0, positionX: 0, speed: 1, master: { get_state: () => [] } };
}

it('plays crossed notes once, preserving global draw order and deferred visibility', () => {
  const notes = [note(2), note(1), note(2), note(3)];
  const audio = new AutoplayNotes(notes), hits: number[] = [];
  let show = false;
  const advance = (time: number) => audio.advance(time, n => n !== notes[1] || show, n => hits.push(notes.indexOf(n)));
  advance(2); expect(hits).toEqual([]);
  advance(2.5); expect(hits).toEqual([0, 2]);
  show = true;
  advance(0); expect(hits).toEqual([0, 2]);
  advance(4); advance(4); expect(hits).toEqual([0, 2, 1, 3]);
  notes.forEach(n => n.clicked = n.sect < 2);
  audio.reset(2);
  advance(2); expect(hits).toHaveLength(4);
  advance(2.1); expect(hits).toEqual([0, 2, 1, 3, 0, 2]);
});
