import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, BookOpen, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CornerUpLeft,
  FileText, GitBranch, Map as MapIcon, MapPin, MessageCircleQuestion, Split,
} from 'lucide-react';
import type { LearningMapProps, LearningNode } from './model';
import './learningMap.css';

/** Keep each branch next to its parent, including when browsing with the preview arrows. */
function groupTopics(nodes: LearningNode[]) {
  const groups = new Map<string, LearningNode[]>();
  for (const node of nodes) if (!node.parentId) groups.set(node.id, []);
  for (const node of nodes) {
    if (!node.parentId) continue;
    const siblings = groups.get(node.parentId);
    if (siblings) siblings.push(node);
    else groups.set(node.id, []);
  }
  const rows = nodes.filter(node => groups.has(node.id))
    .map(node => ({ node, branches: groups.get(node.id)! }));
  const order = rows.flatMap(({ node, branches }) => [node, ...branches]);
  return { rows, order };
}

export function LearningMap({
  route, position, language = 'zh', initialId, tools, onReturn, onSource, renderActions, renderStatus,
}: LearningMapProps) {
  const t = (zh: string, en: string) => language === 'zh' ? zh : en;
  const { rows, order } = useMemo(() => groupTopics(route.nodes), [route.nodes]);
  const parallel = route.layout === 'parallel';
  const main = order.find(n => n.id === position.mainId);
  const detour = order.find(n => n.id === position.detourId);
  const [previewId, setPreviewId] = useState(initialId);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const selected = order.find(n => n.id === previewId) ?? main ?? detour ?? order[0];
  const parent = selected?.parentId && order.find(n => n.id === selected.parentId);
  const index = order.indexOf(selected);
  const detailId = useId();
  const board = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLElement>(null);
  const active = useRef<HTMLButtonElement>(null);

  // Scroll only inside the map. Never move the PDF, chat or outer page on a preview.
  function reveal() {
    if (!board.current || !active.current) return;
    const bounds = board.current.getBoundingClientRect();
    const target = active.current.getBoundingClientRect();
    if (target.top < bounds.top + 4 || target.bottom > bounds.bottom - 4) {
      board.current.scrollTop += target.top - bounds.top - Math.max(4, (bounds.height - target.height) / 2);
    }
  }

  useLayoutEffect(() => {
    reveal();
    if (detail.current) detail.current.scrollTop = 0;
  }, [selected?.id]);

  // The containing dialog can still be hidden during this component's first layout.
  useLayoutEffect(() => {
    if (!board.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(board.current);
    return () => observer.disconnect();
  }, [!!selected]);

  function preview(node: LearningNode) {
    if (selected !== node) return setPreviewId(node.id);
    reveal();
    if (detail.current) detail.current.scrollTop = 0;
  }

  function location(isMain: boolean) {
    const node = isMain ? main : detour;
    const label = (isMain ? position.mainLabel : position.detourLabel) || node?.title;
    if (!label) return null;
    const Icon = isMain ? MapPin : MessageCircleQuestion;
    const className = 'lm-location ' + (isMain ? 'lm-main' : 'lm-detour');
    const content = <>
      <Icon size={15} aria-hidden />
      <strong>{isMain ? t('主线讲到这里', 'Main thread') : t('正在追问', 'Follow-up')}</strong>
      <span>{label}</span>
    </>;
    return node
      ? <button type="button" className={className} onClick={() => preview(node)}
          title={t('在地图上定位', 'Locate on map') + ' · ' + label}>{content}</button>
      : <span className={className} title={label}>{content}</span>;
  }

  function topic(node: LearningNode, number?: number) {
    const branch = number === undefined;
    const covered = position.coveredIds.includes(node.id);
    const tone = node === main ? 'lm-main' : node === detour ? 'lm-detour' : covered ? 'lm-covered' : '';
    const source = node.sources[0];
    return (
      <button key={node.id} type="button" ref={selected === node ? active : undefined}
        className={`lm-topic ${branch ? 'lm-branch' : ''} ${tone}`}
        aria-current={node === main ? 'step' : undefined} aria-pressed={node === selected}
        aria-describedby={!parallel && !branch && node.relation ? `${detailId}-link-${number}` : undefined}
        aria-controls={detailId} onClick={() => preview(node)}>
        {!branch && <span className="lm-number" aria-hidden>
          {parallel ? <Split size={16} /> : String(number).padStart(2, '0')}
        </span>}
        <span className="lm-caption">
          {(parallel || branch) && node.relation && <span className="lm-relation">{node.relation}</span>}
          <strong>{node.title}</strong>
          {node === main && <span className="lm-state"><MapPin size={13} aria-hidden />{t('主线讲到这里', 'Main thread')}</span>}
          {node === detour && <span className="lm-state lm-detour"><MessageCircleQuestion size={13} aria-hidden />{t('正在追问', 'Follow-up')}</span>}
          {covered && node !== main && node !== detour && <span className="lm-state"><BookOpen size={13} aria-hidden />{t('已讲过', 'Discussed')}</span>}
        </span>
        {!branch && source && <span className="lm-ref" title={source.label}>
          <span>{source.label}</span>{node.sources.length > 1 && <b>+{node.sources.length - 1}</b>}
        </span>}
      </button>
    );
  }

  function sideTopics(parent: LearningNode, branches: LearningNode[]) {
    const open = expanded.has(parent.id);
    const prominent = branches.filter(n => n === main || n === detour || n === selected);
    const short = prominent.length ? prominent : branches.slice(0, 1);
    const collapsible = branches.length > 2 && short.length < branches.length;
    const count = branches.length - short.length;
    return (
      <div className="lm-side">
        {(open || !collapsible ? branches : short).map(node => topic(node))}
        {collapsible && (
          <button className="lm-expand" type="button" aria-expanded={open} onClick={() => {
            const next = new Set(expanded);
            if (open) next.delete(parent.id);
            else next.add(parent.id);
            setExpanded(next);
          }}>
            {open ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
            {open ? t('收起', 'Show less') : t(`另有 ${count} 项`, `${count} more`)}
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="learning-map" data-preserve-language="true" lang={language === 'zh' ? 'zh-CN' : 'en'}
      aria-label={t('学习地图', 'Learning map')}>
      <header className="lm-header">
        <div className="lm-top">
          <strong><MapIcon size={20} aria-hidden />{t('学习地图', 'Learning map')}</strong>
          {(onReturn || tools) && <div className="lm-tools">
            {onReturn && (
              <button type="button" className="lm-return" onClick={onReturn}>
                <CornerUpLeft size={15} aria-hidden />{t('回到主线', 'Back to main')}
              </button>
            )}
            {tools}
          </div>}
        </div>
        <h2>{route.question}</h2>
        <div className="lm-locations">
          {location(true)}
          {location(false)}
        </div>
      </header>
      {selected ? (
        <div className="lm-body">
          <div className="lm-board" ref={board} role="group"
            aria-label={parallel ? t('并列视角', 'Parallel perspectives') : t('讲解主线', 'Main thread')}>
            <div className={`lm-route ${parallel ? 'lm-parallel' : ''}`}>
              {rows.map(({ node, branches }, i) => (
                <div key={node.id} className="lm-row">
                  {!parallel && (!!i || node.relation) && (
                    <div className="lm-link" id={`${detailId}-link-${i + 1}`}>{node.relation}</div>
                  )}
                  <div className={branches.length ? 'lm-station lm-fork' : 'lm-station'}>
                    {topic(node, i + 1)}
                    {branches.length > 0 && sideTopics(node, branches)}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <aside className="lm-detail" id={detailId} ref={detail} aria-label={t('节点预览', 'Topic preview')}>
            <div className="lm-preview">
              <strong>
                {parent ? <GitBranch size={15} aria-hidden /> : <BookOpen size={15} aria-hidden />}
                {parent ? t('分支预览', 'Branch preview') : t('节点预览', 'Topic preview')}
              </strong>
              {order.length > 1 && <div className="lm-nav">
                <button type="button" disabled={index === 0} onClick={() => preview(order[index - 1])}
                  title={order[index - 1]?.title} aria-label={t('预览上一项', 'Preview previous topic')}><ChevronLeft size={16} aria-hidden /></button>
                {order.length === rows.length && <span>{index + 1} / {order.length}</span>}
                <button type="button" disabled={index === order.length - 1} onClick={() => preview(order[index + 1])}
                  title={order[index + 1]?.title} aria-label={t('预览下一项', 'Preview next topic')}><ChevronRight size={16} aria-hidden /></button>
              </div>}
            </div>
            {parent && <button type="button" className="lm-parent" onClick={() => preview(parent)}>
              <CornerUpLeft size={14} aria-hidden />{t('回看', 'View') + ' · ' + parent.title}
            </button>}
            <div className="lm-explanation" aria-live="polite" aria-atomic="true">
              <div className="lm-heading"><h3>{selected.title}</h3>{renderStatus?.(selected)}</div>
              {selected.summary && <p>{selected.summary}</p>}
            </div>
            <div className="lm-controls">
              {!!selected.sources.length && (
                <div className="lm-sources" role="group" aria-label={t('相关原文', 'Sources')}>
                  {selected.sources.map((source, i) => {
                    const content = <><FileText size={14} aria-hidden /><span>{source.label}</span></>;
                    return onSource
                      ? <button type="button" key={i} title={source.quote} onClick={() => onSource(source, selected)}>
                          {content}<ArrowUpRight size={14} aria-hidden />
                        </button>
                      : <span key={i} title={source.quote}>{content}</span>;
                  })}
                </div>
              )}
              {renderActions && <div key={selected.id} className="lm-actions">{renderActions(selected)}</div>}
            </div>
          </aside>
        </div>
      ) : <p className="lm-empty">{t('还没有可显示的节点。', 'No topics to display yet.')}</p>}
    </section>
  );
}
