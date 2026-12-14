import type {Cite} from '../lesson';

export type DemoId = 'bio' | 'math' | 'stats' | 'light' | 'psych';
export type AnimationStep = {
  name: string;
  look: string;
  explain: string;
  plain: string;
  alternate?: {plain:string; explain:string};
  cue?: [number, string];
};

export type SceneNode = {
  id: string;
  label: string;
  icon: 'person'|'cell'|'molecule'|'brain'|'eye'|'heart'|'light'|'box'|'ball'|'book'|'chart'|'number'|'text';
  x: number;
  y: number;
  tone: 'teal'|'amber'|'blue'|'rose'|'violet';
  focus?: boolean;
};
export type SceneLink = {from:string; to:string; label?:string};
export type SceneStep = AnimationStep & { nodes:SceneNode[]; links:SceneLink[]; refs?:Cite[] };
export type AnimatedLesson = {title:string; steps:SceneStep[]};

export type AnimationClip =
  | {kind:'demo'; id:DemoId; transcript?:string}
  | {kind:'lesson'; lesson:AnimatedLesson; origin:string};

export type AnimationEntry = {
  type:'animation'; id:string; title:string; clip:AnimationClip; source?:number;
};
export type AnimationRoute =
  | {kind:'demo'; id:DemoId}
  | {kind:'create'; turn?:{title:string; text:string; source:number}; request?:string}
  | {kind:'view'; entry:AnimationEntry};
