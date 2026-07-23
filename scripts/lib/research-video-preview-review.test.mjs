import {describe, expect, it} from 'vitest';
import {validatePreviewReview} from './research-video-preview-review.mjs';

describe('preview review gate', () => {
  const inputHash = 'a'.repeat(64);
  it('requires every beat to be passed against the current hash', () => {
    expect(validatePreviewReview({review:{schemaVersion:1,projectId:'demo',inputHash,beats:[{beatId:'b1',status:'passed'},{beatId:'b2',status:'passed'}]},projectId:'demo',inputHash,beatIds:['b1','b2'],quality:{issues:[]}})).toEqual([]);
    expect(validatePreviewReview({review:{schemaVersion:1,projectId:'demo',inputHash,beats:[{beatId:'b1',status:'passed'}]},projectId:'demo',inputHash,beatIds:['b1','b2'],quality:{issues:[]}})).toContain('Every visual beat must be reviewed and passed.');
  });
  it('rejects stale hashes and quality blockers', () => {
    expect(validatePreviewReview({review:{schemaVersion:1,projectId:'demo',inputHash:'b'.repeat(64),beats:[]},projectId:'demo',inputHash,beatIds:['b1'],quality:{issues:[]}})).toContain('Preview review is stale for the current planning bundle.');
    expect(validatePreviewReview({review:{schemaVersion:1,projectId:'demo',inputHash,beats:[{beatId:'b1',status:'passed'}]},projectId:'demo',inputHash,beatIds:['b1'],quality:{issues:[{severity:'blocker'}]}})).toContain('Preview quality blockers must be resolved.');
  });
});
