const parseFrameRate = (value) => {
  const [numerator, denominator = '1'] = String(value ?? '').split('/');
  const rate = Number(numerator) / Number(denominator);
  return Number.isFinite(rate) ? rate : 0;
};

export const validateBrandRenderProbe = ({
  probe,
  mode,
  expectedDurationSeconds,
}) => {
  const issues = [];
  const video = probe.streams?.find((stream) => stream.codec_type === 'video');
  const audio = probe.streams?.find((stream) => stream.codec_type === 'audio');
  const duration = Number(probe.format?.duration);
  const size = Number(probe.format?.size);

  if (video?.codec_name !== 'h264') issues.push('Render must use H264 video.');
  if (mode === 'final' && (video?.width !== 1920 || video?.height !== 1080)) {
    issues.push('Final render must be 1920x1080.');
  }
  if (mode === 'preview' && (!video || video.width <= 0 || video.height <= 0)) {
    issues.push('Preview render must contain a valid video frame size.');
  }
  const frameRate = parseFrameRate(video?.avg_frame_rate);
  if (frameRate < 29.9 || frameRate > 30.1) {
    issues.push('Render frame rate must be approximately 30fps.');
  }
  if (audio?.codec_name !== 'aac') {
    issues.push('Render must contain an AAC audio stream.');
  }
  if (!Number.isFinite(duration) || Math.abs(duration - expectedDurationSeconds) > 1.5) {
    issues.push(
      `Render duration must be within 1.5s of ${expectedDurationSeconds.toFixed(3)}s.`,
    );
  }
  if (!Number.isFinite(size) || size <= 1024) {
    issues.push('Render file must be nonzero and larger than 1KB.');
  }
  return issues;
};
