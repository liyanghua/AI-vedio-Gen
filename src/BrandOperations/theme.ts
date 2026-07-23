import {getBrandFontFamily} from './font';

export const brandOperationsTheme = {
  colors: {
    deepBlue: '#0B1F3A',
    brightBlue: '#2F80ED',
    positive: '#27AE60',
    risk: '#F2994A',
    ink: '#132238',
    muted: '#637083',
    line: '#D8E1EC',
    surface: '#F4F7FB',
    white: '#FFFFFF',
  },
  fonts: {
    sans: getBrandFontFamily(),
  },
  safeArea: {
    horizontal: 96,
    top: 72,
    bottom: 112,
  },
} as const;
