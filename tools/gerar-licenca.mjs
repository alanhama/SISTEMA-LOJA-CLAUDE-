#!/usr/bin/env node
// Gera a chave de ativação de um comprador do CellTech Pro.
// Uso: npm run licenca -- 12.345.678/0001-90
import crypto from 'node:crypto';

// Deve ser idêntico ao SEGREDO de src/lib/licenca.ts
const SEGREDO = 'TROQUE-ESTE-SEGREDO-ANTES-DE-VENDER';
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const doc = (process.argv[2] || '').replace(/\D/g, '');
if (!doc) {
  console.error('Informe o CNPJ ou CPF do comprador. Ex.: npm run licenca -- 12345678000190');
  process.exit(1);
}
const hex = crypto.createHash('sha256').update(`${doc}|${SEGREDO}`).digest('hex');
let out = '';
for (let i = 0; i < 20; i++) out += ALFABETO[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % ALFABETO.length];
console.log(`\nDocumento: ${doc}\nChave:     CTP-${out.match(/.{5}/g).join('-')}\n`);
