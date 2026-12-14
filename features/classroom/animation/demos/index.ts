import type {AnimationStep, DemoId} from '../types';
import diagramCss from './scene.css?raw';
import bio from './bio.html?raw';
import light from './light.html?raw';
import math from './math.html?raw';
import psych from './psych.html?raw';
import stats from './stats.html?raw';
import {createScene as biology} from './bio';
import {createScene as optics} from './light';
import {createScene as calculus} from './math';
import {createScene as psychology} from './psych';
import {createScene as sampling} from './stats';

export {demos, captionAt} from './captions';

type Explore = (step: AnimationStep) => void;
type Scene = {
  draw: (index: number, t: number) => void;
  destroy?: () => void;
};
type Demo = {
  template: string;
  init: (root: HTMLElement, explore: Explore) => Scene;
};

// The only markup allowed into the shadow root is a local, static template.
// Uploaded documents and model responses never supply these strings.
const scenes: Record<DemoId, Demo> = {
  bio: {template: bio, init: biology},
  math: {template: math, init: calculus},
  stats: {template: stats, init: sampling},
  light: {template: light, init: optics},
  psych: {template: psych, init: psychology},
};

export function mountDemo(id: DemoId, host: HTMLElement, explore: Explore) {
  const scene = scenes[id];
  const wrapper = document.createElement('div');
  // Separate SVG <defs> for every instance, including two copies of the same demo.
  const shadow = wrapper.attachShadow({mode: 'open'});
  const style = document.createElement('style');
  style.textContent = diagramCss;
  shadow.innerHTML = scene.template;
  const root = shadow.firstElementChild as HTMLElement;
  shadow.prepend(style);
  host.replaceChildren(wrapper);
  const controller = scene.init(root, explore);
  return {
    draw: controller.draw,
    destroy() {
      controller.destroy?.();
      wrapper.remove();
    },
  };
}
