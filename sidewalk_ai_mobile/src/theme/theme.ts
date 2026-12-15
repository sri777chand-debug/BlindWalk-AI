/**
 * Premium Black + Burgundy + White Theme for BlindWalk AI – Smart Navigation Assistant.
 * Designed for luxurious visual polish, high contrast, large touch targets,
 * and clear legibility for visually impaired users and Android TalkBack.
 */

export const Colors = {
  // Core Black & Dark Surfaces
  background: '#080808',
  backgroundSecondary: '#121212',
  surface: '#121212',
  surfaceElevated: '#181818',
  surfaceGlass: 'rgba(24, 24, 24, 0.88)',
  surfaceBorder: '#302027',

  // Burgundy Accent Spectrum
  deepBurgundy: '#4A1028',
  primaryBurgundy: '#64152F',
  richBurgundy: '#800F35',
  roseBurgundy: '#9E234B',
  softRose: '#C04A70',
  burgundyGlow: 'rgba(158, 35, 75, 0.35)',
  burgundyTint: 'rgba(100, 21, 47, 0.22)',

  // Typography & Foregrounds
  textPrimary: '#FFFFFF',
  textSecondary: '#B8B0B3',
  textMuted: '#8A8084',

  // Backward-compatible aliases mapped to Burgundy palette
  primaryBlue: '#64152F',
  primaryBlueBright: '#9E234B',
  accentCyan: '#C04A70',
  whiteButtonBg: '#FFFFFF',
  whiteButtonText: '#080808',

  // Semantic Status Colors (paired with icons & text labels, never color-only)
  criticalBg: '#4A1028',
  criticalBorder: '#C04A70',
  warningBg: '#36210B',
  warningBorder: '#F59E0B',
  safeBg: '#0A291E',
  safeBorder: '#34D399',
  mockBadgeBg: '#2A1321',
  mockBadgeBorder: '#C04A70',
} as const;

export const Gradients = {
  deepToRich: ['#4A1028', '#800F35'] as const,
  burgundyToRose: ['#64152F', '#9E234B'] as const,
  blackToDeep: ['#080808', '#4A1028'] as const,
};

export const Spacing = {
  xs: 6,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const Typography = {
  heroTitle: 34,
  appTitle: 28,
  screenTitle: 24,
  sectionTitle: 20,
  bodyLarge: 18,
  body: 16,
  caption: 14,
  small: 12,
  buttonLabel: 18,
} as const;

export const TouchTargets = {
  minButtonHeight: 60,
  largeButtonHeight: 72,
  borderRadius: 16,
  cardRadius: 20,
  pillRadius: 999,
} as const;
