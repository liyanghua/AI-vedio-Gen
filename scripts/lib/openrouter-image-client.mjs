import {lookup as dnsLookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {createCanvas, loadImage} from '@napi-rs/canvas';
import {buildImageRequest, decodeImageResponse} from './openrouter-assets.mjs';
import {safeApiErrorMessage} from './research-video-runtime.mjs';

const OPENROUTER_IMAGE_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const RETRY_ATTEMPTS = 3;

const privateIpv4 = (address) => {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return true;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19));
};

const privateIpv6 = (address) => {
  const normalized = address.toLowerCase();
  return normalized === '::' || normalized === '::1' || normalized.startsWith('fc') ||
    normalized.startsWith('fd') || normalized.startsWith('fe8') || normalized.startsWith('fe9') ||
    normalized.startsWith('fea') || normalized.startsWith('feb') || normalized.startsWith('::ffff:127.');
};

export const assertSafeRemoteImageUrl = async (value, lookup = dnsLookup) => {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Temporary image URL must use HTTPS without credentials.');
  const addresses = isIP(url.hostname)
    ? [{address: url.hostname, family: isIP(url.hostname)}]
    : await lookup(url.hostname, {all: true, verbatim: true});
  if (!addresses.length || addresses.some(({address, family}) => family === 4 ? privateIpv4(address) : privateIpv6(address))) {
    throw new Error('Temporary image URL resolves to a private network address.');
  }
  return url;
};

const downloadRemoteImage = async ({url, fetchImpl, lookup, timeoutMs}) => {
  let current = url;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const safeUrl = await assertSafeRemoteImageUrl(current, lookup);
    const response = await fetchImpl(safeUrl, {redirect: 'manual', signal: AbortSignal.timeout(timeoutMs)});
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location || redirects === MAX_REDIRECTS) throw new Error('Temporary image URL exceeded the redirect limit.');
      current = new URL(location, safeUrl).toString();
      continue;
    }
    if (!response.ok) throw new Error(`Temporary image download HTTP ${response.status}.`);
    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (declaredLength > MAX_IMAGE_BYTES) throw new Error('Temporary image exceeds the 20MB limit.');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) throw new Error('Temporary image is empty or exceeds the 20MB limit.');
    const mediaType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() || 'application/octet-stream';
    return {buffer, mediaType};
  }
  throw new Error('Temporary image URL exceeded the redirect limit.');
};

const retryableStatus = (status) => status === 408 || status === 429 || status >= 500;
const defaultSleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export const requestOpenRouterImage = async ({
  apiKey,
  model,
  prompt,
  references = [],
  timeoutMs = 1_200_000,
  fetchImpl = fetch,
  lookup = dnsLookup,
  sleep = defaultSleep,
}) => {
  for (let attempt = 1; attempt <= RETRY_ATTEMPTS; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(OPENROUTER_IMAGE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://local.motionkit.invalid',
          'X-Title': 'MotionKit Research Video Generator',
        },
        body: JSON.stringify(buildImageRequest({model, prompt, references})),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (attempt < RETRY_ATTEMPTS) {
        await sleep(250 * (2 ** (attempt - 1)));
        continue;
      }
      const cause = error instanceof Error && error.cause && typeof error.cause === 'object'
        ? error.cause
        : null;
      const code = cause && 'code' in cause && typeof cause.code === 'string' ? cause.code : 'NETWORK_ERROR';
      throw new Error(`Image network request failed (${code}).`);
    }
    const body = await response.text();
    if (!response.ok) {
      const error = new Error(`Image HTTP ${response.status}: ${safeApiErrorMessage(body)}`);
      if (!retryableStatus(response.status) || attempt === RETRY_ATTEMPTS) throw error;
      await sleep(250 * (2 ** (attempt - 1)));
      continue;
    }
    const payload = JSON.parse(body);
    const decoded = decodeImageResponse(payload);
    const image = 'remoteUrl' in decoded
      ? await downloadRemoteImage({url: decoded.remoteUrl, fetchImpl, lookup, timeoutMs})
      : decoded;
    return {...image, usage: payload.usage ?? null, attempts: attempt};
  }
  throw new Error('Image generation exhausted all retry attempts.');
};

export const normalizeGeneratedImage = async ({buffer, mediaType}) => {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(mediaType)) {
    throw new Error(`Unsupported generated image format: ${mediaType}.`);
  }
  const image = await loadImage(buffer);
  if (image.width < 1280 || image.height < 720) {
    throw new Error(`Image is below 1280x720: ${image.width}x${image.height}.`);
  }
  const canvas = createCanvas(1920, 1080);
  const context = canvas.getContext('2d');
  const sourceRatio = image.width / image.height;
  const targetRatio = 16 / 9;
  const sourceWidth = sourceRatio > targetRatio ? image.height * targetRatio : image.width;
  const sourceHeight = sourceRatio > targetRatio ? image.height : image.width / targetRatio;
  const sourceX = (image.width - sourceWidth) / 2;
  const sourceY = (image.height - sourceHeight) / 2;
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, 1920, 1080);
  const normalized = await canvas.encode('png');
  return {
    buffer: normalized,
    mediaType: 'image/png',
    sourceMediaType: mediaType,
    sourceWidth: image.width,
    sourceHeight: image.height,
    width: 1920,
    height: 1080,
  };
};
