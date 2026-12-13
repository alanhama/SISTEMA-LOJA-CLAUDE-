import type { DB, Impressora, Settings, StatusOS } from './types';
import { nowISO } from './format';
import { termosServicoPadrao } from './garantiaServicos';
import { layoutPadrao } from '../print/blocos';

export const CHECKLIST_PADRAO = [
  'Liga',
  'Tela / Display',
  'Touch',
  'Câmera traseira',
  'Câmera frontal',
  'Face ID / Biometria',
  'Alto-falante',
  'Auricular',
  'Microfone',
  'Botões',
  'Conector de carga',
  'Carregamento sem fio',
  'Wi-Fi / Bluetooth',
  'Sinal / Chip',
  'Gaveta de chip',
  'Sensor de proximidade',
  'Vibração',
  'Tampa traseira',
  'Carcaça / Aro',
];

export const defaultSettings = (): Settings => ({
  loja: {
    nome: 'Minha Loja de Celulares',
    razaoSocial: '',
    cnpj: '',
    ie: '',
    telefone: '',
    whatsapp: '',
    email: '',
    instagram: '',
    site: '',
    endereco: '',
    cidade: '',
    uf: '',
    cep: '',
    slogan: 'Assistência técnica especializada e venda de smartphones',
  },
  logo: '',
  corPrimaria: '#0071e3',
  ia: {
    ativo: false,
    provedor: 'anthropic',
    protocolo: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    modelo: 'claude-opus-5-5',
    maxTokens: 16000,
    esforco: 'medium',
    temperatura: null,
    permitirAcoes: true,
    confirmarAcoes: true,
    anonimizar: false,
    instrucoes: '',
    recursos: { assistente: true, diagnosticoOS: true, textos: true, insights: true },
    transcricao: { ativo: true, provedor: 'groq', baseUrl: 'https://api.groq.com/openai/v1', modelo: 'whisper-large-v3-turbo', enviarAutomatico: false },
  },
  tema: 'light',
  layouts: { os: layoutPadrao('os'), garantia: layoutPadrao('garantia') },
  garantia: {
    diasServico: 90,
    diasAparelhoNovo: 365,
    diasSeminovo: 90,
    diasAcessorio: 90,
    termosServico: [
      'A garantia cobre exclusivamente o serviço executado e as peças substituídas descritas nesta ordem de serviço.',
      'A garantia será anulada em caso de: queda, pancada, contato com líquidos/umidade, oxidação, tela trincada após a entrega, violação do lacre de garantia, intervenção de terceiros ou uso de carregadores não homologados.',
      'Não cobrimos defeitos não relacionados ao serviço executado, nem perda de dados. Recomendamos backup antes de qualquer reparo.',
      'Para acionar a garantia é obrigatória a apresentação deste termo ou do número da ordem de serviço.',
      'Prazo de garantia legal conforme o Código de Defesa do Consumidor (Art. 26, II — 90 dias para serviços e produtos duráveis).',
    ].join('\n'),
    termosVenda: [
      'Aparelho testado e aprovado em todas as funções no ato da compra, conforme checklist.',
      'A garantia cobre defeitos de funcionamento. Não cobre danos físicos, quedas, contato com líquidos, tela/vidro quebrado, mau uso, desbloqueios ou atualizações não oficiais.',
      'Aparelhos novos possuem garantia do fabricante. Aparelhos seminovos possuem garantia da loja pelo prazo indicado.',
      'Em caso de defeito, o aparelho será avaliado pela assistência técnica da loja, que poderá reparar ou substituir.',
      'Guarde este termo. Ele é indispensável para acionamento da garantia.',
    ].join('\n'),
    porServico: termosServicoPadrao(),
    condicoesGerais: true,
  },
  os: {
    termosEntrada: [
      'Autorizo a realização da análise técnica do aparelho descrito acima.',
      'Aparelhos não retirados em até 90 dias após a comunicação de conclusão/orçamento poderão ser descartados ou vendidos para custear despesas (Lei 2.032/1962 e Art. 1.275 do Código Civil).',
      'A loja não se responsabiliza por chips, cartões de memória, capas e películas não descritos nesta OS, nem por perda de dados.',
      'Aparelhos com oxidação ou danos estruturais podem apresentar novos defeitos durante o reparo, sem responsabilidade da loja.',
      'O orçamento só será executado após aprovação do cliente.',
    ].join('\n'),
    prazoPadraoDias: 3,
    checklist: CHECKLIST_PADRAO,
    imprimirSenha: false,
    vias: 2,
  },
  estoque: { margemPadraoPct: 100 },
  pdv: {
    taxasCredito: [3.15, 5.39, 6.12, 6.85, 7.57, 8.28, 8.99, 9.69, 10.38, 11.06, 11.74, 12.4],
    taxaDebito: 1.37,
    repassarJuros: true,
    parcelasSemJuros: 1,
    parcelasMax: 12,
    descontoMaxPct: 10,
  },
  mensagens: {
    osAberta:
      'Olá {cliente}! 👋 Recebemos seu {aparelho} na {loja}. Sua ordem de serviço é a nº {os}. Assim que concluirmos a análise entraremos em contato com o orçamento.',
    osOrcamento:
      'Olá {cliente}! O orçamento do seu {aparelho} (OS {os}) ficou em {valor}. Serviço: {servicos}. Podemos prosseguir com o reparo? ✅',
    osPronta:
      'Boa notícia, {cliente}! 🎉 Seu {aparelho} (OS {os}) está pronto para retirada. Valor: {valor}. Horário de atendimento: seg a sáb. {loja}',
    osEntregue:
      'Obrigado pela confiança, {cliente}! Seu serviço tem garantia de {garantia} dias. Qualquer dúvida, estamos à disposição. ⭐ Avalie a gente!',
    posVenda:
      'Olá {cliente}! Tudo certo com seu novo aparelho? 📱 Lembre-se: película e capinha prolongam a vida útil. Precisando, conte com a {loja}!',
    aniversario: 'Feliz aniversário, {cliente}! 🎂 A {loja} preparou um desconto especial para você nesta semana. Venha nos visitar!',
    catalogo: '📱 *{produto}*\n{detalhes}\n💰 À vista: *{preco}*\n💳 ou {parcelado}\n\n{loja}',
  },
  firmware: { autoDownload: false, modelosMonitorados: [] },
  ferramentas: { libimobiledevicePath: '', adbPath: '' },
  onboardingDone: false,
  licenca: { chave: '', instaladoEm: nowISO() },
});

/** Três impressoras: etiqueta (adesivo do aparelho), ordem de serviço e garantia. */
export const defaultPrinters = (): Impressora[] => [
  {
    id: 'imp-etiqueta',
    apelido: 'Etiquetas — adesivo do aparelho',
    deviceName: '',
    tipo: 'etiqueta',
    larguraMm: 40, // Elgin L42 Pro Full com etiqueta 40×60 (a etiqueta deitada gira sozinha)
    alturaMm: 60,
    margemMm: 1.5,
    documentos: ['etiqueta', 'etiquetaProduto'],
    copias: 1,
    silenciosa: false,
    ativa: true,
  },
  {
    id: 'imp-os',
    apelido: 'Ordem de serviço — térmica 80mm',
    deviceName: '',
    tipo: 'termica80',
    larguraMm: 80,
    alturaMm: 0,
    margemMm: 3,
    documentos: ['os', 'cupom'],
    copias: 1,
    silenciosa: false,
    ativa: true,
  },
  {
    id: 'imp-garantia',
    apelido: 'Garantia — A4 alta qualidade',
    deviceName: '',
    tipo: 'a4',
    larguraMm: 210,
    alturaMm: 297,
    margemMm: 10,
    documentos: ['garantia', 'recibo'],
    copias: 1,
    silenciosa: false,
    ativa: true,
  },
];

export const emptyDB = (): DB => ({
  settings: defaultSettings(),
  usuarios: [],
  clientes: [],
  produtos: [],
  movimentos: [],
  fornecedores: [],
  vendas: [],
  ordens: [],
  lancamentos: [],
  caixas: [],
  impressoras: defaultPrinters(),
  kbCustom: [],
  compras: [],
  pedidos: [],
  seq: { os: 1000, venda: 1, sku: 1, compra: 1 },
});

export const STATUS_OS: Record<StatusOS, { label: string; cor: string; dot: string }> = {
  aberta: { label: 'Aberta', cor: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300', dot: 'bg-sky-500' },
  analise: { label: 'Em análise', cor: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300', dot: 'bg-indigo-500' },
  orcamento: { label: 'Aguardando aprovação', cor: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', dot: 'bg-amber-500' },
  aprovada: { label: 'Aprovada', cor: 'bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300', dot: 'bg-teal-500' },
  aguardando_peca: { label: 'Aguardando peça', cor: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300', dot: 'bg-orange-500' },
  em_reparo: { label: 'Em reparo', cor: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300', dot: 'bg-violet-500' },
  pronta: { label: 'Pronta', cor: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', dot: 'bg-emerald-500' },
  entregue: { label: 'Entregue', cor: 'bg-slate-200 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300', dot: 'bg-slate-500' },
  sem_reparo: { label: 'Sem reparo', cor: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', dot: 'bg-rose-500' },
  cancelada: { label: 'Cancelada', cor: 'bg-zinc-200 text-zinc-600 dark:bg-zinc-500/20 dark:text-zinc-400', dot: 'bg-zinc-400' },
};

export const STATUS_FLUXO: StatusOS[] = ['aberta', 'analise', 'orcamento', 'aprovada', 'aguardando_peca', 'em_reparo', 'pronta', 'entregue'];

export const FORMAS_PAGAMENTO = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  debito: 'Cartão de débito',
  credito: 'Cartão de crédito',
  crediario: 'Crediário / Fiado',
  troca: 'Aparelho na troca',
} as const;

export const ROLES = {
  admin: 'Administrador',
  gerente: 'Gerente',
  vendedor: 'Vendedor',
  tecnico: 'Técnico',
} as const;

export const ETAPAS_FUNIL = {
  lead: { label: 'Lead / Interessado', cor: 'bg-sky-500' },
  negociacao: { label: 'Em negociação', cor: 'bg-amber-500' },
  cliente: { label: 'Cliente', cor: 'bg-emerald-500' },
  recorrente: { label: 'Recorrente', cor: 'bg-violet-500' },
  vip: { label: 'VIP', cor: 'bg-fuchsia-500' },
  inativo: { label: 'Inativo', cor: 'bg-zinc-400' },
} as const;

export const MARCAS = ['Apple', 'Samsung', 'Motorola', 'Xiaomi', 'Realme', 'LG', 'Asus', 'Nokia', 'Infinix', 'Google', 'OnePlus', 'Huawei', 'Positivo', 'Multilaser', 'Outra'];

export const MODELOS_SUGERIDOS: Record<string, string[]> = {
  Apple: [
    'iPhone 17 Pro Max', 'iPhone 17 Pro', 'iPhone Air', 'iPhone 17', 'iPhone 16e',
    'iPhone 16 Pro Max', 'iPhone 16 Pro', 'iPhone 16 Plus', 'iPhone 16',
    'iPhone 15 Pro Max', 'iPhone 15 Pro', 'iPhone 15 Plus', 'iPhone 15',
    'iPhone 14 Pro Max', 'iPhone 14 Pro', 'iPhone 14 Plus', 'iPhone 14',
    'iPhone 13 Pro Max', 'iPhone 13 Pro', 'iPhone 13', 'iPhone 13 mini',
    'iPhone 12 Pro Max', 'iPhone 12 Pro', 'iPhone 12', 'iPhone 12 mini',
    'iPhone 11 Pro Max', 'iPhone 11 Pro', 'iPhone 11', 'iPhone SE (3ª geração)', 'iPhone SE (2ª geração)',
    'iPhone XS Max', 'iPhone XS', 'iPhone XR', 'iPhone X', 'iPhone 8 Plus', 'iPhone 8', 'iPhone 7 Plus', 'iPhone 7',
    'iPad', 'iPad Air', 'iPad Pro', 'iPad mini', 'Apple Watch',
  ],
  Samsung: [
    'Galaxy S25 Ultra', 'Galaxy S25+', 'Galaxy S25', 'Galaxy S24 Ultra', 'Galaxy S24 FE', 'Galaxy S24', 'Galaxy S23 Ultra', 'Galaxy S23 FE', 'Galaxy S23',
    'Galaxy Z Fold6', 'Galaxy Z Flip6', 'Galaxy A56', 'Galaxy A55', 'Galaxy A36', 'Galaxy A35', 'Galaxy A26', 'Galaxy A25', 'Galaxy A16', 'Galaxy A15', 'Galaxy A06', 'Galaxy A05s',
    'Galaxy M55', 'Galaxy M35', 'Galaxy M15',
  ],
  Motorola: ['Edge 50 Ultra', 'Edge 50 Pro', 'Edge 50 Fusion', 'Edge 40 Neo', 'Moto G85', 'Moto G75', 'Moto G55', 'Moto G54', 'Moto G35', 'Moto G34', 'Moto G24', 'Moto G15', 'Moto G05', 'Razr 50'],
  Xiaomi: ['Xiaomi 14T Pro', 'Xiaomi 14T', 'Redmi Note 14 Pro+', 'Redmi Note 14 Pro', 'Redmi Note 14', 'Redmi Note 13 Pro', 'Redmi Note 13', 'Redmi 14C', 'Redmi 13C', 'Poco X7 Pro', 'Poco X6 Pro', 'Poco F6', 'Poco M6 Pro', 'Poco C75'],
  Realme: ['Realme 13 Pro+', 'Realme 12', 'Realme C75', 'Realme C67', 'Realme Note 60'],
};

/** Identificadores Apple (ProductType) -> nome comercial. Usado offline. */
export const APPLE_IDENTIFIERS: Record<string, string> = {
  'iPhone8,1': 'iPhone 6s', 'iPhone8,2': 'iPhone 6s Plus', 'iPhone8,4': 'iPhone SE (1ª geração)',
  'iPhone9,1': 'iPhone 7', 'iPhone9,3': 'iPhone 7', 'iPhone9,2': 'iPhone 7 Plus', 'iPhone9,4': 'iPhone 7 Plus',
  'iPhone10,1': 'iPhone 8', 'iPhone10,4': 'iPhone 8', 'iPhone10,2': 'iPhone 8 Plus', 'iPhone10,5': 'iPhone 8 Plus',
  'iPhone10,3': 'iPhone X', 'iPhone10,6': 'iPhone X',
  'iPhone11,2': 'iPhone XS', 'iPhone11,4': 'iPhone XS Max', 'iPhone11,6': 'iPhone XS Max', 'iPhone11,8': 'iPhone XR',
  'iPhone12,1': 'iPhone 11', 'iPhone12,3': 'iPhone 11 Pro', 'iPhone12,5': 'iPhone 11 Pro Max', 'iPhone12,8': 'iPhone SE (2ª geração)',
  'iPhone13,1': 'iPhone 12 mini', 'iPhone13,2': 'iPhone 12', 'iPhone13,3': 'iPhone 12 Pro', 'iPhone13,4': 'iPhone 12 Pro Max',
  'iPhone14,4': 'iPhone 13 mini', 'iPhone14,5': 'iPhone 13', 'iPhone14,2': 'iPhone 13 Pro', 'iPhone14,3': 'iPhone 13 Pro Max', 'iPhone14,6': 'iPhone SE (3ª geração)',
  'iPhone14,7': 'iPhone 14', 'iPhone14,8': 'iPhone 14 Plus', 'iPhone15,2': 'iPhone 14 Pro', 'iPhone15,3': 'iPhone 14 Pro Max',
  'iPhone15,4': 'iPhone 15', 'iPhone15,5': 'iPhone 15 Plus', 'iPhone16,1': 'iPhone 15 Pro', 'iPhone16,2': 'iPhone 15 Pro Max',
  'iPhone17,3': 'iPhone 16', 'iPhone17,4': 'iPhone 16 Plus', 'iPhone17,1': 'iPhone 16 Pro', 'iPhone17,2': 'iPhone 16 Pro Max', 'iPhone17,5': 'iPhone 16e',
  'iPhone18,3': 'iPhone 17', 'iPhone18,4': 'iPhone Air', 'iPhone18,1': 'iPhone 17 Pro', 'iPhone18,2': 'iPhone 17 Pro Max',
};

export const appleName = (id: string) => APPLE_IDENTIFIERS[id] || id;
