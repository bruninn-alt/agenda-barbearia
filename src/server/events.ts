import { EventEmitter } from 'node:events';
import pg from 'pg';

// Uma conexão LISTEN por processo. O PostgreSQL distribui o aviso entre instâncias.
type Bus = { emitter: EventEmitter; starting: Promise<void> | null };
const g = globalThis as unknown as { __dfBus?: Bus };
const bus = () => (g.__dfBus ??= { emitter: new EventEmitter().setMaxListeners(0), starting: null });

async function connect(b: Bus, wait = 500): Promise<void> {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL, keepAlive: true, application_name: 'agenda-eventos' });
  let dead = false;
  const again = () => { if (dead) return; dead = true; b.emitter.emit('lost'); c.end().catch(() => undefined); setTimeout(() => { b.starting = connect(b, Math.min(wait * 2, 15000)); }, wait).unref(); };
  c.on('error', again); c.on('end', again);
  c.on('notification', (m) => { if (m.payload) b.emitter.emit('message', m.payload); });
  try { await c.connect(); await c.query('LISTEN ag_events'); wait = 500; b.emitter.emit('message', '{"type":"resync"}'); } catch { again(); }
}

export function eventStream(signal: AbortSignal, audience: 'public' | 'owner'): Response {
  const b = bus(); b.starting ??= connect(b); const enc = new TextEncoder(); let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      const write = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch { stop(); } };
      const onMessage = (p: string) => { if (audience === 'public' && p.includes('"painel"')) return; write(`data: ${p}\n\n`); };
      const beat = setInterval(() => write(': vivo\n\n'), 20000);
      // Fechar força o navegador a reconectar e reconsultar quando o banco cai.
      const onLost = () => stop();
      stop = () => { clearInterval(beat); b.emitter.off('message', onMessage); b.emitter.off('lost', onLost); signal.removeEventListener('abort', stop); try { ctrl.close(); } catch { /* já encerrado */ } };
      b.emitter.on('message', onMessage); b.emitter.on('lost', onLost); signal.addEventListener('abort', stop); write('retry: 2000\ndata: {"type":"hello"}\n\n');
    },
    cancel() { stop(); },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no', connection: 'keep-alive' } });
}
