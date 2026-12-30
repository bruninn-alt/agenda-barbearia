import { z } from 'zod';

const line = (max: number, min = 0) => z.string().trim().min(min, 'Preencha este campo.').max(max, `Use até ${max} caracteres.`);
const uuid = z.uuid();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM.');
const focus = z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) });
const LINK_HOSTS = ['www.google.com', 'google.com', 'maps.google.com', 'maps.app.goo.gl', 'share.google', 'g.page', 'goo.gl'];
/** Links externos só para o Google. Nada de javascript:, data: ou domínios livres. */
const googleLink = z.string().max(600).refine((v) => { try { const u = new URL(v); return u.protocol === 'https:' && LINK_HOSTS.includes(u.hostname); } catch { return false; } }, 'Use um link https do Google.');
const phone = z.string().regex(/^\+55\d{10,11}$/, 'Informe o telefone com DDD.');

export const contentSchema = z.object({
  brand: z.object({ first: line(40, 2), second: line(40), logoId: uuid.nullable(), logoAlt: line(120) }),
  hero: z.object({
    title: line(60, 2), subtitle: line(120), mode: z.enum(['cena', 'imagem']),
    cover: z.object({ mediaId: uuid, alt: line(160, 3), desktop: focus, mobile: focus }).nullable(),
  }).refine((h) => h.mode === 'cena' || h.cover, 'Envie uma capa para usar a versão estática.'),
  professional: z.object({ name: line(40, 2), message: line(400), portraitId: uuid.nullable(), portraitAlt: line(160) }),
  about: line(600),
  address: z.object({ street: line(120, 3), district: line(60, 2), city: line(60, 2), state: z.string().regex(/^[A-Z]{2}$/), zip: z.string().regex(/^\d{5}-\d{3}$/), mapsUrl: googleLink, reviewsUrl: googleLink.nullable() }),
  phone, whatsapp: phone.nullable(),
  instagram: z.string().regex(/^[a-z0-9._]{1,30}$/i, 'Informe só o nome do perfil, sem @.').nullable(),
  hours: z.array(z.object({ day: z.number().int().min(0).max(6), open: time.nullable(), close: time.nullable() }).refine((h) => (h.open === null) === (h.close === null) && (h.open === null || h.open < h.close!), 'Confira abertura e fechamento.')).length(7),
  hoursNote: line(120),
  faq: z.array(z.object({ q: line(120, 3), a: line(500, 3) })).max(12),
  gallery: z.array(z.object({ mediaId: uuid, alt: line(160, 3), category: line(30, 2), caption: line(80), example: z.boolean() })).max(60),
});
export type PageContent = z.infer<typeof contentSchema>;

export const DEFAULT_CONTENT: PageContent = {
  brand: { first: 'Casa Modelo', second: 'Barbearia', logoId: null, logoAlt: 'Casa Modelo Barbearia' },
  hero: { title: 'Casa Modelo Barbearia', subtitle: 'Com Marco, no Bairro Modelo.', mode: 'cena', cover: null },
  professional: { name: 'Marco', message: '', portraitId: null, portraitAlt: '' },
  about: '',
  address: {
    street: 'Rua Exemplo, 441', district: 'Bairro Modelo', city: 'São Paulo', state: 'SP', zip: '00000-000',
    mapsUrl: 'https://www.google.com/maps',
    reviewsUrl: null,
  },
  phone: '+5511900000000', whatsapp: null, instagram: null,
  hours: [0, 1, 2, 3, 4, 5, 6].map((day) => (day < 2 ? { day, open: null, close: null } : { day, open: '09:00', close: '20:00' })),
  hoursNote: 'Feriados sujeitos a alteração.',
  faq: [
    { q: 'Preciso escolher o serviço para reservar?', a: 'Não. Você reserva uma hora com o Marco e combina o serviço na barbearia.' },
    { q: 'Quanto tempo dura cada horário?', a: 'Cada vaga tem uma hora. Todos os atendimentos cabem nesse tempo.' },
    { q: 'Como eu pago?', a: 'O pagamento é feito no local, depois do atendimento. O site não cobra nada.' },
    { q: 'Posso remarcar ou cancelar?', a: 'Sim. Em Minha conta, até 2 horas antes do início. Depois disso, fale com a barbearia.' },
    { q: 'E se não houver horário livre?', a: 'O Marco publica as horas conforme a agenda. Volte mais tarde ou ligue para a barbearia.' },
  ],
  gallery: [],
};

export const addressLine = (c: PageContent) => `${c.address.street} – ${c.address.district}, ${c.address.city} – ${c.address.state}, ${c.address.zip}`;
export const mediaIds = (c: PageContent) => [c.brand.logoId, c.hero.cover?.mediaId, c.professional.portraitId, ...c.gallery.map((g) => g.mediaId)].filter((x): x is string => Boolean(x));

const NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const h = (t: string) => t.replace(/^0?(\d+):00$/, '$1h').replace(/^0?(\d+):(\d\d)$/, '$1h$2');
/** Agrupa dias seguidos com o mesmo expediente, começando na segunda. */
export function hoursLabel(c: PageContent) {
  const order = [1, 2, 3, 4, 5, 6, 0].map((d) => c.hours.find((x) => x.day === d)!); const out: { days: string; time: string; closed: boolean }[] = [];
  for (let i = 0; i < order.length;) {
    let j = i; while (j + 1 < order.length && order[j + 1]!.open === order[i]!.open && order[j + 1]!.close === order[i]!.close) j++;
    const a = NAMES[order[i]!.day]!, b = NAMES[order[j]!.day]!; const o = order[i]!;
    out.push({ days: i === j ? a : j === i + 1 ? `${a} e ${b}` : `${a} a ${b}`, time: o.open ? `${h(o.open)} às ${h(o.close!)}` : 'fechado', closed: !o.open }); i = j + 1;
  }
  return out;
}
