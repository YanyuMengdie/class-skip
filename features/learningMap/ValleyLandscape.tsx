import React, { memo } from 'react';
import './valleyLandscape.css';

// The valley is decorative. Build the same groves for every lecture, without
// re-rolling their positions as the reader browses or receives new messages.
type Plant = { name: string; transform: string; color: string };
function valleyLayers() {
  const layers: Record<'back' | 'middle' | 'front' | 'ground', Plant[]> = {
    back: [], middle: [], front: [], ground: [],
  };
  let seed = 310;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const add = (layer: Plant[], name: string, x: number, y: number, scale: number, color: string) => {
    layer.push({ name, color: `var(--${color})`,
      transform: `translate(${Math.round(x)} ${Math.round(y)}) scale(${scale.toFixed(2)})` });
  };
  const grove = (key: 'back' | 'middle' | 'front', rows: number[][]) => {
    const shades = key === 'back' ? ['treemid', 'distant', 'treemid']
      : key === 'middle' ? ['treemid', 'pine', 'treehi'] : ['pine', 'treemid', 'pine'];
    for (const [x, y, w, count, height, slope = 0] of rows) {
      for (let i = 0; i < count; i++) {
        const r = i / count;
        add(layers[key], rand() > .77 ? 'oak' : 'pine', x + w*r, y + r*slope + (rand()-.5)*13,
          height*(.42+.78*rand()), shades[Math.floor(rand()*3)]);
      }
    }
  };
  grove('back',[[2, 191, 123, 22, .29, 12], [175, 177, 144, 26, .21, 6], [393, 164, 110, 17, .35, 16], [455, 197, 95, 24, .24, 2],
      [735, 170, 85, 15, .28, -9], [913, 162, 104, 22, .6, -34]]);
  grove('middle',[[-4, 264, 88, 13, .85, -36], [94, 207, 68, 9,.34, 0], [215, 213, 92, 13, .44, -7], [392, 213, 57, 9,.49, 11],
      [483, 252, 61, 8,.46, -27], [660, 222, 47, 8,.29, 7], [715, 263, 51, 8,.45, -5], [758, 190, 63, 9,.46, -4],
      [902, 201, 138, 21, 1.09, 59], [20, 300, 48, 8,.7, -5], [306, 325, 97, 8,.42, 14], [687, 324, 80, 7,.66, -10],
      [904, 333, 125, 15, .96, -21]]);
  grove('front',[[-10, 409, 66, 7,1.09, -6], [0, 476, 64, 8,1.6, -9], [163, 482, 150, 10, .77, -40], [540, 477, 39, 5,.64, -17],
      [866, 470, 169, 13, 1.22, -68]]);
  const near = layers.front;
  for (const [x, y, z] of [[294, 462, .8], [328, 438, .68], [334, 448, .43], [475, 367, .55], [503, 348, .52],
      [566, 416, .7], [547, 443, 1.25], [570, 444, .7], [549, 281, .42], [743, 289, .78], [858, 316, .8], [916, 343, .92],
      [264, 316, .69]]) add(near, 'rock', x, y, z, 'stone');
  for (const [x, y, z] of [[20, 470, 1.6], [96, 475, 1.6], [230, 475, 1.5], [524, 483, .8], [628, 482, 1.25],
      [771, 476, 1.38], [864, 472, 1.7], [971, 434, 1.7], [964, 477, 2.3], [0, 309, 1.5], [95, 320, .52], [1000, 331, 1.6],
      [783, 302, .56], [326, 218, .55], [427, 234, .34], [823, 187, .5], [903, 209, .55]]) {
    add(near, 'clump', x, y, z, rand() > .5 ? 'treehi' : 'treemid');
  }
  for (let i = 0; i < 230; i++) {
    const x = rand() * 1000, y = 206 + rand() * 262;
    // Leave the river clear of wildflowers.
    if ((x > 470 - Math.max(0, y - 354) * 2.1 && x < 605 && y > 242)
      || (x > 505 && x < 671 && y <= 242)) continue;
    const flower = rand() > .7;
    const scale = (y / 480) ** 2 * (rand() + .57);
    const colors = flower ? ['ivory', 'tile', 'gold'] : ['treemid', 'treehi', 'grass2'];
    add(layers.ground, flower ? 'flower' : 'blade', x, y, scale, colors[i % 3]);
  }
  for (let i = 0; i < 50; i++) {
    const x = i < 23 ? rand() * 256 : 583 + rand() * 424;
    add(near, i % 4 ? 'flower' : 'blade', x, 421 + rand() * 61, .68 + rand() * .95,
      ['cream', 'gold', 'ivory', 'tile'][i % 4]);
  }
  return layers;
}
const scenery = valleyLayers();

// A shelf and an open dialog can coexist. Scope the SVG paint servers and
// reusable landmark symbols to this instance, even when one surface is hidden.
export const ValleyLandscape = memo(function ValleyLandscape({ prefix }: { prefix: string }) {
  function layer(key: keyof typeof scenery) {
    return <g>{scenery[key].map(({ name, color, transform }, i) =>
      <use key={i} href={'#' + prefix + name} color={color} transform={transform} />
    )}</g>;
  }
  return (
    <svg className="lv-view" viewBox="0 0 1000 470" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={prefix + 'air'} x2=".18" y2="1">
          <stop stopColor="var(--sky)"/>
          <stop offset=".43" stopColor="var(--haze)"/>
          <stop offset="1" stopColor="var(--sand)"/>
        </linearGradient>
        <radialGradient id={prefix + 'halo'} cx="0" cy="0" r=".7">
          <stop stopColor="var(--haze)"/>
          <stop offset=".57" stopColor="var(--haze)" stopOpacity=".86"/>
          <stop offset="1" stopColor="var(--haze)" stopOpacity="0"/>
        </radialGradient>
        <linearGradient id={prefix + 'meadow'} x1=".07" y1=".1" x2=".4" y2=".9">
          <stop stopColor="var(--grass1)"/>
          <stop offset=".58" stopColor="var(--grass2)"/>
          <stop offset="1" stopColor="var(--grass3)"/>
        </linearGradient>
        <linearGradient id={prefix + 'water'} x2=".3" y2="1">
          <stop stopColor="var(--haze)"/>
          <stop offset=".38" stopColor="var(--water)"/>
          <stop offset="1" stopColor="var(--deepwater)"/>
        </linearGradient>
        <path id={prefix + 'cloud'} d="M0 0Q2-8 18-7Q21-18 34-17C45-42 83-35 87-13Q102-19 112-6Q134-5 131 0Z"/>
        <g id={prefix + 'pine'}>
          <path d="M-2 0L-1-48H1L2 0" fill="var(--bark)"/>
          <path d="M0-92Q-5-71-13-60L-8-61Q-12-51-19-41L-12-43Q-15-34-24-23L-16-25Q-20-18-27-10Q2-3 27-12L17-26L23-24L11-45L18-42L8-63L13-59Q6-73 0-92Z" fill="currentColor"/>
          <path d="M0-89L-3-61L-10-49L-4-51L-15-32L-7-34L-19-14L-10-16L-16-8L-25-11L-16-25L-22-24L-12-43L-18-41L-7-61L-12-61Z" fill="var(--grass1)" opacity=".44"/>
          <path d="M2-59L11-49M0-42L16-29M-1-24L15-16" stroke="var(--pine)" opacity=".3" strokeWidth="2" fill="none"/>
        </g>
        <g id={prefix + 'oak'}>
          <path d="M-4 0L-2-26L-12-37L-10-40L0-31L4-52L5-20L17-34L19-31L4-12L5 0Z" fill="var(--bark)"/>
          <path d="M-1-25C-26-20-35-33-27-47C-32-60-21-68-13-68Q-5-91 11-77Q24-77 25-58C43-49 34-23 21-27Q10-18-1-25Z" fill="currentColor"/>
          <path d="M-25-41Q-35-57-21-62Q-16-74-12-69C-4-86 11-81 15-69L8-65Q-2-62-2-54Q-19-54-25-41Z" fill="var(--grass1)" opacity=".54"/>
          <path d="M-1-26L1-59M0-33L-12-44M2-43L11-52" stroke="var(--bark)" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity=".65"/>
        </g>
        <g id={prefix + 'clump'} fill="currentColor">
          <path d="M-49 0Q-50-16-31-14Q-32-32-14-28C-8-51 17-42 21-28Q40-32 37-15Q53-18 54 0Z"/>
          <path d="M-40-3Q-40-16-28-12Q-24-33-12-21Q-9-41 10-38Q-1-36 5-23Q-11-28-12-10Q-20-16-27-6Z" fill="var(--grass1)" opacity=".36"/>
        </g>
        <g id={prefix + 'flower'}>
          <path d="M0 0Q0-7-3-12M-1-3L5-8" stroke="var(--treemid)" strokeWidth="1.7" fill="none"/>
          <path d="M-3-15q-5-5-3 1q-6 1 0 4q0 6 4 1q5 2 3-3q1-5-4-3" fill="currentColor"/>
          <circle cx="-3" cy="-12" r="1.6" fill="var(--gold)"/>
        </g>
        <g id={prefix + 'blade'}>
          <path d="M0 0L-5-5M0 0L1-9M1 0L7-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2"/>
        </g>
        <g id={prefix + 'fence'}>
          <path d="M0-14L76-16M0-6L76-8" fill="none" stroke="var(--bark)" strokeWidth="4"/>
          <path d="M4 0V-20M27-1V-21M50-1V-22M73-2V-23" stroke="var(--wood)" strokeWidth="6" strokeLinecap="round"/>
          <path d="M3-4V-20M26-5V-21M49-5V-22M72-6V-23" stroke="var(--sand)" strokeWidth="2.5" strokeLinecap="round"/>
        </g>
        <g id={prefix + 'rock'}>
          <path d="M-19 0L-16-11L-5-18L11-14L19-3L14 0Z" fill="var(--slate)"/>
          <path d="M-19 0L-16-11L-5-18L11-14L-2-11L-9 0Z" fill="var(--stone)"/>
        </g>
        <g id={prefix + 'gull'} fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5">
          <path d="M-13-5Q-5-5 0 2Q3-5 12-6"/>
        </g>
        <g id={prefix + 'hut'}>
          <path d="M-31-3V-33L-15-49L30-33V-4Z" fill="var(--wall)"/>
          <path d="M-31-3V-33L-15-49L1-31V-3Z" fill="var(--ivory)"/>
          <path d="M-37-30L-18-54L18-53L37-29H2L-16-47L-30-29Z" fill="var(--tile)"/>
          <path d="M-17-50L-1-29L36-29" stroke="var(--bark)" strokeWidth="4" fill="none"/>
          <path d="M-21-3V-19Q-15-25-10-19V-3M7-22H13V-12H7ZM20-22H26V-12H20Z" fill="var(--timber)"/>
          <path d="M-15-48L-34-26M-16-48L-1-27" fill="none" stroke="var(--sand)" strokeWidth="3"/>
          <path d="M10-44V-61H19V-44" fill="var(--tile)"/>
        </g>
        <path id={prefix + 'road'} d="M-40 420C21 403 64 350 138 350 C185 350 255 341 253 305C252 265 203 256 252 231C275 220 322 228 355 229C439 232 407 292 508 294C587 295 571 353 646 353C727 353 852 350 812 300C772 250 733 244 769 220C794 203 830 209 861 203"/>
        <filter id={prefix + 'grain'} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".69" numOctaves="3" seed="13" stitchTiles="stitch"/>
        </filter>
        <symbol id={prefix + 'mill'} viewBox="0 0 160 145">
          <ellipse cx="80" cy="136" rx="58" ry="7" fill="var(--pine)" opacity=".25"/>
          <use href={'#' + prefix + 'hut'} transform="translate(120 139) scale(.85)"/>
          <path d="M46 135L56 59H97L109 135Z" fill="var(--ivory)" stroke="var(--bark)" strokeWidth="2"/>
          <path d="M88 59H97L108 134H90Z" fill="var(--wall)"/>
          <path d="M47 67Q53 43 76 30Q98 39 106 67Z" stroke="var(--bark)" strokeWidth="2" fill="var(--tile)"/>
          <path d="M52 66L75 33L63 63Z" fill="var(--gold)" opacity=".8"/>
          <path d="M65 136V117Q75 102 85 117V136M72 84H81V98H72Z" fill="var(--timber)"/>
          <path d="M48 108H105M45 100H108M48 108V99M61 108V99M76 108V99M89 108V99M103 108V99" stroke="var(--bark)" fill="none" strokeWidth="3" strokeLinecap="round"/>
          <g transform="translate(76 60)">
            <g className="lv-rotor" stroke="var(--bark)" strokeLinejoin="round" strokeWidth="2.7" fill="var(--ivory)">
              <g id={prefix + 'sail'}>
                <path d="M0 1V-56H-13L-8-18H0"/>
                <path d="M-12-49H-1M-11-39H0M-9-29H0" strokeWidth="1.5" opacity=".6"/>
              </g>
              <use href={'#' + prefix + 'sail'} transform="rotate(90)"/>
              <use href={'#' + prefix + 'sail'} transform="rotate(180)"/>
              <use href={'#' + prefix + 'sail'} transform="rotate(270)"/>
              <circle r="6" fill="var(--gold)"/>
            </g>
          </g>
        </symbol>
        <symbol id={prefix + 'lock'} viewBox="0 0 160 145">
          <ellipse cx="79" cy="132" rx="71" ry="10" fill="var(--pine)" opacity=".22"/>
          <path d="M33 72L68 41H123L149 74V130H34Z" fill="var(--wall)" stroke="var(--bark)" strokeWidth="2.6"/>
          <path d="M71 130V74L112 35L149 75V130Z" fill="var(--ivory)"/>
          <path d="M24 78L59 32H116L157 77H145L112 47L80 80Z" fill="var(--timber)" stroke="var(--bark)" strokeLinejoin="round" strokeWidth="2.5"/>
          <path d="M26 72L58 29H115L154 73H147L111 40L76 72Z" fill="var(--tile)"/>
          <path d="M65 28V9H77V36H65Z" fill="var(--tile)" stroke="var(--bark)" strokeWidth="2.7"/>
          <path d="M34 65H81M43 51H94M54 37H104M91 75L112 53L134 75" stroke="var(--gold)" strokeWidth="2.5" fill="none"/>
          <path d="M93 130V108Q102 98 112 108V130M121 94H136V111H121ZM105 71H119V86H105Z" fill="var(--timber)"/>
          <path d="M112 71V86M128 94V111M118 103H137M104 79H121" stroke="var(--sun)" strokeWidth="2"/>
          <path d="M23 128Q35 119 66 132L78 128L75 141L18 140Z" fill="var(--water)"/>
          <g transform="translate(52 105)" stroke="var(--bark)" fill="none">
            <circle r="30" strokeWidth="10"/>
            <circle r="30" strokeWidth="5" stroke="var(--wood)"/>
            <g className="lv-wheel" strokeWidth="4">
              <path d="M0-32V32M-32 0H32M-22-22L22 22M-22 22L22-22"/>
              <circle r="6" fill="var(--gold)"/>
            </g>
          </g>
          <path d="M8 136H27M28 140H60M56 136H86" fill="none" stroke="var(--foam)" strokeWidth="3" strokeLinecap="round"/>
        </symbol>
        <symbol id={prefix + 'star'} viewBox="0 0 160 145">
          <ellipse cx="76" cy="134" rx="64" ry="8" fill="var(--pine)" opacity=".25"/>
          <path d="M36 79H113V130H36Z" fill="var(--ivory)" stroke="var(--timber)" strokeWidth="2"/>
          <path d="M83 83H112V130H83Z" fill="var(--wall)"/>
          <path d="M107 75L123 58L143 74V130H107Z" fill="var(--ivory)" stroke="var(--timber)" strokeWidth="2"/>
          <path d="M103 78L123 54L147 78" stroke="var(--tile)" strokeWidth="8" fill="none"/>
          <path d="M32 81Q33 34 73 34Q112 34 116 81Z" fill="var(--roof)" stroke="var(--timber)" strokeWidth="3"/>
          <path d="M38 76Q45 39 72 38Q55 51 55 76M64 76Q68 52 76 39L80 76Z" fill="var(--water)"/>
          <path d="M84 79Q84 61 76 35L89 38Q102 52 104 78" fill="var(--pine)"/>
          <g stroke="var(--timber)" strokeWidth="3" transform="translate(91 56) rotate(-38)">
            <rect x="-4" y="-7" width="49" height="14" fill="var(--wood)"/>
            <rect x="18" y="-10" width="38" height="20" rx="3" fill="var(--gold)"/>
            <rect x="46" y="-12" width="10" height="24" rx="3" fill="var(--timber)"/>
            <path d="M23-5H42" stroke="var(--ivory)"/>
          </g>
          <path d="M26 82H120M35 91H114" stroke="var(--timber)" strokeWidth="6" strokeLinecap="round"/>
          <path d="M62 131V113Q73 98 83 113V131M45 102H52V114H45ZM93 102H100V114H93ZM119 88H130V102H119Z" fill="var(--timber)"/>
          <path d="M25 29L28 37L36 40L28 43L25 52L22 43L13 40L22 37ZM59 6L61 13L69 15L61 17L59 25L56 17L49 15L56 13Z" fill="var(--sun)"/>
        </symbol>
        <symbol id={prefix + 'cat'} viewBox="0 0 120 116">
          <g stroke="var(--catline)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
            <ellipse cx="60" cy="107" rx="42" ry="6" stroke="none" fill="var(--pine)" opacity=".26"/>
            <path d="M42 98Q5 103 11 76Q13 66 23 72Q26 75 22 84Q21 91 40 85" fill="var(--fur)"/>
            <path d="M29 95L30 88M15 88L21 86" stroke="var(--stripe)" strokeWidth="4"/>
            <rect x="24" y="62" width="64" height="39" rx="14" fill="var(--leather)"/>
            <path d="M38 65Q27 93 37 104Q43 112 54 103H72Q84 113 91 103Q95 94 84 65Z" fill="var(--fur)"/>
            <path d="M33 67L19 57L27 76L17 84Q33 85 43 72" fill="var(--scarf)"/>
            <path d="M30 65Q61 59 92 64L87 77Q55 84 31 73Z" fill="var(--scarf)"/>
            <path d="M25 33Q22 13 27 6Q31 1 49 16Q63 12 78 17Q94 2 99 7Q102 11 99 34C113 65 87 71 62 71C36 71 14 62 25 33Z" fill="var(--fur)"/>
            <path d="M31 27L30 13L42 21ZM84 21L95 13L94 28Z" fill="var(--blush)" stroke="none"/>
            <path d="M24 52Q30 40 44 46Q53 51 58 41Q62 35 68 43Q75 52 83 46Q94 42 100 52Q96 67 62 69Q28 68 24 52" fill="var(--cream)" stroke="none"/>
            <path d="M53 18L55 25M63 17L63 27M74 19L72 25" stroke="var(--stripe)" strokeWidth="4"/>
            <g fill="var(--catline)" stroke="none">
              <ellipse cx="44" cy="42" rx="3.5" ry="4.6"/>
              <ellipse cx="81" cy="42" rx="3.5" ry="4.6"/>
              <path d="M58 48Q63 45 68 48Q64 55 58 48"/>
            </g>
            <path d="M55 53Q59 58 63 52Q66 58 72 53" fill="none" strokeWidth="2.2"/>
            <g fill="var(--blush)" stroke="none">
              <ellipse cx="35" cy="51" rx="6" ry="3.6"/>
              <ellipse cx="90" cy="51" rx="6" ry="3.6"/>
            </g>
            <path d="M40 78L56 81L75 74L93 80L92 100L76 96L58 103L40 98Z" fill="var(--cream)" strokeWidth="2.6"/>
            <path d="M56 82L58 101M75 76L76 95" stroke="var(--wood)" strokeWidth="1.6"/>
            <path d="M47 94Q57 86 64 90T82 85" stroke="var(--scarf)" strokeDasharray="2 4" strokeWidth="2" fill="none"/>
            <path d="M34 85C37 77 50 83 46 91Q40 98 34 90ZM87 88C86 79 99 79 98 88Q97 97 89 94Z" fill="var(--fur)" strokeWidth="2.8"/>
          </g>
        </symbol>
      </defs>
      <rect width="1000" height="470" fill={`url(#${prefix}air)`}/>
      <rect width="1000" height="290" fill={`url(#${prefix}halo)`}/>
      <g transform="translate(711 81)">
        <g className="lv-sun">
          <circle r="69" fill="var(--sun)" opacity=".11"/>
          <circle r="51" fill="var(--sun)" opacity=".18"/>
          <circle r="36" fill="var(--sun)"/>
          <path className="lv-rays" d="M0-51V-61M-27-45L-32-54M-42-29L-52-35M-51-9L-62-11M25-44L30-53M43-28L52-34M51-8L62-10" fill="none" stroke="var(--sun)" strokeWidth="4" strokeLinecap="round"/>
        </g>
      </g>
      <g fill="var(--ivory)" opacity=".91">
        <use href={'#' + prefix + 'cloud'} transform="translate(421 68) scale(1.05 .88)"/>
        <use href={'#' + prefix + 'cloud'} transform="translate(733 92) scale(.74 .6)"/>
        <use href={'#' + prefix + 'cloud'} transform="translate(896 47) scale(1.12 .96)"/>
        <use href={'#' + prefix + 'cloud'} transform="translate(614 101) scale(.75 .5)"/>
      </g>
      <g color="var(--timber)">
        <use href={'#' + prefix + 'gull'} transform="translate(571 51) rotate(-8)"/>
        <use href={'#' + prefix + 'gull'} transform="translate(610 37) scale(.73) rotate(9)"/>
        <use href={'#' + prefix + 'gull'} transform="translate(612 66) scale(.49)"/>
      </g>
      <path d="M0 160L63 141L115 152L193 129L222 143L288 118L316 127L373 98L417 120L454 80L486 99L518 107L541 88L605 127L638 114L673 128L695 111L734 114L780 86L802 100L862 90L926 125L1000 80V241H0Z" fill="var(--far)"/>
      <path d="M302 170L378 130L410 139L448 110L472 116L494 88L508 86L539 56L560 85L569 87L602 119L617 124L661 168L712 144L741 139L768 110L790 120L839 72L884 116L954 82L990 108L1000 90V260H290Z" fill="var(--mt)"/>
      <path d="M443 145L544 64L540 84L535 103L557 104L556 131L593 159L577 187L465 175L486 157L512 114Z M732 144L838 74L799 143L848 128L843 170Z" fill="var(--mts)"/>
      <path d="M472 116L494 88L508 86L539 56L560 85L569 87L602 119L584 112L568 97L573 115L553 96L540 90L532 116L523 97L503 111L510 99L496 98Z M796 114L839 72L879 112L848 95L849 108L838 93L822 110L822 99Z" fill="var(--ice)"/>
      <path d="M540 57L559 85L568 87L597 115L575 96L563 93L562 99L542 80L532 109Z" fill="var(--far)"/>
      <path d="M0 147Q52 149 101 173Q167 128 207 150Q315 167 353 133Q373 115 401 124L450 148Q492 167 522 149Q580 123 620 147L690 170L748 136Q798 100 831 125L917 144L1000 123V247H0Z" fill="var(--distant)"/>
      <path d="M0 175Q135 154 188 176Q263 202 359 168Q430 151 496 168Q614 192 679 151Q718 128 804 128Q887 129 1000 166V317H0Z" fill="var(--grass1)"/>
      {layer('back')}
      <path d="M0 240Q68 160 167 192T323 189Q377 166 461 207T608 207Q728 175 802 136L943 198L1000 163V470H0Z" fill={`url(#${prefix}meadow)`}/>
      <path d="M0 285Q71 219 194 245L271 263Q143 240 23 305ZM582 294Q705 209 829 233L986 285L945 328Q781 268 582 294" fill="var(--grass1)" opacity=".8"/>
      <path d="M688 177Q755 156 784 158L807 173L738 184Z M23 227Q66 195 139 207L171 219Q101 204 23 239Z M263 210Q313 176 386 196L416 214Z" fill="var(--field)"/>
      <path d="M719 164Q751 169 767 179M745 158L783 177M37 232Q84 211 138 212M62 227Q117 217 145 219" fill="none" stroke="var(--sand)" strokeWidth="3" opacity=".78"/>
      <path d="M645 152C572 171 697 169 681 174C663 179 559 172 556 196C554 216 640 221 615 226C570 233 494 241 481 291C471 330 525 349 451 378Q380 406 258 470H509Q504 439 555 412C666 351 516 309 549 281C580 255 671 245 662 220C655 202 567 201 593 193C643 185 729 199 721 173C718 162 606 163 659 152Z" fill="var(--sand)"/>
      <path d="M645 151C588 168 693 168 685 174C674 182 561 177 562 196C569 217 656 221 621 229C575 236 497 243 489 291C484 330 539 348 464 383Q390 409 285 470H488Q501 435 550 406C647 348 506 316 541 280C580 249 670 242 655 221C648 208 570 200 591 192C629 182 720 197 714 173C712 162 609 164 655 151Z" fill={`url(#${prefix}water)`}/>
      <g stroke="var(--foam)" fill="none" strokeWidth="3" strokeLinecap="round" opacity=".8">
        <path d="M337 463L397 449M386 455L413 451M427 427L457 421M395 422L416 415M452 401L487 390M492 392L508 386M507 381L535 370M539 385L551 380M521 319L543 330M504 313L514 321M529 269L556 255M583 245L606 237M590 206L618 212M582 191L609 186M663 179H695"/>
      </g>
      <path d="M0 261Q118 234 243 309Q323 356 482 327Q492 367 377 393Q280 417 216 470H0Z" fill="var(--grass2)"/>
      <path d="M0 315Q102 259 193 289Q253 311 331 321Q364 323 458 312Q482 324 483 336Q390 379 245 359Q120 341 0 388Z" fill="var(--grass1)" opacity=".78"/>
      <path d="M514 470Q532 445 588 417Q705 367 751 376Q832 364 914 285L1000 262V470Z" fill="var(--grass2)"/>
      <path d="M746 404Q832 340 1000 337V470H638Z" fill="var(--field)"/>
      <path d="M705 470L948 352M768 470L989 353M824 470L1000 377M869 470L1000 405M946 470L1000 438" stroke="var(--grass2)" strokeWidth="10" opacity=".72"/>
      {layer('middle')}
      <use href={'#' + prefix + 'fence'} transform="translate(270 305) rotate(7) scale(.74)"/>
      <use href={'#' + prefix + 'fence'} transform="translate(821 353) rotate(-12) scale(.96)"/>
      <use href={'#' + prefix + 'fence'} transform="translate(122 310) rotate(-8) scale(.78)"/>
      <use href={'#' + prefix + 'hut'} transform="translate(696 212) scale(.51)"/>
      <use href={'#' + prefix + 'hut'} transform="translate(728 202) scale(.38)"/>
      <use href={'#' + prefix + 'hut'} transform="translate(204 222) scale(.61)"/>
      <use href={'#' + prefix + 'hut'} transform="translate(169 209) scale(.42)"/>
      {layer('ground')}
      <g fill="none" strokeLinecap="round">
        <use href={'#' + prefix + 'road'} stroke="var(--bank)" strokeWidth="23"/>
        <use href={'#' + prefix + 'road'} stroke="var(--trail)" strokeWidth="19"/>
        <use href={'#' + prefix + 'road'} stroke="var(--trail-dot)" strokeWidth="3.5" strokeDasharray="6 10"/>
      </g>
      <g transform="translate(505 292) rotate(11)">
        <path d="M-52 8L-48 32L-30 32Q-25-9 0-3Q23-4 31 30L48 30L53 9Z" fill="var(--slate)"/>
        <path d="M-49 8L-47 27H-32Q0-41 34 27L47 27L50 7Q0-12-49 8Z" fill="var(--stone)"/>
        <path d="M-50 4Q0-18 50 4" stroke="var(--wood)" fill="none" strokeWidth="17"/>
        <path d="M-52 1Q0-21 52 1M-48-6Q0-25 48-6" stroke="var(--sand)" fill="none" strokeWidth="3"/>
        <path d="M-49 9Q0-15 49 9M-49 2V-9M-25-4V-18M0-7V-21M25-4V-18M49 2V-9" stroke="var(--bark)" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
      </g>
      {layer('front')}
      <rect width="1000" height="470" filter={`url(#${prefix}grain)`} opacity=".1" style={{mixBlendMode:'multiply'}}/>
    </svg>
  );
});
