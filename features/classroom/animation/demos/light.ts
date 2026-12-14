import { demos } from './captions';
import type { AnimationStep } from '../types';

export function createScene(root: HTMLElement, onExplore: (step: AnimationStep) => void) {
  const svg = root.querySelector('.pond');
  const steps = demos.light.steps;
  const nodes = {} as Record<string, Element> & {
    up: HTMLButtonElement;
    down: HTMLButtonElement;
    crit: HTMLButtonElement;
    lamp: SVGGElement;
    range: HTMLInputElement;
  };
  root.querySelectorAll('[id^="tl-"]').forEach(node => nodes[node.id.slice(3)] = node);
  const set = (key, attr, val) => {
    if (nodes[key].getAttribute(attr) !== String(val)) nodes[key].setAttribute(attr, String(val));
  };
  const text = (key, s) => {
    if (nodes[key].textContent !== s) nodes[key].textContent = s;
  };
  const attrs = (key, obj) => {
    for (const k in obj) set(key, k, obj[k]);
  };
  const xy = (key, x, y) => attrs(key, {
    x,
    y
  });
  const tr = (x, y) => 'translate(' + x + ' ' + y + ')';
  const fade = (key, v) => set(key, 'opacity', v.toFixed(3));
  const rad = Math.PI / 180,
    n = 4 / 3,
    critical = Math.asin(1 / n) / rad;
  const unit = x => Math.min(1, Math.max(0, x));
  const smooth = (x, a, b) => {
    const f = unit((x - a) / (b - a));
    return f * f * (3 - 2 * f);
  };
  const fmt = (x, whole = false) => String(+x.toFixed(whole ? 0 : 1)) + '°';
  const front = (u, v) => Math.atan2(v, u) / rad;
  const state = {
    i: 0,
    t: 0,
    up: true,
    angle: 30
  };
  let w = 0,
    h = 0,
    r = 0,
    drag = null;

  function layout() {
    const width = svg.clientWidth;
    if (!width || width === 2 * w) return;
    w = width / 2;
    h = w >= 244 ? 153 : 143;
    r = Math.min(h - 32, w - 34);
    svg.setAttribute('height', String(2 * h));
    svg.setAttribute('viewBox', '0 0 ' + 2 * w + ' ' + 2 * h);
    set('stage', 'transform', tr(w, h));
    attrs('air', {
      x: -w,
      y: -h,
      width: 2 * w,
      height: h
    });
    attrs('water', {
      x: -w,
      y: 0,
      width: 2 * w,
      height: h
    });
    set('islands', 'transform', tr(-w, 0) + ' scale(' + Math.min(.93, w / 315) + ')');
    set('cloud', 'transform', tr(-w + 14, -h * .51) + ' scale(' + Math.min(.92, w / 275) + ')');
    set('side', 'transform', tr(w - 25, h + 4));
    set('bed', 'd', 'M' + -w + ' ' + (h - 10) + ' Q' + -w * .7 + ' ' + (h - 19) + ' 0 ' + (h + 4) + ' Q' + w * .7 + ' ' + (h - 31) + ' ' + w + ' ' + (h - 12) + 'V' + h + 'H' + -w + 'Z');
    attrs('surface', {
      x1: -w,
      x2: w
    });
    xy('atmosphere', -w + 13, -h + 23);
    xy('lake', -w + 13, h - 17);
    nodes.caustics.replaceChildren();
    nodes.ripples.replaceChildren();
    const mark = (parent, d, alpha, ink?: string) => {
      const p = document.createElementNS(svg.namespaceURI, 'path');
      p.setAttribute('d', d);
      p.setAttribute('opacity', alpha);
      if (ink) p.setAttribute('stroke', ink);
      nodes[parent].append(p);
    };
    for (let j = 0, x = -w + 5; x < w; x += 31 + 11 * Math.sin(++j)) {
      const y = 6 + j * 7 % 18;
      mark('ripples', 'M' + x + ' ' + y + 'q11 -2 24 0', .23, 'var(--crest)');
      mark('ripples', 'M' + x + ' 2h' + (10 + j % 3 * 5), .84, 'var(--scene-paper)');
      if (j % 2) mark('caustics', 'M' + x + ' 2h' + (7 + j % 4 * 4) + 'l-34 115h-32Z', .6);
    }
    render();
  }

  function sector(key, side, vert, a, amount, label, outer) {
    const x = side * Math.sin(a * amount),
      y = vert * Math.cos(a * amount),
      sweep = side * vert > 0 ? 0 : 1;
    const radius = Math.min(43, r * .35);
    set(key + 'Arc', 'd', a * amount < .0001 ? '' : 'M0 0V' + radius * vert + 'A' + radius + ' ' + radius + ' 0 0 ' + sweep + ' ' + radius * x + ' ' + radius * y + 'Z');
    const distance = 68;
    xy(key + 'Label', outer ? side * (32 + Math.tan(a) * 30) : side * distance * Math.sin(a / 2), outer ? vert * 30 : vert * distance * Math.cos(a / 2));
    text(key + 'Label', label);
    fade(key + 'Label', smooth(amount, .5, 1));
  }

  function showRay(key, arrow, x, y, length, inward) {
    const rot = ' rotate(' + front(x, y) + ')';
    set(key, 'transform', rot + ' scale(' + Math.max(.001, length) + ' 1)');
    const d = length * (inward ? .5 : .73);
    set(arrow, 'transform', tr(d * x, d * y) + ' rotate(' + (front(x, y) + (inward ? 180 : 0)) + ')');
  }

  function render() {
    if (w < 1) return;
    const {
        i,
        t,
        angle,
        up
      } = state,
      manual = i < 0;
    // Snell's law. Keep the critical ray at the surface despite rounding.
    const inc = angle * rad,
      q = Math.sin(inc) * (up ? n : 1 / n),
      tir = q > 1 + 1e-10;
    const out = Math.asin(Math.min(1, q)),
      side = up ? 1 : -1;
    const a = -Math.sin(inc),
      b = side * Math.cos(inc),
      x = Math.sin(out),
      y = -side * Math.cos(out);
    const rayLen = (u, v) => Math.min((w - 10) / Math.max(Math.abs(u), 1e-6), (h - 10) / Math.max(Math.abs(v), 1e-6));
    const L = rayLen(x, y),
      R = rayLen(a, b);
    const normal = i === 0 ? .56 + .44 * smooth(t, .09, .43) : 1;
    const tick = i === 0 ? smooth(t, .38, .82) : 1;
    const emerge = i === 0 ? 0 : i === 1 ? smooth(t, .22, .65) : 1;
    const fan = i === 1 ? smooth(t, .52, .88) : i === 0 ? 0 : 1;
    const reflect = i === 4 ? smooth(t, .15, .39) : tir ? 1 : 0;
    const edge = i === 3 ? smooth(t, .77, .94) : i === 4 ? 1 - smooth(t, 0, .15) : 0;
    const straight = i === 1 ? smooth(t, .02, .35) * (1 - smooth(t, .76, 1)) : 0;
    attrs('normal', {
      y1: -(h - 7) * normal,
      y2: (h - 7) * normal,
      opacity: .6 * normal
    });
    xy('normal-name', -8, up ? -h + 20 : h - 11);
    fade('normal-name', normal);
    fade('right', i === 0 ? normal : 0);
    const direct = Math.min(R, 114);
    attrs('straight', {
      x2: -a * direct * smooth(t, 0, .32),
      y2: -b * direct * smooth(t, 0, .32),
      opacity: straight
    });
    const clock = manual ? 0 : i + t;
    set('float', 'transform', tr(w - 45 + 3 * Math.sin(clock * 2), h - 63 - clock * 4));
    const showReflected = tir || i === 4 && t > .15;
    const ratio = tir ? 1 : .5 * (((nFrom() * Math.cos(inc) - nTo() * Math.cos(out)) / (nFrom() * Math.cos(inc) + nTo() * Math.cos(out))) ** 2 + ((nTo() * Math.cos(inc) - nFrom() * Math.cos(out)) / (nTo() * Math.cos(inc) + nFrom() * Math.cos(out))) ** 2);
    function nFrom() {
      return up ? n : 1;
    }
    function nTo() {
      return up ? 1 : n;
    }
    showRay('return', 'outBack', -a, b, R, false);
    showRay('through', 'outSky', x, y, L, false);
    const atLimit = Math.abs(q - 1) < 1e-9;
    fade('escape', tir ? 0 : (.18 + .82 * emerge) * (i === 4 ? 1 - smooth(t, .02, .15) : 1));
    fade('mirror', inc < .03 ? 0 : Math.min(1, (.064 + .9 * Math.sqrt(ratio)) * (manual ? 1 : emerge) + .06 * reflect));
    sector('i', -1, side, inc, tick, fmt(angle, i === 2), manual && angle < 40);
    sector('o', 1, showReflected ? side : -side, showReflected ? inc : out, showReflected ? reflect : i === 4 ? 1 - smooth(t, 0, .15) : fan, fmt((showReflected ? inc : out) / rad), manual && !showReflected && out < 40 * rad);
    showRay('beam', 'inArrow', a, b, r, true);
    set('lamp', 'transform', tr(r * a, r * b) + ' rotate(' + front(-a, -b) + ')');
    const pulse = i === 0 ? smooth(t, .05, .62) : i === 1 ? smooth(t, .25, .68) : i === 4 ? smooth(t, .45, .9) : smooth(t, .18, .84);
    const travel = i === 0 ? -(r - 26) * (1 - pulse) : pulse * (tir ? R : L);
    const px = i === 0 ? -a : tir ? -a : x,
      py = i === 0 ? -b : tir ? b : y;
    set('tracer', 'transform', tr(px * travel, py * travel));
    fade('tracer', manual ? 0 : Math.sin(Math.PI * pulse) ** .48);
    const beat = i === 0 ? smooth(t, .55, .91) : i === 4 ? smooth(t, .08, .46) : 0;
    attrs('ring', {
      r: 5 + beat * 19,
      opacity: Math.sin(Math.PI * beat) * .9
    });
    const tag = tir ? '全反射' : atLimit ? '临界角' : i === 1 ? '若不拐弯' : '';
    const tagStrength = tir ? reflect : atLimit ? manual ? 1 : edge : i === 1 ? straight : 0;
    const col = tag === '若不拐弯' ? -1 : 1;
    const cy = tag === '若不拐弯' ? -h * .68 : -h * .47;
    const cx = tag === '若不拐弯' ? -28 : atLimit ? 65 : 33;
    attrs('caption', {
      x: cx,
      y: cy,
      'text-anchor': col < 0 ? 'end' : 'start'
    });
    set('lead', 'd', tag === '若不拐弯' ? 'M-22 ' + (cy - 5) + 'L' + (-a * direct - 5) + ' ' + (cy - 5) : 'M' + (cx + 15) + ' ' + (cy + 7) + 'L' + (tir ? 6 : cx + 15) + ' -9');
    text('caption', tag);
    fade('note', tagStrength);
    text('read', fmt(angle));
    const value = (up ? '从水向空气' : '从空气向水') + '，入射角 ' + fmt(angle) + (tir ? '，全反射，反射角 ' : '，折射角 ') + fmt((tir ? inc : out) / rad);
    if (nodes.range.value !== angle.toFixed(1)) nodes.range.value = angle.toFixed(1);
    if (svg.getAttribute('aria-label') !== value) svg.setAttribute('aria-label', value);
    set('range', 'aria-valuetext', value);
    set('up', 'aria-pressed', up);
    set('down', 'aria-pressed', !up);
    if (nodes.crit.hidden === up) nodes.crit.hidden = !up;
  }

  function draw(i: number, t: number) {
    let angle = 30;
    if (i === 2) angle += 15 * smooth(t, .12, .8);
    if (i === 3) {
      const start = Math.asin(n * Math.sin(45 * rad));
      const u = smooth(t, .06, .77);
      angle = Math.asin(Math.sin(start + (Math.PI / 2 - start) * u) / n) / rad;
    }
    if (i === 4) angle = critical + (62 - critical) * smooth(t, .15, .77);
    Object.assign(state, {
      i,
      t,
      angle,
      up: true
    });
    render();
  }

  function explore(angle, up = state.up) {
    angle = Math.round(Math.max(0, Math.min(85, angle)) * 10) / 10;
    if (up && angle === 48.6) angle = critical;
    Object.assign(state, {
      i: -1,
      t: 0,
      up,
      angle
    });
    render();
    const out = Math.asin(Math.min(1, Math.sin(angle * rad) * (up ? n : 1 / n))) / rad;
    const detail = {
      name: '自由探索',
      plain: '',
      explain: '',
      look: '试着拖动手电筒，观察光穿过水面时的方向。'
    };
    if (angle === 0) {
      detail.explain = '光垂直射向水面，入射角和折射角都是 0°，光穿过水面时方向不变。';
      detail.plain = '正对着水面照，光会沿着原来的方向直走。稍微歪一下，拐弯就看得出来了。';
    } else if (!up) {
      detail.explain = '从空气照进水中，入射角为 ' + fmt(angle) + '，折射角约为 ' + fmt(out) + '。光偏向法线，不会发生全反射。';
      detail.plain = '从岸上往水里照，光一进水就变得更直立了。把手电筒再放平些，依然有光进入水中。';
    } else if (angle > critical) {
      detail.look = '比较水下两束光各自与竖直虚线形成的角度。';
      detail.explain = '入射角 ' + fmt(angle) + ' 超过临界角，发生全反射。光留在水中，反射角也是 ' + fmt(angle) + '。';
      detail.plain = '这时水面就像镜面，光怎么斜着上去，就怎么斜着回来。试着把手电筒立起来一点。';
    } else if (angle === critical) {
      detail.look = steps[3].look;
      detail.explain = steps[3].explain;
      detail.plain = steps[3].plain;
    } else {
      detail.explain = '光从水射向空气，入射角为 ' + fmt(angle) + '，折射角约为 ' + fmt(out) + '，折射光偏离法线。';
      detail.plain = '越斜着往上照，光离开水后越贴近水面。把角度调到临界角，看看它还能不能往上走。';
    }
    onExplore(detail);
  }
  nodes.up.onclick = () => explore(state.angle, true);
  nodes.down.onclick = () => explore(state.angle, false);
  nodes.crit.onclick = () => explore(critical, true);
  nodes.range.oninput = () => explore(Number(nodes.range.value));
  nodes.lamp.onpointerdown = e => {
    if (drag !== null) return;
    drag = e.pointerId;
    nodes.lamp.setPointerCapture(drag);
    explore(state.angle);
  };
  nodes.lamp.onpointermove = e => {
    if (drag !== e.pointerId) return;
    const rect = svg.getBoundingClientRect();
    const x = Math.max(0, rect.left + rect.width / 2 - e.clientX);
    const y = Math.max(0, (e.clientY - rect.top - rect.height / 2) * (state.up ? 1 : -1));
    if (x + y > 5) explore(Math.atan2(x, y) / rad);
  };
  nodes.lamp.onlostpointercapture = e => {
    if (e.pointerId === drag) drag = null;
  };
  layout();
  const observer = new ResizeObserver(layout);
  observer.observe(svg);
  return {
    draw,
    destroy() {
      observer.disconnect();
      nodes.up.onclick = nodes.down.onclick = nodes.crit.onclick = null;
      nodes.range.oninput = null;
      nodes.lamp.onpointerdown = nodes.lamp.onpointermove = nodes.lamp.onlostpointercapture = null;
    }
  };
}
