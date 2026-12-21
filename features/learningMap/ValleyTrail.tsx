import React, { useId } from 'react';
import { ChevronRight } from 'lucide-react';
import type { LearningNode, LearningRoute } from './model';
import { groupConcepts } from './segments';
import { ValleyLandscape } from './ValleyLandscape';

const places = [
  { name: 'hut', x: 14, y: 74.4 },
  { name: 'mill', x: 36.6, y: 49.2 },
  { name: 'lock', x: 64.6, y: 75.1 },
  { name: 'star', x: 85.8, y: 43.2 },
];

// Scenic stops depend only on the original concepts. A change of reading pace
// moves the page boundaries in the strip, never the cat to another building.
export function valleyStops(route: LearningRoute) {
  const roots = route.nodes.filter(n => !n.parentId);
  const signs = roots.filter(n => n.landmark);
  // Existing maps and malformed signposts need no extra generation request.
  const useSigns = signs[0] === roots[0] && signs.length >= Math.min(2, roots.length)
    && signs.length <= places.length && new Set(signs.map(n => n.landmark)).size === signs.length;
  const groups = useSigns
    ? signs.map((start, i) => {
        const ids = new Set(roots.slice(roots.indexOf(start), signs[i+1] ? roots.indexOf(signs[i+1]) : undefined)
          .map(n => n.id));
        return route.nodes.filter(n => ids.has(n.parentId || n.id));
      })
    : groupConcepts(route, places.length, false).map(s => route.nodes.filter(n => s.nodeIds.includes(n.id)));
  return groups.map((nodes, i) => {
    const entry = nodes.find(n => !n.parentId)!;
    const slot = groups.length === 1 ? 0 : Math.round(i * (places.length - 1) / (groups.length - 1));
    return { slot, nodes, entry, label: useSigns ? entry.landmark : entry.title };
  });
}

type Props = {
  stops: ReturnType<typeof valleyStops>;
  heading: string;
  question: string;
  main?: LearningNode;
  selected?: LearningNode;
  starting: boolean;
  preview: (node: LearningNode) => void;
  label: string;
};

export function ValleyTrail({ stops, heading, question, main, selected, starting, preview, label }: Props) {
  const prefix = useId() + '-';
  return <div className="lm-valley">
    <div className="lm-heading">
      <h2>{heading}</h2>
      {question && question !== heading && <p>{question}</p>}
    </div>
    <div className="lm-scene" role="group" aria-label={label}>
      <ValleyLandscape prefix={prefix} />
      {places.map(({ name, x, y }, index) => {
        const stop = stops.find(s => s.slot === index);
        const current = main && stop?.nodes.includes(main);
        const showCat = current || (starting && index === 0);
        const style = { '--x': x + '%', '--y': y + '%' } as React.CSSProperties;
        const art = <>
          {name === 'hut'
            ? !showCat && <svg className="lm-monument" viewBox="0 0 120 96" aria-hidden="true">
                <use href={'#' + prefix + name} transform="translate(54 91) scale(1.32)" />
              </svg>
            : <svg className="lm-monument" viewBox="0 0 160 145" aria-hidden="true">
                <use href={'#' + prefix + name} />
              </svg>}
          {showCat && <>
            <svg className="lm-cat" viewBox="0 0 120 116" aria-hidden="true"><use href={'#' + prefix + 'cat'} /></svg>
            <svg className="lm-shine" viewBox="0 0 32 38" aria-hidden="true">
              <path d="M11 0Q13 12 22 14Q13 16 11 28Q9 16 0 14Q9 12 11 0M26 20Q27 27 32 28Q27 29 26 36Q25 29 20 28Q25 27 26 20" fill="currentColor" />
            </svg>
          </>}
        </>;
        // A short lecture still has a landscape, but no fictitious destinations.
        if (!stop) return <span key={name} className="lm-site" data-place={name} style={style} aria-hidden>{art}</span>;
        return <button key={name} type="button" className="lm-site" data-place={name} style={style}
          title={stop.nodes.map(n => n.title).join(' · ')}
          aria-current={current ? 'step' : undefined} aria-pressed={!!selected && stop.nodes.includes(selected)}
          onClick={() => preview(current ? main : stop.entry)}>
          {art}
          <span className="lm-pin" />
          <span className="lm-sign"><span>{stop.label}</span><ChevronRight size={15} aria-hidden /></span>
        </button>;
      })}
    </div>
  </div>;
}
