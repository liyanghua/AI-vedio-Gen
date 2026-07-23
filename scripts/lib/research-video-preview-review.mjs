export const validatePreviewReview = ({review, projectId, inputHash, beatIds, quality}) => {
  const issues = [];
  if (!review || review.projectId !== projectId || review.inputHash !== inputHash) {
    issues.push('Preview review is stale for the current planning bundle.');
  }
  const passed = new Set((review?.beats ?? []).filter((beat) => beat.status === 'passed').map((beat) => beat.beatId));
  if (beatIds.length === 0 || beatIds.some((beatId) => !passed.has(beatId))) {
    issues.push('Every visual beat must be reviewed and passed.');
  }
  if ((quality?.issues ?? []).some((issue) => issue.severity === 'blocker')) {
    issues.push('Preview quality blockers must be resolved.');
  }
  return issues;
};
