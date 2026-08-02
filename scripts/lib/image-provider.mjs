const first = (environment, keys) => {
  for (const key of keys) {
    const value = environment[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

const dashScopeEndpoint = (value) => {
  const parsed = new URL(value);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('dash_scope_url must be an HTTPS URL without credentials.');
  }
  const officialHost = parsed.hostname === 'dashscope.aliyuncs.com' ||
    parsed.hostname === 'dashscope-intl.aliyuncs.com' ||
    parsed.hostname.endsWith('.maas.aliyuncs.com');
  if (!officialHost) {
    throw new Error('dash_scope_url must use an official DashScope aliyuncs.com host.');
  }
  const pathname = parsed.pathname.replace(/\/+$/u, '');
  if (!pathname) parsed.pathname = '/compatible-mode/v1/images/generations';
  else if (pathname.endsWith('/compatible-mode/v1') || pathname.endsWith('/api/v1')) parsed.pathname = `${pathname}/images/generations`;
  else parsed.pathname = pathname;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
};

export const resolveImageProviderConfig = (environment = process.env) => {
  const rawProvider = first(environment, ['IMAGE_PROVIDER']) || 'openrouter';
  const provider = ['aliyun', 'alicloud', 'dashscope'].includes(rawProvider.toLowerCase())
    ? 'dashscope'
    : rawProvider.toLowerCase();
  if (provider === 'dashscope') {
    const rawEndpoint = first(environment, ['DASH_SCOPE_URL', 'dash_scope_url']);
    return {
      provider,
      apiKey: first(environment, ['IMAGE_ALIYUN_KEY', 'IMAGE_ALIOS_KEY', 'image_alios_key', 'DASHSCOPE_API_KEY']),
      endpoint: rawEndpoint ? dashScopeEndpoint(rawEndpoint) : '',
      model: first(environment, ['DASHSCOPE_IMAGE_MODEL', 'MODEL_NAME', 'model_name']),
      supportsReferences: rawEndpoint.includes('/multimodal-generation/'),
    };
  }
  return {
    provider: 'openrouter',
    apiKey: first(environment, ['OPENROUTER_API_KEY']),
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    model: first(environment, ['OPENROUTER_IMAGE_MODEL']) || 'google/gemini-3.1-flash-lite-image',
    supportsReferences: true,
  };
};

export const missingImageProviderConfiguration = (configuration) => {
  const missing = [];
  if (!configuration.apiKey) missing.push(configuration.provider === 'dashscope' ? 'image_alios_key' : 'OPENROUTER_API_KEY');
  if (!configuration.endpoint) missing.push('dash_scope_url');
  if (!configuration.model) missing.push('model_name');
  return missing;
};

export const requestConfiguredImage = async ({
  configuration,
  prompt,
  references = [],
  timeoutMs = 1_200_000,
  requestDashScope,
  requestOpenRouter,
  normalize,
}) => {
  const missing = missingImageProviderConfiguration(configuration);
  if (missing.length > 0) throw new Error(`Image provider configuration is incomplete: ${missing.join(', ')}.`);
  const normalizer = normalize ?? (await import('./openrouter-image-client.mjs')).normalizeGeneratedImage;
  let response;
  if (configuration.provider === 'dashscope') {
    const request = requestDashScope ?? (await import('./dashscope-image-client.mjs')).requestDashScopeImage;
    response = await request({
      apiKey: configuration.apiKey,
      endpoint: configuration.endpoint,
      model: configuration.model,
      prompt,
      references,
      timeoutMs,
    });
  } else {
    const request = requestOpenRouter ?? (await import('./openrouter-image-client.mjs')).requestOpenRouterImage;
    response = await request({
      apiKey: configuration.apiKey,
      model: configuration.model,
      prompt,
      references,
      timeoutMs,
    });
  }
  const normalized = await normalizer(response);
  return {...normalized, usage: response.usage, attempts: response.attempts};
};
