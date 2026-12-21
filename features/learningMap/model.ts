import type { ReactNode } from 'react';

export type MapSource = {
  /** Document id in a classroom, optional for one lecture. */
  docId?: string;
  quote?: string;
  label: string;
  page?: number;
  end?: number;
};

export type LearningNode = {
  id: string;
  title: string;
  /** A short signpost on the first main concept of a new theme. */
  landmark?: string;
  /** Optional compact symbol or alternative name in the diagram. */
  subtitle?: string;
  question?: string;
  icon?: string;
  /** A short, grounded sequence of 2–3 steps shown in the topic preview. */
  illustration?: string[];
  /** One short, plain-language explanation of why this step matters. */
  summary: string;
  /** How this node follows the previous one, or relates to its parent. */
  relation?: string;
  /** An optional side branch attached to a main node. */
  parentId?: string;
  sources: MapSource[];
};

export type LearningSegment = {
  id: string;
  pageStart?: number;
  title: string;
  range: string;
  nodeIds: string[];
};

export type LearningRoute = {
  question: string;
  nodes: LearningNode[];
  layout?: 'sequence' | 'parallel';
};

export type LearningPosition = {
  mainId?: string;
  detourId?: string;
  /** Can also describe a follow-up outside this map. */
  detourLabel?: string;
  coveredIds: string[];
  /** Exact topic / page of last main explanation, if available. */
  mainLabel?: string;
};

export type LearningMapProps = {
  route: LearningRoute;
  position: LearningPosition;
  title?: string;
  /** Short lecture title for the landscape, separate from the PDF filename. */
  heading?: string;
  /** Exact bounds of the lecture, including any pages without concept citations. */
  range?: string;
  segments?: LearningSegment[];
  segmentCount?: number;
  maxSegments?: number;
  onSegmentCountChange?: (count: number) => void;
  /** Open a reading session explicitly, separate from browsing its concepts. */
  onSegment?: (id: string) => void;
  segmentActionLabel?: string;
  segmentDisabled?: boolean;
  language?: 'zh' | 'en';
  initialId?: string;
  onSource?: (source: MapSource, node: LearningNode) => void;
  onReturn?: () => void;
  onDetour?: () => void;
  renderActions?: (node: LearningNode) => ReactNode;
  renderStatus?: (node: LearningNode) => ReactNode;
  /** Header controls like close, regenerate, etc. */
  tools?: ReactNode;
};
