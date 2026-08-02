import {describe, expect, it} from 'vitest';
import {
  buildImageRequest,
  buildNarrationRequest,
  decodeImageResponse,
  getPngDimensions,
  normalizeNarrationPronunciation,
  parseEnv,
  sha256,
} from './openrouter-assets.mjs';

describe('parseEnv', () => {
  it('parses quoted values and ignores comments without exposing unrelated text', () => {
    expect(
      parseEnv('OPENROUTER_API_KEY="secret-value"\n# note\nMODEL=demo\n'),
    ).toEqual({OPENROUTER_API_KEY: 'secret-value', MODEL: 'demo'});
  });
});

describe('OpenRouter image requests', () => {
  it('requests a single 16:9 image with image output enabled', () => {
    const request = buildImageRequest({model: 'vendor/image-model', prompt: 'p'});

    expect(request).toEqual({
      model: 'vendor/image-model',
      messages: [{role: 'user', content: 'p'}],
      modalities: ['image', 'text'],
      image_config: {aspect_ratio: '16:9'},
    });
  });

  it('places audited reference images into a multimodal request', () => {
    const request = buildImageRequest({
      model: 'vendor/image-model',
      prompt: 'p',
      references: [{mediaType: 'image/png', buffer: Buffer.from('reference')}],
    });

    expect(request.messages[0].content).toEqual([
      {type: 'text', text: 'p'},
      {type: 'image_url', image_url: {url: `data:image/png;base64,${Buffer.from('reference').toString('base64')}`}},
    ]);
  });

  it('decodes an image from the OpenRouter message images shape', () => {
    const bytes = Buffer.from('png bytes');
    const response = {
      choices: [
        {
          message: {
            images: [
              {
                type: 'image_url',
                image_url: {url: `data:image/png;base64,${bytes.toString('base64')}`},
              },
            ],
          },
        },
      ],
    };

    expect(decodeImageResponse(response)).toEqual({
      buffer: bytes,
      mediaType: 'image/png',
    });
  });

  it('returns an HTTPS image reference for Gemini responses that use a temporary URL', () => {
    const response = {
      choices: [{message: {images: [{image_url: {url: 'https://images.example.test/generated.png'}}]}}],
    };

    expect(decodeImageResponse(response)).toEqual({
      remoteUrl: 'https://images.example.test/generated.png',
    });
  });
});

describe('narration pronunciation', () => {
  it('normalizes acronyms and Agent without changing the surrounding Chinese copy', () => {
    expect(
      normalizeNarrationPronunciation('平台 ROI、渠道 GMV、AI、CRM 和多 Agent。'),
    ).toBe('平台 R、O、I、渠道 G、M、V、人工智能、C、R、M 和多智能体。');
  });

  it('builds the requested Grok voice request', () => {
    expect(
      buildNarrationRequest({
        model: 'x-ai/grok-voice-tts-1.0',
        input: '旁白',
        instructions: '沉稳专业',
      }),
    ).toEqual({
      model: 'x-ai/grok-voice-tts-1.0',
      input: '旁白',
      voice: 'Ara',
      response_format: 'mp3',
      instructions: '沉稳专业',
    });
  });
});

describe('asset metadata helpers', () => {
  it('calculates stable hashes', () => {
    expect(sha256(Buffer.from('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('reads PNG width and height from IHDR', () => {
    const png = Buffer.alloc(24);
    Buffer.from('89504e470d0a1a0a', 'hex').copy(png, 0);
    png.writeUInt32BE(1920, 16);
    png.writeUInt32BE(1080, 20);

    expect(getPngDimensions(png)).toEqual({width: 1920, height: 1080});
  });
});
