import { dbUrl, loadEnv, seedBase } from './lib';
await loadEnv();
await seedBase(dbUrl());
console.log('Instalação inicial pronta: Cabelo R$ 45,00 e agenda fechada.');
