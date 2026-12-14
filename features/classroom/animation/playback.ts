import type {AnimationStep} from './types';

export type Playback = {
  index:number;
  fraction:number;
  playing:boolean;
  once:boolean;
  alternate:boolean;
  exploration?:AnimationStep;
};
export const start:Playback={index:0,fraction:0,playing:false,once:false,alternate:false};
export type Command =
  | {type:'toggle';count:number}
  | {type:'pause'}
  | {type:'go';index:number}
  | {type:'rephrase'}
  | {type:'explore';step:AnimationStep}
  | {type:'tick';amount:number;count:number};

export function playback(state:Playback,cmd:Command):Playback {
  switch(cmd.type){
    case 'pause': return state.playing?{...state,playing:false}:state;
    case 'toggle':
      if(state.playing)return {...state,playing:false};
      if(state.exploration)return {...start,index:state.index,playing:true};
      if(state.fraction>=1)return {...start,index:(state.index+1)%cmd.count,playing:true};
      return {...state,playing:true};
    case 'go': return {...start,index:cmd.index,playing:true,once:true};
    case 'rephrase': return {...start,index:state.index,playing:true,once:true,alternate:!state.alternate};
    case 'explore': return {...start,index:state.index,exploration:cmd.step};
    case 'tick': {
      if(!state.playing)return state;
      const fraction=state.fraction+cmd.amount;
      if(fraction<1)return {...state,fraction};
      if(state.once||state.index===cmd.count-1)return {...state,playing:false,fraction:1};
      return {...start,index:state.index+1,playing:true};
    }
  }
}

// Keep a lead-in before the first motion, then hold the finished diagram.
export const motionTime=(fraction:number)=>Math.min(1,Math.max(0,(fraction-.09)/.74));
export function readingTime(step:AnimationStep,alternate:boolean) {
  const text=alternate&&step.alternate?step.alternate:step;
  const length=text.plain.length+text.explain.length+step.look.length;
  return Math.min(26000,Math.max(13000,150*length))*(alternate?1.32:1);
}
