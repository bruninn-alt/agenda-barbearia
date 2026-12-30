export type LiveEvent = { type: 'hello' | 'resync' | 'agenda' | 'content' | 'painel'; version?: number; dates?: string[] };
type Handlers = { event: (e: LiveEvent) => void; state: (live: boolean) => void; refresh: () => void };
const POLL = 10_000;

/**
 * Canal ao vivo com contingência. Sem SSE: tenta de novo com espera progressiva e consulta a cada 10 s
 * enquanto a aba está visível. Aba oculta solta a conexão e reconsulta ao voltar.
 */
export function openLive(url: string, h: Handlers): () => void {
  let es: EventSource | null = null, timer: ReturnType<typeof setTimeout> | undefined, poll: ReturnType<typeof setInterval> | undefined, wait = 1000, done = false;
  const stopPoll = () => { clearInterval(poll); poll = undefined; };
  const drop = () => { es?.close(); es = null; clearTimeout(timer); timer = undefined; };
  const fallback = () => { h.state(false); poll ??= setInterval(() => { if (!document.hidden) h.refresh(); }, POLL); };
  const connect = () => {
    if (done || es || document.hidden) return;
    es = new EventSource(url);
    es.onopen = () => { wait = 1000; stopPoll(); h.state(true); h.refresh(); };
    es.onmessage = (m) => { try { h.event(JSON.parse(m.data as string) as LiveEvent); } catch { /* mensagem estranha é ignorada */ } };
    es.onerror = () => { fallback(); drop(); timer = setTimeout(connect, wait); wait = Math.min(wait * 2, 30_000); };
  };
  const wake = () => { if (document.hidden) { drop(); stopPoll(); } else { wait = 1000; h.refresh(); if (!es) { clearTimeout(timer); connect(); } } };
  const offline = () => { drop(); fallback(); timer = setTimeout(connect, wait); };
  document.addEventListener('visibilitychange', wake); window.addEventListener('focus', wake); window.addEventListener('online', wake); window.addEventListener('pageshow', wake); window.addEventListener('offline', offline);
  connect();
  return () => { done = true; drop(); stopPoll(); document.removeEventListener('visibilitychange', wake); window.removeEventListener('focus', wake); window.removeEventListener('online', wake); window.removeEventListener('pageshow', wake); window.removeEventListener('offline', offline); };
}