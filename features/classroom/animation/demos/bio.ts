import { demos } from './captions';

export function createScene(root: HTMLElement) {
  const q = (id: string) => root.querySelector<SVGElement>('#nb-' + id);
  const node = (tag, props, parent) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const key in props) el.setAttribute(key, String(props[key]));
    parent.appendChild(el);
    return el;
  };
  const lead = 'M181 -12C180 30 121 63 120 111C120 171 198 187 268 187L309 187';
  const end = 'L449 187C528 187 586 162 586 125C586 81 535 62 461 58C385 54 337 7 304 -19';
  const fixed = x => x.toFixed(2);
  // Two rows of phospholipids, offset along the normal of the membrane path.

  function lipidChain(curve, group, top, qty = 0) {
    const len = curve.getTotalLength(),
      n = qty || Math.floor(len / 6.6);
    let tails = '',
      heads = '';
    for (let i = 0; i < n; i++) {
      const z = (i + .5) * len / n,
        center = curve.getPointAtLength(z),
        v = curve.getPointAtLength(z + .18);
      const a = Math.atan2(v.y - center.y, v.x - center.x),
        nx = -Math.sin(a),
        ny = Math.cos(a);
      for (const sign of [-1, 1]) {
        const x = center.x + sign * nx * 6.2,
          y = center.y + sign * ny * 6.2;
        heads += 'M' + fixed(x - 2.7) + ' ' + fixed(y) + 'a2.7 2.7 0 1 1 5.4 0a2.7 2.7 0 1 1 -5.4 0';
        for (const leg of [-1.1, 1.1]) {
          tails += 'M' + fixed(x + leg * ny) + ' ' + fixed(y - leg * nx) + 'l' + fixed(-sign * nx * 5.6 + ny * .6) + ' ' + fixed(-sign * ny * 5.6 - nx * .6);
        }
      }
    }
    node('path', {
      d: tails,
      stroke: 'var(--paper)',
      'stroke-opacity': .68,
      'stroke-width': 1.1,
      fill: 'none'
    }, group);
    node('path', {
      d: heads,
      fill: top ? 'var(--pre)' : 'var(--post)',
      'fill-opacity': .68,
      stroke: top ? 'var(--deep)' : 'var(--bronze)',
      'stroke-width': .65
    }, group);
  }
  lipidChain(q('back'), q('lower'), false);
  const lens = q('camera'),
    front = q('front'),
    surface = q('lipids');
  const arc = node('path', {
    visibility: 'hidden'
  }, surface);
  for (const d of [lead, 'M411 187' + end]) {
    arc.setAttribute('d', d);
    lipidChain(arc, surface, true);
  }
  const patch = node('g', {}, surface);
  const clamp = x => Math.max(0, Math.min(1, x));
  const ease = x => clamp(x) * clamp(x) * (3 - 2 * clamp(x));
  const f = (t, a, b) => ease((t - a) / (b - a)),
    lerp = (a, b, t) => a + (b - a) * t;
  const slide = (el, x, y, angle = 0, scale = 1) => el.setAttribute('transform', 'translate(' + fixed(x) + ' ' + fixed(y) + ') rotate(' + fixed(angle) + ') scale(' + scale + ')');
  const ghost = (e, p) => e.style.opacity = clamp(p);
  const split = (part, amount) => {
    q(part + '-l').setAttribute('transform', 'translate(' + -amount + ' 0)');
    q(part + '-r').setAttribute('transform', 'translate(' + amount + ' 0) scale(-1 1)');
  };
  let mem = -1;
  // Redraw only the small patch occupied by the fusing vesicle.

  function fusion(p) {
    const v = Math.round(p * 144) / 144;
    if (mem === v) return;
    mem = v;
    const left = 346 - 13 * v,
      base = 360 - 15 * v;
    const out = 315 - 6 * v,
      top = 106 - v,
      mid = 179 - 10 * v;
    const neck = v === 0 ? 'L411 187' : 'C340 187 ' + base + ' 185 ' + left + ' ' + mid + 'C' + out + ' 156 318 ' + top + ' 360 ' + top + 'C402 ' + top + ' ' + (720 - out) + ' 156 ' + (720 - left) + ' ' + mid + 'C' + (720 - base) + ' 185 380 187 411 187';
    front.setAttribute('d', lead + neck + end);
    arc.setAttribute('d', 'M309 187' + neck);
    patch.replaceChildren();
    lipidChain(arc, patch, true, v === 0 ? 15 : 48);
  }
  const ions = [[270, 219, 307, 141], [247, 233, 300, 159], [292, 230, 280, 127], [313, 217, 285, 147]].map(c => ({
    c,
    el: node('use', {
      href: '#nb-standby'
    }, q('calciums'))
  }));
  const drops = [[347, 158, 339, 213], [374, 158, 379, 217], [380, 140, 412, 219], [340, 140, 308, 228], [360, 139, 367, 199], [346, 124, 325, 202], [374, 124, 397, 201], [360, 164, 357, 226], [360, 117, 360, 182]].map(c => ({
    c,
    el: node('use', {
      href: '#nb-tr'
    }, q('release'))
  }));
  const na = [[359, 265, 359, 385], [352, 240, 339, 353], [370, 259, 381, 365], [368, 230, 360, 338]].map(c => ({
    c,
    el: node('circle', {
      r: 5.9,
      fill: 'url(#nb-na)',
      stroke: 'var(--bronze)',
      'stroke-width': .8
    }, q('naions'))
  }));
  const curve = q('axon') as SVGPathElement,
    len = curve.getTotalLength(),
    stage = root.querySelector('.nbstage');
  const callouts = [0, 1, 2].map(() => {
    const text = document.createElement('span');
    stage.append(text);
    const line = node('path', {}, q('arrows')),
      dot = node('circle', {
        r: 3,
        fill: 'var(--outline)',
        stroke: 'none'
      }, q('arrows'));
    return {
      text,
      line,
      dot
    };
  });
  const steps = demos.bio.steps;
  const cameras = [[360, 202.5, 1], [301, 176, 1.74], [348, 170, 1.9], [362, 235, 1.66], [360, 269, 1.5]];
  let prev = -1;

  function draw(i: number, t: number) {
    const u = i + t,
      p = i === 0 ? 0 : f(t, 0, .24),
      back = i === 4 ? f(t, .71, .99) : 0;
    const [cx, cy, z] = cameras[i].map((a, k) => lerp(lerp(cameras[Math.max(i - 1, 0)][k], a, p), cameras[0][k], back));
    const dx = 360 - cx * z,
      dy = 202.5 - cy * z;
    lens.setAttribute('transform', 'translate(' + dx + ' ' + dy + ') scale(' + z + ')');
    if (prev !== i) {
      root.querySelector('.nbimage').setAttribute('aria-label', steps[i].name + '。' + steps[i].explain);
      prev = i;
    }
    ghost(q('detail'), 1 - .62 * f(u, .92, 1.25) * (1 - back));
    const signal = f(u, .07, .79),
      pos = curve.getPointAtLength(len * signal);
    q('wave').setAttribute('stroke-dasharray', signal * 100 + ' 105');
    slide(q('glow'), pos.x, pos.y);
    ghost(q('glow'), 1 - f(u, 1.06, 1.4));
    ghost(q('electric'), 1 - .83 * f(u, 1, 1.28));
    ghost(q('bracket'), 1 - f(u, .96, 1.08));
    const door = f(u, 1.16, 1.33) - f(u, 1.87, 2.07);
    split('pore', door * 7.2);
    ghost(q('ionpath'), door * .65);
    ions.forEach(({
      c: [x, y, endX, endY],
      el
    }, j) => {
      const a = f(u, 1.22 + j * .115, 1.65 + j * .115);
      const xx = lerp(x, 268, f(a, 0, .2)) + (endX - 268) * f(a, .67, 1);
      const yy = lerp(y, 216, f(a, 0, .19)) - 62 * f(a, .18, .72) + (endY - 154) * f(a, .71, 1);
      slide(el, xx, yy);
      ghost(el, 1 - .82 * f(u, 2.14, 2.64));
    });
    const dock = f(u, 1.88, 2.27),
      fuse = f(u, 2.29, 2.59);
    slide(q('vesicle'), 360, 130 + 13 * dock);
    ghost(q('vesicle'), 1 - f(u, 2.281, 2.34));
    fusion(fuse);
    const bind = f(u, 3.24, 3.78),
      open = f(u, 3.79, 4.13);
    split('half', 8 * open);
    drops.forEach(({
      c: [x, y, bx, by],
      el
    }, j) => {
      const delay = [.06, .07, .12, .13, .17, .20, .22, 0, .25][j];
      const a = f(u, 2.44 + delay, 2.77 + delay * .9);
      const next = f(u, 3.1, 3.85),
        d = j < 2 ? bind : next;
      const endX = j < 2 ? 360 + (j === 0 ? -1 : 1) * (20 + 8 * open) : [0, 0, 447, 282, 370, 312, 419, 353, 357][j];
      const endY = j < 2 ? 241 : [0, 0, 240, 246, 211, 212, 225, 224, 191][j];
      const through = [-10, 10, 14, -14, 1, -11, 11, 0, 0][j];
      const xx = lerp(x, 360 + through, f(a, 0, .43)) + (bx - 360 - through) * f(a, .58, 1) + (endX - bx) * d;
      const yy = lerp(y - 13 + 13 * dock, by, a) + (endY - by) * d;
      const ripple = (1.4 + j % 3) * Math.sin(Math.PI * d);
      slide(el, xx + Math.sin(d * 8 + j) * ripple, yy + Math.cos(d * 5 + j) * ripple, lerp(j * 29, j < 2 ? 180 : j * 29 + 106, a) + Math.sin(d * 6) * ripple * 4, .95);
    });
    ghost(q('current'), f(u, 4.02, 4.21));
    ghost(q('downline'), f(u, 4.18, 4.39) * .75);
    na.forEach(({
      c: [x, y, x1, y1],
      el
    }, j) => {
      const a = f(u, 4.13 + .106 * j, 4.46 + .106 * j);
      ghost(el, f(u, 4.055 + .106 * j, 4.135 + .106 * j));
      slide(el, lerp(x, 360, f(a, 0, .2)) + (x1 - 360) * f(a, .67, 1), lerp(y, 270, f(a, 0, .2)) + 58 * f(a, .17, .69) + (y1 - 328) * f(a, .65, 1));
    });
    q('potential').setAttribute('stroke-dasharray', 100 * f(u, 4.44, 4.86) + ' 105');
    const target = [[187, 244, 24, 49], [268, 187, 47, 40], [360, 142, 51, 51], [360, 248, 50, 27], [360, 304, 42, 39]][i];
    const ring = q('ring');
    slide(ring, target[0], target[1], -8);
    ring.setAttribute('rx', String(target[2]));
    ring.setAttribute('ry', String(target[3]));
    ring.setAttribute('stroke-dasharray', 98 * f(t, i === 0 ? .55 : .08, i === 0 ? .9 : .29) + ' 110');
    ghost(ring, .76 * f(t, i === 0 ? .54 : .07, i === 0 ? .56 : .1) * (1 - f(t, i === 0 ? .92 : .41, i === 0 ? 1 : .59)));
    const annotations: [string, number, string, number, number][][] = [[['l', 59, '发送端', 190, 70], ['l', 244, '突触间隙', 187, 244], ['r', 361, '接收端', 462, 352]], [['l', 176, '钙通道', 240, 188], ['l', 340, '钙离子', 247, 233], ['r', 68, '突触小泡', 393, 130]], [['l', 78, '突触小泡', 328, 133], ['r', 309, '神经递质', lerp(382, 413, f(u, 2.56, 2.93)), lerp(151, 217, f(u, 2.56, 2.93))]], [['l', 95, '神经递质', lerp(334, 337, bind), lerp(213, 240, bind)], ['r', 255, '受体', 395, 266]], [['l', 114, '递质', 332, 240], ['r', 196, '打开的通道', 393, 290], ['l', 328, '钠离子', 350, 344]]];
    callouts.forEach(({
      text,
      line,
      dot
    }, k) => {
      const row = annotations[i][k],
        visible = !!row;
      [text, line, dot].forEach(el => el.style.display = visible ? '' : 'none');
      if (!row) return;
      const [side, sy, label, x, y] = row,
        tx = x * z + dx,
        ty = y * z + dy;
      if (text.textContent !== label) {
        text.textContent = label;
      }
      text.className = 'nbtag ' + side;
      text.style.top = sy / 4.05 + '%';
      const start = side === 'l' ? 72 : 648,
        elbow = side === 'l' ? Math.min(175, tx - 45) : Math.max(545, tx + 45);
      line.setAttribute('d', 'M' + start + ' ' + sy + 'H' + elbow + 'L' + tx + ' ' + ty);
      dot.setAttribute('cx', tx);
      dot.setAttribute('cy', ty);
      let alpha = i === 0 ? 1 : f(t, .13, .28);
      if (i === 1 && k === 1) alpha *= 1 - f(t, .34, .45);
      if (i === 4 && k === 2) alpha *= f(t, .36, .52);
      if (i < 4) alpha *= 1 - f(t, .92, 1);
      [text, line, dot].forEach(el => ghost(el, alpha));
    });
  }
  draw(0, 0);
  return {
    draw
  };
}
