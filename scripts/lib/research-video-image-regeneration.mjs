export const selectRegenerationBeats = (planning, manifest) => {
  if (planning?.schemaVersion !== undefined && planning.schemaVersion !== 2) {
    throw new Error('Image regeneration requires PlanningBundle V2.');
  }
  const byId = new Map((planning?.beats ?? []).map((beat) => [beat.id, beat]));
  return manifest.beatIds.map((beatId) => {
    const beat = byId.get(beatId);
    if (!beat) throw new Error(`Unknown image regeneration Beat: ${beatId}.`);
    if (!beat.assetRequest) throw new Error(`Beat ${beatId} does not request an image.`);
    return beat;
  });
};

const withoutSelected = (entries, beatIds) => (entries ?? []).filter((entry) => !beatIds.has(entry.beatId ?? entry.sceneId));
const withoutSelectedImages = (entries, beatIds) => (entries ?? []).filter((entry) =>
  entry.kind !== 'image' || !beatIds.has(entry.beatId ?? entry.sceneId));

export const mergeImageRegenerationLedger = ({
  ledger,
  projectId,
  provider,
  model,
  selectedBeatIds,
  assets,
  candidates,
  requests,
}) => {
  const selected = new Set(selectedBeatIds);
  return {
    ...ledger,
    projectId,
    assets: [...withoutSelectedImages(ledger.assets, selected), ...assets],
    imageGeneration: {
      provider,
      model,
      candidates: [...withoutSelected(ledger.imageGeneration?.candidates, selected), ...candidates],
      requests: [...withoutSelected(ledger.imageGeneration?.requests, selected), ...requests],
    },
  };
};
