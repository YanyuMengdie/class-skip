import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, CornerUpLeft,
  FileText, GitBranch, ListTree, Map as MapIcon, MapPin, MessageCircleQuestion, PenLine, X,
} from 'lucide-react';
import type { LearningMapProps, LearningNode, LearningSegment } from './model';
import { ValleyTrail, valleyStops } from './ValleyTrail';
import { ValleyIllustration } from './ValleyIllustration';
import './learningMap.css';

// Use only existing answers from this map. This quick check is deliberately
// separate from the scored exercises in the reader.
function Recall({ selected, nodes, en }: { selected: LearningNode; nodes: LearningNode[]; en: boolean }) {
  const [choices] = useState(() => {
    const others = nodes.filter(n => n.question && n.question !== selected.question
      && n.summary && n.summary.trim() !== selected.summary.trim());
    if (!others.length) return [];
    const other = others[Math.floor(Math.random() * others.length)];
    return Math.random() < .5 ? [selected, other] : [other, selected];
  });
  const [choice, setChoice] = useState<string>();
  if (!choices.length) return <p>{en ? 'Try explaining it in your own words before checking the answer.' : '先试着用自己的话回答，再对照讲解。'}</p>;
  return <div className="lm-quiz">
    <span>{en ? 'Which answer went with this question?' : '刚才的讲解里，哪句话回答了这个问题？'}</span>
    {choices.map((n, i) => <button key={n.id} type="button" aria-pressed={choice === n.id}
      data-correct={choice === n.id ? n.id === selected.id : undefined} onClick={() => setChoice(n.id)}>
      <strong>{i ? 'B' : 'A'}</strong>{n.summary}
    </button>)}
    {choice && <output>{choice === selected.id ? (en ? 'Correct!' : '答对了！')
      : (en ? 'That answers a different question. Try again.' : '这句话回答的是另一个问题，再试一次。')}</output>}
  </div>;
}

export function LearningMap({
  route, position, title, heading, range, language = 'zh', initialId, tools, onReturn, onDetour, onSource,
  renderActions, renderStatus, segments = [], segmentCount = segments.length,
  onSegmentCountChange, maxSegments = 7, onSegment, segmentActionLabel, segmentDisabled,
}: LearningMapProps) {
  const t = (zh: string, en: string) => language === 'zh' ? zh : en;
  const { nodes } = route;
  const main = nodes.find(n => n.id === position.mainId);
  const detour = nodes.find(n => n.id === position.detourId);
  const seen = new Set(position.coveredIds);
  const stops = valleyStops(route);
  const [previewId, setPreviewId] = useState<string>();
  const [emptyId, setEmptyId] = useState<string>();
  const [overview, setOverview] = useState(false);
  const [recallId, setRecallId] = useState<string>();
  const indexId = useId();
  const detailId = useId();
  const indexButton = useRef<HTMLButtonElement>(null);
  const indexPanel = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);

  // Only the chat can change position. Browsing, practising and regrouping
  // are local, and must never commit a teaching mark.
  const empty = segments.find(s => s.id === emptyId && !s.nodeIds.length);
  const selected = empty ? undefined : nodes.find(n => n.id === previewId)
    ?? main ?? nodes.find(n => n.id === initialId) ?? detour ?? nodes[0];
  const segment = empty || segments.find(s => selected && s.nodeIds.includes(selected.id));
  const index = segment ? segments.indexOf(segment) : -1;
  const visible = segment ? nodes.filter(n => segment.nodeIds.includes(n.id)) : nodes;
  const parent = selected?.parentId ? nodes.find(n => n.id === selected.parentId) : undefined;
  const previous = !parent && selected && route.layout !== 'parallel'
    ? nodes.slice(0, nodes.indexOf(selected)).reverse().find(n => !n.parentId) : undefined;
  const related = parent || previous;
  const isMulti = nodes.some(n => n.sources.some(s => !!s.docId));
  const part = (s: LearningSegment) => {
    const n = segments.indexOf(s) + 1;
    return t(`第 ${n} 段`, `Part ${n}`);
  };
  const counts = Array.from({ length: maxSegments }, (_, i) => i + 1)
    .filter(n => n > 1 || segmentCount === 1 || maxSegments === 1);
  if (!counts.includes(segmentCount)) counts.push(segmentCount);

  function preview(node: LearningNode) {
    setEmptyId(undefined);
    setPreviewId(node.id);
    setRecallId(undefined);
    if (overview) {
      setOverview(false);
      indexButton.current?.focus({ preventScroll: true });
    }
  }

  function browse(s: LearningSegment) {
    const first = nodes.find(n => s.nodeIds.includes(n.id));
    if (first) preview(main && s.nodeIds.includes(main.id) ? main : first);
    else {
      // Some page intervals have no first appearance of a concept.
      setEmptyId(s.id);
      setRecallId(undefined);
      setOverview(false);
    }
  }

  useLayoutEffect(() => {
    const panel = overview ? indexPanel.current : chips.current;
    const active = panel?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (panel && active && panel.scrollHeight > panel.clientHeight) {
      panel.scrollTop = active.offsetTop - (panel.clientHeight - active.clientHeight) / 2;
    }
  }, [overview, selected?.id, segmentCount]);

  function mark(node: LearningNode) {
    return <>
      {node === main && <MapPin size={15} aria-label={t('主线', 'Main thread')} />}
      {node === detour && <MessageCircleQuestion size={15} aria-label={t('追问', 'Follow-up')} />}
      {node !== main && node !== detour && seen.has(node.id) && <Check size={15} aria-label={t('已讲过', 'Discussed')} />}
    </>;
  }

  // Exact teaching labels can identify a page inside a larger source range,
  // or a discussion that could not be matched uniquely to a node.
  function location(isMain: boolean) {
    const node = isMain ? main : detour;
    const label = (isMain ? position.mainLabel : position.detourLabel) || node?.title;
    if (!label) return null;
    const jump = isMain ? onReturn : onDetour;
    const action = node && node !== selected ? () => preview(node) : jump;
    const Icon = isMain ? MapPin : MessageCircleQuestion;
    const status = isMain ? (node && node === selected ? t('主线讲到这里', 'Currently teaching') : t('主线停在', 'Main thread'))
      : t('我的追问', 'Follow-up');
    const content = <><Icon size={15} aria-hidden /><b>{status}</b><span>{label}</span>
      {action && (action === jump ? <ArrowUpRight size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />)}</>;
    const className = 'lm-location ' + (isMain ? 'lm-main' : 'lm-detour');
    return action ? <button type="button" className={className} onClick={action}
      title={action === jump ? t('回看讲解', 'View explanation') : t('在地图上定位', 'Locate on map')}>{content}</button>
      : <span className={className}>{content}</span>;
  }

  const quiz = selected && selected.id === recallId;
  useLayoutEffect(() => {
    const viewport = scroll.current;
    const panel = detail.current;
    if (!quiz || !viewport || !panel) return;
    const top = panel.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    // Keep a long two-choice question in view without scrolling the lecture.
    viewport.scrollTop += Math.min(top, Math.max(0, top + panel.offsetHeight - viewport.clientHeight));
  }, [quiz]);
  const covered = nodes.filter(n => seen.has(n.id)).length;
  const countLabel = t(`${nodes.length} 个知识点`, nodes.length === 1 ? '1 topic' : `${nodes.length} topics`);
  const headline = heading || (isMulti ? t('跨讲复习', 'Lecture review') : t('本讲主线', 'Lecture overview'));
  const locationTitle = selected === main ? position.mainLabel : selected === detour ? position.detourLabel : '';
  return (
    <section className="learning-map" data-preserve-language="true" lang={language === 'zh' ? 'zh-CN' : 'en'}
      aria-label={t('学习地图', 'Learning map')}>
      <header className="lm-header">
        <div className="lm-brand">
          <span className="lm-logo"><MapIcon size={21} aria-hidden /></span>
          <strong>{t('学习地图', 'Learning map')}</strong>
          {title && <span className="lm-file" title={title}>{title}</span>}
        </div>
        {segments.length > 0 && <label className="lm-split">
          <span>{t('领读分成', 'Split into')}</span>
          <select value={segmentCount} disabled={segmentDisabled || !onSegmentCountChange || counts.length < 2}
            aria-label={t('选择领读分段数', 'Number of reading sections')}
            onChange={e => { setEmptyId(undefined); onSegmentCountChange?.(Number(e.target.value)); }}>
            {counts.map(n => <option key={n} value={n}>{t(`${n} 段`, n === 1 ? '1 part' : `${n} parts`)}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden />
        </label>}
        {tools && <div className="lm-tools">{tools}</div>}
      </header>

      <div className="lm-scroll" ref={scroll}>
        <ValleyTrail stops={stops} heading={headline} question={route.question} label={t('山谷漫游', 'Valley trail')}
          main={main} starting={!main && !position.mainLabel && !seen.size} selected={selected} preview={preview} />

        <nav className="lm-strip" aria-label={t('浏览知识点', 'Browse topics')}>
          {segment && <div className="lm-stepper">
            <button type="button" aria-label={t('上一段', 'Previous section')} disabled={index <= 0}
              onClick={() => browse(segments[index - 1])}><ChevronLeft size={16} /></button>
            <label title={segment.title}>
              <b>{part(segment)} <ChevronDown size={12} aria-hidden /></b>
              <small>{segment.range}</small>
              <select aria-label={t('查看领读分段', 'Browse reading sections')} value={segment.id}
                onChange={e => browse(segments[e.target.selectedIndex])}>
                {segments.map(s => <option key={s.id} value={s.id}>{[part(s), s.range, s.title].filter(Boolean).join(' · ')}</option>)}
              </select>
            </label>
            <button type="button" aria-label={t('下一段', 'Next section')} disabled={index >= segments.length - 1}
              onClick={() => browse(segments[index + 1])}><ChevronRight size={16} /></button>
          </div>}

          <div className="lm-chips" ref={chips}>
            {visible.map(n => <button type="button" key={n.id} className="lm-chip" aria-controls={detailId}
              aria-current={n === main ? 'step' : undefined} aria-pressed={n === selected}
              data-aside={n === detour} title={[n.title, n.relation].filter(Boolean).join(' · ')}
              onClick={() => preview(n)}>{mark(n)}<span>{n.title}</span></button>)}
            {empty && <span>{empty.title}</span>}
          </div>
          <button type="button" ref={indexButton} className="lm-toggle" aria-expanded={overview} aria-controls={indexId}
            onClick={() => setOverview(!overview)} title={[range, countLabel].filter(Boolean).join(' · ')}>
            {overview ? <X size={16} /> : <ListTree size={16} />}
            {overview ? t('收起', 'Close') : countLabel}
          </button>
        </nav>

        <div className="lm-overview" id={indexId} ref={indexPanel} hidden={!overview}>
          <h3>{route.layout === 'parallel' ? t('并列视角', 'Parallel perspectives') : t('主线与分支', 'Main thread and branches')}
            {range && <small>{range}</small>}</h3>
          {nodes.map(n => {
            const anchor = nodes.find(p => p.id === n.parentId);
            return <button type="button" key={n.id} aria-pressed={selected === n} data-child={!!anchor} onClick={() => preview(n)}>
              {anchor ? <GitBranch size={15} /> : <span className="lm-dot" />}
              {mark(n)}<strong>{n.title}</strong>
              <span>{[anchor?.title, n.relation].filter(Boolean).join(' · ')}</span>
              <small>{n.sources.map(s => s.label).join(' / ')}</small>
            </button>;
          })}
        </div>

        <div className="lm-detail" id={detailId} ref={detail}>
          <div className="lm-locations">{location(true)}{location(false)}</div>
          {selected ? <div className="lm-body" aria-live="polite">
            <div className="lm-copy">
              <div className="lm-context">
                {selected !== main && selected !== detour && <span>
                  {seen.has(selected.id) ? t('已讲过', 'Discussed') : t('知识点预览', 'Preview')}
                </span>}
                {selected.question && !locationTitle?.includes(selected.title) && <strong>{selected.title}</strong>}
                {selected.subtitle && <em>{selected.subtitle}</em>}
                {renderStatus?.(selected)}
              </div>
              <h3>{selected.question || selected.title}</h3>
              {quiz ? <Recall key={selected.id} selected={selected} nodes={nodes} en={language === 'en'} />
                : <>
                  {selected.summary && <p>{selected.summary}</p>}
                  {(related || selected.relation) && <div className="lm-relation">
                    {related && <button type="button" onClick={() => preview(related)}>
                      {parent && <GitBranch size={14} />}{related.title}{!parent && <ArrowRight size={14} />}
                    </button>}
                    {selected.relation && <span>{selected.relation}</span>}
                  </div>}
                </>}
              <div className="lm-sources">
                {selected.sources.map((source, i) => {
                  const link = <><FileText size={14} aria-hidden /><span>{source.label}</span></>;
                  return onSource
                    ? <button type="button" key={i} title={source.quote} onClick={() => onSource(source, selected)}>
                        {link}<ArrowUpRight size={14} aria-hidden />
                      </button>
                    : <span key={i} title={source.quote}>{link}</span>;
                })}
              </div>
            </div>
            {!quiz && <ValleyIllustration node={selected} language={language} />}
          </div> : <div className="lm-no-topic">
            <p>{t('这一段没有单独标出的知识点。', 'No separate concepts are marked in this section.')}</p>
          </div>}
          <footer className="lm-footer">
            <div className="lm-progress">
              <span aria-hidden className="lm-track">
                {nodes.map(n => <i key={n.id} className={n === main ? 'now' : seen.has(n.id) ? 'done' : ''} />)}
              </span>
              {t('已讲', 'Discussed')} {covered} / {nodes.length}
            </div>
            <div className="lm-actions">
              {selected?.question && selected.summary && <button type="button" className="lm-button"
                aria-pressed={!!quiz} onClick={() => setRecallId(quiz ? undefined : selected.id)}>
                <PenLine size={15} />{quiz ? t('看答案', 'Reveal answer') : t('练一题', 'Try recall')}
              </button>}
              {((main && selected !== main) || (onReturn && (detour || position.detourLabel))) &&
                <button type="button" className="lm-button lm-back" onClick={main && selected !== main ? () => preview(main) : onReturn}>
                  <CornerUpLeft size={15} />{t('回到主线', 'Back to main')}
                </button>}
              {selected && renderActions?.(selected)}
              {segment && onSegment && (isMulti || !selected || !renderActions) &&
                <button type="button" className="lm-button lm-open" onClick={() => onSegment(segment.id)} disabled={segmentDisabled}>
                  {segmentActionLabel || t('打开这一段', 'Open section')}<ArrowRight size={15} />
                </button>}
            </div>
          </footer>
        </div>
      </div>
    </section>
  );
}
