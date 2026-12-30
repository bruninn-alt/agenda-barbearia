import { mkdirSync, writeFileSync } from 'node:fs';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

const NOME: Record<string, string> = { passed: 'aprovado', failed: 'falhou', timedOut: 'falhou', interrupted: 'não executado', skipped: 'não executado' };
/** Grava o resultado de cada cenário com as evidências medidas durante o teste. */
export default class Relatorio implements Reporter {
  private linhas = new Map<string, { cenario: string; resultado: string; segundos: number; evidencias: string[]; erro?: string }>();
  onTestEnd(t: TestCase, r: TestResult) {
    this.linhas.set(t.id, { cenario: t.title, resultado: NOME[r.status] ?? r.status, segundos: Math.round(r.duration / 100) / 10, evidencias: r.annotations.map((a) => `${a.type}: ${a.description ?? ''}`), ...(r.error ? { erro: r.error.message?.replace(/\u001b\[\d+m/g, '').slice(0, 300) } : {}) });
  }
  onEnd() {
    if (!process.env.GRAVAR_RELATORIO) return;
    const l = [...this.linhas.values()].sort((a, b) => a.cenario.localeCompare(b.cenario, 'pt-BR'));
    mkdirSync('relatorios', { recursive: true });
    writeFileSync('relatorios/cenarios.json', JSON.stringify({ quando: new Date().toISOString(), navegador: 'Google Chrome', cenarios: l }, null, 2));
    writeFileSync('relatorios/cenarios.md', `# Cenários executados\n\n| Cenário | Resultado | Tempo | Evidência medida |\n|---|---|---|---|\n${l.map((x) => `| ${x.cenario} | **${x.resultado}** | ${x.segundos} s | ${[...x.evidencias, x.erro ?? ''].filter(Boolean).join('<br>').replace(/\|/g, '/')} |`).join('\n')}\n`);
  }
}
