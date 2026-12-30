import { LANES, painel, porta } from './apoio';
/** Primeira visita de cada servidor carrega os módulos. Fazer isso antes evita medir partida a frio como lentidão. */
export default async function aquecer() {
  await Promise.all(Array.from({ length: LANES }, async (_, i) => { for (const p of ['/', '/reservar', '/entrar', '/minha-conta', '/admin/entrar', '/admin', '/admin/horarios', '/api/availability?days=7', '/api/admin/horarios', '/api/me/bookings', '/api/public/page']) await fetch(`${p.includes('/admin') ? painel(i) : `http://localhost:${porta(i)}`}${p}`).then((r) => r.arrayBuffer()); }));
}