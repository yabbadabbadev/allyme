import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import sharp from 'sharp';

export type ReportImageFormat = 'webp' | 'webp-lossless' | 'png';

export interface ImageOptimizerOptions {
  format: ReportImageFormat;
  quality: number;
}

export type RegisterImageResult = { ok: true; assetId: string } | { ok: false; warning: string };

export interface DeduplicatedImageStore {
  register(filePath: string): Promise<RegisterImageResult>;
  toAssetMap(): Record<string, string>;
}

function clampQuality(quality: number): number {
  if (!Number.isFinite(quality)) {
    return 90;
  }
  return Math.min(100, Math.max(1, Math.round(quality)));
}

async function encodeImage(
  input: Buffer,
  options: ImageOptimizerOptions,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const pipeline = sharp(input);

  switch (options.format) {
    case 'png':
      return {
        buffer: await pipeline.png().toBuffer(),
        mimeType: 'image/png',
      };
    case 'webp-lossless':
      return {
        buffer: await pipeline.webp({ lossless: true }).toBuffer(),
        mimeType: 'image/webp',
      };
    case 'webp':
      return {
        buffer: await pipeline.webp({ quality: clampQuality(options.quality) }).toBuffer(),
        mimeType: 'image/webp',
      };
  }
}

export function createImageStore(options: ImageOptimizerOptions): DeduplicatedImageStore {
  const pathToAssetId = new Map<string, string>();
  const assetIdToDataUri = new Map<string, string>();

  async function register(filePath: string): Promise<RegisterImageResult> {
    const resolvedPath = resolve(filePath);
    const cachedId = pathToAssetId.get(resolvedPath);
    if (cachedId !== undefined) {
      return { ok: true, assetId: cachedId };
    }

    let rawBytes: Buffer;
    try {
      rawBytes = await readFile(resolvedPath);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Error de lectura desconocido';
      return {
        ok: false,
        warning: `No se pudo leer la captura "${basename(filePath)}": ${reason}.`,
      };
    }

    const digest = createHash('sha256').update(rawBytes).digest('hex').slice(0, 16);
    const assetId = `img-${digest}`;

    if (!assetIdToDataUri.has(assetId)) {
      try {
        const { buffer, mimeType } = await encodeImage(rawBytes, options);
        const dataUri = `data:${mimeType};base64,${buffer.toString('base64')}`;
        assetIdToDataUri.set(assetId, dataUri);
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Error de codificación desconocido';
        return {
          ok: false,
          warning: `No se pudo optimizar la captura "${basename(filePath)}": ${reason}.`,
        };
      }
    }

    pathToAssetId.set(resolvedPath, assetId);
    return { ok: true, assetId };
  }

  function toAssetMap(): Record<string, string> {
    const sortedEntries = [...assetIdToDataUri.entries()].toSorted(([idA], [idB]) =>
      idA.localeCompare(idB),
    );
    return Object.fromEntries(sortedEntries);
  }

  return { register, toAssetMap };
}
