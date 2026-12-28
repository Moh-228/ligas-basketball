// Tokens from design-system/ligas-basketball/MASTER.md. The only place with color values.

export const colors = {
  primary: '#1E3A8A',
  onPrimary: '#FFFFFF',
  accent: '#C2410C',
  onAccent: '#FFFFFF',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  text: '#0F172A',
  textMuted: '#334155',
  fillMuted: '#E2E8F0',
  border: '#64748B',
  divider: '#CBD5E1',
  error: '#B91C1C',
  onError: '#FFFFFF',
  success: '#166534',
  warningFill: '#FEF08A',
  onWarning: '#713F12',
} as const;

export const fonts = {
  display: 'BebasNeue_400Regular',
  regular: 'SourceSans3_400Regular',
  semibold: 'SourceSans3_600SemiBold',
  bold: 'SourceSans3_700Bold',
} as const;

export const type = {
  score: { fontFamily: fonts.display, fontSize: 64, lineHeight: 68 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36 },
  heading: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 28 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 20 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { control: 8, card: 12 } as const;
/** Growth allowed to the controls that must all stay on screen while scoring. */
export const captureFontLimit = 1.4;
export const size = { touch: 48, control: 52, row: 56, capture: 64, player: 104, icon: 20, contentMax: 640 } as const;
