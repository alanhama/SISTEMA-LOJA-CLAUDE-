import type { ProtocoloIA, ProvedorIA } from '../lib/types';

export interface ProvedorInfo {
  id: ProvedorIA;
  nome: string;
  descricao: string;
  protocolo: ProtocoloIA;
  baseUrl: string;
  precisaChave: boolean;
  chaveUrl?: string;
  /** Modelos sugeridos (a lista completa vem do botão "Buscar modelos"). */
  sugestoes: string[];
  modeloPadrao: string;
  cor: string;
  local?: boolean;
  /** "Entrar com a conta": login no site do provedor que devolve a chave sozinho (OAuth oficial). */
  login?: 'openrouter';
  /** formato da chave (reconhece a chave copiada para colar com um clique) */
  formatoChave?: RegExp;
  /** onde a conta mostra uso e limite no site do provedor */
  usoUrl?: string;
}

export const PROVEDORES: ProvedorInfo[] = [
  {
    id: 'anthropic',
    nome: 'Anthropic Claude',
    descricao: 'Recomendado: melhor no uso de ferramentas e em português.',
    protocolo: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    precisaChave: true,
    chaveUrl: 'https://console.anthropic.com/settings/keys',
    usoUrl: 'https://console.anthropic.com/settings/limits',
    formatoChave: /^sk-ant-[A-Za-z0-9_-]{20,}$/,
    sugestoes: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-1'],
    modeloPadrao: 'claude-opus-5-5',
    cor: '#d97757',
  },
  { id: 'openai', nome: 'OpenAI (ChatGPT)', descricao: 'Modelos GPT pela API oficial.', protocolo: 'openai', baseUrl: 'https://api.openai.com/v1', precisaChave: true, chaveUrl: 'https://platform.openai.com/api-keys', usoUrl: 'https://platform.openai.com/usage', formatoChave: /^sk-(?!ant-|or-)(proj-|svcacct-)?[A-Za-z0-9_-]{20,}$/, sugestoes: [], modeloPadrao: '', cor: '#10a37f' },
  { id: 'gemini', nome: 'Google Gemini', descricao: 'Google AI Studio (tem uso grátis).', protocolo: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', precisaChave: true, chaveUrl: 'https://aistudio.google.com/apikey', usoUrl: 'https://aistudio.google.com/usage', formatoChave: /^AIza[0-9A-Za-z_-]{30,}$/, sugestoes: [], modeloPadrao: '', cor: '#4285f4' },
  { id: 'openrouter', nome: 'OpenRouter', descricao: 'Entre com a conta e use GPT, Claude, Gemini, Grok e centenas de outros.', protocolo: 'openai', baseUrl: 'https://openrouter.ai/api/v1', precisaChave: true, chaveUrl: 'https://openrouter.ai/keys', usoUrl: 'https://openrouter.ai/activity', login: 'openrouter', formatoChave: /^sk-or-[A-Za-z0-9_-]{20,}$/, sugestoes: [], modeloPadrao: '', cor: '#6467f2' },
  { id: 'xai', nome: 'xAI Grok', descricao: 'Modelos Grok da xAI.', protocolo: 'openai', baseUrl: 'https://api.x.ai/v1', precisaChave: true, chaveUrl: 'https://console.x.ai', usoUrl: 'https://console.x.ai', formatoChave: /^xai-[A-Za-z0-9]{20,}$/, sugestoes: [], modeloPadrao: '', cor: '#111111' },
  { id: 'opencode', nome: 'OpenCode Zen', descricao: 'Modelos escolhidos pela equipe do OpenCode, numa única chave.', protocolo: 'openai', baseUrl: 'https://opencode.ai/zen/v1', precisaChave: true, chaveUrl: 'https://opencode.ai/auth', usoUrl: 'https://opencode.ai/auth', sugestoes: [], modeloPadrao: '', cor: '#211e1e' },
  { id: 'groq', nome: 'Groq', descricao: 'Respostas muito rápidas em modelos abertos (tem uso grátis).', protocolo: 'openai', baseUrl: 'https://api.groq.com/openai/v1', precisaChave: true, chaveUrl: 'https://console.groq.com/keys', usoUrl: 'https://console.groq.com/settings/limits', formatoChave: /^gsk_[A-Za-z0-9]{20,}$/, sugestoes: [], modeloPadrao: '', cor: '#f55036' },
  { id: 'deepseek', nome: 'DeepSeek', descricao: 'Modelos DeepSeek pela API oficial.', protocolo: 'openai', baseUrl: 'https://api.deepseek.com/v1', precisaChave: true, chaveUrl: 'https://platform.deepseek.com/api_keys', usoUrl: 'https://platform.deepseek.com/usage', sugestoes: [], modeloPadrao: '', cor: '#4d6bfe' },
  { id: 'mistral', nome: 'Mistral AI', descricao: 'Modelos europeus Mistral.', protocolo: 'openai', baseUrl: 'https://api.mistral.ai/v1', precisaChave: true, chaveUrl: 'https://console.mistral.ai/api-keys', usoUrl: 'https://console.mistral.ai/usage', sugestoes: [], modeloPadrao: '', cor: '#fa520f' },
  { id: 'together', nome: 'Together AI', descricao: 'Modelos abertos (Llama, Qwen, DeepSeek…) na nuvem.', protocolo: 'openai', baseUrl: 'https://api.together.xyz/v1', precisaChave: true, chaveUrl: 'https://api.together.ai/settings/api-keys', sugestoes: [], modeloPadrao: '', cor: '#0f6fff' },
  { id: 'cerebras', nome: 'Cerebras', descricao: 'Modelos abertos com resposta muito rápida.', protocolo: 'openai', baseUrl: 'https://api.cerebras.ai/v1', precisaChave: true, chaveUrl: 'https://cloud.cerebras.ai', formatoChave: /^csk-[A-Za-z0-9]{20,}$/, sugestoes: [], modeloPadrao: '', cor: '#f05a28' },
  { id: 'fireworks', nome: 'Fireworks AI', descricao: 'Modelos abertos rápidos e baratos.', protocolo: 'openai', baseUrl: 'https://api.fireworks.ai/inference/v1', precisaChave: true, chaveUrl: 'https://fireworks.ai/account/api-keys', formatoChave: /^fw_[A-Za-z0-9]{20,}$/, sugestoes: [], modeloPadrao: '', cor: '#6720ff' },
  { id: 'moonshot', nome: 'Moonshot Kimi', descricao: 'Modelos Kimi da Moonshot AI.', protocolo: 'openai', baseUrl: 'https://api.moonshot.ai/v1', precisaChave: true, chaveUrl: 'https://platform.moonshot.ai/console/api-keys', sugestoes: [], modeloPadrao: '', cor: '#16191e' },
  { id: 'ollama', nome: 'Ollama (local)', descricao: 'Roda no seu computador, sem enviar dados para a nuvem.', protocolo: 'openai', baseUrl: 'http://localhost:11434/v1', precisaChave: false, sugestoes: [], modeloPadrao: '', cor: '#3a3a3c', local: true },
  { id: 'lmstudio', nome: 'LM Studio (local)', descricao: 'Servidor local do LM Studio.', protocolo: 'openai', baseUrl: 'http://localhost:1234/v1', precisaChave: false, sugestoes: [], modeloPadrao: '', cor: '#5a4fcf', local: true },
  { id: 'custom', nome: 'Personalizado', descricao: 'Qualquer servidor compatível com OpenAI ou Anthropic (proxy, Azure, vLLM…).', protocolo: 'openai', baseUrl: '', precisaChave: false, sugestoes: [], modeloPadrao: '', cor: '#8e8e93' },
];

/** Provedor reconhecido pelo formato da chave (para "colar chave copiada"). */
export const provedorDaChave = (chave: string) => PROVEDORES.find((p) => p.formatoChave?.test(chave.trim()))?.id;

export const provedor = (id: ProvedorIA) => PROVEDORES.find((p) => p.id === id) || PROVEDORES[PROVEDORES.length - 1];

/** Modelos Claude que aceitam o parâmetro de esforço (output_config.effort). */
export const suportaEsforco = (modelo: string) => /^claude-(opus|sonnet|haiku|fable|mythos)-(5|4-[5-9])/.test(modelo) && !/^claude-(sonnet|haiku)-4-5/.test(modelo);

/** Modelos Claude com fallback automático no servidor (somente API oficial). */
export const suportaFallback = (modelo: string) => /^claude-(opus-5-5|opus-5|fable-5-1|sonnet-5-5)$/.test(modelo);
