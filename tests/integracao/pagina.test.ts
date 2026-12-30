import os from 'node:os';
import path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { hoursLabel } from '@/lib/content';
import { hourRange, normalizePhone, weekStart } from '@/lib/time';
import { code, freshDb } from '../apoio';

beforeAll(async () => { await freshDb('pagina'); process.env.STORAGE_DIR = await mkdtemp(path.join(os.tmpdir(), 'ag-img-')); });

describe('editor da página', () => {
  it('rascunho não vaza, publicação troca, restauração volta e pode ser desfeita', async () => {
    const m = await import('@/domain/content'); const base = await m.publishedPage(); const v0 = (await m.settings()).contentVersion;
    expect(await code(m.restorePrevious())).toBe('sem_versao_anterior');
    await m.saveDraft({ ...base, hero: { ...base.hero, subtitle: 'Texto em rascunho' } });
    expect((await m.publishedPage()).hero.subtitle).toBe(base.hero.subtitle);
    expect((await m.draftPage()).hero.subtitle).toBe('Texto em rascunho');
    await m.publishDraft();
    expect((await m.publishedPage()).hero.subtitle).toBe('Texto em rascunho');
    expect((await m.settings()).contentVersion).toBeGreaterThan(v0);
    await m.restorePrevious(); expect((await m.publishedPage()).hero.subtitle).toBe(base.hero.subtitle);
    await m.restorePrevious(); expect((await m.publishedPage()).hero.subtitle).toBe('Texto em rascunho');
    expect(await code(m.publishDraft())).toBe('sem_rascunho');
  });
  it('recusa protocolo perigoso, domínio livre, capa ausente e imagem inexistente', async () => {
    const m = await import('@/domain/content'); const c = await m.publishedPage(); const bad = (x: object) => expect(m.saveDraft({ ...c, ...x })).rejects.toBeTruthy();
    await bad({ address: { ...c.address, mapsUrl: 'javascript:alert(1)' } });
    await bad({ address: { ...c.address, mapsUrl: 'https://exemplo.invalid/x' } });
    await bad({ hero: { ...c.hero, mode: 'imagem', cover: null } });
    await bad({ gallery: [{ mediaId: '00000000-0000-4000-8000-000000000000', alt: 'foto', category: 'Corte', caption: '', example: false }] });
  });
  it('serviço só ativa com preço e respeita a versão', async () => {
    const m = await import('@/domain/content'); const barba = (await m.allServices()).find((s) => s.name === 'Barba')!;
    const input = { name: 'Barba', description: '', priceCents: 0, category: 'Barba', tool: 'navalha' as const, status: 'active' as const };
    expect(m.serviceSchema.safeParse(input).success).toBe(false);
    const saved = await m.saveService(barba.id, barba.version, { ...input, priceCents: 3500 });
    expect(await code(m.saveService(barba.id, barba.version, { ...input, priceCents: 1 }))).toBe('versao_desatualizada');
    expect((await m.activeServices()).map((s) => s.name)).toEqual(['Cabelo', 'Barba']);
    const ids = (await m.allServices()).map((s) => s.id).reverse(); await m.orderServices(ids);
    expect((await m.allServices()).map((s) => s.id)).toEqual(ids);
    expect(saved.example).toBe(false);
  });
});

describe('imagens', () => {
  it('reprocessa sem EXIF, recusa SVG e texto, e só serve o que está publicado', async () => {
    const { readImage, storeImage } = await import('@/server/media'); const m = await import('@/domain/content');
    const jpg = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#79462F' } }).withExif({ IFD0: { Artist: 'pessoa ficticia' } }).jpeg().toBuffer();
    expect((await sharp(jpg).metadata()).exif).toBeTruthy();
    const img = await storeImage(jpg);
    expect((await sharp(await readImage(img.id, 480, null)).metadata()).exif).toBeUndefined();
    expect(await code(readImage(img.id, 480, await m.publishedPage()))).toBe('nao_encontrado');
    expect(await code(readImage(img.id, 777, null))).toBe('nao_encontrado');
    expect(await code(storeImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><script>1</script></svg>')))).toBe('imagem_invalida');
    expect(await code(storeImage(Buffer.from('MZ nada disso')))).toBe('imagem_invalida');
    expect(await code(storeImage(Buffer.alloc(13 * 1024 * 1024)))).toBe('imagem_grande');
  });
});

describe('textos e formatos', () => {
  it('expediente agrupado, telefone e datas', async () => {
    const { DEFAULT_CONTENT } = await import('@/lib/content');
    expect(hoursLabel(DEFAULT_CONTENT)).toEqual([{ days: 'segunda', time: 'fechado', closed: true }, { days: 'terça a sábado', time: '9h às 20h', closed: false }, { days: 'domingo', time: 'fechado', closed: true }]);
    expect(normalizePhone('(11) 90000-0000')).toBe('+5511900000000'); expect(normalizePhone('+55 11 90000-0000')).toBe('+5511900000000'); expect(normalizePhone('11 0000-00000')).toBeNull(); expect(normalizePhone('123')).toBeNull();
    expect(hourRange(14)).toBe('14h às 15h'); expect(weekStart('2027-01-10')).toBe('2027-01-04');
  });
});
