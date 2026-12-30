import type { PageContent } from '@/lib/content';

/** Assinatura em texto. Quando o emblema autorizado for enviado pelo painel, ele ocupa este lugar. */
export function Assinatura({ brand, className = '' }: { brand: PageContent['brand']; className?: string }) {
  if (brand.logoId) return <span className={`assinatura ${className}`}>{ }<img src={`/midia/${brand.logoId}/480`} alt={brand.logoAlt || `${brand.first} ${brand.second}`} width={120} height={48} /></span>;
  const [a, ...rest] = brand.first.split(' ');
  return <span className={`assinatura ${className}`}><span className="assinatura-nome"><span>{a}</span> <b>{rest.join(' ')}</b></span>{' '}{brand.second && <small>{brand.second}</small>}</span>;
}