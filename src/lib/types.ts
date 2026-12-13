export type ID = string;

export type Role = 'admin' | 'gerente' | 'vendedor' | 'tecnico';

export interface Usuario {
  id: ID;
  nome: string;
  pin: string;
  role: Role;
  comissaoVenda: number; // %
  comissaoServico: number; // %
  ativo: boolean;
}

export type TemaVisual = 'light' | 'dark' | 'system';

export interface DadosLoja {
  nome: string;
  razaoSocial: string;
  cnpj: string;
  ie: string;
  telefone: string;
  whatsapp: string;
  email: string;
  instagram: string;
  site: string;
  endereco: string;
  cidade: string;
  uf: string;
  cep: string;
  slogan: string;
}

export type ProvedorIA =
  | 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'groq' | 'deepseek' | 'mistral' | 'xai' | 'opencode' | 'together' | 'cerebras' | 'fireworks' | 'moonshot'
  | 'ollama' | 'lmstudio' | 'custom';

/** Modelos que a conta de um provedor oferece (lista atualizada sozinha de tempos em tempos). */
export interface CatalogoProvedor {
  modelos: string[];
  atualizadoEm: string;
  /** modelos que apareceram na última atualização (selo "novo") */
  novos?: string[];
}
export type ProtocoloIA = 'anthropic' | 'openai';

export interface IAConfig {
  ativo: boolean;
  provedor: ProvedorIA;
  protocolo: ProtocoloIA; // usado no provedor personalizado
  baseUrl: string;
  modelo: string;
  maxTokens: number;
  esforco: 'padrao' | 'low' | 'medium' | 'high';
  temperatura: number | null; // null = padrão do modelo
  permitirAcoes: boolean;
  confirmarAcoes: boolean;
  anonimizar: boolean;
  instrucoes: string;
  recursos: { assistente: boolean; diagnosticoOS: boolean; textos: boolean; insights: boolean };
  /** mensagens de voz no assistente (transcrição Whisper) */
  transcricao: TranscricaoConfig;
  /** modelos de cada conta conectada (buscados sozinhos) */
  catalogo?: Partial<Record<ProvedorIA, CatalogoProvedor>>;
  /** quando sair uma versão nova do mesmo modelo (ex.: GPT ou Claude novo), passar a usar sozinho */
  atualizarModelo?: boolean;
}

export type ProvedorTranscricao = 'groq' | 'openai' | 'custom';

export interface TranscricaoConfig {
  ativo: boolean;
  provedor: ProvedorTranscricao;
  baseUrl: string;
  modelo: string;
  /** enviar a mensagem assim que a transcrição terminar (sem precisar apertar Enter) */
  enviarAutomatico: boolean;
}

export type Alinhamento = 'esq' | 'centro' | 'dir';

/* ----------------------- Editor livre de impressão (modelos) ----------------------- */

export type DocModelo = 'etiqueta' | 'garantia' | 'os';
export type TipoElemento = 'texto' | 'codigoBarras' | 'qrcode' | 'logo' | 'senha' | 'linha' | 'caixa';

/** Um elemento posicionado livremente na folha (medidas em mm). */
export interface ElementoModelo {
  id: string;
  tipo: TipoElemento;
  /** nome na lista de camadas (ex.: "Nome do cliente") */
  nome: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** texto com informações automáticas entre chaves: "Serviço: {servico}" */
  texto?: string;
  fonte?: string;
  /** tamanho da letra em pt */
  tamanho?: number;
  negrito?: boolean;
  italico?: boolean;
  sublinhado?: boolean;
  alinhamento?: Alinhamento;
  vertical?: 'topo' | 'meio' | 'base';
  /** diminui a letra sozinho até caber na caixa */
  ajustar?: boolean;
  /** texto branco sobre fundo preto */
  invertido?: boolean;
  /** espessura da borda (0 = sem) */
  borda?: number;
  /** cantos arredondados (mm) */
  raio?: number;
  oculto?: boolean;
  /** código de barras: mostrar o número embaixo */
  mostrarNumero?: boolean;
}

export interface ModeloImpressao {
  larguraMm: number;
  alturaMm: number;
  elementos: ElementoModelo[];
  /** garantia/OS: usar este modelo na impressão em folha (A4) em vez dos blocos automáticos */
  ativo?: boolean;
  /** giro na impressão (graus, sentido horário); vazio = automático (vira se o papel estiver no outro sentido) */
  rotacao?: 0 | 90 | 180 | 270;
}

/** Documentos com layout editável no editor de impressão. */
export type DocEditavel = 'os' | 'garantia';

/** Um bloco do documento (cliente, aparelho, checklist…) como a loja organizou. */
export interface BlocoDoc {
  id: string;
  ativo: boolean;
  /** título impresso ('' = título padrão) */
  titulo: string;
  /** tamanho do bloco (1 = normal) */
  escala: number;
  negrito: boolean;
  alinhamento: Alinhamento;
  /** A4: ocupa a linha inteira ou metade (dois blocos lado a lado) */
  largura: 'inteira' | 'metade';
}

/** Termo de garantia de um tipo de serviço (troca de tela, bateria…). */
export interface TermoServico {
  id: ID;
  nome: string;
  /** palavras que identificam o serviço nas peças/serviços da OS, separadas por vírgula */
  palavras: string;
  /** prazo deste serviço (0 = prazo da OS) */
  dias: number;
  /** texto da garantia deste serviço (um parágrafo por linha) */
  termo: string;
  ativo: boolean;
}

export interface Settings {
  loja: DadosLoja;
  ia: IAConfig;
  logo: string; // dataURL
  corPrimaria: string; // #hex
  tema: TemaVisual;
  /** Efeitos visuais: automático escolhe o modo leve em computadores modestos. */
  efeitos?: ModoEfeitos;
  /** pop-up ao conectar impressora/celular (app desktop) */
  avisosDispositivos?: boolean;
  /** ordem e aparência dos blocos da OS e da garantia impressas */
  layouts: Record<DocEditavel, BlocoDoc[]>;
  /** ajustes da tela feitos pelo administrador (tamanho de textos, colunas, nomes, tamanho geral) */
  interface?: InterfaceConfig;
  /** modelos desenhados no editor livre (etiqueta sempre; garantia/OS em folha quando ativos) */
  modelos?: Partial<Record<DocModelo, ModeloImpressao>>;
  /** impressoras do computador já associadas automaticamente na primeira abertura */
  impressorasAutoConfiguradas?: boolean;
  garantia: {
    diasServico: number;
    diasAparelhoNovo: number;
    diasSeminovo: number;
    diasAcessorio: number;
    termosServico: string;
    termosVenda: string;
    /** termos específicos por tipo de serviço (tela, bateria…): só os dos serviços feitos vão para a garantia */
    porServico: TermoServico[];
    /** imprimir também as condições gerais junto com os termos específicos */
    condicoesGerais: boolean;
  };
  os: {
    termosEntrada: string;
    prazoPadraoDias: number;
    checklist: string[];
    imprimirSenha: boolean;
    vias: number;
  };
  pdv: {
    taxasCredito: number[]; // índice 0 = 1x ... índice 11 = 12x (%)
    taxaDebito: number;
    repassarJuros: boolean;
    parcelasSemJuros: number;
    parcelasMax: number;
    descontoMaxPct: number;
  };
  /** ajustes únicos já aplicados aos dados desta loja (ex.: 'gaveta-chip') */
  migracoes?: string[];
  /** estoque: margem de lucro usada para calcular o preço de venda a partir do custo */
  estoque: {
    margemPadraoPct: number;
  };
  mensagens: Record<MensagemTipo, string>;
  firmware: {
    autoDownload: boolean;
    modelosMonitorados: string[]; // identifiers ex: iPhone14,2
    ultimaVerificacao?: string;
  };
  ferramentas: {
    libimobiledevicePath: string;
    adbPath: string;
  };
  onboardingDone: boolean;
  licenca: { chave: string; instaladoEm: string };
}

export type MensagemTipo = 'osAberta' | 'osOrcamento' | 'osPronta' | 'osEntregue' | 'posVenda' | 'aniversario' | 'catalogo';

export type EtapaFunil = 'lead' | 'negociacao' | 'cliente' | 'recorrente' | 'vip' | 'inativo';

export interface Cliente {
  id: ID;
  nome: string;
  cpf: string;
  telefone: string;
  email: string;
  nascimento: string;
  endereco: string;
  cidade: string;
  observacoes: string;
  tags: string[];
  origem: string;
  etapa: EtapaFunil;
  criadoEm: string;
  interacoes: Interacao[];
  /** dados para nota fiscal (endereço separado em campos e inscrição estadual de empresa) */
  fiscal?: ClienteFiscal;
}

export interface EnderecoCompleto {
  logradouro: string;
  numero: string;
  complemento?: string;
  bairro: string;
  municipio: string;
  /** código IBGE do município (vem da busca do CEP) */
  codigoMunicipio?: string;
  uf: string;
  cep: string;
}

export interface ClienteFiscal {
  endereco?: EnderecoCompleto;
  /** só para empresa contribuinte do ICMS */
  inscricaoEstadual?: string;
}

/** Dados fiscais do produto — informados/confirmados pelo contador. */
export interface ProdutoFiscal {
  /** NCM com 8 números */
  ncm?: string;
  /** CEST com 7 números (quando houver substituição tributária) */
  cest?: string;
  /** origem da mercadoria: 0 nacional, 1/2 estrangeira… */
  origem?: string;
  /** unidade (UN, PC, KIT…) */
  unidade?: string;
  /** perfil fiscal específico (vazio = automático pela categoria) */
  perfilId?: string;
}

/** Compra de aparelho usado de pessoa física (com termo e, se a loja emitir, NF-e de entrada). */
export interface CompraUsado {
  id: ID;
  numero: number;
  data: string;
  clienteId?: ID;
  vendedor: { nome: string; cpf: string; rg?: string; telefone?: string; endereco?: EnderecoCompleto };
  produtoId: ID;
  descricao: string;
  imei?: string;
  valor: number;
  forma: FormaPagamento;
  obs?: string;
  usuarioId?: ID;
  status: 'concluida' | 'cancelada';
}

export interface Interacao {
  id: ID;
  data: string;
  tipo: 'nota' | 'whatsapp' | 'ligacao' | 'visita' | 'lembrete';
  texto: string;
  lembreteEm?: string;
  concluido?: boolean;
}

export type Categoria = 'aparelho' | 'acessorio' | 'peca' | 'servico';
export type Condicao = 'novo' | 'seminovo' | 'vitrine' | 'recondicionado';

export interface Produto {
  id: ID;
  sku: string;
  codigoBarras: string;
  nome: string;
  categoria: Categoria;
  marca: string;
  modelo: string;
  custo: number;
  preco: number;
  estoque: number;
  estoqueMin: number;
  localizacao: string;
  fornecedorId?: ID;
  condicao?: Condicao;
  armazenamento?: string;
  cor?: string;
  bateria?: number;
  imei?: string;
  imei2?: string;
  serial?: string;
  garantiaDias?: number;
  /** qualidade da peça (OLED, Incell, Diamond, Original…) */
  qualidade?: string;
  /** tipo da peça ou do acessório (tela, bateria, película, capinha…) — ver TIPOS_PECA em lib/pecas.ts */
  tipoPeca?: string;
  /** dados para nota fiscal */
  fiscal?: ProdutoFiscal;
  fotos: string[];
  descricao: string;
  noCatalogo: boolean;
  destaque: boolean;
  ativo: boolean;
  criadoEm: string;
}

export type TipoMovimento = 'entrada' | 'saida' | 'ajuste' | 'venda' | 'os' | 'troca' | 'devolucao' | 'compra';

export interface Movimento {
  id: ID;
  produtoId: ID;
  tipo: TipoMovimento;
  qtd: number; // positivo entra, negativo sai
  custoUnit?: number;
  data: string;
  ref?: string;
  obs?: string;
  usuarioId?: ID;
}

export interface Fornecedor {
  id: ID;
  nome: string;
  contato: string;
  telefone: string;
  cnpj: string;
  obs: string;
}

export type FormaPagamento = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'crediario' | 'troca';

export interface Pagamento {
  forma: FormaPagamento;
  valor: number;
  parcelas?: number;
  acrescimo?: number;
}

export interface ItemVenda {
  produtoId?: ID;
  descricao: string;
  qtd: number;
  preco: number;
  custo: number;
  imei?: string;
  garantiaDias: number;
}

export interface Venda {
  id: ID;
  numero: number;
  data: string;
  clienteId?: ID;
  vendedorId?: ID;
  itens: ItemVenda[];
  subtotal: number;
  desconto: number;
  acrescimo: number;
  total: number;
  pagamentos: Pagamento[];
  troca?: { descricao: string; imei: string; valor: number; produtoId?: ID };
  status: 'concluida' | 'cancelada';
  obs: string;
}

export type StatusOS =
  | 'aberta'
  | 'analise'
  | 'orcamento'
  | 'aprovada'
  | 'aguardando_peca'
  | 'em_reparo'
  | 'pronta'
  | 'entregue'
  | 'sem_reparo'
  | 'cancelada';

export type ModoEfeitos = 'auto' | 'completo' | 'leve';

export type ChecklistValor = 'ok' | 'defeito' | 'nt';

/** Como o aparelho chegou: define o que pôde ser testado e o texto da garantia. */
export type CondicaoEntrada = 'ligado' | 'desligado' | 'sem_teste';

export interface ItemOS {
  id: ID;
  tipo: 'servico' | 'peca';
  produtoId?: ID;
  descricao: string;
  qtd: number;
  preco: number;
  custo: number;
  /** qualidade da peça usada (OLED, Incell, Diamond…) — sai na etiqueta, OS e garantia */
  qualidade?: string;
  /** quantidade desta peça já baixada do estoque (a baixa acontece quando a OS fica pronta ou é entregue) */
  baixado?: number;
}

export interface AparelhoOS {
  tipo: 'celular' | 'tablet' | 'notebook' | 'relogio' | 'console' | 'outro';
  marca: string;
  modelo: string;
  cor: string;
  imei: string;
  serial: string;
  senhaTipo: 'nenhuma' | 'pin' | 'padrao' | 'texto';
  senha: string;
  padrao: number[];
  acessorios: string;
  estado: string;
}

export interface OS {
  id: ID;
  numero: number;
  criadaEm: string;
  atualizadaEm: string;
  clienteId: ID;
  tecnicoId?: ID;
  atendenteId?: ID;
  aparelho: AparelhoOS;
  checklist: Record<string, ChecklistValor>;
  /** Condição na entrada (ausente = ligado e testado). */
  entrada?: CondicaoEntrada;
  /** Motivo quando não foi possível testar (ex.: tela sem imagem, molhado, sem senha). */
  entradaObs?: string;
  defeito: string;
  laudo: string;
  observacoes: string;
  itens: ItemOS[];
  desconto: number;
  status: StatusOS;
  prioridade: 'normal' | 'urgente';
  /** previsão de saída: "AAAA-MM-DDTHH:mm" (ou só "AAAA-MM-DD" nas OS antigas) */
  previsao: string;
  garantiaDias: number;
  pagamentos: Pagamento[];
  sinal: number;
  historico: { data: string; status: StatusOS; texto: string; usuarioId?: ID }[];
  entregueEm?: string;
  fotos: string[];
  estoqueBaixado?: boolean;
}

export interface Lancamento {
  id: ID;
  tipo: 'receita' | 'despesa';
  descricao: string;
  categoria: string;
  valor: number;
  data: string;
  vencimento: string;
  pago: boolean;
  forma?: FormaPagamento;
  ref?: string;
}

export interface Caixa {
  id: ID;
  abertoEm: string;
  fechadoEm?: string;
  valorAbertura: number;
  valorFechamento?: number;
  usuarioId?: ID;
  movimentos: { id: ID; tipo: 'sangria' | 'suprimento'; valor: number; motivo: string; data: string }[];
}

export type DocTipo = 'os' | 'etiqueta' | 'garantia' | 'cupom' | 'recibo' | 'etiquetaProduto' | 'catalogo';

export type TipoImpressora = 'a4' | 'termica80' | 'termica58' | 'etiqueta';

export interface Impressora {
  id: ID;
  apelido: string;
  deviceName: string; // nome no sistema operacional ('' = diálogo do sistema)
  tipo: TipoImpressora;
  larguraMm: number;
  alturaMm: number;
  margemMm: number;
  documentos: DocTipo[];
  copias: number;
  silenciosa: boolean;
  ativa: boolean;
}

export interface KBEntry {
  id: ID;
  categoria: 'restauracao' | 'panic' | 'android' | 'sintoma';
  codigo: string;
  titulo: string;
  plataforma: 'ios' | 'android' | 'todos';
  descricao: string;
  causas: string[];
  solucoes: string[];
  gravidade: 'baixa' | 'media' | 'alta';
  tags: string[];
  custom?: boolean;
}

/** Item da lista de pedidos (peças e acessórios para comprar do fornecedor). */
export interface PedidoPeca {
  id: ID;
  /** os = gerado sozinho por uma OS sem a peça no estoque; manual = acrescentado pela loja */
  origem: 'os' | 'manual';
  osId?: ID;
  itemId?: ID;
  osNumero?: number;
  produtoId?: ID;
  descricao: string;
  tipoPeca?: string;
  qualidade?: string;
  /** aparelho em que a peça vai (ex.: iPhone 11) */
  modelo?: string;
  qtd: number;
  /** falta = falta pedir · pedido = já pedido ao fornecedor · recebido = chegou e entrou no estoque */
  status: 'falta' | 'pedido' | 'recebido';
  fornecedorId?: ID;
  criadoEm: string;
  pedidoEm?: string;
  recebidoEm?: string;
}

export interface DB {
  settings: Settings;
  usuarios: Usuario[];
  clientes: Cliente[];
  produtos: Produto[];
  movimentos: Movimento[];
  fornecedores: Fornecedor[];
  vendas: Venda[];
  ordens: OS[];
  lancamentos: Lancamento[];
  caixas: Caixa[];
  impressoras: Impressora[];
  kbCustom: KBEntry[];
  compras: CompraUsado[];
  pedidos: PedidoPeca[];
  seq: { os: number; venda: number; sku: number; compra: number };
}

/* ------------------------- Ajuste da tela (administrador) ------------------------- */

export interface AjusteUI {
  /** tamanho da letra em px */
  tamanho?: number;
  negrito?: boolean;
  /** largura em px (colunas de tabelas) */
  largura?: number;
}

export interface InterfaceConfig {
  /** tamanho geral do programa (1 = 100%) */
  escala?: number;
  /** largura do menu lateral em px */
  menuLargura?: number;
  /** chave = seletor CSS dos itens iguais (gerado ao clicar no modo de ajuste) */
  ajustes?: Record<string, AjusteUI>;
  /** nomes trocados: menu:/clientes, aba:/impressoras:etiqueta, titulo:/clientes… */
  nomes?: Record<string, string>;
}
