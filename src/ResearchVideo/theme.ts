import {getResearchFontFamily} from './font';

export const researchTheme = {
  colors: {
    ink: '#102A43',
    blue: '#1769AA',
    brightBlue: '#2F80ED',
    paleBlue: '#EAF4FC',
    surface: '#F7FAFC',
    white: '#FFFFFF',
    line: '#C9D8E6',
    muted: '#627D98',
    green: '#21867A',
    amber: '#C47F17',
  },
  fontFamily: getResearchFontFamily(),
} as const;
