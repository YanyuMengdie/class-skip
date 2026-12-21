import React, { useEffect, useState } from 'react';
import { Play, Square } from 'lucide-react';
import type { LearningNode } from './model';
import './valleyIllustration.css';

type Props = { node: LearningNode; language: 'zh' | 'en' };

function Muscle() {
  return <g transform="rotate(-24 50 44)">
    <path d="M5 34Q18 37 27 31Q53 12 78 28L96 34V54L80 55Q57 75 28 56Q19 51 5 54Z" fill="#ffdfa6" />
    <path d="M22 34Q45 12 70 24L85 33L78 55Q56 70 28 56L21 50Z" fill="#ec7964" />
    <path d="M26 37Q48 20 75 32M27 43Q51 31 72 40M28 48Q48 56 70 49M38 56Q49 61 65 55" stroke="#b64f43" strokeWidth="2" fill="none" />
    <path d="M82 33Q93 46 76 56L69 53Q59 39 75 31Z" fill="#fcab85" />
    <g fill="#d05d4f" strokeWidth="1.2">
      <ellipse cx="75" cy="38" rx="4" ry="4.5" /><ellipse cx="72" cy="47" rx="3" ry="3.5" /><ellipse cx="79.5" cy="46" rx="3" ry="4" />
    </g>
  </g>;
}

function Liver() {
  return <>
    <path d="M9 49Q0 28 18 20Q35 10 58 20L89 24Q96 30 87 39Q79 49 54 50Q45 62 22 69Q10 71 9 49Z" fill="#dc7761" />
    <path d="M59 21Q61 33 52 49M12 60Q23 60 39 51L52 49" fill="none" />
    <path d="M43 53Q37 58 40 64Q51 69 52 51Z" fill="#649c78" />
    <path d="M18 35Q20 25 36 24" stroke="#ffbaa0" strokeWidth="5" fill="none" />
  </>;
}

function CoriCycle({ en, phase }: { en: boolean; phase: number }) {
  return <svg className="lmi-cycle" viewBox="0 0 274 105" aria-hidden="true">
    <g stroke="#553f37" strokeWidth="3.3" strokeLinejoin="round" strokeLinecap="round">
      <g transform="translate(-2 22) scale(.71)"><Muscle /></g>
      <g transform="translate(205 22) scale(.71)"><Liver /></g>
    </g>
    {['M63 39 Q137 9 211 39', 'M211 65 Q137 95 63 65'].map((d, i) =>
      <g key={d} stroke={i ? '#196982' : '#b05441'} fill="none" strokeLinecap="round" strokeWidth={phase === i ? 4 : 2.6}>
        <path d={d} />
        <path d={i ? 'M70 74L62 65L73 62' : 'M205 30L212 39L201 42'} />
        {phase === i && <g className="lmi-particle" strokeDasharray=".001 2">
          <path d={d} pathLength={1} strokeWidth="16" stroke="#fffef9" />
          <path d={d} pathLength={1} strokeWidth="12" />
        </g>}
      </g>)}
    <g fontSize="13.5" fontWeight="650" textAnchor="middle" fill="#1e3c38">
      <text x="34" y="99">{en ? 'Muscle' : '肌肉'}</text>
      <text x="239" y="99">{en ? 'Liver' : '肝脏'}</text>
      <text x="137" y="15" fill="#b05441">{en ? 'Lactate' : '乳酸'}</text>
      <text x="137" y="100" fill="#196982">{en ? 'Glucose' : '葡萄糖'}</text>
    </g>
  </svg>;
}

// Never infer a cycle from an icon. The example must be named in this concept
// and its participants must be present in the lecture's explanation.
function isCori(node: LearningNode, steps: string[]) {
  const name = [node.title, node.subtitle].join(' ');
  const text = [name, node.question, node.summary, ...steps].join(' ');
  return /柯[氏里利]循环|科里循环|\bCori cycle\b/i.test(name)
    && /肌肉|骨骼肌|\bmuscles?\b/i.test(text) && /肝|\bliver\b/i.test(text)
    && /乳酸|\blactate\b/i.test(text) && /葡萄糖|\bglucose\b/i.test(text);
}

// A dotted trail preserves the order of a comparison as well as a process,
// without adding causal arrows to the model's phrases.
function StepBadge({ text, index }: { text: string; index: number }) {
  let drawing: React.ReactNode;
  if (/肌肉|骨骼肌|\bmuscles?\b/i.test(text)) drawing = <Muscle />;
  else if (/葡萄糖|\bglucose\b/i.test(text)) drawing = <>
    <path d="M12 37L31 10L68 13L87 43L69 71L32 69Z" fill="#ffdc76" />
    <path d="M25 33L36 18L53 19" fill="none" stroke="#fff9de" strokeWidth="5" />
    <path d="M37 39V43M61 39V43M43 48Q49 55 55 48" fill="none" strokeWidth="4" />
  </>;
  else if (/肝脏|肝细胞|\bliver\b/i.test(text)) drawing = <Liver />;
  else if (/能量|\b(?:ATP|energy)\b/i.test(text)) drawing = <>
    <path d="M12 27H82V66H12Z" fill="#70b69b" /><path d="M83 36H91V55H83Z" fill="#7a9f9e" />
    <path d="M23 35V58M33 35V58M64 35V58M73 35V58" stroke="#fffbce" strokeWidth="4" />
    <path d="M57 5L26 46H44L38 78L73 34H54Z" fill="#ffcf4c" />
  </>;
  else drawing = <>
    <path d="M48 5C94 3 99 75 51 77C1 80 1 9 48 5Z" fill={['#fee7ae', '#ffcab3', '#b4e6ce'][index]} />
    <path d="M24 34Q27 21 41 17" fill="none" stroke="#fff9de" strokeWidth="6" />
    <text x="50" y="57" textAnchor="middle" stroke="none" fill="#553f37" fontWeight="800" fontSize="43">{index + 1}</text>
  </>;
  return <svg viewBox="0 0 100 84" stroke="#553f37" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {drawing}
  </svg>;
}

function Playback({ steps, cycle, en }: { steps: string[]; cycle: boolean; en: boolean }) {
  const [phase, setPhase] = useState(-1);
  const playing = phase >= 0;
  const captions = cycle
    ? en ? ['Lactate to the liver', 'Glucose back to muscle'] : ['乳酸从肌肉去往肝脏', '葡萄糖从肝脏回到肌肉']
    : steps;
  useEffect(() => {
    if (phase < 0) return;
    const timer = window.setTimeout(() => setPhase(phase + 1 < captions.length ? phase + 1 : -1), 2100);
    return () => window.clearTimeout(timer);
  }, [phase, captions.length]);

  const play = cycle ? (en ? 'Play cycle' : '播放循环') : (en ? 'Play steps' : '看一遍');
  const stop = en ? 'Stop' : '停止演示';
  const current = cycle ? captions[phase] : `${stop} · ${phase + 1} / ${steps.length}`;
  const long = steps.some(text => text.length > (en ? 24 : 14));
  return <button className="lm-illustration" type="button" aria-pressed={playing}
    aria-label={[(playing ? stop : play), ...captions].join(' · ')} title={playing ? stop : steps.join(' · ')}
    onClick={() => setPhase(playing ? -1 : 0)}>
    {cycle ? <CoriCycle en={en} phase={phase} /> :
      <span className="lmi-steps" data-stacked={long}>
        {steps.map((text, i) => <span className="lmi-step" key={i} data-playing={i === phase}>
          <StepBadge text={text} index={i} />
          <span>{text}</span>
        </span>)}
      </span>}
    <span className="lmi-play">
      {playing ? <Square size={11} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
      {playing ? current : play}
    </span>
  </button>;
}

export function ValleyIllustration({ node, language }: Props) {
  const steps = node.illustration?.slice(0, 3).filter(s => typeof s === 'string' && s.trim()) || [];
  const cycle = isCori(node, steps);
  if (!cycle && steps.length < 2) return null;
  return <Playback key={JSON.stringify([node.id, language, cycle, steps])} cycle={cycle} en={language === 'en'} steps={steps} />;
}
