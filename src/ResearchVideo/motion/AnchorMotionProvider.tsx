import type {VisualBeat} from '../../../shared/contracts';
import {getSemanticAnchors} from '../director';

export interface AnchorDescriptor {
  id: string;
  role: 'title' | 'message' | 'value' | 'item' | 'node' | 'path' | 'container' | 'result';
  textBearing: boolean;
  safeForCameraFocus: boolean;
  boundsPolicy: 'fixed' | 'content' | 'derived';
}

const roleFor = (id: string): AnchorDescriptor['role'] => {
  if (id === 'title') return 'title';
  if (id === 'primary-value') return 'value';
  if (id === 'message') return 'message';
  if (id === 'inputs') return 'container';
  if (id === 'result') return 'result';
  if (id.startsWith('node-')) return 'node';
  if (id === 'path') return 'path';
  return 'item';
};

export const listBeatAnchorDescriptors = (beat: VisualBeat): AnchorDescriptor[] => getSemanticAnchors(beat).map((id) => {
  const role = roleFor(id);
  return {
    id,
    role,
    textBearing: role !== 'path',
    safeForCameraFocus: role !== 'title' && role !== 'path',
    boundsPolicy: role === 'title' || role === 'value' ? 'fixed' : role === 'path' ? 'derived' : 'content',
  };
});
