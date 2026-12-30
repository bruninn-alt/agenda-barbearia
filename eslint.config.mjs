import next from 'eslint-config-next/core-web-vitals';
import ts from 'eslint-config-next/typescript';

const config = [
  ...next,
  ...ts,
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    // Regras do React Compiler, que este projeto não usa. Aqui os efeitos sincronizam rede, SSE e canvas com a tela.
    'react-hooks/set-state-in-effect': 'off', 'react-hooks/immutability': 'off',
    // As imagens já saem prontas em três larguras (srcset próprio), e trocar de sessão exige recarregar a página inteira.
    '@next/next/no-img-element': 'off', '@next/next/no-location-assign-relative-destination': 'off' } },
  { files: ['tests/**'], rules: { 'react-hooks/rules-of-hooks': 'off' } },
  { ignores: ['.next/**', '.next-*/**', 'node_modules/**', 'public/**', 'next-env.d.ts', 'relatorios/**', '.dados/**'] },
];
export default config;