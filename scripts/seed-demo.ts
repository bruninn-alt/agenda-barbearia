// Demonstração isolada: serviços de exemplo ativos, horas abertas, reservas e galeria fictícias.
// Só roda em banco cujo nome contenha "demo", "teste" ou "dev", ou com --confirmo-banco-local em 127.0.0.1.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { dbUrl, loadEnv } from './lib';

await loadEnv();
const url = new URL(dbUrl()); const name = url.pathname.slice(1);
const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
if (!local || (!/(demo|teste|dev)/.test(name) && !process.argv.includes('--confirmo-banco-local'))) {
  console.error(`Recusado: "${name}" em ${url.hostname} não parece um banco de demonstração. Use um banco local com "demo" no nome.`);
  process.exit(1);
}
const { pool, rows, one } = await import('../src/server/db');
const { storeImage } = await import('../src/server/media');
const { allServices, publishedPage, publishDraft, saveDraft, saveService } = await import('../src/domain/content');
const { adminDay, setSlot } = await import('../src/domain/agenda');
const { counterBooking } = await import('../src/domain/bookings');
const { addDays, weekday } = await import('../src/lib/time');

if (await one(`SELECT 1 FROM audit_log WHERE action = 'demonstracao'`)) { console.log('A demonstração já foi criada neste banco.'); await pool().end(); process.exit(0); }

// Preços fictícios, só para ver a tabela cheia. Não são oferta da casa.
const prices: Record<string, [number, string]> = { Barba: [3500, 'Exemplo de demonstração.'], Bigode: [2000, 'Exemplo de demonstração.'], Degradê: [5000, 'Exemplo de demonstração.'], Tesoura: [5500, 'Exemplo de demonstração.'], 'Cabelo com barba': [7000, 'Exemplo de demonstração.'] };
for (const s of await allServices()) { const p = prices[s.name]; if (p) await saveService(s.id, s.version, { name: s.name, description: p[1], priceCents: p[0], category: s.category, tool: s.tool, status: 'active' }); }

const { today } = await adminDay(addDays(new Date().toISOString().slice(0, 10), 0));
for (let i = 0; i < 12; i++) {
  const date = addDays(today, i); const w = weekday(date); if (w === 0 || w === 1) continue;
  for (const hour of [9, 10, 11, 14, 15, 16, 17, 18]) { if ((i * 7 + hour) % 5 === 0) continue; const d = await adminDay(date); if (d.slots[hour]!.state === 'fechado') await setSlot({ date, hour, open: true, version: d.slots[hour]!.version }); }
}
const people = ['Caio Exemplo', 'Rui Exemplo', 'Davi Exemplo', 'Ivo Exemplo'];
let made = 0;
for (let i = 1; i < 12 && made < people.length; i++) {
  const free = (await adminDay(addDays(today, i))).slots.find((s) => s.state === 'livre'); if (!free) continue;
  await counterBooking('demonstracao', { date: addDays(today, i), hour: free.hour, openClosed: false, name: people[made]!, phone: `+55119900000${String(made).padStart(2, '0')}`, origin: made % 2 ? 'telefone' : 'balcao' }, randomUUID()); made++;
}
const shots: [string, string, string][] = [
  ['conversa', 'Ambiente', 'Cadeira de couro sob luz quente'], ['corte', 'Ferramentas', 'Tesoura sobre a bancada de madeira'], ['couro', 'Ambiente', 'Detalhe do couro da cadeira'],
  ['contorno', 'Ferramentas', 'Máquina e pente na bancada'], ['luminaria', 'Ambiente', 'Luminária acesa sobre a cadeira'], ['acabamento', 'Ferramentas', 'Pincel e produtos de acabamento'], ['piso', 'Ambiente', 'Piso xadrez preto e marfim'],
];
const gallery = [];
for (const [file, category, alt] of shots) { const m = await storeImage(await readFile(path.join('public', 'cena', 'cenas', `${file}.webp`))); gallery.push({ mediaId: m.id, alt, category, caption: alt, example: true }); }
await saveDraft({ ...(await publishedPage()), gallery }); await publishDraft();
await rows(`INSERT INTO audit_log (actor, action, entity) VALUES ('sistema', 'demonstracao', 'banco')`);
console.log(`Demonstração pronta em "${name}": ${made} reservas e ${gallery.length} imagens fictícias.`);
await pool().end();
