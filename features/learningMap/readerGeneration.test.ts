import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enrichLectureMap, generateContinuousLectureTurn, generateLectureConceptMap, generateSkimReadingRoute } from '@/services/geminiService';
import { readingAstraFormat, requestReadingAstra } from '@/server/readingAstra';
import { validateSkimReadingRoute } from '@/features/reader/skim/recordDeck';
import { readerRoute, readingMapContext, readingTrace } from './readerMap';
import { lectureConceptSchema, readLectureConceptMap } from './readerGeneration';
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
    expect(JSON.stringify(request())).not.toContain('conceptMap');
    expect(route?.mapQuestion).toBeUndefined();
    expect(route?.nodes[0].mapTitle).toBeUndefined();
  });
});

describe('knowledge points from the lecture source', () => {
  const scope = { pageStart: 7, pageEnd: 9, sourcePageStart: 7 };
  const pdf = 'data:application/pdf;base64,cGRm';
  const rate = {
    title: 'Initial rate', subtitle: 'v₀', question: 'Why measure the first moments?',
    summary: 'At first the substrate is still plentiful.', relation: 'Measuring speed',
    icon: 'time', illustration: ['Observe the product', 'Find the initial slope'], pageStart: 7, pageEnd: 7,
  };
  const assay = {
    title: 'Colorimetric assay', question: 'How does color tell us the speed?',
    summary: 'A product absorbs light, so changes in its absorbance track the reaction.', relation: 'A measurement method',
    icon: 'vial', illustration: ['Product forms', 'Absorbance changes', 'Estimate the rate'], pageStart: 7, pageEnd: 7,
  };
  const plateau = {
    title: 'Saturation', question: 'Why does the curve flatten?',
    summary: 'Nearly all active sites are busy.', relation: 'Increasing the substrate',
    icon: 'curve', illustration: ['More substrate', 'Sites fill', 'The rate levels off'], pageStart: 8, pageEnd: 9,
  };
  const graph = {
    question: 'What limits the speed of this reaction?', layout: 'sequence',
    nodes: [{ ...rate, id: 'm1', landmark: 'Measure speed', branches: [assay] }, { ...plateau, branches: [] }],
  };
  it('generates concepts and the original module records in one call with separate identities and counts', async () => {
    respond({ ...header, nodes: [first, second], conceptMap: graph });
    const result = await generateSkimReadingRoute(pdf, { ...lecture, ...scope, moduleCount: 2, strictPageRanges: true });
    expect(generate).toHaveBeenCalledOnce();
    expect(validateSkimReadingRoute(result!, 7, 9).valid).toBe(true);
    expect(result?.nodes).toHaveLength(2);
    const map = result!.conceptMap!;
    expect(map.question).toBe(graph.question);
    expect(map.nodes).toHaveLength(3);
    const [main, side, last] = map.nodes;
    expect(main.landmark).toBe('Measure speed');
    expect(side.landmark).toBeUndefined();
    expect(main.id).toMatch(/^concept-7-/);
    expect(main).toMatchObject({ title: rate.title, subtitle: 'v₀', question: rate.question, icon: 'time', illustration: rate.illustration });
    expect(side).toMatchObject({ title: assay.title, parentId: main.id, relation: assay.relation, sources: [{ page: 7, end: 7 }] });
    expect(last).toMatchObject({ sources: [{ page: 8, end: 9 }] });
    expect(last.parentId).toBeUndefined();
    expect(new Set(map.nodes.map(node => node.id)).size).toBe(3);
    expect(request().config.responseSchema.required).toContain('conceptMap');
    expect(request().config.responseSchema.properties.conceptMap.properties.nodes.items.properties.pageStart)
      .toMatchObject({ minimum: 7, maximum: 9 });
    const wire = readingAstraFormat(request().config.responseSchema).schema;
    expect(JSON.stringify(wire)).not.toMatch(/"(minItems|maxItems)"/);
    expect(JSON.stringify(wire)).not.toContain('"icon":{"type":"string","enum"');
    expect(JSON.stringify(request().contents)).toContain('分段数不决定知识点数');
    expect(JSON.stringify(request().contents)).toContain('cGRm');
    expect(JSON.stringify(request().contents)).toContain('n + 6');
  });

  it('upgrades from the actual PDF without leaking any stored route or depending on the number of modules', async () => {
    const original = structuredClone(legacy);
    respond(graph);
    respond({ ...graph, nodes: [{ ...assay, branches: [rate] }, plateau] });
    const firstMap = await generateLectureConceptMap(pdf, legacy, 'en');
    const secondMap = await generateLectureConceptMap(pdf, { ...legacy, moduleCount: 7 }, 'en');
    expect(legacy).toEqual(original);
    expect(firstMap.nodes[0].id).toBe(secondMap.nodes[1].id);
    expect(firstMap.nodes[1].id).toBe(secondMap.nodes[0].id);
    expect(firstMap.nodes[2].sources[0].label).toBe('Pages 8–9');
    expect(generate.mock.calls[0]).toEqual(generate.mock.calls[1]);
    expect(generate.mock.calls[0][1]).toEqual({ outputLanguage: 'en' });
    expect(request().contents[0].parts[0].inlineData.data).toBe('cGRm');
    expect(JSON.stringify(request())).not.toContain('Saved description');
    expect(JSON.stringify(request())).not.toContain('private filename');
    expect(request().config.systemInstruction).toContain('附件第 1 页对应应用内第 1 页');
    expect(request().config.systemInstruction).toContain('第 7–9 页');
    expect(() => readingAstraFormat(request().config.responseSchema)).not.toThrow();
  });

  it('keeps the PDF and JSON contract when Gemini rejects a section plan or a standalone map', async () => {
    respond({ ...header, nodes: [first, second], conceptMap: graph });
    await generateSkimReadingRoute(pdf, { ...lecture, ...scope, moduleCount: 2, strictPageRanges: true });
    const { contents, config } = request();
    for (const schema of [config.responseSchema, lectureConceptSchema(scope)]) {
      const text = JSON.stringify(schema === config.responseSchema ? { ...header, nodes: [first, second], conceptMap: graph } : graph);
      const fetcher = vi.fn()
        .mockResolvedValueOnce(Response.json({ error: { status: 'INVALID_ARGUMENT' } }, { status: 400 }))
        .mockResolvedValueOnce(Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }));
      const result = await requestReadingAstra('test', {
        instructions: 'Return the requested map.', messages: contents, schema, maxOutputTokens: 16384,
      }, { fetch: fetcher });
      expect(result.text).toBe(text);
      expect(fetcher).toHaveBeenCalledTimes(2);
      const [[url, original], [retryUrl, retry]] = fetcher.mock.calls;
      expect(retryUrl).toBe(url);
      expect(original.signal).toBe(retry.signal);
      const initial = JSON.parse(original.body);
      const compatibility = JSON.parse(retry.body);
      expect(initial.contents[0].parts[0].inlineData.data).toBe('cGRm');
      expect(compatibility.contents).toEqual(initial.contents);
      const { responseJsonSchema, ...generationConfig } = initial.generationConfig;
      expect(compatibility.generationConfig).toEqual(generationConfig);
      expect(generationConfig.responseMimeType).toBe('application/json');
      expect(compatibility.systemInstruction.parts[0].text).toContain(JSON.stringify(responseJsonSchema));
    }
  });

  it('bounds retries and never replays other failures, unrelated requests or cancelled maps', async () => {
    const raw = {
      instructions: 'Return the requested map.', messages: [{ role: 'user', parts: [{ text: 'Page 7' }] }],
      schema: lectureConceptSchema(scope), maxOutputTokens: 8192,
    };
    for (const [status, reason, map, attempts] of [
      [400, 'INVALID_ARGUMENT', true, 2], [400, 'FAILED_PRECONDITION', true, 1],
      [429, 'RESOURCE_EXHAUSTED', true, 1], [503, 'UNAVAILABLE', true, 1],
      [400, 'INVALID_ARGUMENT', false, 1],
    ] as const) {
      const fetcher = vi.fn(async () => Response.json({ error: { status: reason } }, { status }));
      await expect(requestReadingAstra('test', { ...raw, schema: map ? raw.schema : undefined }, { fetch: fetcher }))
        .rejects.toMatchObject({ diagnostics: { upstreamStatus: status, providerStatus: reason } });
      expect(fetcher).toHaveBeenCalledTimes(attempts);
    }
    const controller = new AbortController();
    const fetcher = vi.fn(async () => {
      controller.abort();
      return Response.json({ error: { status: 'INVALID_ARGUMENT' } }, { status: 400 });
    });
    await expect(requestReadingAstra('test', raw, { fetch: fetcher, signal: controller.signal }))
      .rejects.toMatchObject({ code: 'cancelled' });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('uses numbered text when there is no PDF and localizes original page anchors', async () => {
    respond(graph);
    const pageIndexedText = '[应用内第 7 页] 初速度\n[应用内第 8 页] 饱和\n[应用内第 9 页] 平台';
    const map = await generateLectureConceptMap('', legacy, 'zh-CN', { ...scope, pageIndexedText });
    expect(request().contents[0].parts[0].text).toContain(pageIndexedText);
    expect(map.nodes[0].sources[0].label).toBe('第 7 页');
    expect(request().config.systemInstruction).toContain('n + 6');
  });

  it('preserves the route when a branch cites a page outside the actual app range', async () => {
    const bad = { ...graph, nodes: [{ ...rate, branches: [{ ...assay, pageStart: 1 }] }] };
    respond({ ...header, nodes: [first, second], conceptMap: bad });
    const result = await generateSkimReadingRoute(pdf, { ...lecture, ...scope, strictPageRanges: true });
    expect(result?.conceptMap).toBeUndefined();
    expect(validateSkimReadingRoute(result!, 7, 9).valid).toBe(true);
    respond(bad);
    await expect(generateLectureConceptMap(pdf, legacy, 'en', scope)).rejects.toThrow('selected pages');
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid pages, outline headings and instructions, while stripping unrecognized visual hints', () => {
    for (const bad of [{ title: 'Module 2' }, { title: '第3章' }, { summary: '点击按钮开始' }, { pageStart: 7.5 },
      { pageEnd: 6 }, { pageEnd: 10 }, { question: '<div>What?</div>' }, { branches: [rate] }]) {
      expect(readLectureConceptMap({ ...graph, nodes: [{ ...rate, ...bad }] }, scope, 'en')).toBeUndefined();
    }
    const safe = readLectureConceptMap({ ...graph, nodes: [{ ...rate, illustration: ['<b>bad</b>', 'ok'], icon: '<html>' }] }, scope, 'en');
    expect(safe?.nodes[0].icon).toBe('generic');
    expect(safe?.nodes[0].illustration).toBeUndefined();
    expect(readLectureConceptMap({ ...graph, nodes: Array.from({length: 25}, (_, i) => ({ ...rate, title: 'Title' + i })) }, scope, 'en')).toBeUndefined();
  });

  it('does not call a provider when cancelled, out of bounds or missing source data, and propagates request errors', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(generateLectureConceptMap(pdf, legacy, 'en', { abortSignal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(generateLectureConceptMap(pdf, legacy, 'en', { ...scope, sourcePageStart: 8 })).rejects.toThrow('page range');
    await expect(generateLectureConceptMap('', legacy, 'en')).rejects.toThrow('page range');
    expect(generate).not.toHaveBeenCalled();
    const unavailable = new Error('Unavailable');
    generate.mockRejectedValueOnce(unavailable);
    await expect(generateLectureConceptMap(pdf, legacy, 'en')).rejects.toBe(unavailable);
    expect(generate).toHaveBeenCalledOnce();
  });

  it('identifies the requested concept when two points share a page', async () => {
    const map = readLectureConceptMap(graph, scope, 'en')!;
    const turn = { kind: 'detour', topic: assay.title, page: 7, nodeId: map.nodes[1].id };
    respond({
      responseKind: 'explanation', messageMarkdown: assay.summary, mapTurn: turn,
      spineItems: [{ id: 'a', titleZh: '显色法', summary: assay.summary, pageRefs: [7] }],
      coveredSpineItemIds: ['a'], deferredSpineItemIds: [], pageRefs: [7],
    });
    const result = await generateContinuousLectureTurn({
      docContent: pdf, history: [], newMessage: assay.question, docType: 'STEM',
      depth: 'normal', pageStart: 7, pageEnd: 9, mapContext: readingMapContext(map, readingTrace(map, []), 'question'),
    });
    expect(result.mapTurn).toEqual(turn);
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
