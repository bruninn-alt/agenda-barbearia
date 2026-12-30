// Processo separado do site: envia lembretes vencidos e trata retornos do WhatsApp.
import { loadEnv } from '../scripts/lib';
import { processNext, processWebhookEvents } from '../src/domain/reminders';
import { pool, rows } from '../src/server/db';
import { sender, whatsappState } from '../src/server/whatsapp';

await loadEnv();
const EVERY = Number(process.env.WORKER_INTERVAL_MS ?? 5000); let stop = false; let wake = () => {}; let clean = 0; let told = false;
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { stop = true; wake(); });
const st = whatsappState(); console.log(`[lembretes] transporte ${st.transport}${st.transport === 'cloud' && !st.active ? `, integração pendente: ${st.missing.join(', ')}` : ''}`);
while (!stop) {
  try {
    await processWebhookEvents(); const out = sender();
    if (out) { for (let i = 0; i < 40 && !stop; i++) { const r = await processNext(out); if (r === 'vazio') break; console.log(`[lembretes] ${r}`); } } else if (!told) { told = true; console.log('[lembretes] sem transporte ativo. As tarefas ficam na fila e vencem sozinhas.'); }
    if (Date.now() - clean > 3600_000) {
      clean = Date.now(); await rows(`DELETE FROM sessions WHERE "expiresAt" < now()`); await rows(`DELETE FROM verification_tokens WHERE "expiresAt" < now()`); await rows('DELETE FROM rate_limits WHERE resets_at < now()');
      await rows(`DELETE FROM idempotency_keys WHERE created_at < now() - interval '7 days'`); await rows(`DELETE FROM notification_events WHERE processed_at < now() - interval '30 days'`);
    }
  } catch (e) { console.error('[lembretes] falha:', (e as { code?: string }).code ?? (e as Error).name); }
  if (!stop) await new Promise<void>((ok) => { const t = setTimeout(ok, EVERY); wake = () => { clearTimeout(t); ok(); }; });
}
await pool().end(); console.log('[lembretes] encerrado.');
