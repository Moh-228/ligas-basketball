// Tokens from design-system/ligas-basketball/MASTER.md. The only place with color
// values. No React here, so the contrast test can read it.

export interface Palette {
  background: string;
  surface: string;
  raised: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  accent: string;
  onAccent: string;
  text: string;
  textMuted: string;
  disabled: string;
  fillMuted: string;
  border: string;
  divider: string;
  error: string;
  onError: string;
  success: string;
  warningFill: string;
  onWarning: string;
}

export const dark: Palette = {
  background: '#0E0F12',
  surface: '#181A20',
  raised: '#22252E',
  primary: '#F97316',
  primaryPressed: '#EA580C',
  primarySoft: 'rgba(249, 115, 22, 0.14)',
  onPrimary: '#0E0F12',
  accent: '#F97316',
  onAccent: '#0E0F12',
  text: '#F4F4F5',
  textMuted: '#A1A1AA',
  disabled: '#52525B',
  fillMuted: '#22252E',
  border: '#71717A',
  divider: 'rgba(255, 255, 255, 0.08)',
  error: '#FB7185',
  onError: '#0E0F12',
  success: '#4ADE80',
  warningFill: '#3A3212',
  onWarning: '#FDE047',
};

/** High contrast and light, for scoring under the sun. */
export const sun: Palette = {
  background: '#FFFFFF',
  surface: '#FFFFFF',
  raised: '#F1F5F9',
  primary: '#9A3412',
  primaryPressed: '#7C2D12',
  primarySoft: '#FFEDD5',
  onPrimary: '#FFFFFF',
  accent: '#9A3412',
  onAccent: '#FFFFFF',
  text: '#000000',
  textMuted: '#1F2937',
  disabled: '#94A3B8',
  fillMuted: '#E2E8F0',
  border: '#1F2937',
  divider: '#64748B',
  error: '#9F1239',
  onError: '#FFFFFF',
  success: '#14532D',
  warningFill: '#FDE047',
  onWarning: '#422006',
};

/**
 * The printed scoresheet. As on paper, periods 1 and 3 are written in one color
 * and periods 2, 4 and overtimes in another.
 */
export const paper = {
  page: '#FFFFFF',
  ink: '#000000',
  shade: '#E2E8F0',
  odd: '#9F1239',
  even: '#1E3A8A',
};

/** The app's theme, for what does not follow the scoresheet's sun mode. */
export const colors = dark;

export const fonts = {
  regular: 'SourceSans3_400Regular',
  semibold: 'SourceSans3_600SemiBold',
  bold: 'SourceSans3_700Bold',
  heavy: 'SourceSans3_800ExtraBold',
} as const;

export const type = {
  score: { fontFamily: fonts.heavy, fontSize: 64, lineHeight: 68, fontVariant: ['tabular-nums' as const] },
  title: { fontFamily: fonts.heavy, fontSize: 32, lineHeight: 38 },
  heading: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 28 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 20 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { control: 12, card: 20, sheet: 28, pill: 999 } as const;
/** Animation lengths in milliseconds. */
export const motion = { fast: 120, base: 220, pulse: 800 } as const;
/** Growth allowed to the controls that must all stay on screen while scoring. */
export const captureFontLimit = 1.4;
export const size = { touch: 48, tabBar: 64, control: 52, row: 56, capture: 64, player: 104, icon: 20, badge: 28, contentMax: 640 } as const;
