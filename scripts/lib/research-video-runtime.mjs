export const buildNarrationAssetName = (index) =>
  `s${String(index + 1).padStart(2, '0')}.mp3`;

export const safeApiErrorMessage = (body) => {
  try {
    const parsed = JSON.parse(body);
    return String(parsed.error?.message ?? parsed.error ?? parsed.message ?? 'Unknown provider error').slice(0, 300);
  } catch {
    return String(body).slice(0, 300);
  }
};

export const buildResearchAssetLedger = ({
  projectId,
  model,
  voice,
  assets,
  generatedAt = new Date().toISOString(),
}) => ({
  schemaVersion: 1,
  projectId,
  generatedAt,
  disclosure: [
    `Narration generated with ${model}, voice ${voice}.`,
    'Background music is project-generated procedural audio.',
  ],
  generation: {ttsModel: model, voice},
  assets,
});
