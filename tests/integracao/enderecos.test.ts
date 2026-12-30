import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { apiAberta, destino, lugar } from '@/lib/enderecos';

const antes = { app: process.env.APP_URL, painel: process.env.PAINEL_URL };
beforeEach(() => { process.env.APP_URL = 'https://loja.invalid'; process.env.PAINEL_URL = 'https://painel.loja.invalid'; });
afterEach(() => { for (const [k, v] of [['APP_URL', antes.app], ['PAINEL_URL', antes.painel]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v; });

describe('endereços separados', () => {
  it('site não conhece o painel, nem com endereço estranho', () => {
    for (const h of ['loja.invalid', 'painel.loja.invalid.outro.invalid', '203.0.113.9', null]) { expect(lugar(h)).toBe('site'); expect(destino(h, '/admin', 'document')).toBe('nao_encontrado'); expect(destino(h, '/admin/entrar', null)).toBe('nao_encontrado'); expect(apiAberta(h, '/api/admin/agenda')).toBe(false); }
    expect(destino('loja.invalid', '/reservar', 'document')).toBe('seguir'); expect(apiAberta('loja.invalid', '/api/bookings')).toBe(true); expect(destino('loja.invalid', '/administrar', 'document')).toBe('seguir');
  });
  it('painel só mostra o painel', () => {
    const p = 'Painel.loja.invalid'; expect(destino(p, '/admin/horarios', 'document')).toBe('seguir'); expect(destino(p, '/', 'document')).toEqual({ ir: 'https://painel.loja.invalid/admin' }); expect(destino(p, '/reservar', 'document')).toEqual({ ir: 'https://painel.loja.invalid/admin' });
    expect(destino(p, '/reservar', 'iframe')).toEqual({ ir: 'https://painel.loja.invalid/admin/previa' }); expect(destino(p, '/reservar', 'empty')).toBe('nao_encontrado');
    expect(apiAberta(p, '/api/admin/agenda')).toBe(true); expect(apiAberta(p, '/api/availability')).toBe(true); for (const c of ['/api/me', '/api/bookings', '/api/auth/login']) expect(apiAberta(p, c)).toBe(false);
  });
  it('sem PAINEL_URL tudo fica no mesmo endereço', () => { process.env.PAINEL_URL = ''; expect(destino('localhost:3000', '/admin', 'document')).toBe('seguir'); expect(destino('localhost:3000', '/', 'document')).toBe('seguir'); expect(apiAberta('localhost:3000', '/api/admin/agenda')).toBe(true); });
});