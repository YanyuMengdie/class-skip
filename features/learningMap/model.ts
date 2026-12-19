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
  /** One short, plain-language explanation of why this step matters. */
  summary: string;
  /** How this node follows the previous one, or relates to its parent. */
  relation?: string;
  /** An optional side branch attached to a main node. */
  parentId?: string;
  sources: MapSource[];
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
  language?: 'zh' | 'en';
  initialId?: string;
  onSource?: (source: MapSource, node: LearningNode) => void;
  onReturn?: () => void;
  renderActions?: (node: LearningNode) => ReactNode;
  renderStatus?: (node: LearningNode) => ReactNode;
  /** Header controls like close, regenerate, etc. */
  tools?: ReactNode;
};
