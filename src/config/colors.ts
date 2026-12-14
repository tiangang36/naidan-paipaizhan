export interface CarColorSpec {
  id: number;
  name: string;
  fill: string;
  dark: string;
  light: string;
  text: string;
}

const COLOR_MAP: Record<number, CarColorSpec> = {
  1: { id: 1, name: '天蓝', fill: '#29B6FF', dark: '#0B7AC2', light: '#99DDFF', text: '#FFFFFF' },
  2: { id: 2, name: '焦糖棕', fill: '#C87428', dark: '#8A4B11', light: '#EEB078', text: '#FFFFFF' },
  3: { id: 3, name: '翠绿', fill: '#34DA5C', dark: '#179E37', light: '#99F2AE', text: '#FFFFFF' },
  4: { id: 4, name: '活力橙', fill: '#FF7B14', dark: '#C45300', light: '#FFBB85', text: '#FFFFFF' },
  5: { id: 5, name: '青碧', fill: '#00D5E8', dark: '#0090A3', light: '#8FF0FA', text: '#FFFFFF' },
  7: { id: 7, name: '森林绿', fill: '#0EA854', dark: '#087539', light: '#7CE3AA', text: '#FFFFFF' },
  8: { id: 8, name: '柠檬黄', fill: '#FFE033', dark: '#C9A200', light: '#FFF4A8', text: '#3F2E00' },
  9: { id: 9, name: '草莓粉', fill: '#FF4F96', dark: '#BF1D5E', light: '#FFA6CA', text: '#FFFFFF' },
  10: { id: 10, name: '宝石红', fill: '#FF333A', dark: '#BF1218', light: '#FF999D', text: '#FFFFFF' },
  12: { id: 12, name: '薄荷绿', fill: '#3EF0B2', dark: '#10AC75', light: '#A6FAE0', text: '#0B3B28' },
  13: { id: 13, name: '葡萄紫', fill: '#944DFF', dark: '#611FD1', light: '#CEADFF', text: '#FFFFFF' },
  14: { id: 14, name: '暖琥珀', fill: '#FFB214', dark: '#C47E00', light: '#FFDE8A', text: '#3E2300' },
  15: { id: 15, name: '酒红', fill: '#D91C5A', dark: '#960D3A', light: '#F58CAE', text: '#FFFFFF' },
  16: { id: 16, name: '薰衣草', fill: '#CA80FF', dark: '#913FD4', light: '#E8C9FF', text: '#FFFFFF' },
  17: { id: 17, name: '深靛蓝', fill: '#2B68FF', dark: '#1542B8', light: '#91B4FF', text: '#FFFFFF' },
  18: { id: 18, name: '樱花粉', fill: '#FF7CE0', dark: '#C438A3', light: '#FFBFF0', text: '#FFFFFF' },
};

const FALLBACK_COLORS = Object.values(COLOR_MAP);

export function getCarColor(colorId: number): CarColorSpec {
  return COLOR_MAP[colorId] ?? FALLBACK_COLORS[Math.abs(colorId) % FALLBACK_COLORS.length];
}

export function getAllCarColors(): CarColorSpec[] {
  return FALLBACK_COLORS;
}
