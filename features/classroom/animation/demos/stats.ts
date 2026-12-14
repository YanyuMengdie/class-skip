import type { AnimationStep } from '../types';

export function createScene(root: HTMLElement, onExplore: (step: AnimationStep) => void) {
  const q = s => root.querySelector(s);
  const svg = q('.ms-v'),
    grid = q('#ts-grid'),
    band = q('#ts-band'),
    shade = q('#ts-band rect'),
    bracket = q('#ts-band path');
  const chip = q('#ts-mean'),
    label = q('#ts-mean text'),
    trace = q('#ts-trace'),
    count = q('#ts-count'),
    sd = q('#ts-sd');
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-n]')];
  const create = (node, tag, attrs = {}) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    node.append(el);
    return el;
  };
  const clip = t => Math.max(0, Math.min(1, t)),
    mix = (a, b, t) => a + (b - a) * t;

  function ease(t, a = 0, b = 1) {
    const p = clip((t - a) / (b - a));
    return p * p * (3 - 2 * p);
  }
  const fmt = x => String(+x.toFixed(2));
  const set = (el, key, val) => {
    if (el.getAttribute(key) !== String(val)) el.setAttribute(key, val);
  };
  const say = (el, txt) => {
    if (el.textContent !== txt) el.textContent = txt;
  };
  const move = (el, x, y, k = 1) => set(el, 'transform', 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ') scale(' + k.toFixed(3) + ')');
  const show = (el, bool) => set(el, 'display', bool ? 'inline' : 'none');

  function tooltip(target: SVGElement, message: string) {
    const title = target.querySelector('title') ?? create(target, 'title');
    say(title, message);
  }
  const people = Array.from({
    length: 64
  }, (_, i) => {
    const g = create(q('#ts-crowd'), 'g');
    const halo = create(g, 'circle', {
      r: 25,
      class: 'ms-halo'
    });
    const face = create(g, 'use', {
      href: '#ts-' + 'abcd'[i % 4]
    });
    const grade = create(g, 'text', {
      y: 39,
      'text-anchor': 'middle'
    });
    return {
      g,
      halo,
      face,
      grade
    };
  });
  const cords = people.slice(0, 4).map(() => {
    const line = create(q('#ts-strings'), 'path', {
      class: 'ms-strand'
    });
    const bead = create(q('#ts-strings'), 'circle', {
      r: 4.6,
      fill: 'var(--ms-person)'
    });
    return {
      line,
      bead
    };
  });
  const balls = Array.from({
    length: 100
  }, () => create(q('#ts-rain'), 'circle', {
    r: 1,
    fill: 'var(--ms-point)'
  }));
  const bead = create(q('#ts-rain'), 'path', {
    d: 'M0-1.25L1.25 0L0 1.25L-1.25 0Z',
    fill: 'var(--ms-new)'
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0,
    scale,
    frames = new Map(),
    n = 4,
    first = 1517,
    amount = 0,
    run = 0,
    view = {
      i: 0,
      t: 0
    },
    mode = 'play';

  function resize() {
    const w = Math.round(svg.getBoundingClientRect().width);
    if (!w || w === width) return;
    width = w;
    frames.clear();
    const pad = Math.max(19, width * .04);
    scale = val => pad + (width - 2 * pad) * (val - 36) / 48;
    set(svg, 'viewBox', '0 0 ' + width + ' 281');
    set(svg, 'height', 281);
    set(sd, 'x', width - 3);
    grid.replaceChildren();
    create(grid, 'line', {
      x1: pad - 7,
      x2: width - pad + 7,
      y1: 229,
      y2: 229,
      stroke: 'var(--ms-rule)'
    });
    for (let v = 36; v <= 84; v += 6) {
      const x = scale(v);
      create(grid, 'line', {
        x1: x,
        x2: x,
        y1: v === 60 ? 110 : 145,
        y2: 233,
        stroke: 'var(--ms-rule)',
        'stroke-dasharray': v === 60 ? '4 3' : '2 5',
        opacity: v === 60 ? 1 : .48
      });
      if (width > 450 || v % 12 === 0) {
        const txt = create(grid, 'text', {
          x,
          y: 248,
          'text-anchor': 'middle',
          class: v === 60 ? '' : 'ms-tick annotation'
        });
        txt.textContent = v === 60 ? '60 分' : String(v);
      }
    }
  }
  // Stable draws keep the worked examples (54, 66) consistent on replay.

  function group(id, num) {
    let seed = Math.imul(id + 11, 0x9e3779b1);
    function roll() {
      seed = seed + 0x6D2B79F5 | 0;
      let v = Math.imul(seed ^ seed >>> 15, 1 | seed);
      v ^= v + Math.imul(v ^ v >>> 7, 61 | v);
      return Math.floor(((v ^ v >>> 14) >>> 0) * 5 / 4294967296);
    }
    // Each score is 36 + 6 times the sum of two independent draws from 0..4.
    const data = Array.from({
      length: num
    }, () => 36 + 6 * (roll() + roll()));
    return {
      id,
      data,
      x: 0,
      y: 0,
      r: 0,
      value: data.reduce((a, b) => a + b, 0) / num
    };
  }

  function batch(size, offset = 1517) {
    const key = offset + '-' + size;
    if (frames.has(key)) return frames.get(key);
    const groups = Array.from({
      length: 100
    }, (_, i) => group(offset + i, size));
    let r = width < 450 ? 4 : 5;
    for (;;) {
      const rows = [],
        d = 2.36 * r;
      for (const b of groups) {
        b.x = scale(b.value);
        let j = rows.findIndex(xs => xs.every(a => Math.abs(a - b.x) >= d));
        if (j < 0) {
          j = rows.length;
          rows.push([]);
        }
        rows[j].push(b.x);
        b.y = 226 - r - j * d;
        b.r = r;
      }
      if (rows.length * d <= 88 || r < .6) break;
      r *= .94;
    }
    const b = {
      groups,
      n: size,
      se: 12 / Math.sqrt(size)
    };
    if (frames.size >= 8) frames.delete(frames.keys().next().value);
    frames.set(key, b);
    return b;
  }

  function personPosition(i, size) {
    const cols = size === 4 ? 4 : size === 16 ? 8 : 16;
    const rows = size / cols;
    const cw = Math.min((width - 8) / cols, 158 * (4 / cols) ** .6);
    const x = width / 2 + (i % cols + .5 - cols / 2) * cw;
    return {
      x,
      y: size === 4 ? 29 : 4 + (Math.floor(i / cols) + .5) * (76 / rows),
      k: size === 4 ? 1 : size === 16 ? .68 : .34
    };
  }

  function portray(a, b, m, groupIndex, change = 0, scan = false) {
    const end = (m < .5 ? a : b).groups[groupIndex];
    for (let i = 0; i < 64; i++) {
      const p = people[i];
      if (i >= Math.max(a.n, b.n)) {
        show(p.g, false);
        continue;
      }
      const last = personPosition(i, a.n),
        next = personPosition(i, b.n);
      const strength = i >= a.n ? ease(m, 0.05 + .32 * i / b.n, 1) : i >= b.n ? 1 - m : 1;
      if (strength <= 0) {
        show(p.g, false);
        continue;
      }
      show(p.g, true);
      const f = scan ? Math.max(0, 1 - Math.abs(change * 4 - i - .5) * 1.65) : 0;
      const pulse = !scan && change > 0 ? Math.sin(Math.PI * ease(change, i * .075, .66 + i * .075)) : 0;
      const x = i >= a.n ? next.x : i >= b.n ? last.x : mix(last.x, next.x, m);
      const y = i >= a.n ? next.y : i >= b.n ? last.y : mix(last.y, next.y, m);
      const k = (i >= a.n ? next.k : i >= b.n ? last.k : mix(last.k, next.k, m)) * strength;
      move(p.g, x, y - (3 * f + 5 * pulse) * k, k * (1 + .1 * f - .16 * pulse));
      set(p.halo, 'opacity', String(.4 + f * .6));
      show(p.halo, i < 4 && k > .72);
      const independent = i < 4 && (a.n === 4 || b.n === 4);
      show(p.grade, independent);
      if (independent) {
        set(p.grade, 'opacity', a.n === b.n ? 1 : clip(a.n === 4 ? 1 - m * 3 : m * 3 - 2));
        const which = change && !scan && change < .32 + i * .075 ? Math.max(0, groupIndex - 1) : groupIndex;
        say(p.grade, b.groups[which].data[i] + ' 分');
      }
      const grade = end.data[i];
      if (grade !== undefined) tooltip(p.g, '第 ' + (i + 1) + ' 人 · ' + grade + ' 分');
    }
  }

  function link(x, text, travel, strength = 1) {
    const cx = Math.max(65, Math.min(width - 65, x));
    move(chip, cx, 109);
    say(label, text);
    cords.forEach(({
      line,
      bead
    }, i) => {
      const x0 = personPosition(i, 4).x;
      set(line, 'd', 'M' + x0 + ' 77C' + x0 + ' 94 ' + cx + ' 79 ' + cx + ' 108');
      set(line, 'opacity', strength);
      const t = ease(travel, 0, .92 + i * .025);
      const y = 77 * (1 - t) ** 3 + 3 * 94 * (1 - t) ** 2 * t + 3 * 79 * (1 - t) * t * t + 108 * t ** 3;
      move(bead, mix(x0, cx, ease(t)), y, 1 - .4 * t);
      set(bead, 'opacity', strength * (1 - ease(t, .68, 1)));
    });
  }

  function plot(a, b, m, progress, fall, showBand, shift = 0) {
    const target = Math.max(0, Math.ceil(progress) - 1);
    const settled = Math.floor(progress);
    const se = mix(a.se, b.se, m);
    const r = scale(60 + se) - scale(60),
      left = width / 2 - r;
    set(band, 'opacity', showBand);
    set(shade, 'x', left);
    set(shade, 'width', r * 2);
    set(bracket, 'd', 'M' + left + ' 233v-5h' + 2 * r + 'v5');
    for (let i = 0; i < 100; i++) {
      const dot = balls[i];
      if (i >= target || progress <= 0) {
        show(dot, false);
        continue;
      }
      show(dot, true);
      const one = a.groups[Math.min(99, i + shift)],
        two = b.groups[i];
      const arriving = i >= 2 && i < 99 ? ease(progress - i, 0, Math.min(6, 100 - i)) : 1;
      const x = mix(one.x, two.x, m);
      const y = mix(one.y, two.y, m);
      move(dot, mix(width / 2, x, arriving), mix(122, y, arriving), mix(one.r, two.r, m) * arriving);
      set(dot, 'opacity', .79);
      tooltip(dot, '第 ' + (i + 1) + ' 组 · ' + fmt(two.value) + ' 分');
    }
    show(trace, progress > 0 && fall > 0);
    show(bead, progress > 0 && fall > 0);
    if (progress > 0) {
      const one = a.groups[target],
        two = b.groups[target];
      const ax = mix(one.x, two.x, m),
        x = mix(Math.max(65, Math.min(width - 65, ax)), ax, fall);
      const y = mix(121, mix(one.y, two.y, m), fall);
      set(trace, 'd', 'M' + Math.max(65, Math.min(width - 65, ax)) + ' 123L' + x + ' ' + Math.max(123, y - 5));
      move(bead, x, y, mix(5, progress <= 2 ? 5 : mix(one.r, two.r, m), fall));
      tooltip(bead, '本组均值 ' + fmt(two.value) + ' 分');
    }
    say(count, progress === 0 ? '每点代表一组均值' : '已收集 ' + settled + ' 个均值');
    say(sd, m > 0 && m < 1 && a.n !== b.n ? '重新计算标准误…' : showBand > .01 ? '理论标准误 ' + fmt(se) + ' 分' : '总体均值 60 分');
  }

  function select(size) {
    n = size;
    buttons.forEach(b => set(b, 'aria-pressed', +b.dataset.n === size));
  }

  function sizes(a, b, m, num, shift = 0) {
    const j = num - 1;
    select(m < .5 ? a.n : b.n);
    portray(a, b, m, j);
    const one = a.groups[j],
      two = b.groups[j];
    const mx = mix(one.x, two.x, m);
    link(mx, m > 0 && m < 1 ? '重新取平均' : '均值 ' + fmt(m === 0 ? one.value : two.value) + ' 分', 1);
    plot(a, b, m, num, 1, 1, shift);
  }

  function paint(i, t) {
    if (!width) return;
    const a = batch(4);
    select(4);
    if (i === 0) {
      portray(a, a, 1, 0, ease(t, .06, .92), true);
      link(width / 2, '平均几分？', 0, .18 + .8 * ease(t, .6, .93));
      plot(a, a, 1, 0, 0, 0);
      amount = 0;
    } else if (i === 1 || i === 2) {
      const j = i - 1,
        prev = a.groups[0],
        cur = a.groups[j];
      const p = i === 1 ? ease(t, .12, .49) : ease(t, .27, .59),
        d = i === 1 ? ease(t, .62, .88) : ease(t, .66, .93);
      const c = i === 2 ? ease(t, .03, .3) : 0;
      portray(a, a, 1, j, c);
      const mx = mix(i === 1 ? width / 2 : prev.x, cur.x, p);
      const text = i === 2 && c < .15 ? '均值 54 分' : p < .1 ? '平均几分？' : p < .9 ? String(cur.value * 4) + ' ÷ 4' : '均值 ' + fmt(cur.value) + ' 分';
      link(mx, text, p);
      const landed = d === 0 ? j : i;
      plot(a, a, 1, landed, d === 0 && j === 1 ? 1 : d, 0);
      amount = Math.max(1, landed);
    } else if (i === 3) {
      const p = ease(t, .1, .88),
        total = 2 + p * 98;
      const side = t < .09 ? 1 : 99;
      portray(a, a, 1, side);
      const mx = p === 1 ? a.groups[99].x : p === 0 ? a.groups[1].x : width / 2;
      link(mx, p === 0 ? '均值 66 分' : p === 1 ? '均值 54 分' : '每组取平均', 1);
      plot(a, a, 1, total, p === 0 ? 1 : ease(t, .88, .945), ease(t, .88, 1));
      amount = Math.floor(total);
    } else {
      const b = batch(16),
        c = batch(64);
      if (t <= .52) sizes(a, b, ease(t, .12, .37), 100);else sizes(b, c, ease(t, .55, .82), 100);
      amount = 100;
    }
  }

  function draw(i: number, t: number) {
    cancelAnimationFrame(run);
    mode = 'play';
    view = {
      i,
      t
    };
    first = 1517;
    if (!width) resize();
    paint(i, t);
  }

  function free(size, add) {
    if (!width) resize();
    if (!width) return;
    cancelAnimationFrame(run);
    mode = 'free';
    const before = batch(n, first),
      oldAmount = amount;
    if (add === 1) {
      if (amount < 100) amount++;else first++;
    } else {
      if (add === 100) first += 100;
      amount = 100;
    }
    select(size);
    const next = batch(size, first),
      last = next.groups[amount - 1];
    const span = add === 100 ? 1900 : 1450;
    const start = performance.now();
    const step = now => {
      if (mode !== 'free') return;
      const t = reduced.matches ? 1 : clip((now - start) / span);
      if (t === 1) sizes(next, next, 1, amount);else if (add === 1) {
        const p = ease(t, .08, .39);
        portray(next, next, 1, amount - 1, ease(t, 0, .23));
        link(last.x, p < .7 ? '求平均' : '均值 ' + fmt(last.value) + ' 分', p);
        plot(before, next, ease(t, 0, .55), amount, ease(t, .4, .95), 1, oldAmount === 100 ? 1 : 0);
      } else if (add === 100 || oldAmount < 100) {
        const p = ease(t, .02, .93);
        portray(before, next, p, 99);
        link(width / 2, '每组取平均', 1);
        plot(next, next, 1, p * 100, 0, 1);
      } else sizes(before, next, ease(t, .04, .88), amount);
      if (t < 1) run = requestAnimationFrame(step);
    };
    step(start);
    const newSe = fmt(next.se);
    const context = add === 1 ? {
      look: '看新落下的菱形点，和以前的点比一比。',
      explain: '这组 ' + size + ' 人的均值是 ' + fmt(last.value) + ' 分，和总体均值 60 分相差 ' + fmt(Math.abs(last.value - 60)) + ' 分。',
      plain: '再抽一次，得到的平均分可能就变了。标准误描述很多次抽样的波动，不是这一次差了几分。'
    } : {
      look: '对比点堆的宽窄。底色标出总体均值上下各一个标准误。',
      explain: '每组 ' + size + ' 人时，均值的理论标准误是 ' + newSe + ' 分。这里显示最近 100 组均值。',
      plain: add ? '再做 100 次调查，会换一批点。每组人数没变，所以理论上平均分波动的幅度仍然一样。' : '拿 4 人和 64 人的组比一比。每组人多了，一个特别高或特别低的分数就没那么能左右结果了。'
    };
    onExplore({
      name: '自由探索',
      ...context
    });
  }
  buttons.forEach(b => b.onclick = () => free(+b.dataset.n, 0));
  root.querySelectorAll<HTMLButtonElement>('[data-add]').forEach(b => b.onclick = () => free(n, +b.dataset.add));
  const observer = new ResizeObserver(() => {
    const original = width;
    resize();
    if (width === original) return;
    if (mode === 'play') paint(view.i, view.t);else {
      cancelAnimationFrame(run);
      const b = batch(n, first);
      sizes(b, b, 1, amount);
    }
  });
  observer.observe(root);
  resize();
  paint(0, 0);
  return {
    draw,
    destroy() {
      observer.disconnect();
      cancelAnimationFrame(run);
      root.querySelectorAll('button').forEach(b => b.onclick = null);
    }
  };
}
