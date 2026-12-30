import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { AppError, invalid, notFound } from '@/domain/errors';
import { mediaIds, type PageContent } from '@/lib/content';
import { one } from './db';

export const WIDTHS = [480, 960, 1600] as const;
const MAX_BYTES = 12 * 1024 * 1024; const MAX_PIXELS = 40_000_000;
const dir = (...p: string[]) => path.join(path.resolve(/* turbopackIgnore: true */ process.env.STORAGE_DIR ?? '.dados/imagens'), ...p);

export async function storeImage(buf: Buffer) {
  if (buf.length > MAX_BYTES) throw new AppError(413, 'imagem_grande', 'Envie uma imagem de até 12 MB.');
  let meta; try { meta = await sharp(buf, { limitInputPixels: MAX_PIXELS }).metadata(); } catch { throw invalid('imagem_invalida', 'Arquivo não reconhecido como imagem.'); }
  // Pelo conteúdo, não pela extensão. SVG e outros formatos ativos ficam de fora.
  if (!['jpeg', 'png', 'webp', 'heif'].includes(meta.format ?? '') || (meta.pages ?? 1) > 1) throw invalid('imagem_invalida', 'Use JPG, PNG ou WebP, sem animação.');
  if ((meta.width ?? 0) < 200 || (meta.height ?? 0) < 200) throw invalid('imagem_pequena', 'Use uma imagem com pelo menos 200 px de cada lado.');
  const key = randomBytes(18).toString('base64url'); await mkdir(dir('publicas'), { recursive: true }); await mkdir(dir('originais'), { recursive: true });
  // rotate() aplica a orientação e o reencode descarta EXIF e qualquer conteúdo anexado.
  const base = sharp(buf, { limitInputPixels: MAX_PIXELS }).rotate(); let info = { width: 0, height: 0, size: 0 };
  for (const w of WIDTHS) { const r = await base.clone().resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true }); await writeFile(dir('publicas', `${key}-${w}.webp`), r.data); info = r.info; }
  await writeFile(dir('originais', `${key}.bin`), buf);
  return (await one<{ id: string; width: number; height: number }>('INSERT INTO media (file_key, width, height, bytes) VALUES ($1, $2, $3, $4) RETURNING id, width, height', [key, info.width, info.height, info.size]))!;
}

export async function readImage(id: string, width: number, published: PageContent | null) {
  if (!(WIDTHS as readonly number[]).includes(width) || !/^[0-9a-f-]{36}$/.test(id)) throw notFound('Imagem não encontrada.');
  // Imagem de rascunho só aparece para o dono. Fora da página publicada, responde como inexistente.
  if (published && !mediaIds(published).includes(id)) throw notFound('Imagem não encontrada.');
  const m = await one<{ file_key: string }>('SELECT file_key FROM media WHERE id = $1 AND deleted_at IS NULL', [id]); if (!m) throw notFound('Imagem não encontrada.');
  return readFile(dir('publicas', `${m.file_key}-${width}.webp`)).catch(() => { throw notFound('Imagem não encontrada.'); });
}
