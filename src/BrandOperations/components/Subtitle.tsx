import {createContext, useContext, type CSSProperties, type PropsWithChildren} from 'react';
import {brandOperationsTheme} from '../theme';

type SubtitleProps = {
  text: string;
  accentColor?: string;
};

export const SUBTITLE_LAYOUT = {
  bottom: 96,
  minHeight: 74,
  minimumGap: 16,
  requiredClearance: 186,
} as const;

const subtitleStyle: CSSProperties = {
  position: 'absolute',
  left: '50%',
  bottom: SUBTITLE_LAYOUT.bottom,
  width: 1480,
  minHeight: SUBTITLE_LAYOUT.minHeight,
  transform: 'translateX(-50%)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '14px 36px',
  boxSizing: 'border-box',
  borderRadius: 6,
  color: brandOperationsTheme.colors.white,
  backgroundColor: 'rgba(11, 31, 58, 0.92)',
  fontFamily: brandOperationsTheme.fonts.sans,
  fontSize: 34,
  fontWeight: 600,
  lineHeight: 1.35,
  textAlign: 'center',
  whiteSpace: 'pre-line',
  zIndex: 100,
};

const SceneSubtitleSuppressionContext = createContext(false);

export const SceneSubtitleSuppression = ({children}: PropsWithChildren) => (
  <SceneSubtitleSuppressionContext.Provider value>
    {children}
  </SceneSubtitleSuppressionContext.Provider>
);

export const Subtitle = ({text, accentColor}: SubtitleProps) => {
  const suppressed = useContext(SceneSubtitleSuppressionContext);
  if (suppressed) return null;

  return (
    <div
      style={{
        ...subtitleStyle,
        borderTop: `3px solid ${accentColor ?? brandOperationsTheme.colors.brightBlue}`,
      }}
    >
      {text}
    </div>
  );
};
