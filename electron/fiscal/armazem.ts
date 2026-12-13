import fs from 'node:fs';
import path from 'node:path';
import type { Auditoria, BancoFiscal, DocumentoFiscal, EmpresaFiscal } from './tipos';

/**
 * Banco do módulo fiscal: arquivo próprio (dados/fiscal.json), separado do banco da loja, gravado só pelo
 * processo principal. Guarda configuração por empresa, documentos emitidos (com histórico de eventos) e a
 * auditoria. Nunca apaga documentos nem eventos — cancelamentos e correções viram novos eventos/documentos.
 * Arquivos XML/PDF ficam em fiscal/<cnpj>/<AAAA-MM>/ (guardar por no mínimo 5 anos).
 */

export const VERSAO_BANCO_FISCAL = 1;

let raiz = '';
export const configurarRaiz = (dir: string) => {
  raiz = dir;
};
const arquivo = () => path.join(raiz, 'dados', 'fiscal.json');
export const pastaArquivos = (empresaId: string, quando = new Date()) => {
  const d = path.join(raiz, 'fiscal', empresaId, `${quando.getFullYear()}-${String(quando.getMonth() + 1).padStart(2, '0')}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
};

const vazio = (): BancoFiscal => ({ versao: VERSAO_BANCO_FISCAL, empresas: {}, documentos: [], auditoria: [] });

/** Migrações: cada versão nova completa o que faltar sem perder nada do que já existe. */
export function migrar(dados: Partial<BancoFiscal> & { versao?: number }): BancoFiscal {
  const b: BancoFiscal = { ...vazio(), ...dados, empresas: { ...(dados.empresas || {}) }, documentos: [...(dados.documentos || [])], auditoria: [...(dados.auditoria || [])] };
  for (const [id, e] of Object.entries(b.empresas)) b.empresas[id] = completarEmpresa(e);
  b.versao = VERSAO_BANCO_FISCAL;
  return b;
}

export function empresaNova(cnpj: string): EmpresaFiscal {
  const agora = new Date().toISOString();
  return {
    id: cnpj,
    cnpj,
    razaoSocial: '',
    nomeFantasia: '',
    inscricaoEstadual: '',
    inscricaoMunicipal: '',
    endereco: { logradouro: '', numero: '', bairro: '', municipio: '', uf: '', cep: '' },
    regime: '',
    provedor: 'focusnfe',
    ambiente: 'homologacao',
    credenciais: { homologacao: false, producao: false },
    credencialValidada: {},
    certificado: { situacao: 'pendente' },
    nfe: { habilitado: false, serie: '1' },
    nfce: { habilitado: true, serie: '1', cscInformado: false },
    nfse: { habilitado: true, serie: '1', padrao: 'nacional' },
    servico: { itemListaServico: '', issRetido: false, confirmadoContador: false },
    perfis: [],
    homologacaoOk: {},
    criadoEm: agora,
    atualizadoEm: agora,
  };
}

/** Garante todos os campos (empresas criadas em versões antigas). */
export function completarEmpresa(e: Partial<EmpresaFiscal> & { cnpj?: string; id?: string }): EmpresaFiscal {
  const base = empresaNova(e.cnpj || e.id || '');
  return {
    ...base,
    ...e,
    endereco: { ...base.endereco, ...(e.endereco || {}) },
    credenciais: { ...base.credenciais, ...(e.credenciais || {}) },
    credencialValidada: { ...(e.credencialValidada || {}) },
    certificado: { ...base.certificado, ...(e.certificado || {}) },
    nfe: { ...base.nfe, ...(e.nfe || {}) },
    nfce: { ...base.nfce, ...(e.nfce || {}) },
    nfse: { ...base.nfse, ...(e.nfse || {}) },
    servico: { ...base.servico, ...(e.servico || {}) },
    perfis: e.perfis || [],
    homologacaoOk: { ...(e.homologacaoOk || {}) },
  } as EmpresaFiscal;
}

let cache: BancoFiscal | null = null;
/** mensagem do arquivo danificado (a cópia é guardada uma vez só) */
let danificado = '';

export class ErroArquivoDanificado extends Error {
  codigo = 'arquivo_danificado';
}

export function ler(): BancoFiscal {
  if (cache) return cache;
  if (danificado) throw new ErroArquivoDanificado(danificado);
  try {
    cache = migrar(JSON.parse(fs.readFileSync(arquivo(), 'utf8')));
  } catch (e) {
    if (fs.existsSync(arquivo())) {
      // arquivo corrompido: preserva uma cópia e não sobrescreve o histórico às cegas
      const copia = arquivo() + `.corrompido-${Date.now()}`;
      fs.copyFileSync(arquivo(), copia);
      const ultima = ultimaCopia();
      danificado = `O arquivo das notas fiscais está danificado (cópia guardada em ${path.basename(copia)}). ${ultima ? `Restaure a cópia automática de ${ultima.data.split('-').reverse().join('/')}.` : 'Restaure um backup antes de continuar.'}`;
      throw new ErroArquivoDanificado(danificado);
    }
    cache = vazio();
  }
  return cache;
}

const pastaCopias = () => path.join(raiz, 'backups', 'fiscal');

/** Cópia diária mais recente que abre sem erro. */
export function ultimaCopia(): { arquivo: string; data: string } | null {
  if (!fs.existsSync(pastaCopias())) return null;
  for (const f of fs.readdirSync(pastaCopias()).filter((x) => /^fiscal-\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort().reverse()) {
    try {
      JSON.parse(fs.readFileSync(path.join(pastaCopias(), f), 'utf8'));
      return { arquivo: path.join(pastaCopias(), f), data: f.slice(7, 17) };
    } catch {
      /* cópia também danificada: tenta a anterior */
    }
  }
  return null;
}

/** Volta para a última cópia diária boa (o arquivo danificado já foi guardado à parte). */
export function restaurarUltimaCopia() {
  const c = ultimaCopia();
  if (!c) throw new Error('Não há cópia automática das notas fiscais neste computador. Restaure um backup exportado.');
  fs.copyFileSync(c.arquivo, arquivo());
  danificado = '';
  cache = null;
  ler();
  return c.data;
}

/** Junta notas e empresas de um backup sem apagar nada do que já existe (só acrescenta o que falta). */
export function mesclar(dados: Partial<BancoFiscal>) {
  const b = ler();
  const outro = migrar(dados);
  let empresas = 0;
  let documentos = 0;
  for (const [id, e] of Object.entries(outro.empresas))
    if (!b.empresas[id]) {
      // credenciais ficam no cofre deste computador: precisam ser coladas de novo
      b.empresas[id] = { ...e, credenciais: { homologacao: false, producao: false }, credencialValidada: {} };
      empresas++;
    }
  const ids = new Set(b.documentos.map((d) => d.id));
  for (const d of outro.documentos)
    if (!ids.has(d.id) && b.empresas[d.empresaId]) {
      b.documentos.push(d);
      documentos++;
    }
  const vistos = new Set(b.auditoria.map((a) => `${a.em}|${a.acao}|${a.docId || ''}`));
  for (const a of outro.auditoria) if (!vistos.has(`${a.em}|${a.acao}|${a.docId || ''}`)) b.auditoria.push(a);
  if (!b.empresaAtiva) b.empresaAtiva = Object.keys(b.empresas)[0];
  if (empresas || documentos) gravar();
  return { empresas, documentos };
}

export function gravar() {
  const b = ler();
  fs.mkdirSync(path.dirname(arquivo()), { recursive: true });
  const conteudo = JSON.stringify(b);
  const tmp = arquivo() + '.tmp';
  fs.writeFileSync(tmp, conteudo, { mode: 0o600 });
  fs.renameSync(tmp, arquivo());
  // cópia diária (mantém 60): o histórico fiscal não pode se perder. A do dia acompanha a última gravação boa,
  // para a restauração não perder as notas emitidas depois da primeira gravação do dia.
  const dir = pastaCopias();
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `fiscal-${new Date().toISOString().slice(0, 10)}.json`);
  const nova = !fs.existsSync(f);
  fs.writeFileSync(f + '.tmp', conteudo, { mode: 0o600 });
  fs.renameSync(f + '.tmp', f);
  if (nova) {
    const todos = fs.readdirSync(dir).filter((x) => /^fiscal-\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort();
    for (const velho of todos.slice(0, Math.max(0, todos.length - 60))) fs.rmSync(path.join(dir, velho), { force: true });
  }
}

/** Só para testes: esquece o que está em memória. */
export const recarregar = () => {
  cache = null;
  danificado = '';
};

export function empresa(id: string): EmpresaFiscal | undefined {
  return ler().empresas[id];
}

export function salvarEmpresa(e: EmpresaFiscal) {
  ler().empresas[e.id] = { ...e, atualizadoEm: new Date().toISOString() };
  gravar();
  return ler().empresas[e.id];
}

/** Documentos de UMA empresa (isolamento: nunca devolve documentos de outro CNPJ). */
export const documentosDa = (empresaId: string) => ler().documentos.filter((d) => d.empresaId === empresaId);

export function documento(empresaId: string, id: string): DocumentoFiscal {
  const d = ler().documentos.find((x) => x.id === id);
  if (!d || d.empresaId !== empresaId) throw new Error('Documento fiscal não encontrado para esta empresa.');
  return d;
}

export function salvarDocumento(d: DocumentoFiscal) {
  const b = ler();
  const i = b.documentos.findIndex((x) => x.id === d.id);
  if (i >= 0) {
    if (b.documentos[i].empresaId !== d.empresaId) throw new Error('Tentativa de alterar documento de outra empresa.');
    b.documentos[i] = d;
  } else {
    if (b.documentos.some((x) => x.empresaId === d.empresaId && x.ref === d.ref)) throw new Error('Já existe um documento com esta referência.');
    b.documentos.push(d);
  }
  gravar();
  return d;
}

export function auditar(a: Omit<Auditoria, 'em'>) {
  const b = ler();
  b.auditoria.push({ em: new Date().toISOString(), ...a });
  if (b.auditoria.length > 20000) b.auditoria.splice(0, b.auditoria.length - 20000);
  gravar();
}

/** Grava um arquivo (XML/PDF) da nota na pasta da empresa e devolve o caminho. */
export function guardarArquivo(empresaId: string, nome: string, conteudo: Buffer | string) {
  const f = path.join(pastaArquivos(empresaId), nome.replace(/[^\w.-]+/g, '_'));
  fs.writeFileSync(f, conteudo);
  return f;
}
