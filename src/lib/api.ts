export class ApiError extends Error {
  constructor(readonly code: string, message: string, readonly status = 0, readonly fields: Record<string, string> = {}, readonly extra: Record<string, unknown> = {}) { super(message); this.name = 'ApiError'; }
}
type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; key?: string; raw?: Blob; signal?: AbortSignal };

/** Uma única porta para a API: erros sempre chegam com código e texto prontos para a tela. */
export async function api<T>(path: string, o: Options = {}): Promise<T> {
  const headers: Record<string, string> = {}; if (o.raw) headers['content-type'] = o.raw.type || 'application/octet-stream'; else if (o.body !== undefined) headers['content-type'] = 'application/json';
  if (o.key) headers['idempotency-key'] = o.key;
  let res: Response;
  try { res = await fetch(path, { method: o.method ?? 'GET', headers, body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)), cache: 'no-store', credentials: 'same-origin', signal: o.signal ?? AbortSignal.timeout(o.raw ? 60000 : 15000) }); } catch (e) {
    if (o.signal?.aborted) throw e;
    throw new ApiError('sem_conexao', 'Sem conexão no momento. Nada foi perdido, tente de novo.');
  }
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string; fields?: Record<string, string> } } | null;
  if (!res.ok || !data) { const { code = 'erro', message = 'Algo deu errado. Tente novamente.', fields = {}, ...extra } = data?.error ?? {}; throw new ApiError(code, message, res.status, fields, extra); }
  return data as T;
}
export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Algo deu errado. Tente novamente.');