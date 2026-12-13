import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { log } from './registro';

/**
 * Onde ficam os dados da loja (banco, cópias automáticas e notas fiscais).
 * Padrão: Documentos\CellTech Pro — uma pasta própria, fácil de achar e de copiar, que não é apagada ao
 * desinstalar nem ao limpar o AppData. Testes e instalações portáteis usam CELLTECH_USER_DATA.
 */
let raiz: string | null = null;
export function raizDados(): string {
  if (raiz) return raiz;
  if (process.env.CELLTECH_DOCUMENTOS) raiz = path.join(path.resolve(process.env.CELLTECH_DOCUMENTOS), 'CellTech Pro');
  else if (process.env.CELLTECH_USER_DATA) raiz = app.getPath('userData');
  else raiz = path.join(app.getPath('documents'), 'CellTech Pro');
  fs.mkdirSync(raiz, { recursive: true });
  return raiz;
}

/**
 * Instalações antigas guardavam tudo no AppData: na primeira abertura, COPIA (não move) para a pasta nova.
 * Os originais ficam como cópia de segurança. Se algo falhar, continua usando a pasta antiga.
 */
export function migrarDadosAntigos() {
  const antiga = app.getPath('userData');
  let nova: string;
  try {
    nova = raizDados();
  } catch (e) {
    log.erro('banco', `Não foi possível criar a pasta de dados: ${(e as Error).message}`);
    raiz = antiga;
    return;
  }
  if (path.resolve(nova) === path.resolve(antiga)) return;
  const bancoNovo = path.join(nova, 'dados', 'celltech-db.json');
  const bancoAntigo = path.join(antiga, 'dados', 'celltech-db.json');
  if (fs.existsSync(bancoNovo) || !fs.existsSync(bancoAntigo)) return;
  try {
    for (const p of ['dados', 'backups', 'fiscal']) {
      const de = path.join(antiga, p);
      if (fs.existsSync(de)) fs.cpSync(de, path.join(nova, p), { recursive: true, errorOnExist: false, force: false });
    }
    JSON.parse(fs.readFileSync(bancoNovo, 'utf8')); // confere a cópia
    fs.writeFileSync(path.join(antiga, 'dados', 'MIGRADO-PARA.txt'), `Os dados da loja agora ficam em:\n${nova}\n`);
    log.info('banco', 'Dados copiados para a pasta nova', { de: antiga, para: nova });
  } catch (e) {
    log.erro('banco', `Falha ao copiar os dados para ${nova}: ${(e as Error).message}`);
    raiz = antiga; // segue na pasta antiga (nada se perde)
  }
}
