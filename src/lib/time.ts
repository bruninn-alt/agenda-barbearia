// Datas da loja são texto AAAA-MM-DD em America/Sao_Paulo. Instantes são ISO em UTC.
export const TZ = 'America/Sao_Paulo';

const part = (d: string) => d.split('-').map(Number) as [number, number, number];
/** Meio-dia UTC evita mudança de dia ao formatar uma data pura. */
const noon = (d: string) => { const [y, m, day] = part(d); return new Date(Date.UTC(y, m - 1, day, 12)); };
const fmt = (o: Intl.DateTimeFormatOptions, tz = 'UTC') => new Intl.DateTimeFormat('pt-BR', { timeZone: tz, ...o });

export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && noon(v).toISOString().slice(0, 10) === v;
export const localDate = (iso: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
export const localHour = (iso: string | Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso)));
export const localMinutes = (iso: string | Date) => { const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).split(':').map(Number); return h! * 60 + m!; };
export const addDays = (d: string, n: number) => { const x = noon(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const weekday = (d: string) => noon(d).getUTCDay();
/** Segunda-feira da semana da data. */
export const weekStart = (d: string) => addDays(d, -((weekday(d) + 6) % 7));
export const dayDiff = (a: string, b: string) => Math.round((noon(b).getTime() - noon(a).getTime()) / 86400000);

export const weekdayShort = (d: string) => fmt({ weekday: 'short' }).format(noon(d)).replace('.', '');
export const weekdayLong = (d: string) => fmt({ weekday: 'long' }).format(noon(d));
export const monthShort = (d: string) => fmt({ month: 'short' }).format(noon(d)).replace('.', '');
export const dayNumber = (d: string) => String(part(d)[2]);
export const dateLong = (d: string) => fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(noon(d));
export const dateFull = (d: string) => fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(noon(d));
export const dateShort = (d: string) => fmt({ day: '2-digit', month: '2-digit', year: 'numeric' }).format(noon(d));
export const hourLabel = (h: number) => `${String(h).padStart(2, '0')}h`;
export const hourRange = (h: number) => `${hourLabel(h)} às ${hourLabel((h + 1) % 24)}`;
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "hoje", "amanhã" ou a data por extenso. */
export function relativeDay(d: string, today: string) {
  const n = dayDiff(today, d);
  return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : dateLong(d);
}

export const brl = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (!/^[1-9][1-9]\d{8,9}$/.test(d)) return null;
  if (d.length === 11 && d[2] !== '9') return null;
  return `+55${d}`;
}
export const isMobile = (e164: string) => /^\+55\d{2}9\d{8}$/.test(e164);
export function phoneLabel(e164: string) {
  const d = e164.replace(/^\+55/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}
export const maskPhone = (e164: string) => `(${e164.slice(3, 5)}) •••••-${e164.slice(-4)}`;
