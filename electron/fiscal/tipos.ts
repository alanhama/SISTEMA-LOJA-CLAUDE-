/**
 * Módulo fiscal — tipos compartilhados entre o processo principal (que guarda credenciais, emite e consulta) e a
 * interface (que só mostra e pede ações). Arquivo sem dependências: pode ser importado com `import type` pela tela.
 *
 * Regras de projeto:
 *  - Cada empresa (CNPJ) tem configuração, credenciais, numeração e histórico próprios (isolamento por empresaId).
 *  - Nada aqui decide tributação sozinho: CFOP, CST/CSOSN, NCM e alíquotas vêm de perfis configurados e
 *    confirmados pelo contador da loja; sem eles a emissão fica bloqueada com a explicação do que falta.
 *  - "Autorizado" só existe depois da resposta de autorização do provedor/SEFAZ/prefeitura.
 */

export type Ambiente = 'homologacao' | 'producao';

/** nfe = NF-e modelo 55 · nfce = NFC-e modelo 65 · nfse = NFS-e (padrão nacional ou municipal, conforme o provedor). */
export type ModeloDoc = 'nfe' | 'nfce' | 'nfse';

/** Para que serve a nota (define natureza da operação, CFOP e validações). */
export type Operacao =
  | 'venda' // venda de mercadoria (aparelhos, acessórios, peças)
  | 'pecas_os' // peças empregadas no conserto (sujeitas ao ICMS)
  | 'servico_os' // mão de obra do conserto (ISS)
  | 'compra_usado_pf' // entrada de aparelho usado comprado de pessoa física
  | 'devolucao_venda'; // cliente devolveu mercadoria de uma venda com nota autorizada

export type RegimeTributario = 'mei' | 'simples' | 'simples_excesso' | 'normal';

export type StatusFiscal =
  | 'processando' // enviada ao provedor, aguardando autorização
  | 'verificando' // resultado do envio desconhecido (queda/tempo esgotado): consultar antes de qualquer reenvio
  | 'autorizado'
  | 'rejeitado' // recusada pela SEFAZ/prefeitura/provedor: pode ser corrigida e enviada de novo (nova tentativa)
  | 'denegado' // uso denegado: não pode ser reaproveitada
  | 'cancelamento_pendente'
  | 'cancelado'
  | 'erro'; // falha antes de chegar à SEFAZ (configuração/credencial): nada foi emitido

export const STATUS_ATIVOS: StatusFiscal[] = ['processando', 'verificando', 'autorizado', 'cancelamento_pendente'];

export interface EnderecoFiscal {
  logradouro: string;
  numero: string;
  complemento?: string;
  bairro: string;
  municipio: string;
  /** código IBGE do município (7 dígitos) */
  codigoMunicipio?: string;
  uf: string;
  cep: string;
}

/** Tratamento tributário de um tipo de operação/mercadoria — preenchido e confirmado pelo contador. */
export interface PerfilFiscal {
  id: string;
  nome: string;
  operacao: Operacao;
  /** categorias de produto às quais o perfil se aplica (aparelho, acessorio, peca); vazio = todas */
  categorias: string[];
  /** só para aparelhos usados/seminovos */
  somenteUsados?: boolean;
  naturezaOperacao: string;
  cfopDentroEstado: string;
  cfopForaEstado?: string;
  /** CSOSN (Simples Nacional/MEI) ou CST do ICMS (regime normal) */
  icmsSituacao: string;
  /** alíquota de ICMS (%) — só regime normal, quando aplicável */
  icmsAliquota?: number;
  pisSituacao: string;
  cofinsSituacao: string;
  informacoesAdicionais?: string;
  confirmadoContador: boolean;
  confirmadoEm?: string;
  confirmadoPor?: string;
}

export interface ConfigServico {
  /** item da lista de serviços da LC 116/2003 (ex.: o contador informa "14.01") */
  itemListaServico: string;
  /** código de tributação nacional (NFS-e Nacional), quando exigido */
  codigoTributacaoNacional?: string;
  /** código de tributação do município, quando exigido */
  codigoTributarioMunicipio?: string;
  /** alíquota do ISS (%) definida pelo município */
  aliquotaIss?: number;
  issRetido: boolean;
  confirmadoContador: boolean;
  confirmadoEm?: string;
}

export interface ConfigDocumento {
  habilitado: boolean;
  serie: string;
}

export interface EmpresaFiscal {
  /** CNPJ só com números — também é o identificador da empresa no módulo fiscal */
  id: string;
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  inscricaoEstadual: string;
  inscricaoMunicipal: string;
  cnae?: string;
  endereco: EnderecoFiscal;
  telefone?: string;
  email?: string;
  regime: RegimeTributario | '';
  /** dados públicos da consulta do CNPJ (Receita Federal, via serviço público) */
  consultaCnpj?: { em: string; fonte: string; situacao: string; simples?: boolean | null; mei?: boolean | null };
  provedor: 'focusnfe';
  ambiente: Ambiente;
  /** só indica se existe credencial guardada no cofre — o valor nunca sai do processo principal */
  credenciais: Record<Ambiente, boolean>;
  credencialValidada: Partial<Record<Ambiente, string>>;
  certificado: { situacao: 'pendente' | 'enviado' | 'confirmado'; validoAte?: string; confirmadoEm?: string; observacao?: string };
  nfe: ConfigDocumento;
  nfce: ConfigDocumento & { cscInformado: boolean };
  nfse: ConfigDocumento & {
    padrao: 'nacional' | 'municipal';
    /** próximo número da DPS (NFS-e Nacional) por ambiente — o emissor exige série e número da DPS */
    proximoNumero?: Partial<Record<Ambiente, number>>;
  };
  servico: ConfigServico;
  perfis: PerfilFiscal[];
  /** primeira autorização real em homologação por modelo (pré-requisito para liberar produção) */
  homologacaoOk: Partial<Record<ModeloDoc, string>>;
  producaoLiberada?: { em: string; por: string };
  criadoEm: string;
  atualizadoEm: string;
}

export interface ItemNota {
  numero: number;
  /** chave do item na origem (para não cobrar o mesmo item duas vezes) */
  origemItem: string;
  codigo: string;
  descricao: string;
  ncm: string;
  cest?: string;
  cfop: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorBruto: number;
  desconto: number;
  origemMercadoria: string;
  icmsSituacao: string;
  icmsAliquota?: number;
  pisSituacao: string;
  cofinsSituacao: string;
  informacoesAdicionais?: string;
}

export interface Pessoa {
  nome: string;
  cpf?: string;
  cnpj?: string;
  inscricaoEstadual?: string;
  email?: string;
  telefone?: string;
  endereco?: EnderecoFiscal;
}

export interface PagamentoNota {
  /** código do meio de pagamento do leiaute (01 dinheiro, 03 crédito, 04 débito, 05 crédito loja, 17 PIX, 99 outros, 90 sem pagamento) */
  forma: string;
  valor: number;
  descricao?: string;
}

/** Nota de mercadoria (NF-e/NFC-e) já validada, no formato neutro — o provedor converte para a API dele. */
export interface NotaMercadoria {
  modelo: 'nfe' | 'nfce';
  operacao: Operacao;
  naturezaOperacao: string;
  /** 0 entrada · 1 saída */
  tipoDocumento: 0 | 1;
  /** 1 normal · 4 devolução */
  finalidade: 1 | 4;
  consumidorFinal: boolean;
  /** 1 presencial · 9 outros (ex.: compra de pessoa física) */
  presenca: 1 | 9;
  /** 1 interna · 2 interestadual */
  localDestino: 1 | 2;
  dataEmissao: string;
  destinatario?: Pessoa;
  itens: ItemNota[];
  pagamentos: PagamentoNota[];
  valorTotal: number;
  informacoesAdicionais?: string;
  chavesReferenciadas?: string[];
}

export interface NotaServico {
  modelo: 'nfse';
  operacao: 'servico_os';
  dataEmissao: string;
  tomador?: Pessoa;
  discriminacao: string;
  valorServicos: number;
  desconto: number;
  itemListaServico: string;
  codigoTributacaoNacional?: string;
  codigoTributarioMunicipio?: string;
  aliquotaIss?: number;
  issRetido: boolean;
  codigoMunicipioPrestacao?: string;
  origemItens: string[];
}

export type NotaPreparada = NotaMercadoria | NotaServico;

export interface EventoFiscal {
  em: string;
  tipo: 'envio' | 'consulta' | 'autorizacao' | 'rejeicao' | 'erro' | 'cancelamento' | 'carta_correcao' | 'impressao' | 'download' | 'verificacao';
  descricao: string;
  /** resposta resumida do provedor (sem segredos) */
  detalhe?: unknown;
}

export interface Origem {
  tipo: 'venda' | 'os' | 'compra' | 'devolucao';
  id: string;
  numero: number;
}

export interface DocumentoFiscal {
  id: string;
  empresaId: string;
  modelo: ModeloDoc;
  operacao: Operacao;
  ambiente: Ambiente;
  /** referência única no provedor (idempotência: reenviar a mesma referência nunca cria outra nota) */
  ref: string;
  tentativa: number;
  origem: Origem;
  origemItens: string[];
  status: StatusFiscal;
  statusProvedor?: string;
  mensagem?: string;
  numero?: string;
  serie?: string;
  chave?: string;
  protocolo?: string;
  codigoVerificacao?: string;
  valorTotal: number;
  destinatario?: { nome: string; documento?: string };
  criadoEm: string;
  autorizadoEm?: string;
  canceladoEm?: string;
  /** arquivos guardados no computador (XML autorizado, PDF) — reimpressão usa estes, sem emitir de novo */
  arquivos: { xml?: string; pdf?: string; xmlCancelamento?: string; html?: string };
  /** endereços dos documentos no provedor (para baixar de novo, se o arquivo local sumir) */
  urls: { xml?: string; pdf?: string; xmlCancelamento?: string };
  /** série e número da DPS (NFS-e Nacional), mantidos no reenvio da mesma referência */
  dps?: { serie: string; numero: number };
  /** a nota que esta substituiu (correção de nota rejeitada) */
  corrigeDocId?: string;
  /** chave da nota de venda devolvida (NF-e de devolução) */
  referencia?: string;
  nota: NotaPreparada;
  eventos: EventoFiscal[];
  usuario: string;
}

export interface Auditoria {
  em: string;
  empresaId: string;
  usuario: string;
  acao: string;
  docId?: string;
  detalhe?: string;
}

export interface BancoFiscal {
  versao: number;
  empresaAtiva?: string;
  empresas: Record<string, EmpresaFiscal>;
  documentos: DocumentoFiscal[];
  auditoria: Auditoria[];
}

export interface ItemProntidao {
  id: string;
  titulo: string;
  ok: boolean;
  /** o que falta, em linguagem simples */
  detalhe: string;
  /** quem resolve: a loja no app, o contador, ou um portal oficial */
  quem: 'loja' | 'contador' | 'portal' | 'provedor';
  /** obrigatório para emitir em homologação / produção */
  bloqueia: Ambiente[];
}

export interface Pendencia {
  campo: string;
  mensagem: string;
  quem: 'loja' | 'contador' | 'operador';
}

/** Usuário que pediu a ação (perfil do app: só admin/gerente configuram e cancelam). */
export interface UsuarioAcao {
  id: string;
  nome: string;
  role: 'admin' | 'gerente' | 'vendedor' | 'tecnico';
}
