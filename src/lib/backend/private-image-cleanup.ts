import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { imageKeyValid } from './identity-policy';

export async function removePrivateImages(
  keys: Array<string | null>
) {
  let removed = 0;
  let alreadyAbsent = 0;
  let failed = 0;

  const root = path.join(
    process.cwd(),
    'data',
    'private',
    'prescription-images'
  );

  for (const key of new Set(keys)) {

    if (key === null) continue;

    if (!imageKeyValid(key)) {
      failed++;
      continue;
    }

    try {
      await unlink(path.join(root, key));
      removed++;
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        alreadyAbsent++;
      } else {
        failed++;
      }
    }
  }

  return {
    removed,
    alreadyAbsent,
    failed,
    cleanupComplete: failed === 0
  };
}
