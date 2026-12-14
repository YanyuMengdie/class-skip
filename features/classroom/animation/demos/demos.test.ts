import {describe, expect, it} from 'vitest';
import {captionAt, demos} from './index';
import type {DemoId} from '../types';

describe('classroom demo scripts', () => {
  for (const id of Object.keys(demos) as DemoId[]) {
    it(id + ' pairs every scene with a timed cue and a second explanation', () => {
      expect(demos[id].steps).toHaveLength(5);
      demos[id].steps.forEach((step, i) => {
        expect(step.cue?.[0]).toBeGreaterThan(0);
        expect(step.cue?.[0]).toBeLessThan(1);
        expect(step.cue?.[1]).toBeTruthy();
        expect(captionAt(id, i, 1)).toBe(step);
        for (const t of [0, 1]) {
          const s = captionAt(id, i, t);
          expect(s.look && s.plain && s.explain).toBeTruthy();
          expect(s.alternate?.plain && s.alternate?.explain).toBeTruthy();
          expect(s.alternate?.plain).not.toEqual(s.plain);
        }
      });
    });
  }

  it('withholds the answer in both versions while the learner predicts, including on rewind', () => {
    const before = captionAt('psych', 3, .65);
    const after = captionAt('psych', 3, .66);
    expect(after.explain).toContain('错误信念');
    expect(after.alternate?.explain).toContain('错误信念');
    expect([before.explain, before.plain, before.alternate?.plain, before.alternate?.explain].join(''))
      .not.toMatch(/错误信念|盒子/);
    expect(captionAt('psych', 3, 0)).toEqual(before);
  });
});
