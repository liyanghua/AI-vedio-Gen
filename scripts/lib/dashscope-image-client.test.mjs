import {describe, expect, it, vi} from 'vitest';

const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

describe('DashScope image client', () => {
  it('reads the user-facing aliases without exposing their values', async () => {
    const {resolveImageProviderConfig} = await import('./image-provider.mjs');
    expect(resolveImageProviderConfig({
      IMAGE_PROVIDER: 'aliyun',
      image_alios_key: 'secret-key',
      dash_scope_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model_name: 'qwen-image-plus',
    })).toEqual({
      provider: 'dashscope',
      apiKey: 'secret-key',
      endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations',
      model: 'qwen-image-plus',
      supportsReferences: false,
    });
  });

  it('accepts an Alibaba Cloud MaaS base URL and resolves the image endpoint', async () => {
    const {resolveImageProviderConfig} = await import('./image-provider.mjs');
    expect(resolveImageProviderConfig({
      IMAGE_PROVIDER: 'aliyun',
      image_alios_key: 'secret-key',
      dash_scope_url: 'https://llm-example.cn-beijing.maas.aliyuncs.com/api/v1',
      model_name: 'qwen-image-3.0-pro',
    })).toEqual({
      provider: 'dashscope',
      apiKey: 'secret-key',
      endpoint: 'https://llm-example.cn-beijing.maas.aliyuncs.com/api/v1/images/generations',
      model: 'qwen-image-3.0-pro',
      supportsReferences: false,
    });
  });

  it('rejects lookalike hosts outside aliyuncs.com', async () => {
    const {resolveImageProviderConfig} = await import('./image-provider.mjs');
    expect(() => resolveImageProviderConfig({
      IMAGE_PROVIDER: 'aliyun',
      image_alios_key: 'secret-key',
      dash_scope_url: 'https://dashscope.aliyuncs.com.evil.example/api/v1',
      model_name: 'qwen-image-3.0-pro',
    })).toThrow(/official DashScope/u);
  });

  it('dispatches configured requests to DashScope and normalizes the result', async () => {
    const {requestConfiguredImage} = await import('./image-provider.mjs');
    const requestDashScope = vi.fn(async () => ({buffer: tinyPng, mediaType: 'image/png', attempts: 1}));
    const normalize = vi.fn(async (image) => ({...image, width: 1920, height: 1080}));
    const configuration = {
      provider: 'dashscope',
      apiKey: 'secret-key',
      endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations',
      model: 'qwen-image-plus',
      supportsReferences: false,
    };

    const result = await requestConfiguredImage({
      configuration,
      prompt: '企业团队协作场景',
      requestDashScope,
      normalize,
    });

    expect(requestDashScope).toHaveBeenCalledWith(expect.objectContaining({
      apiKey: 'secret-key',
      model: 'qwen-image-plus',
      prompt: '企业团队协作场景',
    }));
    expect(result).toMatchObject({mediaType: 'image/png', width: 1920, height: 1080, attempts: 1});
  });

  it('calls the OpenAI-compatible image endpoint and decodes base64 output', async () => {
    const {requestDashScopeImage} = await import('./dashscope-image-client.mjs');
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      data: [{b64_json: tinyPng.toString('base64')}],
      usage: {total_tokens: 12},
    }), {status: 200, headers: {'content-type': 'application/json'}}));

    const result = await requestDashScopeImage({
      apiKey: 'secret-key',
      endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations',
      model: 'qwen-image-plus',
      prompt: '企业团队协作场景',
      fetchImpl,
    });

    expect(result.buffer).toEqual(tinyPng);
    expect(result.mediaType).toBe('image/png');
    expect(result.usage).toEqual({total_tokens: 12});
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.headers.Authorization).toBe('Bearer secret-key');
    expect(JSON.parse(init.body)).toMatchObject({
      model: 'qwen-image-plus',
      prompt: '企业团队协作场景',
      n: 1,
      size: '1920*1080',
    });
  });

  it('sends validated reference images through the native multimodal endpoint', async () => {
    const {requestDashScopeImage} = await import('./dashscope-image-client.mjs');
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      output: {choices: [{message: {content: [{image: `data:image/png;base64,${tinyPng.toString('base64')}`} ]}}]},
    }), {status: 200, headers: {'content-type': 'application/json'}}));

    await requestDashScopeImage({
      apiKey: 'secret-key',
      endpoint: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
      model: 'qwen-image-edit-plus',
      prompt: '保持人物与上一镜头一致',
      references: [{buffer: tinyPng, mediaType: 'image/png'}],
      fetchImpl,
    });

    const [, init] = fetchImpl.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.input.messages[0].content).toEqual([
      {image: `data:image/png;base64,${tinyPng.toString('base64')}`},
      {text: '保持人物与上一镜头一致'},
    ]);
    expect(body.parameters).toMatchObject({size: '1920*1080', n: 1});
  });

  it('rejects reference images on the generation-only compatible endpoint', async () => {
    const {requestDashScopeImage} = await import('./dashscope-image-client.mjs');
    await expect(requestDashScopeImage({
      apiKey: 'secret-key',
      endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/images/generations',
      model: 'qwen-image-plus',
      prompt: '保持一致',
      references: [{buffer: tinyPng, mediaType: 'image/png'}],
      fetchImpl: vi.fn(),
    })).rejects.toMatchObject({code: 'IMAGE_REFERENCES_UNSUPPORTED'});
  });
});
