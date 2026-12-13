import fs from 'node:fs';
import path from 'node:path';
import { safeStorage } from 'electron';
import type { Ambiente } from './tipos';

/**
 * Cofre das credenciais fiscais (tokens do emissor, senha do certificado): criptografado com o chaveiro do
 * sistema operacional (DPAPI no Windows), num arquivo só do módulo fiscal. Nunca é enviado à interface, ao
 * backup, aos logs nem ao diagnóstico. Separado por empresa: a credencial de um CNPJ só é usada para ele.
 *
 * Recuperação: o arquivo só abre no mesmo usuário do Windows. Ao trocar de computador/formatar, basta colar de
 * novo os tokens (estão no painel do emissor) — as notas já emitidas continuam no emissor e no histórico.
 */

let raiz = '';
export const configurarRaizCofre = (dir: string) => {
  raiz = dir;
};
const arquivo = () => path.join(raiz, 'dados', 'fiscal-cofre.json');

type Entrada = { enc: boolean; v: string };

function lerTudo(): Record<string, Entrada> {
  try {
    return JSON.parse(fs.readFileSync(arquivo(), 'utf8'));
  } catch {
    return {};
  }
}

const chave = (empresaId: string, nome: string) => `${empresaId}:${nome}`;

export function guardar(empresaId: string, nome: string, valor: string) {
  if (!/^\d{14}$/.test(empresaId) && empresaId !== '_revenda') throw new Error('Empresa inválida.');
  const todos = lerTudo();
  if (!valor) delete todos[chave(empresaId, nome)];
  else {
    if (!safeStorage.isEncryptionAvailable() && !process.env.CELLTECH_USER_DATA)
      throw new Error('O chaveiro do sistema não está disponível; não é seguro guardar a credencial neste computador.');
    const enc = safeStorage.isEncryptionAvailable();
    todos[chave(empresaId, nome)] = { enc, v: enc ? safeStorage.encryptString(valor).toString('base64') : Buffer.from(valor).toString('base64') };
  }
  fs.mkdirSync(path.dirname(arquivo()), { recursive: true });
  fs.writeFileSync(arquivo() + '.tmp', JSON.stringify(todos), { mode: 0o600 });
  fs.renameSync(arquivo() + '.tmp', arquivo());
}

export function ler(empresaId: string, nome: string): string {
  const e = lerTudo()[chave(empresaId, nome)];
  if (!e) return '';
  try {
    return e.enc ? safeStorage.decryptString(Buffer.from(e.v, 'base64')) : Buffer.from(e.v, 'base64').toString();
  } catch {
    return '';
  }
}

export const tem = (empresaId: string, nome: string) => !!lerTudo()[chave(empresaId, nome)];
export const nomeToken = (amb: Ambiente) => `token-${amb}`;
