import {createCanvas} from '@napi-rs/canvas';
import {beforeAll, describe, expect, it} from 'vitest';

let client;

beforeAll(async () => {
  client = await import('./openrouter-image-client.mjs').catch(() => null);
});

const imageResponse = (bytes) => new Response(JSON.stringify({
  choices: [{message: {images: [{image_url: {url: `data:image/png;base64,${bytes.toString('base64')}`}}]}}],
  usage: {images: 1},
}), {status: 200, headers: {'content-type': 'application/json'}});

describe('OpenRouter image client', () => {
  it('exports the image request API', () => {
    expect(client?.requestOpenRouterImage).toBeTypeOf('function');
    expect(client?.normalizeGeneratedImage).toBeTypeOf('function');
  });

  it('retries 429 and 5xx responses, then returns the generated image', async () => {
    let attempts = 0;
    const bytes = Buffer.from('image-bytes');
    const result = await client.requestOpenRouterImage({
      apiKey: 'test-key',
      model: 'google/gemini-3.1-flash-lite-image',
      prompt: '企业团队协作，无文字',
      fetchImpl: async () => {
        attempts += 1;
        if (attempts === 1) return new Response('busy', {status: 429});
        if (attempts === 2) return new Response('gateway', {status: 502});
        return imageResponse(bytes);
      },
      sleep: async () => {},
    });

    expect(attempts).toBe(3);
    expect(result).toMatchObject({buffer: bytes, mediaType: 'image/png', usage: {images: 1}, attempts: 3});
  });

  it('does not retry a 403 response', async () => {
    let attempts = 0;
    await expect(client.requestOpenRouterImage({
      apiKey: 'test-key', model: 'model', prompt: 'prompt',
      fetchImpl: async () => { attempts += 1; return new Response('{"error":{"message":"region denied"}}', {status: 403}); },
      sleep: async () => {},
    })).rejects.toThrow('HTTP 403: region denied');
    expect(attempts).toBe(1);
  });

  it('retries network failures and preserves a safe diagnostic', async () => {
    let attempts = 0;
    await expect(client.requestOpenRouterImage({
      apiKey: 'test-key', model: 'model', prompt: 'prompt',
      fetchImpl: async () => { attempts += 1; throw new TypeError('fetch failed', {cause: Object.assign(new Error('dns unavailable'), {code: 'ENOTFOUND'})}); },
      sleep: async () => {},
    })).rejects.toThrow(/network request failed.*ENOTFOUND/i);
    expect(attempts).toBe(3);
  });

  it('rejects temporary image URLs that resolve to a private address', async () => {
    const api = new Response(JSON.stringify({choices: [{message: {images: [{image_url: {url: 'https://images.example.test/result.png'}}]}}]}), {status: 200});
    await expect(client.requestOpenRouterImage({
      apiKey: 'test-key', model: 'model', prompt: 'prompt',
      fetchImpl: async () => api,
      lookup: async () => [{address: '127.0.0.1', family: 4}],
    })).rejects.toThrow('private network');
  });

  it('downloads a safe temporary URL without returning the URL to callers', async () => {
    const bytes = Buffer.from('remote-image');
    const fetchImpl = async (url) => String(url).includes('chat/completions')
      ? new Response(JSON.stringify({choices: [{message: {images: [{image_url: {url: 'https://cdn.example.test/result.png'}}]}}], usage: {images: 1}}), {status: 200})
      : new Response(bytes, {status: 200, headers: {'content-type': 'image/png', 'content-length': String(bytes.length)}});
    const result = await client.requestOpenRouterImage({
      apiKey: 'test-key', model: 'model', prompt: 'prompt', fetchImpl,
      lookup: async () => [{address: '203.0.113.10', family: 4}],
    });

    expect(result).toMatchObject({buffer: bytes, mediaType: 'image/png'});
    expect(result).not.toHaveProperty('remoteUrl');
  });
});

describe('generated image normalization', () => {
  it('normalizes a landscape JPEG to a canonical 1920x1080 PNG', async () => {
    const canvas = createCanvas(1600, 1000);
    const context = canvas.getContext('2d');
    context.fillStyle = '#224466';
    context.fillRect(0, 0, 1600, 1000);
    const source = await canvas.encode('jpeg', 80);

    const normalized = await client.normalizeGeneratedImage({buffer: source, mediaType: 'image/jpeg'});

    expect(normalized).toMatchObject({
      mediaType: 'image/png',
      sourceWidth: 1600,
      sourceHeight: 1000,
      width: 1920,
      height: 1080,
    });
    expect(normalized.buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });
});
