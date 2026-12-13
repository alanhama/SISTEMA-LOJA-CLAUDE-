/**
 * Notas fiscais — lado da interface. Só pede ações ao processo principal (que guarda as credenciais, monta a
 * nota e fala com o emissor) e converte os dados do sistema (venda, OS, cliente, produto) para o pedido.
 * Nenhum token, senha ou certificado passa por aqui.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Ambiente, DocumentoFiscal, EmpresaFiscal, EnderecoFiscal, ItemProntidao, ModeloDoc, NotaPreparada, Pendencia, PerfilFiscal, StatusFiscal, UsuarioAcao } from '../../electron/fiscal/tipos';
import type { Cliente, CompraUsado, OS, Produto, Usuario, Venda } from './types';
import { desktop } from './bridge';

export type { Ambiente, DocumentoFiscal, EmpresaFiscal, EnderecoFiscal, ItemProntidao, ModeloDoc, Pendencia, PerfilFiscal, StatusFiscal };

export type Resp<T> = { ok: true; dados: T } | { ok: false; erro: string; codigo: string; detalhe?: unknown };

export interface EstadoFiscal {
  empresas: { id: string; nome: string; ambiente: Ambiente }[];
  empresaAtiva?: string;
  atual: null | { empresa: EmpresaFiscal; prontidao: ItemProntidao[]; faltaParaProducao: ItemProntidao[]; perfisComProblema: Record<string, string[]> };
  revenda: boolean;
}

export type DocLeve = Omit<DocumentoFiscal, 'nota'> & { itens: { origemItem?: string; descricao: string; quantidade?: number; valor: number }[] };

export interface DadosCnpj {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  situacao: string;
  endereco: EnderecoFiscal;
  telefone?: string;
  email?: string;
  cnae?: string;
  cnaeDescricao?: string;
  simples: boolean | null;
  mei: boolean | null;
  regimeSugerido: EmpresaFiscal['regime'];
  inscricoesEstaduais: { uf: string; numero: string; ativa: boolean }[];
  fonte: string;
}

export interface Preparo {
  nota?: NotaPreparada;
  origemItens: string[];
  pendencias: Pendencia[];
  avisos: string[];
  modelo: ModeloDoc;
  ambiente: Ambiente;
  bloqueios: ItemProntidao[];
}

export type TipoPedido = 'venda' | 'os_servico' | 'os_pecas' | 'compra' | 'devolucao';

export interface PedidoNota {
  empresaId?: string;
  tipo: TipoPedido;
  modelo?: 'nfe' | 'nfce';
  venda?: unknown;
  os?: unknown;
  compra?: unknown;
  devolucao?: { docId: string; itens: { origemItem: string; quantidade: number }[] };
  produtos?: Record<string, unknown>;
  cliente?: unknown;
  usuario: UsuarioAcao;
}

type U = UsuarioAcao;
export interface FiscalAPI {
  estado(): Promise<Resp<EstadoFiscal>>;
  criarEmpresa(cnpj: string, u: U): Promise<Resp<EstadoFiscal>>;
  restaurarCopia(u: U): Promise<Resp<{ data: string; estado: EstadoFiscal }>>;
  selecionarEmpresa(id: string): Promise<Resp<EstadoFiscal>>;
  salvarEmpresa(id: string, alteracoes: Partial<EmpresaFiscal>, u: U): Promise<Resp<EstadoFiscal>>;
  consultarCnpj(cnpj: string): Promise<Resp<DadosCnpj>>;
  consultarCep(cep: string): Promise<Resp<EnderecoFiscal>>;
  guardarToken(id: string, amb: Ambiente, token: string, u: U): Promise<Resp<EstadoFiscal>>;
  testarAcesso(id: string, amb: Ambiente, u: U): Promise<Resp<{ ok: boolean; mensagem: string; estado: EstadoFiscal }>>;
  certificado(id: string, situacao: 'pendente' | 'enviado', u: U, validoAte?: string): Promise<Resp<EstadoFiscal>>;
  ambiente(id: string, amb: Ambiente, u: U): Promise<Resp<EstadoFiscal>>;
  liberarProducao(id: string, u: U): Promise<Resp<EstadoFiscal>>;
  preparar(p: PedidoNota): Promise<Resp<Preparo>>;
  emitir(p: PedidoNota): Promise<Resp<DocLeve>>;
  consultar(id: string, docId: string): Promise<Resp<DocLeve>>;
  documentos(id?: string, filtro?: { origemTipo?: string; origemId?: string; limite?: number }): Promise<Resp<DocLeve[]>>;
  documento(id: string, docId: string): Promise<Resp<DocumentoFiscal>>;
  arquivo(id: string, docId: string, tipo: 'pdf' | 'xml' | 'xmlCancelamento', acao: 'abrir' | 'salvar' | 'html', u: U): Promise<Resp<{ caminho: string; html?: string; salvo?: boolean }>>;
  cancelar(id: string, docId: string, justificativa: string, u: U): Promise<Resp<DocLeve>>;
  cartaCorrecao(id: string, docId: string, texto: string, u: U): Promise<Resp<DocLeve>>;
  pastaArquivos(id?: string): Promise<Resp<string>>;
  auditoria(id?: string): Promise<Resp<{ em: string; usuario: string; acao: string; docId?: string; detalhe?: string }[]>>;
  revendaToken(token: string, u: U): Promise<Resp<EstadoFiscal>>;
  revendaCadastrar(id: string, o: { senhaCertificado?: string; enviarCertificado: boolean; csc?: { homologacao?: { id: string; codigo: string }; producao?: { id: string; codigo: string } } }, u: U): Promise<Resp<EstadoFiscal>>;
}

export const fiscalApi = (): FiscalAPI | undefined => desktop()?.fiscal;
export const fiscalDisponivel = () => !!fiscalApi();

export const usuarioAcao = (u: Usuario | null | undefined): UsuarioAcao => ({ id: u?.id || 'anonimo', nome: u?.nome || 'Usuário', role: u?.role || 'vendedor' });

export const NOME_MODELO: Record<ModeloDoc, string> = { nfe: 'NF-e', nfce: 'NFC-e', nfse: 'NFS-e' };
export const STATUS_FISCAL: Record<StatusFiscal, { label: string; cor: string }> = {
  processando: { label: 'Aguardando autorização', cor: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300' },
  verificando: { label: 'Verificando envio', cor: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300' },
  autorizado: { label: 'Autorizada', cor: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' },
  rejeitado: { label: 'Rejeitada', cor: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300' },
  denegado: { label: 'Uso denegado', cor: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300' },
  cancelamento_pendente: { label: 'Cancelando', cor: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300' },
  cancelado: { label: 'Cancelada', cor: 'bg-slate-200 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300' },
  erro: { label: 'Não enviada', cor: 'bg-slate-200 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300' },
};

// ---------------------------------------------------------------- conversões (dados do sistema → pedido)

export function clienteIn(c?: Cliente | null) {
  if (!c) return undefined;
  return { nome: c.nome, documento: c.cpf, email: c.email || undefined, telefone: c.telefone || undefined, inscricaoEstadual: c.fiscal?.inscricaoEstadual, endereco: c.fiscal?.endereco };
}

export function produtoIn(p: Produto) {
  return { id: p.id, nome: p.nome, sku: p.sku, categoria: p.categoria, condicao: p.condicao, codigoBarras: p.codigoBarras, fiscal: p.fiscal };
}

export function produtosIn(produtos: Produto[], ids: (string | undefined)[]) {
  const out: Record<string, ReturnType<typeof produtoIn>> = {};
  for (const id of ids) {
    const p = id && produtos.find((x) => x.id === id);
    if (p) out[p.id] = produtoIn(p);
  }
  return out;
}

/** Pagamentos sem os juros do cartão (o valor da nota é o da mercadoria). */
const semJuros = (pags: { forma: string; valor: number; acrescimo?: number }[]) => pags.map((p) => ({ forma: p.forma, valor: Math.round((p.valor - (p.acrescimo || 0)) * 100) / 100 }));

export function vendaIn(v: Venda) {
  const pagamentos = semJuros(v.pagamentos);
  if (v.troca?.valor && !pagamentos.some((p) => p.forma === 'troca')) pagamentos.push({ forma: 'troca', valor: v.troca.valor });
  return {
    id: v.id,
    numero: v.numero,
    data: v.data,
    itens: v.itens.map((i) => ({ produtoId: i.produtoId, descricao: i.descricao, qtd: i.qtd, preco: i.preco, imei: i.imei })),
    subtotal: v.subtotal,
    desconto: v.desconto,
    pagamentos,
  };
}

export function osIn(os: OS) {
  const pagamentos = semJuros(os.pagamentos);
  if (os.sinal > 0) pagamentos.unshift({ forma: 'dinheiro', valor: os.sinal });
  return {
    id: os.id,
    numero: os.numero,
    itens: os.itens.map((i) => ({ id: i.id, tipo: i.tipo, produtoId: i.produtoId, descricao: i.descricao + (i.qualidade ? ` (${i.qualidade})` : ''), qtd: i.qtd, preco: i.preco })),
    desconto: os.desconto || 0,
    aparelho: { marca: os.aparelho.marca, modelo: os.aparelho.modelo, imei: os.aparelho.imei || undefined },
    pagamentos,
  };
}

export function compraIn(c: CompraUsado, p: Produto) {
  return {
    id: c.id,
    numero: c.numero,
    data: c.data,
    vendedor: { nome: c.vendedor.nome, documento: c.vendedor.cpf, telefone: c.vendedor.telefone, endereco: c.vendedor.endereco },
    produto: produtoIn(p),
    descricao: c.descricao,
    imei: c.imei,
    valor: c.valor,
    formaPagamento: c.forma,
  };
}

// ---------------------------------------------------------------- estado compartilhado na tela

/** Estado do módulo fiscal (empresa ativa + prontidão). `null` = app no navegador (sem notas). */
export function useEstadoFiscal() {
  const [estado, setEstado] = useState<EstadoFiscal | null>(null);
  const [carregando, setCarregando] = useState(true);
  /** erro ao ler o banco fiscal (ex.: arquivo danificado) — a tela explica em vez de parecer "não configurado" */
  const [erro, setErro] = useState<{ mensagem: string; codigo: string } | null>(null);
  const recarregar = useCallback(async () => {
    const api = fiscalApi();
    if (!api) {
      setCarregando(false);
      return null;
    }
    const r = await api.estado();
    if (r.ok) {
      setEstado(r.dados);
      setErro(null);
    } else setErro({ mensagem: r.erro, codigo: r.codigo });
    setCarregando(false);
    return r.ok ? r.dados : null;
  }, []);
  useEffect(() => {
    recarregar();
  }, [recarregar]);
  return { estado, setEstado, carregando, recarregar, erro };
}

/** Documentos fiscais de uma venda/OS/compra (para mostrar status e evitar nota repetida). */
export function useNotasDaOrigem(tipo: 'venda' | 'os' | 'compra', id: string | undefined) {
  const [docs, setDocs] = useState<DocLeve[]>([]);
  const recarregar = useCallback(async () => {
    const api = fiscalApi();
    if (!api || !id) return [];
    const r = await api.documentos(undefined, { origemTipo: tipo, origemId: id });
    if (r.ok) setDocs(r.dados);
    return r.ok ? r.dados : [];
  }, [tipo, id]);
  useEffect(() => {
    recarregar();
  }, [recarregar]);
  return { docs, recarregar };
}

/** Itens já faturados (nota ativa) — para avisar antes de cancelar venda ou cobrar duas vezes. */
export const ATIVOS: StatusFiscal[] = ['processando', 'verificando', 'autorizado', 'cancelamento_pendente'];
export const temNotaAtiva = (docs: DocLeve[]) => docs.some((d) => ATIVOS.includes(d.status));
