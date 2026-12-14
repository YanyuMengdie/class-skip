import { demos } from './captions';
import type { AnimationStep } from '../types';

export function createScene(root: HTMLElement, onExplore: (step: AnimationStep) => void) {
  const svg = root.querySelector('.tm-graph');
  const q = Object.fromEntries(Array.from(root.querySelectorAll('[id]'), e => [e.id.slice(3), e])) as Record<string, Element> & {
    selector: HTMLInputElement;
    handle: SVGGElement;
    'tan-key': HTMLElement;
    'sec-key': HTMLElement;
  };
  const steps = demos.math.steps;
  let width = 0,
    L = 0,
    C = 0,
    R = 0,
    O = 0,
    K = 0,
    X = 0,
    Y = 0,
    index = 0,
    time = 0,
    manual = null,
    drag = null,
    current = 1;
  const f = n => Number(n.toFixed(3)),
    fmt = n => n.toFixed(2).replace('-', '−');
  const fade = (t, a, b) => {
    const v = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return v * v * (3 - 2 * v);
  };
  const set = (el, k, v) => {
    const val = String(v);
    if (el.getAttribute(k) !== val) el.setAttribute(k, val);
  };
  const put = (el, s) => {
    if (el.textContent !== s) el.textContent = s;
  };
  const opacity = (el, v) => set(el, 'opacity', f(v));
  const point = (el, x, y) => {
    set(el, 'cx', f(x));
    set(el, 'cy', f(y));
  };
  const label = (el, x, y) => {
    set(el, 'x', f(x));
    set(el, 'y', f(y));
  };
  const path = (el, d) => set(el, 'd', d),
    xy = (x, y) => f(x) + ' ' + f(y);
  const line = (el, x, y, run, rise) => path(el, 'M' + xy(x - run, y + rise) + 'L' + xy(x + run, y - rise));
  const bend = (a, b) => 'M' + xy(O + K * a, C - K * a * a) + 'Q' + xy(O + K * (a + b) / 2, C - K * a * b) + ' ' + xy(O + K * b, C - K * b * b);

  function add(group, tag, props, s?: string | number) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in props) set(e, k, props[k]);
    if (s != null) e.textContent = String(s);
    group.append(e);
  }

  function layout() {
    const w = svg.clientWidth;
    if (w === width || w < 150) return;
    width = w;
    const height = w < 430 ? 239 : 267;
    set(svg, 'height', height);
    set(svg, 'viewBox', '0 0 ' + w + ' ' + height);
    C = height - 28;
    K = Math.min((C - 23) / 4, (w - 92) / 3.9);
    O = w < 440 ? w * .50 : Math.min(w * .50, w * .71 - K);
    X = O + K;
    Y = C - K;
    L = O * .44;
    const T = height * .47;
    R = Math.min(106, L - 6, O - L - 24);
    const end = Math.min(w - 5, O + K * 2 + Math.min(w * .18, 118));
    for (const [k, v] of Object.entries({
      x: O,
      y: 5,
      width: end - O,
      height: height - 11
    })) set(q.bounds, k, v);
    const grid = q.grid;
    grid.replaceChildren();
    q.cross.replaceChildren();
    const axis = (x1, y1, x2, y2, major) => add(grid, 'line', {
      x1,
      y1,
      x2,
      y2,
      stroke: major ? 'var(--tm-gray)' : 'var(--tm-grid)',
      'stroke-width': major ? 1.4 : 1
    });
    for (let j = 0; j <= 4; j++) {
      const y = C - K * j;
      axis(O, y, end, y, !j);
      add(grid, 'text', {
        x: O - 8,
        y: y + 4,
        'class': 'tm-label',
        'text-anchor': 'end'
      }, j);
    }
    for (let j = 0; j <= 2; j++) {
      const x = O + K * j;
      axis(x, 5, x, C, !j);
      if (j) add(grid, 'text', {
        x,
        y: C + 19,
        'class': 'tm-label',
        'text-anchor': 'middle'
      }, j);
    }
    add(grid, 'text', {
      x: end - 5,
      y: C + 18
    }, 'x');
    add(grid, 'text', {
      x: O + 7,
      y: 14
    }, 'y');
    add(grid, 'text', {
      x: O + K * .45,
      y: C - 3.32 * K
    }, 'y = x²');
    for (const e of [q.glass, q.rim]) {
      point(e, L, T);
      set(e, 'r', R);
    }
    add(q.cross, 'line', {
      x1: L - R,
      y1: T,
      x2: L + R,
      y2: T
    });
    add(q.cross, 'line', {
      x1: L,
      y1: T - R,
      x2: L,
      y2: T + R
    });
    label(q.magnify, L, T + R + 20);
    path(q.curve, bend(0, 2.3));
    path(q.hill, bend(0, 2.3) + 'L' + xy(O + K * 2.3, C) + 'Z');
    point(q.a, X, Y);
    point(q.scope, X, Y);
    point(q['mini-a'], L, T);
    label(q['mini-label'], L + 11, T + 13);
    label(q['a-label'], X + 11, Y + 19);
    label(q.run, X + K / 2, Y + 18);
    label(q.lift, O + K * 2 + 6, Y - 1.5 * K);
    paint();
  }

  function paint() {
    if (!width) return;
    const i = index,
      t = time,
      free = manual !== null;
    const h = free ? manual : i < 2 ? 1 : i === 2 ? Math.pow(100, -fade(t, .07, .92)) : i === 3 ? t < .24 ? .01 - .76 * fade(t, 0, .24) : -.75 * Math.pow(75, -fade(t, .32, .94)) : -.01 * (1 - fade(t, .03, .45));
    current = h;
    // For y=x² at x=1 the secant slope ((1+h)²-1)/h is 2+h when h≠0.
    // At h=0 hide the secant and show only the limiting tangent.
    const b = 1 + h,
      M = 2 + h,
      bx = O + K * b,
      by = C - K * b * b,
      T = (C + 28) * .47;
    const start = !free && i === 0,
      measure = !free && i === 1;
    const zoom = free ? Math.max(3, Math.min(62, .64 * R / (K * Math.hypot(h, M * h)))) : i < 2 ? 3 : i === 2 ? 3 + 49 * fade(t, .36, .94) : i === 3 ? 52 - 49 * fade(t, 0, .22) + 49 * fade(t, .58, .94) : 52 + 44 * fade(t, .08, .83);
    const z = K * zoom;
    const lensRadius = R / zoom;
    path(q.link, 'M' + xy(L, T - R) + 'L' + xy(X, Y - lensRadius) + 'V' + f(Y + lensRadius) + 'L' + xy(L, T + R) + 'Z');
    set(q.scope, 'r', f(lensRadius));
    opacity(q.scope, Math.min(1, lensRadius / 10));
    put(q.magnify, 'A 附近  ×' + Math.round(zoom));
    const bendY = R * R / z;
    path(q.close, 'M' + xy(L - R, T + 2 * R - bendY) + 'Q' + xy(L, T + bendY) + ' ' + xy(L + R, T - 2 * R - bendY));
    const span = measure ? fade(t, .5, .9) : 1;
    const sec = start || !h ? 0 : measure ? fade(t, .46, .61) : 1;
    const tan = free ? 1 : i === 4 ? fade(t, .37, .66) : 0;
    const secLength = K * (1 + span * 1.8);
    path(q.chord, 'M' + xy(X - K * span, Y + K * span * M) + 'L' + xy(X + secLength, Y - secLength * M));
    line(q['mini-sec'], L, T, R, R * M);
    opacity(q.chord, sec);
    opacity(q['mini-sec'], sec);
    const growth = free ? 1 : fade(t, .37, .78);
    line(q.tan, X, Y, 2 * K * growth, 4 * K * growth);
    line(q['mini-tan'], L, T, R * growth, 2 * R * growth);
    opacity(q.tan, tan);
    opacity(q['mini-tan'], tan);
    const sx = X + (bx - X) * (measure ? fade(t, .02, .23) : 1);
    const sy = Y + (by - Y) * (measure ? fade(t, .25, .48) : 1);
    const leg = 'M' + xy(X, Y) + 'H' + f(sx) + 'V' + f(sy);
    path(q.legs, leg);
    path(q.tri, leg + 'Z');
    const horizontal = Math.abs(sx - X) > 19,
      vertical = Math.abs(sy - Y) > 19,
      d = Math.sign(h) * 5;
    path(q.arrows, (horizontal ? 'M' + xy(sx - d, Y - 4) + 'L' + xy(sx, Y) + 'L' + xy(sx - d, Y + 4) : '') + (vertical ? 'M' + xy(sx - 4, sy + d) + 'L' + xy(sx, sy) + 'L' + xy(sx + 4, sy + d) : ''));
    opacity(q.legs, start ? 0 : .92);
    opacity(q.arrows, start ? 0 : 1);
    opacity(q.tri, start ? 0 : measure ? fade(t, .46, .63) : 1);
    const teaching = measure || !free && i === 2 && t < .08;
    opacity(q.run, teaching ? measure ? fade(t, .15, .24) : 1 : 0);
    opacity(q.lift, teaching && width > 390 ? measure ? fade(t, .37, .5) : 1 : 0);
    const pointing = teaching && (!measure || t > .1);
    label(q['a-label'], pointing ? X - 19 : X + 11, pointing ? Y - 6 : Y + 19);
    const near = Math.abs(bx - X) < 14;
    put(q['a-label'], h === 0 ? 'A = B' : near ? 'A · B' : 'A');
    put(q['b-label'], near ? '' : 'B');
    label(q['b-label'], bx + (h < 0 ? 11 : -17), by + (h < 0 ? 12 : -7));
    set(q.handle, 'transform', 'translate(' + xy(bx, by) + ')');
    set(q.dot, 'r', near ? 9 : 7);
    set(q.dot, 'fill', near ? 'none' : 'var(--tm-sec)');
    set(q.dot, 'stroke', near ? 'var(--tm-sec)' : 'var(--tm-ground)');
    const u = L + z * h,
      v = T - z * M * h,
      space = Math.hypot(u - L, v - T);
    point(q['mini-b'], u, v);
    label(q['mini-tag'], u - 18, v - 4);
    opacity(q['mini-tag'], space > 19 && Math.hypot(u - 18 - L, v - 4 - T) < R - 8 ? 1 : 0);
    opacity(q['mini-b'], Math.min(1, space / 15));
    const a = start ? .12 + .88 * fade(t, .05, .5) + .63 * fade(t, .65, .96) : 1;
    path(q.trace, bend(.06, a));
    opacity(q.trace, start ? 1 : 0);
    set(q.bike, 'transform', 'translate(' + xy(O + K * a, C - K * a * a) + ') rotate(' + f(-Math.atan(2 * a) * 180 / Math.PI) + ') scale(.79)');
    opacity(q.bike, start ? 1 - fade(t, .85, 1) : 0);
    const stationary = h === 0;
    q['sec-key'].hidden = stationary;
    q['tan-key'].hidden = tan <= .45;
    const val = Math.abs(h) < .005 && h ? '≈ 2.00' : fmt(M);
    put(q.reading, start ? 'B (2, 4)' : measure && t < .48 ? 'A 到 B' : stationary ? '0 / 0 无定义' : '割线斜率 ' + val);
    put(q.extra, start ? 'A (1, 1)' : measure || i === 2 && !free ? '升高 ' + fmt(h * M) : tan > .45 ? '切线斜率 2' : '纵移 ' + fmt(h * M));
    const rounded = fmt(h).replace('−0.00', '0.00');
    put(q.gap, h && Math.abs(h) < .005 ? h < 0 ? '−0.00…' : '+0.00…' : (h > 0 ? '+' : '') + rounded);
    q.selector.value = String(h);
  }

  function draw(i: number, t: number) {
    manual = null;
    index = Math.max(0, Math.min(steps.length - 1, i));
    time = Math.max(0, Math.min(1, t));
    paint();
  }

  function explore(v) {
    manual = Math.max(-1, Math.min(1, Math.round(100 * v) / 100));
    paint();
    const h = manual,
      m = fmt(2 + h),
      dist = fmt(Math.abs(h)),
      rise = Number(Math.abs(h * (2 + h)).toFixed(4));
    const detail = {
      name: '自由探索',
      look: h ? '现在 B 在 A 的' + (h > 0 ? '右' : '左') + '侧。试着拖回 A，看看木板的方向怎么变。' : 'A 和 B 重合了。把它们轻轻分开，再看两条线的方向。',
      explain: h ? '从 A 向' + (h > 0 ? '右' : '左') + '走 ' + dist + '，高度' + (h > 0 ? '增加' : '减少') + ' ' + rise + '，割线斜率是 ' + m + '。' : '两点重合，水平位移和高度变化都是零，不能相除。切线斜率仍然是 2。',
      plain: h ? '木板现在量的是 A ' + (h > 0 ? '前' : '后') + '面一小段路，所以读数比脚下的坡度' + (h > 0 ? '大' : '小') + ' ' + dist + '。' : '一块长度为零的木板没有方向。看它缩短的途中指向哪里，就能读出脚下的坡度。'
    };
    onExplore(detail);
  }
  q.selector.oninput = () => explore(Number(q.selector.value));
  q.handle.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    q.handle.setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX,
      h: current
    };
    explore(current);
    e.preventDefault();
  };
  q.handle.onpointermove = e => {
    if (drag && q.handle.hasPointerCapture(e.pointerId)) explore(drag.h + (e.clientX - drag.x) / K);
  };
  q.handle.onlostpointercapture = () => {
    drag = null;
  };
  const observer = new ResizeObserver(layout);
  observer.observe(svg);
  layout();
  return {
    draw,
    destroy() {
      observer.disconnect();
      q.selector.oninput = null;
      q.handle.onpointerdown = q.handle.onpointermove = q.handle.onlostpointercapture = null;
    }
  };
}
