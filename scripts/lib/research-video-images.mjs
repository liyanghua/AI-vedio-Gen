import {getPngDimensions, sha256} from './openrouter-assets.mjs';

const validateImage = ({buffer, mediaType}) => {
  if (mediaType !== 'image/png') throw new Error(`Expected image/png, received ${mediaType}.`);
  const dimensions = getPngDimensions(buffer);
  if (dimensions.width < 1280 || dimensions.height < 720) throw new Error(`Image is below 1280x720: ${dimensions.width}x${dimensions.height}.`);
  if (Math.abs(dimensions.width / dimensions.height - 16 / 9) > 0.03) throw new Error(`Image is not 16:9: ${dimensions.width}x${dimensions.height}.`);
  return dimensions;
};

export const generateBeatImageCandidates = async ({beat, model, provider, requestImage}) => {
  const requested = beat.assetRequest?.candidates ?? 2;
  const candidates = [];
  const errors = [];
  for (let index = 0; index < requested; index += 1) {
    try {
      const image = await requestImage({model, prompt: beat.assetRequest.prompt, candidateIndex: index});
      const dimensions = validateImage(image);
      candidates.push({
        candidateId: `${beat.id}-c${index + 1}`,
        beatId: beat.id,
        provider,
        model,
        prompt: beat.assetRequest.prompt,
        ...(beat.assetRequest.negativePrompt ? {negativePrompt: beat.assetRequest.negativePrompt} : {}),
        required: beat.assetRequest.required,
        selected: candidates.length === 0,
        mediaType: image.mediaType,
        width: dimensions.width,
        height: dimensions.height,
        ...(Number.isFinite(image.sourceWidth) ? {sourceWidth: image.sourceWidth} : {}),
        ...(Number.isFinite(image.sourceHeight) ? {sourceHeight: image.sourceHeight} : {}),
        ...(Number.isInteger(image.attempts) ? {attempts: image.attempts} : {}),
        bytes: image.buffer.length,
        sha256: sha256(image.buffer),
        buffer: image.buffer,
        usage: image.usage ?? null,
      });
    } catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
  }
  if (!candidates.length && beat.assetRequest?.required) throw Object.assign(new Error(`Required image generation failed for ${beat.id}: ${errors.join('; ')}`), {code: 'REQUIRED_IMAGE_MISSING'});
  return {beatId: beat.id, candidates, fallback: candidates.length === 0, errors};
};

export const selectImageCandidate = (candidates, candidateId) => {
  if (!candidates.some((candidate) => candidate.candidateId === candidateId)) throw new Error(`Unknown image candidate: ${candidateId}.`);
  return candidates.map((candidate) => ({...candidate, selected: candidate.candidateId === candidateId}));
};
