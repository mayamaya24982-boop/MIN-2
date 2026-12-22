import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type PackManifest = { file: string; version: string; sha1: string; sha256: string; bytes: number; packFormat: number; minecraft: string };

/** Reads the manifest written by resource-packs/build.mjs. Returns undefined if the pack has not been built. */
export function packManifest(dir: string): PackManifest | undefined {
  try {
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as PackManifest;
    statSync(join(dir, manifest.file));
    return manifest;
  } catch {
    return undefined;
  }
}
