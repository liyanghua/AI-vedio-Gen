import {createHash} from 'node:crypto';
import {readFile, rename, rm, writeFile} from 'node:fs/promises';

export const readJson = async (filePath) => JSON.parse(await readFile(filePath, 'utf8'));

export const writeFileAtomic = async (filePath, value) => {
  const temporaryPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await writeFile(temporaryPath, value);
    await rename(temporaryPath, filePath);
  } finally {
    await rm(temporaryPath, {force: true});
  }
};

export const writeJsonAtomic = (filePath, value) =>
  writeFileAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);

export const sha256Buffer = (value) =>
  createHash('sha256').update(value).digest('hex');

export const sha256Json = (value) =>
  sha256Buffer(Buffer.from(JSON.stringify(value)));
