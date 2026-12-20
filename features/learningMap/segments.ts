import type { LearningNode, LearningRoute, LearningSegment } from './model';

export function segmentTitle(nodes: LearningNode[], english: boolean) {
  if (!nodes.length) return '';
  const first = nodes[0].title;
  const last = nodes.at(-1)!.title;
  return nodes.length === 1 ? first : english ? first + ' to ' + last : '从「' + first + '」到「' + last + '」';
}

// A branch always travels with its parent. Only the brackets change. An id
// used in an earlier explanation or citation must survive every regrouping.
export function groupConcepts(route: LearningRoute, count: number, english: boolean): LearningSegment[] {
  const main = route.nodes.filter(node => !node.parentId);
  if (!main.length) return [];
  const size = Math.max(1, Math.min(main.length, Number.isInteger(count) ? count : 1));
  return Array.from({length:size}, (_, index) => {
    const first = Math.round(index * main.length / size);
    const last = Math.round((index + 1) * main.length / size);
    const row = main.slice(first, last);
    const ids = new Set(row.map(n => n.id));
    const nodeIds = route.nodes.filter(n => ids.has(n.parentId || n.id)).map(n => n.id);
    return {
      id: 'group-' + size + '-' + index,
      title: segmentTitle(row, english),
      range: english ? nodeIds.length + (nodeIds.length === 1 ? ' topic' : ' topics') : nodeIds.length + ' 个知识点',
      nodeIds,
    };
  });
}
