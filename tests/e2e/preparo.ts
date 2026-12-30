// Antes dos servidores: PostgreSQL de teste ligado e um banco por faixa. Uso interno do playwright.config.ts.
import { buildTemplate } from '../global';
import { banco, LANES } from './apoio';

const local = (await import('../../scripts/pg-local.mjs' as string)) as { start(o: object): Promise<{ url(db: string): string }> };
const pg = await local.start({ port: 55433, name: 'pg-teste', fast: true });
await Promise.all(Array.from({ length: LANES }, (_, i) => buildTemplate(pg.url, banco(i))));
console.log('bancos de teste prontos');
