import type { ProvedorTranscricao, TranscricaoConfig } from '../lib/types';
import { aiFetch, lerChave } from './transport';
import { ErroIA } from './erros';

/**
 * Transcrição de áudio (mensagens de voz no assistente) pela API compatível com OpenAI
 * (/audio/transcriptions, modelos Whisper). Groq é gratuito e muito rápido; OpenAI é pago;
 * "custom" aceita qualquer servidor compatível, inclusive um Whisper rodando no próprio computador.
 */

export const PROVEDORES_TRANSCRICAO: Record<ProvedorTranscricao, { nome: string; desc: string; baseUrl: string; modelo: string; chaveId: string; chaveUrl?: string; precisaChave: boolean }> = {
  groq: { nome: 'Groq — grátis', desc: 'Whisper large v3 turbo: excelente em português e muito rápido. Cota gratuita diária.', baseUrl: 'https://api.groq.com/openai/v1', modelo: 'whisper-large-v3-turbo', chaveId: 'groq', chaveUrl: 'https://console.groq.com/keys', precisaChave: true },
  openai: { nome: 'OpenAI', desc: 'Whisper / GPT-4o transcribe pela API oficial (pago por minuto).', baseUrl: 'https://api.openai.com/v1', modelo: 'whisper-1', chaveId: 'openai', chaveUrl: 'https://platform.openai.com/api-keys', precisaChave: true },
  custom: { nome: 'Servidor compatível', desc: 'Qualquer servidor com /audio/transcriptions (ex.: Whisper local, LocalAI, faster-whisper).', baseUrl: '', modelo: 'whisper-1', chaveId: 'transcricao', precisaChave: false },
};

/** Palavras do dia a dia da loja: ajudam o Whisper a acertar marcas e termos técnicos. */
const VOCABULARIO = 'Ordem de serviço, OS, orçamento, garantia, iPhone, Samsung Galaxy, Motorola, Xiaomi, Redmi, IMEI, troca de tela, bateria, conector de carga, Face ID, placa, PIX, crediário, cliente.';

const enc = new TextEncoder();

/** Corpo multipart/form-data montado à mão (o canal do app desktop transporta bytes). */
export async function montarMultipart(campos: Record<string, string>, arquivo: { nome: string; tipo: string; dados: Uint8Array }) {
  const limite = `----celltech${Math.random().toString(16).slice(2)}`;
  const partes: Uint8Array[] = [];
  for (const [k, v] of Object.entries(campos)) partes.push(enc.encode(`--${limite}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  partes.push(enc.encode(`--${limite}\r\nContent-Disposition: form-data; name="file"; filename="${arquivo.nome}"\r\nContent-Type: ${arquivo.tipo}\r\n\r\n`));
  partes.push(arquivo.dados);
  partes.push(enc.encode(`\r\n--${limite}--\r\n`));
  const total = partes.reduce((t, p) => t + p.length, 0);
  const corpo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    corpo.set(p, pos);
    pos += p.length;
  }
  return { corpo, tipo: `multipart/form-data; boundary=${limite}` };
}

export const baseTranscricao = (cfg: TranscricaoConfig) => (cfg.baseUrl || PROVEDORES_TRANSCRICAO[cfg.provedor].baseUrl).replace(/\/+$/, '');

export async function chaveTranscricao(cfg: TranscricaoConfig) {
  return lerChave(PROVEDORES_TRANSCRICAO[cfg.provedor].chaveId);
}

/** Transcreve o áudio gravado e devolve o texto em português. */
export async function transcrever(audio: Blob, cfg: TranscricaoConfig, signal?: AbortSignal): Promise<string> {
  const info = PROVEDORES_TRANSCRICAO[cfg.provedor];
  const base = baseTranscricao(cfg);
  if (!base) throw new ErroIA('Informe o endereço do servidor de transcrição em Configurações › Inteligência artificial.');
  const chave = await chaveTranscricao(cfg);
  if (info.precisaChave && !chave) throw new ErroIA(`Para mensagens de voz, salve a chave do ${info.nome.split(' ')[0]} em Configurações › Inteligência artificial › Mensagens de voz.`);
  const tipo = audio.type || 'audio/webm';
  const extensao = tipo.includes('ogg') ? 'ogg' : tipo.includes('mp4') || tipo.includes('m4a') ? 'm4a' : tipo.includes('wav') ? 'wav' : 'webm';
  const { corpo, tipo: contentType } = await montarMultipart(
    { model: cfg.modelo || info.modelo, language: 'pt', response_format: 'json', temperature: '0', prompt: VOCABULARIO },
    { nome: `mensagem.${extensao}`, tipo, dados: new Uint8Array(await audio.arrayBuffer()) },
  );
  let r: Response;
  try {
    r = await aiFetch(`${base}/audio/transcriptions`, { method: 'POST', headers: { 'Content-Type': contentType, ...(chave ? { Authorization: `Bearer ${chave}` } : {}) }, body: corpo, signal });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw new ErroIA('Transcrição cancelada.', undefined, true);
    throw new ErroIA(`Sem conexão com o serviço de transcrição: ${(e as Error).message}`);
  }
  const texto = await r.text();
  if (!r.ok) {
    let msg = texto.slice(0, 200);
    try {
      const j = JSON.parse(texto);
      msg = j?.error?.message || j?.message || msg;
    } catch {
      /* corpo não é JSON */
    }
    if (r.status === 401 || r.status === 403) throw new ErroIA(`Chave de transcrição inválida (${r.status}). Confira em Configurações › Inteligência artificial.`, r.status);
    if (r.status === 429) throw new ErroIA('Limite gratuito de transcrição atingido por agora. Tente de novo em alguns minutos.', 429);
    throw new ErroIA(`Erro na transcrição (${r.status}): ${msg}`, r.status);
  }
  try {
    return String(JSON.parse(texto).text || '').trim();
  } catch {
    return texto.trim();
  }
}

/** Confere se a chave/servidor respondem (lista de modelos). */
export async function testarTranscricao(cfg: TranscricaoConfig) {
  const chave = await chaveTranscricao(cfg);
  const r = await aiFetch(`${baseTranscricao(cfg)}/models`, { headers: chave ? { Authorization: `Bearer ${chave}` } : {} });
  if (!r.ok) throw new ErroIA(r.status === 401 || r.status === 403 ? 'Chave inválida ou sem permissão.' : `O servidor respondeu ${r.status}.`, r.status);
  return true;
}
