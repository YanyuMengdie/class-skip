import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LearningMap } from './LearningMap';
import { valleyStops } from './ValleyTrail';
import { groupConcepts } from './segments';
import type { LearningRoute } from './model';

const route: LearningRoute = {
  question: 'What shapes the result?',
  layout: 'parallel',
  nodes: Array.from({ length: 10 }, (_, i) => ({
    id: 'n' + i, title: 'Idea ' + i, summary: 'Description ' + i, question: 'Question ' + i + '?',
    sources: [{ docId: i < 4 ? 'doc1' : 'doc2', label: 'Source ' + i, page: i + 1 }],
    landmark: i === 0 ? 'What changed?' : i === 4 ? 'Why?' : i === 8 ? 'What next?' : undefined,
    parentId: i % 2 ? 'n' + (i - 1) : undefined,
  })),
};

describe('valley map', () => {
  it('uses the thematic boundaries, including the branches, and ignores the pace of reading', () => {
    const stops = valleyStops(route);
    expect(stops.map(s => s.label)).toEqual(['What changed?', 'Why?', 'What next?']);
    expect(stops.map(s => s.nodes.length)).toEqual([4, 4, 2]);
    for (const count of [2, 5]) {
      const html = renderToStaticMarkup(<LearningMap route={route} language="en" initialId="n8"
        segments={groupConcepts(route, count, true)}
        position={{ mainId: 'n3', coveredIds: ['n0', 'n3'], detourId: 'n9' }} />);
      expect(html).toMatch(/data-place="hut"[^>]+aria-current="step"/);
      expect(html).toContain('What next?');
      expect(html).toContain('Question 3?');
      expect(html).toContain('Follow-up');
      expect(html).toContain('Source 3');
      expect(html).toContain('Parallel perspectives');
      expect(html.match(/class="lm-cat"/g)).toHaveLength(1);
    }
  });

  it('keeps every grounded concept accessible if signposts are missing, repeated or excessive', () => {
    for (const labels of [[], ['A','A'], ['A','B','C','D','E'], ['','B','C']]) {
      const nodes = route.nodes.map((n,i) => ({ ...n, landmark: labels[i/2] }));
      const stops = valleyStops({ ...route, nodes });
      expect(stops).toHaveLength(4);
      expect(stops.flatMap(s => s.nodes)).toEqual(nodes);
      for (const s of stops) {
        expect(s.nodes.every(n => !n.parentId || s.nodes.some(p => p.id === n.parentId))).toBe(true);
      }
    }
  });

  it('never marks a guess as taught for an unmatched citation or an unstarted short map', () => {
    const short = { ...route, nodes: route.nodes.slice(0, 2) };
    const html = renderToStaticMarkup(<LearningMap route={short} position={{
      coveredIds: [], mainLabel: 'Unmapped · P19', detourLabel: 'Aside · P8'
    }} />);
    expect(html).not.toContain('aria-current="step"');
    expect(html).not.toContain('class="lm-cat"');
    expect(html).toContain('Unmapped · P19');
    expect(html).toContain('Aside · P8');
    expect(valleyStops(short)).toHaveLength(1);
    const fresh = renderToStaticMarkup(<LearningMap route={short} position={{ coveredIds: [] }} />);
    expect(fresh).not.toContain('aria-current="step"');
    expect(fresh).toContain('class="lm-cat"');
  });
});
