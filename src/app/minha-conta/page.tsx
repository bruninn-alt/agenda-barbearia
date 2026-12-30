import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Conta } from '@/components/Conta';
import { Topo } from '@/components/Topo';
import { myBookings } from '@/domain/bookings';
import { CONSENT_TEXT } from '@/domain/reminders';
import { addressLine } from '@/lib/content';
import { profile } from '@/server/accounts';
import { me, page } from '@/server/view';
import { whatsappState } from '@/server/whatsapp';

export const metadata: Metadata = { title: 'Minha conta', robots: { index: false, follow: false } };
export default async function Page() {
  const user = await me(); if (!user) redirect('/entrar');
  const [c, bookings, who] = await Promise.all([page(), myBookings(user.accountId), profile(user)]);
  return <><Topo brand={c.brand} logado reservar={!bookings.upcoming} /><main id="conteudo" className="folha folha-media"><Conta bookings={bookings} profile={who} info={{ professional: c.professional.name, phone: c.phone, mapsUrl: c.address.mapsUrl, address: addressLine(c), whatsapp: whatsappState().active, consent: CONSENT_TEXT }} /></main></>;
}
