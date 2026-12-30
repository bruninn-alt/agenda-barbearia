import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { appUrl } from '@/server/auth';
import { Cortina } from '@/components/Cortina';
import './globals.css';

const manrope = localFont({ src: './fonts/manrope.woff2', weight: '200 800', display: 'swap', variable: '--fonte' });

export async function generateMetadata(): Promise<Metadata> {
  return { metadataBase: new URL(appUrl()), title: { default: 'Casa Modelo Barbearia | Marco no Bairro Modelo', template: '%s | Casa Modelo Barbearia' }, formatDetection: { telephone: false }, icons: { icon: '/icon.svg' } };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#141516' };

// Decide antes da primeira pintura se há cena animada. Sem script, a página nasce estática e completa.
const MOTION = `(function(){var d=document.documentElement,s=null;try{s=localStorage.getItem('ag-movimento')}catch(e){}var c=navigator.connection||{};var off=s==='estatico'||(s!=='animado'&&(matchMedia('(prefers-reduced-motion: reduce)').matches||c.saveData||/2g/.test(c.effectiveType||'')));d.dataset.movimento=off?'estatico':'animado'})()`;

export default async function Layout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="pt-BR" className={manrope.variable} suppressHydrationWarning>
      <body><script nonce={nonce} dangerouslySetInnerHTML={{ __html: MOTION }} suppressHydrationWarning /><a className="pular" href="#conteudo">Ir para o conteúdo</a>{children}<Cortina /></body>
    </html>
  );
}
