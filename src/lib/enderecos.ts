/** Site e painel podem morar em endereços diferentes. Com PAINEL_URL definida, cada um só responde no seu. */
export const appUrl = () => (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const painelUrl = () => (process.env.PAINEL_URL || appUrl()).replace(/\/$/, '');

export type Lugar = 'unico' | 'site' | 'painel';
/** Endereço desconhecido conta como site: na dúvida, o painel fica fechado. */
export function lugar(host: string | null): Lugar {
  const p = new URL(painelUrl()).host; if (p === new URL(appUrl()).host) return 'unico';
  return host?.toLowerCase() === p ? 'painel' : 'site';
}
export const doPainel = (caminho: string) => /^\/(api\/)?admin(\/|$)/.test(caminho);

/** Páginas: o que fazer com o pedido antes de chegar ao Next. Prévia é a moldura do editor, que nunca sai do rascunho. */
export function destino(host: string | null, caminho: string, tipo: string | null): 'seguir' | 'nao_encontrado' | { ir: string } {
  const l = lugar(host), painel = doPainel(caminho);
  if (l === 'unico' || painel === (l === 'painel')) return 'seguir';
  if (l === 'site') return 'nao_encontrado';
  if (tipo === 'iframe') return { ir: `${painelUrl()}/admin/previa` };
  if (tipo && tipo !== 'document') return 'nao_encontrado';
  return { ir: `${painelUrl()}/admin` };
}

const CONTA = /^\/api\/(auth|bookings|me)(\/|$)/;
/** API: painel só no endereço do painel; conta e reserva do cliente só no site. */
export function apiAberta(host: string | null, caminho: string) {
  const l = lugar(host); return l === 'unico' || (l === 'painel' ? !CONTA.test(caminho) : !doPainel(caminho));
}