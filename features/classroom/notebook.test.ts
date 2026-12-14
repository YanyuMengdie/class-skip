import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { atlasCommand } from './atlasModel';
import { createDeck, rateCard } from './flashDeckModel';
import { emptyRoom, type Block, type Room } from './lesson';
import {
  activePage, blankPage, collectTurns, editPage, fromBoard, notebookOf,
  pinItem, pinnedPractice, recallText, reorder,
} from './notebook';
import { classroomStore } from './store';
import { studyBlock } from './studyTools';

const source = { doc: 'lec9', name: 'L09', page: 51, quote: 'training' };
const drawing: Block = {
  id: 'diagram', kind: 'map', title: '模型', text: '两种训练', rows: [['共情', '慈悲']],
  view: 'page', target: '', x: 0, y: 0,
};
const deck = createDeck([{ id: 'c', front: '正面', back: '背面', hint: '', concept: '训练' }]);
const flash = studyBlock(deck, '练习卡');

describe('personal handouts', () => {
  it('keeps a personal annotation across reloads without overwriting an old drawing or its source notes', async () => {
    const original = fromBoard(drawing);
    const page = pinItem(blankPage('page'), {...original, annotation:'按我的理解'});
    const db = classroomStore('annotated-board');
    const room: Room = {...emptyRoom(), preferred:'atlas', view:'atlas', board:[drawing],
      atlas:{notes:{diagram:'旧批注'}},notebook:{pages:[page],active:page.id}};
    await db.save(room);
    const [restored] = await db.list();
    expect(restored.atlas?.notes?.diagram).toBe('旧批注');
    expect(pinItem(activePage(notebookOf(restored)),original).items)
      .toEqual([{...original,annotation:'按我的理解'}]);
    expect(restored.board).toEqual([drawing]);
    await db.remove(restored);
  });

  it('pins a whole streamed answer once, retaining distinct sources and leaving board links separate', () => {
    const turns = collectTurns([
      { role: 'user', text: '比较一下', cite: source },
      { role: 'teacher', text: '第一点', cite: source },
      { role: 'teacher', text: '练习', block: 'quiz' },
      { role: 'teacher', text: '第二点', cite: { ...source, page: 52 } },
      { role: 'system', text: '已暂停' },
      { role: 'user', text: '只出题' },
      { role: 'teacher', text: '练习', block: 'quiz2' },
      { role: 'user', text: '再讲一遍' },
      { role: 'teacher', text: '看这里', block: 'ink', stepId: 'step' },
    ]);
    expect([...turns.keys()]).toEqual([3, 8]);
    expect(turns.get(3)).toMatchObject({ id: 'turn-0', source: 0, title: '比较一下',
      text: '第一点\n\n第二点', refs: [source, { ...source, page: 52 }] });
    expect(turns.get(8)).toMatchObject({ source: 7, title: '再讲一遍', text: '看这里' });
  });

  it('opens old classrooms without modifying the archive and reorders only visible text and drawings', () => {
    const room = { ...emptyRoom(), board: [drawing, flash] };
    const initial = activePage(notebookOf(room));
    expect(initial.items).toEqual([]);
    expect(room.notebook).toBeUndefined();
    const pinned = pinItem(initial, fromBoard(drawing));
    expect(pinItem(pinned, fromBoard(drawing))).toBe(pinned);
    const page = pinItem(pinItem(pinned, fromBoard(flash)), { id: 'n', type: 'note', title: '注解', text: '内容' });
    const moved = reorder(page, 'n', -1);
    expect(moved.items.map(i => i.type)).toEqual(['note', 'practice', 'drawing']);
    expect(reorder(moved, 'n', -1)).toBe(moved);
    expect(recallText(moved, [flash, { ...drawing, text: '更新过的板书' }])).toContain('两种训练');
    expect(recallText(moved, [flash])).toContain('正面\n背面');
  });

  it('uses only the selected version, notes and own words for recall, excluding attempted retellings', () => {
    const dialogue = collectTurns([{role: 'user', text: '原问题'}, {role: 'teacher', text: '未整理'}]).get(1)!;
    if (dialogue.type !== 'dialogue') throw Error('missing dialogue');
    const p = pinItem(blankPage('first'), { ...dialogue, title: '比较', text: '整理结果' });
    const book = editPage({ active: 'first', pages: [p, { ...blankPage('other'), voice: '另一页' }] },
      'first', page => ({ ...page, retelling: '我猜', voice: '我的理解' }));
    expect(recallText(activePage(book), [])).toBe('比较\n整理结果\n\n我的理解');
    expect(p.voice).toBe('');
  });

  it('preserves the shared exercise while any page links to it and persists the current page by owner', async () => {
    const page = pinItem(blankPage('first'), fromBoard(flash));
    const room: Room = { ...emptyRoom(), board: [{ ...flash, study: rateCard(deck, 'c', 2, 100) }],
      notebook: { active: 'other', pages: [page, blankPage('other')] } };
    expect(pinnedPractice(room, flash.id)).toBe(true);
    const protectedRoom = atlasCommand(room, 'delete', [flash.id]);
    expect(protectedRoom.board).toHaveLength(1);
    const db = classroomStore('handout-test');
    await db.save(protectedRoom);
    expect(await classroomStore('another-owner').list()).toEqual([]);
    const [restored] = await db.list();
    expect(activePage(notebookOf(restored)).id).toBe('other');
    expect(restored.board[0].study).toMatchObject({ records: { c: { seen: 1 } } });
    const unlinked = { ...restored, notebook: editPage(notebookOf(restored), 'first', p => ({ ...p, items: [] })) };
    expect(unlinked.board).toHaveLength(1);
    expect(atlasCommand(unlinked, 'delete', [flash.id]).board).toHaveLength(0);
    await db.remove(restored);
  });
});
