import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  buildImageRequest,
  decodeImageResponse,
  getPngDimensions,
  parseEnv,
  sha256,
} from './lib/openrouter-assets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(root, 'public/brand-operations/images');
const metadataPath = path.join(root, 'public/brand-operations/assets.json');

const promptSuffix = `
Use case: photorealistic-natural
Asset type: subtle 16:9 background plate for a Chinese B2B business explainer video
Style/medium: premium commercial documentary photography, realistic and restrained, not science fiction
Composition/framing: cinematic wide 16:9 frame, layered depth, generous crop-safe negative space around the center and edges
Lighting/mood: calm, analytical, credible corporate environment, soft cinematic light
Color palette: restrained navy, blue-gray and clean white with very subtle cyan accents
Constraints: natural anatomy and hands, plausible enterprise environment, visual storytelling only
Avoid: any text, letters, numbers, charts with labels, logos, brands, watermarks, signatures, fake UI copy, garbled glyphs, exaggerated holograms, neon cyberpunk, distorted hands`;

const jobs = [
  {
    id: 'S01',
    fileName: 's01-control-room.png',
    use: 'S01 反常识开场：预算与销售增长，但利润、现金和库存承压的企业经营氛围背景',
    prompt: `Primary request: a modern consumer-brand operating control room during a tense performance review. A small management team studies large wall displays containing only abstract unlabeled rising and falling lines: sales momentum is visibly rising while profit and cash indicators weaken. In the deeper background, shelves and product cartons subtly imply inventory pressure. The people look focused and serious, never theatrical. Camera at eye level, slow-push-in composition, no screen is legible.${promptSuffix}`,
  },
  {
    id: 'S03',
    fileName: 's03-resource-allocation.png',
    use: 'S03 新品类定义：经营资源持续配置的抽象商业背景',
    prompt: `Primary request: an abstract but physically plausible enterprise resource-allocation center. Six distinct categories are suggested through elegant unlabeled objects and light nodes: products, pricing, content production, customer relationships, inventory and budget. Fine blue data paths redistribute between the nodes around a restrained central decision hub. Clean architectural studio environment, no people, tactile glass and matte-metal details, ample white space, balanced radial composition.${promptSuffix}`,
  },
  {
    id: 'S07',
    fileName: 's07-human-ai-approval.png',
    use: 'S07 动态授权：管理者与 AI 系统协同审批的商业背景',
    prompt: `Primary request: a senior Chinese business manager and an operations analyst making a joint decision with an AI-assisted enterprise system in a modern meeting room. One person reviews a tablet while the other confirms an important decision on a large translucent but completely unlabeled interface. The scene must communicate human oversight and bounded automation, not AI replacing people. Natural hand positions, authentic professional clothing, medium-wide shot with room for foreground graphics.${promptSuffix}`,
  },
  {
    id: 'S08',
    fileName: 's08-data-system.png',
    use: 'S08 系统架构：企业经营事实、模型和风控系统的低透明度背景',
    prompt: `Primary request: a sophisticated enterprise data operations room showing a layered flow from operational facts at the bottom, through organized data and analytical models, to a controlled decision workspace at the top. Represent layers only through architecture, depth, light pathways and unlabeled abstract panels. Blue data light flows upward while a second restrained control signal flows downward. No people in the foreground, symmetrical wide composition, credible data-center and office details.${promptSuffix}`,
  },
];

const loadEnvironment = async () => {
  const fileValues = parseEnv(await readFile(path.join(root, '.env'), 'utf8'));
  return {...fileValues, ...process.env};
};

const readExistingMetadata = async () => {
  try {
    return JSON.parse(await readFile(metadataPath, 'utf8'));
  } catch {
    return {
      schemaVersion: 1,
      disclosure: '本台账所列图片由生成式人工智能生成，仅作为概念性商业场景背景。',
      images: [],
    };
  }
};

const safeErrorBody = (body) => {
  try {
    const parsed = JSON.parse(body);
    return JSON.stringify({
      error: parsed.error?.message ?? parsed.error ?? parsed.message ?? 'Unknown API error',
      code: parsed.error?.code ?? parsed.code,
    });
  } catch {
    return body.slice(0, 500);
  }
};

const run = async () => {
  const env = await loadEnvironment();
  const apiKey = env.OPENROUTER_API_KEY;
  const model = env.OPENROUTER_IMAGE_MODEL || 'openai/gpt-5.4-image-2';
  const timeoutMs = Number(env.IMAGE_REQUEST_TIMEOUT_MS || 600_000);
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is missing from .env.');

  await mkdir(outputDir, {recursive: true});
  const metadata = await readExistingMetadata();
  const errors = [];

  for (const [index, job] of jobs.entries()) {
    const destination = path.join(outputDir, job.fileName);
    process.stdout.write(`[${index + 1}/${jobs.length}] Generating ${job.id}... `);

    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://local.motionkit.invalid',
          'X-Title': 'MotionKit Brand Operations Video',
        },
        body: JSON.stringify(buildImageRequest({model, prompt: job.prompt})),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = await response.text();
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${safeErrorBody(body)}`);
      }

      const payload = JSON.parse(body);
      const image = decodeImageResponse(payload);
      if (image.mediaType !== 'image/png') {
        throw new Error(`Expected image/png, received ${image.mediaType}.`);
      }

      const dimensions = getPngDimensions(image.buffer);
      const aspectRatio = dimensions.width / dimensions.height;
      if (Math.abs(aspectRatio - 16 / 9) > 0.03) {
        throw new Error(
          `Expected a 16:9 image, received ${dimensions.width}x${dimensions.height}.`,
        );
      }

      await writeFile(destination, image.buffer);
      const entry = {
        id: job.id,
        file: `images/${job.fileName}`,
        use: job.use,
        prompt: job.prompt,
        provider: 'OpenRouter',
        model,
        generatedAt: new Date().toISOString(),
        aiGenerated: true,
        mediaType: image.mediaType,
        width: dimensions.width,
        height: dimensions.height,
        bytes: image.buffer.length,
        sha256: sha256(image.buffer),
        usage: payload.usage ?? null,
      };
      metadata.images = metadata.images.filter((item) => item.id !== job.id);
      metadata.images.push(entry);
      await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
      process.stdout.write(`${dimensions.width}x${dimensions.height}, ${image.buffer.length} bytes\n`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${job.id}: ${message}`);
      process.stdout.write(`failed (${message})\n`);
    }
  }

  if (errors.length) {
    throw new Error(`Image generation incomplete:\n${errors.join('\n')}`);
  }
  console.log(`Wrote ${jobs.length} images and ${path.relative(root, metadataPath)}.`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
