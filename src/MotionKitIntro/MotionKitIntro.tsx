import type {CSSProperties} from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {getScene, getTimelineProgress} from '../timeline';
import type {MotionKitProps} from './schema';

const mono: CSSProperties = {
  fontFamily: 'SFMono-Regular, Consolas, Liberation Mono, monospace',
};

export const MotionKitIntro = ({
  title,
  subtitle,
  accentColor,
  backgroundColor,
}: MotionKitProps) => {
  const frame = useCurrentFrame();
  const {durationInFrames, fps} = useVideoConfig();
  const scene = getScene(frame);
  const progress = getTimelineProgress(frame, durationInFrames - 1);
  const entrance = spring({frame, fps, config: {damping: 18, stiffness: 110}});
  const featureEntrance = spring({
    frame: frame - 55,
    fps,
    config: {damping: 20, stiffness: 120},
  });
  const outroEntrance = spring({
    frame: frame - 140,
    fps,
    config: {damping: 18, stiffness: 100},
  });
  const titleExit = interpolate(frame, [45, 58], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const featureExit = interpolate(frame, [130, 143], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        color: '#f6f7f9',
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 48,
          border: '1px solid rgba(255,255,255,0.14)',
        }}
      />

      <div
        style={{
          position: 'absolute',
          top: 78,
          left: 84,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          ...mono,
          fontSize: 24,
          letterSpacing: 0,
        }}
      >
        <div style={{width: 18, height: 18, backgroundColor: accentColor}} />
        MOTIONKIT / 001
      </div>

      {scene === 'intro' ? (
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            padding: '0 148px',
            opacity: titleExit,
            transform: `translateY(${interpolate(entrance, [0, 1], [70, 0])}px)`,
          }}
        >
          <div style={{...mono, color: accentColor, fontSize: 27, marginBottom: 28}}>
            REACT → FRAMES → VIDEO
          </div>
          <h1
            style={{
              fontSize: 108,
              lineHeight: 0.98,
              maxWidth: 1320,
              margin: 0,
              letterSpacing: 0,
              fontWeight: 760,
            }}
          >
            {title}
          </h1>
          <p style={{fontSize: 34, color: '#aeb2ba', margin: '42px 0 0', maxWidth: 1050}}>
            {subtitle}
          </p>
        </AbsoluteFill>
      ) : null}

      {scene === 'feature' ? (
        <AbsoluteFill
          style={{
            padding: '170px 150px 150px',
            opacity: featureExit,
            transform: `translateY(${interpolate(featureEntrance, [0, 1], [60, 0])}px)`,
          }}
        >
          <div style={{...mono, color: '#8f949d', fontSize: 24}}>COMPOSITION PIPELINE</div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 24,
              marginTop: 52,
            }}
          >
            {[
              ['01', 'Code', 'Build scenes with React components.'],
              ['02', 'Preview', 'Scrub and inspect every frame.'],
              ['03', 'Render', 'Export a real MP4 on your machine.'],
            ].map(([number, label, copy], index) => {
              const itemIn = spring({
                frame: frame - 62 - index * 7,
                fps,
                config: {damping: 18, stiffness: 130},
              });
              return (
                <div
                  key={number}
                  style={{
                    minHeight: 430,
                    borderTop: `8px solid ${index === 1 ? '#4fd1c5' : accentColor}`,
                    background: '#191b20',
                    padding: 38,
                    opacity: itemIn,
                    transform: `translateY(${interpolate(itemIn, [0, 1], [50, 0])}px)`,
                  }}
                >
                  <div style={{...mono, fontSize: 24, color: '#858a93'}}>{number}</div>
                  <div style={{fontSize: 62, fontWeight: 720, marginTop: 120}}>{label}</div>
                  <div style={{fontSize: 28, lineHeight: 1.4, color: '#aeb2ba', marginTop: 20}}>
                    {copy}
                  </div>
                </div>
              );
            })}
          </div>
        </AbsoluteFill>
      ) : null}

      {scene === 'outro' ? (
        <AbsoluteFill
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            transform: `scale(${interpolate(outroEntrance, [0, 1], [0.9, 1])})`,
            opacity: outroEntrance,
          }}
        >
          <div style={{width: 72, height: 72, backgroundColor: accentColor, marginBottom: 40}} />
          <div style={{fontSize: 92, fontWeight: 760}}>Your timeline is code.</div>
          <div style={{...mono, color: '#aeb2ba', fontSize: 28, marginTop: 28}}>
            npm run dev · npm run render
          </div>
        </AbsoluteFill>
      ) : null}

      <div
        style={{
          position: 'absolute',
          left: 84,
          right: 84,
          bottom: 76,
          height: 5,
          background: 'rgba(255,255,255,0.12)',
        }}
      >
        <div
          style={{
            width: `${progress * 100}%`,
            height: '100%',
            backgroundColor: accentColor,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
