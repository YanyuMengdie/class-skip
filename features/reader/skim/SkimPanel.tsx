import { defaultReadingModel, directReadingModel, isReadingModel, readingModelLabel, readingProviders, type ReadingModel } from '@/shared/readingModels';
import { ReadingApiSettings } from '@/shared/layout/ReadingApiSettings';
import { preferredReadingModel, readingCatalog, subscribeReadingConnection } from '@/services/readingConnection';
import { previousLearnerRequest } from '@/shared/i18n/explanationTranslation';
import { useReadingScroll } from '../mobile/useReadingScroll';
import { flushSync, createPortal } from 'react-dom';
import { MobileReadingSheet, useMobileReadingTools } from '../mobile/MobileReadingTools';
import type { ReadingLease } from '@/services/readingPresence';
import { isReadingStateFailure, readingStateFailure } from '@/services/readingSyncStatus';
import { useRecordLabels } from './useRecordLabels';
import { SkimRecordShelf, LectureSectionList, ReaderMapDialog, CloseReaderMap, type OpenRecord } from './SkimRecordShelf';
import { readerRoute, readingTrace, readerIntent, readingMapContext, mapTurn, readingMessageId as getStableMessageId } from '@/features/learningMap/readerMap';
import { useAppLanguage } from '@/shared/i18n/appLanguage';
import { ReadingMessage } from './ReadingMessage';
import { copyReadingFormula, pastedFormulaPrefix, ReadingFormulaPreview, splitFormulaDraft } from './readingFormula';
import { RecallEntry } from '@/features/reader/recall/RecallPractice';
import { messageExcerptPages } from '@/features/reader/understanding/messageTopics';
import { ReadingConversationRail } from './ReadingConversationRail';
import { PassageDialog, PassageMarkers, explainPassage, findPassageNote, passageNumber, passageSelection } from './PassageNotes';
import type { PassageExcerpt } from './PassageQuote';
import { TermBar, TermSwitch, useReadingTerms, useTermHighlights } from './ReadingTerms';
import { termSelection } from './termSelection';
import type { ReadingTerm } from './termPrompt';
import { currentTermLesson, pendingTermLesson, resumeReading, startTermLesson, termLessonAction, termLessonMessage, termLessonStep, type TermTeaching } from './termLesson';
import { readingVisualMode } from './readingVisuals';
import { includesTerm } from './termDraft';
import type { PassageNote } from '@/types';
import { ReadingWaitingCat } from './ReadingWaitingCat';
import { parseReadingResponse, type ReadingMedia } from './readingAids';
import { useStudyDraft } from '@/features/studySupport/useStudyDraft';
import { localizeText } from '@/shared/i18n/appLanguage';
import { useSupportSurface } from '@/features/studySupport/StudySupportContext';

import React, {
  useState,
  useRef,
  useEffect,
  useDeferredValue,
  useSyncExternalStore,
  useMemo,
  Component,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import ReactMarkdown from '@/shared/i18n/ExplanationMarkdown';
import type { Components } from 'react-markdown';
import remarkMath from 'remark-math';
import remarkGfm from 'remark-gfm';
import rehypeKatex from 'rehype-katex';
import { StudyMap, ChatMessage, Prerequisite, QuizData, SkimStage, DocType, SkimContentType, SkimAuxiliaryMaterial, SkimAuxiliaryMaterialRole, SkimAuxiliaryUseMode, SkimReadingRoute, SkimReadingRouteNode, SkimReadingMessageAnchor, SkimReadingAnchorKind, CloudSession, SkimStudyStyle, SkimExplanationVariantKey, SkimModuleTakeaway, SkimRecordDeck, SkimRecordCardState, LectureCaseLearningState } from '@/types';
import { Rocket, Send, Square, PencilLine, Map, MessageCircle, Bot, AlertCircle, HelpCircle, CheckCircle2, ShieldAlert, ArrowRight, BookOpen, BrainCircuit, Lightbulb, Lock, SkipForward, Move, ListChecks, ClipboardList, Loader2, ChevronDown, Upload, Trash2, ImagePlus, X, Maximize2, Minimize2, Folder, LayoutGrid, Link2, Plus, RefreshCw, Library, RotateCcw, Check, MoreHorizontal, ArrowDown } from 'lucide-react';
import { chatWithSkimAdaptiveTutor, generateContinuousLectureTurn, generateGatekeeperQuiz, generateModuleKnowledgeExtraction, generateModuleTakeaways, generateReadingTermGroups, generateSkimReadingRoute } from '@/services/geminiService';
import { ReadingAstraClientError, readingFailureMessage } from '@/services/readingAstraClient';
import { fetchFileFromUrl, readFileAsDataURL, extractPdfPageRange } from '@/lib/pdf/pdfUtils';
import { getMessageImages } from '@/lib/chat/messageUtils';
import { buildSkimRecordDeck, getNextSkimRecordCard, validateSkimReadingRoute } from './recordDeck';
import { repartitionRoute } from '@/features/learningMap/lectureSections';
import { LectureCaseArchive } from './LectureCaseArchive';
import {
  canRewriteSkimExplanation,
  createSkimExplanationState,
  getActiveSkimExplanationVariant,
  getDisplayedSkimMessageText,
  getDisplayedSkimReadingMedia,
  isLegacyRecordExplanationCandidate,
  resolveSkimExplanationPageBounds,
  shouldUseConnectedLectureExplanation,
  withActiveSkimExplanationVariant,
} from './skimExplanation';
import { formatSkimTakeawaysForNotebook } from './skimTakeaways';
import { useReplyArrival } from '@/features/reader/motion/useReplyArrival';
import { useReadingBookmark } from '@/features/reader/motion/useReadingBookmark';
import './readingConversation.css';
import { UnderstandingPanel } from '@/features/reader/understanding/UnderstandingPanel';
import type { UnderstandingSession } from '@/features/reader/understanding/readingUnderstanding';
import { prepareMessageUnderstanding } from '@/features/reader/understanding/understandingScope';

interface SkimPanelProps {
  renderPractice?: (card: import('@/types').SkimRecordCardState) => React.ReactNode;
  lectureName?: string;
  mobile?: boolean;
  pdfPanelPercent?: number;
  onPdfPanelPercentChange?: (percent: number) => void;
  onOpenRecord?: OpenRecord;
  mapMessageJump?: React.MutableRefObject<{ cardId:string; messageId:string } | null>;
  externalBusy?: boolean;
  beforeReadingTurn?: () => Promise<ReadingLease>;
  persistReadingTurn?: () => Promise<void>;
  readingSessionKey?: string;
  understandingGenerateTurn?: React.ComponentProps<typeof UnderstandingPanel>['generateTurn'];
  studyMap: StudyMap | null;
  isLoading: boolean;
  onSwitchToDeep: () => void;
  fullText: string | null;
  pdfDataUrl?: string | null; // NEW: Raw PDF Data
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  topHeight: number;
  setTopHeight: React.Dispatch<React.SetStateAction<number>>;
  focusMode: boolean;
  setFocusMode: React.Dispatch<React.SetStateAction<boolean>>;
  
  // Persisted state props
  stage: SkimStage;
  setStage: (stage: SkimStage) => void;
  quizData: QuizData | null;
  setQuizData: (data: QuizData | null) => void;
  
  // Doc Type
  docType: DocType;

  // Note Taking
  onNotebookAdd?: (text: string, category: 'skim') => void;

  /** 按所选模块数重新生成 studyMap（知识检查通过后可选）；
   *  contentOverride 为页码裁剪后的小 PDF（方案 A：地图只覆盖选中页）；返回新 map 供调用方直接用，绕开旧闭包 */
  onRegenerateStudyMap?: (moduleCount: number, contentOverride?: string) => Promise<StudyMap | null>;
  /** 当前学习地图的模块数（用于判断是否需要重新生成） */
  studyMapModuleCount?: number | null;
  /** 文档总页数（= slides.length），用于页码范围上限校验；拿不到时不做上限校验 */
  totalPages?: number;

  // 略读多会话（阶段一）：原 SkimPanel 内部态（模块数/节奏/页码范围）提升到 App 的「激活会话」，按 props 喂入，
  // 这样切换标签时 SkimPanel 不卸载、各段也各记各的。
  moduleCount: number;
  setModuleCount: (count: number) => void;
  skimPace: 'module' | 'part';
  setSkimPace: (pace: 'module' | 'part') => void;
  /** 阶段二：内容类型受控 prop（与 moduleCount/skimPace 同款，由 App 的激活会话持有） */
  contentType: SkimContentType;
  onContentTypeChange: (next: SkimContentType) => void;
  auxiliaryMaterial?: SkimAuxiliaryMaterial | null;
  onAuxiliaryMaterialChange?: (next: SkimAuxiliaryMaterial | null) => void;
  readingRoute?: SkimReadingRoute | null;
  onReadingRouteChange?: (next: SkimReadingRoute | null) => void;
  onRepartition?: (route: SkimReadingRoute) => void;
  mapSessionKey?: string;
  currentPage?: number;
  onJumpToPage?: (page: number) => void;
  cloudSessions?: CloudSession[];
  currentCloudSessionId?: string | null;
  pageRangeStart: number | null;
  setPageRangeStart: (v: number | null) => void;
  pageRangeEnd: number | null;
  setPageRangeEnd: (v: number | null) => void;
  /** 内部 isChatLoading 上抛给 App，让标签栏在「生成中」锁住切换 + 新建 */
  onLoadingChange?: (loading: boolean) => void;
  /** 方案 A：true = 本段为「+」新建段，跳过诊断开场，studyMap=null 时也直接显示配置区 */
  skipDiagnosis?: boolean;
  autoStartRequest?: string | null;
  onAutoStartConsumed?: () => void;
  /** 问答模式入口：点击切到独立 tutor viewMode（数据/逻辑全在 App 层，SkimPanel 只负责通知） */
  onStartTutorMode?: () => void;
  studyStyle: SkimStudyStyle;
  onStudyStyleChange: (next: SkimStudyStyle) => void;
  recordDeck?: SkimRecordDeck | null;
  onRecordDeckChange?: (next: SkimRecordDeck | null) => void;
  activeRecordCard?: SkimRecordCardState | null;
  pdfPageTexts?: string[];
  onOpenRecordShelf?: () => void;
  onCompleteRecord?: () => void;
  onUndoRecordComplete?: () => void;
  onOpenNextRecord?: () => void;
  caseLearning?: LectureCaseLearningState | null;
  onCaseLearningChange?: React.Dispatch<React.SetStateAction<LectureCaseLearningState | null>>;
  caseSourceId?: string;
}

/** 略读「页码范围」校验：返回错误文案，无错返回 null（含「全本」即两端皆空的情况） */
const getPageRangeError = (
  start: number | null,
  end: number | null,
  totalPages?: number
): string | null => {
  // 两端皆空 = 全本，合法
  if (start == null && end == null) return null;
  // 只填了一个
  if (start == null || end == null) return '请同时填写起始页和结束页（或都留空＝整本）';
  if (!Number.isInteger(start) || !Number.isInteger(end)) return '页码需为整数';
  if (start < 1 || end < 1) return '页码需 ≥ 1';
  // 仅当能拿到总页数时才做上限校验
  if (totalPages && totalPages > 0 && (start > totalPages || end > totalPages)) {
    return `页码不能超过总页数（${totalPages}）`;
  }
  if (start > end) return '起始页不能大于结束页';
  return null;
};

/** 略读配置区「页码范围」输入：Quiz 内联块与跳过弹窗两处共用，避免不一致 */
const PageRangeInput: React.FC<{
  start: number | null;
  end: number | null;
  onStartChange: (v: number | null) => void;
  onEndChange: (v: number | null) => void;
  totalPages?: number;
  /** 两处复用时用于隔离 input id，避免重复 id */
  idPrefix: string;
}> = ({ start, end, onStartChange, onEndChange, totalPages, idPrefix }) => {
  const error = getPageRangeError(start, end, totalPages);
  const parse = (raw: string): number | null => {
    const t = raw.trim();
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) ? Math.floor(n) : null;
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs text-stone-500">
        页码范围（留空＝整本{totalPages ? `，共 ${totalPages} 页` : ''}）
      </label>
      <div className="flex items-center gap-2">
        <input
          id={`${idPrefix}-page-start`}
          type="number"
          min={1}
          max={totalPages || undefined}
          inputMode="numeric"
          value={start ?? ''}
          onChange={(e) => onStartChange(parse(e.target.value))}
          placeholder="起"
          className="w-20 py-2 rounded-lg border-2 border-stone-200 focus:border-indigo-300 px-3 text-slate-700 text-sm bg-white"
        />
        <span className="text-stone-400 text-sm">—</span>
        <input
          id={`${idPrefix}-page-end`}
          type="number"
          min={1}
          max={totalPages || undefined}
          inputMode="numeric"
          value={end ?? ''}
          onChange={(e) => onEndChange(parse(e.target.value))}
          placeholder="止"
          className="w-20 py-2 rounded-lg border-2 border-stone-200 focus:border-indigo-300 px-3 text-slate-700 text-sm bg-white"
        />
        <span className="text-xs text-stone-400">页</span>
      </div>
      <p className="text-xs text-stone-500">使用阅读器显示的 PDF 页码，不是书内印刷页码。</p>
      {error && <p className="text-xs text-rose-500">{error}</p>}
    </div>
  );
};

type SkimReadingOptions = {
  readingScope?: { pageStart: number; pageEnd: number; cropped: boolean };
  skimGranularity?: 'fine' | 'standard' | 'coarse';
  studyMapBriefing?: string;
  moduleCount?: number;
  skimPace?: 'module' | 'part';
  auxiliaryMaterial?: {
    fileName: string;
    role: SkimAuxiliaryMaterialRole;
    useMode: SkimAuxiliaryUseMode;
    content: string;
  };
  recordScope?: {
    cardId: string;
    moduleIndex: number;
    partIndex?: number;
    title: string;
    moduleTitle: string;
    pageStart: number;
    pageEnd: number;
    summary: string;
    otherRecordDigests: Array<{
      moduleIndex: number;
      partIndex?: number;
      title: string;
      clarified: string[];
      unresolved: string[];
    }>;
  };
};

const AUXILIARY_ROLE_OPTIONS: Array<{ value: SkimAuxiliaryMaterialRole; label: string }> = [
  { value: 'reading', label: '课前阅读' },
  { value: 'paper', label: 'Paper' },
  { value: 'article', label: '文章' },
  { value: 'textbook', label: '教科书' },
  { value: 'other', label: '其他' },
];

const getAuxiliaryRoleLabel = (role: SkimAuxiliaryMaterialRole): string => (
  AUXILIARY_ROLE_OPTIONS.find((option) => option.value === role)?.label ?? '辅助材料'
);

const normalizeGeneratedLineBreaks = (text: string): string => (
  text.replace(/<br\s*\/?>|&lt;br\s*\/?&gt;/gi, '\n')
);

const SKIM_VARIANT_LABELS: Record<SkimExplanationVariantKey, string> = {
  'simple-standard': '简单版',
  'simple-interesting': '简单·有意思',
  'normal-standard': '正常讲',
  'normal-interesting': '有意思地讲',
};

const formatSkimPageRefs = (pages: number[]): string => {
  if (pages.length === 0) return '';
  if (pages.length === 1) return `第 ${pages[0]} 页`;
  const contiguous = pages.every((page, index) => index === 0 || page === pages[index - 1] + 1);
  return contiguous ? `第 ${pages[0]}–${pages.at(-1)} 页` : `第 ${pages.join('、')} 页`;
};

type SkimRouteOutlineItem = {
  id: string;
  messageId: string;
  level: 'module' | 'part';
  messageIndex: number;
  kind: SkimReadingAnchorKind;
  number: number | null;
  parentNumber?: number;
  title: string;
  pageLabel?: string;
  routeNodeId?: string;
};

type SkimRouteDisplayItem = {
  id: string;
  messageId: string;
  level: 'module' | 'part';
  kind: SkimReadingAnchorKind;
  prefix: string;
  title: string;
  pageLabel?: string;
  messageIndex: number;
};

const createSkimMessageId = (): string => (
  `skim-message-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
);

const getReadingAnchorPrefix = (kind: SkimReadingAnchorKind, index: number): string => {
  if (kind === 'section') return `Section ${index}`;
  if (kind === 'stage') return `Stage ${index}`;
  if (kind === 'naturalPart' || kind === 'paragraphGroup' || kind === 'part') return `Part ${index}`;
  return `Module ${index}`;
};

const isTopLevelReadingKind = (kind: SkimReadingAnchorKind): boolean => (
  kind === 'module' || kind === 'section' || kind === 'stage'
);

const getRouteNodeForAnchor = (
  route: SkimReadingRoute | null | undefined,
  anchor: Pick<SkimReadingMessageAnchor, 'kind' | 'index' | 'parentIndex' | 'routeNodeId'>
): SkimReadingRouteNode | null => {
  if (!route?.nodes?.length) return null;
  if (anchor.routeNodeId) {
    for (const node of route.nodes) {
      if (node.id === anchor.routeNodeId) return node;
      const child = (node.children ?? []).find((candidate) => candidate.id === anchor.routeNodeId);
      if (child) return child;
    }
  }
  if (isTopLevelReadingKind(anchor.kind)) {
    return route.nodes.find((node) => node.index === anchor.index) ?? null;
  }
  const parent = typeof anchor.parentIndex === 'number'
    ? route.nodes.find((node) => node.index === anchor.parentIndex)
    : null;
  return parent?.children?.find((node) => node.index === anchor.index) ?? null;
};

const getRouteNodePageLabel = (node: SkimReadingRouteNode | null): string | undefined => {
  if (!node) return undefined;
  if (node.pageLabel) return node.pageLabel;
  if (typeof node.pageStart !== 'number') return undefined;
  const end = typeof node.pageEnd === 'number' ? node.pageEnd : node.pageStart;
  return node.pageStart === end ? `${node.pageStart} 页` : `${node.pageStart}-${end} 页`;
};

const CHINESE_NUMERAL_MAP: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

const parseLooseOutlineNumber = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  if (trimmed === '十') return 10;
  const tenIndex = trimmed.indexOf('十');
  if (tenIndex >= 0) {
    const before = trimmed.slice(0, tenIndex);
    const after = trimmed.slice(tenIndex + 1);
    const tens = before ? CHINESE_NUMERAL_MAP[before] ?? 1 : 1;
    const ones = after ? CHINESE_NUMERAL_MAP[after] ?? 0 : 0;
    return tens * 10 + ones;
  }
  return CHINESE_NUMERAL_MAP[trimmed] ?? null;
};

const cleanRouteOutlineTitle = (title: string | undefined): string => {
  const cleaned = (title ?? '')
    .replace(/\*\*/g, '')
    .replace(/\((?:Pages?|页码|第)?\s*\d+\s*[-–—]\s*\d+\s*(?:页|Pages?)?\)/gi, '')
    .replace(/（(?:Pages?|页码|第)?\s*\d+\s*[-–—]\s*\d+\s*(?:页|Pages?)?）/gi, '')
    .replace(/\bPages?\s*\d+\s*[-–—]\s*\d+\b/gi, '')
    .replace(/[：:：\-\s]+$/g, '')
    .trim();
  return cleaned || '未命名段落';
};

const extractRouteOutlinePageLabel = (line: string): string | undefined => {
  const match =
    line.match(/\((?:Pages?|页码|第)?\s*(\d+)\s*[-–—]\s*(\d+)\s*(?:页|Pages?)?\)/i) ??
    line.match(/（(?:Pages?|页码|第)?\s*(\d+)\s*[-–—]\s*(\d+)\s*(?:页|Pages?)?）/i) ??
    line.match(/\bPages?\s*(\d+)\s*[-–—]\s*(\d+)\b/i);
  if (!match) return undefined;
  return `${match[1]}-${match[2]} 页`;
};

const isLikelySkimStyleFollowUp = (text: string): boolean => (
  /(讲|说)?(浅|深|细|详细|简单|短|短点|大白话)|换个说法|重讲|再讲|没懂|不懂|听不懂|举例|例子|为什么|什么意思|这句|这一点|上面|刚刚|前面/.test(text)
);

const isFormalSkimRouteTrigger = (text: string | null, hasExistingOutline: boolean): boolean => {
  if (!text) return !hasExistingOutline;
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return !hasExistingOutline;
  if (/前置知识已确认|结构化领读报告|开始正式|开始领读|开始带读|开始陪我顺序读懂/i.test(normalized)) {
    return true;
  }
  if (/^(继续|继续吧|继续。|继续！|继续!|next)$/i.test(normalized)) return true;
  if (isLikelySkimStyleFollowUp(normalized) && !/(下一个|下一段|下一\s*part|next\s*part|next\s*module)/i.test(normalized)) {
    return false;
  }
  return /(继续|下一段|下一个|下一\s*part|下一\s*module|next\s*part|next\s*module|往下|进入下)/i.test(normalized);
};

const getTopAnchorKind = (contentType: SkimContentType): SkimReadingAnchorKind => {
  if (contentType === 'paper') return 'section';
  if (contentType === 'article') return 'stage';
  return 'module';
};

const getChildAnchorKind = (contentType: SkimContentType): SkimReadingAnchorKind => {
  if (contentType === 'paper') return 'naturalPart';
  if (contentType === 'article') return 'paragraphGroup';
  return 'part';
};

const extractSkimReadingAnchors = (
  text: string,
  messageId: string,
  contentType: SkimContentType,
  initialParentNumber?: number
): SkimReadingMessageAnchor[] => {
  const lines = normalizeGeneratedLineBreaks(text)
    .split('\n')
    .map((line) => line
      .replace(/^#{1,6}\s*/, '')
      .replace(/^[-*]\s+/, '')
      .replace(/\*\*/g, '')
      .trim())
    .filter(Boolean);

  const anchors: SkimReadingMessageAnchor[] = [];
  const seen = new Set<string>();
  let parentNumber = initialParentNumber;

  for (const line of lines) {
    const topMatch =
      line.match(/^(?:Module|MODULE)\s*([0-9]+)\s*[:：.、·-]?\s*(.*)$/i) ??
      line.match(/^(?:Section|SECTION)\s*([0-9]+)\s*[:：.、·-]?\s*(.*)$/i) ??
      line.match(/^(?:Stage|STAGE)\s*([0-9]+)\s*[:：.、·-]?\s*(.*)$/i) ??
      line.match(/^模块\s*([0-9一二三四五六七八九十两]+)\s*[:：.、·-]?\s*(.*)$/i) ??
      line.match(/^第\s*([0-9一二三四五六七八九十两]+)\s*(?:个)?\s*(?:module|模块|section|节|stage|阶段)\s*[:：.、·-]?\s*(.*)$/i);
    if (topMatch && !/总结|takeaway|恭喜|完成|回顾/i.test(line)) {
      const index = parseLooseOutlineNumber(topMatch[1]);
      if (index != null) {
        parentNumber = index;
        const kind = getTopAnchorKind(contentType);
        const key = `${kind}-${index}`;
        if (!seen.has(key)) {
          seen.add(key);
          anchors.push({
            id: `${messageId}-${kind}-${index}`,
            kind,
            index,
            title: cleanRouteOutlineTitle(topMatch[2]),
            pageLabel: extractRouteOutlinePageLabel(line),
          });
        }
      }
      continue;
    }

    const partMatch =
      line.match(/^(?:Part|PART)\s*([0-9]+)\s*[:：.、·-]?\s*(.*)$/i) ??
      line.match(/^第\s*([0-9一二三四五六七八九十两]+)\s*(?:个)?\s*(?:part|部分|段)\s*[:：.、·-]?\s*(.*)$/i);
    if (partMatch) {
      const index = parseLooseOutlineNumber(partMatch[1]);
      if (index != null) {
        const kind = getChildAnchorKind(contentType);
        const key = `${kind}-${parentNumber ?? 'x'}-${index}`;
        if (!seen.has(key)) {
          seen.add(key);
          anchors.push({
            id: `${messageId}-${kind}-${parentNumber ?? 'x'}-${index}`,
            kind,
            index,
            ...(typeof parentNumber === 'number' ? { parentIndex: parentNumber } : {}),
            title: cleanRouteOutlineTitle(partMatch[2]),
            pageLabel: extractRouteOutlinePageLabel(line),
          });
        }
      }
    }
  }

  return anchors;
};

const createAnchorFromRouteNode = (
  node: SkimReadingRouteNode,
  messageId: string,
  parentIndex?: number
): SkimReadingMessageAnchor => ({
  id: `${messageId}-${node.id}`,
  kind: node.kind,
  index: node.index,
  ...(typeof parentIndex === 'number' ? { parentIndex } : {}),
  title: node.title,
  pageLabel: getRouteNodePageLabel(node),
  routeNodeId: node.id,
});

const getNextPlannedReadingAnchors = (
  route: SkimReadingRoute | null | undefined,
  existingItems: SkimRouteOutlineItem[],
  messageId: string,
  contentType: SkimContentType,
  skimPace: 'module' | 'part'
): SkimReadingMessageAnchor[] => {
  if (!route?.nodes?.length) return [];

  if (contentType === 'lecture' && skimPace === 'module') {
    const nextNode = route.nodes.find((node) => (
      !existingItems.some((item) => item.routeNodeId === node.id || (
        isTopLevelReadingKind(item.kind) && item.number === node.index
      ))
    ));
    return nextNode ? [createAnchorFromRouteNode(nextNode, messageId)] : [];
  }

  for (const parent of route.nodes) {
    const children = parent.children ?? [];
    if (children.length === 0) {
      const alreadyUsed = existingItems.some((item) => (
        item.routeNodeId === parent.id || (
          isTopLevelReadingKind(item.kind) && item.number === parent.index
        )
      ));
      if (!alreadyUsed) return [createAnchorFromRouteNode(parent, messageId)];
      continue;
    }

    const nextChild = children.find((child) => (
      !existingItems.some((item) => (
        item.routeNodeId === child.id || (
          !isTopLevelReadingKind(item.kind) &&
          item.parentNumber === parent.index &&
          item.number === child.index
        )
      ))
    ));
    if (!nextChild) continue;

    const parentAlreadyUsed = existingItems.some((item) => (
      item.routeNodeId === parent.id || (
        isTopLevelReadingKind(item.kind) && item.number === parent.index
      )
    ));
    return [
      ...(!parentAlreadyUsed ? [createAnchorFromRouteNode(parent, messageId)] : []),
      createAnchorFromRouteNode(nextChild, messageId, parent.index),
    ];
  }

  return [];
};

const getOutlineDedupeKey = (
  anchor: Pick<SkimReadingMessageAnchor, 'kind' | 'index' | 'parentIndex' | 'routeNodeId'>
): string => (
  anchor.routeNodeId ?? `${anchor.kind}-${anchor.parentIndex ?? 'root'}-${anchor.index}`
);

const countFormalSkimResponses = (messages: ChatMessage[]): number => {
  let previousUserText: string | null = null;
  let count = 0;

  messages.forEach((message) => {
    if (message.role === 'user') {
      previousUserText = message.text;
      return;
    }
    const isFormal =
      message.skimReadingFormal === true ||
      !!message.skimReadingAnchors?.length ||
      (message.skimReadingFormal !== false && isFormalSkimRouteTrigger(previousUserText, count > 0));
    if (isFormal) count += 1;
  });

  return count;
};

const resolveFormalSkimReadingAnchors = ({
  text,
  messageId,
  contentType,
  skimPace,
  readingRoute,
  existingItems,
  currentParentNumber,
}: {
  text: string;
  messageId: string;
  contentType: SkimContentType;
  skimPace: 'module' | 'part';
  readingRoute?: SkimReadingRoute | null;
  existingItems: SkimRouteOutlineItem[];
  currentParentNumber?: number;
}): SkimReadingMessageAnchor[] => {
  let anchors = extractSkimReadingAnchors(
    text,
    messageId,
    contentType,
    currentParentNumber
  );

  // 回复里明确写出的 Module/Part 才是事实；规划路线只负责为无标题的正式回复补标签。
  if (anchors.length === 0) {
    anchors = getNextPlannedReadingAnchors(
      readingRoute,
      existingItems,
      messageId,
      contentType,
      skimPace
    );
  }

  if (contentType === 'lecture' && skimPace === 'module') {
    anchors = anchors.filter((anchor) => isTopLevelReadingKind(anchor.kind));
  }

  return anchors.map((anchor) => {
    const routeNode = getRouteNodeForAnchor(readingRoute, anchor);
    return {
      ...anchor,
      ...(routeNode ? {
        routeNodeId: routeNode.id,
        title: anchor.title === '未命名段落' ? routeNode.title : anchor.title,
        pageLabel: anchor.pageLabel ?? getRouteNodePageLabel(routeNode),
      } : {}),
    };
  });
};

const buildSkimRouteOutline = (
  messages: ChatMessage[],
  contentType: SkimContentType,
  skimPace: 'module' | 'part',
  readingRoute?: SkimReadingRoute | null
): SkimRouteOutlineItem[] => {
  const items: SkimRouteOutlineItem[] = [];
  let previousUserText: string | null = null;
  let currentParentNumber: number | undefined;
  let formalResponseCount = 0;
  const seen = new Set<string>();

  messages.forEach((message, index) => {
    if (message.role === 'user') {
      previousUserText = message.text;
      return;
    }

    const messageId = getStableMessageId(message, index);
    const isFormal =
      message.skimReadingFormal === true ||
      !!message.skimReadingAnchors?.length ||
      (message.skimReadingFormal !== false && isFormalSkimRouteTrigger(previousUserText, formalResponseCount > 0));
    if (!isFormal) return;

    let anchors = message.skimReadingAnchors?.length
      ? message.skimReadingAnchors.map((anchor) => {
          const routeNode = getRouteNodeForAnchor(readingRoute, anchor);
          return {
            ...anchor,
            ...(routeNode ? {
              routeNodeId: routeNode.id,
              title: anchor.title === '未命名段落' ? routeNode.title : anchor.title,
              pageLabel: anchor.pageLabel ?? getRouteNodePageLabel(routeNode),
            } : {}),
          };
        })
      : resolveFormalSkimReadingAnchors({
          text: message.text,
          messageId,
          contentType,
          skimPace,
          readingRoute,
          existingItems: items,
          currentParentNumber,
        });

    if (contentType === 'lecture' && skimPace === 'module') {
      anchors = anchors.filter((anchor) => isTopLevelReadingKind(anchor.kind));
    }

    anchors.forEach((anchor) => {
      const enrichedAnchor = anchor;
      if (isTopLevelReadingKind(enrichedAnchor.kind)) {
        currentParentNumber = enrichedAnchor.index;
      }

      const key = getOutlineDedupeKey(enrichedAnchor);
      if (seen.has(key)) return;
      seen.add(key);
      items.push({
        id: enrichedAnchor.id,
        messageId,
        level: isTopLevelReadingKind(enrichedAnchor.kind) ? 'module' : 'part',
        messageIndex: index,
        kind: enrichedAnchor.kind,
        number: enrichedAnchor.index,
        parentNumber: enrichedAnchor.parentIndex,
        title: enrichedAnchor.title,
        pageLabel: enrichedAnchor.pageLabel,
        routeNodeId: enrichedAnchor.routeNodeId,
      });
    });
    formalResponseCount += 1;
  });

  return items;
};

const buildTableAnnotationHtml = (table: HTMLTableElement): string => {
  const clone = table.cloneNode(true) as HTMLTableElement;
  clone.removeAttribute('class');
  clone.setAttribute(
    'style',
    'width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px;line-height:1.5;color:#1f2937;'
  );

  clone.querySelectorAll('thead').forEach((thead) => {
    thead.removeAttribute('class');
    thead.setAttribute('style', 'background:#f5f5f4;');
  });
  clone.querySelectorAll('tr').forEach((row) => {
    row.removeAttribute('class');
  });
  clone.querySelectorAll('th').forEach((cell) => {
    cell.removeAttribute('class');
    cell.setAttribute(
      'style',
      'border-bottom:1px solid #d6d3d1;padding:10px 12px;text-align:left;vertical-align:top;font-weight:700;color:#44403c;'
    );
  });
  clone.querySelectorAll('td').forEach((cell) => {
    cell.removeAttribute('class');
    cell.setAttribute(
      'style',
      'border-bottom:1px solid #e7e5e4;padding:12px;vertical-align:top;word-break:break-word;overflow-wrap:anywhere;'
    );
  });
  clone.querySelectorAll('p').forEach((paragraph) => {
    paragraph.setAttribute('style', `${paragraph.getAttribute('style') || ''};margin:0 0 8px;`);
  });

  return `<div data-skim-table-note="true" style="width:100%;overflow:auto;">${clone.outerHTML}</div>`;
};

const handleMarkdownTableDragStart = (event: React.DragEvent<HTMLElement>) => {
  const wrapper = event.currentTarget.closest('[data-skim-table-wrapper="true"]');
  const table = wrapper?.querySelector('table');
  if (!table) return;

  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData('text/html', buildTableAnnotationHtml(table));
  event.dataTransfer.setData('text/plain', table.innerText);
};

const AUXILIARY_USE_MODE_OPTIONS: Array<{ value: SkimAuxiliaryUseMode; label: string; hint: string }> = [
  { value: 'necessary', label: '只在必要时引用', hint: '最稳，不硬凑。' },
  { value: 'active', label: '积极关联', hint: '更主动找联系。' },
];

const buildFolderCounts = (sessions: CloudSession[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const session of sessions) {
    if (session.type === 'file' && session.parentId) counts[session.parentId] = (counts[session.parentId] ?? 0) + 1;
  }
  return counts;
};

const MarkdownComponents: Components = {
    h1: ({node, ...props}) => <h1 className="text-xl font-bold text-slate-900 mt-6 mb-4" {...props} />,
    h2: ({node, ...props}) => <h2 className="text-lg font-bold text-slate-800 mt-5 mb-3 border-b border-stone-100 pb-2" {...props} />,
    h3: ({node, ...props}) => <h3 className="text-base font-bold text-indigo-700 mt-4 mb-2" {...props} />,
    ul: ({node, ...props}) => <ul className="list-disc list-outside ml-5 space-y-2 my-2 text-slate-700 [td_&]:my-1 [td_&]:space-y-1" {...props} />,
    ol: ({node, ...props}) => <ol className="list-decimal list-outside ml-5 space-y-2 my-2 text-slate-700 [td_&]:my-1 [td_&]:space-y-1" {...props} />,
    li: ({node, ...props}) => <li className="pl-1 leading-relaxed [td_&]:leading-6" {...props} />,
    strong: ({node, ...props}) => <strong className="font-bold text-indigo-900 bg-indigo-50 px-1 rounded" {...props} />,
    blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-indigo-300 pl-4 py-1 my-4 bg-stone-50 italic text-slate-600 rounded-r-lg" {...props} />,
    // --- TABLE STYLES ---
    table: ({node, ...props}) => (
      <div data-skim-table-wrapper="true" className="group/skim-table relative my-5 w-full rounded-xl border border-stone-200 bg-white shadow-sm">
        <div
          role="button"
          tabIndex={0}
          draggable
          title="拖到左侧页面，生成表格笔记"
          onDragStart={handleMarkdownTableDragStart}
          className="absolute right-2 top-2 z-10 inline-flex cursor-grab select-none items-center gap-1 rounded-lg bg-slate-900/90 px-2 py-1 text-[11px] font-bold text-white shadow-lg opacity-0 transition-opacity active:cursor-grabbing group-hover/skim-table:opacity-100"
        >
          <Move className="h-3 w-3" />
          拖到页面
        </div>
        <div className="w-full overflow-x-auto overflow-y-hidden rounded-xl custom-scrollbar">
          <table className="min-w-[720px] border-collapse text-left text-sm text-stone-700" {...props} />
        </div>
      </div>
    ),
    p: ({node, ...props}) => <p className="mb-3 leading-7 text-slate-700 [td_&]:mb-1 [td_&]:leading-6 [th_&]:mb-0 [th_&]:leading-5" {...props} />,
    thead: ({node, ...props}) => (
      <thead className="bg-stone-100 text-xs font-bold text-stone-700" {...props} />
    ),
    th: ({node, ...props}) => (
      <th className="min-w-[180px] border-b border-r border-stone-200 px-4 py-3 align-top leading-5 last:border-r-0" {...props} />
    ),
    td: ({node, ...props}) => (
      <td className="min-w-[180px] border-b border-r border-stone-100 px-4 py-3 align-top leading-6 break-words last:border-r-0" {...props} />
    ),
    tr: ({node, ...props}) => (
      <tr className="hover:bg-stone-50/50 transition-colors" {...props} />
    ),
};

/** 「发给导读」时追加在草稿前传给模型；用户气泡仍仅展示草稿原文 */
const SKIM_DRAFT_GUIDE_PREFIX =
  '【请点评我对本模块的理解（不用重复全文，可指出偏差与补充）】';

/** 略读草稿预览：KaTeX 解析失败时降级为纯文本，不抛错打断输入 */
class TakeawaysDraftMarkdownPreview extends Component<
  { markdown: string },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidUpdate(prev: { markdown: string }) {
    if (prev.markdown !== this.props.markdown) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[TakeawaysDraftMarkdownPreview]', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700 font-sans">
          {this.props.markdown}
        </pre>
      );
    }
    return (
      <div data-preserve-language="true">
        <ReactMarkdown
          components={MarkdownComponents}
          remarkPlugins={[remarkMath, remarkGfm]}
          rehypePlugins={[rehypeKatex]}
          className="text-xs text-slate-700"
        >
          {this.props.markdown}
        </ReactMarkdown>
      </div>
    );
  }
}

export const SkimPanel: React.FC<SkimPanelProps> = ({
  lectureName, renderPractice,
  mobile = false,
  pdfPanelPercent = 40,
  onPdfPanelPercentChange,
  onOpenRecord,
  mapMessageJump,
  externalBusy = false,
  beforeReadingTurn,
  persistReadingTurn,
  studyMap,
  isLoading,
  onSwitchToDeep,
  fullText,
  pdfDataUrl,
  messages,
  setMessages,
  topHeight,
  setTopHeight,
  focusMode,
  setFocusMode,
  stage,
  setStage,
  quizData,
  setQuizData,
  docType,
  onNotebookAdd,
  onRegenerateStudyMap,
  studyMapModuleCount = null,
  totalPages,
  // 略读多会话（阶段一）：以下原内部态改为受控 props。别名回旧内部名，使既有用法零改动。
  moduleCount: selectedModuleCount,
  setModuleCount: setSelectedModuleCount,
  skimPace,
  setSkimPace,
  contentType: skimContentType,
  onContentTypeChange: setSkimContentType,
  auxiliaryMaterial,
  onAuxiliaryMaterialChange,
  readingRoute = null,
  onReadingRouteChange,
  onRepartition,
  mapSessionKey,
  cloudSessions = [],
  currentCloudSessionId = null,
  pageRangeStart,
  setPageRangeStart,
  pageRangeEnd,
  setPageRangeEnd,
  onLoadingChange,
  skipDiagnosis = false,
  autoStartRequest = null,
  onAutoStartConsumed,
  onStartTutorMode,
  studyStyle,
  onStudyStyleChange,
  recordDeck = null,
  onRecordDeckChange,
  activeRecordCard = null,
  pdfPageTexts = [],
  currentPage = 1,
  onJumpToPage,
  onOpenRecordShelf,
  onCompleteRecord,
  onUndoRecordComplete,
  onOpenNextRecord,
  caseLearning = null,
  onCaseLearningChange,
  caseSourceId = 'local-document',
  readingSessionKey = caseSourceId,
  understandingGenerateTurn,
}) => {
  const { language } = useAppLanguage();
  const recordLabels = useRecordLabels(studyStyle === 'records' ? recordDeck : null, language);
  const [input, setInput, saveInputDraft] = useStudyDraft(`skim:${readingSessionKey}:${studyStyle}:${activeRecordCard?.id ?? ''}`);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const autoStartSeenRef = useRef<string | null>(null);
  const [explanationGenerationError, setExplanationGenerationError] = useState<string | null>(null);
  const [localPrereqs, setLocalPrereqs] = useState<Prerequisite[]>([]);
  const [understandingSelection, setUnderstandingSelection] = useState<{ scope: string; messageId: string } | null>(null);
  const [understandingBusy, setUnderstandingBusy] = useState(false);
  const understandingTriggerRef = useRef<{ element: HTMLButtonElement; scope: string } | null>(null);
  const understandingScope = `${readingSessionKey}:${studyStyle}:${activeRecordCard?.id ?? ''}`;
  const understandingScopeRef = useRef(understandingScope);
  understandingScopeRef.current = understandingScope;
  const [mapScope, setMapScope] = useState<string | null>(null);
  const mapIdentity = mapSessionKey ?? understandingScope;
  // A saved session can be in reading mode before its section list was generated.
  // Its top-level messages are history, not a conversation for the missing section.
  const needsSection = stage === 'reading' && studyStyle === 'records' && !activeRecordCard;
  const mapOpen = mapScope === mapIdentity && stage === 'reading' && !needsSection;
  useEffect(() => { setMapScope(null); }, [mapIdentity,stage]);
  const understandingAnchor = understandingSelection?.scope === understandingScope
    ? messages.find((message, index) => getStableMessageId(message, index) === understandingSelection.messageId)
    : undefined;
  const activeUnderstanding = understandingAnchor?.skimUnderstanding;
  useEffect(() => {
    setUnderstandingSelection(previous => previous?.scope === understandingScope ? previous : null);
  }, [understandingScope]);
  useEffect(() => {
    if (activeUnderstanding) return;
    const trigger = understandingTriggerRef.current;
    understandingTriggerRef.current = null;
    if (trigger?.scope === understandingScope && trigger.element.isConnected && !trigger.element.disabled) {
      trigger.element.focus({ preventScroll: true });
    }
  }, [activeUnderstanding?.id, understandingScope]);

  // Quiz State
  const [quizSelectedOption, setQuizSelectedOption] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [isRegeneratingMap, setIsRegeneratingMap] = useState(false);
  const [isGeneratingRoute, setIsGeneratingRoute] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const recordOpeningStartedRef = useRef<string | null>(null);
  const [showGranularityModal, setShowGranularityModal] = useState(false);
  const [routeOutlineOpen, setRouteOutlineOpen] = useState(false);
  const [readingToolsOpen, setReadingToolsOpen] = useState(false);
  const readingToolsRef = useRef<HTMLDivElement>(null);
  const compactReading = !mobile && stage === 'reading';
  const mobileTools = useMobileReadingTools();
  const mobileImmersive = mobile && stage === 'reading';
  const [mobileAskOpen, setMobileAskOpen] = useState(false);
  useEffect(() => { setMobileAskOpen(false); }, [readingSessionKey, stage]);

  useEffect(() => {
    setReadingToolsOpen(false);
    setRouteOutlineOpen(false);
  }, [readingSessionKey, stage]);
  useEffect(() => {
    if (!compactReading || (!readingToolsOpen && !routeOutlineOpen)) return;
    const dismiss = (event: PointerEvent) => {
      if (!readingToolsRef.current?.contains(event.target as Node)
        && !(event.target as Element).closest?.('.reader-outline-popover')) {
        setReadingToolsOpen(false);
        setRouteOutlineOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setReadingToolsOpen(false); setRouteOutlineOpen(false); }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape); };
  }, [readingToolsOpen, routeOutlineOpen, compactReading]);
  const [activeRouteItemId, setActiveRouteItemId] = useState<string | null>(null);
  /** 阶段4b 防线：paper/文章模式下原文（pdfDataUrl）未就位时的友好提示，挡住"开始陪读" */
  const [companionGuardNotice, setCompanionGuardNotice] = useState<string | null>(null);
  const [auxiliaryPickerOpen, setAuxiliaryPickerOpen] = useState(false);
  const [auxiliaryFolderId, setAuxiliaryFolderId] = useState<'all' | string>('all');
  const [auxiliaryContent, setAuxiliaryContent] = useState<string | null>(null);
  const [auxiliaryLoading, setAuxiliaryLoading] = useState(false);
  const [auxiliaryError, setAuxiliaryError] = useState<string | null>(null);
  // 阶段 2：内容类型改为受控 prop（contentType / onContentTypeChange），由 App 的激活会话持有并持久化。
  // 上方解构已把它们别名回 skimContentType / setSkimContentType，故下方控件 JSX 零改动。
  const CONTENT_TYPE_OPTIONS: { value: SkimContentType; label: string }[] = [
    { value: 'lecture', label: 'Lecture / 讲义' },
    { value: 'paper', label: '论文 / Paper' },
    { value: 'article', label: '文章' },
  ];
  const MODULE_OPTIONS = [2, 3, 4, 5, 6, 7];
  const pageRangeError = getPageRangeError(pageRangeStart, pageRangeEnd, totalPages);
  const configuredRangeStart = pageRangeStart ?? 1;
  const configuredRangeEnd = pageRangeEnd ?? totalPages ?? pdfPageTexts.length;
  const auxiliaryFolders = useMemo(
    () => cloudSessions.filter((session) => session.type === 'folder'),
    [cloudSessions]
  );
  const auxiliaryFileSessions = useMemo(
    () => cloudSessions.filter((session) => (
      session.type === 'file' && session.fileUrl && session.id !== currentCloudSessionId
    )),
    [cloudSessions, currentCloudSessionId]
  );
  const auxiliaryFolderCounts = useMemo(
    () => buildFolderCounts(auxiliaryFileSessions),
    [auxiliaryFileSessions]
  );
  const visibleAuxiliaryFiles = useMemo(
    () => auxiliaryFileSessions.filter((session) => (
      auxiliaryFolderId === 'all' || session.parentId === auxiliaryFolderId
    )),
    [auxiliaryFileSessions, auxiliaryFolderId]
  );
  const routeOutlineItems = useMemo(
    () => buildSkimRouteOutline(messages, skimContentType, skimPace, readingRoute),
    [messages, readingRoute, skimContentType, skimPace]
  );
  const displayRouteOutlineItems = useMemo<SkimRouteDisplayItem[]>(() => (
    routeOutlineItems.map((item) => ({
      id: item.id,
      messageId: item.messageId,
      level: item.level,
      kind: item.kind,
      prefix: getReadingAnchorPrefix(item.kind, item.number ?? 0),
      title: item.title,
      pageLabel: item.pageLabel,
      messageIndex: item.messageIndex,
    }))
  ), [routeOutlineItems]);
  const latestRouteItem = displayRouteOutlineItems.at(-1) ?? null;
  const nextRecordCard = activeRecordCard && recordDeck
    ? getNextSkimRecordCard(recordDeck, activeRecordCard.id)
    : null;
  const selectedAuxiliaryRole = auxiliaryMaterial?.role ?? 'reading';
  const selectedAuxiliaryUseMode = auxiliaryMaterial?.useMode ?? 'necessary';
  useEffect(() => {
    if (auxiliaryFolderId === 'all') return;
    if (auxiliaryFolders.some((folder) => folder.id === auxiliaryFolderId)) return;
    setAuxiliaryFolderId('all');
  }, [auxiliaryFolderId, auxiliaryFolders]);

  useEffect(() => {
    if (!auxiliaryMaterial) {
      setAuxiliaryContent(null);
      setAuxiliaryLoading(false);
      setAuxiliaryError(null);
      return;
    }

    const session = auxiliaryFileSessions.find((item) => item.id === auxiliaryMaterial.cloudSessionId);
    if (!session?.fileUrl) {
      setAuxiliaryContent(null);
      setAuxiliaryLoading(false);
      setAuxiliaryError('找不到这份辅助材料，请重新选择。');
      return;
    }

    let cancelled = false;
    setAuxiliaryLoading(true);
    setAuxiliaryError(null);

    (async () => {
      try {
        const file = await fetchFileFromUrl(session.fileUrl, session.fileName || auxiliaryMaterial.fileName);
        const dataUrl = await readFileAsDataURL(file);
        if (!cancelled) setAuxiliaryContent(dataUrl);
      } catch (error) {
        console.warn('辅助材料读取失败', error);
        if (!cancelled) {
          setAuxiliaryContent(null);
          setAuxiliaryError('辅助材料加载失败，领读会先按当前 PDF 继续。');
        }
      } finally {
        if (!cancelled) setAuxiliaryLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auxiliaryMaterial?.cloudSessionId, auxiliaryMaterial?.fileName, auxiliaryFileSessions]);
  const contentTypeSelector = (
    <div className="flex flex-col gap-2">
      <label className="text-xs text-stone-500">你读的是什么？</label>
      <div className="grid grid-cols-3 gap-2">
        {CONTENT_TYPE_OPTIONS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => setSkimContentType(value)}
            className={`py-2 px-2 rounded-xl text-xs font-bold border-2 transition-all ${
              skimContentType === value
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-stone-200 hover:border-indigo-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
  const studyStyleSelector = studyStyle === 'records' && (recordDeck || stage === 'reading') ? null : (
    <div className="flex flex-col gap-2">
      <label className="text-xs text-stone-500">学习方式</label>
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1">
        <button
          type="button"
          onClick={() => onStudyStyleChange('continuous')}
          className={`rounded-lg px-3 py-2.5 text-left transition-colors ${studyStyle === 'continuous'
            ? 'bg-white text-slate-900 shadow-sm'
            : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span className="block text-xs font-black">整段式学习</span>
          <span className="mt-0.5 block text-[10px] leading-4 opacity-70">保留现在的连续领读对话</span>
        </button>
        <button
          type="button"
          onClick={() => onStudyStyleChange('records')}
          className={`rounded-lg px-3 py-2.5 text-left transition-colors ${studyStyle === 'records'
            ? 'bg-indigo-600 text-white shadow-sm'
            : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-black"><Library className="h-3.5 w-3.5" />分段式</span>
          <span className="mt-0.5 block text-[10px] leading-4 opacity-80">先选 Module / Part，再进入学习</span>
        </button>
      </div>
      {caseLearning && <button type="button" onClick={() => onStudyStyleChange('case')} className="reluctant-back text-sm">
        查看已有案例式领读 · 仅供回看
      </button>}

    </div>
  );
  const readingScopeSelector = (idPrefix: string) => (
    <div className="flex flex-col gap-3">
      {(skimContentType === 'lecture' || studyStyle === 'records') && <>
        {skimContentType === 'lecture' ? <>
          <label htmlFor={`${idPrefix}-modules`} className="text-xs text-stone-500">领读分成几段（2～7）</label>
          <select id={`${idPrefix}-modules`} value={selectedModuleCount} onChange={event => setSelectedModuleCount(Number(event.target.value))} className="w-full rounded-xl border-2 border-stone-200 bg-white px-4 py-2.5 text-sm text-slate-700">
            {MODULE_OPTIONS.map(n => <option key={n} value={n}>{n} 个模块</option>)}
          </select>
        </> : <p className="text-xs leading-5 text-stone-500">按原文章节或作者思路自动分组，解读方法不变。</p>}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-xs text-stone-500">分段大小</legend>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="radio" name={`${idPrefix}-pace`} checked={skimPace === 'module'} onChange={() => setSkimPace('module')} className="accent-indigo-600" />{skimContentType === 'lecture' ? '一次一个 module' : '大段 / Module'}</label>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="radio" name={`${idPrefix}-pace`} checked={skimPace === 'part'} onChange={() => setSkimPace('part')} className="accent-indigo-600" />{skimContentType === 'lecture' ? '一次一个 part' : '小段 / Part'}</label>
          </div>
        </fieldset>
      </>}
      <PageRangeInput start={pageRangeStart} end={pageRangeEnd} onStartChange={setPageRangeStart} onEndChange={setPageRangeEnd} totalPages={totalPages} idPrefix={idPrefix} />
    </div>
  );
  const auxiliaryMaterialSelector = (
    <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-800">
            <Link2 className="h-3.5 w-3.5" />
            联合辅助材料（可选）
          </p>
          <p className="mt-1 text-[11px] leading-5 text-slate-500">
            当前 PDF 仍是主线，辅助材料只作为课前阅读、paper 或文章背景。
          </p>
        </div>
        {auxiliaryMaterial && onAuxiliaryMaterialChange && (
          <button
            type="button"
            onClick={() => onAuxiliaryMaterialChange(null)}
            className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-400 hover:bg-white hover:text-rose-500"
          >
            移除
          </button>
        )}
      </div>

      {auxiliaryMaterial ? (
        <div className="mt-3 rounded-lg border border-indigo-100 bg-white p-3">
          <p className="truncate text-sm font-bold text-slate-800">{auxiliaryMaterial.fileName}</p>
          <p className="mt-1 text-[11px] font-bold text-slate-400">
            {auxiliaryLoading
              ? '正在准备辅助材料...'
              : auxiliaryError
                ? auxiliaryError
                : '已准备好，领读时会在相关处补充。'}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <select
              value={selectedAuxiliaryRole}
              onChange={(event) => onAuxiliaryMaterialChange?.({ ...auxiliaryMaterial, role: event.target.value as SkimAuxiliaryMaterialRole, useMode: selectedAuxiliaryUseMode })}
              className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-indigo-300"
            >
              {AUXILIARY_ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setAuxiliaryPickerOpen(true)}
              className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
            >
              更换
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {AUXILIARY_USE_MODE_OPTIONS.map((option) => {
              const active = selectedAuxiliaryUseMode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onAuxiliaryMaterialChange?.({ ...auxiliaryMaterial, useMode: option.value })}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                      : 'border-stone-200 bg-white text-slate-500 hover:border-indigo-200 hover:bg-indigo-50/50'
                  }`}
                >
                  <span className="block text-[11px] font-bold">{option.label}</span>
                  <span className="mt-0.5 block text-[10px] opacity-70">{option.hint}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[10px] leading-4 text-slate-400">
            这个设置只影响之后生成的领读内容。
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAuxiliaryPickerOpen(true)}
          disabled={!onAuxiliaryMaterialChange}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          选择辅助材料
        </button>
      )}
    </div>
  );
  const pageRangeLabel =
    pageRangeStart != null && pageRangeEnd != null
      ? `${pageRangeStart}-${pageRangeEnd} 页`
      : '整份资料';
  useEffect(() => {
    setRouteError(null);
  }, [readingSessionKey, skimContentType, pageRangeLabel, selectedModuleCount, skimPace, studyStyle]);
  const buildAuxiliaryReadingOption = (): SkimReadingOptions['auxiliaryMaterial'] | undefined => {
    if (!auxiliaryMaterial || !auxiliaryContent) return undefined;
    return {
      fileName: auxiliaryMaterial.fileName,
      role: auxiliaryMaterial.role,
      useMode: auxiliaryMaterial.useMode ?? 'necessary',
      content: auxiliaryContent,
    };
  };
  const recordRangeStart = pageRangeStart ?? 1;
  const recordRangeEnd = pageRangeEnd ?? totalPages ?? pdfPageTexts.length;
  const sectionCount = Math.min(selectedModuleCount,Math.max(1,recordRangeEnd-recordRangeStart+1));
  const buildLectureReadingOptions = (effectiveMap: StudyMap | null = studyMap): SkimReadingOptions | undefined => {
    if (studyStyle === 'records' && activeRecordCard) {
      const otherRecordDigests = recordDeck
        ? recordDeck.orderedCardIds
            .filter((cardId) => cardId !== activeRecordCard.id)
            .map((cardId) => recordDeck.cards[cardId])
            .filter((card): card is SkimRecordCardState => Boolean(card?.digest))
            .map((card) => ({
              moduleIndex: card.moduleIndex,
              ...(card.partIndex == null ? {} : { partIndex: card.partIndex }),
              title: card.title,
              clarified: card.digest?.clarified ?? [],
              unresolved: card.digest?.unresolved ?? [],
            }))
        : [];
      return {
        auxiliaryMaterial: buildAuxiliaryReadingOption(),
        recordScope: {
          cardId: activeRecordCard.id,
          moduleIndex: activeRecordCard.moduleIndex,
          ...(activeRecordCard.partIndex == null ? {} : { partIndex: activeRecordCard.partIndex }),
          title: activeRecordCard.title,
          moduleTitle: activeRecordCard.moduleTitle,
          pageStart: activeRecordCard.pageStart,
          pageEnd: activeRecordCard.pageEnd,
          summary: activeRecordCard.summary,
          otherRecordDigests,
        },
      };
    }
    if (skimContentType !== 'lecture') return { auxiliaryMaterial: buildAuxiliaryReadingOption() };
    return {
      moduleCount: sectionCount,
      studyMapBriefing: readingRoute?.originalSections
        ? readingRoute.nodes.map(n => `Module ${n.index} · P${n.pageStart}–${n.pageEnd} · ${n.title}`).join('\n')
        : sectionCount===selectedModuleCount ? effectiveMap?.initialBriefing : undefined,
      skimPace,
      auxiliaryMaterial: buildAuxiliaryReadingOption(),
    };
  };
  const routeMatchesCurrentSetup = (route: SkimReadingRoute | null | undefined): boolean => {
    if (!route || route.kind !== skimContentType) return false;
    if ((route.pageRangeLabel || '整份资料') !== pageRangeLabel) return false;
    if (skimContentType !== 'lecture') return route.skimPace === skimPace;
    return route.moduleCount === sectionCount && route.skimPace === skimPace;
  };
  const mapMaterial = {source:pdfDataUrl||fullText,pages:pdfPageTexts,pageStart:recordRangeStart,pageEnd:recordRangeEnd};
  const fitRequestedSections = (route: SkimReadingRoute | null) => {
    if (!route?.conceptMap || route.kind!=='lecture') return route;
    if (route.nodes.length===sectionCount && validateSkimReadingRoute(route, recordRangeStart, recordRangeEnd).valid) {
      return {...route,moduleCount:sectionCount};
    }
    return repartitionRoute(route,mapMaterial,sectionCount,language==='en');
  };
  const buildPageIndexedText = (): string => {
    if (pdfPageTexts.length === 0 || recordRangeEnd < recordRangeStart) return '';
    return pdfPageTexts
      .slice(recordRangeStart - 1, recordRangeEnd)
      .map((pageText, index) => `[应用内第 ${recordRangeStart + index} 页]\n${pageText?.trim() || '（本页没有可提取文字，请结合 PDF 画面判断。）'}`)
      .join('\n\n')
      .slice(0, 150000);
  };
  const buildPageRangeContentOverride = async (): Promise<string | undefined> => {
    if (
      pageRangeStart != null &&
      pageRangeEnd != null &&
      !pageRangeError &&
      pdfDataUrl?.startsWith('data:application/pdf')
    ) {
      try {
        return await extractPdfPageRange(pdfDataUrl, pageRangeStart, pageRangeEnd);
      } catch (error) {
        console.error('页码裁剪失败，回退整本', error);
      }
    }
    return undefined;
  };
  const companionSourceCache = useRef<{ source: string; ranges: globalThis.Map<string, Promise<string>> }>({ source: '', ranges: new globalThis.Map<string, Promise<string>>() });
  const prepareCompanionSource = async (start: number, end: number): Promise<string> => {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > configuredRangeEnd) {
      throw new Error('本次页码范围无效，请先检查设置。');
    }
    if (pdfDataUrl?.startsWith('data:application/pdf')) {
      if (companionSourceCache.current.source !== pdfDataUrl) companionSourceCache.current = { source: pdfDataUrl, ranges: new globalThis.Map<string, Promise<string>>() };
      const key = `${start}-${end}`;
      let pending = companionSourceCache.current.ranges.get(key);
      if (!pending) {
        pending = start === 1 && end === totalPages ? Promise.resolve(pdfDataUrl) : extractPdfPageRange(pdfDataUrl, start, end);
        companionSourceCache.current.ranges.set(key, pending);
        const cache = companionSourceCache.current.ranges;
        void pending.catch(() => cache.delete(key));
      }
      return pending;
    }
    const pages = pdfPageTexts.slice(start - 1, end);
    if (pages.length !== end - start + 1 || pages.some(page => !page?.trim())) throw new Error('所选范围的原文还未准备好，请等 PDF 加载后再试。');
    return pages.map((text, index) => `[应用内第 ${start + index} 页]\n${text}`).join('\n\n');
  };

  const ensureSkimReadingRoute = async (
    contentOverride?: string,
    effectiveMap: StudyMap | null = studyMap,
    force = false
  ): Promise<SkimReadingRoute | null> => {
    if (!onReadingRouteChange) return null;
    if (!force && routeMatchesCurrentSetup(readingRoute)) {
      if (studyStyle !== 'records') return readingRoute ?? null;
      if (readingRoute) {
        const validation = validateSkimReadingRoute(readingRoute, recordRangeStart, recordRangeEnd);
        if (validation.valid) {
          if ((!recordDeck || recordDeck.routeId !== readingRoute.id) && onRecordDeckChange) {
            onRecordDeckChange(buildSkimRecordDeck(readingRoute, skimPace));
          }
          return readingRoute;
        }
      }
      // 分段目录不能沿用页码不可靠的旧路线，继续进入下方的重新生成与修复流程。
    }
    const content = contentOverride ?? (pdfDataUrl || fullText);
    if (!content) {
      if (force) setRouteError('还没拿到可用的原文内容，稍后再试一次。');
      return null;
    }

    setIsGeneratingRoute(true);
    setRouteError(null);
    try {
      const routeOptions = {
        contentType: skimContentType,
        docType,
        moduleCount: skimContentType === 'lecture' ? sectionCount : undefined,
        skimPace,
        pageStart: recordRangeStart,
        pageEnd: recordRangeEnd,
        sourcePageStart: contentOverride ? recordRangeStart : 1,
        pageRangeLabel,
        studyMapBriefing: skimContentType === 'lecture' && sectionCount===selectedModuleCount ? effectiveMap?.initialBriefing : undefined,
        ...(studyStyle === 'records' ? {
          strictPageRanges: true,
          pageIndexedText: buildPageIndexedText(),
        } : {}),
      };
      let route = fitRequestedSections(await generateSkimReadingRoute(content, routeOptions));
      if (studyStyle === 'records') {
        let validation = route
          ? validateSkimReadingRoute(route, recordRangeStart, recordRangeEnd)
          : { valid: false, errors: ['模型没有返回路线。'] };
        if (!validation.valid) {
          route = fitRequestedSections(await generateSkimReadingRoute(content, {
            ...routeOptions,
            validationFeedback: validation.errors.join('\n'),
          }));
          validation = route
            ? validateSkimReadingRoute(route, recordRangeStart, recordRangeEnd)
            : { valid: false, errors: ['自动修复后仍没有返回路线。'] };
        }
        if (!route || !validation.valid) {
          setRouteError(`没有生成可靠的分段页码，请重新规划。${validation.errors[0] ? ` ${validation.errors[0]}` : ''}`);
          return null;
        }
        onReadingRouteChange(route);
        onRecordDeckChange?.(buildSkimRecordDeck(route, skimPace));
        setRouteError(null);
        return route;
      }
      if (route) {
        onReadingRouteChange(route);
        setRouteError(null);
        return route;
      } else {
        setRouteError('这次没有生成出可用目录，可以稍后再试。');
      }
    } catch (error) {
      console.warn('生成领读路线失败。', error);
      const rejected = skimContentType === 'lecture' && error instanceof ReadingAstraClientError
        && error.diagnostics?.upstreamStatus === 400 && error.diagnostics.providerStatus === 'INVALID_ARGUMENT';
      setRouteError(rejected
        ? localizeText('Gemini 未接受本次生成请求。已保留你的设置，请重试。', 'Gemini declined the request. Your settings are saved. Please retry.', language) + ' (Google HTTP 400 · INVALID_ARGUMENT)'
        : readingFailureMessage(error, studyStyle === 'records' ? '分段路线生成失败，没有改动原来的领读。' : '目录生成失败，当前聊天不会受影响。'));
    } finally {
      setIsGeneratingRoute(false);
    }
    return null;
  };
  const handleReplanReadingRoute = async () => {
    if (pageRangeError || isGeneratingRoute || isRegeneratingMap) return;
    if (
      studyStyle === 'records'
      && recordDeck
      && !window.confirm('重新规划会删除当前分段的学习状态、独立对话、停留位置和学习摘要。PDF 便签、注释、页面评论、整段式领读和导出记录不会受影响。确定继续吗？')
    ) return;
    setRouteOutlineOpen(studyStyle === 'continuous');
    setIsGeneratingRoute(true);
    try {
      const contentOverride = skimContentType === 'lecture' ? await buildPageRangeContentOverride() : await prepareCompanionSource(configuredRangeStart, configuredRangeEnd);
      await ensureSkimReadingRoute(contentOverride, skimContentType === 'lecture' ? studyMap : null, true);
    } catch (error) {
      setRouteError(readingFailureMessage(error, '所选范围没有准备好，原目录已保留。'));
    } finally {
      setIsGeneratingRoute(false);
    }
  };
  const routeNeedsRefresh = !!readingRoute && !routeMatchesCurrentSetup(readingRoute);
  const routeStatusHint = isGeneratingRoute
    ? '正在规划后续主线'
    : routeError
      ? '后续路线暂不可用，已讲内容仍可回看'
      : routeNeedsRefresh
      ? '配置已变化，建议重规划后续'
      : displayRouteOutlineItems.length > 0
        ? `已记录 ${displayRouteOutlineItems.length} 个正式讲解位置`
        : '正式开始或继续后，会在这里记录可返回的位置';
  const showPreparationChat = stage !== 'diagnosis' || messages.length > 0;
  const statusPanelStyle =
    stage === 'quiz' || !showPreparationChat
      ? { height: '100%' }
      : stage === 'reading'
        ? undefined
        : { height: `${topHeight}%` };

  // “看要点”只是一层临时回看/提取，不参与领读进度或掌握状态。
  const [moduleTakeaways, setModuleTakeaways] = useState<SkimModuleTakeaway[] | null>(null);
  const [takeawaysPanelOpen, setTakeawaysPanelOpen] = useState(false);
  const [takeawaysSourceKey, setTakeawaysSourceKey] = useState<string | null>(null);
  const [takeawaysLoading, setTakeawaysLoading] = useState(false);
  const [takeawaysError, setTakeawaysError] = useState<string | null>(null);
  const [knowledgeExtractionLoading, setKnowledgeExtractionLoading] = useState(false);
  const [knowledgeExtractionError, setKnowledgeExtractionError] = useState<string | null>(null);

  /** 本模块要点「自整理」草稿：按每次成功生成要点分配新键，仅存内存 */
  const nextTakeawaysDraftIdRef = useRef(0);
  const [activeTakeawaysDraftId, setActiveTakeawaysDraftId] = useState<number | null>(null);
  const [takeawaysDrafts, setTakeawaysDrafts] = useState<Record<number, string>>({});
  const [takeawaysWriteOpen, setTakeawaysWriteOpen] = useState(false);
  const [notebookDraftHint, setNotebookDraftHint] = useState(false);
  const takeawaysDraftTextareaRef = useRef<HTMLTextAreaElement>(null);
  const draftToGuideLockRef = useRef(false);
  const notebookHintTimerRef = useRef<number | null>(null);

  const models = useSyncExternalStore(subscribeReadingConnection, readingCatalog);
  const [selectedModel, setReadingModel] = useState<ReadingModel>(preferredReadingModel);
  const readingModel = models.some(m => m.id === selectedModel) ? selectedModel : defaultReadingModel;
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const { markReplyArrival, replyArrivalRef } = useReplyArrival();
  const { jumpToReadingMessage, cancelReadingBookmark } = useReadingBookmark();
  const containerRef = useRef<HTMLDivElement>(null);
  const isResizingRef = useRef(false);
  /** 略读对话：取消进行中的 `chatWithSkimAdaptiveTutor`（与 `@google/genai` 的 `config.abortSignal` 对齐） */
  const skimAbortControllerRef = useRef<AbortController | null>(null);
  /** SDK 偶发在 abort 后仍 resolve 时，与 `signal.aborted` 双保险，避免误追加助手气泡 */
  const skimGenerationCancelledRef = useRef(false);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const ownExplanationBusy = isChatLoading
    || understandingBusy
    || takeawaysLoading
    || knowledgeExtractionLoading;
  const isExplanationBusy = ownExplanationBusy || externalBusy;
  const turnStartingRef = useRef(false);

  useEffect(() => {
    setIsChatLoading(false);
    setExplanationGenerationError(null);
    return () => {
      recordOpeningStartedRef.current = null;
      skimGenerationCancelledRef.current = true;
      skimAbortControllerRef.current?.abort();
    };
  }, [understandingScope]);

  // Text Selection State
  const [selectionRect, setSelectionRect] = useState<{top: number; left: number; term: ReadingTerm | null} | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const selectionTimerRef = useRef<number | null>(null);
  const [passage, setPassage] = useState<ReturnType<typeof passageSelection>>(null);
  type NoteWindow = {
    scope: string; messageId: string; id: string; kind: NonNullable<PassageNote['kind']>;
    excerpt: PassageExcerpt;
    point: { x: number; y: number }; draft?: PassageNote;
  };
  const [noteWindows, setNoteWindows] = useState<NoteWindow[]>([]);
  const requests = useRef(new globalThis.Map<string, AbortController>());
  const [noteStatus, setNoteStatus] = useState<Record<string, string>>({});
  const english = language === 'en';
  const termPicker = useReadingTerms(understandingScope, input, setInput, english);
  const { prefix: formulaPrefix, question } = splitFormulaDraft(input);
  const removeFormulaQuote = () => {
    setInput(question);
    chatInputRef.current?.focus({ preventScroll: true });
  };
  const termMode = stage === 'reading' && studyStyle !== 'case' && !isLoading && !needsSection;
  const lesson = useMemo(() => termMode ? currentTermLesson(messages) : undefined, [termMode, messages]);
  const pendingLesson = pendingTermLesson(lesson);
  const nextGroup = pendingLesson?.groups[pendingLesson.index + 1];
  const termHint = nextGroup && localizeText('可以追问，或说“继续”讲下一组、“回到主线”接着读。',
    'Ask a question, say “Continue” for the next group, or “Resume reading”.', language);
  const composeTerms = () => {
    termPicker.compose();
    requestAnimationFrame(() => chatInputRef.current?.focus({ preventScroll: true }));
  };
  React.useLayoutEffect(() => {
    const el = chatInputRef.current;
    if (!el || !el.clientWidth) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }, [input, mobileAskOpen, termMode, mobileImmersive]);
  function showNote(messageId: string, note: PassageNote, excerpt: PassageExcerpt, x: number, y: number) {
    const kind = note.kind ?? 'explanation';
    const single = mobile || window.innerWidth < 850;
    setNoteWindows(previous => {
      const others = single ? [] : previous.filter(w => w.kind !== kind);
      const left = others.length ? (others[0].point.x > window.innerWidth / 2 - 200 ? 12 : window.innerWidth - 412) : x;
      return [...others, {scope: understandingScope, messageId, id: note.id, kind, excerpt,
        draft: note.turns.length ? undefined : note, point: {x: left, y}}];
    });
    setSelectionRect(null);
  }
  useEffect(() => {
    const running = requests.current;
    setNoteWindows([]);
    setSelectionRect(null);
    setPassage(null);
    setNoteStatus({});
    return () => { running.forEach(controller => controller.abort()); running.clear(); };
  }, [understandingScope]);

  function updateNotes(messageId: string, fn: (previous: PassageNote[]) => PassageNote[]) {
    setMessages(previous => previous.map((m, i) => getStableMessageId(m, i) === messageId
      ? { ...m, passageNotes: fn(m.passageNotes ?? []) } : m));
  }
  async function answerNote(messageId: string, note: PassageNote, context: string, excerpt: PassageExcerpt) {
    if (requests.current.has(note.id)) return;
    const controller = new AbortController();
    requests.current.set(note.id, controller);
    setNoteStatus(s => ({ ...s, [note.id]: '' }));
    try {
      const answer = await explainPassage(note, context, readingModel, controller.signal, excerpt);
      if (!controller.signal.aborted) {
        updateNotes(messageId, list => list.map(n => n.id === note.id && n.turns.length === note.turns.length
          ? { ...n, turns: [...n.turns, { role: 'model', text: answer }] } : n));
      }
    } catch (error) {
      if (!controller.signal.aborted) setNoteStatus(s => ({ ...s, [note.id]: readingFailureMessage(error,
        note.kind === 'question' ? (english ? 'Could not answer. Try again.' : '这次回答未完成，可以重试。')
          : (english ? 'The explanation could not be loaded. Try again.' : '这次讲解未完成，可以重试。')) }));
    } finally {
      if (requests.current.get(note.id) === controller) {
        requests.current.delete(note.id);
        setNoteStatus(s => ({ ...s }));
      }
    }
  }
  function openSelected(kind: NonNullable<PassageNote['kind']>) {
    if (!passage || !selectionRect) return;
    const msg = messages.find((m,i) => getStableMessageId(m,i) === passage.messageId);
    if (!msg) return;
    const {messageId, excerpt, ...anchor} = passage;
    const existing = findPassageNote(msg.passageNotes ?? [], anchor, kind);
    const note: PassageNote = existing ?? {
      ...anchor, kind, id: createSkimMessageId(),
      turns: kind === 'question' ? [] : [
        { role: 'user', text: english ? 'Explain this passage in plain language.' : '用白话讲清楚这段。' },
      ],
    };
    // Only the explanation starts automatically. An unsent question stays out of the saved reading.
    if (!existing && kind === 'explanation') {
      updateNotes(messageId, list => [...list, note]);
      void answerNote(messageId, note, getDisplayedSkimMessageText(msg), excerpt);
    }
    showNote(messageId, note, excerpt, selectionRect.left, selectionRect.top);
    window.getSelection()?.removeAllRanges();
  }

  useEffect(() => {
    if (studyMap && localPrereqs.length === 0) {
        setLocalPrereqs(studyMap.prerequisites);
    }
  }, [studyMap]);

  const railEntries = useMemo(() => messages.map((message, index) => ({
    id: getStableMessageId(message, index),
    author: message.role === 'user' ? localizeText('你', 'You', language)
      : message.skimReadingFormal ? localizeText('主线领读', 'Guided reading', language)
      : localizeText('AI 回复', 'AI reply', language),
    excerpt: (getDisplayedSkimMessageText(message) || '').trim().slice(0, 180).replace(/^[#>*\s]+/, '').replace(/\s+/g, ' ')
      || localizeText('图片消息', 'Image message', language),
  })), [messages, language]);
  const readingTranscriptRevision = JSON.stringify(messages.map((message, index) => [
    getStableMessageId(message, index), getDisplayedSkimMessageText(message),
  ]));
  useEffect(() => {
    cancelReadingBookmark();
  }, [readingTranscriptRevision, isChatLoading, cancelReadingBookmark]);
  useReadingScroll(chatContainerRef, `${readingSessionKey}:${stage}:${recordDeck?.view ?? 'continuous'}`, readingTranscriptRevision, isChatLoading, mobile ? 'mobile' : 'full');
  const pickTerm = useTermHighlights(chatContainerRef, termPicker, termMode, isExplanationBusy, readingTranscriptRevision);

  const openUnderstanding = (message: ChatMessage, index: number, trigger: HTMLButtonElement) => {
    if (isExplanationBusy || !(pdfDataUrl || fullText)) return;
    understandingTriggerRef.current = { element: trigger, scope: understandingScope };
    cancelReadingBookmark();
    setSelectionRect(null);
    const messageId = getStableMessageId(message, index);
    const bounds = resolveSkimExplanationPageBounds(configuredRangeStart, configuredRangeEnd, studyStyle === 'records' ? activeRecordCard : null);
    const session = prepareMessageUnderstanding(message, getDisplayedSkimMessageText(message),
      Array.from({ length: Math.max(0, bounds.pageEnd - bounds.pageStart + 1) }, (_, offset) => bounds.pageStart + offset));
    if (session !== message.skimUnderstanding) {
      setMessages(previous => previous.map((item, itemIndex) => getStableMessageId(item, itemIndex) === messageId ? { ...item, skimUnderstanding: session } : item));
    }
    setUnderstandingSelection({ scope: understandingScope, messageId });
  };

  const updateUnderstanding = (update: (previous: UnderstandingSession) => UnderstandingSession) => {
    const selected = understandingSelection;
    const expectedId = activeUnderstanding?.id;
    if (!selected || !expectedId || selected.scope !== understandingScopeRef.current) return;
    setMessages(previous => previous.map((item, index) => (
      getStableMessageId(item, index) === selected.messageId && item.skimUnderstanding?.id === expectedId
        ? { ...item, skimUnderstanding: update(item.skimUnderstanding) }
        : item
    )));
  };

  useEffect(() => {
    const container = chatContainerRef.current;
    if (!container || routeOutlineItems.length === 0) {
      setActiveRouteItemId(null);
      return;
    }

    const updateActiveRouteItem = () => {
      let active = routeOutlineItems[0]?.id ?? null;
      const containerTop = container.getBoundingClientRect().top;
      routeOutlineItems.forEach((item) => {
        const node = messageRefs.current[item.messageId];
        if (node && node.getBoundingClientRect().top <= containerTop + 140) {
          active = item.id;
        }
      });
      setActiveRouteItemId(active);
    };

    updateActiveRouteItem();
    container.addEventListener('scroll', updateActiveRouteItem, { passive: true });
    return () => container.removeEventListener('scroll', updateActiveRouteItem);
  }, [routeOutlineItems]);

  // 把「生成中」上抛给 App：标签栏据此锁切换 + 新建（阶段一并发策略）。
  // 含 isRegeneratingMap / isGeneratingRoute：因「开始领读」会先重算地图/路线(数秒)再发首条消息，这段窗口若被切走，
  // 后续 setStage/setMessages 会落到切换后的会话 → 串台。一并锁住才真正「切换不串台」。
  useEffect(() => {
    onLoadingChange?.(ownExplanationBusy || isRegeneratingMap || isGeneratingRoute);
  }, [ownExplanationBusy, isRegeneratingMap, isGeneratingRoute, onLoadingChange]);

  useEffect(() => {
    return () => {
      if (notebookHintTimerRef.current != null) {
        window.clearTimeout(notebookHintTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!takeawaysWriteOpen) return;
    const id = requestAnimationFrame(() => takeawaysDraftTextareaRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [takeawaysWriteOpen]);

  // --- SELECTION LOGIC (Similar to ExplanationPanel) ---
  useEffect(() => {
    const handleSelectionChange = () => {
      if (isResizingRef.current) return;

      if (selectionTimerRef.current) {
        window.clearTimeout(selectionTimerRef.current);
      }

      selectionTimerRef.current = window.setTimeout(() => {
        const selection = window.getSelection();
        
        if (!selection || selection.isCollapsed || !selection.toString().trim()) {
          setSelectionRect(null);
          setSelectedText('');
          return;
        }

        if (containerRef.current && containerRef.current.contains(selection.anchorNode) && containerRef.current.contains(selection.focusNode)) {
          const range = selection.getRangeAt(0);
          const rect = range.getBoundingClientRect();
          
          if (rect.width > 0) {
              setSelectedText(selection.toString().trim());
              setPassage(passageSelection(range));
              setSelectionRect({
                  term: termSelection(range),
                  top: Math.max(4, rect.top - 45),
                  left: Math.max(105, Math.min(window.innerWidth - 105, rect.left + rect.width / 2))
              });
          }
        } else {
          setSelectionRect(null);
          setSelectedText('');
        }
      }, 150);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    
    const onScroll = () => {
        setSelectionRect(null);
    };
    window.addEventListener('scroll', onScroll, true);

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      window.removeEventListener('scroll', onScroll, true);
      if (selectionTimerRef.current) window.clearTimeout(selectionTimerRef.current);
    };
  }, []);

  const takeawaysDraftText =
    activeTakeawaysDraftId != null ? takeawaysDrafts[activeTakeawaysDraftId] ?? '' : '';
  const deferredTakeawaysPreview = useDeferredValue(takeawaysDraftText);

  const handleAddToNotebook = (e: React.MouseEvent) => {
    e.preventDefault(); 
    e.stopPropagation();
    
    if (selectedText && onNotebookAdd) {
        onNotebookAdd(selectedText, 'skim');
        setSelectionRect(null);
        setSelectedText('');
        window.getSelection()?.removeAllRanges();
    }
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    document.addEventListener('mousemove', onResize);
    document.addEventListener('mouseup', stopResize);
    document.body.style.cursor = 'row-resize';
  };

  const onResize = (e: MouseEvent) => {
    if (!isResizingRef.current || !containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const relativeY = e.clientY - containerRect.top;
    const newPercentage = (relativeY / containerRect.height) * 100;
    if (newPercentage > 15 && newPercentage < 85) {
      setTopHeight(newPercentage);
    }
  };

  const stopResize = () => {
    isResizingRef.current = false;
    document.removeEventListener('mousemove', onResize);
    document.removeEventListener('mouseup', stopResize);
    document.body.style.cursor = '';
  };

  const togglePrereq = (id: string) => {
    setLocalPrereqs(prev => prev.map(p => p.id === id ? { ...p, mastered: !p.mastered } : p));
  };

  const startAdaptiveLearning = async () => {
      // Prioritize Vision Data
      const content = pdfDataUrl || fullText;
      if (!content) return;

      const unmastered = localPrereqs.filter(p => !p.mastered);
      
      let initialPrompt = "";
      if (unmastered.length > 0) {
          setStage('tutoring');
          initialPrompt = `我已经掌握了部分基础，但以下概念我还不清楚：${unmastered.map(p => p.concept).join(', ')}。请使用费曼技巧逐一为我补课，每一项补习后请询问我是否理解清楚。注意：请先不要讲正文，只讲前置知识。`;
          await handleSend(initialPrompt, 'tutoring');
      } else {
          // If all mastered, go straight to Quiz
          triggerQuiz();
      }
  };

  const triggerQuiz = async () => {
      // Prioritize Vision Data
      const content = pdfDataUrl || fullText;
      if (!content || !studyMap) return;

      setStage('quiz');
      setQuizData(null); 
      setQuizSelectedOption(null);
      setQuizSubmitted(false);
      
      // No prompt sent to chat yet. We fetch quiz data.
      setIsChatLoading(true); 
      const data = await generateGatekeeperQuiz(content, studyMap.topic);
      setQuizData(data);
      setIsChatLoading(false);
  };

  const submitQuiz = () => {
      setQuizSubmitted(true);
  };

  /**
   * 正式领读开场。裁剪内容与「有效 map」均由调用方显式传入：
   * - contentOverride：页码裁剪后的小 PDF（无则走全本）；
   * - effectiveMap：本次略读真正使用的 map（重算后的新 map），不传则回退当前 studyMap 闭包。
   * 这样 studyMapBriefing 与 moduleCount、裁剪内容三者一致，不再读到「重算前」的旧地图。
   */
  const startFormalReading = async (contentOverride?: string, effectiveMap?: StudyMap | null) => {
      setStage('reading');
      const routePromise = ensureSkimReadingRoute(contentOverride, effectiveMap ?? studyMap);
      if (studyStyle === 'records') {
          await routePromise;
          return;
      }
      await handleSend(docType === 'STEM'
          ? "前置知识已确认，请输出本文的【逻辑路线图】与【核心结构】，并开始正式带读。"
          : "请生成结构化领读报告，并开始正式带读。",
      'reading', buildLectureReadingOptions(effectiveMap ?? studyMap),
      undefined, contentOverride);
      await routePromise;
  };

  const needRegenerate = onRegenerateStudyMap && (studyMapModuleCount == null || studyMapModuleCount !== selectedModuleCount);

  // Paper/article retain their existing companion prompts; only scope and navigation change.
  const startCompanionReading = async () => {
      if (pageRangeError || isExplanationBusy || isGeneratingRoute || isRegeneratingMap) return;
      setCompanionGuardNotice(null);
      setIsRegeneratingMap(true);
      try {
          const content = await prepareCompanionSource(configuredRangeStart, configuredRangeEnd);
          if (studyStyle === 'records') {
              if (recordDeck && !routeMatchesCurrentSetup(readingRoute) && !window.confirm('新的范围或分段设置会替换当前分段目录与对话。需要保留它们时，请取消并新建一段领读。继续吗？')) return;
              const route = await ensureSkimReadingRoute(content, null);
              if (route) { setStage('reading'); setShowGranularityModal(false); }
              return;
          }
          setStage('reading');
          setShowGranularityModal(false);
          // Release the preparation overlay before the normal companion request.
          setIsRegeneratingMap(false);
          await handleSend('请开始陪我顺序读懂本次选定范围。先给这部分的梗概，然后停下等我继续。', 'reading', buildLectureReadingOptions(), undefined, content);
      } catch (error) {
          setCompanionGuardNotice(readingFailureMessage(error, '所选范围没有准备好，原记录已保留，请重试。'));
      } finally { setIsRegeneratingMap(false); }
  };

  const handleStartWithModuleCount = async () => {
      if (externalBusy || !navigator.onLine) {
          setExplanationGenerationError(localizeText('当前离线或另一端正在生成，请稍后再试。', 'Offline or another device is generating. Please retry shortly.', language));
          return;
      }
      if (skimContentType !== 'lecture') {
          await startCompanionReading();
          return;
      }
      if (pageRangeError) return; // 页码范围非法时不启动（按钮也已 disabled，此处双保险）
      setShowGranularityModal(false);

      // 先裁剪一次，得到这次略读的「唯一内容」（地图重算 + 领读对话 + 稳定路线共用同一份）
      const contentOverride = await buildPageRangeContentOverride();

      let freshMap: StudyMap | null = studyMap; // 默认沿用现有
      if (needRegenerate) {
          setIsRegeneratingMap(true);
          setExplanationGenerationError(null);
          try {
              // 把裁剪内容传给重算；拿回新 map 直接用，不依赖 setState 后的闭包
              freshMap = await onRegenerateStudyMap!(selectedModuleCount, contentOverride);
              if (!freshMap) throw new Error('Reading map unavailable');
          } catch (error) {
              setExplanationGenerationError(readingFailureMessage(error, '这次领读目录没有准备好，原记录已保留，请重试。'));
              return;
          } finally {
              setIsRegeneratingMap(false);
          }
      }

      await startFormalReading(contentOverride, freshMap); // 裁剪内容 + 新 map 显式传下去
  };

  useEffect(() => {
      if (!autoStartRequest || autoStartSeenRef.current === autoStartRequest || !(pdfDataUrl || fullText) || isLoading) return;
      autoStartSeenRef.current = autoStartRequest;
      onAutoStartConsumed?.();
      // Existing conversations and record-card openings already have their own resume flow.
      if (messages.length || studyStyle === 'case' || (studyStyle === 'records' && activeRecordCard)) return;
      void handleStartWithModuleCount().catch(error => {
          setExplanationGenerationError(readingFailureMessage(error, '领读没有开始，请重试。原记录仍然保留。'));
      });
  }, [autoStartRequest, pdfDataUrl, fullText, isLoading]);

  const handleSkipToReading = () => {
      if (onRegenerateStudyMap) {
          setShowGranularityModal(true);
          return;
      }
      startFormalReading();
  };

  const handleStopSkimChat = () => {
      skimGenerationCancelledRef.current = true;
      skimAbortControllerRef.current?.abort();
      setIsChatLoading(false);
  };

  const handleJumpToRouteItem = (item: SkimRouteDisplayItem) => {
      const container = chatContainerRef.current;
      const node = messageRefs.current[item.messageId];
      if (!container || !node) return;
      jumpToReadingMessage(container, node);
      setActiveRouteItemId(item.id);
  };

  const handleReturnToLatestReading = () => {
      if (latestRouteItem) handleJumpToRouteItem(latestRouteItem);
  };

  const closeMap = () => setMapScope(null);
  const loadMapRoute = async () => {
    if (isGeneratingRoute || pageRangeError || externalBusy) return;
    const scope = understandingScope;
    const source = await buildPageRangeContentOverride();
    if (scope === understandingScopeRef.current) await ensureSkimReadingRoute(source);
  };
  const openMap = () => {
    setRouteOutlineOpen(false);
    setReadingToolsOpen(false);
    if (mobile) mobileTools?.close();
    setMapScope(mapIdentity);
    if (!readingRoute?.nodes.length && studyStyle === 'continuous' && !isGeneratingRoute) void loadMapRoute();
  };
  const showMapMessage = (id: string, page?: number) => {
    closeMap();
    if (page && !mobile) onJumpToPage?.(page);
    const container = chatContainerRef.current;
    const element = messageRefs.current[id];
    if (container && element) jumpToReadingMessage(container,element);
  };
  // Run after the stored reading scroll has been restored for this section.
  useEffect(() => {
    const jump = mapMessageJump?.current;
    if (!jump || jump.cardId !== activeRecordCard?.id) return;
    const frame = requestAnimationFrame(() => {
      if (!mapMessageJump || mapMessageJump.current !== jump) return;
      mapMessageJump.current = null;
      const container = chatContainerRef.current;
      const element = messageRefs.current[jump.messageId];
      if (container && element) jumpToReadingMessage(container,element);
    });
    return () => cancelAnimationFrame(frame);
  },[understandingScope,activeRecordCard?.id,mapMessageJump]);

  /** 仅在重开正式领读上下文时清空（编辑重发/显式 readingOptions 开场） */
  const resetReadingModuleArtifacts = () => {
      setModuleTakeaways(null);
      setTakeawaysPanelOpen(false);
      setTakeawaysSourceKey(null);
      setTakeawaysError(null);
      setKnowledgeExtractionError(null);
  };

  // “看要点”是当前对话的临时视图；切换整段式/分段或换分段时不能串用上一份内容。
  useEffect(() => {
      setModuleTakeaways(null);
      setTakeawaysPanelOpen(false);
      setTakeawaysSourceKey(null);
      setTakeawaysError(null);
      setKnowledgeExtractionError(null);
      setTakeawaysWriteOpen(false);
  }, [studyStyle, activeRecordCard?.id]);

  /**
   * 从任意一条 user 消息起「编辑并重发」：丢弃该条及之后所有消息，回填原文；不发请求。
   * loading 时先 `handleStopSkimChat`，避免异步仍追加 model。
   * 删除 ≥2 条时用 `window.confirm` 提示（避免误触大量删历史）。
   */
  const handleEditUserMessageAtIndex = (idx: number) => {
      if (idx < 0 || idx >= messages.length || messages[idx].role !== 'user') return;

      if (isChatLoading) {
          handleStopSkimChat();
      }

      const toDeleteCount = messages.length - idx;
      if (toDeleteCount >= 2) {
          if (!window.confirm(`将删除此后 ${toDeleteCount} 条对话，确定吗？`)) return;
      }

      const textToEdit = messages[idx].text;
      setMessages((prev) => {
          if (idx >= prev.length || prev[idx].role !== 'user') return prev;
          return prev.slice(0, idx);
      });
      resetReadingModuleArtifacts();
      termPicker.clear();
      // Sending trims the separator at the end of a formula-only question.
      setInput(textToEdit.startsWith('$$\n') ? pastedFormulaPrefix(textToEdit) ?? textToEdit : textToEdit);
      if (mobileImmersive) setMobileAskOpen(true);
      requestAnimationFrame(() => {
          chatInputRef.current?.focus();
      });
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;
      try {
          const dataURLs = await Promise.all(Array.from(files).map((file) => readFileAsDataURL(file)));
          setPendingImages((prev) => [...prev, ...dataURLs]);
      } catch (err) {
          console.error('Failed to read image(s):', err);
      } finally {
          // 清空 input.value,否则同一批文件选第二次不会触发 onChange
          e.target.value = '';
      }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      // 先收集所有 image/* 文件(剪贴板理论上可同时含多图)
      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.startsWith('image/')) {
              const file = item.getAsFile();
              if (file) imageFiles.push(file);
          }
      }
      if (imageFiles.length === 0) {
          // Keep normal paste (including replacement, caret and undo) for
          // prose and for equations inserted into an existing question.
          if (!e.currentTarget.value) {
            const prefix = pastedFormulaPrefix(e.clipboardData.getData('text/plain'));
            if (prefix) {
              e.preventDefault();
              setInput(formulaPrefix + prefix);
            }
          }
          return;
      }
      // 找到至少一张图就吃掉粘贴事件,忽略附带文字(避免 OCR 工具的图+文字副产物)
      e.preventDefault();
      Promise.all(imageFiles.map((file) => readFileAsDataURL(file)))
          .then((dataUrls) => setPendingImages((prev) => [...prev, ...dataUrls]))
          .catch((err) => console.error('Failed to read pasted image(s):', err));
  };

  const handleSend = async (
      textOverride?: string,
      forceMode?: 'tutoring' | 'reading',
      readingOptions?: SkimReadingOptions,
      sendOpts?: { appendUserWhenOverride?: boolean; tutorUserText?: string },
      /** 页码范围裁剪后的小 PDF；提供时替代整本（pdfDataUrl||fullText）喂给 AI */
      contentOverride?: string
  ) => {
      if (needsSection) return;
      const requestScope = understandingScope;
      const raw = textOverride ?? input;
      const trimmed = raw.trim();
      // Only a manual send of the prepared question uses these quotes. Buttons
      // such as Continue and Give a hint must leave the draft alone.
      const termQuestion = termMode && textOverride === undefined && termPicker.attached;
      const action = termQuestion ? 'start' : readingOptions || sendOpts?.tutorUserText
        ? 'ordinary' : termLessonAction(lesson, trimmed);
      const termTeaching: TermTeaching | undefined = action === 'start' || action === 'next' ? 'group'
        : action === 'followup' ? 'followup' : undefined;
      const manualRequest = termQuestion ? termPicker.manualRequest : trimmed;
      const visualMode = textOverride === undefined ? readingVisualMode(manualRequest) : 'off';
      // CRITICAL: Prioritize PDF Vision Data over Text to avoid hallucination on scanned docs
      let content = contentOverride ?? (pdfDataUrl || fullText);

      if ((!trimmed && pendingImages.length === 0) || !content || isExplanationBusy || turnStartingRef.current) return;
      if (!navigator.onLine) {
          setExplanationGenerationError(localizeText('当前离线，输入草稿已保留。联网后请主动发送。', 'You are offline. Your draft is kept. Send it when reconnected.', language));
          return;
      }
      turnStartingRef.current = true;
      if (termTeaching) {
          skimGenerationCancelledRef.current = false;
          setIsChatLoading(true);
      }
      let turnLease: ReadingLease | undefined;
      try {
          turnLease = await beforeReadingTurn?.();
          if (requestScope !== understandingScopeRef.current || (termTeaching && skimGenerationCancelledRef.current)) {
              await turnLease?.release();
              turnStartingRef.current = false;
              return;
          }
      } catch (error) {
          turnStartingRef.current = false;
          if (requestScope !== understandingScopeRef.current) return;
          if (termTeaching) setIsChatLoading(false);
          console.warn('Reading start state check failed:', error);
          setExplanationGenerationError(readingStateFailure(error, language === 'en'));
          return;
      }

      const modeToUse = forceMode || (stage === 'reading' ? 'reading' : 'tutoring');
      const usesConnectedLectureExplanation = shouldUseConnectedLectureExplanation(
        modeToUse,
        studyStyle,
        skimContentType,
        Boolean(activeRecordCard),
      );
      const explanationPageBounds = resolveSkimExplanationPageBounds(
        configuredRangeStart,
        configuredRangeEnd,
        studyStyle === 'records' ? activeRecordCard : null,
      );
      const isKnowledgeExtractionAnswer = !termTeaching && messages.at(-1)?.skimKnowledgeExtraction === true;
      const formalResponseCount = countFormalSkimResponses(messages);
      const isFormalReadingAdvance =
        !termTeaching &&
        studyStyle === 'continuous' &&
        modeToUse === 'reading' &&
        (action === 'resume' || isFormalSkimRouteTrigger(trimmed, formalResponseCount > 0));

      const shouldResetReadingArtifacts = forceMode === 'reading' && readingOptions != null;
      if (shouldResetReadingArtifacts) {
        // 仅正式领读开场（携带整块 readingOptions）时重置
        resetReadingModuleArtifacts();
      }

      // 本轮发送给 AI 的当前图(仅用户主动 send 路径填充,textOverride 路径保持空)
      let imagesToSend: string[] = [];
      let termMessage: ChatMessage | undefined;

      if (!textOverride) {
          const userMsg: ChatMessage = {
              id: createSkimMessageId(),
              role: 'user',
              text: trimmed,
              ...(pendingImages.length > 0 ? { images: pendingImages } : {}),
              timestamp: Date.now(),
          };
          // Keep both the editable draft and the source anchors for a retry
          // until the tutor has actually answered.
          if (termTeaching) {
              termMessage = userMsg;
          } else {
              setMessages(prev => [...prev, userMsg]);
              setInput('');
              setPendingImages([]);
          }
          imagesToSend = pendingImages; // 快照"清空前"的图,确保本轮 AI 看得到
      } else if (sendOpts?.appendUserWhenOverride) {
          const userMsg: ChatMessage = {
              id: createSkimMessageId(),
              role: 'user',
              text: trimmed,
              timestamp: Date.now(),
          };
          setMessages((prev) => [...prev, userMsg]);
      }
      
      skimGenerationCancelledRef.current = false;
      const abortController = new AbortController();
      skimAbortControllerRef.current = abortController;
      setIsChatLoading(true);
      setExplanationGenerationError(null);

      try {
          let skimReadingOpts =
            forceMode === 'reading' && readingOptions != null
              ? readingOptions
              : modeToUse === 'reading'
                ? buildLectureReadingOptions()
                : undefined;
          if (termTeaching && skimReadingOpts) {
            const { recordScope, auxiliaryMaterial } = skimReadingOpts;
            skimReadingOpts = { recordScope, auxiliaryMaterial };
          }
          if (skimContentType !== 'lecture') {
            const { pageStart, pageEnd } = explanationPageBounds;
            content = await prepareCompanionSource(pageStart, pageEnd);
            if (abortController.signal.aborted) return;
            skimReadingOpts = { ...skimReadingOpts, readingScope: { pageStart, pageEnd, cropped: content.startsWith('data:application/pdf') } };
          }
          const turnLesson = action === 'start'
            ? startTermLesson(await generateReadingTermGroups(termPicker.terms, readingModel, abortController.signal))
            : action === 'next' && pendingLesson ? { ...pendingLesson, index: pendingLesson.index + 1 } : lesson;
          if (abortController.signal.aborted || requestScope !== understandingScopeRef.current) return;
          const payloadForTutor = termTeaching && turnLesson
            ? termLessonMessage(turnLesson, termTeaching, manualRequest, english)
            : sendOpts?.tutorUserText ?? trimmed + (action === 'resume' ? resumeReading : '');
          const displayedHistory = messages.map((message) => ({ ...message, text: getDisplayedSkimMessageText(message) }));
          let response: string;
          let readingMedia: ReadingMedia | undefined;
          let explanationDraft: Awaited<ReturnType<typeof generateContinuousLectureTurn>> | null = null;
          let completedTurn: ChatMessage['skimMapTurn'];
          if (usesConnectedLectureExplanation) {
            const deck = activeRecordCard ? recordDeck : null;
            const route = readerRoute(readingRoute,deck,language,lectureName || '');
            const trace = readingTrace(route,messages,null,english);
            const intent = action === 'resume' ? 'resume' : readerIntent(trimmed,shouldResetReadingArtifacts,!!termTeaching);
            explanationDraft = await generateContinuousLectureTurn({
              mapContext: readingMapContext(route,trace,intent,activeRecordCard,
                readingRoute?.conceptMap&&!activeRecordCard?readingRoute.nodes:undefined),
              readingModel,
              visualMode,
              termTeaching,
              // 连接式讲解必须看到原 PDF，避免页码范围裁剪后 PDF 自身从 1 重新编号。
              docContent: pdfDataUrl || content,
              history: displayedHistory,
              newMessage: payloadForTutor,
              docType,
              readingOptions: skimReadingOpts,
              depth: 'normal',
              style: 'standard',
              pageStart: explanationPageBounds.pageStart,
              pageEnd: explanationPageBounds.pageEnd,
              turnIntent: isKnowledgeExtractionAnswer ? 'knowledge-extraction-feedback' : 'standard',
              abortSignal: abortController.signal,
              userImagesBase64: imagesToSend,
            });
            response = explanationDraft.messageMarkdown;
            readingMedia = explanationDraft.readingMedia;
            completedTurn = isKnowledgeExtractionAnswer ? null : mapTurn(explanationDraft,intent,route,activeRecordCard,
              termTeaching === 'group' ? turnLesson?.groups[turnLesson.index]?.labels.join('、') : undefined);
          } else {
            // 保留 paper/article 的解读方法，仅为 reading 添加可选图解元数据。
            response = await chatWithSkimAdaptiveTutor(
              content,
              displayedHistory,
              payloadForTutor,
              modeToUse,
              docType,
              { ...skimReadingOpts, readingModel, ...(modeToUse === 'reading' ? { visualAids: true, visualMode, termTeaching } : {}) },
              abortController.signal,
              imagesToSend,
              skimContentType
            );
            if (modeToUse === 'reading') {
              const parsed = parseReadingResponse(response, explanationPageBounds.pageStart, explanationPageBounds.pageEnd, content.startsWith('data:application/pdf'));
              response = parsed.text; readingMedia = parsed.media;
            }
          }
          if (abortController.signal.aborted || skimGenerationCancelledRef.current || requestScope !== understandingScopeRef.current) return;
          const normalizedResponse = normalizeGeneratedLineBreaks(response);
          const messageId = createSkimMessageId();
          const latestParentNumber = routeOutlineItems
            .filter((item) => isTopLevelReadingKind(item.kind))
            .at(-1)?.number ?? undefined;
          const mainReply = isFormalReadingAdvance && (!usesConnectedLectureExplanation || completedTurn?.kind === 'main');
          const anchors = mainReply
            ? resolveFormalSkimReadingAnchors({
                text: normalizedResponse,
                messageId,
                contentType: skimContentType,
                skimPace,
                readingRoute,
                existingItems: routeOutlineItems,
                currentParentNumber: latestParentNumber ?? undefined,
              })
            : [];
          const aiMsg: ChatMessage = {
              readingModel,
              id: messageId,
              role: 'model',
              text: normalizedResponse,
              ...(readingMedia ? { readingMedia } : {}),
              timestamp: Date.now(),
              ...(usesConnectedLectureExplanation ? { skimMapTurn: completedTurn ?? null } : {}),
              ...(termTeaching || (usesConnectedLectureExplanation && !mainReply) ? { skimReadingFormal: false } : {}),
              ...(termTeaching === 'group' && turnLesson ? { skimTermLesson: termLessonStep(turnLesson) } : {}),
              ...(action === 'resume' || shouldResetReadingArtifacts ? { skimTermLessonEnd: true } : {}),
              ...(mainReply ? {
                  skimReadingFormal: true,
                  skimReadingAnchors: anchors,
              } : {}),
              ...(explanationDraft?.responseKind === 'explanation' ? {
                skimExplanation: createSkimExplanationState(
                  { ...explanationDraft, messageMarkdown: normalizedResponse },
                  'normal',
                  'standard',
                ),
              } : {}),
              ...(isKnowledgeExtractionAnswer ? { skimKnowledgeExtractionFeedback: true } : {}),
          };
          await turnLease?.assert();
          if (requestScope !== understandingScopeRef.current || abortController.signal.aborted) return;
          markReplyArrival(aiMsg);
          flushSync(() => {
            if (termMessage) {
              const question = termMessage;
              setMessages(prev => [...prev, question, aiMsg]);
              setInput('');
              if (termQuestion) termPicker.clear();
              setPendingImages([]);
            } else setMessages(prev => [...prev, aiMsg]);
          });
          await persistReadingTurn?.();
      } catch (e) {
          if (abortController.signal.aborted || skimGenerationCancelledRef.current || requestScope !== understandingScopeRef.current) return;
          const isAbort =
              e instanceof DOMException && e.name === 'AbortError'
              || (typeof e === 'object' && e !== null && 'name' in e && (e as { name: string }).name === 'AbortError');
          if (isAbort) return;
          console.error(e);
          setExplanationGenerationError(isReadingStateFailure(e) ? readingStateFailure(e, language === 'en') : readingFailureMessage(e, usesConnectedLectureExplanation
            ? '这次连接式讲解没有通过内容或页码校验。原对话没有被覆盖，可以重试。'
            : '这次领读没有完成，原对话已保留，可以重试。'));
      } finally {
          turnStartingRef.current = false;
          await turnLease?.release();
          if (requestScope === understandingScopeRef.current) setIsChatLoading(false);
          if (skimAbortControllerRef.current === abortController) {
              skimAbortControllerRef.current = null;
          }
      }
  };

  const handleSelectExplanationVariant = (
    messageId: string,
    key: SkimExplanationVariantKey,
  ) => {
    if (isExplanationBusy) return;
    setMessages((previous) => previous.map((message, index) => (
      getStableMessageId(message, index) === messageId
        ? withActiveSkimExplanationVariant(message, key)
        : message
    )));
  };

  useEffect(() => {
      if (studyStyle !== 'records' || recordDeck?.view !== 'reader' || !activeRecordCard) {
          recordOpeningStartedRef.current = null;
          return;
      }
      if (messages.length > 0) {
          recordOpeningStartedRef.current = activeRecordCard.id;
          return;
      }
      if (mapOpen || isExplanationBusy || !(pdfDataUrl || fullText) || recordOpeningStartedRef.current === activeRecordCard.id || !navigator.onLine) return;

      recordOpeningStartedRef.current = activeRecordCard.id;
      const levelLabel = activeRecordCard.partIndex == null
        ? `Module ${activeRecordCard.moduleIndex}`
        : `Module ${activeRecordCard.moduleIndex} 的 Part ${activeRecordCard.partIndex}`;
      void handleSend(
        skimContentType === 'lecture'
          ? `请开始这一分段的正式领读。当前范围是${levelLabel}「${activeRecordCard.title}」，应用内第 ${activeRecordCard.pageStart}-${activeRecordCard.pageEnd} 页。先说明这段在整份 Lecture 中的位置，再开始讲当前分段；不要越过本分段范围，也不要一次讲下一分段。`
          : `请开始这一分段「${activeRecordCard.title}」的顺序陪读，范围为应用内第 ${activeRecordCard.pageStart}-${activeRecordCard.pageEnd} 页。沿用当前材料的解读方法，先给本段梗概，然后停下等我继续；不要越过本分段范围，也不要一次讲下一分段。`,
        'reading',
        buildLectureReadingOptions(),
        { appendUserWhenOverride: false }
      );
  }, [activeRecordCard?.id, messages.length, recordDeck?.view, studyStyle, isChatLoading, externalBusy, pdfDataUrl, fullText, mapOpen]);

  const handleShowTakeaways = async () => {
      if (messages.length === 0 || isExplanationBusy) return;
      const recordTakeawayScope = studyStyle === 'records' && activeRecordCard
        ? {
            id: activeRecordCard.id,
            title: activeRecordCard.title,
            pageStart: activeRecordCard.pageStart,
            pageEnd: activeRecordCard.pageEnd,
          }
        : null;
      const takeawayPageStart = recordTakeawayScope ? recordTakeawayScope.pageStart : configuredRangeStart;
      const takeawayPageEnd = recordTakeawayScope
        ? recordTakeawayScope.pageEnd
        : Math.max(configuredRangeStart, configuredRangeEnd || configuredRangeStart);
      const sourceKey = messages
        .map((message, index) => ({ message, index }))
        .filter(({ message }) => (
          message.role === 'model'
          && !message.skimKnowledgeExtraction
          && !message.skimKnowledgeExtractionFeedback
        ))
        .map(({ message, index }) => `${getStableMessageId(message, index)}:${message.skimExplanation?.activeVariantKey ?? 'base'}`)
        .join('|');
      const scopedSourceKey = `${recordTakeawayScope ? `record:${recordTakeawayScope.id}` : 'continuous'}|${sourceKey}`;
      setTakeawaysPanelOpen(true);
      setTakeawaysError(null);
      setKnowledgeExtractionError(null);
      if (moduleTakeaways && takeawaysSourceKey === scopedSourceKey) return;
      setTakeawaysLoading(true);
      setModuleTakeaways(null);
      try {
          const list = await generateModuleTakeaways(messages, docType, {
              pageStart: takeawayPageStart,
              pageEnd: takeawayPageEnd,
              ...(recordTakeawayScope ? {
                recordScope: {
                  title: recordTakeawayScope.title,
                  pageStart: recordTakeawayScope.pageStart,
                  pageEnd: recordTakeawayScope.pageEnd,
                },
              } : {}),
          });
          if (list.length === 0) {
              setTakeawaysError('暂时没有整理出可靠要点。再读一小段后可以重试。');
              return;
          }
          setModuleTakeaways(list);
          setTakeawaysSourceKey(scopedSourceKey);
          nextTakeawaysDraftIdRef.current += 1;
          const draftId = nextTakeawaysDraftIdRef.current;
          setTakeawaysDrafts((prev) => ({ ...prev, [draftId]: '' }));
          setActiveTakeawaysDraftId(draftId);
          setTakeawaysWriteOpen(false);
      } catch (e) {
          console.error(e);
          setTakeawaysError('这次没有整理成功，原对话不会受影响，可以重试。');
      } finally {
          setTakeawaysLoading(false);
      }
  };

  const handleStartKnowledgeExtraction = async () => {
      if (!moduleTakeaways || isExplanationBusy) return;
      setKnowledgeExtractionLoading(true);
      setKnowledgeExtractionError(null);
      try {
          const prompt = await generateModuleKnowledgeExtraction(moduleTakeaways);
          if (!prompt) {
              setKnowledgeExtractionError('这次没有生成出合适的小题，可以再试一次。');
              return;
          }
          setTakeawaysPanelOpen(false);
          const reply: ChatMessage = {
              id: createSkimMessageId(),
              role: 'model',
              text: prompt,
              timestamp: Date.now(),
              skimKnowledgeExtraction: true,
          };
          markReplyArrival(reply);
          setMessages((previous) => [...previous, reply]);
      } catch (e) {
          console.error(e);
          setKnowledgeExtractionError('这次没有生成出合适的小题，可以再试一次。');
      } finally {
          setKnowledgeExtractionLoading(false);
      }
  };

  const updateTakeawaysDraft = (value: string) => {
      if (activeTakeawaysDraftId == null) return;
      const id = activeTakeawaysDraftId;
      setTakeawaysDrafts((prev) => ({ ...prev, [id]: value }));
  };

  const handleUploadTakeawaysDraft = () => {
      if (!onNotebookAdd || activeTakeawaysDraftId == null) return;
      const body = takeawaysDraftText.trim();
      if (!body) return;
      const topicLine = studyMap?.topic ? ` · ${studyMap.topic}` : '';
      onNotebookAdd(`【本模块自整理】${topicLine}\n${body}`, 'skim');
      setNotebookDraftHint(true);
      if (notebookHintTimerRef.current != null) {
        window.clearTimeout(notebookHintTimerRef.current);
      }
      notebookHintTimerRef.current = window.setTimeout(() => {
        setNotebookDraftHint(false);
        notebookHintTimerRef.current = null;
      }, 1500);
  };

  const handleSendDraftToGuide = async () => {
      const body = takeawaysDraftText.trim();
      if (!body || isChatLoading) return;
      if (draftToGuideLockRef.current) return;
      draftToGuideLockRef.current = true;
      try {
        const payloadForTutor = `${SKIM_DRAFT_GUIDE_PREFIX}\n\n${body}`;
        await handleSend(body, undefined, undefined, {
          appendUserWhenOverride: true,
          tutorUserText: payloadForTutor,
        });
      } finally {
        draftToGuideLockRef.current = false;
      }
  };

  const handleClearTakeawaysDraft = () => {
      if (activeTakeawaysDraftId == null) return;
      if (!window.confirm('确定清空本块自整理草稿？此操作不可撤销。')) return;
      const id = activeTakeawaysDraftId;
      setTakeawaysDrafts((prev) => ({ ...prev, [id]: '' }));
  };

  useSupportSurface({
    scope: `skim:${understandingScope}`, priority: 10, busy: isExplanationBusy,
    boundary: String(messages.filter(message => message.role === 'model').length),
    actions: (stage === 'reading' || stage === 'tutoring') ? [
      { id: 'hint', label: localizeText('给我一点提示', 'A small hint'), run: () => { void handleSend('刚才这部分我还没看懂。请结合原文给我一点提示，先不要直接给完整答案。', undefined, undefined, { appendUserWhenOverride: true }); } },
      { id: 'example', label: localizeText('换个例子讲讲', 'Explain with an example'), run: () => { void handleSend('请用一个简单的例子解释刚才这部分，区分原文事实和你举的例子。', undefined, undefined, { appendUserWhenOverride: true }); } },
      { id: 'question', label: localizeText('我想说说哪里没懂', 'Let me describe the tricky part'), run: () => { if (mobileImmersive) setMobileAskOpen(true); requestAnimationFrame(() => chatInputRef.current?.focus()); } },
    ] : [],
    pause: () => { if (isChatLoading) handleStopSkimChat(); saveInputDraft(); },
  }, studyStyle !== 'case' && !needsSection && !isLoading && Boolean(pdfDataUrl || fullText) && !activeUnderstanding);

  if (isLoading) {
    return (
      <div className="h-full overflow-y-auto bg-[#fffefa] border-l border-stone-100">
        <ReadingWaitingCat preparing />
      </div>
    );
  }

  if (studyStyle === 'case') {
    return <LectureCaseArchive key={readingSessionKey} state={caseLearning} onJumpToPage={onJumpToPage}
      onExit={() => { onStudyStyleChange('continuous'); setStage('diagnosis'); }} />;
  }

  if (studyStyle === 'records' && recordDeck?.view === 'shelf') {
    const cards = recordDeck.orderedCardIds.map((id) => recordDeck.cards[id]).filter(Boolean);
    const completedCount = cards.filter((card) => card.status === 'completed').length;
    const inProgressCount = cards.filter((card) => card.status === 'in_progress').length;
    if (mobile) return <SkimRecordShelf key={mapIdentity} route={readingRoute} deck={recordDeck}
      material={mapMaterial} onRepartition={onRepartition}
      busy={isExplanationBusy || isGeneratingRoute} onOpenRecord={onOpenRecord} onEnrich={onReadingRouteChange}
      renderPractice={renderPractice} title={lectureName} onPage={onJumpToPage} />;
    if (skimContentType==='lecture' && readingRoute) return <LectureSectionList deck={recordDeck}
      route={readingRoute} onOpenRecord={onOpenRecord} busy={isExplanationBusy||isGeneratingRoute}/>;
    return (
      <div className="flex h-full flex-col border-l border-stone-100 bg-white">
        <div className="border-b border-stone-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-indigo-100 p-2 text-indigo-600">
              <Library className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-800">{localizeText('分段学习','Section progress',language)}</h2>
              <p className="mt-0.5 text-[11px] font-medium text-slate-400">{localizeText('在地图上选一段，打开对应的 PDF 和领读对话。','Pick a topic on the map to open the PDF and its conversation.',language)}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-1 flex-col justify-center px-6 py-8">
          <div className="rounded-lg border border-indigo-100 bg-indigo-50/55 p-5">
            <p className="text-xs font-black uppercase text-indigo-600">这次的分段</p>
            <p className="mt-2 text-2xl font-black text-slate-900">{language === 'en' ? `${cards.length} ${cards.length === 1 ? 'section' : 'sections'}` : `${cards.length} 个分段`}</p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-white px-2 py-3">
                <p className="text-lg font-black text-slate-800">{cards.length - completedCount - inProgressCount}</p>
                <p className="text-[10px] font-bold text-slate-400">{localizeText('未开始', 'Not started', language)}</p>
              </div>
              <div className="rounded-md bg-white px-2 py-3">
                <p className="text-lg font-black text-amber-600">{inProgressCount}</p>
                <p className="text-[10px] font-bold text-slate-400">{localizeText('学习中', 'In progress', language)}</p>
              </div>
              <div className="rounded-md bg-white px-2 py-3">
                <p className="text-lg font-black text-emerald-600">{completedCount}</p>
                <p className="text-[10px] font-bold text-slate-400">{localizeText('已学完', 'Completed', language)}</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-600">
              {localizeText('每段都保留上次读到的页码和对话。查看其他节点不会改变主线位置。','Each section keeps its page and conversation. Previewing topics leaves your place unchanged.',language)}
            </p>
          </div>
          {routeError && (
            <p className="mt-3 rounded-md border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{routeError}</p>
          )}
          <div className="mt-5 grid gap-2">
            <button
              type="button"
              onClick={handleReplanReadingRoute}
              disabled={isGeneratingRoute || isChatLoading || !onReadingRouteChange || !(pdfDataUrl || fullText) || !!pageRangeError}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-indigo-200 bg-white px-4 py-3 text-sm font-black text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
            >
              {isGeneratingRoute ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              重新规划分段
            </button>
          </div>
        </div>
      </div>
    );
  }

  const hasReadingReply = messages.some(message => message.role === 'model'
    && !message.isQuiz && !message.skimKnowledgeExtraction && !message.skimKnowledgeExtractionFeedback
    && getDisplayedSkimMessageText(message).trim().length > 0);
  const showRecordCompletion = stage === 'reading' && hasReadingReply
    && !isExplanationBusy && !isGeneratingRoute && !isRegeneratingMap;
  const recordCompletion = (
    <>{activeRecordCard && showRecordCompletion && (
              <div className={`reader-completion flex flex-wrap items-center justify-end gap-2${activeRecordCard.status !== 'completed' ? ' is-unfinished' : ''}`}>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeRecordCard.status === 'completed' ? (
                    <>
                      <button type="button" disabled={isExplanationBusy} onClick={onUndoRecordComplete} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">
                        <RotateCcw className="h-3.5 w-3.5" />{localizeText('撤销', 'Undo', language)}
                      </button>
                      <button type="button" onClick={() => { if (mobile) mobileTools?.close(); }} className="rounded-md border border-indigo-100 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-600">{localizeText('留在这里', 'Stay here', language)}</button>
                      <button type="button" disabled={isExplanationBusy} onClick={() => { if (mobile) mobileTools?.close(); onOpenRecordShelf?.(); }} className="rounded-md border border-indigo-100 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50">{localizeText('返回学习地图', 'Back to map', language)}</button>
                      {nextRecordCard && (
                        <button type="button" disabled={isExplanationBusy} onClick={() => { if (mobile) mobileTools?.close(); onOpenNextRecord?.(); }} className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-black text-white hover:bg-indigo-700">
                          {localizeText('下一段', 'Next section', language)}<ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button type="button" disabled={isExplanationBusy} onClick={() => { if (mobile) mobileTools?.close(); onOpenRecordShelf?.(); }} className="reader-return-sections">{localizeText('返回地图', 'Back to map', language)}</button>
                      <button type="button" disabled={isExplanationBusy} onClick={onCompleteRecord} className="reader-finish-reading">
                        <Check className="h-3.5 w-3.5" />{localizeText('我学完了', 'Mark as completed', language)}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}</>
  );


  const composer = (
        <div className="reader-composer border-t border-stone-50 bg-white shrink-0 space-y-2">
            {!mobile && !compactReading && stage === 'reading' && <p className="reader-composer-hint">{termHint || localizeText('随时追问，或说“继续”接着读。', 'Ask a question, or say “Continue” to read on.', language)}</p>}
            {!mobileImmersive && explanationGenerationError && (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                <span>{explanationGenerationError}</span>
                <button type="button" onClick={() => setExplanationGenerationError(null)} className="shrink-0 text-rose-500 hover:text-rose-800" aria-label="关闭错误提示">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <div className="reader-model-picker">
              <span>{localizeText('本轮模型', 'Model for this turn', language)}</span>
              <select aria-label={localizeText('本轮模型', 'Model for this turn', language)} value={readingModel} disabled={isExplanationBusy} onChange={event => {
                const next = event.target.value;
                if (!isReadingModel(next)) return;
                setReadingModel(next);
                try { localStorage.setItem('classskip-reading-model', next); } catch { /* Session-only selection. */ }
              }}>
                <option value={defaultReadingModel}>{readingModelLabel(defaultReadingModel)} · {localizeText('内置', 'Built-in', language)}</option>
                {Object.entries(readingProviders).map(([provider, name]) => {
                  const options = models.filter(model => model.id.startsWith(provider + '/'));
                  return options.length ? <optgroup key={provider} label={name}>
                    {options.map(model => <option key={model.id} value={model.id}>{model.name} · {directReadingModel(model.id) ? localizeText('直连','Direct',language) : localizeText('网关','Gateway',language)}{model.vision || model.pdf ? '' : localizeText('（文字）', ' (text)', language)}</option>)}
                  </optgroup> : <option key={provider} disabled>{name} · {localizeText('需接入 API', 'API required', language)}</option>;
                })}
              </select>
              <button type="button" aria-expanded={apiSettingsOpen} onClick={() => setApiSettingsOpen(v => !v)} className="text-xs underline">
                {localizeText('API 设置', 'API settings', language)}
              </button>
              {termMode && messages.length > 0 && <TermSwitch selection={termPicker} disabled={isExplanationBusy}
                onBegin={mobileImmersive ? () => setMobileAskOpen(false) : undefined} />}
            </div>
            {apiSettingsOpen && <ReadingApiSettings />}
            {/* 隐藏的文件选择器:由"图片"按钮触发 */}
            <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: 'none' }}
                onChange={handleImageSelect}
            />
            {/* 图片预览(选了图但还没发);多图横向 flex,每张独立 × */}
            {pendingImages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {pendingImages.map((img, idx) => (
                        <div key={idx} className="relative">
                            <img src={img} alt={`待发送图片 ${idx + 1}`} className="max-h-24 rounded-lg border border-stone-200" />
                            <button
                                type="button"
                                onClick={() => setPendingImages((prev) => prev.filter((_, i) => i !== idx))}
                                className="absolute top-1 right-1 p-1 bg-black/60 hover:bg-black/80 text-white rounded-full transition-colors"
                                title="移除图片"
                                aria-label="移除图片"
                            >
                                <X className="w-3 h-3" />
                            </button>
                        </div>
                    ))}
                </div>
            )}
            {termMode && <TermBar selection={termPicker} disabled={isExplanationBusy} onCompose={composeTerms} />}
            <ReadingFormulaPreview prefix={formulaPrefix} question={question} english={english}
              disabled={isExplanationBusy} onRemove={removeFormulaQuote}/>
            <div className="reader-input-row flex items-center space-x-2 bg-stone-50 p-1.5 border border-stone-100 focus-within:ring-2 focus-within:ring-indigo-100 transition-colors">
                <textarea
                    ref={chatInputRef}
                    rows={1}
                    autoFocus={mobileImmersive}
                    value={question}
                    onChange={(e) => {
                        setInput(formulaPrefix + e.target.value);
                        if (!e.target.value.trim()) termPicker.detach();
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Backspace' && formulaPrefix && !question && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
                            e.preventDefault();
                            removeFormulaQuote();
                            return;
                        }
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
                            e.preventDefault();
                            if (mobileImmersive && (input.trim() || pendingImages.length)) setMobileAskOpen(false);
                            void handleSend();
                        }
                    }}
                    onPaste={handlePaste}
                    placeholder={formulaPrefix ? localizeText('想问这条公式的哪一步？', 'What would you like to ask about the formula?', language)
                      : termHint || localizeText(stage === 'tutoring' ? '回答 AI 的追问或说“我不懂”…' : '随时追问，或说“继续”接着读…', stage === 'tutoring' ? 'Answer, or say “I don’t understand”…' : 'Ask a question, or say “Continue”…', language)}
                    className="flex-1 bg-transparent border-0 px-4 py-1.5 text-sm focus:ring-0 focus:outline-none text-slate-700 placeholder:text-stone-400 resize-none overflow-y-auto max-h-[120px]"
                    disabled={isExplanationBusy || stage === 'diagnosis'}
                />
                <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isExplanationBusy || stage === 'diagnosis'}
                    title="添加图片"
                    aria-label="添加图片"
                    className="p-2 text-stone-500 hover:text-amber-700 hover:bg-stone-100 disabled:opacity-40 rounded-full transition-colors shrink-0"
                >
                    <ImagePlus className="w-4 h-4" />
                </button>
                {isExplanationBusy ? (
                    <button
                        type="button"
                        onClick={handleStopSkimChat}
                        title="停止生成"
                        className="p-2 bg-rose-600 text-white rounded-full hover:bg-rose-700 transition-all shadow-md flex items-center gap-1 px-3"
                    >
                        <Square className="w-3 h-3 fill-current" />
                        <span className="text-xs font-bold">停止</span>
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={() => { if (mobileImmersive && (input.trim() || pendingImages.length)) setMobileAskOpen(false); void handleSend(); }}
                        aria-label="发送消息"
                        disabled={!input.trim() || stage === 'diagnosis'}
                        className="p-2 bg-indigo-600 text-white rounded-full hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-md"
                    >
                        <Send className="w-3.5 h-3.5 ml-0.5" />
                    </button>
                )}
            </div>
        </div>
  );
  const mobileReadingTools = <>
    <div className="mobile-tools-scope">
      <strong>{activeRecordCard ? `Module ${activeRecordCard.moduleIndex} · ${recordLabels.label(activeRecordCard, 'title')}` : localizeText('一起读下去', 'Read along', language)}</strong>
      <small>{activeRecordCard ? localizeText(`第 ${activeRecordCard.pageStart}–${activeRecordCard.pageEnd} 页 · 当前第 ${currentPage} 页`, `Pages ${activeRecordCard.pageStart}–${activeRecordCard.pageEnd} · Page ${currentPage}`, language) : pageRangeLabel}</small>
      {recordLabels.failed && <button type="button" onClick={recordLabels.retry}>{localizeText('重试分段翻译', 'Retry section translation', language)}</button>}
    </div>
    {(activeRecordCard || (studyStyle === 'continuous' && skimContentType === 'lecture')) &&
      <button type="button" onClick={openMap}><Map size={17}/>{localizeText('学习地图', 'Learning map', language)}</button>}
    {studyStyle === 'continuous' && displayRouteOutlineItems.length > 0 && <details className="mobile-tools-outline">
      <summary>{localizeText('已讲目录', 'Reading outline', language)}</summary>
      {displayRouteOutlineItems.map(item => <button type="button" key={item.id} onClick={() => { mobileTools?.close(); handleJumpToRouteItem(item); }}>{item.title}</button>)}
    </details>}
    <button type="button" disabled={isExplanationBusy} onClick={() => { mobileTools?.close(); setMobileAskOpen(true); }}><MessageCircle size={17}/>{localizeText('问一下', 'Ask a question', language)}</button>
    {skimContentType === 'lecture' && <>
      <button type="button" disabled={isExplanationBusy || !messages.length} onClick={() => { mobileTools?.close(); void handleShowTakeaways(); }}><ListChecks size={17}/>{localizeText('看要点', 'Key points', language)}</button>
    </>}
    {activeRecordCard && showRecordCompletion && <div className="mobile-tools-completion">{recordCompletion}</div>}
  </>;

  return (
    <div ref={containerRef} className={`reading-conversation ${stage === 'reading' ? 'is-reading' : 'is-preparing'} ${compactReading ? 'is-compact-reading' : ''} ${mobileImmersive ? 'is-mobile-immersive' : ''} h-full bg-[#fffefb] flex flex-col relative overflow-hidden`}>
      {mobileImmersive && !needsSection && mobileTools?.target && createPortal(mobileReadingTools, mobileTools.target)}
      {mapOpen && <ReaderMapDialog onClose={closeMap}>
        {readingRoute?.nodes.length || activeRecordCard ?
          <SkimRecordShelf key={mapIdentity} route={readingRoute} deck={activeRecordCard ? recordDeck : null}
            autoBuild material={mapMaterial} onRepartition={onRepartition}
            messages={messages} title={lectureName} busy={isExplanationBusy || isGeneratingRoute}
            renderPractice={renderPractice && (card => <div onClickCapture={event => {
              if ((event.target as Element).closest('button')) closeMap();
            }}>{renderPractice(card)}</div>)}
            onEnrich={onReadingRouteChange && (route=>onReadingRouteChange(activeRecordCard?route:fitRequestedSections(route)))}
            tools={<CloseReaderMap onClick={closeMap}/>}
            onPage={onJumpToPage && (page => { closeMap(); setFocusMode(false); onJumpToPage(page); })}
            onMessage={showMapMessage}
            onAsk={!messages.at(-1)?.skimKnowledgeExtraction ? node => {
              closeMap();
              if (!input.trim()) setInput(english ? `Could you explain “${node.title}” in a little more detail?`
                : `能把「${node.title}」再讲得简单一点吗？`);
              if (mobileImmersive) setMobileAskOpen(true);
              requestAnimationFrame(() => chatInputRef.current?.focus({ preventScroll: true }));
            } : undefined}
            onContinue={!messages.at(-1)?.skimKnowledgeExtraction && !isRegeneratingMap ? () => {
              closeMap();
              void handleSend('继续领读', 'reading');
            } : undefined}
            onOpenRecord={(id,page,messageId) => {
              closeMap();
              if (id !== activeRecordCard?.id) onOpenRecord?.(id,page,messageId);
              else if (messageId) showMapMessage(messageId,page);
              else if (page) onJumpToPage?.(page);
            }}
          /> : <div className="reading-map-empty">
          <span role="status">{isGeneratingRoute ? localizeText('正在整理学习主线…','Preparing your learning map…',language)
            : routeError || localizeText('这次还没有生成学习地图。','No learning map yet.',language)}</span>
          {!isGeneratingRoute && <button type="button" className="reading-map-action" disabled={externalBusy}
            onClick={() => void loadMapRoute()}>{localizeText('生成学习地图','Generate map',language)}</button>}
          <CloseReaderMap onClick={closeMap}/>
        </div>}
      </ReaderMapDialog>}
      <div style={{ display: 'contents' }} inert={Boolean(activeUnderstanding)} aria-hidden={activeUnderstanding ? true : undefined}>
      {/* Selection Popover */}
      {selectionRect && (passage || !mobile) && createPortal(
        <div className="passage-toolbar" onMouseDown={e => e.preventDefault()}
            style={{ top: selectionRect.top, left: selectionRect.left }}
            ref={bar => {
              if (!bar) return;
              const half = bar.offsetWidth / 2 + 5;
              bar.style.left = Math.max(half, Math.min(document.documentElement.clientWidth - half, selectionRect.left)) + 'px';
              bar.style.top = Math.max(4, selectionRect.top + 40 - bar.offsetHeight) + 'px';
            }}
        >
            {termMode && selectionRect.term && !isExplanationBusy && (
              <button type="button" className="passage-term" onClick={() => {
                if (selectionRect.term) termPicker.toggle(selectionRect.term);
                window.getSelection()?.removeAllRanges();
                setSelectionRect(null);
              }}>
                {includesTerm(termPicker.terms, selectionRect.term.text)
                  ? (english ? 'Remove term' : '移除这个词')
                  : (english ? 'Unfamiliar term' : '这个词不熟')}
              </button>
            )}
            {passage && <button type="button" className="passage-explain" onClick={()=>openSelected('explanation')}>{english ? 'Explain passage' : '用白话讲这段'}</button>}
            {passage && <button type="button" className="passage-ask" onClick={()=>openSelected('question')}>{english ? 'Ask about this' : '就这段提问'}</button>}
            {onNotebookAdd &&
            <button
                type="button" onClick={handleAddToNotebook}>{english ? 'Save to notebook' : '记领读笔记'}</button>}
        </div>, document.body
      )}

      {/* Preparation keeps its own flow; formal reading has one compact context bar below. */}
      {stage !== 'reading' && (
      <div style={statusPanelStyle} className="reader-setup-area overflow-y-auto custom-scrollbar bg-stone-50/30 relative flex flex-col">
        <div className="p-4 sticky top-0 bg-white/95 backdrop-blur-sm z-10 border-b border-stone-100 flex items-center justify-between shrink-0">
            <div className="flex items-center space-x-2">
                <div className={`p-1.5 rounded-lg transition-colors ${
                    stage === 'diagnosis' ? 'bg-amber-100 text-amber-600' :
                    stage === 'tutoring' ? 'bg-rose-100 text-rose-600' : 
                    stage === 'quiz' ? 'bg-violet-100 text-violet-600' : 'bg-emerald-100 text-emerald-600'
                }`}>
                    {stage === 'diagnosis' ? <Map className="w-4 h-4" /> :
                     stage === 'tutoring' ? <BrainCircuit className="w-4 h-4" /> :
                     stage === 'quiz' ? <ShieldAlert className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
                </div>
                <div className="flex flex-col">
                   {/* UNIFIED TITLE */}
                   <h2 className="font-bold text-slate-800 text-base leading-tight">准备这次领读</h2>
                   
                   {/* SIMPLE STATUS BADGE */}
                   <div className="flex items-center mt-1">
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                        stage === 'diagnosis' ? 'bg-amber-50 text-amber-600' :
                        stage === 'tutoring' ? 'bg-rose-50 text-rose-600' :
                        stage === 'quiz' ? 'bg-violet-50 text-violet-600' : 'bg-emerald-50 text-emerald-600'
                      }`}>
                          {stage === 'diagnosis' && ((skimContentType !== 'lecture' || (skipDiagnosis && !studyMap)) ? "待配置" : "全书扫描中...")}
                          {stage === 'tutoring' && "AI 补习中"}
                          {stage === 'quiz' && "知识点确认"}
                      </span>
                   </div>
                </div>
            </div>
            

        </div>
        
        <div className="p-6 space-y-6 flex-1">
            {!showPreparationChat && explanationGenerationError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {explanationGenerationError}
              </div>
            )}
            {/* STAGE: DIAGNOSIS — 方案 A：新建段（skipDiagnosis 且尚无 studyMap）跳过诊断，直接进配置区。
                map 留到点「开始领读」时由 handleStartWithModuleCount→onRegenerateStudyMap 按所选范围生成。 */}
            {stage === 'diagnosis' && (skimContentType !== 'lecture' || (!studyMap && skipDiagnosis)) && onRegenerateStudyMap && (
                <div className="animate-in fade-in slide-in-from-top-4 duration-500">
                    <div className="bg-white rounded-2xl border border-stone-100 p-5 shadow-sm space-y-4">
                        <div className="flex items-start space-x-3">
                            <Rocket className="w-5 h-5 text-indigo-400 mt-0.5" />
                            <div>
                                <p className="text-sm font-bold text-slate-700">配置这段领读</p>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    {skimContentType === 'lecture'
                                        ? '选模块数、节奏与页码范围，点「开始领读」即按所选范围生成本段学习地图并开始。'
                                        : '选择本次页码与连续或分段学习。解读方式不变：先讲所选内容的梗概，再由你决定是否继续。'}
                                </p>
                            </div>
                        </div>
                        <div className="flex flex-col gap-2">
                            {contentTypeSelector}
                            {studyStyleSelector}
                            {!mobile && auxiliaryMaterialSelector}
                            {readingScopeSelector("skim-fresh")}
                            {routeError && <p role="alert" className="text-xs text-rose-600">{routeError}</p>}
                            {skimContentType !== 'lecture' && companionGuardNotice && (
                                <p className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                    {companionGuardNotice}
                                </p>
                            )}
                            <button
                                onClick={handleStartWithModuleCount}
                                disabled={!!pageRangeError || isExplanationBusy || isGeneratingRoute || isRegeneratingMap}
                                className="w-full py-3 mt-1 bg-slate-800 text-white rounded-xl font-bold hover:bg-slate-900 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                开始领读
                            </button>
                            {/* 问答模式入口：不走略读那套（无地图/阶段/页码），切到 App 的独立 tutor viewMode */}
                            {onStartTutorMode && (
                                <button
                                    type="button"
                                    onClick={onStartTutorMode}
                                    className="w-full py-3 bg-white text-indigo-700 border-2 border-indigo-200 rounded-xl font-bold hover:bg-indigo-50 transition-all flex items-center justify-center gap-2"
                                >
                                    <MessageCircle className="w-4 h-4" />
                                    问答模式
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* STAGE: DIAGNOSIS (Checklist) */}
            {stage === 'diagnosis' && studyMap && skimContentType === 'lecture' && (
                <div className="animate-in fade-in slide-in-from-top-4 duration-500">
                    <div className="mb-4">
                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">主题领域 (Topic)</h3>
                        <p className="text-lg font-extrabold text-slate-800">{studyMap.topic}</p>
                    </div>
                    
                    <div className="bg-white rounded-2xl border border-stone-100 p-5 shadow-sm space-y-4">
                        <div className="flex items-start space-x-3">
                            <HelpCircle className="w-5 h-5 text-indigo-400 mt-0.5" />
                            <div>
                                <p className="text-sm font-bold text-slate-700">阅读前准备</p>
                                <p className="text-xs text-slate-400 mt-0.5">勾选你已掌握的概念。没勾选的部分我会为你快速补课。</p>
                            </div>
                        </div>
                        
                        <div className="space-y-2">
                            {localPrereqs.map(p => (
                                <button
                                    key={p.id}
                                    onClick={() => togglePrereq(p.id)}
                                    className={`w-full flex items-center space-x-3 p-3 rounded-xl border transition-all text-left ${
                                        p.mastered 
                                        ? 'bg-emerald-50 border-emerald-100 text-emerald-700' 
                                        : 'bg-stone-50 border-stone-200 text-slate-600 hover:border-indigo-200'
                                    }`}
                                >
                                    <div className={`shrink-0 transition-colors ${p.mastered ? 'text-emerald-500' : 'text-stone-300'}`}>
                                        <CheckCircle2 className={`w-5 h-5 ${p.mastered ? 'fill-emerald-100' : ''}`} />
                                    </div>
                                    <span className="text-sm font-bold">{p.concept}</span>
                                </button>
                            ))}
                        </div>
                        
                        <div className="space-y-3 pt-2">
                            <button
                                onClick={startAdaptiveLearning}
                                className="w-full py-3 bg-slate-800 text-white rounded-xl text-sm font-bold shadow-lg shadow-slate-200 hover:bg-slate-700 active:scale-[0.98] transition-all flex items-center justify-center space-x-2"
                            >
                                <Rocket className="w-4 h-4" />
                                <span>{localPrereqs.every(p => p.mastered) ? "开始挑战 (Quiz)" : "开始自适应补习"}</span>
                            </button>
                            
                            {/* SKIP BUTTON */}
                            <button
                                onClick={handleSkipToReading}
                                className="w-full py-2.5 bg-white border border-stone-200 text-stone-500 rounded-xl text-xs font-bold hover:bg-stone-50 hover:text-stone-700 transition-all flex items-center justify-center space-x-2"
                            >
                                <SkipForward className="w-3.5 h-3.5" />
                                <span>我已掌握，直接开始全文导读</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* STAGE: TUTORING */}
            {stage === 'tutoring' && (
                <div className="animate-in fade-in">
                    <div className="bg-rose-50 border border-rose-100 rounded-xl p-4 mb-4 flex items-start space-x-3">
                        <BrainCircuit className="w-5 h-5 text-rose-500 mt-0.5" />
                        <div>
                            <h4 className="text-sm font-bold text-rose-700">递归补习中...</h4>
                            <p className="text-xs text-rose-600 mt-1">AI 正在为你讲解未掌握的前置知识。当你觉得都懂了，点击下方按钮开始挑战。</p>
                        </div>
                    </div>
                    
                    <div className="space-y-3">
                        <button
                            onClick={triggerQuiz}
                            className="w-full py-3 bg-white border-2 border-slate-800 text-slate-800 rounded-xl text-sm font-bold hover:bg-slate-800 hover:text-white transition-all flex items-center justify-center space-x-2 shadow-sm"
                        >
                            <span>我准备好接受挑战了</span>
                            <ArrowRight className="w-4 h-4" />
                        </button>

                         {/* SKIP BUTTON (Tutoring) */}
                        <button
                            onClick={handleSkipToReading}
                            className="w-full py-2 text-stone-400 text-xs font-bold hover:text-stone-600 transition-colors flex items-center justify-center"
                        >
                            跳过所有，直接开始阅读
                        </button>
                    </div>
                </div>
            )}

            {/* STAGE: QUIZ */}
            {stage === 'quiz' && (
                <div className="flex flex-col items-center justify-center h-full max-w-md mx-auto animate-in zoom-in-95 duration-500 relative">
                    {/* Skip Button (Quiz - Top Right) */}
                    <button
                        onClick={handleSkipToReading}
                        className="absolute -top-10 right-0 text-stone-400 hover:text-slate-600 text-xs font-bold flex items-center space-x-1 px-3 py-1.5 rounded-full hover:bg-stone-100 transition-all"
                    >
                        <span>跳过测验</span>
                        <SkipForward className="w-3.5 h-3.5" />
                    </button>

                    {!quizData ? (
                        <div className="text-center space-y-4">
                            <div className="w-16 h-16 bg-violet-100 rounded-full flex items-center justify-center mx-auto animate-pulse">
                                <ShieldAlert className="w-8 h-8 text-violet-500" />
                            </div>
                            <h3 className="text-lg font-bold text-slate-700">生成逻辑挑战中...</h3>
                            <p className="text-sm text-slate-400">正在生成针对前置知识的逻辑推导题 (Logic Gatekeeper)。</p>
                            <button
                                onClick={handleSkipToReading}
                                className="mt-4 text-xs text-violet-500 hover:text-violet-700 underline font-medium"
                            >
                                不等了，直接开始
                            </button>
                        </div>
                    ) : (
                        <div className="w-full bg-white rounded-3xl shadow-xl border border-stone-100 overflow-hidden">
                            <div className="bg-slate-800 p-6 text-white relative overflow-hidden">
                                <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -translate-y-1/2 translate-x-1/3"></div>
                                <div className="flex items-center space-x-2 mb-2 opacity-80">
                                    <ShieldAlert className="w-4 h-4" />
                                    <span className="text-xs font-bold uppercase tracking-widest">Logic Gatekeeper Quiz</span>
                                </div>
                                <h3 className="text-lg font-bold leading-snug">{quizData.question}</h3>
                            </div>

                            <div className="p-6 space-y-3">
                                {quizData.options.map((opt, idx) => {
                                    const isSelected = quizSelectedOption === idx;
                                    const isCorrect = idx === quizData.correctIndex;
                                    const showResult = quizSubmitted;
                                    
                                    let btnClass = "border-stone-200 hover:border-violet-300 hover:bg-violet-50 text-slate-600";
                                    if (isSelected) btnClass = "border-violet-500 bg-violet-50 text-violet-700 ring-1 ring-violet-500";
                                    
                                    if (showResult) {
                                        if (isCorrect) btnClass = "border-emerald-500 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500";
                                        else if (isSelected && !isCorrect) btnClass = "border-rose-500 bg-rose-50 text-rose-700 ring-1 ring-rose-500 opacity-60";
                                        else btnClass = "border-stone-100 text-stone-300 opacity-50";
                                    }

                                    return (
                                        <button
                                            key={idx}
                                            disabled={quizSubmitted}
                                            onClick={() => setQuizSelectedOption(idx)}
                                            className={`w-full text-left p-4 rounded-xl border transition-all text-sm font-medium flex items-center justify-between group ${btnClass}`}
                                        >
                                            <span>{opt}</span>
                                            {showResult && isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
                                            {showResult && isSelected && !isCorrect && <AlertCircle className="w-5 h-5 text-rose-500" />}
                                        </button>
                                    );
                                })}

                                {!quizSubmitted ? (
                                    <button
                                        onClick={submitQuiz}
                                        disabled={quizSelectedOption === null}
                                        className="w-full mt-4 py-3 bg-violet-600 text-white rounded-xl font-bold hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-violet-200"
                                    >
                                        提交答案
                                    </button>
                                ) : (
                                    <div className="mt-6 animate-in fade-in slide-in-from-bottom-2">
                                        <div className={`p-4 rounded-xl mb-4 text-sm leading-relaxed ${
                                            quizSelectedOption === quizData.correctIndex ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                                        }`}>
                                            <div className="font-bold mb-1 flex items-center">
                                                <Lightbulb className="w-4 h-4 mr-2" />
                                                {quizSelectedOption === quizData.correctIndex ? "回答正确！🎉" : "逻辑有误"}
                                            </div>
                                            {quizData.explanation}
                                        </div>
                                        {onRegenerateStudyMap && quizSelectedOption === quizData.correctIndex ? (
                                            <>
                                                <p className="text-xs font-bold text-stone-500 mb-2">选择领读段数</p>
                                                {isRegeneratingMap ? (
                                                    <div className="flex items-center justify-center gap-2 py-4 text-stone-500 text-sm">
                                                        <Loader2 className="w-4 h-4 animate-spin" />
                                                        <span>正在按所选模块数重新划分…</span>
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-col gap-2">
                                                        {studyStyleSelector}
                                                        {auxiliaryMaterialSelector}
                                                        <label className="text-xs text-stone-500 mb-1">领读分成几段（2～7）</label>
                                                        <select
                                                            value={selectedModuleCount}
                                                            onChange={(e) => setSelectedModuleCount(Number(e.target.value))}
                                                            className="w-full py-2.5 rounded-xl border-2 border-stone-200 focus:border-indigo-300 px-4 text-slate-700 text-sm font-medium bg-white"
                                                        >
                                                            {MODULE_OPTIONS.map((n) => (
                                                                <option key={n} value={n}>{n} 个模块</option>
                                                            ))}
                                                        </select>
                                                        <div className="flex flex-col gap-2">
                                                            <label className="text-xs text-stone-500">节奏</label>
                                                            <div className="flex gap-4">
                                                                <label className="flex items-center gap-2 cursor-pointer">
                                                                    <input
                                                                        type="radio"
                                                                        name="skim-pace-quiz"
                                                                        value="module"
                                                                        checked={skimPace === 'module'}
                                                                        onChange={() => setSkimPace('module')}
                                                                        className="accent-indigo-600"
                                                                    />
                                                                    <span className="text-sm text-slate-700">一次一个 module</span>
                                                                </label>
                                                                <label className="flex items-center gap-2 cursor-pointer">
                                                                    <input
                                                                        type="radio"
                                                                        name="skim-pace-quiz"
                                                                        value="part"
                                                                        checked={skimPace === 'part'}
                                                                        onChange={() => setSkimPace('part')}
                                                                        className="accent-indigo-600"
                                                                    />
                                                                    <span className="text-sm text-slate-700">一次一个 part</span>
                                                                </label>
                                                            </div>
                                                        </div>
                                                        <PageRangeInput
                                                            start={pageRangeStart}
                                                            end={pageRangeEnd}
                                                            onStartChange={setPageRangeStart}
                                                            onEndChange={setPageRangeEnd}
                                                            totalPages={totalPages}
                                                            idPrefix="skim-quiz"
                                                        />
                                                        <button
                                                            onClick={handleStartWithModuleCount}
                                                            disabled={!!pageRangeError}
                                                            className="w-full py-3 bg-slate-800 text-white rounded-xl font-bold hover:bg-slate-900 transition-all flex items-center justify-center space-x-2 shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
                                                        >
                                                            <span>{needRegenerate ? '按此模块数重新生成并开始领读' : '开始领读'}</span>
                                                        </button>
                                                    </div>
                                                )}
                                            </>
                                        ) : (
                                            <button
                                                onClick={() => startFormalReading()}
                                                className="w-full py-3 bg-slate-800 text-white rounded-xl font-bold hover:bg-slate-900 transition-all flex items-center justify-center space-x-2 shadow-xl"
                                            >
                                                {quizSelectedOption === quizData.correctIndex ? <Lock className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                                                <span>确认开始正式学习</span>
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}


        </div>
      </div>
      )}

      {/* DRAGGABLE SPLITTER (Hidden in Quiz / Focus / compact Reading mode) */}
      {stage !== 'quiz' && stage !== 'reading' && !focusMode && showPreparationChat && (
          <div 
            onMouseDown={startResize}
            className="h-2 bg-stone-100 border-y border-stone-200 cursor-row-resize flex items-center justify-center hover:bg-indigo-50 transition-colors z-40 shrink-0 select-none group"
          >
             <div className="w-10 h-0.5 rounded-full bg-stone-300 group-hover:bg-indigo-400"></div>
          </div>
      )}

      {/* 2. BOTTOM HALF: Chat (Hidden in Quiz Mode) */}
      {stage !== 'quiz' && showPreparationChat && (
      <div className="reader-dialogue flex-1 flex flex-col min-h-0 bg-white relative z-20">
        {mobileImmersive ? null : compactReading ? (
          <div className="reader-compact-bar shrink-0">
            <div className="reader-compact-heading">
              <p className="reader-compact-title">
                {activeRecordCard
                  ? <>Module {activeRecordCard.moduleIndex}{activeRecordCard.partIndex == null ? '' : ` · Part ${activeRecordCard.partIndex}`} · {recordLabels.label(activeRecordCard, 'title')}</>
                  : needsSection ? localizeText('分段式领读', 'Reading by section', language)
                  : localizeText('一起读下去', 'Read together', language)}
              </p>
              <p className="reader-compact-subtitle">
                {activeRecordCard
                  ? language === 'en' ? `Pages ${activeRecordCard.pageStart}–${activeRecordCard.pageEnd} · On page ${currentPage}` : `第 ${activeRecordCard.pageStart}–${activeRecordCard.pageEnd} 页 · 当前第 ${currentPage} 页`
                  : needsSection ? localizeText(`第 ${configuredRangeStart}–${configuredRangeEnd} 页`, `Pages ${configuredRangeStart}–${configuredRangeEnd}`, language)
                  : language === 'en' ? `Pages ${configuredRangeStart}–${configuredRangeEnd} · Continuous reading` : `第 ${configuredRangeStart}–${configuredRangeEnd} 页 · 连续领读`}
                {activeRecordCard && <span> · {localizeText(activeRecordCard.status === 'completed' ? '已学完' : '学习中', activeRecordCard.status === 'completed' ? 'Completed' : 'In progress', language)}</span>}
              </p>
              {activeRecordCard && recordLabels.failed && <button type="button" onClick={recordLabels.retry} className="text-xs text-amber-700 underline">{localizeText('分段翻译失败，点击重试', 'Section translation failed. Retry', language)}</button>}
            </div>
            <div className="reader-compact-actions" ref={readingToolsRef}>
              {!needsSection && (activeRecordCard || skimContentType === 'lecture'
                ? <button type="button" className="reader-compact-button" aria-haspopup="dialog" onClick={openMap}>
                    <Map size={15}/>{localizeText('学习地图', 'Learning map', language)}
                  </button>
                : <button type="button" className="reader-compact-button" aria-expanded={routeOutlineOpen}
                    onClick={() => { setReadingToolsOpen(false); setRouteOutlineOpen(v => !v); }}>
                    <Library size={15}/>{localizeText('目录', 'Sections', language)}
                  </button>)}
              <button type="button" className="reader-compact-button reader-compact-icon" aria-label={localizeText('领读工具', 'Reading tools', language)} aria-expanded={readingToolsOpen}
                onClick={() => { setRouteOutlineOpen(false); setReadingToolsOpen(v => !v); }}><MoreHorizontal className="h-4 w-4" /></button>
              <button type="button" className="reader-compact-button reader-compact-icon" onClick={() => setFocusMode(v => !v)} aria-label={localizeText(focusMode ? '退出放大领读' : '放大领读', focusMode ? 'Exit expanded reading' : 'Expand reading', language)}>
                {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              {readingToolsOpen && <div className="reader-tools-popover" aria-label={localizeText('领读工具', 'Reading tools', language)}>
                {skimContentType === 'lecture' && studyStyle === 'continuous' && <button type="button"
                  onClick={() => { setReadingToolsOpen(false); setRouteOutlineOpen(true); }}>
                  <Library size={15}/>{localizeText('已讲目录','Reading outline',language)}
                </button>}
                {skimContentType === 'lecture' && (studyStyle === 'continuous' || activeRecordCard) && <>
                  <button type="button" disabled={isExplanationBusy || messages.length === 0} onClick={() => { setReadingToolsOpen(false); void handleShowTakeaways(); }}>
                    {takeawaysLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListChecks className="h-3.5 w-3.5" />}{localizeText('看要点', 'Key points', language)}
                  </button>
                </>}
                <button type="button" onClick={() => { setReadingToolsOpen(false); chatContainerRef.current?.scrollTo({ top: chatContainerRef.current.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }}><ArrowDown className="h-3.5 w-3.5" />{localizeText('读到末尾', 'Jump to the end', language)}</button>
                {onPdfPanelPercentChange && <label className="reader-width-control">{localizeText('PDF 占比', 'PDF width', language)} · {Math.round(pdfPanelPercent)}%
                  <input type="range" min="35" max="55" value={pdfPanelPercent} onChange={event => onPdfPanelPercentChange(Number(event.target.value))} aria-label={localizeText('PDF 占比', 'PDF width', language)} />
                </label>}
              </div>}
            </div>
          </div>
        ) : (
        <div className="reader-context-bar shrink-0">
            <div className="reader-context-heading">
                <div className="reader-context-icon">
                    {stage === 'tutoring' ? <Bot className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                    <span className="reader-context-title">
                        {stage === 'tutoring' ? 'AI 补习助手' : '一起读下去'}
                    </span>
                    {stage === 'reading' && (
                        <p className="reader-context-subtitle">
                          {skimContentType === 'paper' ? (studyStyle === 'records' ? '论文 · 分段领读' : '论文 · 顺序领读') : skimContentType === 'article' ? (studyStyle === 'records' ? '文章 · 分段领读' : '文章 · 顺序领读') : `Lecture · ${studyStyle === 'records' ? '分段式领读' : '整段式领读'}`}
                        </p>
                    )}
                </div>
            </div>
            {stage === 'reading' && (
              <div className="reader-context-actions">
                {activeRecordCard && (
                  <button
                    type="button"
                    disabled={isExplanationBusy} onClick={onOpenRecordShelf}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition-colors"
                  >
                    <Library className="h-3.5 w-3.5" />
                    <span>{localizeText('学习地图','Learning map',language)}</span>
                  </button>
                )}
                {(studyStyle === 'continuous' || (studyStyle === 'records' && activeRecordCard)) && skimContentType === 'lecture' && (
                  <button
                      type="button"
                      onClick={() => void handleShowTakeaways()}
                      disabled={isExplanationBusy || messages.length === 0}
                      title={messages.length === 0
                        ? '开始领读后可以看要点'
                        : studyStyle === 'records'
                          ? '回看当前分段已经讲过的内容'
                          : '回看当前领读已经讲过的内容'}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50 transition-colors"
                  >
                      {takeawaysLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ListChecks className="w-3.5 h-3.5" />}
                      <span>看要点</span>
                  </button>
                )}
                <button
                    type="button"
                    onClick={() => setFocusMode((v) => !v)}
                    title={focusMode ? '退出放大领读' : '放大领读'}
                    aria-label={focusMode ? '退出放大领读' : '放大领读'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-white text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition-colors"
                >
                    {focusMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            )}
        </div>

        )}

        {!mobileImmersive && !compactReading && stage === 'reading' && skimContentType !== 'lecture' && studyStyle === 'continuous' && (
          <div className="reader-route-overview px-5 py-2 text-xs text-stone-500">
            本次范围：PDF {configuredRangeStart}–{configuredRangeEnd} · {pageRangeLabel}
          </div>
        )}

        {!mobileImmersive && !compactReading && activeRecordCard && (
          <div className="reader-record-context shrink-0 border-b border-indigo-100 bg-indigo-50/45 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase text-indigo-600">
                  Module {activeRecordCard.moduleIndex}{activeRecordCard.partIndex == null ? '' : ` · Part ${activeRecordCard.partIndex}`}
                </p>
                <p className="mt-1 truncate text-sm font-black text-slate-800">{recordLabels.label(activeRecordCard, 'title')}</p>
                {recordLabels.failed && <button type="button" onClick={recordLabels.retry} className="text-xs text-amber-700 underline">{localizeText('分段翻译失败，点击重试', 'Section translation failed. Retry', language)}</button>}
                <p className="mt-0.5 text-[11px] font-semibold text-slate-400">{language === 'en' ? `Pages ${activeRecordCard.pageStart}–${activeRecordCard.pageEnd} · Currently on page ${currentPage}` : `第 ${activeRecordCard.pageStart}-${activeRecordCard.pageEnd} 页 · 当前停在第 ${currentPage} 页`}</p>
              </div>
              <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-black ${activeRecordCard.status === 'completed'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}>
                {activeRecordCard.status === 'completed' ? localizeText('已学完', 'Completed', language) : localizeText('学习中', 'In progress', language)}
              </span>
            </div>
          </div>
        )}

        {needsSection && (
          <div className={messages.length ? 'reader-route-overview space-y-2' : 'flex-1 overflow-y-auto px-6 py-5'}>
            {isGeneratingRoute || isRegeneratingMap ? (
              messages.length ? (
                <p role="status" className="m-0 flex items-center gap-2 text-xs font-semibold text-indigo-700">
                  <Loader2 className="h-4 w-4 animate-spin" />{localizeText('正在准备分段目录…', 'Preparing sections…', language)}
                </p>
              ) : <ReadingWaitingCat preparingSections />
            ) : (
              <div className={messages.length ? 'space-y-2' : 'flex min-h-full flex-col items-center justify-center gap-3 text-center'}>
                {recordDeck ? (
                  <button type="button" className="reader-compact-button" onClick={onOpenRecordShelf}>
                    <Map size={15}/>{localizeText('返回学习地图选段', 'Choose a section on the map', language)}
                  </button>
                ) : (
                  <>
                    <p role="status" className="text-sm font-semibold text-stone-700">
                      {routeError ? localizeText('分段目录生成失败', 'Could not prepare sections', language)
                        : localizeText('分段目录尚未生成', 'No sections yet', language)}
                    </p>
                    {(pageRangeError || routeError) && <p role="alert" className="max-w-md break-words text-xs leading-5 text-rose-700">{pageRangeError || routeError}</p>}
                    <button
                      type="button"
                      onClick={handleReplanReadingRoute}
                      disabled={isExplanationBusy || !onReadingRouteChange || !(pdfDataUrl || fullText) || !!pageRangeError}
                      className="reader-compact-button"
                    >
                      <RefreshCw size={15}/>{localizeText('重新生成分段', 'Retry section generation', language)}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {!mobileImmersive && stage === 'reading' && studyStyle === 'continuous' && (!compactReading || routeOutlineOpen) && (displayRouteOutlineItems.length > 0 || isGeneratingRoute || routeError || !!onReadingRouteChange) && (
            <div className={`reader-outline shrink-0 ${compactReading ? 'reader-outline-popover' : ''}`}>
                <div className="flex items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={() => setRouteOutlineOpen((v) => !v)}
                        className="reader-outline-toggle flex min-w-0 items-center gap-2 text-left"
                        aria-expanded={routeOutlineOpen}
                    >
                        <Map className="h-4 w-4 shrink-0 text-indigo-600" />
                        <div className="min-w-0">
                            <p className="m-0 text-xs font-bold text-indigo-700">已讲目录</p>
                            <p className="m-0 truncate text-[11px] text-slate-500">
                                {routeStatusHint}
                            </p>
                        </div>
                    </button>
                    <div className="reader-outline-actions flex shrink-0 items-center gap-1.5">
                        <button
                            type="button"
                            onClick={handleReplanReadingRoute}
                            disabled={isGeneratingRoute || isChatLoading || !onReadingRouteChange || !(pdfDataUrl || fullText) || !!pageRangeError}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-100 bg-white px-2 py-1 text-[11px] font-bold text-indigo-600 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
                            title="只重规划后续领读路线，不改动已经生成的消息书签"
                        >
                            {isGeneratingRoute ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                            <span>{readingRoute ? '重规划后续' : '规划后续'}</span>
                        </button>
                        {latestRouteItem && activeRouteItemId !== latestRouteItem.id && (
                            <button
                                type="button"
                                onClick={handleReturnToLatestReading}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-100 bg-white px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 transition-colors"
                                title="回到最近一次正式领读消息"
                            >
                                <SkipForward className="h-3.5 w-3.5" />
                                <span>回到最新</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setRouteOutlineOpen((v) => !v)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-100 bg-white px-2 py-1 text-[11px] font-bold text-indigo-600 hover:bg-indigo-50 transition-colors"
                        >
                            <span>{routeOutlineOpen ? '收起' : isGeneratingRoute ? '规划中' : `${displayRouteOutlineItems.length} 个位置`}</span>
                            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${routeOutlineOpen ? 'rotate-180' : ''}`} />
                        </button>
                    </div>
                </div>
                {!routeOutlineOpen && routeError && <p className="mt-2 text-[11px] leading-5 text-rose-700" role="alert">{routeError}</p>}
                {routeOutlineOpen && (
                    <div className="reader-outline-list mt-3 max-h-44 space-y-1 overflow-y-auto pr-1 custom-scrollbar">
                        {routeNeedsRefresh && (
                            <div className="rounded-lg border border-amber-100 bg-amber-50 px-2.5 py-2 text-[11px] font-medium leading-5 text-amber-800">
                                后续路线来自旧配置；已读消息书签不会改变，可点「重规划后续」更新接下来的安排。
                            </div>
                        )}
                        {routeError && (
                            <div className="rounded-lg border border-rose-100 bg-rose-50 px-2.5 py-2 text-[11px] font-medium leading-5 text-rose-700">
                                {routeError}
                            </div>
                        )}
                        {isGeneratingRoute && displayRouteOutlineItems.length === 0 && (
                            <div className="flex items-center gap-2 rounded-lg bg-white/70 px-2.5 py-2 text-[11px] font-bold text-indigo-500">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                正在规划后续领读路线...
                            </div>
                        )}
                        {!isGeneratingRoute && displayRouteOutlineItems.length === 0 && (
                            <div className="rounded-lg bg-white/70 px-2.5 py-2 text-[11px] font-medium leading-5 text-slate-500">
                                还没有正式讲解位置。开始领读或说“继续”后，讲过的位置会记在这里。
                            </div>
                        )}
                        {displayRouteOutlineItems.map((item) => {
                            const isActive = activeRouteItemId === item.id;
                            const isLatest = latestRouteItem?.id === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => { handleJumpToRouteItem(item); if (compactReading) setRouteOutlineOpen(false); }}
                                    aria-current={isActive ? 'true' : undefined}
                                    className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                                        isActive
                                            ? 'bg-white text-indigo-800 shadow-sm ring-1 ring-indigo-100'
                                            : 'text-slate-600 hover:bg-white/75 hover:text-indigo-700'
                                    } ${item.level === 'part' ? 'pl-5' : ''}`}
                                >
                                    <span className={`mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${isActive ? 'bg-indigo-500' : 'bg-indigo-200'}`} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-xs font-bold">
                                            {item.prefix}
                                            <span className="font-semibold text-slate-500"> · {item.title}</span>
                                            {isActive && !isLatest && (
                                                <span className="ml-1 rounded-full bg-indigo-100 px-1.5 py-0.5 text-[9px] font-black text-indigo-700">
                                                    正在回看
                                                </span>
                                            )}
                                            {isLatest && (
                                                <span className="ml-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-black text-emerald-700">
                                                    最新讲到
                                                </span>
                                            )}
                                        </span>
                                        {item.pageLabel && (
                                            <span className="mt-0.5 block text-[10px] font-medium text-slate-400">
                                                {item.pageLabel}
                                            </span>
                                        )}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        )}

        {(!needsSection || messages.length > 0) && <div className="reader-transcript-frame">
        {railEntries.length > 0 && <ReadingConversationRail
          key={`${understandingScope}:${stage}`}
          entries={railEntries}
          english={language === 'en'}
          streamRef={chatContainerRef}
          messageRefs={messageRefs}
          onJump={jumpToReadingMessage}
          onCancelJump={cancelReadingBookmark}
        />}
        <div ref={chatContainerRef} className="reading-chat flex-1 min-w-0 overflow-y-auto custom-scrollbar bg-white"
          onCopy={copyReadingFormula} onClickCapture={pickTerm} onKeyDownCapture={pickTerm}>
             {messages.length === 0 ? (
               <ReadingWaitingCat
                 key={`${readingSessionKey}:${isChatLoading ? 'reading' : isGeneratingRoute || isRegeneratingMap ? 'preparing' : 'idle'}`}
                  preparing={!isChatLoading && (isRegeneratingMap || isGeneratingRoute)}
                  idleMessage={isChatLoading || isGeneratingRoute || isRegeneratingMap ? undefined
                    : stage === 'tutoring' ? localizeText('输入你想补习的概念。', 'Enter a concept you want to review.', language)
                    : mobileImmersive ? localizeText('点下方的“开始领读”即可开始。', 'Tap “Start reading” below to begin.', language)
                    : localizeText('这里还没有讲解。输入“开始领读”即可开始。', 'No explanation yet. Send “Start reading” to begin.', language)}
               />
             ) : (
                 <>
                 {messages.map((msg, idx) => {
                    const messageId = getStableMessageId(msg, idx);
                    const activeExplanationVariant = getActiveSkimExplanationVariant(msg);
                    const displayedModel = activeExplanationVariant?.readingModel ?? msg.readingModel;
                    const explanationState = msg.skimExplanation;
                    const displayedText = getDisplayedSkimMessageText(msg);
                    const displayedMedia = getDisplayedSkimReadingMedia(msg);
                    const deferredItems = activeExplanationVariant && explanationState
                      ? activeExplanationVariant.deferredSpineItemIds
                          .map((id) => explanationState.spineItems.find((item) => item.id === id))
                          .filter((item): item is NonNullable<typeof item> => Boolean(item))
                      : [];
                    const availableVariantKeys = explanationState
                      ? (Object.keys(explanationState.variants) as SkimExplanationVariantKey[])
                          .filter((key) => Boolean(explanationState.variants[key]))
                      : [];
                    const isLegacyRecordExplanation = Boolean(
                      studyStyle === 'records'
                      && activeRecordCard
                      && canRewriteSkimExplanation(stage, studyStyle, Boolean(activeRecordCard))
                      && isLegacyRecordExplanationCandidate(msg)
                    );
                    return (
                    <div
                        key={messageId}
                        data-reading-message={messageId}
                        ref={(node) => {
                            messageRefs.current[messageId] = node;
                        }}
                        className={`reader-message flex scroll-mt-3 ${msg.role === 'user' ? 'is-user justify-end' : 'is-model justify-start'}`}
                    >
                        <div
                            ref={msg.role === 'model' ? replyArrivalRef(msg) : undefined}
                            className={`reader-message-card relative text-sm transition-colors ${
                            msg.role === 'user'
                            ? 'group bg-amber-100 text-amber-900 rounded-2xl rounded-tr-none shadow-sm'
                            : 'reading-reply-paper reader-model-reply text-slate-700'
                        }`}
                        >
                            {msg.role === 'model' && <span className="reading-reply-bookmark" aria-hidden="true" />}
                            {msg.role === 'model' && <div className="reader-message-label"><span>{msg.skimTermLesson
                              ? localizeText('圈词讲解', 'Selected terms', language) + (msg.skimTermLesson.total > 1 ? ' · ' + (msg.skimTermLesson.index + 1) + ' / ' + msg.skimTermLesson.total : '')
                              : msg.skimReadingFormal ? localizeText('主线领读', 'Guided reading', language) : localizeText('AI 回复', 'AI reply', language)}{isReadingModel(displayedModel) && ' · ' + readingModelLabel(displayedModel)}</span><span aria-hidden="true" /></div>}
                            {msg.role === 'user' && !needsSection && stage !== 'diagnosis' && (
                                <button
                                    type="button"
                                    title="编辑并重发"
                                    aria-label="编辑并重发"
                                    onClick={() => handleEditUserMessageAtIndex(idx)}
                                    className="absolute top-1.5 right-1.5 z-10 rounded-md bg-indigo-700/90 p-1.5 text-white opacity-0 shadow-sm transition-opacity hover:bg-indigo-800 group-hover:opacity-100 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-white/60 min-h-[32px] min-w-[32px] flex items-center justify-center"
                                >
                                    <PencilLine className="w-3.5 h-3.5" aria-hidden />
                                </button>
                            )}
                            {getMessageImages(msg).map((img, imgIdx) => (
                                <img
                                    key={imgIdx}
                                    src={img}
                                    alt="用户上传"
                                    className="max-w-full rounded-lg mb-2"
                                />
                            ))}
                            {explanationState && activeExplanationVariant && availableVariantKeys.length > 1 && (
                              <details className="mb-3 border-b border-stone-200 pb-2">
                                <summary className="cursor-pointer text-xs">{localizeText('已保存的版本', 'Saved versions', language)}</summary>
                                {availableVariantKeys.map((key) => (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() => handleSelectExplanationVariant(messageId, key)}
                                    disabled={isExplanationBusy}
                                    aria-pressed={explanationState.activeVariantKey === key}
                                    className={`rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${explanationState.activeVariantKey === key
                                      ? 'border-indigo-200 bg-indigo-100 text-indigo-700'
                                      : 'border-stone-200 bg-white text-slate-500 hover:border-indigo-200 hover:text-indigo-600'
                                    }`}
                                  >
                                    {SKIM_VARIANT_LABELS[key]}
                                  </button>
                                ))}
                              </details>
                            )}
                            <div className="passage-anchor">
                            <div className="reader-message-body" data-preserve-language="true"
                              data-passage-variant={msg.role === 'model' && stage === 'reading' ? explanationState?.activeVariantKey ?? 'original' : undefined}>
                              {msg.role === 'model' && displayedMedia ? <ReadingMessage
                                preserveStoredContent
                                text={normalizeGeneratedLineBreaks(displayedText)} media={displayedMedia}
                                components={MarkdownComponents} pdfDataUrl={pdfDataUrl} onPage={onJumpToPage} language={language} userRequest={previousLearnerRequest(messages, idx)}
                              /> : <ReactMarkdown enabled={false} userRequest={previousLearnerRequest(messages, idx)}
                                  components={MarkdownComponents}
                                  remarkPlugins={[remarkMath, remarkGfm]}
                                  rehypePlugins={[rehypeKatex]}
                                  className={msg.role === 'user' ? 'prose-invert' : ''}
                              >
                                  {normalizeGeneratedLineBreaks(displayedText)}
                              </ReactMarkdown>}
                            </div>
                            {!!msg.passageNotes?.length && <PassageMarkers notes={msg.passageNotes} variant={explanationState?.activeVariantKey ?? 'original'} english={english}
                              onOpen={(id, button, excerpt) => {
                                const rect = button.getBoundingClientRect();
                                const note = msg.passageNotes?.find(n => n.id === id);
                                if (note) showNote(messageId, note, excerpt, rect.right, rect.top);
                              }}/>}
                            </div>
                            {msg.role === 'model' && idx === messages.length - 1 && nextGroup && pendingLesson && (
                              <p className="reader-term-next">
                                {localizeText('下一组', 'Next group', language)} {pendingLesson.index + 2}/{pendingLesson.groups.length}
                                {' · '}{nextGroup.labels.join(english ? ', ' : '、')}
                              </p>
                            )}
                            {explanationState && activeExplanationVariant && deferredItems.length > 0 && (
                              <details className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                                <summary className="cursor-pointer text-xs font-bold text-amber-800 marker:text-amber-500">
                                  AI 暂时替你记着 {deferredItems.length} 项
                                </summary>
                                <div className="mt-2 space-y-2 border-t border-amber-100 pt-2">
                                  {deferredItems.map((item) => (
                                    <div key={item.id} className="text-xs leading-5 text-slate-600">
                                      <p className="m-0 font-bold text-slate-700">
                                        {item.titleZh}{item.titleEn ? `（${item.titleEn}）` : ''}
                                      </p>
                                      <p className="m-0">{item.summary}</p>
                                      {item.pageRefs.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => onJumpToPage?.(item.pageRefs[0])}
                                          disabled={!onJumpToPage}
                                          className="mt-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-800 disabled:cursor-default"
                                        >
                                          原文{formatSkimPageRefs(item.pageRefs)}
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </details>
                            )}
                            {!mobile && explanationState && activeExplanationVariant && (
                              <div className="mt-3 border-t border-stone-200 pt-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {explanationState.sourcePageRefs.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => onJumpToPage?.(explanationState.sourcePageRefs[0])}
                                      disabled={!onJumpToPage || isExplanationBusy}
                                      className="rounded-lg px-2 py-1.5 text-[11px] font-bold text-slate-500 hover:bg-stone-100 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      原文{formatSkimPageRefs(explanationState.sourcePageRefs)}
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                            {!mobile && isLegacyRecordExplanation && activeRecordCard && (
                              <div className="mt-3 border-t border-stone-200 pt-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onJumpToPage?.(activeRecordCard.pageStart)}
                                    disabled={!onJumpToPage || isExplanationBusy}
                                    className="rounded-lg px-2 py-1.5 text-[11px] font-bold text-slate-500 hover:bg-stone-100 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    原文第 {activeRecordCard.pageStart}{activeRecordCard.pageEnd !== activeRecordCard.pageStart ? `–${activeRecordCard.pageEnd}` : ''} 页
                                  </button>
                                </div>
                              </div>
                            )}
                            {stage === 'reading' && msg.role === 'model' && !msg.isQuiz && !msg.skimKnowledgeExtraction && !msg.skimKnowledgeExtractionFeedback && displayedText.trim() && (
                              <RecallEntry scope={JSON.stringify([understandingScope,messageId,explanationState?.activeVariantKey])} model={readingModel}
                                section={()=>{
                                  const bounds=resolveSkimExplanationPageBounds(configuredRangeStart,configuredRangeEnd,studyStyle==='records'?activeRecordCard:null);
                                  const pages=pdfPageTexts.map((text,i)=>({page:i+1,text})).filter(p=>p.page>=bounds.pageStart && p.page<=bounds.pageEnd);
                                  const refs=activeExplanationVariant?.pageRefs?.length ? activeExplanationVariant.pageRefs : messageExcerptPages(displayedText,pages.map(p=>p.page));
                                  return {title:lectureName||localizeText('当前讲义','Current lecture',language),focus:displayedText,pages:refs.length?pages.filter(p=>refs.includes(p.page)):pages};
                                }}/>
                            )}
                            {activeRecordCard && stage === 'reading' && idx === messages.length-1 && msg.role === 'model' && !isExplanationBusy && renderPractice?.(activeRecordCard)}
                            {!mobile && stage === 'reading' && msg.role === 'model' && !msg.isQuiz && !msg.skimKnowledgeExtraction && !msg.skimKnowledgeExtractionFeedback && displayedText.trim().length > 30 && (
                              <div className="reader-understanding-entry">
                                <button type="button" disabled={isExplanationBusy || !(pdfDataUrl || fullText)} onClick={event => openUnderstanding(msg, idx, event.currentTarget)}>
                                  <Lightbulb className="h-3.5 w-3.5" />陪我想通这个
                                </button>
                                <span>读过了但没进脑子？一起拆开想</span>
                              </div>
                            )}
                        </div>
                    </div>
                    );
                 })}

                 {/* “看要点”：Lecture 整段式与当前分段中的轻量回看与临时提取。 */}
                 {stage === 'reading' && takeawaysPanelOpen && skimContentType === 'lecture' && (studyStyle === 'continuous' || (studyStyle === 'records' && activeRecordCard)) && (
                     <div className="rounded-2xl border-2 border-amber-200 bg-amber-50/80 p-4 space-y-3 animate-in fade-in slide-in-from-bottom-2">
                         <div className="flex items-start justify-between gap-3">
                             <div className="flex min-w-0 items-start gap-2 text-amber-900">
                                 <ListChecks className="mt-0.5 h-4 w-4 shrink-0" />
                                 <div>
                                     <p className="m-0 text-sm font-black">{studyStyle === 'records' ? '这一分段讲过的要点' : '刚才讲过的要点'}</p>
                                     <p className="m-0 mt-0.5 text-[11px] font-medium text-amber-800/70">
                                       {studyStyle === 'records' ? '只整理当前分段对话里实际出现过的内容。' : '只整理你在当前领读里实际看过的内容。'}
                                     </p>
                                 </div>
                             </div>
                             <button
                                 type="button"
                                 onClick={() => setTakeawaysPanelOpen(false)}
                                 disabled={takeawaysLoading || knowledgeExtractionLoading}
                                 aria-label="关闭要点"
                                 className="rounded-lg p-1 text-amber-700 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                             >
                                 <X className="h-4 w-4" />
                             </button>
                         </div>

                         {takeawaysLoading ? (
                             <div className="flex items-center gap-2 rounded-xl border border-amber-100 bg-white/80 px-3 py-4 text-xs font-bold text-amber-800">
                                 <Loader2 className="h-4 w-4 animate-spin" />正在把已经讲过的内容整理成要点…
                             </div>
                         ) : takeawaysError && !moduleTakeaways ? (
                             <div className="rounded-xl border border-rose-100 bg-white/80 p-3">
                                 <p className="m-0 text-xs font-medium text-rose-600">{takeawaysError}</p>
                                 <button
                                     type="button"
                                     onClick={() => void handleShowTakeaways()}
                                     className="mt-2 text-xs font-bold text-amber-800 hover:underline"
                                 >
                                     重试
                                 </button>
                             </div>
                         ) : moduleTakeaways ? (
                           <>
                             <div className="space-y-2">
                                 {moduleTakeaways.filter((item) => item.status === 'explained').map((item) => (
                                     <article key={item.id} className="rounded-xl border border-amber-100 bg-white/90 p-3 shadow-sm">
                                         <div className="flex items-start justify-between gap-3">
                                             <h4 className="m-0 text-sm font-black text-slate-800">
                                                 {item.titleZh}{item.titleEn ? <span className="ml-1 font-bold text-slate-500">({item.titleEn})</span> : null}
                                             </h4>
                                             {item.pageRefs.length > 0 ? (
                                                 <button
                                                     type="button"
                                                     onClick={() => onJumpToPage?.(item.pageRefs[0])}
                                                     disabled={!onJumpToPage}
                                                     className="shrink-0 rounded-full bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-600 hover:bg-indigo-100 disabled:cursor-default"
                                                 >
                                                     原文{formatSkimPageRefs(item.pageRefs)}
                                                 </button>
                                             ) : (
                                                 <span className="shrink-0 text-[10px] font-medium text-slate-400">旧对话无页码</span>
                                             )}
                                         </div>
                                         <p className="m-0 mt-2 text-xs leading-5 text-slate-700"><span className="font-bold text-amber-800">大白话：</span>{item.plainLanguage}</p>
                                         <p className="m-0 mt-1 text-xs leading-5 text-slate-500"><span className="font-bold text-slate-600">它在这里的作用：</span>{item.connection}</p>
                                     </article>
                                 ))}
                             </div>

                             {moduleTakeaways.some((item) => item.status === 'deferred') && (
                                 <details className="rounded-xl border border-amber-200 bg-amber-100/50 px-3 py-2">
                                     <summary className="cursor-pointer text-xs font-bold text-amber-900 marker:text-amber-600">
                                         AI 暂时替你记着 {moduleTakeaways.filter((item) => item.status === 'deferred').length} 项
                                     </summary>
                                     <p className="mb-2 mt-1 text-[10px] font-medium text-amber-800/70">这些内容还没有正式展开，不会拿来考你。</p>
                                     <div className="space-y-2 border-t border-amber-200 pt-2">
                                         {moduleTakeaways.filter((item) => item.status === 'deferred').map((item) => (
                                             <div key={item.id} className="rounded-lg bg-white/70 p-2 text-xs text-slate-600">
                                                 <p className="m-0 font-bold text-slate-700">{item.titleZh}{item.titleEn ? ` (${item.titleEn})` : ''}</p>
                                                 <p className="m-0 mt-1 leading-5">{item.plainLanguage}</p>
                                                 {item.pageRefs.length > 0 && (
                                                     <button
                                                         type="button"
                                                         onClick={() => onJumpToPage?.(item.pageRefs[0])}
                                                         disabled={!onJumpToPage}
                                                         className="mt-1 text-[10px] font-bold text-indigo-600 hover:underline disabled:cursor-default"
                                                     >
                                                         原文{formatSkimPageRefs(item.pageRefs)}
                                                     </button>
                                                 )}
                                             </div>
                                         ))}
                                     </div>
                                 </details>
                             )}

                             <div className="flex flex-wrap gap-2 pt-1">
                                 <button
                                     type="button"
                                     onClick={() => {
                                         const text = formatSkimTakeawaysForNotebook(moduleTakeaways);
                                         navigator.clipboard.writeText(text).catch(() => {});
                                         if (onNotebookAdd) onNotebookAdd(`【${studyStyle === 'records' ? '本段' : '本次领读'}要点】\n${text}`, 'skim');
                                     }}
                                     className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100"
                                 >
                                     <ClipboardList className="h-3.5 w-3.5" />
                                     {onNotebookAdd ? '复制并记到笔记' : '复制要点'}
                                 </button>
                                 <button
                                     type="button"
                                     id="skim-takeaways-write-toggle"
                                     onClick={() => setTakeawaysWriteOpen((o) => !o)}
                                     aria-expanded={takeawaysWriteOpen}
                                     aria-controls="skim-takeaways-write-panel"
                                     className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100"
                                 >
                                     <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${takeawaysWriteOpen ? 'rotate-180' : ''}`} aria-hidden />
                                     <PencilLine className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                     我要写笔记
                                 </button>
                                 <button
                                     type="button"
                                     onClick={() => void handleStartKnowledgeExtraction()}
                                     disabled={knowledgeExtractionLoading || !moduleTakeaways.some((item) => item.status === 'explained')}
                                     className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
                                 >
                                     {knowledgeExtractionLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BrainCircuit className="h-3.5 w-3.5" />}
                                     合上要点，考考我
                                 </button>
                             </div>
                             {knowledgeExtractionError && (
                                 <p className="m-0 text-[11px] font-medium text-rose-600" role="status">{knowledgeExtractionError}</p>
                             )}

                             {takeawaysWriteOpen && activeTakeawaysDraftId != null && (
                             <div
                                 id="skim-takeaways-write-panel"
                                 role="region"
                                 aria-labelledby="skim-takeaways-write-toggle"
                                 className="mt-1 space-y-3 border-t border-amber-200/80 pt-3"
                             >
                                 <textarea
                                     ref={takeawaysDraftTextareaRef}
                                     id="skim-takeaways-draft-input"
                                     value={takeawaysDraftText}
                                     onChange={(e) => updateTakeawaysDraft(e.target.value)}
                                     rows={5}
                                     placeholder="用自己的话整理，支持数学公式（如行内 $x^2$、块级 $$\int_0^1 f$$，见下方预览）"
                                     lang="zh-Hans"
                                     autoComplete="off"
                                     aria-label="本模块自整理笔记草稿"
                                     className="min-h-[120px] w-full resize-y rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-100"
                                     spellCheck
                                 />
                                 <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-stretch">
                                     <button
                                         type="button"
                                         onClick={handleUploadTakeawaysDraft}
                                         disabled={!onNotebookAdd || !takeawaysDraftText.trim()}
                                         title={
                                             !onNotebookAdd
                                                 ? '未连接学习手帐'
                                                 : !takeawaysDraftText.trim()
                                                   ? '请先输入内容再保存'
                                                   : undefined
                                         }
                                         aria-disabled={!onNotebookAdd || !takeawaysDraftText.trim()}
                                         className="inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-0"
                                     >
                                         <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden />
                                         保存到学习手帐
                                     </button>
                                     <button
                                         type="button"
                                         onClick={() => void handleSendDraftToGuide()}
                                         disabled={isChatLoading || !takeawaysDraftText.trim()}
                                         title={!takeawaysDraftText.trim() ? '请先输入内容' : undefined}
                                         aria-busy={isChatLoading}
                                         aria-disabled={isChatLoading || !takeawaysDraftText.trim()}
                                         className="inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-0"
                                     >
                                         {isChatLoading ? (
                                             <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
                                         ) : (
                                             <Send className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                         )}
                                         把这段发给导读
                                     </button>
                                     <button
                                         type="button"
                                         onClick={handleClearTakeawaysDraft}
                                         disabled={!takeawaysDraftText}
                                         title="清空当前草稿"
                                         className="inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto sm:min-w-0"
                                     >
                                         <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                         清空本块草稿
                                     </button>
                                 </div>
                                 {notebookDraftHint ? (
                                     <p className="text-[11px] font-medium text-emerald-700" role="status" aria-live="polite">
                                         已追加到学习手帐（领读）
                                     </p>
                                 ) : null}
                                 <div className="rounded-xl border border-amber-100 bg-white/95 p-3 shadow-sm">
                                     <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                         <span className="text-[10px] font-bold uppercase tracking-wide text-amber-900/70">
                                             预览（只读）
                                         </span>
                                         {takeawaysDraftText.trim() &&
                                         deferredTakeawaysPreview !== takeawaysDraftText ? (
                                             <span className="text-[10px] text-slate-400">预览略延迟更新…</span>
                                         ) : null}
                                     </div>
                                     <div className="max-h-48 min-h-[2.5rem] overflow-y-auto custom-scrollbar text-left">
                                         {takeawaysDraftText.trim() ? (
                                             <TakeawaysDraftMarkdownPreview
                                                 markdown={
                                                     deferredTakeawaysPreview.trim()
                                                         ? deferredTakeawaysPreview
                                                         : takeawaysDraftText
                                                 }
                                             />
                                         ) : (
                                             <p className="text-xs italic text-slate-400">
                                                 输入后在此预览 Markdown 与公式
                                             </p>
                                         )}
                                     </div>
                                 </div>
                                 <p className="text-[10px] leading-snug text-slate-500">
                                     刷新页面后本块草稿会清空（未保存到学习手帐的内容不保留）。
                                 </p>
                             </div>
                             )}
                           </>
                         ) : null}
                     </div>
                 )}

                 </>
             )}
             {isChatLoading && messages.length > 0 && <ReadingWaitingCat compact key={readingSessionKey} />}
             {recordCompletion}
        </div>
        </div>}

        {needsSection ? null : mobileImmersive ? <>
          {explanationGenerationError && <div className="mobile-reading-error" role="alert"><span>{explanationGenerationError}</span><button type="button" onClick={() => setExplanationGenerationError(null)} aria-label={localizeText('关闭错误提示', 'Dismiss error', language)}><X size={16}/></button></div>}
          <div className="mobile-reading-dock">
            <button type="button" onClick={() => mobileTools ? mobileTools.open() : setMobileAskOpen(true)}><MoreHorizontal size={18}/>{localizeText('工具', 'Tools', language)}</button>
            {!!termPicker.terms.length
              ? <button type="button" className="reader-term-switch" onClick={() => setMobileAskOpen(true)}>
                  {english ? 'Terms' : '已圈词'} · {termPicker.terms.length}
                </button>
              : messages.length > 0 && <TermSwitch selection={termPicker} disabled={isExplanationBusy} />}
            {isExplanationBusy ? <button type="button" onClick={handleStopSkimChat}><Square size={14}/>{localizeText('停止', 'Stop', language)}</button>
              : <button type="button" disabled={isGeneratingRoute || isRegeneratingMap} onClick={() => void handleSend('继续', 'reading')}>{nextGroup ? localizeText('下一组', 'Next group', language) : localizeText(messages.length ? '继续领读' : '开始领读', messages.length ? 'Continue reading' : 'Start reading', language)}<ArrowRight size={17}/></button>}
          </div>
          <MobileReadingSheet open={mobileAskOpen} onClose={() => setMobileAskOpen(false)} title={localizeText('问一下', 'Ask a question', language)} composer>{composer}</MobileReadingSheet>
        </> : composer}

      </div>
      )}

      {/* 选择模块数弹层（跳过测验/直接阅读时弹出） */}
      {showGranularityModal && onRegenerateStudyMap && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/30 p-3">
          <div
            className="flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl"
            style={{ maxHeight: 'calc(100% - 1.5rem)' }}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-stone-100 px-5 py-4">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-800">配置这段领读</h3>
                <p className="mt-1 text-xs leading-5 text-stone-500">{skimContentType === 'lecture' ? '先确认主要设置，需要时再展开其他选项。' : '选择本次页码与连续或分段学习，保持原有解读方式。'}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowGranularityModal(false)}
                className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-stone-100 hover:text-slate-700"
                aria-label="关闭领读配置"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              <div className="flex flex-col gap-3">
              {contentTypeSelector}
              {studyStyleSelector}
              <details className="group rounded-xl border border-indigo-100 bg-indigo-50/30">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-3 text-xs font-bold text-indigo-800 marker:content-none">
                  <span className="flex min-w-0 items-center gap-2">
                    <Link2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">联合辅助材料{auxiliaryMaterial ? ` · ${auxiliaryMaterial.fileName}` : '（可选）'}</span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <div className="border-t border-indigo-100 p-2">{auxiliaryMaterialSelector}</div>
              </details>
              {readingScopeSelector("skim-modal")}
              {routeError && <p role="alert" className="text-xs text-rose-600">{routeError}</p>}
              {skimContentType !== 'lecture' && companionGuardNotice && (
                <p className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    {companionGuardNotice}
                </p>
              )}
              </div>
            </div>

            <div className="shrink-0 border-t border-stone-100 bg-white px-5 py-4 shadow-[0_-8px_20px_rgba(15,23,42,0.04)]">
              <button
                  onClick={handleStartWithModuleCount}
                  disabled={!!pageRangeError || isExplanationBusy || isGeneratingRoute || isRegeneratingMap}
                  className="w-full rounded-xl bg-slate-800 py-3 font-bold text-white transition-all hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {skimContentType !== 'lecture' ? '开始领读' : needRegenerate ? '按当前设置重新生成并开始' : '开始领读'}
                </button>
            </div>
          </div>
        </div>
      )}

      {auxiliaryPickerOpen && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/30 p-4">
          <div className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 p-4">
              <div>
                <h3 className="text-sm font-bold text-slate-800">选择辅助材料</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  只会挂到当前这段领读配置里，不会打开这份 PDF。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuxiliaryPickerOpen(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-50 hover:text-slate-700"
                aria-label="关闭选择辅助材料"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[210px_minmax(0,1fr)]">
              <aside className="border-b border-stone-100 bg-stone-50 p-3 md:border-b-0 md:border-r">
                <div className="max-h-52 space-y-1 overflow-y-auto pr-1 custom-scrollbar md:max-h-[56vh]">
                  <button
                    type="button"
                    onClick={() => setAuxiliaryFolderId('all')}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-bold transition-colors ${
                      auxiliaryFolderId === 'all' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <LayoutGrid className="h-4 w-4 shrink-0" />
                      <span className="truncate">全部资料</span>
                    </span>
                    <span className="opacity-70">{auxiliaryFileSessions.length}</span>
                  </button>
                  {auxiliaryFolders.map((folder) => {
                    const active = auxiliaryFolderId === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => setAuxiliaryFolderId(folder.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-bold transition-colors ${
                          active ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Folder className="h-4 w-4 shrink-0" />
                          <span className="truncate">{folder.customTitle || folder.fileName}</span>
                        </span>
                        <span className="opacity-70">{auxiliaryFolderCounts[folder.id] ?? 0}</span>
                      </button>
                    );
                  })}
                </div>
              </aside>

              <div className="min-h-0 p-3">
                <div className="max-h-[56vh] space-y-2 overflow-y-auto pr-1 custom-scrollbar">
                  {visibleAuxiliaryFiles.length === 0 ? (
                    <div className="flex min-h-40 flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center">
                      <BookOpen className="h-7 w-7 text-stone-300" />
                      <p className="mt-3 text-sm font-bold text-slate-600">这里还没有可选 PDF</p>
                      <p className="mt-1 text-xs text-slate-400">当前正在读的 PDF 不会出现在辅助材料列表里。</p>
                    </div>
                  ) : (
                    visibleAuxiliaryFiles.map((session) => {
                      const selected = auxiliaryMaterial?.cloudSessionId === session.id;
                      return (
                        <button
                          key={session.id}
                          type="button"
                          onClick={() => {
                            onAuxiliaryMaterialChange?.({
                              cloudSessionId: session.id,
                              fileName: session.customTitle || session.fileName,
                              role: auxiliaryMaterial?.role ?? 'reading',
                              useMode: auxiliaryMaterial?.useMode ?? 'necessary',
                            });
                            setAuxiliaryPickerOpen(false);
                          }}
                          className={`w-full rounded-xl border p-3 text-left transition-colors ${
                            selected ? 'border-indigo-500 bg-indigo-50' : 'border-stone-200 bg-white hover:border-indigo-200 hover:bg-indigo-50/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-800">{session.customTitle || session.fileName}</p>
                              <p className="mt-1 text-xs text-slate-400">
                                {selected ? `当前已联合 · ${getAuxiliaryRoleLabel(auxiliaryMaterial?.role ?? 'reading')}` : '点击设为辅助材料'}
                              </p>
                            </div>
                            {selected && <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 正在重新划分模块时的 loading */}
      {isRegeneratingMap && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/80">
          <div className="flex items-center gap-2 text-stone-600 text-sm font-medium">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>正在按所选模块数重新划分…</span>
          </div>
        </div>
      )}
      </div>
      {noteWindows.map(openNote => {
        if (openNote.scope !== understandingScope) return null;
        const message = messages.find((m,i) => getStableMessageId(m,i) === openNote.messageId);
        const notes = message?.passageNotes ?? [];
        const note = notes.find(n => n.id === openNote.id) ?? openNote.draft;
        if (!message || !note) return null;
        return <PassageDialog key={note.id} note={note} excerpt={openNote.excerpt} number={passageNumber(notes, note)}
          point={openNote.point} english={english} busy={requests.current.has(note.id)} error={noteStatus[note.id]}
          onClose={() => {
            setNoteWindows(previous => previous.filter(w => w.id !== note.id));
            const marker = Array.from(containerRef.current?.querySelectorAll<HTMLButtonElement>('[data-passage-id]') ?? [])
              .find(button => button.dataset.passageId === note.id);
            marker?.focus({preventScroll:true});
          }}
          onSend={question => {
            if (requests.current.has(note.id) || (!question && !note.turns.length)) return;
            const updated: PassageNote = question ? { ...note, turns: [...note.turns, {role:'user', text:question}] } : note;
            if (question) updateNotes(openNote.messageId, list => list.some(n=>n.id === note.id)
              ? list.map(n => n.id === note.id ? updated : n) : [...list, updated]);
            void answerNote(openNote.messageId, updated, getDisplayedSkimMessageText(message), openNote.excerpt);
          }}/>;
      })}
      {activeUnderstanding && understandingSelection && (
        <UnderstandingPanel
          key={`${understandingScope}:${activeUnderstanding.id}`}
          session={activeUnderstanding}
          expanded={!mobile && focusMode}
          onToggleExpanded={mobile ? undefined : () => setFocusMode(value => !value)}
          documentContent={pdfDataUrl || fullText || ''}
          pageTexts={pdfPageTexts}
          onUpdate={updateUnderstanding}
          onClose={() => setUnderstandingSelection(null)}
          onBusyChange={setUnderstandingBusy}
          onJumpToPage={onJumpToPage}
          generateTurn={understandingGenerateTurn}
        />
      )}
    </div>
  );
};
