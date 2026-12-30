import type { CustomerBooking } from '@/domain/bookings';
import { addressLine, type PageContent } from './content';
import { phoneLabel } from './time';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');
/** RFC 5545: linhas de até 75 octetos, contando bytes para não partir acentos. */
const fold = (l: string) => { const out: string[] = []; let cur = '', n = 0; for (const ch of l) { const b = new TextEncoder().encode(ch).length; if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; } out.push(cur); return out.join('\r\n '); };

/** O UID acompanha a reserva: remarcar atualiza o mesmo evento em vez de criar outro. */
export function calendarFile(b: CustomerBooking, page: PageContent, site: string, now = new Date()) {
  return `${[
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Casa Modelo Barbearia//Agenda//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${b.id}@agenda-barbearia`, `SEQUENCE:${b.version - 1}`, `DTSTAMP:${stamp(now.toISOString())}`,
    `DTSTART:${stamp(b.startsAt)}`, `DTEND:${stamp(b.endsAt)}`, `SUMMARY:${esc(`${page.professional.name} · ${page.brand.first} ${page.brand.second}`.trim())}`, `LOCATION:${esc(addressLine(page))}`,
    `DESCRIPTION:${esc(`Código ${b.code}. Você escolhe o serviço na barbearia. Pagamento no local.\nTelefone ${phoneLabel(page.phone)}\n${site}/minha-conta`)}`, `STATUS:${b.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n')}\r\n`;
}