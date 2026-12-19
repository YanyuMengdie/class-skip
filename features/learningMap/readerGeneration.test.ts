import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enrichLectureMap, generateContinuousLectureTurn, generateSkimReadingRoute } from '@/services/geminiService';
import { readingAstraFormat } from '@/server/readingAstra';
import { validateSkimReadingRoute } from '@/features/reader/skim/recordDeck';
import { readerRoute, readingMapContext, readingTrace } from './readerMap';
import type { SkimReadingRoute } from '@/types';

const { generate } = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock('@/services/readingAstraClient', () => ({ generateReadingContent: generate }));
beforeEach(() => generate.mockReset());
const respond = (result: unknown) => generate.mockResolvedValueOnce({ text: JSON.stringify(result) });
const request = () => generate.mock.calls[0][0];
const lecture = { contentType: 'lecture' as const, docType: 'STEM' as const, pageStart: 7, pageEnd: 9 };
const header = { mapQuestion: 'Why does one treatment have different effects?', mapLayout: 'parallel' as const };
const first = { title: 'Module 1', mapTitle: 'Different doses', relation: 'Varying the dose', summary: 'Dose affects the response.', pageStart: 7, pageEnd: 8 };
const part = { ...first, title: 'Trial', mapTitle: 'Low doses', relation: 'Measuring a baseline' };
const second = { title: 'Module 2', mapTitle: 'Different ages', relation: 'Varying patient age', summary: 'The response changes with age.', pageStart: 9, pageEnd: 9 };
const legacy: SkimReadingRoute = {
  id: 'saved-route', title: 'Treatment', version: 1, kind: 'lecture', generatedAt: 1,
  sourceLabel: 'private filename',
  nodes: [
    { id: 'm1', kind: 'module', index: 1, title: first.title, summary: 'Saved description', pageStart: 7, pageEnd: 8,
      children: [{ id: 'p1', kind: 'part', index: 1, title: part.title, pageStart: 7, pageEnd: 8 }] },
    { id: 'm2', kind: 'module', index: 2, title: second.title, pageStart: 9, pageEnd: 9 },
  ],
};

describe('lecture route generation', () => {
  it('adds the question, layout and links without replacing the original route or relabeling PDF pages', async () => {
    respond({ ...header, nodes: [{ ...first, id: 'remote', index: 4, children: [part] }, second] });
    const route = await generateSkimReadingRoute('source', { ...lecture, strictPageRanges: true, pageIndexedText: '第 7 页' });
    expect(generate).toHaveBeenCalledOnce();
    expect(route).toMatchObject({ ...header, nodes: [
      { ...first, id: 'route-lecture-1', index: 1, children: [{ ...part, id: 'route-lecture-1-part-1' }] },
      { ...second, id: 'route-lecture-2' },
    ] });
    expect(validateSkimReadingRoute(route!, 7, 9).valid).toBe(true);
    expect(JSON.stringify(request().contents)).toContain('附件第 1 页对应应用内第 7 页');
    const schema = request().config.responseSchema;
    expect(schema.required).toContain('mapQuestion');
    expect(schema.properties.nodes.items.properties.children.items.required).toContain('relation');
    expect(() => readingAstraFormat(schema)).not.toThrow();
  });

  it('drops a malformed map header, unsupported pages and invalid branches while preserving reader titles', async () => {
    respond({ mapQuestion: 'Lecture', mapLayout: 'unknown', nodes: [
      { ...first, pageStart: 2, mapParentIndex: 1 }, { ...second, mapParentIndex: 1 }, { ...second, mapParentIndex: 2 },
    ] });
    const route = await generateSkimReadingRoute('source', { ...lecture, sourcePageStart: 1 });
    expect(JSON.stringify(request().contents)).toContain('附件第 1 页对应应用内第 1 页');
    expect(route?.mapQuestion).toBeUndefined();
    expect(route?.mapLayout).toBeUndefined();
    expect(route?.nodes[0].title).toBe(first.title);
    expect(route?.nodes[0].pageStart).toBeUndefined();
    expect(route?.nodes.map(node => node.mapParentIndex)).toEqual([undefined, 1, undefined]);
  });

  it.each(['paper', 'article'] as const)('leaves the %s route protocol alone', async contentType => {
    respond({ ...header, nodes: [first] });
    const route = await generateSkimReadingRoute('source', { ...lecture, contentType });
    expect(JSON.stringify(request())).not.toContain('mapQuestion');
    expect(route?.mapQuestion).toBeUndefined();
    expect(route?.nodes[0].mapTitle).toBeUndefined();
  });
});

describe('saved lecture upgrades', () => {
  const nodes = [{ ...second, id: 'm2' }, { ...part, id: 'p1' }, { ...first, id: 'm1', title: 'Changed', pageStart: 999 }];
  it('sends the saved outline only and applies labels by exact ID without changing records or their original descriptions', async () => {
    const original = structuredClone(legacy);
    respond({ ...header, nodes });
    const route = await enrichLectureMap(legacy, 'zh');
    expect(generate).toHaveBeenCalledOnce();
    expect(generate.mock.calls[0][1]).toMatchObject({ outputLanguage: 'zh-CN' });
    expect(request().contents).toContain('Saved description');
    expect(request().contents).toContain('Trial');
    expect(request().contents).not.toContain('private filename');
    expect(request().contents).not.toContain('pageStart');
    expect(() => readingAstraFormat(request().config.responseSchema)).not.toThrow();
    expect(legacy).toEqual(original);
    expect(route).toMatchObject(original);
    expect(route.nodes[0].mapSummary).toBe(first.summary);
    expect(route.nodes[0].children?.[0].mapTitle).toBe(part.mapTitle);
    expect(route.nodes[1].relation).toBe(second.relation);
  });
  it('rejects missing, unexpected or repeated record IDs without retrying', async () => {
    for (const bad of [nodes.slice(1), [...nodes, nodes[0]], [...nodes, { ...first, id: 'alien' }]]) {
      respond({ ...header, nodes: bad });
      await expect(enrichLectureMap(legacy, 'en')).rejects.toThrow('did not match');
    }
    expect(generate).toHaveBeenCalledTimes(3);
  });
});

describe('lecture position in the existing explanation response', () => {
  const route = readerRoute(legacy, null, 'en', '');
  const input = {
    docContent: 'source', history: [], newMessage: 'Continue', docType: 'STEM' as const,
    depth: 'normal' as const, pageStart: 7, pageEnd: 9,
    mapContext: readingMapContext(route, readingTrace(route, []), 'resume'),
  };
  const mapTurn = { kind: 'main', topic: first.mapTitle, page: 7, nodeId: 'm1' };
  const body = {
    responseKind: 'explanation', messageMarkdown: 'Dose affects the response.', mapTurn,
    spineItems: [{ id: 's1', titleZh: '剂量', kind: 'concept', summary: first.summary, pageRefs: [7, 8] }],
    coveredSpineItemIds: ['s1'], deferredSpineItemIds: [], pageRefs: [7, 9],
  };
  it('tracks an actual explanation in one request, using the supplied context', async () => {
    respond(body);
    expect((await generateContinuousLectureTurn(input)).mapTurn).toEqual(mapTurn);
    expect(generate).toHaveBeenCalledOnce();
    expect(request().contents.at(-1).parts[0].text).toContain(input.mapContext.text);
    expect(request().config.responseSchema.properties.mapTurn).toBeDefined();
    expect(() => readingAstraFormat(request().config.responseSchema)).not.toThrow();
  });
  it.each([8, 9])('drops page %s unless both cited and taught', async page => {
    respond({ ...body, mapTurn: { ...mapTurn, page } });
    expect((await generateContinuousLectureTurn(input)).mapTurn).toEqual({ kind: 'main', topic: first.mapTitle });
    expect(generate).toHaveBeenCalledOnce();
  });
  it('does not count a deferred topic as taught during a follow-up', async () => {
    respond({
      ...body,
      mapTurn: { kind: 'detour', topic: 'Dose response', page: 9, nodeId: 'm2' },
      spineItems: [...body.spineItems, { ...body.spineItems[0], id: 's2', pageRefs: [9] }],
      deferredSpineItemIds: ['s2'],
    });
    const draft = await generateContinuousLectureTurn({ ...input, depth: 'simple' });
    expect(draft.mapTurn).toEqual({ kind: 'detour', topic: 'Dose response' });
    expect(generate).toHaveBeenCalledOnce();
  });
  it('ignores a node from another page and keeps term questions on a detour', async () => {
    respond({ ...body, mapTurn: { ...mapTurn, nodeId: 'm2' } });
    const result = await generateContinuousLectureTurn({ ...input, termTeaching: 'followup' });
    expect(result.mapTurn).toEqual({ kind: 'detour', topic: first.mapTitle, page: 7 });
  });
  it('does not track a transition or knowledge check and accepts older explanations without retries', async () => {
    const transition = { ...body, responseKind: 'transition', spineItems: [], coveredSpineItemIds: [], pageRefs: [] };
    respond(transition);
    expect((await generateContinuousLectureTurn({ ...input, turnIntent: 'knowledge-extraction-feedback' })).mapTurn).toBeUndefined();
    expect(request().config.responseSchema.properties.mapTurn).toBeUndefined();
    respond(transition);
    expect((await generateContinuousLectureTurn(input)).mapTurn).toBeUndefined();
    respond({ ...body, mapTurn: undefined });
    expect((await generateContinuousLectureTurn(input)).mapTurn).toBeUndefined();
    expect(generate).toHaveBeenCalledTimes(3);
  });
});
