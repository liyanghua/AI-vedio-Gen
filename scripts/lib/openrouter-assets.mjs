import {createHash} from 'node:crypto';

export const parseEnv = (source) => {
  const values = {};

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }

  return values;
};

export const buildImageRequest = ({model, prompt, references = []}) => ({
  model,
  messages: [{role: 'user', content: references.length === 0 ? prompt : [
    {type: 'text', text: prompt},
    ...references.map((reference) => ({
      type: 'image_url',
      image_url: {url: `data:${reference.mediaType};base64,${reference.buffer.toString('base64')}`},
    })),
  ]}],
  modalities: ['image', 'text'],
  image_config: {aspect_ratio: '16:9'},
});

const parseDataUrl = (value) => {
  if (typeof value !== 'string') return null;
  const match = value.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;

  return {
    buffer: Buffer.from(match[2].replace(/\s/g, ''), 'base64'),
    mediaType: match[1],
  };
};

const parseRemoteUrl = (value) => {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? {remoteUrl: url.toString()} : null;
  } catch {
    return null;
  }
};

export const decodeImageResponse = (response) => {
  const message = response?.choices?.[0]?.message;
  const candidates = [];

  for (const image of message?.images ?? []) {
    candidates.push(image?.image_url?.url, image?.image_url, image?.url);
  }

  if (Array.isArray(message?.content)) {
    for (const part of message.content) {
      candidates.push(
        part?.image_url?.url,
        part?.image_url,
        part?.url,
        part?.source?.data,
      );
    }
  } else {
    candidates.push(message?.content);
  }

  for (const candidate of candidates) {
    const parsed = parseDataUrl(candidate);
    if (parsed?.buffer.length) return parsed;
    const remote = parseRemoteUrl(candidate);
    if (remote) return remote;
  }

  throw new Error(
    `OpenRouter response did not contain an image. Message fields: ${Object.keys(message ?? {}).join(', ') || 'none'}`,
  );
};

export const normalizeNarrationPronunciation = (text) =>
  text
    .replace(/GMV/gi, 'G、M、V')
    .replace(/ROI/gi, 'R、O、I')
    .replace(/CRM/gi, 'C、R、M')
    .replace(/AI/gi, '人工智能')
    .replace(/\s*Agent/gi, '智能体');

export const buildNarrationRequest = ({model, input, instructions}) => ({
  model,
  input,
  voice: 'Ara',
  response_format: 'mp3',
  instructions,
});

export const sha256 = (value) =>
  createHash('sha256').update(value).digest('hex');

export const getPngDimensions = (buffer) => {
  const signature = buffer.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a' || buffer.length < 24) {
    throw new Error('Generated image is not a valid PNG file.');
  }

  return {width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20)};
};
