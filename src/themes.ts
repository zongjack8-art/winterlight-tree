import { Color, MathUtils } from 'three';

export type ThemeName = 'classic' | 'gold' | 'ice';

const presets = {
  classic: {
    colors: {
      background: '#070e18',
      haze: '#132c28',
      floor: '#d19350',
      firDark: '#125740',
      fir: '#2ab27e',
      firTip: '#b1f1ad',
      core: '#e4a259',
      ribbon: '#f7b45e',
      ribbonTip: '#ffedc7',
      metal: '#c51942',
      accent: '#efbd65',
      crystal: '#7adbbd',
      star: '#ffcf78',
      snow: '#b4cfc9',
      key: '#ffe8be',
      fill: '#8bd4cc',
    },
    metalness: 0.79, roughness: 0.21, crystalOpacity: 0.73,
  },
  gold: {
    colors: {
      background: '#050403',
      haze: '#292018',
      floor: '#b48045',
      firDark: '#65401d',
      fir: '#c58f48',
      firTip: '#ffe3a3',
      core: '#e2863e',
      ribbon: '#f2cd96',
      ribbonTip: '#fff7e5',
      metal: '#db9a41',
      accent: '#f8d499',
      crystal: '#dfba81',
      star: '#ffd99a',
      snow: '#cabfaf',
      key: '#ffe1ac',
      fill: '#e2c8a0',
    },
    metalness: 0.91, roughness: 0.19, crystalOpacity: 0.68,
  },
  ice: {
    colors: {
      background: '#040b19',
      haze: '#122e49',
      floor: '#79b5db',
      firDark: '#194879',
      fir: '#5dacce',
      firTip: '#d6f4ff',
      core: '#d2c6a3',
      ribbon: '#c9b48b',
      ribbonTip: '#fff3d6',
      metal: '#66b2e5',
      accent: '#d2e9fb',
      crystal: '#9fd6fa',
      star: '#e1f4ff',
      snow: '#c3e6fc',
      key: '#d6efff',
      fill: '#69a8fa',
    },
    metalness: 0.67, roughness: 0.26, crystalOpacity: 0.59,
  },
} satisfies Record<ThemeName, {
  colors: Record<string, string>;
  metalness: number;
  roughness: number;
  crystalOpacity: number;
}>;

type ColorKey = keyof typeof presets.classic.colors;
export type Palette = Record<ColorKey, Color>;
const colorKeys = Object.keys(presets.classic.colors) as ColorKey[];

function paletteFor(name: ThemeName): Palette {
  return Object.fromEntries(colorKeys.map(key => [key, new Color(presets[name].colors[key])])) as Palette;
}

export class Themes {
  readonly colors = paletteFor('classic');
  metalness = presets.classic.metalness;
  roughness = presets.classic.roughness;
  crystalOpacity = presets.classic.crystalOpacity;

  private readonly palettes = {
    classic: paletteFor('classic'),
    gold: paletteFor('gold'),
    ice: paletteFor('ice'),
  };

  private target: ThemeName = 'classic';
  private transitionLeft = 0;

  select(name: ThemeName) {
    if (this.target === name) return;
    this.target = name;
    this.transitionLeft = 1.3;
  }

  update(delta: number) {
    if (this.transitionLeft <= 0) return false;
    this.transitionLeft -= delta;
    const blend = this.transitionLeft > 0 ? 1 - Math.exp(-5.1 * delta) : 1;
    const next = presets[this.target];
    for (const key of colorKeys) this.colors[key].lerp(this.palettes[this.target][key], blend);
    this.metalness = MathUtils.lerp(this.metalness, next.metalness, blend);
    this.roughness = MathUtils.lerp(this.roughness, next.roughness, blend);
    this.crystalOpacity = MathUtils.lerp(this.crystalOpacity, next.crystalOpacity, blend);
    return true;
  }
}
