import type { Metadata } from 'next';
import { Pagina } from '@/components/home/Pagina';
import { availability } from '@/domain/agenda';
import { activeServices } from '@/domain/content';
import { addressLine, type PageContent } from '@/lib/content';
import { appUrl } from '@/server/auth';
import { me, page } from '@/server/view';

export async function generateMetadata(): Promise<Metadata> {
  const c = await page(); const description = `${c.hero.subtitle} Reserve sua hora direto na agenda. ${c.address.street}, ${c.address.city}.`;
  return { title: { absolute: 'Casa Modelo Barbearia | Marco no Bairro Modelo' }, description, alternates: { canonical: '/' }, openGraph: { title: 'Casa Modelo Barbearia', description, url: '/', locale: 'pt_BR', type: 'website', images: [{ url: '/cena/desktop/060.webp?v=2', width: 1600, height: 900, alt: 'Cadeira de couro sob a luminária, com piso xadrez' }] } };
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Só dados publicados. Sem nota nem avaliação. */
const structured = (c: PageContent) => ({
  '@context': 'https://schema.org', '@type': 'HairSalon', name: c.hero.title, url: appUrl(), telephone: c.phone, image: `${appUrl()}/cena/desktop/060.webp?v=2`,
  address: { '@type': 'PostalAddress', streetAddress: c.address.street, addressLocality: c.address.city, addressRegion: c.address.state, postalCode: c.address.zip, addressCountry: 'BR' },
  openingHoursSpecification: c.hours.filter((h) => h.open).map((h) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS[h.day], opens: h.open, closes: h.close })),
  ...(c.instagram ? { sameAs: [`https://www.instagram.com/${c.instagram}/`] } : {}), potentialAction: { '@type': 'ReserveAction', target: `${appUrl()}/reservar` }, description: addressLine(c),
});
export default async function Home() {
  const [c, services, agenda, user] = await Promise.all([page(), activeServices(), availability(null, 7), me()]);
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured(c)).replace(/</g, '\\u003c') }} /><Pagina c={c} services={services} agenda={agenda} logado={Boolean(user)} /></>;
}