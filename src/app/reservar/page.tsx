import type { Metadata } from 'next';
import { Reserva } from '@/components/Reserva';
import { Topo } from '@/components/Topo';
import { availability } from '@/domain/agenda';
import { myBookings } from '@/domain/bookings';
import { CONSENT_TEXT } from '@/domain/reminders';
import { addressLine } from '@/lib/content';
import { profile } from '@/server/accounts';
import { me, page, requestedSlot } from '@/server/view';
import { whatsappState } from '@/server/whatsapp';

export const metadata: Metadata = { title: 'Reservar horário', description: 'Escolha o dia e a hora com Marco na Casa Modelo Barbearia, no Bairro Modelo.', alternates: { canonical: '/reservar' } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams; const [user, content, wanted] = await Promise.all([me(), page(), requestedSlot(q.hora)]);
  const [initial, mine, who] = await Promise.all([availability(wanted?.free ? wanted.slot.date : null, 7), user ? myBookings(user.accountId) : null, user ? profile(user) : null]);
  const up = mine?.upcoming ?? null; const move = up && up.canChange && q.remarcar === up.id ? up : null;
  return (
    <><Topo brand={content.brand} logado={Boolean(user)} reservar={false} />
      <main id="conteudo" className="folha">
        <Reserva initial={initial} pedido={wanted} cliente={who && { name: who.name, phone: who.phone, reminders: who.reminders }} atual={up} remarcar={move}
          info={{ professional: content.professional.name, address: addressLine(content), phone: content.phone, mapsUrl: content.address.mapsUrl, consent: CONSENT_TEXT, whatsapp: whatsappState().active }} />
      </main></>
  );
}