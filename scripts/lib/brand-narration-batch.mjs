import {createHash} from 'node:crypto';
import {access, readFile, rename, rm, stat} from 'node:fs/promises';
import path from 'node:path';

const exists = async (filePath) => {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
};

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export const validateNarrationBatchDirectory = async (directory) => {
  const metadata = JSON.parse(
    await readFile(path.join(directory, 'metadata.json'), 'utf8'),
  );
  if (!Array.isArray(metadata.scenes) || metadata.scenes.length !== 11) {
    throw new Error('Raw narration batch must contain exactly 11 scenes.');
  }

  const expectedIds = Array.from(
    {length: 11},
    (_, index) => `S${String(index + 1).padStart(2, '0')}`,
  );
  for (const [index, entry] of metadata.scenes.entries()) {
    if (entry.sceneId !== expectedIds[index]) {
      throw new Error(`Raw narration batch scene order is invalid at ${entry.sceneId}.`);
    }
    if (path.basename(entry.file) !== entry.file) {
      throw new Error(`${entry.sceneId} raw narration file must be a basename.`);
    }
    const filePath = path.join(directory, entry.file);
    if (!(await exists(filePath))) {
      throw new Error(`${entry.sceneId} raw narration file is missing.`);
    }
    const fileStat = await stat(filePath);
    const buffer = await readFile(filePath);
    if (fileStat.size <= 0 || fileStat.size !== entry.bytes) {
      throw new Error(`${entry.sceneId} raw narration byte count differs.`);
    }
    if (sha256(buffer) !== entry.sha256) {
      throw new Error(`${entry.sceneId} raw narration hash differs.`);
    }
  }
  return metadata;
};

export const replaceDirectorySafely = async ({stagedDir, targetDir}) => {
  if (!(await exists(stagedDir))) {
    throw new Error('Staged narration directory does not exist.');
  }
  const backupDir = `${targetDir}.backup-${process.pid}-${Date.now()}`;
  const targetExists = await exists(targetDir);
  if (targetExists) await rename(targetDir, backupDir);

  try {
    await rename(stagedDir, targetDir);
  } catch (error) {
    if (targetExists && (await exists(backupDir))) {
      await rename(backupDir, targetDir);
    }
    throw error;
  }

  if (targetExists) await rm(backupDir, {recursive: true, force: true});
};
