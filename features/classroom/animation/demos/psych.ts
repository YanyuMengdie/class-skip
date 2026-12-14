import type { AnimationStep } from '../types';

export function createScene(root: HTMLElement, onExplore: (step: AnimationStep) => void) {
  const svg = root.querySelector('.ps-scene');
  const by = (name: string) => root.querySelector<SVGElement | HTMLElement>('#ps-' + name);
  const F = n => Math.round(n * 100) / 100;
  const attr = (e, k, v) => {
    const s = String(v);
    if (e.getAttribute(k) !== s) e.setAttribute(k, s);
  };
  const move = (e, x, y, s = '') => attr(e, 'transform', 'translate(' + F(x) + ' ' + F(y) + ')' + s);
  const fade = (e, a) => attr(e, 'opacity', F(Math.min(1, Math.max(0, a))));
  const tween = (t, a, b) => {
    const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const lerp = (t, a, b, c, d) => tween(t, a, b) - tween(t, c, d);
  const text = (e, msg) => {
    if (e.textContent !== msg) e.textContent = msg;
  };
  const pose = (e, k) => e.querySelector('.ps-' + k);

  function puppet(name) {
    const e = by(name),
      node = by('actor').cloneNode(true) as SVGGElement;
    node.removeAttribute('id');
    e.append(node);
    for (const k of name === 'girl' ? ['curls', 'stripes'] : ['pony', 'tail', 'apron']) attr(pose(node, k), 'display', 'none');
    const pick = k => pose(node, k);
    const parts = k => Array.from(node.querySelectorAll('.ps-' + k), g => [...g.children]);
    return {
      e,
      body: pick('body'),
      head: pick('head'),
      iris: pick('iris'),
      eyes: pick('eyes'),
      face: pick('face'),
      tail: pick('tail'),
      legs: parts('leg'),
      arms: parts('arm'),
      shade: by(name[0] + 'shade')
    };
  }
  const girl = puppet('girl'),
    boy = puppet('boy');

  function arm(nodes, x, y, x2, y2, sign) {
    const dx = x2 - x,
      dy = y2 - y,
      D = Math.max(1, Math.hypot(dx, dy));
    const flex = sign * Math.sqrt(Math.max(0, 25 * 25 - D * D / 4));
    const a = F((x + x2) / 2 - dy / D * flex),
      b = F((y + y2) / 2 + dx / D * flex);
    const path = 'M' + x + ' ' + y + 'L' + a + ' ' + b + 'L' + F(x2) + ' ' + F(y2);
    for (const segment of nodes.slice(0, 2)) attr(segment, 'd', path);
    move(nodes[2], x2, y2, 'rotate(' + F(Math.atan2(y2 - b, x2 - a) * 180 / Math.PI) + ')');
  }

  function character(p, x, dir, walk, travel, clock, tilt, reach, handX, handY, wave, dip, look) {
    const phase = travel * Math.PI / 53;
    const swing = Math.sin(phase) * walk;
    const dy = F(dip + Math.sin(clock * 1.9) * 1.1 - 3 * walk * Math.abs(Math.sin(phase)));
    move(p.e, x, 285, 'scale(' + F(dir) + ' 1)');
    attr(p.shade, 'cx', F(x));
    move(p.body, 0, dy);
    for (let j = 0; j < 2; j++) {
      const z = j === 0 ? -1 : 1,
        k = 12 * z,
        foot = k + z * 13 * swing,
        lift = walk * Math.max(0, Math.cos(phase) * z) * 7;
      const [leg, shoe] = p.legs[j];
      attr(leg, 'd', 'M' + k + ' ' + F(-48 + dy) + 'Q' + F(k + dip * .65 + lift) + ' ' + F(-28 + dy * .4) + ' ' + F(foot) + ' ' + F(-10 - lift));
      move(shoe, foot, -lift, 'rotate(' + F(-z * swing * 8) + ')');
    }
    const blink = 1 - .94 * Math.pow(Math.max(0, Math.cos(clock * 1.55 + (p === girl ? .38 : 2.8))), 330);
    move(p.head, 1, -121, 'rotate(' + F(tilt + walk * 2 * Math.sin(phase)) + ')');
    attr(p.tail, 'transform', 'rotate(' + F(walk * 13 * Math.sin(phase - .35)) + ' -30 -10)');
    move(p.face, 1.5 * look, 0);
    move(p.eyes, 0, 0, 'scale(1 ' + F(blink) + ')');
    move(p.iris, 2.2 * look, 1.6 * tilt / 13);
    arm(p.arms[0], -16, -86, -26 + 9 * swing, -40 - 4 * Math.abs(swing), 1);
    const shift = wave * Math.sin(clock * 4.5) * 6;
    const fx = mix(30 - 10 * swing, 54 + shift, wave),
      fy = mix(-40, -107, wave);
    const flex = tween(Math.max(reach, wave), .07, .6) * 2 - 1;
    arm(p.arms[1], 16, -86, mix(fx, (handX - x) * dir, reach), mix(fy, handY - 285 - dy, reach), flex);
  }

  function thought(who, atBasket, alpha) {
    const e = by('belief-' + who),
      x = who === 'a' ? 115 : 565;
    const scale = .82 + .18 * alpha;
    attr(by('memory-' + who), 'href', atBasket ? '#ps-basket' : '#ps-box');
    attr(e, 'transform', 'translate(' + x + ' 117)scale(' + F(scale) + ')translate(' + -x + ' -117)');
    fade(e, alpha);
  }

  function glance(who, x1, y1, x2, y2, a) {
    const e = by('look-' + who);
    const endX = mix(x1, x2, tween(a, 0, .6)),
      endY = mix(y1, y2, tween(a, 0, .6));
    attr(e, 'd', 'M' + F(x1) + ' ' + F(y1) + 'L' + F(endX) + ' ' + F(endY));
    fade(e, .86 * a);
  }

  function draw(i: number, t: number) {
    // Repeat the very same move in the control condition, with both witnesses.
    const replay = i === 4 && t >= .065,
      clock = (i + t) * 12;
    fade(by('cut'), i === 4 ? lerp(t, 0, .064, .066, .135) : 0);
    const away = i === 1 ? tween(t, .36, .92) : i === 2 ? 1 : i === 3 ? 1 - tween(t, .03, .45) : 0;
    const turn = i === 1 ? tween(t, .30, .425) : i === 2 ? 1 : 0;
    const walk = i === 1 ? lerp(t, .315, .43, .83, .95) : i === 3 ? lerp(t, .02, .10, .36, .47) : 0;
    const wave = i === 1 ? lerp(t, 0, .1, .23, .33) : 0;
    const s = i < 2 ? 0 : i === 2 ? t : replay ? Math.min(1, (t - .065) / .87) : 1;
    const moved = tween(s, .407, .707);
    const approach = tween(s, .04, .30),
      returning = tween(s, .775, .965);
    const girlX = 89 - 160 * away,
      boyX = 591 - 267 * approach + 174 * moved + 93 * returning;
    const grip = lerp(s, .245, .345, .745, .835);
    const up = lerp(s, .345, .455, .655, .745);
    const dip = 14 * (lerp(s, .25, .34, .35, .46) + lerp(s, .65, .745, .75, .835));
    const boyWalk = lerp(s, .025, .085, .25, .305) + lerp(s, .41, .46, .665, .715) + lerp(s, .78, .82, .92, .985);
    const x = 250 + 174 * moved,
      y = 262 - 68 * up - 15 * Math.sin(moved * Math.PI);
    const watch = i === 0 ? lerp(t, .1, .35, .60, .90) : 0;
    const point = i === 3 ? tween(t, .65, .85) : i === 4 && !replay ? 1 : replay ? tween(s, .88, .99) : 0;
    const track = i === 1 ? lerp(t, .04, .29, .83, .98) : 0;
    const girlWatch = replay ? moved : 0;
    const direction = turn < .5 ? 1 : -1;
    character(girl, girlX, direction, walk, i === 1 ? 160 * away : 160 * (1 - away), clock, 12 - 10 * wave - 6 * walk - 7 * girlWatch - 4 * (replay ? up : 0), .96 * point, 153, 210, wave, 0, 1 - 2.9 * Math.sin(Math.PI * turn));
    move(girl.tail, Math.pow(Math.sin(Math.PI * turn), 2) * 34, 0, 'rotate(' + F(walk * 10 * Math.sin(away * 9)) + ')');
    character(boy, boyX, -1, boyWalk, boyX - 591, clock, 7 + 7 * approach - 6 * returning - 10 * up - 8 * track, grip, x + 11, y - 10, track * .92, dip, 1);
    move(by('live'), x, y);
    fade(by('hole'), 1 - tween(up, 0, .34));
    const openBox = lerp(s, .26, .335, .46, .535),
      openBasket = lerp(s, .585, .65, .75, .82);
    move(by('box-top'), 257, 283, 'rotate(' + F(-91 * openBox) + ' -54 -49)');
    move(by('basket-top'), 425, 283, 'translate(0 -54) skewX(' + F(-18 * openBasket) + ') scale(1 ' + F(1 - .86 * openBasket) + ') translate(0 54)');
    fade(by('basket-top'), 1 - openBasket);
    const a = i === 0 ? tween(t, .45, .67) : i === 1 ? 1 - tween(t, .14, .34) : i === 2 ? 0 : i === 3 ? tween(t, .62, .80) : replay ? 1 - lerp(s, .21, .32, .79, .92) : 1;
    const b = i === 0 ? tween(t, .55, .77) : 1 - lerp(s, .005, .09, .88, .99);
    thought('a', replay && s > .55, a);
    thought('b', s > .55, b);
    glance('a', 132, 177, replay ? x - 24 : 229, replay ? Math.min(y - 13, 215) : 215, watch + point + (replay ? lerp(s, .22, .34, .73, .84) : 0));
    glance('b', 548, 176, 269, 216, watch);
    attr(by('away'), 'aria-pressed', String(!replay));
    attr(by('stay'), 'aria-pressed', String(replay));
    text(by('left'), away > .78 ? '小禾离开' : '小禾');
    by('right').style.opacity = String(F(1 - tween(591 - boyX, 4, 46)));
    const status = away > .78 ? '小禾不在房间里。' : a > .5 ? '小禾认为球在' + (replay && s > .55 ? '篮子' : '盒子') + '里。' : '小禾在房间里。';
    attr(svg, 'aria-label', status + (s < .345 ? '球在盒子里。' : s < .745 ? '阿川正在把球移到篮子里。' : '球在篮子里。'));
  }

  function select(saw) {
    draw(saw ? 4 : 3, 1);
    const detail = {
      name: '自由探索',
      look: '切换下方两个选项，对比小禾头顶的泡泡和球的实际位置。',
      explain: saw ? '小禾亲眼看到了移动过程。她和阿川都知道球在篮子里，预计她会先找篮子。' : '小禾离开时球还在盒子里。她没看到移球，所以即使球已在篮子里，她多半先找盒子。',
      plain: saw ? '要是你看见朋友把钥匙装进背包，再找钥匙时，你也会直奔背包。' : '站在她的角度，把阿川挪球的那段画面剪掉。剩下的记忆里，球最后出现在哪里？'
    };
    onExplore(detail);
  }
  by('away').onclick = () => select(false);
  by('stay').onclick = () => select(true);
  draw(0, 0);
  return {
    draw,
    destroy() {
      by('away').onclick = by('stay').onclick = null;
    }
  };
}
