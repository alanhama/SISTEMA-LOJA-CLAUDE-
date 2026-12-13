#!/usr/bin/env node
/**
 * Prepara o envio automático de relatórios de erro antes de gerar o instalador.
 *
 *   Windows (PowerShell):  $env:CELLTECH_RELATORIOS_TOKEN="github_pat_..." ; npm run dist:win
 *   macOS/Linux:           CELLTECH_RELATORIOS_TOKEN=github_pat_... npm run dist:win
 *
 * Use um token "fine-grained" com acesso SOMENTE a este repositório e SOMENTE à permissão
 * "Issues: Read and write" (veja resources/relatorios/LEIA-ME.md). O token vai ofuscado para
 * resources/relatorios/relatorios.json, que está no .gitignore e nunca é enviado ao GitHub.
 * Sem a variável, o instalador sai sem envio automático (os erros ficam só no computador da loja).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destino = path.join(raiz, 'resources', 'relatorios', 'relatorios.json');
const token = (process.env.CELLTECH_RELATORIOS_TOKEN || '').trim();
const repo = (process.env.CELLTECH_RELATORIOS_REPO || 'alanhama/celltech-pro-diagnosticos').trim();
const CHAVE = 'celltech-relatorios'; // mesma de electron/relatorios.ts

if (!token) {
  if (fs.existsSync(destino)) console.log(`Relatórios de erro: usando a configuração já existente (${path.relative(raiz, destino)}).`);
  else console.warn('Relatórios de erro: CELLTECH_RELATORIOS_TOKEN não definido — o instalador sairá sem envio automático ao GitHub.');
  process.exit(0);
}
if (!/^(github_pat_|ghp_)/.test(token)) {
  console.error('CELLTECH_RELATORIOS_TOKEN não parece um token do GitHub (github_pat_… ou ghp_…).');
  process.exit(1);
}
const k = Buffer.from(CHAVE);
const t = Buffer.from(Buffer.from(token).map((x, i) => x ^ k[i % k.length])).toString('base64');
fs.mkdirSync(path.dirname(destino), { recursive: true });
fs.writeFileSync(destino, JSON.stringify({ repo, t }, null, 2) + '\n');
console.log(`Relatórios de erro: envio automático para ${repo} incluído no instalador.`);
