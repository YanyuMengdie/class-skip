import { ReadingApiSettings } from './ReadingApiSettings';
import { BatchHandoutDialog } from '@/features/reader/auto-handout/BatchHandoutDialog';
import { watchLibraryMetadata } from '@/services/libraryArchiveService';
import { previousLearnerRequest } from '@/shared/i18n/explanationTranslation';
import { LocalSyllabusBrief } from '@/features/canvas/brief/LocalSyllabusBrief';
import { isLocalUser, isCloudUser } from '@/services/workspaceUser';
import { syncLocalWorkspace } from '@/services/syncLocalWorkspace';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Presentation } from 'lucide-react';
import ReactMarkdown from '@/shared/i18n/ExplanationMarkdown';
import {
  Archive,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Coffee,
  FileText,
  Folder,
  GraduationCap,
  LayoutGrid,
  Loader2,
  LogIn,
  LogOut,
  MessageCircle,
  PencilLine,
  Plus,
  RefreshCcw,
  Search,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import type { WorkspaceUser as FirebaseUser } from '@/services/workspaceUser';
import {
  addCalendarEvent,
  addMemo,
  createCloudFolder,
  createCloudSession,
  createJointReviewPack,
  deleteCalendarEvent,
  deleteCloudSession,
  deleteCloudFolderPreservingContents,
  deleteJointReviewPack,
  deleteMemo,
  getCalendarEvents,
  getJointReviewPacks,
  getMemos,
  getTinyStudyEntrySessionFromCloud,
  getUserSessions,
  moveSession,
  renameCloudSession,
  saveTinyStudyEntrySessionToCloud,
  updateJointReviewPack,
  uploadPDF,
} from '@/services/firebase';
import { extractPdfText, fetchFileFromUrl, readFileAsDataURL, renderPdfFirstPagePreview, renderPdfPagePreview } from '@/lib/pdf/pdfUtils';
import { TaskHug } from '@/features/energyRefuel/TaskHug';
import { ChatHug } from '@/features/energyRefuel/ChatHug';
import { CanvasImportDialog } from '@/features/canvas/CanvasImportDialog';
import { CanvasWeeklyBrief } from '@/features/canvas/brief/CanvasWeeklyBrief';
import { CanvasBriefSummary } from '@/features/canvas/brief/CanvasBriefSummary';
import type { CourseBriefReport } from '@/features/canvas/brief/types';
import { ReluctantHome, OverviewStyleChoices, ReluctantPdfPicker, reluctantModeLabel, type ReluctantMode } from '@/features/reluctant/ReluctantChoices';
import { StudyBookLoader } from '@/features/reluctant/StudyBookLoader';
import { ReluctantOverviewReader } from '@/features/reluctant/OverviewReader';
import { LinearStudyReader } from '@/features/reluctant/LinearStudyReader';
import { CuriosityEntryReader } from '@/features/reluctant/CuriosityEntryReader';
import type { OverviewStyle } from '@/features/reluctant/overview';
import { readingFailureMessage } from '@/services/readingAstraClient';
import {
  chatWithJointReviewGuide,
  generateJointReviewBriefing,
  generateJointReviewExamPrep,
  generateTinyStudyEntries,
  generateTinyStudyEntryStep,
  generateTinyStudyStep,
  type JointReviewSourceInput,
  type TinyStudyAction,
} from '@/services/geminiService';
import {
  CalendarEvent,
  ChatMessage,
  CloudSession,
  JointReviewMaterialRole,
  JointReviewPack,
  LearnerProfileAvatarTone,
  LearnerProfileNotebook,
  Memo,
  TinyStudyEntry,
  TinyStudyEntryAction,
  TinyStudyEntrySession,
  TinyStudyEntryType,
  type AppLanguage,
} from '@/types';
import { useAppLanguage, localizeUiText } from '@/shared/i18n/appLanguage';
import { activeLibraryItems, archiveRoots, isArchived } from '@/features/library/archive';
import { RecallLibraryEntry } from '@/features/reader/recall/RecallPractice';
import { useLibraryArchive } from './useLibraryArchive';
import { LibraryArchiveAction } from './LibraryArchiveAction';
import { LibraryFileActions } from './LibraryFileActions';
import { LibraryBulkActions } from './LibraryBulkActions';
import { runLibraryBatch } from './libraryBatch';
import { LibraryFolderTree } from './LibraryFolderTree';
import { getFolderPath } from './libraryFolders';
import { dashboardFeatures, isDashboardFeatureVisible } from '@/shared/dashboardFeatures';
import './libraryFolders.css';

const Classroom = React.lazy(() => import('@/features/classroom/Classroom'));

type DashboardTab = 'library' | 'jointReview' | 'reluctant' | 'calendar' | 'memo' | 'energy' | 'growth' | 'profile' | 'settings';

interface DashboardScreenProps {
  mistakeCount?: (id?: string) => number;
  onMistakes?: (id?: string) => void;
  user: FirebaseUser | null;
  cloudUser: FirebaseUser | null;
  onSwitchStorage: () => void;
  isSyncing: boolean;
  isProcessing: boolean;
  currentFileName: string | null;
  onLogin: () => void;
  onLogout: () => void;
  onRestoreSession: (session: CloudSession, options?: { initialPage?: number }) => void | Promise<void>;
  onQuickStudy: () => void;
  onReadALittle: () => void;
  onOpenRecall: () => void;
  quickStudyBusy: boolean;
  quickStudyNotice: string;
  onLibraryFileDeleted?: (fileId: string) => void;
  onLibraryFileRenamed?: (fileId: string, name: string) => void;
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenCurrentStudy: () => void;
  onOpenExamWorkspace: () => void;
  profileNotebook: LearnerProfileNotebook;
  onProfileNotebookChange: (profile: LearnerProfileNotebook) => void;
  language: AppLanguage;
  onLanguageChange: (language: AppLanguage) => void;
  initialTab?: DashboardTab;
}

const WELCOME_LINES = [
  '你回来了，我一直在这儿。',
  '今天不用证明什么，先坐下来就好。',
  '慢一点也没关系，我们可以接着上次的地方走。',
  '我记得你已经走过的路，不会因为停顿就忘掉。',
  '先打开一份资料，剩下的我们一页一页来。',
];

const WELCOME_LINES_EN = [
  'You are back. I have been right here.',
  'You do not need to prove anything today. Just sit down for a moment.',
  'Going slowly is fine. We can continue from where you stopped.',
  'I remember how far you have come. A pause does not erase it.',
  'Open one material first. We can take the rest one page at a time.',
];

const AVATAR_TONES: Array<{ id: LearnerProfileAvatarTone; label: string; swatch: string; bg: string; accent: string }> = [
  { id: 'sky', label: 'Sky', swatch: 'bg-sky-200 border-sky-300', bg: 'from-sky-100 to-cyan-50', accent: 'bg-sky-500' },
  { id: 'sage', label: 'Sage', swatch: 'bg-emerald-200 border-emerald-300', bg: 'from-emerald-100 to-lime-50', accent: 'bg-emerald-500' },
  { id: 'rose', label: 'Rose', swatch: 'bg-rose-200 border-rose-300', bg: 'from-rose-100 to-amber-50', accent: 'bg-rose-500' },
  { id: 'ink', label: 'Ink', swatch: 'bg-slate-300 border-slate-400', bg: 'from-slate-200 to-zinc-50', accent: 'bg-slate-700' },
];

const getTimestampMs = (value: unknown): number => {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'object' && value !== null) {
    const maybe = value as { seconds?: number; toMillis?: () => number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  }
  return 0;
};

const formatDate = (value: unknown, language: AppLanguage = 'zh-CN'): string => {
  const ms = getTimestampMs(value);
  if (!ms) return language === 'en' ? 'Just now' : '刚刚';
  return new Date(ms).toLocaleDateString(language, { month: 'short', day: 'numeric' });
};

const toLocalDateString = (date: Date): string => {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizeName = (name: string): string => name.trim().toLowerCase();

const getUniqueFileName = (name: string, usedNames: Set<string>): string => {
  const trimmed = name.trim() || 'Untitled.pdf';
  const dotIndex = trimmed.lastIndexOf('.');
  const hasExtension = dotIndex > 0;
  const base = hasExtension ? trimmed.slice(0, dotIndex) : trimmed;
  const extension = hasExtension ? trimmed.slice(dotIndex) : '';
  let candidate = trimmed;
  let suffix = 1;
  while (usedNames.has(normalizeName(candidate))) {
    candidate = `${base} (${suffix})${extension}`;
    suffix += 1;
  }
  usedNames.add(normalizeName(candidate));
  return candidate;
};

const getUniqueFolderName = (name: string, folders: CloudSession[]): string => {
  const usedNames = new Set(folders.map((folder) => normalizeName(folder.customTitle || folder.fileName)));
  return getUniqueFileName(name, usedNames);
};

type LibraryUploadStatus = {
  targetName?: string;
  total: number;
  completed: number;
  currentName: string;
  failures: string[];
};

type TinyStudyTurn = {
  id: string;
  action: Extract<TinyStudyAction, 'start' | 'next'>;
  text: string;
  followUps: Array<{
    id: string;
    action: Exclude<TinyStudyAction, 'start' | 'next'>;
    text: string;
  }>;
};

const TINY_STUDY_FOLLOW_UP_LABELS: Record<Exclude<TinyStudyAction, 'start' | 'next'>, string> = {
  simpler: '讲白一点',
  deeper: '多讲一点',
  example: '换个例子',
};

type TinyStudyViewMode = 'shelf' | 'entry' | 'linear';

const TINY_STUDY_ENTRY_META: Record<TinyStudyEntryType, { label: string; accent: string; tint: string }> = {
  question: { label: '有意思的问题', accent: 'text-sky-700', tint: 'bg-sky-50' },
  experiment: { label: '实验或案例', accent: 'text-emerald-700', tint: 'bg-emerald-50' },
  counterintuitive: { label: '反直觉发现', accent: 'text-rose-700', tint: 'bg-rose-50' },
  debate: { label: '理论争论', accent: 'text-violet-700', tint: 'bg-violet-50' },
  real_life: { label: '现实连接', accent: 'text-amber-700', tint: 'bg-amber-50' },
};

const TINY_STUDY_ENTRY_LOCAL_KEY_PREFIX = 'class-skip:tiny-study-entries:';
const TINY_STUDY_ENTRY_PROMPT_VERSION = 'curiosity-headlines-v2';

const getTinyStudyEntryLocalKey = (uid: string, cloudSessionId: string): string =>
  `${TINY_STUDY_ENTRY_LOCAL_KEY_PREFIX}${uid}:${cloudSessionId}`;

const hashTinyStudySource = (value: string): string => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
};

const isTinyStudyEntrySessionValid = (
  value: unknown,
  cloudSessionId: string,
  fileFingerprint: string,
  pageCount: number,
): value is TinyStudyEntrySession => {
  if (!value || typeof value !== 'object') return false;
  const session = value as Partial<TinyStudyEntrySession>;
  const fingerprintMatches = session.fingerprintVersion === undefined
    || (session.fingerprintVersion === 2 && session.fileFingerprint === fileFingerprint);
  if (
    session.version !== 1
    || session.cloudSessionId !== cloudSessionId
    || !fingerprintMatches
    || session.pageCount !== pageCount
    || !Array.isArray(session.entries)
    || session.entries.length === 0
  ) return false;

  const validTypes = new Set<TinyStudyEntryType>(['question', 'experiment', 'counterintuitive', 'debate', 'real_life']);
  return session.entries.every((entry) => (
    Boolean(entry?.id && entry.title && entry.teaser && entry.evidence)
    && validTypes.has(entry.type)
    && (entry.status === 'unseen' || entry.status === 'seen')
    && Number.isInteger(entry.pageStart)
    && Number.isInteger(entry.pageEnd)
    && entry.pageStart >= 1
    && entry.pageEnd >= entry.pageStart
    && entry.pageEnd <= pageCount
    && Array.isArray(entry.turns)
  ));
};

type JointReviewDetailMode = 'briefing' | 'guide' | 'exam';

const JOINT_REVIEW_ROLE_OPTIONS: Array<{ value: JointReviewMaterialRole; label: string; short: string }> = [
  { value: 'lecture', label: 'Lecture / 课堂 slides', short: 'Lecture' },
  { value: 'reading', label: 'Reading / 课前阅读', short: 'Reading' },
  { value: 'article', label: 'Article / 文章', short: 'Article' },
  { value: 'textbook', label: 'Textbook / 教科书', short: 'Textbook' },
  { value: 'other', label: 'Other / 其他', short: 'Other' },
];

const getJointReviewRoleLabel = (role: JointReviewMaterialRole): string => (
  JOINT_REVIEW_ROLE_OPTIONS.find((option) => option.value === role)?.short ?? 'Other'
);

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  mistakeCount = () => 0, onMistakes,
  user,
  cloudUser,
  onSwitchStorage,
  isSyncing,
  isProcessing,
  currentFileName,
  onLogin,
  onLogout,
  onRestoreSession,
  onQuickStudy,
  onReadALittle,
  onOpenRecall,
  quickStudyBusy,
  quickStudyNotice,
  onLibraryFileDeleted,
  onLibraryFileRenamed,
  onUpload,
  onOpenCurrentStudy,
  onOpenExamWorkspace,
  profileNotebook,
  onProfileNotebookChange,
  language,
  onLanguageChange,
  initialTab = 'library',
}) => {
  const { text } = useAppLanguage();
  const localMode = isLocalUser(user);
  const [copyingLocal, setCopyingLocal] = useState(false);
  const [localCopyMessage, setLocalCopyMessage] = useState('');
  const copyLocalToCloud = async () => {
    if (!isCloudUser(cloudUser)) { onLogin(); return; }
    if (copyingLocal) return;
    setCopyingLocal(true);
    try { await syncLocalWorkspace(cloudUser, setLocalCopyMessage); await reloadSessions(); }
    catch (error) { setLocalCopyMessage(error instanceof Error ? error.message : '同步未完成，本机资料仍然保留。'); }
    finally { setCopyingLocal(false); }
  };
  const [classroom, setClassroom] = useState(false);
  const [activeTab, setActiveTab] = useState<DashboardTab>(isDashboardFeatureVisible(initialTab) ? initialTab : 'library');
  const [sessions, setSessions] = useState<CloudSession[]>([]);
  const [jointReviewPacks, setJointReviewPacks] = useState<JointReviewPack[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [memos, setMemos] = useState<Memo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [loadingJointReviewPacks, setLoadingJointReviewPacks] = useState(false);
  const [loadingCalendar, setLoadingCalendar] = useState(false);
  const [loadingMemos, setLoadingMemos] = useState(false);
  const [search, setSearch] = useState('');
  const [archiveView, setArchiveView] = useState(false);
  const archive = useLibraryArchive(user, sessions, setSessions);
  const [activeFolderId, setActiveFolderId] = useState<'all' | string>('all');
  const [jointReviewFolderId, setJointReviewFolderId] = useState<'all' | string>('all');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDateStr, setSelectedDateStr] = useState(toLocalDateString(new Date()));
  const [newEventTitle, setNewEventTitle] = useState('');
  const [memoInput, setMemoInput] = useState('');
  const [openingSessionId, setOpeningSessionId] = useState<string | null>(null);
  const [coverPreviews, setCoverPreviews] = useState<Record<string, string>>({});
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [deletingFolder, setDeletingFolder] = useState(false);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const renameFolderRequestRef = useRef(false);
  const [librarySelecting, setLibrarySelecting] = useState(false);
  const [librarySelectedIds, setLibrarySelectedIds] = useState<string[]>([]);
  useEffect(() => { setLibrarySelectedIds([]); }, [activeFolderId, archiveView, search, user?.uid, activeTab]);
  useEffect(() => { setLibrarySelecting(false); }, [user?.uid]);
  const fileEditRequestRef = useRef(false);
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [movingFileId, setMovingFileId] = useState<string | null>(null);
  const [libraryMoveNotice, setLibraryMoveNotice] = useState<{ message: string; parentId: string | null } | null>(null);
  const moveRequestRef = useRef<{ fileId: string; ownerId: string } | null>(null);
  const libraryOwnerRef = useRef(user?.uid);
  libraryOwnerRef.current = user?.uid;
  useEffect(() => { setLibraryMoveNotice(null); }, [user?.uid]);
  const [libraryUploadStatus, setLibraryUploadStatus] = useState<LibraryUploadStatus | null>(null);
  const [canvasImportOpen, setCanvasImportOpen] = useState(false);
  const [batchHandoutOpen, setBatchHandoutOpen] = useState(false);
  const [calendarView, setCalendarView] = useState<'brief' | 'personal' | 'local'>('brief');
  const [verifiedCourseBrief, setVerifiedCourseBrief] = useState<CourseBriefReport | null>(null);
  useEffect(() => {
    setVerifiedCourseBrief(null);
    const clearBrief = () => setVerifiedCourseBrief(null);
    window.addEventListener('canvas-connection-changed', clearBrief);
    return () => window.removeEventListener('canvas-connection-changed', clearBrief);
  }, [user?.uid]);
  const [reluctantView, setReluctantView] = useState<'home' | 'styles' | 'pick' | 'tiny'>('home');
  const [reluctantMode, setReluctantMode] = useState<ReluctantMode>('overview');
  const [overviewStyle, setOverviewStyle] = useState<OverviewStyle>('plain');
  const [tinySelectedSessionId, setTinySelectedSessionId] = useState<string>('');
  const [tinyStudyDoc, setTinyStudyDoc] = useState<{ sessionId: string; fileName: string; content: string } | null>(null);
  const [tinyStudyTurns, setTinyStudyTurns] = useState<TinyStudyTurn[]>([]);
  const [tinyStudyLoading, setTinyStudyLoading] = useState(false);
  const [tinyStudyLoadingTargetId, setTinyStudyLoadingTargetId] = useState<string | null>(null);
  const [tinyStudyLoadingAction, setTinyStudyLoadingAction] = useState<TinyStudyAction | null>(null);
  const [tinyStudyError, setTinyStudyError] = useState<string | null>(null);
  const [tinyStudyViewMode, setTinyStudyViewMode] = useState<TinyStudyViewMode>('shelf');
  const [tinyEntrySession, setTinyEntrySession] = useState<TinyStudyEntrySession | null>(null);
  const [tinyEntryScanLoading, setTinyEntryScanLoading] = useState(false);
  const [tinyEntryActionLoading, setTinyEntryActionLoading] = useState<TinyStudyEntryAction | null>(null);
  const [tinyEntryActionTargetId, setTinyEntryActionTargetId] = useState<string | null>(null);
  const [tinyEntryError, setTinyEntryError] = useState<string | null>(null);
  const [tinyEntryCloudWarning, setTinyEntryCloudWarning] = useState(false);
  const [tinyEntryPreviews, setTinyEntryPreviews] = useState<Record<string, string>>({});
  const [tinyEntryScanNonce, setTinyEntryScanNonce] = useState(0);
  const [tinyEntryScanRequestedFor, setTinyEntryScanRequestedFor] = useState<string | null>(null);
  const [selectedJointReviewPackId, setSelectedJointReviewPackId] = useState<string>('');
  const [jointReviewTitle, setJointReviewTitle] = useState('');
  const [jointReviewSelectedIds, setJointReviewSelectedIds] = useState<Record<string, boolean>>({});
  const [jointReviewRoles, setJointReviewRoles] = useState<Record<string, JointReviewMaterialRole>>({});
  const [creatingJointReviewPack, setCreatingJointReviewPack] = useState(false);
  const [generatingJointReviewPackId, setGeneratingJointReviewPackId] = useState<string | null>(null);
  const [generatingJointReviewExamPackId, setGeneratingJointReviewExamPackId] = useState<string | null>(null);
  const [jointReviewError, setJointReviewError] = useState<string | null>(null);
  const [jointReviewDetailMode, setJointReviewDetailMode] = useState<JointReviewDetailMode>('briefing');
  const [jointReviewGuideInput, setJointReviewGuideInput] = useState('');
  const [jointReviewGuideLoadingPackId, setJointReviewGuideLoadingPackId] = useState<string | null>(null);
  const [jointReviewSourceCache, setJointReviewSourceCache] = useState<Record<string, JointReviewSourceInput[]>>({});
  const requestedCoverIdsRef = useRef<Set<string>>(new Set());
  const tinyEntryDocRef = useRef<{
    sessionId: string;
    file: File;
    fileName: string;
    content: string;
    pageTexts: string[];
    fingerprint: string;
  } | null>(null);
  const tinyEntrySessionRef = useRef<TinyStudyEntrySession | null>(null);
  const tinyEntryScrollRef = useRef<HTMLDivElement | null>(null);
  const tinyEntryRequestRef = useRef(0);
  const tinyLinearRequestRef = useRef(0);
  const tinyLinearAutoStartRef = useRef(false);
  const tinyEntryScrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tinyEntryForceScanRef = useRef(false);
  const profile = profileNotebook;

  useEffect(() => {
    setActiveTab(isDashboardFeatureVisible(initialTab) ? initialTab : 'library');
  }, [initialTab]);

  useEffect(() => {
    const saved = (e: Event) => {
      const item = (e as CustomEvent<CalendarEvent>).detail;
      if (item.userId !== user?.uid) return;
      setEvents(prev => [...prev.filter(row => row.id !== item.id), item]);
      setActiveTab('calendar');
      setCalendarView('personal');
      setCurrentDate(new Date(item.dateStr + 'T12:00:00'));
      setSelectedDateStr(item.dateStr);
    };
    const navigate = (e: Event) => {
      const tab = (e as CustomEvent).detail;
      if (!['calendar', 'memo', 'settings', 'library'].includes(tab)) return;
      e.preventDefault();
      if (tab === 'calendar') setCalendarView('personal');
      setActiveTab(tab);
    };
    window.addEventListener('cat-calendar-saved', saved);
    window.addEventListener('cat-dashboard-open', navigate);
    return () => {
      window.removeEventListener('cat-calendar-saved', saved);
      window.removeEventListener('cat-dashboard-open', navigate);
    };
  }, [user?.uid]);

  useEffect(() => {
    let cancelled = false;
    setSessions([]); setJointReviewPacks([]); setEvents([]); setMemos([]);
    setActiveFolderId('all'); setArchiveView(false);
    if (!user) return;
    const read = async <T,>(loader: () => Promise<T>, apply: (value: T) => void, loading: (value: boolean) => void) => {
      loading(true);
      try { const value = await loader(); if (!cancelled) apply(value); }
      catch (error) { if (!cancelled) setLocalCopyMessage(error instanceof Error ? error.message : '资料读取失败，请重试。'); }
      finally { if (!cancelled) loading(false); }
    };
    setLoadingSessions(true);
    const stopLibrary = watchLibraryMetadata(user, rows => {
      if (!cancelled) { setSessions(rows); setLoadingSessions(false); }
    }, error => { if (!cancelled) { setLocalCopyMessage(error.message); setLoadingSessions(false); } });
    void read(() => getJointReviewPacks(user), setJointReviewPacks, setLoadingJointReviewPacks);
    void read(() => getCalendarEvents(user), setEvents, setLoadingCalendar);
    void read(() => getMemos(user), setMemos, setLoadingMemos);
    return () => { cancelled = true; stopLibrary(); };
  }, [user]);

  const reloadSessions = async () => {
    if (!user) return;
    const owner = user.uid;
    setLoadingSessions(true);
    try {
      const fresh = await getUserSessions(user);
      if (libraryOwnerRef.current === owner) setSessions(fresh);
    } finally {
      if (libraryOwnerRef.current === owner) setLoadingSessions(false);
    }
  };

  const reloadJointReviewPacks = async () => {
    if (!user) return;
    const owner = user.uid;
    setLoadingJointReviewPacks(true);
    try {
      const fresh = await getJointReviewPacks(user);
      if (libraryOwnerRef.current === owner) setJointReviewPacks(fresh);
    } finally {
      if (libraryOwnerRef.current === owner) setLoadingJointReviewPacks(false);
    }
  };

  const fileSessions = useMemo(
    () => sessions.filter((session) => session.type === 'file' && session.fileUrl),
    [sessions]
  );

  const folders = useMemo(
    () => sessions.filter((session) => session.type === 'folder'),
    [sessions]
  );

  const activeItems = useMemo(() => activeLibraryItems(sessions), [sessions]);
  const activeFiles = activeItems.filter(item => item.type === 'file' && item.fileUrl);
  const activeFolders = activeItems.filter(item => item.type === 'folder');
  const archivedRoots = useMemo(() => archiveRoots(sessions), [sessions]);
  const libraryFolders = archiveView ? folders.filter(folder => isArchived(folder, sessions)) : activeFolders;
  const libraryFiles = archiveView ? fileSessions.filter(file => isArchived(file, sessions)) : activeFiles;
  const changeArchive = async (ids: string[], archived: boolean) => {
    const result = await archive.change(ids, archived);
    setLibrarySelectedIds(result.failedIds);
    if (!result.failedIds.length) { setActiveFolderId('all'); setSearch(''); }
    return result;
  };

  const activeFolder = useMemo(
    () => (activeFolderId === 'all' ? null : folders.find((folder) => folder.id === activeFolderId) ?? null),
    [activeFolderId, folders]
  );

  useEffect(() => {
    if (!loadingSessions && activeFolderId !== 'all' && (!activeFolder || isArchived(activeFolder, sessions) !== archiveView)) {
      setActiveFolderId('all'); setSearch('');
    }
  }, [sessions, loadingSessions, archiveView, activeFolderId]);

  const activeFolderPath = useMemo(() => getFolderPath(activeFolderId, folders).filter(folder => !archiveView || isArchived(folder, sessions)), [activeFolderId, folders, archiveView]);
  const folderFileTotals = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const file of libraryFiles) {
      for (const folder of getFolderPath(file.parentId, folders)) counts[folder.id] = (counts[folder.id] ?? 0) + 1;
    }
    return counts;
  }, [sessions, archiveView]);
  const visibleSubfolders = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const scope = activeFolder ? libraryFolders.filter(folder => folder.parentId === activeFolder.id)
      : archiveView ? (needle ? libraryFolders : archivedRoots.filter(item => item.type === 'folder')) : [];
    return scope.filter(folder => !needle || (folder.customTitle || folder.fileName).toLowerCase().includes(needle));
  }, [activeFolder, sessions, archiveView, search]);

  const openLibraryFolder = (folderId: string) => {
    if (fileEditRequestRef.current) return;
    setActiveFolderId(folderId);
    setSearch('');
  };

  const jointReviewActiveFolder = useMemo(
    () => (jointReviewFolderId === 'all' ? null : folders.find((folder) => folder.id === jointReviewFolderId) ?? null),
    [jointReviewFolderId, folders]
  );

  const visibleFiles = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return libraryFiles
      .filter(session => !archiveView || activeFolderId !== 'all' || !!search.trim() || archivedRoots.some(root => root.id === session.id))
      .filter((session) => activeFolderId === 'all' || session.parentId === activeFolderId)
      .filter((session) => {
        if (!needle) return true;
        const title = `${session.customTitle || ''} ${session.fileName || ''}`.toLowerCase();
        return title.includes(needle);
      });
  }, [activeFolderId, sessions, archiveView, search]);

  const librarySelectedFiles = [...visibleFiles, ...libraryFolders].filter(file => librarySelectedIds.includes(file.id));
  const toggleLibraryFile = (id: string) => {
    if (fileEditRequestRef.current) return;
    setLibrarySelectedIds(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]);
  };

  const selectedJointReviewPack = useMemo(
    () => jointReviewPacks.find((pack) => pack.id === selectedJointReviewPackId) ?? jointReviewPacks[0] ?? null,
    [jointReviewPacks, selectedJointReviewPackId]
  );

  const jointReviewVisibleFiles = useMemo(
    () => activeFiles.filter((session) => jointReviewFolderId === 'all'
      || getFolderPath(session.parentId, folders).some(folder => folder.id === jointReviewFolderId)),
    [sessions, jointReviewFolderId]
  );

  useEffect(() => {
    if (tinySelectedSessionId && fileSessions.some((session) => session.id === tinySelectedSessionId)) return;
    setTinySelectedSessionId('');
  }, [fileSessions, tinySelectedSessionId]);

  useEffect(() => {
    if (selectedJointReviewPackId && jointReviewPacks.some((pack) => pack.id === selectedJointReviewPackId)) return;
    setSelectedJointReviewPackId(jointReviewPacks[0]?.id ?? '');
  }, [jointReviewPacks, selectedJointReviewPackId]);

  useEffect(() => {
    if (jointReviewFolderId === 'all') return;
    if (folders.some((folder) => folder.id === jointReviewFolderId)) return;
    setJointReviewFolderId('all');
  }, [folders, jointReviewFolderId]);

  const selectedEvents = useMemo(
    () => events.filter((event) => event.dateStr === selectedDateStr),
    [events, selectedDateStr]
  );

  const avatarTone = AVATAR_TONES.find((tone) => tone.id === profile.avatarTone) ?? AVATAR_TONES[0];

  useEffect(() => {
    let cancelled = false;
    const candidates = visibleFiles
      .filter((session) => session.fileUrl && !requestedCoverIdsRef.current.has(session.id))
      .slice(0, 12);

    if (candidates.length === 0) return;
    candidates.forEach((session) => requestedCoverIdsRef.current.add(session.id));

    (async () => {
      for (const session of candidates) {
        try {
          const file = await fetchFileFromUrl(session.fileUrl, session.fileName);
          const preview = await renderPdfFirstPagePreview(file, 0.7);
          if (cancelled) return;
          setCoverPreviews((prev) => ({ ...prev, [session.id]: preview }));
        } catch {
          if (cancelled) return;
          setCoverPreviews((prev) => ({ ...prev, [session.id]: '' }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visibleFiles]);

  const handleOpenSession = async (session: CloudSession) => {
    if (openingSessionId || fileEditRequestRef.current) return;
    setOpeningSessionId(session.id);
    try {
      await onRestoreSession(session);
    } finally {
      setOpeningSessionId(null);
    }
  };

  const handleCreateFolder = async () => {
    if (!user || creatingFolder || deletingFolder || renameFolderRequestRef.current || fileEditRequestRef.current) {
      if (!user) onLogin();
      return;
    }
    const parentId = activeFolder?.id ?? null;
    const parentName = activeFolder ? activeFolder.customTitle || activeFolder.fileName : localizeUiText('根目录');
    const rawName = window.prompt(activeFolder ? text(`在「${parentName}」中新建子文件夹，例如 Reading 或 Lecture`, `Create a subfolder in “${parentName}”, e.g. Reading or Lecture`) : text('新文件夹名称', 'New folder name'));
    const name = rawName?.trim();
    if (!name) return;
    const uniqueName = getUniqueFolderName(name, folders.filter(folder => (folder.parentId ?? null) === parentId));
    const ownerId = user.uid;
    setCreatingFolder(true);
    try {
      const id = await createCloudFolder(user, uniqueName, parentId);
      if (libraryOwnerRef.current !== ownerId) return;
      const folder: CloudSession = { id, userId: ownerId, fileName: uniqueName, fileUrl: '', type: 'folder', parentId, createdAt: Date.now() };
      setSessions(previous => [folder, ...previous]);
      setSearch('');
      setLibraryMoveNotice({ parentId: id, message: text(`已在「${parentName}」中新建「${uniqueName}」。`, `Created “${uniqueName}” in “${parentName}”.`) });
    } catch {
      window.alert(localizeUiText('创建文件夹失败，请稍后重试。'));
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleRenameFolder = async (folder: CloudSession) => {
    if (!user) { onLogin(); return; }
    if (renameFolderRequestRef.current || creatingFolder || deletingFolder || moveRequestRef.current || fileEditRequestRef.current) return;
    const current = folders.find(item => item.id === folder.id && item.userId === user.uid);
    if (!current) return;
    const oldName = current.customTitle || current.fileName;
    const rawName = window.prompt(localizeUiText('重命名文件夹'), oldName);
    if (rawName === null) return;
    const name = rawName.trim();
    if (!name) { window.alert(localizeUiText('文件夹名称不能为空。')); return; }
    if (name === oldName) return;
    const duplicate = folders.some(item => item.id !== current.id
      && (item.parentId ?? null) === (current.parentId ?? null)
      && normalizeName(item.customTitle || item.fileName) === normalizeName(name));
    if (duplicate) { window.alert(localizeUiText('这一层已经有同名文件夹，请换一个名称。')); return; }
    const ownerId = user.uid;
    renameFolderRequestRef.current = true;
    setRenamingFolderId(current.id);
    try {
      await renameCloudSession(current.id, name);
      if (libraryOwnerRef.current !== ownerId) return;
      setSessions(previous => previous.map(item => item.id === current.id ? { ...item, customTitle: name } : item));
      setSearch('');
      setLibraryMoveNotice({ parentId: current.id, message: text(`已将「${oldName}」重命名为「${name}」。`, `Renamed “${oldName}” to “${name}”.`) });
    } catch {
      if (libraryOwnerRef.current === ownerId) window.alert(localizeUiText('重命名失败，原名称已保留，请稍后重试。'));
    } finally {
      renameFolderRequestRef.current = false;
      setRenamingFolderId(null);
    }
  };

  const handleDeleteFolder = async (folder: CloudSession) => {
    if (!user) {
      onLogin();
      return;
    }
    if (deletingFolder || creatingFolder || movingFileId || renameFolderRequestRef.current || fileEditRequestRef.current) return;
    const folderName = folder.customTitle || folder.fileName;
    const parentId = folder.parentId ?? null;
    const parent = folders.find(item => item.id === parentId);
    const parentName = parent ? parent.customTitle || parent.fileName : localizeUiText('根目录');
    const containedItems = sessions.filter((session) => session.parentId === folder.id);
    const message = containedItems.length > 0
      ? text(`确定删除文件夹“${folderName}”吗？里面的 PDF 和子文件夹都会保留，并移到「${parentName}」。`, `Delete folder “${folderName}”? Its PDFs and subfolders will be kept and moved to “${parentName}”.`)
      : text(`确定删除文件夹“${folderName}”吗？`, `Delete folder “${folderName}”?`);
    if (!window.confirm(message)) return;
    const ownerId = user.uid;
    setDeletingFolder(true);
    try {
      await deleteCloudFolderPreservingContents(user, folder);
      if (libraryOwnerRef.current !== ownerId) return;
      setSessions(previous => previous.filter(session => session.id !== folder.id)
        .map(session => session.parentId === folder.id ? { ...session, parentId } : session));
      setActiveFolderId(current => current === folder.id ? parentId ?? 'all' : current);
      setJointReviewFolderId(current => current === folder.id ? parentId ?? 'all' : current);
      setLibraryMoveNotice(null);
    } catch (error) {
      window.alert(localizeUiText(error instanceof Error ? error.message : '删除文件夹失败，请稍后重试。'));
    } finally {
      setDeletingFolder(false);
    }
  };

  const handleMoveLibraryFile = async (fileId: string, parentId: string | null) => {
    const file = fileSessions.find(session => session.id === fileId);
    const destination = parentId === null ? null : folders.find(folder => folder.id === parentId);
    if (!user || !file || file.userId !== user.uid || moveRequestRef.current || fileEditRequestRef.current || deletingFolder || renameFolderRequestRef.current
      || parentId !== null && (!destination || destination.userId !== user.uid)) throw new Error('Invalid move destination');
    if ((file.parentId ?? null) === parentId) return;
    const operation = { fileId, ownerId: user.uid };
    moveRequestRef.current = operation;
    setMovingFileId(fileId);
    try {
      await moveSession(fileId, parentId);
      if (libraryOwnerRef.current !== operation.ownerId) return;
      // Keep the PDF/session identity and all study data; reflect the saved folder only after success.
      setSessions(previous => previous.map(session => session.id === fileId ? { ...session, parentId } : session));
      setLibraryMoveNotice({ parentId, message: destination
        ? text(`已移至「${getFolderPath(destination.id, folders).map(folder => folder.customTitle || folder.fileName).join(' / ')}」。`, `Moved to “${getFolderPath(destination.id, folders).map(folder => folder.customTitle || folder.fileName).join(' / ')}”.`)
        : text('已移出文件夹，可以在「全部资料」里找到。', 'Removed from the folder. Find it in All materials.') });
    } finally {
      if (moveRequestRef.current === operation) { moveRequestRef.current = null; setMovingFileId(null); }
    }
  };

  const handleEditLibraryFile = async (fileId: string, name?: string) => {
    const file = fileSessions.find(session => session.id === fileId);
    if (!user || !file || file.userId !== user.uid || fileEditRequestRef.current
      || moveRequestRef.current || renameFolderRequestRef.current || deletingFolder || creatingFolder || openingSessionId)
      throw new Error('This PDF is unavailable for editing');
    if (name !== undefined && !name.trim()) throw new Error('A name is required');
    const ownerId = user.uid;
    fileEditRequestRef.current = true;
    setEditingFileId(fileId);
    try {
      if (name !== undefined) await renameCloudSession(fileId, name.trim());
      else await deleteCloudSession(fileId);
      if (libraryOwnerRef.current !== ownerId) return;
      if (name !== undefined) {
        setSessions(previous => previous.map(item => item.id === fileId ? { ...item, customTitle: name.trim() } : item));
        onLibraryFileRenamed?.(fileId, name.trim());
        setSearch('');
      } else {
        setSessions(previous => previous.filter(item => item.id !== fileId));
        setJointReviewSelectedIds(previous => { const next = { ...previous }; delete next[fileId]; return next; });
        onLibraryFileDeleted?.(fileId);
      }
      setLibraryMoveNotice({ parentId: file.parentId ?? null, message: name !== undefined
        ? text(`已重命名为「${name.trim()}」。`, `Renamed to “${name.trim()}”.`)
        : text(`已删除「${file.customTitle || file.fileName}」。`, `Deleted “${file.customTitle || file.fileName}”.`) });
    } finally {
      fileEditRequestRef.current = false;
      setEditingFileId(null);
    }
  };

  const handleBulkLibraryFiles = async (ids: string[], action: 'move' | 'delete', parentId: string | null) => {
    const ownerId = user?.uid;
    const selected = [...new Set(ids)].map(id => fileSessions.find(file => file.id === id));
    if (!ownerId || !selected.length || selected.some(file => !file || file.userId !== ownerId)
      || fileEditRequestRef.current || moveRequestRef.current || renameFolderRequestRef.current
      || deletingFolder || creatingFolder || openingSessionId
      || (action === 'move' && parentId !== null && !folders.some(folder => folder.id === parentId && folder.userId === ownerId)))
      throw new Error('These PDFs are unavailable for editing');
    fileEditRequestRef.current = true;
    setEditingFileId('batch');
    try {
      const result = await runLibraryBatch(ids, async id => {
        const file = selected.find(item => item?.id === id)!;
        if (action === 'delete') await deleteCloudSession(id);
        else if ((file.parentId ?? null) !== parentId) await moveSession(id, parentId);
      }, () => libraryOwnerRef.current === ownerId);
      if (libraryOwnerRef.current !== ownerId) return result;
      const completed = new Set(result.completedIds);
      if (action === 'delete') {
        setSessions(previous => previous.filter(file => !completed.has(file.id)));
        setJointReviewSelectedIds(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => !completed.has(id))));
        result.completedIds.forEach(id => onLibraryFileDeleted?.(id));
      } else {
        setSessions(previous => previous.map(file => completed.has(file.id) ? { ...file, parentId } : file));
      }
      setLibrarySelectedIds(result.failedIds);
      setLibraryMoveNotice({ parentId: action === 'move' ? parentId : activeFolderId === 'all' ? null : activeFolderId,
        message: text(
          `已${action === 'delete' ? '删除' : '移动'} ${completed.size} 份资料${result.failedIds.length ? `，${result.failedIds.length} 份未完成，已保留选中以便重试` : ''}。`,
          `${completed.size} PDFs ${action === 'delete' ? 'deleted' : 'moved'}${result.failedIds.length ? `; ${result.failedIds.length} unfinished PDFs remain selected for retry` : ''}.`) });
      return result;
    } finally { fileEditRequestRef.current = false; setEditingFileId(null); }
  };

  const uploadLibraryFiles = async (pdfFiles: File[], targetParentId: string | null = activeFolderId === 'all' ? null : activeFolderId): Promise<string[]> => {
    if (!user || pdfFiles.length === 0) return [];
    if (targetParentId !== null && !folders.some(folder => folder.id === targetParentId && folder.userId === user.uid))
      throw new Error('目标文件夹已不存在，请重新选择保存位置。');
    const targetName = targetParentId === null ? '资料库根目录'
      : getFolderPath(targetParentId, folders).map(folder => folder.customTitle || folder.fileName).join(' / ');
    const usedNames = new Set(
      fileSessions
        .filter((session) => (session.parentId ?? null) === targetParentId)
        .map((session) => normalizeName(session.fileName))
    );
    const failures: string[] = [];
    setLibraryUploadStatus({ total: pdfFiles.length, completed: 0, currentName: pdfFiles[0]?.name ?? '', failures: [], targetName });

    for (let index = 0; index < pdfFiles.length; index += 1) {
      const file = pdfFiles[index];
      const uniqueName = getUniqueFileName(file.name, usedNames);
      setLibraryUploadStatus((prev) => ({
        targetName,
        total: prev?.total ?? pdfFiles.length,
        completed: prev?.completed ?? index,
        currentName: uniqueName,
        failures: prev?.failures ?? [],
      }));
      try {
        const uploadFile = file.name === uniqueName
          ? file
          : new File([file], uniqueName, { type: file.type || 'application/pdf', lastModified: file.lastModified });
        const downloadUrl = await uploadPDF(user, uploadFile);
        await createCloudSession(user, uniqueName, downloadUrl, targetParentId);
      } catch {
        failures.push(uniqueName);
      } finally {
        setLibraryUploadStatus({
          targetName,
          total: pdfFiles.length,
          completed: index + 1,
          currentName: index + 1 < pdfFiles.length ? pdfFiles[index + 1].name : '',
          failures: [...failures],
        });
      }
    }

    await reloadSessions();
    return failures;
  };

  const handleLibraryBatchUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!user) {
      onLogin();
      return;
    }
    const pdfFiles = selected.filter((file) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    if (pdfFiles.length === 0) return;
    await uploadLibraryFiles(pdfFiles);
  };

  const handleCanvasImport = async (files: File[], parentId?: string | null) => {
    if (!user) {
      onLogin();
      throw new Error('请先登录，再把课件放入资料库。');
    }
    const failures = await uploadLibraryFiles(files, parentId);
    if (failures.length > 0) {
      throw new Error(`${failures.length} 份材料导入失败，请稍后重试。`);
    }
    if (parentId !== undefined) setActiveFolderId(parentId ?? 'all');
  };

  const selectedTinyStudySession = useMemo(
    () => fileSessions.find((session) => session.id === tinySelectedSessionId) ?? null,
    [fileSessions, tinySelectedSessionId]
  );

  const persistTinyEntrySession = (nextSession: TinyStudyEntrySession) => {
    tinyEntrySessionRef.current = nextSession;
    setTinyEntrySession(nextSession);
    if (!user) return;
    try {
      localStorage.setItem(getTinyStudyEntryLocalKey(user.uid, nextSession.cloudSessionId), JSON.stringify(nextSession));
    } catch {
      // The cloud copy can still preserve the session when browser storage is unavailable.
    }
    void saveTinyStudyEntrySessionToCloud(user, nextSession)
      .then(() => setTinyEntryCloudWarning(false))
      .catch(() => setTinyEntryCloudWarning(true));
  };

  useEffect(() => {
    const source = selectedTinyStudySession;
    const scanRequested = tinyEntryScanRequestedFor === source?.id;
    const requestId = ++tinyEntryRequestRef.current;
    let cancelled = false;
    setTinyEntryActionLoading(null);
    setTinyEntryActionTargetId(null);
    if (tinyEntryScrollSaveTimerRef.current) clearTimeout(tinyEntryScrollSaveTimerRef.current);

    if (!user || !source?.fileUrl || reluctantView !== 'tiny' || reluctantMode !== 'interest') {
      tinyEntryDocRef.current = null;
      tinyEntrySessionRef.current = null;
      setTinyEntrySession(null);
      setTinyEntryPreviews({});
      setTinyEntryScanLoading(false);
      return () => { cancelled = true; };
    }

    const prepareEntries = async () => {
      setTinyEntryScanLoading(scanRequested);
      setTinyEntryError(null);
      setTinyEntryCloudWarning(false);
      setTinyEntryPreviews({});
      try {
        const file = await fetchFileFromUrl(source.fileUrl, source.fileName);
        const [content, pageTexts] = await Promise.all([
          readFileAsDataURL(file),
          extractPdfText(file),
        ]);
        if (cancelled || requestId !== tinyEntryRequestRef.current) return;

  const fingerprint = hashTinyStudySource([
    TINY_STUDY_ENTRY_PROMPT_VERSION,
    source.id,
    file.name,
    file.size,
    pageTexts.length,
    ...pageTexts.map((page) => `${page.length}:${page.slice(0, 160)}:${page.slice(-160)}`),
  ].join('|'));
        tinyEntryDocRef.current = {
          sessionId: source.id,
          file,
          fileName: source.customTitle || source.fileName,
          content,
          pageTexts,
          fingerprint,
        };

        let restored: TinyStudyEntrySession | null = null;
        const forceScan = tinyEntryForceScanRef.current;
        tinyEntryForceScanRef.current = false;
        if (!forceScan) {
          try {
            const localValue = localStorage.getItem(getTinyStudyEntryLocalKey(user.uid, source.id));
            const parsed = localValue ? JSON.parse(localValue) : null;
            if (isTinyStudyEntrySessionValid(parsed, source.id, fingerprint, pageTexts.length)) restored = parsed;
          } catch {
            // Ignore stale or malformed local data and try the cloud copy.
          }
          if (!restored) {
            try {
              const cloudValue = await getTinyStudyEntrySessionFromCloud(user, source.id);
              if (isTinyStudyEntrySessionValid(cloudValue, source.id, fingerprint, pageTexts.length)) restored = cloudValue;
            } catch {
              setTinyEntryCloudWarning(true);
            }
          }
        }

        if (cancelled || requestId !== tinyEntryRequestRef.current) return;

        if (restored && (restored.fingerprintVersion !== 2 || restored.fileFingerprint !== fingerprint)) {
          restored = {
            ...restored,
            fingerprintVersion: 2,
            fileFingerprint: fingerprint,
            updatedAt: Date.now(),
          };
          persistTinyEntrySession(restored);
        }

        if (!restored && !scanRequested) {
          tinyEntrySessionRef.current = null;
          setTinyEntrySession(null);
          return;
        }

        if (!restored) {
          const generated = await generateTinyStudyEntries(content, pageTexts, {
            fileName: source.customTitle || source.fileName,
          });
          if (cancelled || requestId !== tinyEntryRequestRef.current) return;
          restored = {
            version: 1,
            fingerprintVersion: 2,
            cloudSessionId: source.id,
            fileName: source.customTitle || source.fileName,
            fileFingerprint: fingerprint,
            documentSummary: generated.documentSummary,
            pageCount: pageTexts.length,
            entries: generated.entries.map((entry, index) => ({
              ...entry,
              id: `entry-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
              status: 'unseen',
              turns: [],
            })),
            updatedAt: Date.now(),
          };
          persistTinyEntrySession(restored);
        } else {
          tinyEntrySessionRef.current = restored;
          setTinyEntrySession(restored);
          try {
            localStorage.setItem(getTinyStudyEntryLocalKey(user.uid, source.id), JSON.stringify(restored));
          } catch {
            // Cloud restoration is enough for the current visit.
          }
        }

        const previewPairs = await Promise.all(restored.entries.map(async (entry) => {
          try {
            return [entry.id, await renderPdfPagePreview(file, entry.pageStart, 0.56)] as const;
          } catch {
            return [entry.id, ''] as const;
          }
        }));
        if (!cancelled && requestId === tinyEntryRequestRef.current) {
          setTinyEntryPreviews(Object.fromEntries(previewPairs.filter(([, value]) => Boolean(value))));
        }
      } catch (error) {
        if (!cancelled && requestId === tinyEntryRequestRef.current) {
          setTinyEntryError(readingFailureMessage(error, scanRequested
            ? '暂时没能整理出兴趣入口。你仍然可以从头用大白话开始。'
            : '暂时没能读取这份资料。你仍然可以从头用大白话开始。'));
        }
      } finally {
        if (!cancelled && requestId === tinyEntryRequestRef.current) setTinyEntryScanLoading(false);
      }
    };

    void prepareEntries();
    return () => { cancelled = true; };
  }, [selectedTinyStudySession?.id, tinyEntryScanNonce, tinyEntryScanRequestedFor, user?.uid, reluctantView, reluctantMode]);

  useEffect(() => {
    if (tinyStudyViewMode !== 'entry') return;
    const activeEntry = tinyEntrySessionRef.current?.entries.find(
      (entry) => entry.id === tinyEntrySessionRef.current?.activeEntryId
    );
    const frame = window.requestAnimationFrame(() => {
      if (tinyEntryScrollRef.current) tinyEntryScrollRef.current.scrollTop = activeEntry?.scrollTop ?? 0;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [tinyStudyViewMode, tinyEntrySession?.activeEntryId]);

  const runTinyEntryAction = async (entryId: string, action: TinyStudyEntryAction) => {
    const entrySession = tinyEntrySessionRef.current;
    const doc = tinyEntryDocRef.current;
    const entry = entrySession?.entries.find((item) => item.id === entryId);
    if (!entrySession || !doc || !entry || tinyEntryActionLoading) return;
    const requestId = tinyEntryRequestRef.current;
    setTinyEntryActionLoading(action);
    setTinyEntryActionTargetId(entryId);
    setTinyEntryError(null);
    try {
      const text = await generateTinyStudyEntryStep(doc.content, {
        fileName: doc.fileName,
        documentSummary: entrySession.documentSummary,
        entry,
        action,
        pageTexts: doc.pageTexts,
        previousTurns: entry.turns,
      });
      if (requestId !== tinyEntryRequestRef.current) return;
      const nextSession: TinyStudyEntrySession = {
        ...entrySession,
        activeEntryId: entryId,
        entries: entrySession.entries.map((item) => item.id === entryId ? {
          ...item,
          status: 'seen',
          lastReadAt: Date.now(),
          turns: [...item.turns, {
            id: `entry-turn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            action,
            text,
            createdAt: Date.now(),
          }],
        } : item),
        updatedAt: Date.now(),
      };
      persistTinyEntrySession(nextSession);
      window.requestAnimationFrame(() => {
        if (tinyEntryScrollRef.current) tinyEntryScrollRef.current.scrollTop = tinyEntryScrollRef.current.scrollHeight;
      });
    } catch (error) {
      if (requestId !== tinyEntryRequestRef.current) return;
      setTinyEntryError(readingFailureMessage(error, '这次没有讲出来。可以再点一次，或者换一个入口。'));
    } finally {
      if (requestId !== tinyEntryRequestRef.current) return;
      setTinyEntryActionLoading(null);
      setTinyEntryActionTargetId(null);
    }
  };

  const handleOpenTinyEntry = (entryId: string) => {
    const entrySession = tinyEntrySessionRef.current;
    const entry = entrySession?.entries.find((item) => item.id === entryId);
    if (!entrySession || !entry) return;
    const nextSession: TinyStudyEntrySession = {
      ...entrySession,
      activeEntryId: entryId,
      entries: entrySession.entries.map((item) => item.id === entryId ? {
        ...item,
        status: 'seen',
        lastReadAt: Date.now(),
      } : item),
      updatedAt: Date.now(),
    };
    persistTinyEntrySession(nextSession);
    setTinyStudyViewMode('entry');
    if (entry.turns.length === 0) void runTinyEntryAction(entryId, 'start');
  };

  const handleTinyEntryScroll = () => {
    if (tinyEntryScrollSaveTimerRef.current) clearTimeout(tinyEntryScrollSaveTimerRef.current);
    tinyEntryScrollSaveTimerRef.current = setTimeout(() => {
      const entrySession = tinyEntrySessionRef.current;
      const scrollTop = tinyEntryScrollRef.current?.scrollTop;
      if (!entrySession?.activeEntryId || scrollTop === undefined) return;
      persistTinyEntrySession({
        ...entrySession,
        entries: entrySession.entries.map((entry) => entry.id === entrySession.activeEntryId
          ? { ...entry, scrollTop }
          : entry),
        updatedAt: Date.now(),
      });
    }, 250);
  };

  const handleOpenTinyEntryPage = async (entry: TinyStudyEntry) => {
    if (!selectedTinyStudySession || openingSessionId !== null) return;
    setOpeningSessionId(selectedTinyStudySession.id);
    try {
      await onRestoreSession(selectedTinyStudySession, { initialPage: entry.pageStart });
    } finally {
      setOpeningSessionId(null);
    }
  };

  const handleConfirmTinyEntryScan = () => {
    if (!selectedTinyStudySession || tinyEntryScanLoading) return;
    setTinyEntryError(null);
    setTinyEntryScanRequestedFor(selectedTinyStudySession.id);
    setTinyEntryScanNonce(value => value + 1);
  };

  const handleRegenerateTinyEntries = () => {
    if (!selectedTinyStudySession || tinyEntryScanLoading) return;
    if (!window.confirm(localizeUiText('重新生成会替换这份资料现有的兴趣入口和入口内讲解。确定继续吗？'))) return;
    tinyEntryForceScanRef.current = true;
    tinyEntrySessionRef.current = null;
    setTinyEntrySession(null);
    setTinyStudyViewMode('shelf');
    setTinyEntryScanRequestedFor(selectedTinyStudySession.id);
    setTinyEntryScanNonce((value) => value + 1);
  };

  const handleSelectTinyStudySession = (sessionId: string) => {
    ++tinyLinearRequestRef.current;
    ++tinyEntryRequestRef.current;
    if (tinyEntryScrollSaveTimerRef.current) clearTimeout(tinyEntryScrollSaveTimerRef.current);
    setTinyStudyLoading(false);
    setTinyEntryActionLoading(null);
    setTinyEntryActionTargetId(null);
    setTinySelectedSessionId(sessionId);
    setTinyStudyDoc(null);
    setTinyStudyTurns([]);
    setTinyStudyLoadingTargetId(null);
    setTinyStudyLoadingAction(null);
    setTinyStudyError(null);
    setTinyStudyViewMode(reluctantMode === 'linear' ? 'linear' : 'shelf');
    setTinyEntrySession(null);
    tinyEntrySessionRef.current = null;
    tinyEntryDocRef.current = null;
    setTinyEntryError(null);
    setTinyEntryCloudWarning(false);
    setTinyEntryPreviews({});
    setTinyEntryScanRequestedFor(null);
  };

  const runTinyStudyStep = async (action: TinyStudyAction, targetTurnId?: string) => {
    if (!user) {
      onLogin();
      return;
    }
    if (!selectedTinyStudySession || tinyStudyLoading) return;
    const isFollowUpAction = action === 'simpler' || action === 'deeper' || action === 'example';
    const targetTurn = targetTurnId ? tinyStudyTurns.find((turn) => turn.id === targetTurnId) : null;
    if (isFollowUpAction && !targetTurn) return;
    const requestId = ++tinyLinearRequestRef.current;
    setTinyStudyLoading(true);
    setTinyStudyLoadingTargetId(isFollowUpAction ? targetTurnId ?? null : null);
    setTinyStudyLoadingAction(action);
    setTinyStudyError(null);
    try {
      let doc = tinyStudyDoc;
      if (!doc || doc.sessionId !== selectedTinyStudySession.id) {
        const file = await fetchFileFromUrl(selectedTinyStudySession.fileUrl, selectedTinyStudySession.fileName);
        const content = await readFileAsDataURL(file);
        doc = {
          sessionId: selectedTinyStudySession.id,
          fileName: selectedTinyStudySession.customTitle || selectedTinyStudySession.fileName,
          content,
        };
        if (requestId !== tinyLinearRequestRef.current) return;
        setTinyStudyDoc(doc);
      }

      const previousTurns = action === 'start'
        ? []
        : tinyStudyTurns.map((turn, index) => {
            const followUps = turn.followUps.length > 0
              ? `\n这段下面已有补充：${turn.followUps.map((item) => `${TINY_STUDY_FOLLOW_UP_LABELS[item.action]}：${item.text}`).join('\n')}`
              : '';
            return `第 ${index + 1} 小段：${turn.text}${followUps}`;
          });
      const text = await generateTinyStudyStep(doc.content, {
        fileName: doc.fileName,
        action,
        previousTurns,
        targetTurn: targetTurn ? {
          index: tinyStudyTurns.findIndex((turn) => turn.id === targetTurn.id) + 1,
          text: targetTurn.text,
        } : undefined,
      });
      if (requestId !== tinyLinearRequestRef.current) return;
      const nextId = `tiny-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setTinyStudyTurns((prev) => {
        if (action === 'start') {
          return [{ id: nextId, action: 'start', text, followUps: [] }];
        }
        if (action === 'next') {
          return [...prev, { id: nextId, action: 'next', text, followUps: [] }];
        }
        return prev.map((turn) => (
          turn.id === targetTurn?.id
            ? { ...turn, followUps: [...turn.followUps, { id: nextId, action, text }] }
            : turn
        ));
      });
    } catch (error) {
      if (requestId !== tinyLinearRequestRef.current) return;
      setTinyStudyError(readingFailureMessage(error, '这次没有讲出来。可以再试一次，或者换一份资料。'));
    } finally {
      if (requestId !== tinyLinearRequestRef.current) return;
      setTinyStudyLoading(false);
      setTinyStudyLoadingTargetId(null);
      setTinyStudyLoadingAction(null);
    }
  };

  useEffect(() => {
    if (reluctantView === 'tiny' && reluctantMode === 'linear' && selectedTinyStudySession && tinyLinearAutoStartRef.current) {
      tinyLinearAutoStartRef.current = false;
      void runTinyStudyStep('start');
    }
  }, [reluctantView, reluctantMode, selectedTinyStudySession?.id]);

  useEffect(() => () => {
    ++tinyLinearRequestRef.current;
    ++tinyEntryRequestRef.current;
    if (tinyEntryScrollSaveTimerRef.current) clearTimeout(tinyEntryScrollSaveTimerRef.current);
  }, [user?.uid]);

  const handleOpenTinyStudyMaterial = () => {
    if (!selectedTinyStudySession) return;
    handleOpenSession(selectedTinyStudySession);
  };

  const toggleJointReviewMaterial = (session: CloudSession) => {
    setJointReviewSelectedIds((prev) => {
      const next = { ...prev, [session.id]: !prev[session.id] };
      if (!next[session.id]) delete next[session.id];
      return next;
    });
    setJointReviewRoles((prev) => {
      if (prev[session.id]) return prev;
      const hasLecture = Object.entries(jointReviewSelectedIds).some(([id, selected]) => selected && prev[id] === 'lecture');
      return { ...prev, [session.id]: hasLecture ? 'reading' : 'lecture' };
    });
  };

  const setJointReviewMaterialRole = (sessionId: string, role: JointReviewMaterialRole) => {
    setJointReviewRoles((prev) => ({ ...prev, [sessionId]: role }));
  };

  const handleCreateJointReviewPack = async () => {
    if (!user) {
      onLogin();
      return;
    }
    if (creatingJointReviewPack) return;
    const selected = fileSessions.filter((session) => jointReviewSelectedIds[session.id]);
    if (selected.length < 2) {
      window.alert(localizeUiText('至少选择 2 份 PDF：一份 lecture，再加一份 reading / article / textbook。'));
      return;
    }
    const hasLecture = selected.some((session) => (jointReviewRoles[session.id] ?? 'reading') === 'lecture');
    if (!hasLecture) {
      window.alert(localizeUiText('请至少把一份材料标记为 Lecture。'));
      return;
    }
    const title = jointReviewTitle.trim() || `${selected.find((session) => jointReviewRoles[session.id] === 'lecture')?.fileName ?? '新的课次'} 复习包`;
    setCreatingJointReviewPack(true);
    setJointReviewError(null);
    try {
      const created = await createJointReviewPack(user, {
        title,
        materials: selected.map((session, index) => ({
          cloudSessionId: session.id,
          fileName: session.customTitle || session.fileName,
          role: jointReviewRoles[session.id] ?? (index === 0 ? 'lecture' : 'reading'),
          sortIndex: index,
        })),
      });
      setJointReviewPacks((prev) => [created, ...prev]);
      setSelectedJointReviewPackId(created.id);
      setJointReviewTitle('');
      setJointReviewSelectedIds({});
      setJointReviewRoles({});
    } catch {
      setJointReviewError('创建复习包失败，请稍后重试。');
    } finally {
      setCreatingJointReviewPack(false);
    }
  };

  const handleDeleteJointReviewPack = async (pack: JointReviewPack) => {
    if (!user) return;
    if (!window.confirm(text(`确定删除“${pack.title}”吗？不会删除里面的 PDF。`, `Delete “${pack.title}”? Its PDFs will be kept.`))) return;
    const previous = jointReviewPacks;
    setJointReviewPacks((prev) => prev.filter((item) => item.id !== pack.id));
    try {
      await deleteJointReviewPack(user.uid, pack.id);
    } catch {
      setJointReviewPacks(previous);
      setJointReviewError('删除复习包失败，请稍后重试。');
    }
  };

  const loadJointReviewSources = async (pack: JointReviewPack): Promise<JointReviewSourceInput[]> => {
    if (jointReviewSourceCache[pack.id]) return jointReviewSourceCache[pack.id];
    const sources: JointReviewSourceInput[] = [];
      for (const material of [...pack.materials].sort((a, b) => a.sortIndex - b.sortIndex)) {
        const session = fileSessions.find((item) => item.id === material.cloudSessionId);
        if (!session?.fileUrl) continue;
        const file = await fetchFileFromUrl(session.fileUrl, session.fileName);
        const content = await readFileAsDataURL(file);
        sources.push({
          fileName: material.fileName || session.customTitle || session.fileName,
          role: material.role,
          content,
        });
      }
    setJointReviewSourceCache((prev) => ({ ...prev, [pack.id]: sources }));
    return sources;
  };

  const handleGenerateJointReview = async (pack: JointReviewPack) => {
    if (!user || generatingJointReviewPackId) return;
    setGeneratingJointReviewPackId(pack.id);
    setJointReviewError(null);
    try {
      const sources = await loadJointReviewSources(pack);
      if (sources.length === 0) throw new Error('NO_SOURCES');
      const summaryMarkdown = await generateJointReviewBriefing(sources, { title: pack.title });
      const generatedAt = Date.now();
      await updateJointReviewPack(user, pack.id, { summaryMarkdown, generatedAt });
      setJointReviewPacks((prev) => prev.map((item) => (
        item.id === pack.id
          ? { ...item, summaryMarkdown, generatedAt, updatedAt: generatedAt }
          : item
      )));
    } catch {
      setJointReviewError('生成联合复习说明失败，请稍后重试。');
    } finally {
      setGeneratingJointReviewPackId(null);
    }
  };

  const handleGenerateJointReviewExamPrep = async (pack: JointReviewPack) => {
    if (!user || generatingJointReviewExamPackId) return;
    setGeneratingJointReviewExamPackId(pack.id);
    setJointReviewError(null);
    try {
      const sources = await loadJointReviewSources(pack);
      if (sources.length === 0) throw new Error('NO_SOURCES');
      const examPrepMarkdown = await generateJointReviewExamPrep(sources, {
        title: pack.title,
        summaryMarkdown: pack.summaryMarkdown,
        guideMessages: pack.guideMessages,
      });
      const examPrepGeneratedAt = Date.now();
      await updateJointReviewPack(user, pack.id, { examPrepMarkdown, examPrepGeneratedAt });
      setJointReviewPacks((prev) => prev.map((item) => (
        item.id === pack.id
          ? { ...item, examPrepMarkdown, examPrepGeneratedAt, updatedAt: examPrepGeneratedAt }
          : item
      )));
    } catch {
      setJointReviewError('生成考试整合失败，请稍后重试。');
    } finally {
      setGeneratingJointReviewExamPackId(null);
    }
  };

  const handleSendJointReviewGuide = async (pack: JointReviewPack, message: string) => {
    if (!user || jointReviewGuideLoadingPackId) return;
    const trimmed = message.trim();
    if (!trimmed) return;
    setJointReviewGuideInput('');
    setJointReviewGuideLoadingPackId(pack.id);
    setJointReviewError(null);

    const previousMessages = pack.guideMessages ?? [];
    const userMsg: ChatMessage = { role: 'user', text: trimmed, timestamp: Date.now() };
    const optimisticMessages = [...previousMessages, userMsg];
    setJointReviewPacks((prev) => prev.map((item) => (
      item.id === pack.id ? { ...item, guideMessages: optimisticMessages } : item
    )));

    try {
      const sources = await loadJointReviewSources(pack);
      if (sources.length === 0) throw new Error('NO_SOURCES');
      const response = await chatWithJointReviewGuide(sources, previousMessages, trimmed, {
        title: pack.title,
        summaryMarkdown: pack.summaryMarkdown,
      });
      const modelMsg: ChatMessage = { role: 'model', text: response, timestamp: Date.now() };
      const nextMessages = [...optimisticMessages, modelMsg];
      await updateJointReviewPack(user, pack.id, { guideMessages: nextMessages });
      setJointReviewPacks((prev) => prev.map((item) => (
        item.id === pack.id
          ? { ...item, guideMessages: nextMessages, updatedAt: Date.now() }
          : item
      )));
    } catch {
      setJointReviewPacks((prev) => prev.map((item) => (
        item.id === pack.id ? { ...item, guideMessages: previousMessages } : item
      )));
      setJointReviewGuideInput(trimmed);
      setJointReviewError('联合领读生成失败，请稍后重试。');
    } finally {
      setJointReviewGuideLoadingPackId(null);
    }
  };

  const updateProfile = <Key extends keyof LearnerProfileNotebook>(key: Key, value: LearnerProfileNotebook[Key]) => {
    onProfileNotebookChange({ ...profile, [key]: value, updatedAt: Date.now() });
  };

  const rotateWelcomeLine = () => {
    const lines = language === 'en' ? WELCOME_LINES_EN : WELCOME_LINES;
    const current = lines.indexOf(profile.welcomeLine);
    updateProfile('welcomeLine', lines[(current + 1 + lines.length) % lines.length]);
  };

  const addEvent = async () => {
    if (!user || !newEventTitle.trim()) return;
    const draft = {
      title: newEventTitle.trim(),
      startTime: '09:00',
      endTime: '10:00',
      type: 'study' as const,
      dateStr: selectedDateStr,
    };
    const tempId = `temp-${Date.now()}`;
    setEvents((prev) => [...prev, { id: tempId, userId: user.uid, ...draft }]);
    setNewEventTitle('');
    try {
      const saved = await addCalendarEvent(user, draft);
      setEvents((prev) => prev.map((event) => (event.id === tempId ? saved : event)));
    } catch {
      setEvents((prev) => prev.filter((event) => event.id !== tempId));
    }
  };

  const removeEvent = async (eventId: string) => {
    if (!user) return;
    const previous = events;
    setEvents((prev) => prev.filter((event) => event.id !== eventId));
    try {
      await deleteCalendarEvent(user.uid, eventId);
    } catch {
      setEvents(previous);
    }
  };

  const addMemoItem = async () => {
    if (!user || !memoInput.trim()) return;
    const content = memoInput.trim();
    setMemoInput('');
    try {
      const saved = await addMemo(user, content);
      setMemos((prev) => [saved, ...prev]);
    } catch {
      setMemoInput(content);
    }
  };

  const removeMemo = async (memoId: string) => {
    if (!user) return;
    const previous = memos;
    setMemos((prev) => prev.filter((memo) => memo.id !== memoId));
    try {
      await deleteMemo(user.uid, memoId);
    } catch {
      setMemos(previous);
    }
  };

  const renderLibrary = () => {
    const uploadTargetName = activeFolder ? (activeFolder.customTitle || activeFolder.fileName) : localizeUiText('根目录');
    const isLibraryUploading = !!libraryUploadStatus && libraryUploadStatus.completed < libraryUploadStatus.total;
    const uploadCompleted = !!libraryUploadStatus && libraryUploadStatus.completed >= libraryUploadStatus.total;

    return (
    <div className="grid grid-cols-1 xl:grid-cols-[220px_minmax(0,1fr)] gap-6">
      <aside className="space-y-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => openLibraryFolder('all')}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-bold transition-colors ${
              activeFolderId === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <LayoutGrid className="w-4 h-4 shrink-0" />
              <span className="truncate">{localizeUiText("全部资料")}</span>
            </span>
            <span className="text-xs opacity-70">{libraryFiles.length}</span>
          </button>
          <LibraryFolderTree folders={libraryFolders} activeFolderId={activeFolderId} counts={folderFileTotals}
            deleting={archive.busy || deletingFolder || creatingFolder || movingFileId !== null || renamingFolderId !== null}
            selecting={librarySelecting} selectedIds={librarySelectedIds} onToggleSelection={toggleLibraryFile}
            archived={archiveView} onArchive={folder => changeArchive([folder.id], !archiveView)}
            onOpen={openLibraryFolder} onDelete={handleDeleteFolder} onRename={handleRenameFolder} />
        </div>

        <button type="button" className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[#526B5D]" disabled={archive.busy}
          onClick={() => { setArchiveView(value => !value); setActiveFolderId('all'); setSearch(''); setLibraryMoveNotice(null); }}>
          <Archive size={16}/>{archiveView ? text('返回资料库', 'Back to library') : text('查看归档', 'View archive')}
        </button>
        {!archiveView && <div className="space-y-2">
          <button
            type="button"
            onClick={handleCreateFolder}
            disabled={!user || creatingFolder || deletingFolder || renamingFolderId !== null}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm font-bold text-slate-700 hover:border-slate-400 hover:text-slate-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {creatingFolder ? <Loader2 className="w-4 h-4 animate-spin" /> : <Folder className="w-4 h-4" />}
            <span>{creatingFolder ? localizeUiText("创建中") : activeFolder ? localizeUiText("新建子文件夹") : localizeUiText("新建文件夹")}</span>
          </button>
          <label className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white border border-dashed border-indigo-300 text-sm font-bold text-indigo-700 hover:border-indigo-500 hover:text-indigo-900 cursor-pointer transition-colors ${!user || isLibraryUploading ? 'opacity-50 cursor-not-allowed' : ''}`}>
            {isLibraryUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
            <span>{isLibraryUploading ? localizeUiText("保存中") : localMode ? localizeUiText("添加到本机") : localizeUiText("上传到云端")}</span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              multiple
              className="hidden"
              disabled={!user || isLibraryUploading}
              onChange={handleLibraryBatchUpload}
            />
          </label>
          <button
            type="button"
            onClick={() => (user ? setCanvasImportOpen(true) : onLogin())}
            disabled={isLibraryUploading}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-[#B7C7BC] bg-[#E4EBE5] text-sm font-semibold text-[#294B3B] hover:border-[#789583] hover:bg-[#DCE6DE] disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            <GraduationCap className="w-4 h-4" />
            <span>{localizeUiText("从 Canvas 导入")}</span>
          </button>
        </div>}

        <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white border border-dashed border-slate-300 text-sm font-bold text-slate-600 hover:border-slate-500 hover:text-slate-900 cursor-pointer transition-colors">
          {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          <span>{isProcessing ? localizeUiText("处理中") : localizeUiText("本地打开")}</span>
          <input type="file" accept=".pdf,image/*" className="hidden" onChange={onUpload} />
        </label>
      </aside>

      <section className="min-w-0">
        <RecallLibraryEntry onOpen={onOpenRecall}/>
        <button type="button" onClick={onReadALittle} className="mb-5 flex w-full items-center justify-between gap-4 rounded-xl border border-[#CCD8CB] bg-[#FFFCF4] px-5 py-4 text-left text-[#294C3D]">
          <span><span className="block text-lg">{text('读一会儿', 'Read a little')}</span><span className="mt-1 block text-sm text-[#6C796C]">{text('有一点空闲？翻开就是一篇。', 'A spare moment? Open a story.')}</span></span><BookOpen className="h-5 w-5 shrink-0" />
        </button>
        <div className="mb-6 rounded-2xl border border-[#CCD8CB] bg-[#EDF1E8] p-5 sm:p-6">
          <button type="button" onClick={onQuickStudy} disabled={quickStudyBusy || isProcessing || !!openingSessionId}
            className="flex w-full items-center justify-between gap-4 text-left text-[#294C3D] disabled:opacity-60">
            <span>
              <span className="block text-lg font-bold">{quickStudyBusy ? text('正在帮你挑选…', 'Finding a place to start…') : text('任务太多不知道从哪里学', 'Too many tasks — where do I start?')}</span>
              <span className="mt-2 block text-sm">{text('我帮你选一份，先从这里开始。', 'Let me pick one. Start here.')}</span>
            </span>
            {quickStudyBusy ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <ArrowRight className="h-5 w-5 shrink-0" />}
          </button>
          <p className="mt-3 text-xs text-[#6C796C]">{text('从最近上传的 10 份 PDF 中，随机选一份尚未完成的，直接进入领读。', 'Jump into guided reading with an unfinished PDF picked at random from your 10 latest uploads.')}</p>
          {quickStudyNotice && <p role="status" className="mt-3 text-sm text-[#805A37]">{quickStudyNotice}</p>}
        </div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">{archiveView ? text("归档资料", "Archived material") : localMode ? localizeUiText("本机资料库") : localizeUiText("云端资料库")}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-[#526B5D]">
              <span>{localMode ? localizeUiText("资料和记录保存在当前浏览器，清除网站数据会丢失。") : localizeUiText("当前使用账号资料，本机原件仍然保留。")}</span>
              {isCloudUser(cloudUser)
                ? <button type="button" disabled={copyingLocal} onClick={onSwitchStorage} className="underline">{localMode ? localizeUiText("切换到云端资料") : localizeUiText("查看本机资料")}</button>
                : <button type="button" onClick={onLogin} className="underline">{localizeUiText("登录后可同步云端")}</button>}
              {isCloudUser(cloudUser) && <button type="button" disabled={copyingLocal} onClick={() => void copyLocalToCloud()} className="underline">{copyingLocal ? localizeUiText("正在同步…") : localizeUiText("复制本机资料到账号")}</button>}
            </div>
            {localCopyMessage && <p role="status" className="mt-2 text-sm">{localCopyMessage}</p>}
            {activeFolder ? (
              <nav className="library-folder-breadcrumb" aria-label={localizeUiText("文件夹路径")}>
                <button type="button" onClick={() => openLibraryFolder('all')}>{archiveView ? text('归档目录', 'Archive') : localizeUiText("全部资料")}</button>
                {activeFolderPath.map((folder, index) => (
                  <React.Fragment key={folder.id}>
                    <ChevronRight size={12} />
                    {index === activeFolderPath.length - 1
                      ? <span aria-current="page">{folder.customTitle || folder.fileName}</span>
                      : <button type="button" onClick={() => openLibraryFolder(folder.id)}>{folder.customTitle || folder.fileName}</button>}
                  </React.Fragment>
                ))}
              </nav>
            ) : <p className="text-sm text-slate-500 mt-1">{currentFileName ? text(`上次打开：${currentFileName}`, `Last opened: ${currentFileName}`) : localizeUiText("选一份资料进去，学习页会接住你。")}</p>}
          </div>
          <div className="flex flex-col sm:flex-row gap-2 md:items-center">
            <button type="button" onClick={() => user ? setBatchHandoutOpen(true) : onLogin()} disabled={isLibraryUploading || loadingSessions} className="inline-flex items-center justify-center gap-2 rounded-md border border-[#B7C7BC] bg-white px-3 py-2 text-sm font-semibold text-[#294B3B]"><Sparkles size={16}/>{text('批量生成讲解', 'Batch explanations')}</button>
            {!archiveView && <>
            <button
              type="button"
              onClick={() => (user ? setCanvasImportOpen(true) : onLogin())}
              disabled={isLibraryUploading}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-[#B7C7BC] bg-[#E4EBE5] px-3 py-2 text-sm font-semibold text-[#294B3B] transition-colors hover:border-[#789583] hover:bg-[#DCE6DE] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GraduationCap className="h-4 w-4" />
              <span>Canvas</span>
            </button>
            <label className={`inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-bold cursor-pointer hover:bg-slate-700 transition-colors ${!user || isLibraryUploading ? 'opacity-50 cursor-not-allowed' : ''}`}>
              {isLibraryUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
              <span>{isLibraryUploading ? localizeUiText("上传中") : text(`上传到${uploadTargetName}`, `Upload to ${uploadTargetName}`)}</span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                multiple
                className="hidden"
                disabled={!user || isLibraryUploading}
                onChange={handleLibraryBatchUpload}
              />
            </label>
            </>}
            <div className="relative md:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Open"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:border-slate-400"
              />
            </div>
          </div>
        </div>

        {archiveView && <p className="mb-4 text-sm text-[#6C796C]">{text('资料和学习记录都保留。恢复夹内资料时，会一并恢复所属的归档文件夹；单独归档的其他资料仍留在归档里。', 'Material and history are kept. Restoring an item inside an archived folder also restores its archived parent folders. Other individually archived items stay archived.')}</p>}
        {archive.notice && <div className="library-archive-notice" role="status"><span>{archive.notice}</span>{archive.canUndo && <button disabled={archive.busy} onClick={() => void archive.undoLast()}>{text('撤销', 'Undo')}</button>}<button onClick={archive.dismiss}>{text('关闭', 'Dismiss')}</button></div>}
        {user && <LibraryBulkActions key={user.uid} active={librarySelecting} files={librarySelectedFiles} folders={activeFolders} total={visibleFiles.length + libraryFolders.length}
          archived={archiveView} onArchive={() => changeArchive(librarySelectedFiles.map(item => item.id), !archiveView)}
          disabled={archive.busy || loadingSessions || openingSessionId !== null || editingFileId !== null || movingFileId !== null || creatingFolder || deletingFolder || renamingFolderId !== null || isLibraryUploading}
          onToggle={() => { setLibrarySelecting(value => !value); setLibrarySelectedIds([]); }}
          onSelectAll={() => setLibrarySelectedIds([...visibleFiles, ...libraryFolders].map(file => file.id))} onClear={() => setLibrarySelectedIds([])} onApply={handleBulkLibraryFiles} />}
        {libraryMoveNotice && <div className="library-move-notice" role="status">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{libraryMoveNotice.message}</span>
          <button type="button" className="library-move-view" onClick={() => { setActiveFolderId(libraryMoveNotice.parentId ?? 'all'); setSearch(''); }}>
            {libraryMoveNotice.parentId ? text('查看文件夹', 'View folder') : text('查看全部资料', 'View all materials')}
          </button>
          <button type="button" aria-label={text('关闭移动提示', 'Dismiss move notification')} onClick={() => setLibraryMoveNotice(null)}><X className="h-4 w-4" /></button>
        </div>}

        {libraryUploadStatus && (
          <div className="mb-4 rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black text-slate-800">
                  {uploadCompleted ? localizeUiText("上传完成") : text(`正在上传 ${libraryUploadStatus.completed}/${libraryUploadStatus.total}`, `Uploading ${libraryUploadStatus.completed}/${libraryUploadStatus.total}`)}
                </p>
                <p className="mt-1 text-xs text-slate-500 truncate">
                  {uploadCompleted
                    ? text(`已放入${libraryUploadStatus.targetName || uploadTargetName}${libraryUploadStatus.failures.length ? `，${libraryUploadStatus.failures.length} 个失败` : ''}`, `Saved to ${libraryUploadStatus.targetName || uploadTargetName}${libraryUploadStatus.failures.length ? `; ${libraryUploadStatus.failures.length} failed` : ''}`)
                    : libraryUploadStatus.currentName}
                </p>
                {libraryUploadStatus.failures.length > 0 && (
                  <p className="mt-2 text-xs font-bold text-rose-600">{localizeUiText(" 失败：")}{libraryUploadStatus.failures.join('、')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLibraryUploadStatus(null)}
                className="p-1 rounded-md text-slate-400 hover:bg-white hover:text-slate-700"
                aria-label={localizeUiText("关闭上传状态")}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {user && activeFolder && !loadingSessions && (
          <>
            <div className="library-folder-location-bar">
              <button type="button" onClick={() => openLibraryFolder(archiveView && !libraryFolders.some(folder => folder.id === activeFolder.parentId) ? 'all' : activeFolder.parentId ?? 'all')}>
                <ChevronLeft size={15} />{activeFolder.parentId ? localizeUiText("返回上级文件夹") : localizeUiText("返回全部资料")}
              </button>
              <div className="flex items-center gap-5">
                <button type="button" onClick={() => handleRenameFolder(activeFolder)}
                  disabled={creatingFolder || deletingFolder || renamingFolderId !== null || movingFileId !== null}>
                  {renamingFolderId === activeFolder.id ? <Loader2 size={15} className="animate-spin" /> : <PencilLine size={15} />}
                  {renamingFolderId === activeFolder.id ? localizeUiText("重命名中") : localizeUiText("重命名")}
                </button>
                <LibraryArchiveAction name={activeFolder.customTitle || activeFolder.fileName} archived={archiveView} disabled={archive.busy} onChange={() => changeArchive([activeFolder.id], !archiveView)} />
                {!archiveView && <button type="button" onClick={handleCreateFolder} disabled={creatingFolder || deletingFolder || renamingFolderId !== null}>
                  {creatingFolder ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}{localizeUiText("新建子文件夹 ")}</button>}
              </div>
            </div>
          </>
        )}
            {visibleSubfolders.length > 0 && (
              <div className="library-subfolders">
                {visibleSubfolders.map(folder => {
                  const childCount = libraryFolders.filter(item => item.parentId === folder.id).length;
                  return (
                    <div key={folder.id} className="library-archive-folder">
                    <button type="button" className={`library-subfolder-card${librarySelecting && librarySelectedIds.includes(folder.id) ? ' is-selected' : ''}`} disabled={archive.busy}
                      aria-pressed={librarySelecting ? librarySelectedIds.includes(folder.id) : undefined} onClick={() => librarySelecting ? toggleLibraryFile(folder.id) : openLibraryFolder(folder.id)}>
                      <Folder size={26} />
                      <span><strong>{folder.customTitle || folder.fileName}</strong>
                        <small>{folderFileTotals[folder.id] ?? 0}{localizeUiText(" 份 PDF")}{childCount > 0 ? text(` · ${childCount} 个子文件夹`, ` · ${childCount} subfolders`) : ''}</small></span>
                      {librarySelecting && librarySelectedIds.includes(folder.id) ? <Check size={16}/> : <ChevronRight size={16} />}
                    </button>
                    {!librarySelecting && <LibraryArchiveAction name={folder.customTitle || folder.fileName} archived={archiveView} disabled={archive.busy} onChange={() => changeArchive([folder.id], !archiveView)} />}
                    </div>
                  );
                })}
              </div>
            )}

        {!user ? (
          <div className="min-h-[320px] bg-white border border-slate-200 rounded-lg flex flex-col items-center justify-center text-center p-8">
            <CloudOff className="w-10 h-10 text-slate-300 mb-4" />
            <p className="text-lg font-black text-slate-800">{localizeUiText("登录后查看云端资料")}</p>
            <button
              type="button"
              onClick={onLogin}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-bold hover:bg-slate-700"
            >
              <LogIn className="w-4 h-4" />{localizeUiText(" 登录 ")}</button>
          </div>
        ) : loadingSessions ? (
          <div className="min-h-[320px] flex items-center justify-center text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin" />
          </div>
        ) : visibleFiles.length === 0 && visibleSubfolders.length === 0 ? (
          <div className="min-h-[320px] bg-white border border-slate-200 rounded-lg flex flex-col items-center justify-center text-center p-8">
            <FileText className="w-10 h-10 text-slate-300 mb-4" />
            <p className="text-lg font-black text-slate-800">{search.trim() ? localizeUiText("没有找到匹配的资料或文件夹") : localizeUiText("这里还没有资料")}</p>
            {activeFolder && !search.trim() && <p className="mt-2 text-sm text-slate-500">{localizeUiText("可以新建子文件夹、上传 PDF，或从其他文件夹移入资料。")}</p>}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5">
            {visibleFiles.map((session, index) => (
              <div key={session.id} className={`library-card-shell${librarySelecting ? ' is-selecting' : ''}${librarySelecting && librarySelectedIds.includes(session.id) ? ' is-selected' : ''}`}>
              <button
                type="button"
                onClick={() => librarySelecting ? toggleLibraryFile(session.id) : handleOpenSession(session)}
                aria-pressed={librarySelecting ? librarySelectedIds.includes(session.id) : undefined}
                aria-label={librarySelecting ? text(`选择资料 ${session.customTitle || session.fileName}`, `Select ${session.customTitle || session.fileName}`) : undefined}
                disabled={openingSessionId !== null || movingFileId === session.id || editingFileId !== null}
                className="craft-library-card group text-left border rounded-lg overflow-hidden disabled:cursor-wait disabled:opacity-80"
              >
                {librarySelecting && <span className="library-selection-check" aria-hidden="true">{librarySelectedIds.includes(session.id) && <Check size={19} />}</span>}
                <div className="h-44 bg-[#f7faf9] border-b border-slate-100 p-5 overflow-hidden relative">
                  {coverPreviews[session.id] ? (
                    <img
                      src={coverPreviews[session.id]}
                      alt=""
                      className="h-full w-full object-contain rounded-md border border-slate-200 bg-white shadow-sm"
                    />
                  ) : coverPreviews[session.id] === '' ? (
                    <div className="h-full rounded-md border border-slate-200 bg-white shadow-sm p-4 flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        <span className={`w-3 h-3 rounded-sm ${index % 3 === 0 ? 'bg-rose-400' : index % 3 === 1 ? 'bg-emerald-400' : 'bg-sky-400'}`} />
                        <span className="h-2 rounded-full bg-slate-200 flex-1" />
                      </div>
                      <div className="grid grid-cols-2 gap-2 flex-1">
                        <span className="rounded-md bg-slate-100" />
                        <span className="rounded-md bg-amber-100" />
                        <span className="rounded-md bg-emerald-100" />
                        <span className="rounded-md bg-sky-100" />
                      </div>
                      <span className="h-2 rounded-full bg-slate-200 w-2/3" />
                    </div>
                  ) : (
                    <div className="h-full rounded-md border border-slate-200 bg-white shadow-sm p-4 animate-pulse">
                      <div className="h-3 rounded-full bg-slate-200 w-full" />
                      <div className="mt-7 grid grid-cols-2 gap-3">
                        <div className="h-10 rounded-md bg-slate-100" />
                        <div className="h-10 rounded-md bg-slate-100" />
                        <div className="h-10 rounded-md bg-slate-100" />
                        <div className="h-10 rounded-md bg-slate-100" />
                      </div>
                    </div>
                  )}
                  {openingSessionId === session.id && (
                    <div className="absolute inset-0 bg-white/70 backdrop-blur-[1px] flex items-center justify-center">
                      <Loader2 className="w-7 h-7 animate-spin text-slate-800" />
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-black text-slate-900 line-clamp-2">
                      {session.customTitle || session.fileName}
                    </h3>
                    {openingSessionId === session.id ? (
                      <Loader2 className="w-4 h-4 text-slate-500 animate-spin shrink-0 mt-1" />
                    ) : (
                      <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-800 shrink-0 mt-1" />
                    )}
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{formatDate(session.createdAt, language)}</p>
                </div>
              </button>
              {!librarySelecting && onMistakes && <button type="button" className="pq-launch absolute right-3 bottom-2" onClick={()=>onMistakes(session.id)}>{text('本讲错题','Mistakes')} · {mistakeCount(session.id)}</button>}
              {!librarySelecting && <LibraryFileActions file={session} folders={activeFolders} archived={archiveView} onArchive={(id, value) => changeArchive([id], value)} inFolder={activeFolderId !== 'all'}
                disabled={archive.busy || openingSessionId !== null || movingFileId !== null || deletingFolder || renamingFolderId !== null || editingFileId !== null || creatingFolder}
                onMove={handleMoveLibraryFile} onRename={(id, name) => handleEditLibraryFile(id, name)} onDelete={id => handleEditLibraryFile(id)} />}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
    );
  };

  const renderJointReview = () => {
    const selectedCount = Object.values(jointReviewSelectedIds).filter(Boolean).length;
    const isGeneratingSelected = !!selectedJointReviewPack && generatingJointReviewPackId === selectedJointReviewPack.id;
    const sortedPackMaterials = selectedJointReviewPack
      ? [...selectedJointReviewPack.materials].sort((a, b) => a.sortIndex - b.sortIndex)
      : [];
    const guideMessages = selectedJointReviewPack?.guideMessages ?? [];
    const isGuideLoading = !!selectedJointReviewPack && jointReviewGuideLoadingPackId === selectedJointReviewPack.id;
    const isExamGenerating = !!selectedJointReviewPack && generatingJointReviewExamPackId === selectedJointReviewPack.id;

    return (
      <div className="space-y-6">
        <section className="rounded-lg border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-5 md:p-6">
          <p className="text-xs font-black uppercase text-indigo-600">Joint Review</p>
          <h2 className="mt-2 text-2xl font-black text-slate-900">{localizeUiText("课次复习包")}</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">{localizeUiText(" 把 lecture slides 和课前 paper / article / textbook 放在一起，让 AI 先整理它们的关系，再告诉你怎么搭配复习。 ")}</p>
        </section>

        {jointReviewError && (
          <div className="rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-600">
            {jointReviewError}
          </div>
        )}

        <div className="grid grid-cols-1 2xl:grid-cols-[420px_minmax(0,1fr)] gap-6 items-start">
          <aside className="space-y-4">
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <h3 className="text-lg font-black text-slate-900">{localizeUiText("创建一个课次")}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-500">{localizeUiText(" 先选已有云端 PDF，至少一份标成 Lecture。 ")}</p>

              <input
                value={jointReviewTitle}
                onChange={(event) => setJointReviewTitle(event.target.value)}
                disabled={!user}
                placeholder={localizeUiText("例如 Lecture 10 Emotion")}
                className="mt-4 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-800 outline-none focus:border-slate-400 disabled:bg-slate-50"
              />

              {!user ? (
                <button
                  type="button"
                  onClick={onLogin}
                  className="mt-4 w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-black text-white"
                >{localizeUiText(" 登录后创建 ")}</button>
              ) : activeFiles.length === 0 ? (
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">{localizeUiText(" 资料库里还没有云端 PDF。先上传一些 lecture 和 reading。 ")}</div>
              ) : (
                <>
                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="mb-2 flex items-center justify-between gap-2 px-1">
                      <span className="text-xs font-black text-slate-400">{localizeUiText("选择范围")}</span>
                      <span className="text-xs font-bold text-slate-400">{localizeUiText("已选 ")}{selectedCount}</span>
                    </div>
                    <div className="max-h-40 space-y-1 overflow-y-auto pr-1 custom-scrollbar">
                      <button
                        type="button"
                        onClick={() => setJointReviewFolderId('all')}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-black transition-colors ${
                          jointReviewFolderId === 'all' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <LayoutGrid className="h-4 w-4 shrink-0" />
                          <span className="truncate">{localizeUiText("全部资料")}</span>
                        </span>
                        <span className="text-xs opacity-70">{activeFiles.length}</span>
                      </button>
                      {activeFolders.map((folder) => {
                        const active = jointReviewFolderId === folder.id;
                        return (
                          <button
                            key={folder.id}
                            type="button"
                            onClick={() => setJointReviewFolderId(folder.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-black transition-colors ${
                              active ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <Folder className="h-4 w-4 shrink-0" />
                              <span className="truncate" title={getFolderPath(folder.id, folders).map(item => item.customTitle || item.fileName).join(' / ')}>
                                {getFolderPath(folder.id, folders).map(item => item.customTitle || item.fileName).join(' / ')}
                              </span>
                            </span>
                            <span className="text-xs opacity-70">{folderFileTotals[folder.id] ?? 0}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <p className="mt-3 text-xs font-bold text-slate-400">
                    {jointReviewActiveFolder ? text(`当前文件夹：${getFolderPath(jointReviewActiveFolder.id, folders).map(folder => folder.customTitle || folder.fileName).join(' / ')}（含子文件夹）`, `Current folder: ${getFolderPath(jointReviewActiveFolder.id, folders).map(folder => folder.customTitle || folder.fileName).join(' / ')} (including subfolders)`) : localizeUiText("当前显示：全部资料")}
                  </p>

                  <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1 custom-scrollbar">
                    {jointReviewVisibleFiles.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-sm font-bold text-slate-400">{localizeUiText(" 这个文件夹里还没有 PDF。 ")}</div>
                    ) : (
                      jointReviewVisibleFiles.map((session) => {
                        const checked = !!jointReviewSelectedIds[session.id];
                        const role = jointReviewRoles[session.id] ?? 'reading';
                        return (
                          <div
                            key={session.id}
                            className={`rounded-lg border p-3 transition-colors ${
                              checked ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white'
                            }`}
                          >
                            <label className="flex cursor-pointer items-start gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleJointReviewMaterial(session)}
                                className="mt-1 h-4 w-4 rounded border-slate-300"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-black text-slate-800">
                                  {session.customTitle || session.fileName}
                                </span>
                                <span className="mt-1 block text-xs text-slate-400">{formatDate(session.createdAt, language)}</span>
                              </span>
                            </label>
                            {checked && (
                              <select
                                value={role}
                                onChange={(event) => setJointReviewMaterialRole(session.id, event.target.value as JointReviewMaterialRole)}
                                className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-slate-400"
                              >
                                {JOINT_REVIEW_ROLE_OPTIONS.map((option) => (
                                  <option key={option.value} value={option.value}>{option.label}</option>
                                ))}
                              </select>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleCreateJointReviewPack}
                    disabled={creatingJointReviewPack || selectedCount < 2}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-black text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {creatingJointReviewPack ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{localizeUiText(" 创建复习包 ")}</button>
                </>
              )}
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-lg font-black text-slate-900">{localizeUiText("已有复习包")}</h3>
                {loadingJointReviewPacks && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
              </div>
              {jointReviewPacks.length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">{localizeUiText("还没有课次复习包。")}</p>
              ) : (
                <div className="space-y-2">
                  {jointReviewPacks.map((pack) => {
                    const active = selectedJointReviewPack?.id === pack.id;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => setSelectedJointReviewPackId(pack.id)}
                        className={`w-full rounded-lg border px-3 py-3 text-left transition-colors ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        <span className="block truncate text-sm font-black">{pack.title}</span>
                        <span className={`mt-1 block text-xs ${active ? 'text-white/60' : 'text-slate-400'}`}>
                          {pack.materials.length}{localizeUiText(" 份材料 · ")}{pack.generatedAt ? localizeUiText("已生成说明") : localizeUiText("未生成")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </aside>

          <section className="min-h-[680px] rounded-lg border border-slate-200 bg-white">
            {!selectedJointReviewPack ? (
              <div className="flex min-h-[680px] flex-col items-center justify-center p-8 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50">
                  <BookOpen className="h-8 w-8 text-slate-300" />
                </div>
                <p className="mt-5 text-lg font-black text-slate-800">{localizeUiText("先创建一个课次复习包")}</p>
                <p className="mt-2 max-w-md text-sm leading-7 text-slate-500">{localizeUiText(" 选 lecture 和 readings，AI 会先帮你整理它们之间的关系。 ")}</p>
              </div>
            ) : (
              <div className="flex min-h-[680px] flex-col">
                <div className="border-b border-slate-100 p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <p className="text-xs font-black uppercase text-indigo-600">{localizeUiText("课次复习包")}</p>
                      <h3 className="mt-1 text-2xl font-black text-slate-900">{selectedJointReviewPack.title}</h3>
                      <p className="mt-1 text-sm text-slate-500">
                        {selectedJointReviewPack.generatedAt
                          ? text(`上次生成：${new Date(selectedJointReviewPack.generatedAt).toLocaleString(language, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`, `Last generated: ${new Date(selectedJointReviewPack.generatedAt).toLocaleString(language, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`)
                          : localizeUiText("还没有生成联合复习说明")}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleGenerateJointReview(selectedJointReviewPack)}
                        disabled={!!generatingJointReviewPackId}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-black text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isGeneratingSelected ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                        {selectedJointReviewPack.summaryMarkdown ? localizeUiText("重新生成说明") : localizeUiText("生成联合复习说明")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteJointReviewPack(selectedJointReviewPack)}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm font-black text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" />{localizeUiText(" 删除 ")}</button>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {sortedPackMaterials.map((material) => (
                      <div key={`${material.cloudSessionId}-${material.sortIndex}`} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <span className="rounded-full bg-white px-2 py-1 text-[11px] font-black text-indigo-700">
                          {getJointReviewRoleLabel(material.role)}
                        </span>
                        <p className="mt-2 line-clamp-2 text-sm font-black text-slate-800">{material.fileName}</p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2 rounded-lg bg-slate-50 p-1">
                    {[
                      { id: 'briefing' as const, label: localizeUiText("复习说明"), icon: FileText },
                      { id: 'guide' as const, label: localizeUiText("联合领读"), icon: MessageCircle },
                      { id: 'exam' as const, label: localizeUiText("考试整合"), icon: Check },
                    ].map((tab) => {
                      const active = jointReviewDetailMode === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setJointReviewDetailMode(tab.id)}
                          className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-black transition-colors ${
                            active ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <tab.icon className="h-4 w-4" />
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto bg-slate-50/40 p-5 md:p-6">
                  {jointReviewDetailMode === 'guide' ? (
                    <div className="mx-auto flex min-h-[500px] max-w-4xl flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
                      <div className="border-b border-slate-100 p-4">
                        <p className="text-sm font-black text-slate-900">{localizeUiText("联合领读")}</p>
                        <p className="mt-1 text-xs leading-6 text-slate-500">{localizeUiText(" 以 lecture 为主线；需要证据、背景或出处时，再把 reading / article / textbook 拉进来。 ")}</p>
                      </div>

                      <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50/50 p-4 custom-scrollbar">
                        {guideMessages.length === 0 && !isGuideLoading ? (
                          <div className="flex min-h-[320px] flex-col items-center justify-center text-center">
                            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-indigo-100 bg-indigo-50">
                              <MessageCircle className="h-8 w-8 text-indigo-300" />
                            </div>
                            <p className="mt-5 text-lg font-black text-slate-800">{localizeUiText("从 lecture 主线开始")}</p>
                            <p className="mt-2 max-w-md text-sm leading-7 text-slate-500">{localizeUiText(" AI 会一小段一小段带你复习；遇到需要课前阅读支撑的地方，会顺手接上。 ")}</p>
                          </div>
                        ) : (
                          guideMessages.map((msg, index) => (
                            <div key={`${msg.timestamp}-${index}`} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`max-w-[86%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                                  msg.role === 'user'
                                    ? 'rounded-tr-none bg-indigo-600 text-white'
                                    : 'rounded-tl-none border border-slate-200 bg-white text-slate-700'
                                }`}
                              >
                                {msg.role === 'model' ? (
                                  <ReactMarkdown userRequest={previousLearnerRequest(guideMessages, index)}
                                    components={{
                                      p: ({ node, ...props }) => <p className="my-2 leading-7" {...props} />,
                                      ul: ({ node, ...props }) => <ul className="my-2 list-disc space-y-1 pl-5 leading-7" {...props} />,
                                      ol: ({ node, ...props }) => <ol className="my-2 list-decimal space-y-1 pl-5 leading-7" {...props} />,
                                      strong: ({ node, ...props }) => <strong className="font-black text-indigo-800" {...props} />,
                                      h2: ({ node, ...props }) => <h2 className="mb-2 mt-4 text-base font-black text-slate-900" {...props} />,
                                      h3: ({ node, ...props }) => <h3 className="mb-2 mt-3 text-sm font-black text-slate-900" {...props} />,
                                    }}
                                  >
                                    {msg.text}
                                  </ReactMarkdown>
                                ) : (
                                  <p className="whitespace-pre-wrap leading-7">{msg.text}</p>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                        {isGuideLoading && (
                          <div className="flex justify-start">
                            <div className="flex items-center gap-3 rounded-2xl rounded-tl-none border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-500 shadow-sm">
                              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />{localizeUiText(" 正在把 lecture 和 readings 接起来... ")}</div>
                          </div>
                        )}
                      </div>

                      <div className="border-t border-slate-100 bg-white p-4">
                        <div className="mb-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleSendJointReviewGuide(selectedJointReviewPack, guideMessages.length === 0 ? localizeUiText("请开始联合领读。先用 lecture 主线讲第一小段，必要时调用 readings 支撑。") : localizeUiText("继续下一小段。"))}
                            disabled={isGuideLoading}
                            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-black text-white hover:bg-slate-700 disabled:opacity-40"
                          >
                            {guideMessages.length === 0 ? localizeUiText("开始联合领读") : localizeUiText("继续下一小段")}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendJointReviewGuide(selectedJointReviewPack, localizeUiText("这一段先只按 lecture 主线讲，不要展开 reading。"))}
                            disabled={isGuideLoading}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-black text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >{localizeUiText(" 只讲 lecture ")}</button>
                          <button
                            type="button"
                            onClick={() => handleSendJointReviewGuide(selectedJointReviewPack, localizeUiText("把刚才这一点背后的 reading / article 证据补一下。"))}
                            disabled={isGuideLoading || guideMessages.length === 0}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-black text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >{localizeUiText(" 补 reading 证据 ")}</button>
                        </div>
                        <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 focus-within:border-slate-400">
                          <textarea
                            value={jointReviewGuideInput}
                            onChange={(event) => setJointReviewGuideInput(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' && !event.shiftKey) {
                                event.preventDefault();
                                handleSendJointReviewGuide(selectedJointReviewPack, jointReviewGuideInput);
                              }
                            }}
                            disabled={isGuideLoading}
                            placeholder={localizeUiText("问联合领读 AI：这页 lecture 对应哪篇 reading？")}
                            rows={1}
                            className="min-h-[40px] flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm text-slate-700 outline-none placeholder:text-slate-400 disabled:opacity-50"
                          />
                          <button
                            type="button"
                            onClick={() => handleSendJointReviewGuide(selectedJointReviewPack, jointReviewGuideInput)}
                            disabled={isGuideLoading || !jointReviewGuideInput.trim()}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
                            aria-label={localizeUiText("发送")}
                          >
                            <Send className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : jointReviewDetailMode === 'exam' ? (
                    <div className="mx-auto max-w-4xl space-y-4">
                      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                          <div>
                            <p className="text-sm font-black text-slate-900">{localizeUiText("考试整合")}</p>
                            <p className="mt-1 max-w-2xl text-xs leading-6 text-slate-500">{localizeUiText(" 把 lecture 主线和 readings 的证据整理成考前版本：最小答案、加分 evidence、易混点和自测题。 ")}</p>
                            {selectedJointReviewPack.examPrepGeneratedAt && (
                              <p className="mt-2 text-xs font-bold text-slate-400">{localizeUiText(" 上次生成：")}{new Date(selectedJointReviewPack.examPrepGeneratedAt).toLocaleString(language, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleGenerateJointReviewExamPrep(selectedJointReviewPack)}
                            disabled={isExamGenerating || !!generatingJointReviewPackId}
                            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-black text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isExamGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            {selectedJointReviewPack.examPrepMarkdown ? localizeUiText("重新生成考试整合") : localizeUiText("生成考试整合")}
                          </button>
                        </div>
                      </section>

                      {isExamGenerating ? (
                        <div className="flex min-h-[420px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white text-center shadow-sm">
                          <Loader2 className="h-9 w-9 animate-spin text-emerald-500" />
                          <p className="mt-4 text-lg font-black text-slate-800">{localizeUiText("正在整理考前版本")}</p>
                          <p className="mt-2 max-w-md text-sm leading-7 text-slate-500">{localizeUiText(" 我会区分 lecture 的最小答案和 readings 的加分证据，再整理可能题型和易混点。 ")}</p>
                        </div>
                      ) : selectedJointReviewPack.examPrepMarkdown ? (
                        <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm md:p-7">
                          <ReactMarkdown
                            components={{
                              h1: ({ node, ...props }) => <h1 className="mb-5 text-2xl font-black text-slate-950" {...props} />,
                              h2: ({ node, ...props }) => <h2 className="mb-3 mt-7 text-lg font-black text-slate-900" {...props} />,
                              h3: ({ node, ...props }) => <h3 className="mb-2 mt-5 text-base font-black text-slate-800" {...props} />,
                              p: ({ node, ...props }) => <p className="my-3 text-sm leading-7 text-slate-700" {...props} />,
                              ul: ({ node, ...props }) => <ul className="my-3 list-disc space-y-2 pl-5 text-sm leading-7 text-slate-700" {...props} />,
                              ol: ({ node, ...props }) => <ol className="my-3 list-decimal space-y-2 pl-5 text-sm leading-7 text-slate-700" {...props} />,
                              table: ({ node, ...props }) => <table className="my-5 w-full border-collapse text-left text-sm" {...props} />,
                              th: ({ node, ...props }) => <th className="border border-slate-200 bg-slate-50 px-3 py-2 font-black text-slate-700" {...props} />,
                              td: ({ node, ...props }) => <td className="border border-slate-200 px-3 py-2 align-top text-slate-700" {...props} />,
                              strong: ({ node, ...props }) => <strong className="font-black text-emerald-800" {...props} />,
                            }}
                          >
                            {selectedJointReviewPack.examPrepMarkdown}
                          </ReactMarkdown>
                        </article>
                      ) : (
                        <div className="flex min-h-[420px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white text-center shadow-sm">
                          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50">
                            <Check className="h-8 w-8 text-emerald-300" />
                          </div>
                          <p className="mt-5 text-lg font-black text-slate-800">{localizeUiText("还没生成考试整合")}</p>
                          <p className="mt-2 max-w-md text-sm leading-7 text-slate-500">{localizeUiText(" 点上方按钮后，AI 会把这组材料整理成可以直接考前看的答题版本。 ")}</p>
                        </div>
                      )}
                    </div>
                  ) : isGeneratingSelected ? (
                    <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                      <Loader2 className="h-9 w-9 animate-spin text-indigo-500" />
                      <p className="mt-4 text-lg font-black text-slate-800">{localizeUiText("正在整理材料关系")}</p>
                      <p className="mt-2 max-w-md text-sm leading-7 text-slate-500">{localizeUiText(" 我会先看 lecture 和 readings 的角色，再生成主线、对应关系、复习优先级和考试用法。 ")}</p>
                    </div>
                  ) : selectedJointReviewPack.summaryMarkdown ? (
                    <article className="mx-auto max-w-4xl rounded-lg border border-slate-200 bg-white p-5 md:p-7 shadow-sm">
                      <ReactMarkdown
                        components={{
                          h1: ({ node, ...props }) => <h1 className="mb-5 text-2xl font-black text-slate-950" {...props} />,
                          h2: ({ node, ...props }) => <h2 className="mb-3 mt-7 text-lg font-black text-slate-900" {...props} />,
                          h3: ({ node, ...props }) => <h3 className="mb-2 mt-5 text-base font-black text-slate-800" {...props} />,
                          p: ({ node, ...props }) => <p className="my-3 text-sm leading-7 text-slate-700" {...props} />,
                          ul: ({ node, ...props }) => <ul className="my-3 list-disc space-y-2 pl-5 text-sm leading-7 text-slate-700" {...props} />,
                          ol: ({ node, ...props }) => <ol className="my-3 list-decimal space-y-2 pl-5 text-sm leading-7 text-slate-700" {...props} />,
                          strong: ({ node, ...props }) => <strong className="font-black text-indigo-800" {...props} />,
                        }}
                      >
                        {selectedJointReviewPack.summaryMarkdown}
                      </ReactMarkdown>
                    </article>
                  ) : (
                    <div className="flex min-h-[420px] flex-col items-center justify-center text-center">
                      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-white">
                        <FileText className="h-8 w-8 text-slate-300" />
                      </div>
                      <p className="mt-5 text-lg font-black text-slate-800">{localizeUiText("还没生成说明")}</p>
                      <p className="mt-2 max-w-md text-sm leading-7 text-slate-500">{localizeUiText(" 点上方按钮后，AI 会回答：这些 reading 和 lecture 到底怎么一起复习。 ")}</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    );
  };

  const renderPersonalCalendar = () => {
    const firstDay = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1).getDay();
    const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();

    return (
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-5">
            <button
              type="button"
              onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))}
              className="p-2 rounded-lg hover:bg-slate-100"
              aria-label={localizeUiText("上个月")}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-xl font-black text-slate-900">
              {currentDate.toLocaleDateString(language, { year: 'numeric', month: 'long' })}
            </h2>
            <button
              type="button"
              onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))}
              className="p-2 rounded-lg hover:bg-slate-100"
              aria-label={localizeUiText("下个月")}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-2 text-center">
            {(language === 'en'
              ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
              : ['日', '一', '二', '三', '四', '五', '六']).map((day) => (
              <div key={day} className="text-xs font-bold text-slate-400 py-2">
                {day}
              </div>
            ))}
            {Array.from({ length: firstDay }).map((_, index) => (
              <div key={`blank-${index}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, index) => {
              const day = index + 1;
              const dateStr = toLocalDateString(new Date(currentDate.getFullYear(), currentDate.getMonth(), day));
              const selected = selectedDateStr === dateStr;
              const hasEvent = events.some((event) => event.dateStr === dateStr);
              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setSelectedDateStr(dateStr)}
                  className={`h-14 rounded-lg border text-sm font-bold transition-colors relative ${
                    selected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {day}
                  {hasEvent && <span className={`absolute bottom-2 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full ${selected ? 'bg-white' : 'bg-emerald-500'}`} />}
                </button>
              );
            })}
          </div>
        </section>

        <aside className="bg-white border border-slate-200 rounded-lg p-5 min-h-[360px]">
          <h3 className="text-lg font-black text-slate-900">{selectedDateStr}</h3>
          <div className="mt-4 flex gap-2">
            <input
              value={newEventTitle}
              onChange={(event) => setNewEventTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addEvent();
              }}
              disabled={!user}
              placeholder={user ? text('新的日程', 'New event') : text('请先登录', 'Sign in first')}
              className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-200 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
            />
            <button
              type="button"
              onClick={addEvent}
              disabled={!user || !newEventTitle.trim()}
              className="p-2 rounded-lg bg-slate-900 text-white disabled:opacity-30"
              aria-label={localizeUiText("新增日程")}
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-5 space-y-3">
            {loadingCalendar ? (
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            ) : selectedEvents.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">{localizeUiText("没有日程")}</p>
            ) : (
              selectedEvents.map((event) => (
                <div key={event.id} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
                  <span className="mt-1 w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-slate-800">{event.title}</p>
                    <p className="text-xs text-slate-400 mt-1">{[event.startTime, event.endTime].filter(Boolean).join(' - ') || text('时间待定', 'Time to be set')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeEvent(event.id)}
                    className="p-1 rounded-md text-slate-300 hover:text-rose-500 hover:bg-rose-50"
                    aria-label={localizeUiText("删除日程")}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    );
  };

  const renderCalendar = () => (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" aria-label={localizeUiText("课程和个人日历视图")}>
        <button type="button" aria-pressed={calendarView === 'local'} onClick={() => setCalendarView('local')} className="px-4 py-2 rounded-lg border text-sm font-bold">{localizeUiText("本地大纲周报")}</button>
        <button type="button" aria-pressed={calendarView === 'brief'} onClick={() => setCalendarView('brief')}
          className={`px-4 py-2 rounded-lg border text-sm font-bold ${calendarView === 'brief' ? 'bg-[#315c4a] border-[#315c4a] text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
          {text('本周课程', 'Course brief')}
        </button>
        <button type="button" aria-pressed={calendarView === 'personal'} onClick={() => setCalendarView('personal')}
          className={`px-4 py-2 rounded-lg border text-sm font-bold ${calendarView === 'personal' ? 'bg-[#315c4a] border-[#315c4a] text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
          {text('我的日历', 'My calendar')}
        </button>
      </div>
      {calendarView === 'local' ? <LocalSyllabusBrief key={user?.uid || 'local'} ownerId={user?.uid || 'local'} /> : calendarView === 'brief' ? <CanvasWeeklyBrief key={user?.uid || 'local'} ownerId={user?.uid || 'local'}
        onImport={user ? handleCanvasImport : undefined} onReportChange={setVerifiedCourseBrief} /> : renderPersonalCalendar()}
    </div>
  );

  const renderMemo = () => (
    <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] gap-6">
      <section className="bg-white border border-slate-200 rounded-lg p-5 h-fit">
        <h2 className="text-xl font-black text-slate-900">{localizeUiText("便签")}</h2>
        <textarea
          value={memoInput}
          onChange={(event) => setMemoInput(event.target.value)}
          disabled={!user}
          placeholder={user ? localizeUiText("写一条便签") : localizeUiText("请先登录")}
          className="mt-4 w-full h-40 rounded-lg border border-slate-200 p-3 text-sm outline-none resize-none focus:border-slate-400 disabled:bg-slate-50"
        />
        <button
          type="button"
          onClick={addMemoItem}
          disabled={!user || !memoInput.trim()}
          className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-bold disabled:opacity-30"
        >
          <Check className="w-4 h-4" />{localizeUiText(" 保存 ")}</button>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 content-start">
        {loadingMemos ? (
          <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
        ) : memos.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg min-h-[240px] flex items-center justify-center text-slate-400">{localizeUiText(" 暂无便签 ")}</div>
        ) : (
          memos.map((memo) => (
            <article key={memo.id} className="bg-white border border-slate-200 rounded-lg p-4 min-h-40 group">
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{memo.content}</p>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-400">{new Date(memo.createdAt).toLocaleDateString(language)}</span>
                <button
                  type="button"
                  onClick={() => removeMemo(memo.id)}
                  className="p-1 rounded-md text-slate-300 hover:text-rose-500 hover:bg-rose-50 opacity-100 md:opacity-0 md:group-hover:opacity-100"
                  aria-label={localizeUiText("删除便签")}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );

  const renderGrowth = () => {
    const learningDays = new Set(fileSessions.map((session) => formatDate(session.createdAt, language))).size;
    const recentDocs = activeFiles.slice(0, 4);
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            { label: text('资料', 'Materials'), value: fileSessions.length, color: 'bg-sky-500' },
            { label: text('回来过的天', 'Days returned'), value: learningDays, color: 'bg-emerald-500' },
            { label: text('日程', 'Events'), value: events.length, color: 'bg-amber-500' },
            { label: text('便签', 'Notes'), value: memos.length, color: 'bg-rose-500' },
          ].map((item) => (
            <section key={item.label} className="bg-white border border-slate-200 rounded-lg p-5">
              <span className={`block w-8 h-1 rounded-full ${item.color}`} />
              <p className="mt-4 text-3xl font-black text-slate-900">{item.value}</p>
              <p className="text-sm font-bold text-slate-500">{item.label}</p>
            </section>
          ))}
        </div>

        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-center gap-3 mb-5">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <h2 className="text-xl font-black text-slate-900">{localizeUiText("我的成长")}</h2>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-lg bg-slate-50 border border-slate-100 p-4">
              <p className="text-sm font-black text-slate-800">{localizeUiText("最近状态趋势")}</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{profile.recentTrend}</p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-100 p-4">
              <p className="text-sm font-black text-slate-800">{localizeUiText("最近打开")}</p>
              <div className="mt-3 space-y-2">
                {recentDocs.length === 0 ? (
                  <p className="text-sm text-slate-400">{localizeUiText("还没有云端资料")}</p>
                ) : (
                  recentDocs.map((session) => (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => onRestoreSession(session)}
                      className="w-full flex items-center justify-between gap-3 text-left px-3 py-2 rounded-lg bg-white border border-slate-100 hover:border-slate-300"
                    >
                      <span className="truncate text-sm font-bold text-slate-700">{session.customTitle || session.fileName}</span>
                      <ArrowRight className="w-4 h-4 text-slate-300 shrink-0" />
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  };

  const renderProfile = () => (
    <div className="grid grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)] gap-6">
      <section className="bg-white border border-slate-200 rounded-lg p-5 h-fit">
        <div className={`h-44 rounded-lg bg-gradient-to-br ${avatarTone.bg} relative overflow-hidden flex items-end justify-center`}>
          <div className="absolute left-6 top-8 w-24 h-12 rounded-[50%] bg-white/70" />
          <div className="absolute right-6 top-14 w-32 h-14 rounded-[50%] bg-white/70" />
          <div className="relative mb-5 w-24 h-24 rounded-full bg-white border border-white shadow-sm flex items-center justify-center">
            <div className={`w-16 h-16 rounded-full ${avatarTone.accent} flex items-center justify-center`}>
              <UserRound className="w-8 h-8 text-white" />
            </div>
          </div>
        </div>
        <input
          value={profile.companionName}
          onChange={(event) => updateProfile('companionName', event.target.value)}
          className="mt-4 w-full px-3 py-2 rounded-lg border border-slate-200 font-black text-slate-900 outline-none focus:border-slate-400"
        />
        <div className="mt-4 flex items-center gap-2">
          {AVATAR_TONES.map((tone) => (
            <button
              key={tone.id}
              type="button"
              onClick={() => updateProfile('avatarTone', tone.id)}
              className={`w-8 h-8 rounded-lg border-2 ${tone.swatch} ${profile.avatarTone === tone.id ? 'ring-2 ring-slate-900 ring-offset-2' : ''}`}
              aria-label={tone.label}
            />
          ))}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 className="text-xl font-black text-slate-900">{localizeUiText("关于我")}</h2>
          <button
            type="button"
            onClick={rotateWelcomeLine}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50"
            aria-label={localizeUiText("换一句迎接的话")}
            title={localizeUiText("换一句")}
          >
            <RefreshCcw className="w-4 h-4" />
          </button>
        </div>

        <label className="block">
          <span className="text-xs font-black text-slate-400 uppercase">{localizeUiText("迎接的话")}</span>
          <textarea
            value={profile.welcomeLine}
            onChange={(event) => updateProfile('welcomeLine', event.target.value)}
            className="mt-2 w-full h-20 rounded-lg border border-slate-200 p-3 text-sm outline-none resize-none focus:border-slate-400"
          />
        </label>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[
            ['smoothAndStuck', localizeUiText("哪里顺 / 哪里卡")] as const,
            ['focusDuration', localizeUiText("专注能撑多久")] as const,
            ['stuckReaction', localizeUiText("卡住时的反应")] as const,
            ['bestTime', localizeUiText("什么时候状态最好")] as const,
            ['recentTrend', localizeUiText("最近怎么样")] as const,
          ].map(([key, label]) => (
            <label key={key} className="block">
              <span className="text-xs font-black text-slate-400 uppercase">{label}</span>
              <textarea
                value={profile[key]}
                onChange={(event) => updateProfile(key, event.target.value)}
                className="mt-2 w-full h-28 rounded-lg border border-slate-200 p-3 text-sm leading-relaxed outline-none resize-none focus:border-slate-400"
              />
            </label>
          ))}
        </div>
      </section>
    </div>
  );

  const renderSettings = () => (
    <div className="mx-auto max-w-4xl space-y-6">
      <ReadingApiSettings />
      <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Settings2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-400">
              {text('通用设置', 'General settings')}
            </p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">{text('语言', 'Language')}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              {text(
                '语言会立即应用到固定界面和之后新生成的 AI 内容。PDF、文件名、过去的聊天和已经生成的学习内容都不会被翻译或改写。',
                'The language applies immediately to the interface and future AI output. PDFs, filenames, past chats, and previously generated study content will not be translated or rewritten.',
              )}
            </p>
          </div>
        </div>

        <div className="mt-7 rounded-xl border border-slate-200 bg-slate-50 p-4 md:flex md:items-center md:justify-between md:gap-6">
          <div>
            <h3 className="font-black text-slate-900">{text('界面语言', 'Interface language')}</h3>
            <p className="mt-1 text-sm text-slate-500">
              {isCloudUser(user)
                ? text('已登录：这个选择会同步到你的账户。', 'Signed in: this preference will sync with your account.')
                : text('未登录：这个选择会保存在当前设备。', 'Signed out: this preference will be saved on this device.')}
            </p>
          </div>
          <div className="mt-4 grid grid-cols-2 rounded-xl border border-slate-200 bg-white p-1 md:mt-0 md:w-[300px]" role="group" aria-label={text('界面语言', 'Interface language')}>
            <button
              type="button"
              onClick={() => onLanguageChange('zh-CN')}
              aria-pressed={language === 'zh-CN'}
              className={`rounded-lg px-4 py-2.5 text-sm font-black transition-colors ${
                language === 'zh-CN' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >{localizeUiText(" 简体中文 ")}</button>
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              aria-pressed={language === 'en'}
              className={`rounded-lg px-4 py-2.5 text-sm font-black transition-colors ${
                language === 'en' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              English
            </button>
          </div>
        </div>
      </section>
    </div>
  );

  const renderTinyEntryPanel = () => {
    const activeEntry = tinyEntrySession?.entries.find((entry) => entry.id === tinyEntrySession.activeEntryId) ?? null;
    const isActiveEntryLoading = !!activeEntry
      && tinyEntryActionTargetId === activeEntry.id
      && tinyEntryActionLoading !== null;

    if (tinyStudyViewMode === 'entry' && activeEntry) {
      return <CuriosityEntryReader
        key={`${selectedTinyStudySession?.id}:${activeEntry.id}`}
        entry={activeEntry}
        fileName={selectedTinyStudySession?.customTitle || selectedTinyStudySession?.fileName || ''}
        previewUrl={tinyEntryPreviews[activeEntry.id]}
        language={language}
        loadingAction={isActiveEntryLoading ? tinyEntryActionLoading : null}
        actionsDisabled={tinyEntryActionLoading !== null}
        openingSource={openingSessionId !== null}
        error={tinyEntryError}
        cloudWarning={tinyEntryCloudWarning}
        scrollRef={tinyEntryScrollRef}
        onScroll={handleTinyEntryScroll}
        onBack={() => setTinyStudyViewMode('shelf')}
        onOpenSource={() => void handleOpenTinyEntryPage(activeEntry)}
        onAction={action => void runTinyEntryAction(activeEntry.id, action)}
      />;
    }

    return (
      <section className="rounded-lg border border-slate-200 bg-white min-h-[560px] overflow-hidden">
        <div className="border-b border-slate-100 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase text-sky-600">{localizeUiText("兴趣入口")}</p>
            <h3 className="mt-1 text-xl font-black text-slate-900">
              {selectedTinyStudySession ? localizeUiText("这份资料可以从哪里开始？") : localizeUiText("先选一份 PDF")}
            </h3>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-500">
              {tinyEntrySession?.documentSummary
                || (selectedTinyStudySession
                  ? localizeUiText("从资料里挑出几个有意思的问题、实验或现象，选你想先看的那一点。")
                  : localizeUiText("从左边选一份资料。"))}
            </p>
          </div>
          {selectedTinyStudySession && tinyEntrySession && (
            <button
              type="button"
              onClick={handleRegenerateTinyEntries}
              disabled={tinyEntryScanLoading}
              className="shrink-0 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-black text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              {tinyEntryScanLoading ? <StudyBookLoader size="compact" /> : <RefreshCcw className="h-4 w-4" />}{localizeUiText(" 重新找入口 ")}</button>
          )}
        </div>

        <div className="p-5 md:p-6">
          {!selectedTinyStudySession ? (
            <div className="min-h-[380px] flex flex-col items-center justify-center text-center">
              <BookOpen className="h-10 w-10 text-slate-300" />
              <p className="mt-4 font-black text-slate-800">{localizeUiText("从左边选一份资料")}</p>
              <p className="mt-2 text-sm text-slate-500">{localizeUiText("不用打开 PDF，我先帮你找几个可能愿意读下去的地方。")}</p>
            </div>
          ) : (
            <div className="space-y-5">
              {!tinyEntrySession && !tinyEntryScanLoading && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-5">
                  <p className="text-xs font-black uppercase text-indigo-600">{localizeUiText("已经选中")}</p>
                  <h4 className="mt-1 truncate text-base font-black text-slate-900">
                    {selectedTinyStudySession.customTitle || selectedTinyStudySession.fileName}
                  </h4>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{localizeUiText(" 暂时没能准备好这份资料，可以再试一次。 ")}</p>
                  <button
                    type="button"
                    onClick={handleConfirmTinyEntryScan}
                    className="mt-4 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-black text-white hover:bg-indigo-500"
                  >{localizeUiText(" 再试一次，帮我找入口 ")}</button>
                </div>
              )}

              {tinyEntryScanLoading && !tinyEntrySession ? (
                <div role="status" className="min-h-[300px] flex flex-col items-center justify-center text-center">
                  <StudyBookLoader />
                  <p className="mt-4 font-black text-slate-800">{localizeUiText("正在翻一遍资料，找有意思的入口...")}</p>
                  <p className="mt-2 text-sm text-slate-500">{localizeUiText("每个入口都对应资料中的知识；先听故事，再看它和资料的联系。")}</p>
                </div>
              ) : tinyEntrySession?.entries.length ? (
                <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4">
                  {tinyEntrySession.entries.map((entry) => {
                    const meta = TINY_STUDY_ENTRY_META[entry.type];
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleOpenTinyEntry(entry.id)}
                        className="group overflow-hidden rounded-lg border border-slate-200 bg-white text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
                      >
                        <div className="aspect-[16/7] bg-slate-100 overflow-hidden">
                          {tinyEntryPreviews[entry.id] ? (
                            <img src={tinyEntryPreviews[entry.id]} alt="" className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]" />
                          ) : (
                            <div className="h-full flex items-center justify-center"><FileText className="h-8 w-8 text-slate-300" /></div>
                          )}
                        </div>
                        <div className="p-4">
                          <div className="flex items-center justify-between gap-3">
                            <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${meta.tint} ${meta.accent}`}>{meta.label}</span>
                            <span className={`text-xs font-black ${entry.status === 'seen' ? 'text-emerald-600' : 'text-slate-400'}`}>
                              {entry.status === 'seen' ? '看过' : '未看'}
                            </span>
                          </div>
                          <h4 className="mt-3 text-base font-black leading-snug text-slate-900">{entry.title}</h4>
                          <p className="mt-2 text-sm leading-6 text-slate-500 line-clamp-3">{entry.teaser}</p>
                          <div className="mt-4 flex items-center justify-between text-xs font-black text-slate-400">
                            <span>{localizeUiText("第 ")}{entry.pageStart}-{entry.pageEnd}{localizeUiText(" 页")}</span>
                            <span className="inline-flex items-center gap-1 text-slate-700">{localizeUiText("从这里开始 ")}<ArrowRight className="h-3.5 w-3.5" /></span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {tinyEntryError && (
                <div className="rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-600">{tinyEntryError}</div>
              )}
              {tinyEntryCloudWarning && (
                <div className="rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-700">{localizeUiText(" 这次可以正常使用，但入口记录暂时没有同步到云端。 ")}</div>
              )}
            </div>
          )}
        </div>
      </section>
    );
  };

  const renderReluctant = () => {
    const canStartTinyStudy = !!selectedTinyStudySession && !tinyStudyLoading;
    const chooseMode = (mode: ReluctantMode) => {
      setReluctantMode(mode);
      setReluctantView(mode === 'overview' ? 'styles' : 'pick');
    };
    const choosePdf = (sessionId: string) => {
      if (sessionId !== tinySelectedSessionId) handleSelectTinyStudySession(sessionId);
      setTinyStudyViewMode(reluctantMode === 'linear' ? 'linear' : 'shelf');
      if (reluctantMode === 'interest') setTinyEntryScanRequestedFor(sessionId);
      tinyLinearAutoStartRef.current = reluctantMode === 'linear' && (sessionId !== tinySelectedSessionId || tinyStudyTurns.length === 0);
      setReluctantView('tiny');
    };
    if (reluctantView === 'home') return <ReluctantHome language={language} onChoose={chooseMode} />;
    if (reluctantView === 'styles') return <OverviewStyleChoices language={language} onBack={() => setReluctantView('home')} onChoose={style => {
      setOverviewStyle(style);
      setReluctantView('pick');
    }} />;
    if (reluctantView === 'pick' || !selectedTinyStudySession || !user) return <ReluctantPdfPicker
      language={language} mode={reluctantMode} style={overviewStyle} files={activeFiles} folders={activeFolders} covers={coverPreviews}
      loading={loadingSessions} signedIn={!!user} onChoose={choosePdf} onLogin={onLogin}
      onBack={() => setReluctantView(reluctantMode === 'overview' ? 'styles' : 'home')}
      onLibrary={() => setActiveTab('library')}
    />;
    return <div className="reluctant-flow space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <button type="button" className="reluctant-back" onClick={() => setReluctantView('home')}><ChevronLeft size={16} />{text('换一种方式', 'Change the way you read')}</button>
        <p className="text-sm font-semibold text-slate-500">{reluctantModeLabel(reluctantMode, language)}</p>
        <button type="button" className="reluctant-back" onClick={() => setReluctantView('pick')}><FileText size={16} />{text('换一份 PDF', 'Choose another PDF')}</button>
      </div>
      {reluctantMode === 'overview' ? <ReluctantOverviewReader
        key={`${user.uid}:${selectedTinyStudySession.id}:${language}`} userId={user.uid} session={selectedTinyStudySession}
        style={overviewStyle} onStyleChange={setOverviewStyle} language={language}
        onOpenPage={page => { void onRestoreSession(selectedTinyStudySession, { initialPage: page }); }}
      /> : reluctantMode === 'linear' ? (
        <LinearStudyReader
          title={selectedTinyStudySession.customTitle || selectedTinyStudySession.fileName}
          language={language}
          turns={tinyStudyTurns}
          loading={tinyStudyLoading}
          loadingTargetId={tinyStudyLoadingTargetId}
          loadingAction={tinyStudyLoadingAction}
          error={tinyStudyError}
          canStart={canStartTinyStudy}
          canOpen={openingSessionId === null}
          onStep={runTinyStudyStep}
          onOpen={handleOpenTinyStudyMaterial}
        />
      ) : renderTinyEntryPanel()}
    </div>;
  };

  const renderEnergy = () => (
    <div className="space-y-6">
      <section className="rounded-lg border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-rose-50 p-5 md:p-6">
        <div className="max-w-3xl">
          <p className="text-xs font-black uppercase text-emerald-600">Energy Refill</p>
          <h2 className="mt-2 text-2xl font-black text-slate-900">{localizeUiText("能量补给")}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{localizeUiText(" 学不动的时候先来这里。一个帮你拆出第一步，一个陪你缓一缓。 ")}</p>
        </div>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <TaskHug />
        <ChatHug />
      </section>
    </div>
  );

  if (classroom) return <React.Suspense fallback={<div className="p-8">{text('正在打开复习教室…','Opening classroom…')}</div>}>
    <Classroom key={user?.uid || 'local'} owner={user?.uid || 'local'} language={language} files={activeFiles} back={() => setClassroom(false)} />
  </React.Suspense>;

  const renderActiveTab = () => {
    if (activeTab === 'jointReview') return renderJointReview();
    if (activeTab === 'reluctant') return renderReluctant();
    if (activeTab === 'calendar') return renderCalendar();
    if (activeTab === 'memo') return renderMemo();
    if (activeTab === 'energy' && dashboardFeatures.energy) return renderEnergy();
    if (activeTab === 'growth' && dashboardFeatures.growth) return renderGrowth();
    if (activeTab === 'profile' && dashboardFeatures.profile) return renderProfile();
    if (activeTab === 'settings') return renderSettings();
    return <div className="space-y-6"><CanvasBriefSummary report={verifiedCourseBrief?.ownerId === (user?.uid || 'local') ? verifiedCourseBrief : null}
      onOpen={() => { setCalendarView('brief'); setActiveTab('calendar'); }} />{renderLibrary()}</div>;
  };

  return (
    <div className="craft-dashboard min-h-screen text-slate-900 flex overflow-hidden">
      <aside className="craft-dashboard-sidebar hidden lg:flex w-72 shrink-0 border-r border-slate-200 flex-col">
        <div className="p-5 border-b border-slate-200">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="editorial-dashboard-mark w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shadow-sm">
                <BookOpen className="w-5 h-5 text-slate-800" />
              </div>
              <div className="min-w-0">
                <p className="font-black text-slate-900 truncate">{text('逃课神器', 'Class Skip')}</p>
                <p className="text-xs text-slate-500 truncate">{user?.displayName || 'My Space'}</p>
              </div>
            </div>
            {isCloudUser(cloudUser) ? (
              <button type="button" onClick={onLogout} className="p-2 rounded-lg hover:bg-white" aria-label={localizeUiText("退出登录")}>
                <LogOut className="w-4 h-4 text-slate-500" />
              </button>
            ) : (
              <button type="button" onClick={onLogin} className="p-2 rounded-lg hover:bg-white" aria-label={localizeUiText("登录")}>
                <LogIn className="w-4 h-4 text-slate-500" />
              </button>
            )}
          </div>
        </div>

        <nav className="craft-dashboard-nav p-3 space-y-1">
          {[
            { id: 'library', icon: Cloud, label: text('资料库', 'Library') },
            { id: 'classroom', icon: Presentation, label: text('复习教室', 'Classroom') },
            { id: 'mistakes', icon: PencilLine, label: text('错题本', 'Mistakes') + ' · ' + mistakeCount() },
            { id: 'jointReview', icon: BookOpen, label: text('联合复习', 'Combined review') },
            { id: 'reluctant', icon: Coffee, label: text('我现在不想学', "I don't want to study") },
            { id: 'calendar', icon: CalendarDays, label: text('课程与日历', 'Courses & calendar') },
            { id: 'memo', icon: PencilLine, label: text('便签', 'Notes') },
            { id: 'energy', icon: Coffee, label: text('能量补给', 'Energy refill') },
            { id: 'growth', icon: Sparkles, label: text('我的成长', 'My growth') },
            { id: 'profile', icon: UserRound, label: text('关于我', 'About me') },
            { id: 'settings', icon: Settings2, label: text('设置', 'Settings') },
          ].filter(item => item.id==='mistakes' ? !!onMistakes : isDashboardFeatureVisible(item.id)).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => item.id==='classroom' ? setClassroom(true) : item.id==='mistakes' ? onMistakes?.() : setActiveTab(item.id as DashboardTab)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-bold transition-colors ${
                activeTab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <item.icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          ))}

          <div className="pt-2 mt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onOpenExamWorkspace}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-black bg-slate-900 text-white shadow-sm hover:bg-slate-800 transition-colors"
            >
              <GraduationCap className="w-4 h-4" />
              <span>{text('复习工作台', 'Review workspace')}</span>
            </button>
          </div>
        </nav>

        <div className="mt-auto p-4 border-t border-slate-200">
          {currentFileName ? (
            <button
              type="button"
              onClick={onOpenCurrentStudy}
              className="w-full flex items-center justify-between gap-3 rounded-lg bg-white border border-slate-200 p-3 text-left hover:border-slate-400 transition-colors"
            >
              <span className="min-w-0">
                <span className="block text-xs font-black text-slate-400 uppercase">{text('继续', 'Continue')}</span>
                <span className="block text-sm font-bold text-slate-800 truncate">{currentFileName}</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          ) : (
            <div className="rounded-lg bg-white/70 border border-slate-200 p-3 text-xs text-slate-500">
              {isCloudUser(user)
                ? (isSyncing ? text('同步中', 'Syncing') : text('云端已连接', 'Cloud connected'))
                : text('本机保存 · 未上传云端', 'Saved on this device')}
            </div>
          )}
        </div>
      </aside>

      <main className="flex-1 min-w-0 h-screen overflow-y-auto">
        {activeTab !== 'reluctant' && activeTab !== 'settings' && activeTab !== 'calendar' && (
        <section className="craft-dashboard-hero border-b border-slate-200">
          <div className="relative px-5 md:px-8 py-6 md:py-8">
            <div className="lg:hidden flex items-center justify-between gap-3 mb-6">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-white border border-white/70 flex items-center justify-center shadow-sm">
                  <BookOpen className="w-5 h-5 text-slate-800" />
                </div>
                <p className="font-black text-slate-900 truncate">{text('逃课神器', 'Class Skip')}</p>
              </div>
              <button
                type="button"
                onClick={isCloudUser(cloudUser) ? onLogout : onLogin}
                className="p-2 rounded-lg bg-white/80 border border-white"
                aria-label={isCloudUser(cloudUser) ? text('退出登录', 'Sign out') : text('登录', 'Sign in')}
              >
                {isCloudUser(cloudUser) ? <LogOut className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
              </button>
            </div>

            <div className={`grid grid-cols-1 ${dashboardFeatures.profile ? 'xl:grid-cols-[minmax(0,1fr)_360px]' : ''} gap-8 xl:gap-16 items-end`}>
              <div className="max-w-3xl">
                <p className="editorial-kicker">{text('今日书房', 'Daily study')}</p>
                {dashboardFeatures.profile && <p className="text-xs font-medium tracking-[0.14em] text-slate-500 mb-3">{profile.companionName}</p>}
                <h1 className="editorial-display text-slate-950">
                  {dashboardFeatures.profile ? profile.welcomeLine : text('从这里开始今天的学习', 'Start your study here')}
                </h1>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {currentFileName && (
                    <button
                      type="button"
                      onClick={onOpenCurrentStudy}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-bold hover:bg-slate-700"
                    >
                      <BookOpen className="w-4 h-4" />
                      {text('继续', 'Continue')}
                    </button>
                  )}
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-slate-900 text-sm font-bold border border-white/80 hover:border-slate-300 cursor-pointer">
                    {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    {isProcessing ? text('处理中', 'Processing') : text('打开资料', 'Open material')}
                    <input type="file" accept=".pdf,image/*" className="hidden" onChange={onUpload} />
                  </label>
                </div>
              </div>

              {dashboardFeatures.profile && <div className="craft-dashboard-companion rounded-lg p-5">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-white border border-white flex items-center justify-center shadow-sm">
                    <div className={`w-11 h-11 rounded-full ${avatarTone.accent} flex items-center justify-center`}>
                      <UserRound className="w-6 h-6 text-white" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-black text-slate-900 truncate">{profile.companionName}</p>
                    <p className="text-sm text-slate-600 mt-1 line-clamp-2">{profile.recentTrend}</p>
                  </div>
                  <button
                    type="button"
                    onClick={rotateWelcomeLine}
                    className="ml-auto p-2 rounded-lg bg-white/70 hover:bg-white shrink-0"
                    aria-label={localizeUiText("换一句")}
                    title={localizeUiText("换一句")}
                  >
                    <RefreshCcw className="w-4 h-4 text-slate-600" />
                  </button>
                </div>
              </div>}
            </div>
          </div>
        </section>
        )}

        <div className="lg:hidden sticky top-0 z-20 bg-[#f7f8f6]/95 backdrop-blur border-b border-slate-200 px-3 py-2 overflow-x-auto">
          <div className="flex gap-2 min-w-max">
            {[
              { id: 'library', icon: Cloud, label: text('资料库', 'Library') },
              { id: 'classroom', icon: Presentation, label: text('复习教室', 'Classroom') },
            { id: 'mistakes', icon: PencilLine, label: text('错题本', 'Mistakes') + ' · ' + mistakeCount() },
            { id: 'jointReview', icon: BookOpen, label: text('联合复习', 'Review') },
              { id: 'reluctant', icon: Coffee, label: text('不想学', 'Low energy') },
              { id: 'calendar', icon: CalendarDays, label: text('课程与日历', 'Courses & calendar') },
              { id: 'memo', icon: PencilLine, label: text('便签', 'Notes') },
              { id: 'energy', icon: Coffee, label: text('能量补给', 'Energy') },
              { id: 'growth', icon: Sparkles, label: text('成长', 'Growth') },
              { id: 'profile', icon: UserRound, label: text('关于我', 'About me') },
              { id: 'settings', icon: Settings2, label: text('设置', 'Settings') },
            ].filter(item => item.id==='mistakes' ? !!onMistakes : isDashboardFeatureVisible(item.id)).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => item.id==='classroom' ? setClassroom(true) : item.id==='mistakes' ? onMistakes?.() : setActiveTab(item.id as DashboardTab)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold ${
                  activeTab === item.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenExamWorkspace}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold bg-slate-900 text-white"
            >
              <GraduationCap className="w-4 h-4" />
              {text('复习', 'Review')}
            </button>
          </div>
        </div>

        <div className="craft-dashboard-content p-5 md:p-8 max-w-[1500px] mx-auto">
          {renderActiveTab()}
        </div>
      </main>

      {batchHandoutOpen && user && <BatchHandoutDialog key={`${user.uid}:${language}`} owner={user.uid} files={libraryFiles.filter(file => /\.pdf$/i.test(file.fileName))} folders={folders} language={language} initialIds={librarySelectedIds} onClose={() => setBatchHandoutOpen(false)} />}
      <CanvasImportDialog
        open={canvasImportOpen}
        defaultFolderId={activeFolder?.id ?? null}
        destinationFolders={activeFolders.map(folder => ({ id: folder.id,
          label: getFolderPath(folder.id, folders).map(part => part.customTitle || part.fileName).join(' / '),
        })).sort((a, b) => a.label.localeCompare(b.label))}
        disabled={!user || !!libraryUploadStatus && libraryUploadStatus.completed < libraryUploadStatus.total}
        onClose={() => setCanvasImportOpen(false)}
        onImport={handleCanvasImport}
      />
    </div>
  );
};
