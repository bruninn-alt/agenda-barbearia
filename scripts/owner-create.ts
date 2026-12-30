// Cria ou redefine a única conta do barbeiro. A senha é digitada, nunca fica no código ou no histórico.
import { randomUUID } from 'node:crypto';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import pg from 'pg';
import { hash } from '@node-rs/argon2';
import { dbUrl, loadEnv } from './lib';

await loadEnv();
const reset = process.argv.includes('--reset');
let mute = false;
const out = new Writable({ write(chunk, _e, cb) { if (!mute) process.stdout.write(chunk as Buffer); cb(); } });
const rl = readline.createInterface({ input: process.stdin, output: out, terminal: Boolean(process.stdin.isTTY) });
const queue: string[] = []; const waiting: ((v: string) => void)[] = [];
rl.on('line', (l) => { const w = waiting.shift(); if (w) w(l); else queue.push(l); });
const ask = (q: string, hidden = false) => new Promise<string>((ok) => { mute = false; process.stdout.write(q); mute = hidden; const done = (v: string) => { if (hidden) process.stdout.write('\n'); mute = false; ok(v.trim()); }; const l = queue.shift(); if (l !== undefined) done(l); else waiting.push(done); });

const c = new pg.Client({ connectionString: dbUrl() }); await c.connect();
try {
  const owner = (await c.query<{ id: string; username: string }>(`SELECT id, username FROM accounts WHERE role = 'owner'`)).rows[0];
  if (owner && !reset) throw new Error('Já existe uma conta do barbeiro. Para trocar a senha ou o segundo fator, use npm run owner:reset.');
  if (!owner && reset) throw new Error('Ainda não existe conta do barbeiro. Use npm run owner:create.');
  const user = owner?.username ?? (await ask('Usuário do painel (3 a 30 letras minúsculas, números, ponto, hífen ou _): ')).toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(user)) throw new Error('Usuário inválido.');
  const email = owner ? '' : (await ask('E-mail de recuperação: ')).toLowerCase();
  if (!owner && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail inválido.');
  const p1 = await ask('Senha (15 a 128 caracteres): ', true), p2 = await ask('Repita a senha: ', true);
  if (p1 !== p2) throw new Error('As senhas são diferentes.');
  if ([...p1].length < 15 || [...p1].length > 128) throw new Error('A senha precisa ter de 15 a 128 caracteres.');
  const h = await hash(p1.normalize('NFKC'), { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await c.query('BEGIN');
  if (owner) {
    await c.query(`UPDATE credentials SET password = $2, "updatedAt" = now() WHERE "userId" = $1`, [owner.id, h]);
    await c.query('DELETE FROM sessions WHERE "userId" = $1', [owner.id]); await c.query('DELETE FROM two_factor WHERE "userId" = $1', [owner.id]);
    await c.query('UPDATE accounts SET "twoFactorEnabled" = false, "updatedAt" = now() WHERE id = $1', [owner.id]);
    await c.query(`INSERT INTO audit_log (actor, action, entity, entity_id) VALUES ('sistema', 'redefinir_acesso', 'account', $1)`, [owner.id]);
  } else {
    const id = randomUUID();
    await c.query(`INSERT INTO accounts (id, name, email, username, "displayUsername", role) VALUES ($1, 'Marco', $2, $3, $3, 'owner')`, [id, email, user]);
    await c.query(`INSERT INTO credentials (id, "accountId", "providerId", "userId", password) VALUES ($1, $2, 'credential', $2, $3)`, [randomUUID(), id, h]);
  }
  await c.query('COMMIT');
  console.log(owner ? 'Senha redefinida, sessões encerradas e segundo fator removido. Ative-o de novo no próximo acesso.' : `Conta criada. Entre em ${(process.env.PAINEL_URL || process.env.APP_URL || '').replace(/\/$/, '')}/admin/entrar e ative o segundo fator.`);
} catch (e) { await c.query('ROLLBACK').catch(() => undefined); console.error((e as Error).message); process.exitCode = 1; } finally { rl.close(); await c.end(); }
