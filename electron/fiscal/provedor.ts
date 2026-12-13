import type { Ambiente, DocumentoFiscal, EmpresaFiscal, ModeloDoc, Operacao, StatusFiscal } from './tipos';

/**
 * Camada de provedor: o resto do módulo fiscal só fala com esta interface. Trocar de emissor (Focus NFe hoje)
 * = escrever outra implementação, sem mexer nas telas, na validação nem no histórico.
 *
 * Cada operação recebe o contexto da empresa dona do documento (token dela, ambiente dela): nunca existe um
 * "token global" que emita por qualquer CNPJ.
 */

export interface ContextoProvedor {
  empresa: EmpresaFiscal;
  ambiente: Ambiente;
  token: string;
}

export interface RespostaProvedor {
  status: StatusFiscal;
  statusProvedor: string;
  mensagem?: string;
  numero?: string;
  serie?: string;
  chave?: string;
  protocolo?: string;
  codigoVerificacao?: string;
  urls: { xml?: string; pdf?: string; xmlCancelamento?: string };
  /** resposta sem dados sensíveis, para o histórico */
  resumo?: Record<string, unknown>;
}

export class ErroProvedor extends Error {
  constructor(
    message: string,
    /** rede: não sabemos se a nota chegou → consultar antes de reenviar */
    public tipo: 'rede' | 'tempo' | 'autenticacao' | 'validacao' | 'nao_encontrado' | 'limite' | 'indisponivel' | 'conflito' | 'outro',
    public http?: number,
    public detalhe?: unknown,
  ) {
    super(message);
  }
}

export interface ProvedorFiscal {
  id: string;
  nome: string;
  /** null = suportado; texto = por que não (mostrado ao usuário) */
  suporta(modelo: ModeloDoc, operacao: Operacao, empresa: EmpresaFiscal): string | null;
  /** confere se o token funciona (sem emitir nada) */
  testarAcesso(ctx: ContextoProvedor): Promise<{ ok: boolean; mensagem: string }>;
  /** envia a nota; a referência do documento é a chave de idempotência no provedor */
  emitir(ctx: ContextoProvedor, doc: DocumentoFiscal): Promise<RespostaProvedor>;
  /** consulta pela referência; null = o provedor não conhece esta referência (nada foi emitido) */
  consultar(ctx: ContextoProvedor, doc: DocumentoFiscal): Promise<RespostaProvedor | null>;
  cancelar(ctx: ContextoProvedor, doc: DocumentoFiscal, justificativa: string): Promise<RespostaProvedor>;
  /** carta de correção (só NF-e) */
  cartaCorrecao?(ctx: ContextoProvedor, doc: DocumentoFiscal, correcao: string): Promise<{ ok: boolean; mensagem: string; urls?: { xml?: string; pdf?: string } }>;
  /** baixa um arquivo (XML/PDF) já existente no provedor — NUNCA emite */
  baixar(ctx: ContextoProvedor, url: string): Promise<Buffer>;
}
