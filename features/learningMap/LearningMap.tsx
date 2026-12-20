import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Brain, ChartLine, ChevronDown,
  CircleHelp, Clock, Compass, CornerUpLeft, FileText, Flag, FlaskConical, GitBranch, Globe,
  Layers, Lightbulb, Map as MapIcon, MapPin, MessageCircleQuestion, Network, Scale,
  Search, Shapes, Split, Target, Zap,
} from 'lucide-react';
import type { LearningMapProps, LearningNode, LearningSegment } from './model';
import './learningMap.css';

// Sketches are small, local path definitions. Lecture data can select a name only.
const glyphs: Record<string, string> = {
  bind: 'M3 17C1 9 6 4 11 5L12 11Q15 16 19 11L20 6C28 6 31 16 26 22C19 31 5 28 3 17Z M13 2L18 2L18 7Q15.5 11 13 7Z',
  time: 'M15 6a10 10 0 1 0 .01 0M12 2h6M15 2v4M23 8l2-2M15 11v6l5 3',
  vial: 'M9 3h12M12 3v9L5 24Q4 27 8 27h14Q26 27 25 24L18 12V3M10 17q3-2 6 0t5 0M14 21h.1M19 23h.1',
  curve: 'M3 3v23h24M4 25C7 12 11 7 26 6M5 5h3m3 0h3m3 0h3m3 0h3',
  slope: 'M8 3v24M2 23h26M3 24L26 4M13 12h.1M17 14h.1M23 5h.1',
  top: 'M4 26V4M4 26h23M5 25Q8 10 26 9M4 5h23M19 17l3-3 3 3m-3-3v9',
  loop: 'M26 14A11 11 0 0 0 6 8L4 12M4 5v7h7M4 17a11 11 0 0 0 20 5l2-4M26 25v-7h-7M12 15a3 3 0 1 0 .01 0',
  energy: 'M3 23h4C12 23 10 4 16 4s3 20 11 20M3 23h4c5 0 4-10 9-10s4 11 11 11',
  block: 'M15 3a12 12 0 1 0 .01 0M7 7l16 16',
  tune: 'M4 7h5m6 0h11M4 15h13m6 0h3M4 23h3m6 0h13M12 4a3 3 0 1 0 .01 0M20 12a3 3 0 1 0 .01 0M10 20a3 3 0 1 0 .01 0',
  half: 'M3 4v22h24M4 25C7 12 11 7 26 6M5 15h5v10M10 13a2 2 0 1 0 .01 0',
  coop: 'M4 3v23h23M5 24C21 24 10 6 26 6',
};
const icons = {
  book: BookOpen, bookopen: BookOpen, brain: Brain, chart: ChartLine, chartline: ChartLine,
  clock: Clock, compass: Compass, flag: Flag, flask: FlaskConical, branch: GitBranch, globe: Globe,
  layers: Layers, lightbulb: Lightbulb, idea: Lightbulb, network: Network, question: CircleHelp,
  scale: Scale, search: Search, shapes: Shapes, split: Split, target: Target, zap: Zap,
};

function Sketch({ name, fallback }: { name?: string; fallback?: typeof Compass }) {
  const key = name?.toLowerCase().replace(/[-_ ]/g, '') || '';
  if (Object.hasOwn(glyphs, key)) return (
    <svg className="lm-sketch" viewBox="0 0 30 30" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={glyphs[key]} />
    </svg>
  );
  const Icon = Object.hasOwn(icons, key) ? icons[key as keyof typeof icons] : fallback;
  return Icon ? <Icon className="lm-sketch" strokeWidth={1.5} aria-hidden /> : null;
}

/** Segment changes affect the brackets, never the topology or order of the map. */
function groupTopics(nodes: LearningNode[], segments: LearningSegment[]) {
  const owner = new Map<string, LearningSegment>();
  for (const segment of segments) {
    for (const id of segment.nodeIds) if (!owner.has(id)) owner.set(id, segment);
  }
  const groups = new Map<string, LearningNode[]>();
  for (const node of nodes) if (!node.parentId) groups.set(node.id, []);
  for (const node of nodes) {
    if (!node.parentId) continue;
    const siblings = groups.get(node.parentId);
    if (siblings) siblings.push(node);
    else groups.set(node.id, []);
  }
  const rows = nodes.filter(n => groups.has(n.id)).map((node, index) => {
    const branches = groups.get(node.id)!;
    const segment = owner.get(node.id) ?? branches.map(n => owner.get(n.id)).find(Boolean);
    if (segment) {
      owner.set(node.id, segment);
      for (const branch of branches) if (!owner.has(branch.id)) owner.set(branch.id, segment);
    }
    return { node, branches, segment, left: index % 4 < 2 };
  });
  return { rows, owner };
}

const noSegments: LearningSegment[] = [];

export function LearningMap({
  route, position, title, range, language = 'zh', initialId, tools, onReturn, onDetour, onSource,
  renderActions, renderStatus, segments = noSegments, segmentCount = segments.length,
  onSegmentCountChange, maxSegments = 7, onSegment, segmentActionLabel, segmentDisabled,
}: LearningMapProps) {
  const t = (zh: string, en: string) => language === 'zh' ? zh : en;
  const part = (segment: LearningSegment) => {
    const i = segments.indexOf(segment) + 1;
    return t(`第 ${i} 段`, `Part ${i}`);
  };
  const { rows, owner } = useMemo(() => groupTopics(route.nodes, segments), [route.nodes, segments]);
  const [focusId, setFocusId] = useState<string>();
  const [previewId, setPreviewId] = useState(initialId);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const focus = segments.find(s => s.id === focusId);
  const focusIndex = focus ? segments.indexOf(focus) : -1;
  const parallel = route.layout === 'parallel';
  const main = route.nodes.find(n => n.id === position.mainId);
  const detour = route.nodes.find(n => n.id === position.detourId);
  const scope = focus ? route.nodes.filter(n => owner.get(n.id) === focus) : route.nodes;
  const visible = focus ? groupTopics(scope, [focus]).rows : rows;
  const selected = scope.find(n => n.id === previewId)
    ?? scope.find(n => n === detour) ?? scope.find(n => n === main) ?? scope[0];
  const parent = selected?.parentId && route.nodes.find(n => n.id === selected.parentId);
  const selectedPart = selected && owner.get(selected.id);
  const detailId = useId();
  const board = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLElement>(null);
  const active = useRef<HTMLButtonElement>(null);

  // Bring the preview into view inside this map, without scrolling the PDF or chat.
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
  }, [selected?.id, focus?.id, segmentCount]);

  // Native dialogs may still be hidden when the map is first rendered.
  useLayoutEffect(() => {
    if (!board.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(board.current);
    return () => observer.disconnect();
  }, []);

  function preview(node: LearningNode) {
    if (focus) setFocusId(owner.get(node.id)?.id);
    setPreviewId(node.id);
    if (selected === node) reveal();
    if (detail.current) detail.current.scrollTop = 0;
  }

  function zoom(next?: LearningSegment) {
    setFocusId(next?.id);
    if (selected) setPreviewId(selected.id);
    if (board.current) board.current.scrollTop = 0;
  }

  const isMulti = route.nodes.some(n => n.sources.some(s => !!s.docId));
  const pages = isMulti ? [] : route.nodes.flatMap(n => n.sources.flatMap(s => s.page ? [s.page, s.end || s.page] : []));
  const extent = pages.length ? [Math.min(...pages), Math.max(...pages)] : [];
  const numbers = [...new Set(extent)].join('–');
  const pageRange = range || (numbers && t(`第 ${numbers} 页`, `p${extent[0] === extent[1] ? '' : 'p'}. ${numbers}`));
  const entire = isMulti ? t('全部讲义', 'All lectures') : t('全讲', 'Full lecture');
  const scopeLabel = (focus ? [part(focus), focus.range] : [entire, pageRange]).filter(Boolean).join(' · ');
  const countOptions = Array.from({ length: maxSegments }, (_, i) => i + 1)
    .filter(count => count > 1 || segmentCount === 1 || maxSegments === 1);
  if (!countOptions.includes(segmentCount)) countOptions.push(segmentCount);

  // An exact teaching page can differ from the beginning of the cited range.
  // Only separate a terminal page label; keep multi-document references intact.
  function landmark(isMain: boolean) {
    const node = isMain ? main : detour;
    const label = isMain ? position.mainLabel : position.detourLabel;
    const match = !isMulti && label?.match(/(?:^| · )(第\s*(\d+)\s*页|(?:Page|P\.?)\s*(\d+))$/i);
    const text = match ? label?.slice(0, -match[0].length) : label;
    return {
      node, text: text || node?.title || label,
      page: match && (match[2] || match[3]),
      suffix: match && (text || node) ? match[1] : '',
    };
  }
  function location(isMain: boolean) {
    const { node, text, suffix } = landmark(isMain);
    if (!text) return null;
    const Icon = isMain ? MapPin : MessageCircleQuestion;
    const className = 'lm-location ' + (isMain ? 'lm-main' : 'lm-detour');
    const status = isMain ? t('主线停在', 'Main thread') : t('我的追问', 'Follow-up');
    const content = <>
      <span><Icon size={15} aria-hidden />{status}{suffix && ' · ' + suffix}</span>
      <strong>{text}</strong>
    </>;
    return node
      ? <button type="button" className={className} onClick={() => preview(node)} aria-pressed={selected === node}
          title={t('在地图上定位', 'Locate on map') + ' · ' + node.title}>{content}</button>
      : <span className={className}>{content}</span>;
  }

  function topic(node: LearningNode, i: number, branch = false) {
    const covered = position.coveredIds.includes(node.id);
    const tone = node === main ? 'lm-main' : node === detour ? 'lm-detour' : covered ? 'lm-covered' : '';
    const fallback = branch ? undefined : parallel ? Split : !i ? Compass : i === visible.length - 1 ? Flag : BookOpen;
    const page = node === main && node !== detour ? landmark(true).page
      : node === detour && node !== main ? landmark(false).page : undefined;
    const marker = node === main && node === detour ? t('主线 · 追问', 'Main · Follow-up')
      : node === main ? t('主线', 'Main') : node === detour ? t('追问', 'Follow-up') : '';
    const subtitle = marker ? marker + (page ? t(` · ${page} 页`, ` · p. ${page}`) : '')
      : covered ? t('已讲过', 'Discussed') : node.subtitle;
    return (
      <button type="button" ref={selected === node ? active : undefined}
        className={`lm-topic ${branch ? 'lm-branch' : 'lm-central'} ${tone}`}
        aria-current={node === main ? 'step' : undefined} aria-pressed={node === selected}
        aria-controls={detailId} title={node.relation ? `${node.relation} · ${node.title}` : node.title}
        onClick={() => preview(node)}>
        <Sketch name={node.icon} fallback={fallback} />
        <span className="lm-caption">
          <strong>{node.title}</strong>
          {subtitle && <small>{subtitle}</small>}
        </span>
      </button>
    );
  }

  function station({ node, branches }: typeof rows[number], i: number) {
    const home = focus ? rows.find(row => row.node === node) : rows[i];
    const open = expanded.has(node.id);
    const prominent = branches.filter(n => n === main || n === detour || n === selected);
    const short = prominent.length ? prominent : branches.slice(0, 2);
    const compact = branches.length > 2 && short.length < branches.length;
    const shown = !open && compact ? short : branches;
    const count = branches.length - short.length;
    const hasPrevious = i > 0 && !parallel;
    return (
      <div className="lm-row" key={node.id} style={{ gridRow: i + 1 }}
        data-start={!hasPrevious} data-end={parallel || i === visible.length - 1}>
        {hasPrevious && <div className={`lm-link ${node === main ? 'lm-next' : ''}`}>{node.relation}</div>}
        {parallel && node.relation && <div className="lm-angle">{node.relation}</div>}
        <div className={`lm-station ${shown.length > 2 ? 'lm-many' : ''}`}>
          {topic(node, i)}
          {!!shown.length && <div className="lm-branches">
            {shown.map((b, j) => {
              const left = shown.length === 2 ? j === 0 : shown.length === 1 && home?.left;
              return <div className={`lm-arm ${left ? 'lm-left' : ''} ${b === detour ? 'lm-aside' : ''}`} key={b.id}>
                <div className="lm-wire"><span>{b.relation}</span></div>
                {topic(b, i, true)}
              </div>;
            })}
          </div>}
        </div>
        {compact && <button type="button" className="lm-expand" aria-expanded={open} onClick={() => {
          const next = new Set(expanded);
          if (open) next.delete(node.id);
          else next.add(node.id);
          setExpanded(next);
        }}>
          <ChevronDown size={14} aria-hidden />
          {open ? t('收起分支', 'Show less') : t(`另有 ${count} 项`, `${count} more`)}
        </button>}
      </div>
    );
  }

  function bracket(segment: LearningSegment) {
    const indices = visible.flatMap((row, i) => row.segment === segment ? [i] : []);
    const start = indices[0];
    const end = indices.at(-1);
    const contiguous = start !== undefined && end - start + 1 === indices.length;
    const label = [part(segment), segment.range].filter(Boolean).join(' · ');
    return (
      <button key={segment.id} type="button" className={contiguous ? 'lm-band' : 'lm-spare'}
        style={contiguous ? { gridRow: `${start + 1} / ${end + 2}` } : undefined}
        aria-expanded={!!focus} data-current={!!main && owner.get(main.id) === segment}
        title={segment.title} aria-label={focus ? t('返回全图', 'Full map') : t('展开', 'Focus ') + label}
        onClick={() => zoom(focus ? undefined : segment)}>
        <strong>{part(segment)}</strong>
        <span>{segment.range}</span>
        <ChevronDown size={13} aria-hidden />
      </button>
    );
  }

  return (
    <section className="learning-map" data-preserve-language="true" lang={language === 'zh' ? 'zh-CN' : 'en'}
      aria-label={t('学习地图', 'Learning map')}>
      <header className="lm-header">
        <div className="lm-top">
          <span className="lm-logo"><MapIcon size={19} aria-hidden /></span>
          <strong>{t('学习地图', 'Learning map')}</strong>
          {title && <span className="lm-file" title={title}>{title}</span>}
        </div>
        {segments.length > 0 && <label className="lm-split">
          {t('我的领读分成', 'Split reading into')}
          <select value={segmentCount} disabled={segmentDisabled || !onSegmentCountChange || countOptions.length < 2}
            aria-label={t('选择领读分段数', 'Number of reading sections')}
            onChange={e => { zoom(); onSegmentCountChange?.(Number(e.target.value)); }}>
            {countOptions.map(n => <option key={n} value={n}>{t(`${n} 段`, n === 1 ? '1 part' : `${n} parts`)}</option>)}
          </select>
        </label>}
        {tools && <div className="lm-tools">{tools}</div>}
      </header>
      <div className="lm-body">
        <div className="lm-sheet">
          <div className="lm-banner">
            <div className="lm-scope">
              <span>{scopeLabel}</span><span aria-hidden>/</span>
              <span aria-live="polite">{t(`${scope.length} 个知识点`, scope.length === 1 ? '1 concept' : `${scope.length} concepts`)}</span>
              {focus && <button type="button" className="lm-all" onClick={() => zoom()}>
                <ArrowLeft size={14} aria-hidden />{isMulti ? t('看全部', 'All lectures') : t('看全讲', 'Full lecture')}
              </button>}
            </div>
            <div className="lm-title">
              <h2>{focus?.title || route.question}</h2>
              {focus && onSegment && <button type="button" className="lm-open" onClick={() => onSegment(focus.id)} disabled={segmentDisabled}>
                {segmentActionLabel || t('打开这一段', 'Open section')}<ArrowRight size={14} aria-hidden />
              </button>}
            </div>
          </div>
          <div className="lm-board" ref={board} role="group"
            aria-label={parallel ? t('并列视角', 'Parallel perspectives') : t('讲解主线', 'Main thread')}>
            <div className={`lm-route ${parallel ? 'lm-parallel' : ''}`} data-parts={!!segments.length}
              data-forks={rows.some(row => row.branches.length)} data-focus={!!focus}>
              {visible.map(station)}
              {(focus ? [focus] : segments).map(bracket)}
            </div>
            {!visible.length && <p className="lm-empty">{t('这里还没有关联的知识点。', 'No concepts are linked here yet.')}</p>}
            {focus && <nav className="lm-neighbours">
              {focusIndex > 0 && <button type="button" onClick={() => zoom(segments[focusIndex - 1])}>
                ↑ {t('上一段', 'Previous')} · {segments[focusIndex - 1].title}
              </button>}
              {focusIndex + 1 < segments.length && <button type="button" onClick={() => zoom(segments[focusIndex + 1])}>
                {t('下一段', 'Next')} · {segments[focusIndex + 1].title} ↓
              </button>}
            </nav>}
          </div>
        </div>
        <aside className="lm-detail" id={detailId} ref={detail} aria-label={t('节点预览', 'Topic preview')}>
          <div className="lm-preview">
            <BookOpen size={17} aria-hidden /><strong>{t('领读', 'Guided reading')}</strong>
            <span>{t('知识点预览', 'Concept preview')}</span>
          </div>
          <div className="lm-locations">{location(true)}{location(false)}</div>
          {selected && <>
            <div className="lm-explanation" aria-live="polite" aria-atomic="true">
              <div className="lm-context">
                {[selectedPart && part(selectedPart), selected.question ? selected.title : !parent && selected.relation].filter(Boolean).join(' · ')}
                {parent && <button type="button" className="lm-parent" onClick={() => preview(parent)}>
                  <GitBranch size={13} aria-hidden />{parent.title}
                </button>}
                {renderStatus?.(selected)}
              </div>
              <h3>{selected.question || selected.title}</h3>
              {!!selected.illustration?.length && <div className="lm-example">
                {selected.illustration.slice(0, 3).map((step, i) => <React.Fragment key={i}>
                  {i > 0 && <ArrowDown size={14} aria-hidden />}
                  <span>{step}</span>
                </React.Fragment>)}
              </div>}
              {selected.summary && <p>{selected.summary}</p>}
            </div>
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
          </>}
          <div className="lm-jumps">
            {onDetour && (!detour || selected === detour) && <button type="button" className="lm-jump" onClick={onDetour}>
              <MessageCircleQuestion size={15} aria-hidden />{t('回看追问', 'Follow-up')}
            </button>}
            {onReturn && <button type="button" className="lm-return" onClick={onReturn}>
              <CornerUpLeft size={16} aria-hidden />{t('回到主线', 'Back to main')}
            </button>}
          </div>
        </aside>
      </div>
    </section>
  );
}
