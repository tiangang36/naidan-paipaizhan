export type EggShadeProfile = 'warm' | 'cool' | 'berry' | 'neutral';

export type EggExpressionType = 'smile' | 'happy' | 'curious' | 'cat' | 'calm' | 'mystery';

export type EggAccessoryType =
  | 'none'
  | 'cloud'
  | 'bear_ears'
  | 'sprout'
  | 'tangerine_leaf'
  | 'wave_tuft'
  | 'beret'
  | 'strawberry_cap'
  | 'crown'
  | 'bow_clip'
  | 'devil_horns'
  | 'honey_drip'
  | 'beanie'
  | 'halo'
  | 'star_band'
  | 'bunny_ears'
  | 'mystery_wrap';

export interface EggPreset {
  key: string;
  colorId: number | null;
  hidden?: boolean;
  name: string;
  shortLabel: string;
  bodyColor: string;
  irisColor: string;
  mouthColor: string;
  sheenTint: string;
  shadeProfile: EggShadeProfile;
  expression: EggExpressionType;
  accessory: EggAccessoryType;
  accentColor?: string;
  accentSecondaryColor?: string;
  cheekColor?: string;
  cheekOpacity?: number;
}

export const EGG_CATALOG: Record<number, EggPreset> = {
  1: {
    key: '1',
    colorId: 1,
    name: '天蓝 · 云朵蛋',
    shortLabel: '天蓝',
    bodyColor: '#29B6FF',
    irisColor: '#266FC4',
    mouthColor: '#1E467A',
    sheenTint: '#B8E8FF',
    shadeProfile: 'cool',
    expression: 'happy',
    accessory: 'cloud',
    accentColor: '#FFFFFF',
    cheekColor: '#FF8FB3',
    cheekOpacity: 0.44,
  },
  2: {
    key: '2',
    colorId: 2,
    name: '焦糖棕 · 小熊蛋',
    shortLabel: '焦糖棕',
    bodyColor: '#C87428',
    irisColor: '#5B3414',
    mouthColor: '#4A280E',
    sheenTint: '#F2B87A',
    shadeProfile: 'warm',
    expression: 'smile',
    accessory: 'bear_ears',
    accentColor: '#B5631E',
    accentSecondaryColor: '#FFE3B8',
    cheekColor: '#FF7D66',
    cheekOpacity: 0.36,
  },
  3: {
    key: '3',
    colorId: 3,
    name: '翠绿 · 嫩芽蛋',
    shortLabel: '翠绿',
    bodyColor: '#34DA5C',
    irisColor: '#1F7A3E',
    mouthColor: '#19572E',
    sheenTint: '#A8F7BC',
    shadeProfile: 'cool',
    expression: 'happy',
    accessory: 'sprout',
    accentColor: '#22B146',
    accentSecondaryColor: '#98F56E',
    cheekColor: '#FF8C9E',
    cheekOpacity: 0.4,
  },
  4: {
    key: '4',
    colorId: 4,
    name: '活力橙 · 橘子蛋',
    shortLabel: '活力橙',
    bodyColor: '#FF7B14',
    irisColor: '#A64B0C',
    mouthColor: '#7A3206',
    sheenTint: '#FFC68A',
    shadeProfile: 'warm',
    expression: 'happy',
    accessory: 'tangerine_leaf',
    accentColor: '#38B838',
    accentSecondaryColor: '#6F4A24',
    cheekColor: '#FF4E40',
    cheekOpacity: 0.34,
  },
  5: {
    key: '5',
    colorId: 5,
    name: '青碧 · 水滴蛋',
    shortLabel: '青碧',
    bodyColor: '#00D5E8',
    irisColor: '#0E788C',
    mouthColor: '#0E5566',
    sheenTint: '#A8F6FF',
    shadeProfile: 'cool',
    expression: 'curious',
    accessory: 'wave_tuft',
    accentColor: '#6CF2FF',
    accentSecondaryColor: '#FFFFFF',
    cheekColor: '#FF94AE',
    cheekOpacity: 0.38,
  },
  7: {
    key: '7',
    colorId: 7,
    name: '森林绿 · 贝雷蛋',
    shortLabel: '森林绿',
    bodyColor: '#0EA854',
    irisColor: '#90D044',
    mouthColor: '#0B4D28',
    sheenTint: '#8AEAB5',
    shadeProfile: 'cool',
    expression: 'calm',
    accessory: 'beret',
    accentColor: '#0C6A38',
    accentSecondaryColor: '#FFE194',
  },
  8: {
    key: '8',
    colorId: 8,
    name: '柠檬黄 · 经典原蛋',
    shortLabel: '柠檬黄',
    bodyColor: '#FFE033',
    irisColor: '#7DB544',
    mouthColor: '#7A5B22',
    sheenTint: '#FFF4A3',
    shadeProfile: 'warm',
    expression: 'smile',
    accessory: 'none',
  },
  9: {
    key: '9',
    colorId: 9,
    name: '草莓粉 · 草莓蛋',
    shortLabel: '草莓粉',
    bodyColor: '#FF4F96',
    irisColor: '#7E2E5E',
    mouthColor: '#7A1C46',
    sheenTint: '#FFBAD8',
    shadeProfile: 'berry',
    expression: 'happy',
    accessory: 'strawberry_cap',
    accentColor: '#40C452',
    accentSecondaryColor: '#FFF5B8',
    cheekColor: '#FF2E78',
    cheekOpacity: 0.38,
  },
  10: {
    key: '10',
    colorId: 10,
    name: '宝石红 · 皇冠蛋',
    shortLabel: '宝石红',
    bodyColor: '#FF333A',
    irisColor: '#E59A1C',
    mouthColor: '#7D1418',
    sheenTint: '#FF9EA1',
    shadeProfile: 'berry',
    expression: 'happy',
    accessory: 'crown',
    accentColor: '#FFD638',
    accentSecondaryColor: '#FFF8CC',
  },
  12: {
    key: '12',
    colorId: 12,
    name: '薄荷绿 · 蝴蝶结蛋',
    shortLabel: '薄荷绿',
    bodyColor: '#3EF0B2',
    irisColor: '#148263',
    mouthColor: '#0F5C46',
    sheenTint: '#B8FCE4',
    shadeProfile: 'cool',
    expression: 'smile',
    accessory: 'bow_clip',
    accentColor: '#FFFFFF',
    accentSecondaryColor: '#FF8CB4',
    cheekColor: '#FF84AA',
    cheekOpacity: 0.42,
  },
  13: {
    key: '13',
    colorId: 13,
    name: '葡萄紫 · 小恶魔蛋',
    shortLabel: '葡萄紫',
    bodyColor: '#944DFF',
    irisColor: '#FFC42E',
    mouthColor: '#451C80',
    sheenTint: '#D8BFFF',
    shadeProfile: 'berry',
    expression: 'cat',
    accessory: 'devil_horns',
    accentColor: '#6424C8',
    accentSecondaryColor: '#D6B8FF',
  },
  14: {
    key: '14',
    colorId: 14,
    name: '暖琥珀 · 蜂蜜蛋',
    shortLabel: '暖琥珀',
    bodyColor: '#FFB214',
    irisColor: '#8C4D0E',
    mouthColor: '#753E08',
    sheenTint: '#FFE38E',
    shadeProfile: 'warm',
    expression: 'smile',
    accessory: 'honey_drip',
    accentColor: '#FFF7D6',
    accentSecondaryColor: '#FFDD4E',
    cheekColor: '#FF6B36',
    cheekOpacity: 0.34,
  },
  15: {
    key: '15',
    colorId: 15,
    name: '酒红 · 毛线帽蛋',
    shortLabel: '酒红',
    bodyColor: '#D91C5A',
    irisColor: '#F2AA44',
    mouthColor: '#660D2A',
    sheenTint: '#FA96B6',
    shadeProfile: 'berry',
    expression: 'calm',
    accessory: 'beanie',
    accentColor: '#FFF0DA',
    accentSecondaryColor: '#F4D5A6',
  },
  16: {
    key: '16',
    colorId: 16,
    name: '薰衣草 · 天使蛋',
    shortLabel: '薰衣草',
    bodyColor: '#CA80FF',
    irisColor: '#567AE8',
    mouthColor: '#562980',
    sheenTint: '#EDD4FF',
    shadeProfile: 'berry',
    expression: 'calm',
    accessory: 'halo',
    accentColor: '#FFE04A',
    accentSecondaryColor: '#FFF8C9',
    cheekColor: '#FF8FC4',
    cheekOpacity: 0.38,
  },
  17: {
    key: '17',
    colorId: 17,
    name: '深靛蓝 · 星夜蛋',
    shortLabel: '深靛蓝',
    bodyColor: '#2B68FF',
    irisColor: '#FFD140',
    mouthColor: '#143180',
    sheenTint: '#9EC0FF',
    shadeProfile: 'cool',
    expression: 'curious',
    accessory: 'star_band',
    accentColor: '#FFE44E',
    accentSecondaryColor: '#1C3EA8',
  },
  18: {
    key: '18',
    colorId: 18,
    name: '樱花粉 · 兔耳蛋',
    shortLabel: '樱花粉',
    bodyColor: '#FF7CE0',
    irisColor: '#9C4088',
    mouthColor: '#7D266A',
    sheenTint: '#FFC9F4',
    shadeProfile: 'berry',
    expression: 'cat',
    accessory: 'bunny_ears',
    accentColor: '#FF7CE0',
    accentSecondaryColor: '#FFD6F4',
    cheekColor: '#FF4AA0',
    cheekOpacity: 0.44,
  },
};

export const MYSTERY_EGG_PRESET: EggPreset = {
  key: 'hidden',
  colorId: null,
  hidden: true,
  name: '神秘盲盒蛋',
  shortLabel: '盲盒?',
  bodyColor: '#191C24',
  irisColor: '#2B303D',
  mouthColor: '#111318',
  sheenTint: '#525D75',
  shadeProfile: 'neutral',
  expression: 'mystery',
  accessory: 'mystery_wrap',
  accentColor: '#FFD93B',
  accentSecondaryColor: '#FFFFFF',
};

export const MYSTERY_RAINBOW_PRESET: EggPreset = {
  key: 'mystery_unit',
  colorId: null,
  hidden: true,
  name: '珠光神秘蛋',
  shortLabel: '神秘?',
  bodyColor: '#B58DF7',
  irisColor: '#907BA5',
  mouthColor: '#3B1E78',
  sheenTint: '#EDE9FE',
  shadeProfile: 'berry',
  expression: 'mystery',
  accessory: 'mystery_wrap',
  accentColor: '#FFE047',
  accentSecondaryColor: '#3B1E78',
};

const FALLBACK_EGG_PRESETS = Object.values(EGG_CATALOG);

export function getEggPreset(colorId: number, hidden = false): EggPreset {
  if (hidden) return MYSTERY_EGG_PRESET;
  return (
    EGG_CATALOG[colorId] ??
    FALLBACK_EGG_PRESETS[Math.abs(colorId) % FALLBACK_EGG_PRESETS.length]
  );
}

export function getEggPresetByKey(key: string): EggPreset {
  if (key === 'hidden') return MYSTERY_EGG_PRESET;
  const num = Number(key);
  if (Number.isFinite(num) && EGG_CATALOG[num]) {
    return EGG_CATALOG[num];
  }
  return EGG_CATALOG[8];
}

export function getAllEggPresets(): EggPreset[] {
  const others = Object.values(EGG_CATALOG)
    .filter((p) => p.colorId !== 8)
    .sort((a, b) => (a.colorId ?? 0) - (b.colorId ?? 0));
  return [EGG_CATALOG[8], ...others, MYSTERY_EGG_PRESET];
}
