import {lookup as dnsLookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {assertSafeRemoteImageUrl} from './openrouter-image-client.mjs';
import {safeApiErrorMessage} from './research-video-runtime.mjs';

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const RETRY_ATTEMPTS = 3;
const retryableStatus = (status) => status === 408 || status === 429 || status >= 500;
const defaultSleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const mediaTypeFromDataUrl = (value) => /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/u.exec(value);

const decodedInline = (value) => {
  if (typeof value !== 'string') return null;
  const match = mediaTypeFromDataUrl(value);
  if (!match) return null;
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) throw new Error('DashScope image output is empty or exceeds the 20MB limit.');
  return {buffer, mediaType: match[1]};
};

const responseImage = (payload) => {
  const first = payload?.data?.[0];
  if (typeof first?.b64_json === 'string') {
    const buffer = Buffer.from(first.b64_json, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) throw new Error('DashScope image output is empty or exceeds the 20MB limit.');
    return {buffer, mediaType: 'image/png'};
  }
  if (typeof first?.url === 'string') return decodedInline(first.url) ?? {remoteUrl: first.url};
  const content = payload?.output?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) {
    for (const part of content) {
      const value = part?.image ?? part?.image_url?.url ?? (part?.type === 'image_url' ? part?.image_url?.url : null);
      const inline = decodedInline(value);
      if (inline) return inline;
      if (typeof value === 'string') return {remoteUrl: value};
    }
  }
  const resultUrl = payload?.output?.results?.[0]?.url;
  if (typeof resultUrl === 'string') return decodedInline(resultUrl) ?? {remoteUrl: resultUrl};
  throw new Error('DashScope response did not contain an image.');
};

const downloadRemoteImage = async ({url, fetchImpl, lookup, timeoutMs}) => {
  let current = url;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const safeUrl = await assertSafeRemoteImageUrl(current, lookup);
    const response = await fetchImpl(safeUrl, {redirect: 'manual', signal: AbortSignal.timeout(timeoutMs)});
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location || redirects === MAX_REDIRECTS) throw new Error('DashScope image URL exceeded the redirect limit.');
      current = new URL(location, safeUrl).toString();
      continue;
    }
    if (!response.ok) throw new Error(`DashScope image download HTTP ${response.status}.`);
    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (declaredLength > MAX_IMAGE_BYTES) throw new Error('DashScope image exceeds the 20MB limit.');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) throw new Error('DashScope image is empty or exceeds the 20MB limit.');
    const mediaType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() || 'application/octet-stream';
    return {buffer, mediaType};
  }
  throw new Error('DashScope image URL exceeded the redirect limit.');
};

const buildRequest = ({endpoint, model, prompt, references}) => {
  const nativeMultimodal = endpoint.includes('/multimodal-generation/');
  if (!nativeMultimodal && references.length > 0) {
    throw Object.assign(new Error('The configured DashScope image generation endpoint does not support reference images.'), {code: 'IMAGE_REFERENCES_UNSUPPORTED'});
  }
  if (nativeMultimodal) {
    return {
      model,
      input: {messages: [{role: 'user', content: [
        ...references.map((reference) => ({image: `data:${reference.mediaType};base64,${reference.buffer.toString('base64')}`})),
        {text: prompt},
      ]}]},
      parameters: {size: '1920*1080', n: 1, watermark: false},
    };
  }
  return {model, prompt, n: 1, size: '1920*1080'};
};

export const requestDashScopeImage = async ({
  apiKey,
  endpoint,
  model,
  prompt,
  references = [],
  timeoutMs = 1_200_000,
  fetchImpl = fetch,
  lookup = dnsLookup,
  sleep = defaultSleep,
}) => {
  if (!apiKey) throw new Error('DashScope image API key is not configured.');
  if (!endpoint || !model) throw new Error('DashScope image endpoint or model is not configured.');
  const body = buildRequest({endpoint, model, prompt, references});
  for (let attempt = 1; attempt <= RETRY_ATTEMPTS; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json'},
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (attempt < RETRY_ATTEMPTS) {
        await sleep(250 * (2 ** (attempt - 1)));
        continue;
      }
      const cause = error instanceof Error && error.cause && typeof error.cause === 'object' ? error.cause : null;
      const code = cause && 'code' in cause && typeof cause.code === 'string' ? cause.code : 'NETWORK_ERROR';
      throw new Error(`DashScope image network request failed (${code}).`);
    }
    const text = await response.text();
    if (!response.ok) {
      const error = new Error(`Image HTTP ${response.status}: ${safeApiErrorMessage(text)}`);
      if (!retryableStatus(response.status) || attempt === RETRY_ATTEMPTS) throw error;
      await sleep(250 * (2 ** (attempt - 1)));
      continue;
    }
    const payload = JSON.parse(text);
    const decoded = responseImage(payload);
    const image = 'remoteUrl' in decoded
      ? await downloadRemoteImage({url: decoded.remoteUrl, fetchImpl, lookup, timeoutMs})
      : decoded;
    return {...image, usage: payload.usage ?? payload.output?.usage ?? null, attempts: attempt};
  }
  throw new Error('DashScope image generation exhausted all retry attempts.');
};

export const isDashScopeHost = (value) => {
  try {
    const url = new URL(value);
    return isIP(url.hostname) === 0 && (
      url.hostname === 'dashscope.aliyuncs.com' ||
      url.hostname === 'dashscope-intl.aliyuncs.com' ||
      url.hostname.endsWith('.maas.aliyuncs.com')
    );
  } catch {
    return false;
  }
};
