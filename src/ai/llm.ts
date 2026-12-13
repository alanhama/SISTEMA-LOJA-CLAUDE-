import Anthropic from '@anthropic-ai/sdk';
import type { IAConfig } from '../lib/types';
import { aiFetch, lerChave } from './transport';
import { provedor, suportaEsforco, suportaFallback } from './providers';

/**
 * Camada única de acesso a modelos de linguagem.
 *  - Protocolo "anthropic": SDK oficial @anthropic-ai/sdk (Messages API, streaming + ferramentas).
 *  - Protocolo "openai": API Chat Completions compatível (OpenAI, Gemini, OpenRouter, Groq,
 *    DeepSeek, Mistral, xAI, Ollama, LM Studio e servidores próprios).
 * O restante do sistema conversa apenas com a interface SessaoLLM.
 */

export interface ToolDef {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  erroParse?: string;
}

export type Parada = 'fim' | 'ferramentas' | 'limite' | 'recusa' | 'pausa';

export interface Turno {
  texto: string;
  chamadas: ToolCall[];
  parada: Parada;
  uso: { entrada: number; saida: number };
  modelo?: string;
}

export interface TurnoOpts {
  onTexto?: (delta: string) => void;
  onFerramenta?: (nome: string) => void;
  signal?: AbortSignal;
}

/** Arquivo enviado junto com a mensagem (foto de documento, PDF do cartão CNPJ…). */
export interface Anexo {
  nome: string;
  tipo: 'imagem' | 'pdf';
  mime: string;
  /** conteúdo em base64 (sem o prefixo data:) */
  base64: string;
}

export interface SessaoLLM {
  readonly protocolo: 'anthropic' | 'openai';
  adicionarUsuario(texto: string, anexos?: Anexo[]): void;
  turno(opts: TurnoOpts): Promise<Turno>;
  adicionarResultados(r: { id: string; conteudo: string; erro?: boolean }[]): void;
}

import { ErroIA } from './erros';
export { ErroIA };

const OFICIAL_ANTHROPIC = /^https:\/\/api\.anthropic\.com\/?$/;

export const protocoloDe = (cfg: IAConfig) => (cfg.provedor === 'custom' ? cfg.protocolo : provedor(cfg.provedor).protocolo);
export const baseUrlDe = (cfg: IAConfig) => (cfg.baseUrl || provedor(cfg.provedor).baseUrl).replace(/\/+$/, '');

export function mensagemErro(err: unknown): ErroIA {
  if (err instanceof ErroIA) return err;
  if (err instanceof Anthropic.APIUserAbortError || (err instanceof DOMException && err.name === 'AbortError')) return new ErroIA('Resposta interrompida.', undefined, true);
  if (err instanceof Anthropic.AuthenticationError) return new ErroIA('Chave de API inválida ou sem permissão. Confira em Configurações › Inteligência artificial.', 401);
  if (err instanceof Anthropic.PermissionDeniedError) return new ErroIA('A chave não tem permissão para este modelo.', 403);
  if (err instanceof Anthropic.NotFoundError) return new ErroIA('Modelo ou endereço não encontrado. Verifique o nome do modelo e a URL base.', 404);
  if (err instanceof Anthropic.RateLimitError) return new ErroIA('Limite de uso do provedor atingido. Aguarde alguns instantes e tente novamente.', 429);
  if (err instanceof Anthropic.BadRequestError) return new ErroIA(`Requisição recusada pelo provedor: ${err.message}`, 400);
  if (err instanceof Anthropic.APIConnectionError) return new ErroIA('Não foi possível conectar ao provedor de IA. Verifique a internet ou a URL base.');
  if (err instanceof Anthropic.APIError) return new ErroIA(`Erro do provedor (${err.status ?? '?'}): ${err.message}`, err.status);
  if (err instanceof TypeError) return new ErroIA(`Falha de conexão: ${err.message}`);
  return new ErroIA((err as Error)?.message || String(err));
}

function erroHttp(status: number, corpo: string): ErroIA {
  let msg = corpo.slice(0, 300);
  try {
    const j = JSON.parse(corpo);
    msg = j?.error?.message || j?.message || j?.error || msg;
  } catch {
    /* corpo não é JSON */
  }
  if (status === 401 || status === 403) return new ErroIA(`Chave de API inválida ou sem permissão (${status}). ${msg}`, status);
  if (status === 404) return new ErroIA(`Modelo ou endereço não encontrado (404). ${msg}`, status);
  if (status === 429) return new ErroIA(`Limite de uso atingido (429). ${msg}`, status);
  return new ErroIA(`Erro do provedor (${status}): ${msg}`, status);
}

/* ------------------------------- Anthropic (SDK) ------------------------------- */

class SessaoAnthropic implements SessaoLLM {
  readonly protocolo = 'anthropic' as const;
  private msgs: Anthropic.Beta.BetaMessageParam[] = [];
  private client: Anthropic;
  private oficial: boolean;

  constructor(private cfg: IAConfig, chave: string, private system: string, private tools: ToolDef[], private maxTokens: number) {
    const baseURL = baseUrlDe(cfg);
    this.oficial = OFICIAL_ANTHROPIC.test(baseURL);
    this.client = new Anthropic({ apiKey: chave || 'sem-chave', baseURL, dangerouslyAllowBrowser: true, fetch: aiFetch, maxRetries: 2 });
  }

  adicionarUsuario(texto: string, anexos: Anexo[] = []) {
    if (!anexos.length) {
      this.msgs.push({ role: 'user', content: texto });
      return;
    }
    // arquivos antes do texto (o modelo lê o documento e depois a pergunta)
    const blocos: Anthropic.Beta.BetaContentBlockParam[] = anexos.map((a) =>
      a.tipo === 'pdf'
        ? { type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data: a.base64 }, title: a.nome }
        : { type: 'image' as const, source: { type: 'base64' as const, media_type: a.mime as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp', data: a.base64 } },
    );
    this.msgs.push({ role: 'user', content: [...blocos, { type: 'text', text: texto }] });
  }

  adicionarResultados(r: { id: string; conteudo: string; erro?: boolean }[]) {
    // todos os resultados da rodada vão em uma única mensagem
    this.msgs.push({ role: 'user', content: r.map((x) => ({ type: 'tool_result' as const, tool_use_id: x.id, content: x.conteudo, ...(x.erro ? { is_error: true } : {}) })) });
  }

  /**
   * Cópia do histórico com marcação de cache na última mensagem: a cada rodada (ferramentas,
   * nova pergunta) o provedor reaproveita a conversa já processada e responde mais rápido.
   */
  private comCache(): Anthropic.Beta.BetaMessageParam[] {
    if (!this.msgs.length) return this.msgs;
    const ultima = this.msgs[this.msgs.length - 1];
    const blocos = typeof ultima.content === 'string' ? [{ type: 'text' as const, text: ultima.content }] : ultima.content;
    if (!blocos.length) return this.msgs;
    const marcados = blocos.map((b, i) => (i === blocos.length - 1 ? ({ ...b, cache_control: { type: 'ephemeral' } } as typeof b) : b));
    return [...this.msgs.slice(0, -1), { ...ultima, content: marcados }];
  }

  async turno({ onTexto, onFerramenta, signal }: TurnoOpts): Promise<Turno> {
    const modelo = this.cfg.modelo;
    const params: Anthropic.Beta.MessageCreateParamsStreaming = {
      model: modelo,
      max_tokens: this.maxTokens,
      stream: true,
      system: [{ type: 'text', text: this.system, cache_control: { type: 'ephemeral' } }],
      messages: this.comCache(),
      ...(this.tools.length
        ? { tools: this.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema, ...(this.oficial ? { eager_input_streaming: true } : {}) })) }
        : {}),
      ...(this.cfg.esforco !== 'padrao' && suportaEsforco(modelo) ? { output_config: { effort: this.cfg.esforco } } : {}),
      // fallback automático no servidor quando o modelo recusa (somente API oficial)
      ...(this.oficial && suportaFallback(modelo) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    };
    const { stream: _s, ...streamParams } = params;
    let msg: Anthropic.Beta.BetaMessage | undefined;
    for (let tentativa = 0; !msg; tentativa++) {
      const stream = this.client.beta.messages.stream(streamParams, { signal });
      try {
        for await (const ev of stream) {
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') onTexto?.(ev.delta.text);
          else if (ev.type === 'content_block_start' && ev.content_block.type === 'tool_use') onFerramenta?.(ev.content_block.name);
        }
        msg = await stream.finalMessage();
      } catch (err) {
        // só repete quando a entrada de uma ferramenta veio com JSON ilegível
        if (err instanceof Anthropic.APIError || signal?.aborted || tentativa >= 2) throw mensagemErro(err);
      }
    }
    const chamadas: ToolCall[] = msg.content
      .filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
      .map((b) => ({ id: b.id, name: b.name, input: (b.input && typeof b.input === 'object' ? b.input : {}) as Record<string, unknown> }));
    const texto = msg.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('');
    const sr = msg.stop_reason;
    const parada: Parada =
      sr === 'refusal' ? 'recusa' : sr === 'pause_turn' ? 'pausa' : sr === 'max_tokens' ? (chamadas.length ? 'limite' : 'fim') : chamadas.length ? 'ferramentas' : 'fim';
    // histórico só cresce (append-only): o conteúdo completo da resposta é devolvido como veio
    if (parada !== 'recusa' && parada !== 'limite') this.msgs.push({ role: 'assistant', content: msg.content });
    return { texto, chamadas: parada === 'ferramentas' ? chamadas : [], parada, uso: { entrada: msg.usage.input_tokens, saida: msg.usage.output_tokens }, modelo: msg.model };
  }
}

/* --------------------------- Compatíveis com OpenAI --------------------------- */

type OAParte = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } } | { type: 'file'; file: { filename: string; file_data: string } };
type OAMsg =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | OAParte[] }
  | { role: 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string };

class SessaoOpenAI implements SessaoLLM {
  readonly protocolo = 'openai' as const;
  private msgs: OAMsg[];

  constructor(private cfg: IAConfig, private chave: string, system: string, private tools: ToolDef[], private maxTokens: number) {
    this.msgs = [{ role: 'system', content: system }];
  }

  adicionarUsuario(texto: string, anexos: Anexo[] = []) {
    if (!anexos.length) {
      this.msgs.push({ role: 'user', content: texto });
      return;
    }
    const partes: OAParte[] = anexos.map((a) =>
      a.tipo === 'pdf' ? { type: 'file' as const, file: { filename: a.nome, file_data: `data:application/pdf;base64,${a.base64}` } } : { type: 'image_url' as const, image_url: { url: `data:${a.mime};base64,${a.base64}` } },
    );
    this.msgs.push({ role: 'user', content: [...partes, { type: 'text', text: texto }] });
  }

  adicionarResultados(r: { id: string; conteudo: string; erro?: boolean }[]) {
    for (const x of r) this.msgs.push({ role: 'tool', tool_call_id: x.id, content: x.erro ? `ERRO: ${x.conteudo}` : x.conteudo });
  }

  async turno({ onTexto, onFerramenta, signal }: TurnoOpts): Promise<Turno> {
    const prov = this.cfg.provedor;
    const body: Record<string, unknown> = {
      model: this.cfg.modelo,
      messages: this.msgs,
      stream: true,
      ...(prov === 'openai' ? { max_completion_tokens: this.maxTokens } : { max_tokens: this.maxTokens }),
      ...(this.cfg.temperatura !== null && this.cfg.temperatura !== undefined ? { temperature: this.cfg.temperatura } : {}),
      ...(prov === 'openai' || prov === 'openrouter' ? { stream_options: { include_usage: true } } : {}),
      ...(this.tools.length ? { tools: this.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })) } : {}),
    };
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
    if (this.chave) headers.Authorization = `Bearer ${this.chave}`;
    if (prov === 'openrouter') {
      headers['HTTP-Referer'] = 'https://celltechpro.app';
      headers['X-Title'] = 'CellTech Pro';
    }
    let res: Response;
    try {
      res = await aiFetch(`${baseUrlDe(this.cfg)}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal });
    } catch (err) {
      throw mensagemErro(err);
    }
    if (!res.ok) throw erroHttp(res.status, await res.text().catch(() => ''));

    let texto = '';
    let finish = '';
    let modelo: string | undefined;
    const uso = { entrada: 0, saida: 0 };
    const calls: { id: string; name: string; args: string }[] = [];

    const processar = (j: Record<string, any>) => {
      if (j.model) modelo = j.model;
      if (j.usage) {
        uso.entrada = j.usage.prompt_tokens ?? uso.entrada;
        uso.saida = j.usage.completion_tokens ?? uso.saida;
      }
      const ch = j.choices?.[0];
      if (!ch) return;
      const delta = ch.delta || ch.message || {};
      if (typeof delta.content === 'string' && delta.content) {
        texto += delta.content;
        onTexto?.(delta.content);
      }
      for (const tc of delta.tool_calls || []) {
        const idx = typeof tc.index === 'number' ? tc.index : calls.length;
        if (!calls[idx]) {
          calls[idx] = { id: tc.id || `call_${Date.now()}_${idx}`, name: tc.function?.name || '', args: '' };
          if (calls[idx].name) onFerramenta?.(calls[idx].name);
        }
        if (tc.id) calls[idx].id = tc.id;
        if (tc.function?.name && !calls[idx].name) calls[idx].name = tc.function.name;
        if (tc.function?.arguments) calls[idx].args += typeof tc.function.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function.arguments);
      }
      if (ch.finish_reason) finish = ch.finish_reason;
    };

    try {
      if ((res.headers.get('content-type') || '').includes('application/json')) {
        processar(await res.json());
      } else {
        const reader = res.body!.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (!data || data === '[DONE]') continue;
            try {
              const j = JSON.parse(data);
              if (j.error) throw new ErroIA(`Erro do provedor: ${j.error.message || JSON.stringify(j.error)}`);
              processar(j);
            } catch (e) {
              if (e instanceof ErroIA) throw e;
            }
          }
        }
      }
    } catch (err) {
      throw mensagemErro(err);
    }

    const chamadas: ToolCall[] = calls.filter(Boolean).map((c) => {
      try {
        const input = c.args.trim() ? JSON.parse(c.args) : {};
        return { id: c.id, name: c.name, input: input && typeof input === 'object' ? input : {} };
      } catch {
        return { id: c.id, name: c.name, input: {}, erroParse: 'Argumentos em JSON inválido' };
      }
    });
    const parada: Parada = finish === 'length' ? (chamadas.length ? 'limite' : 'fim') : finish === 'content_filter' ? 'recusa' : chamadas.length ? 'ferramentas' : 'fim';
    if (parada !== 'recusa' && parada !== 'limite')
      this.msgs.push({
        role: 'assistant',
        content: texto || null,
        ...(chamadas.length ? { tool_calls: calls.filter(Boolean).map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: c.args || '{}' } })) } : {}),
      });
    return { texto, chamadas: parada === 'ferramentas' ? chamadas : [], parada, uso, modelo };
  }
}

/* ---------------------------------- Fábrica ---------------------------------- */

export async function criarSessao(cfg: IAConfig, system: string, tools: ToolDef[], maxTokens = cfg.maxTokens || 16000): Promise<SessaoLLM> {
  if (!cfg.modelo) throw new ErroIA('Selecione um modelo em Configurações › Inteligência artificial.');
  const chave = await lerChave(cfg.provedor);
  const info = provedor(cfg.provedor);
  if (info.precisaChave && !chave) throw new ErroIA(`Informe a chave de API do provedor ${info.nome} em Configurações › Inteligência artificial.`);
  return protocoloDe(cfg) === 'anthropic'
    ? new SessaoAnthropic(cfg, chave, system, tools, maxTokens)
    : new SessaoOpenAI(cfg, chave, system, tools, maxTokens);
}

/** Uma única resposta, sem ferramentas (textos, resumos, diagnósticos). */
export async function gerarTexto(cfg: IAConfig, o: { system: string; prompt: string; onTexto?: (d: string) => void; signal?: AbortSignal; maxTokens?: number }) {
  const s = await criarSessao(cfg, o.system, [], o.maxTokens);
  s.adicionarUsuario(o.prompt);
  const t = await s.turno({ onTexto: o.onTexto, signal: o.signal });
  if (t.parada === 'recusa') throw new ErroIA('O modelo recusou esta solicitação.');
  return t;
}

/** Extrai o primeiro objeto JSON de uma resposta (tolerante a texto ao redor e ```json). */
export function extrairJSON<T = unknown>(texto: string): T | null {
  const limpo = texto.replace(/```(?:json)?/gi, '');
  const ini = limpo.indexOf('{');
  if (ini < 0) return null;
  let nivel = 0;
  let str = false;
  for (let i = ini; i < limpo.length; i++) {
    const c = limpo[i];
    if (str) {
      if (c === '\\') i++;
      else if (c === '"') str = false;
      continue;
    }
    if (c === '"') str = true;
    else if (c === '{') nivel++;
    else if (c === '}' && --nivel === 0) {
      try {
        return JSON.parse(limpo.slice(ini, i + 1)) as T;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function listarModelos(cfg: IAConfig): Promise<string[]> {
  const chave = await lerChave(cfg.provedor);
  const base = baseUrlDe(cfg);
  try {
    if (protocoloDe(cfg) === 'anthropic') {
      const client = new Anthropic({ apiKey: chave || 'sem-chave', baseURL: base, dangerouslyAllowBrowser: true, fetch: aiFetch, maxRetries: 1 });
      const ids: string[] = [];
      for await (const m of client.models.list({ limit: 100 })) {
        ids.push(m.id);
        if (ids.length >= 200) break;
      }
      return ids;
    }
    const headers: Record<string, string> = chave ? { Authorization: `Bearer ${chave}` } : {};
    const r = await aiFetch(`${base}/models`, { headers });
    if (r.ok) {
      const j = await r.json();
      const ids = ((j.data || j.models || []) as { id?: string; name?: string }[]).map((m) => m.id || m.name || '').filter(Boolean);
      if (ids.length) return ids.sort();
    }
    // Ollama antigo: /api/tags
    const tags = await aiFetch(`${base.replace(/\/v1$/, '')}/api/tags`, { headers });
    if (tags.ok) return ((await tags.json()).models || []).map((m: { name: string }) => m.name);
    throw erroHttp(r.status, await r.text().catch(() => ''));
  } catch (err) {
    throw mensagemErro(err);
  }
}

export async function testarConexao(cfg: IAConfig) {
  const t0 = performance.now();
  const r = await gerarTexto({ ...cfg, esforco: suportaEsforco(cfg.modelo) ? 'low' : cfg.esforco }, {
    system: 'Você é um teste de conexão.',
    prompt: 'Responda somente com a palavra OK.',
    maxTokens: 2048,
  });
  return { ms: Math.round(performance.now() - t0), resposta: r.texto.trim().slice(0, 200), modelo: r.modelo || cfg.modelo, uso: r.uso };
}
