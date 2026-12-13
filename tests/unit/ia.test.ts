import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { useStore } from '../../src/lib/store';
import { emptyDB, defaultSettings } from '../../src/lib/defaults';
import { gerarDemo } from '../../src/lib/seed';
import type { IAConfig, Usuario } from '../../src/lib/types';
import { FERRAMENTAS, ferramentasPara, validarEntrada, type CtxFerramenta } from '../../src/ai/tools';
import { criarSessao, listarModelos, ErroIA } from '../../src/ai/llm';
import { Agente, promptSistema, contextoTela } from '../../src/ai/agent';
import { salvarChave } from '../../src/ai/transport';

const admin: Usuario = { id: 'adm', nome: 'Admin', pin: '1234', role: 'admin', comissaoVenda: 0, comissaoServico: 0, ativo: true };
const vendedor: Usuario = { ...admin, id: 'ven', nome: 'Vend', role: 'vendedor' };
const S = () => useStore.getState();
const run = (nome: string, input: Record<string, unknown> = {}, ctx: Partial<CtxFerramenta> = {}) =>
  FERRAMENTAS.find((f) => f.name === nome)!.run(input, { usuario: admin, anonimizar: false, navegar: () => {}, ...ctx }) as Record<string, any>;

beforeEach(() => {
  localStorage.clear();
  S().replaceAll(emptyDB());
  S().replaceAll({ ...JSON.parse(S().exportJSON()), ...gerarDemo(S(), admin) });
  S().login('adm');
});

describe('ferramentas de consulta', () => {
  it('painel, OS, clientes, produtos, vendas, faturamento e lista de pedidos', () => {
    const p = run('painel_do_dia');
    expect(p.os_em_andamento).toBeGreaterThan(0);
    expect(p).toHaveProperty('faturamento_mes');
    const os = run('buscar_ordens_servico', {});
    expect(os.total).toBe(S().ordens.filter((o) => !['entregue', 'cancelada', 'sem_reparo'].includes(o.status)).length);
    const det = run('detalhar_ordem_servico', { numero: os.ordens[0].numero });
    expect(det.aparelho.senha).not.toMatch(/\d{4}/); // senha do aparelho nunca é exposta
    expect(run('buscar_clientes', { termo: 'ana' }).clientes[0].nome).toMatch(/Ana/);
    expect(run('buscar_produtos', { estoque_baixo: true }).produtos.every((x: any) => x.estoque <= x.estoque_minimo)).toBe(true);
    expect(run('resumo_vendas', { de: '2000-01-01' }).quantidade).toBe(S().vendas.length);
    expect(run('resumo_financeiro', { de: '2000-01-01' })).toHaveProperty('resultado');
    expect(run('base_diagnostico', { termo: '4013' }).resultados[0].codigo).toBe('4013');
    expect(run('validar_imei', { imei: '356789123456780' }).valido).toBe(true);
    expect(run('simular_parcelamento', { valor: 1000 }).parcelas).toHaveLength(12);
    S().addPedido({ descricao: 'Tela Galaxy A32 Incell', qtd: 2 });
    expect(run('lista_pedidos').falta_pedir).toEqual([expect.objectContaining({ peca: 'Tela Galaxy A32 Incell', qtd: 2, cadastrada_no_estoque: false })]);
  });

  it('mascara dados pessoais quando a anonimização está ativa', () => {
    const r = run('buscar_clientes', { termo: 'ana' }, { anonimizar: true });
    expect(r.clientes[0].telefone).toMatch(/^\(\*\*\) \*{5}-\d{4}$/);
    expect(r.clientes[0].cpf).toMatch(/^\*{3}\.\*{3}\.\*{3}-\d{2}$/);
  });

  it('vendedor vê apenas as próprias vendas e não acessa o financeiro', () => {
    const nomes = ferramentasPara(vendedor, true).map((f) => f.name);
    expect(nomes).not.toContain('resumo_financeiro');
    expect(nomes).not.toContain('cadastrar_produto');
    expect(nomes).toContain('resumo_vendas');
    expect(ferramentasPara(admin, false).some((f) => f.escrita)).toBe(false);
  });

  it('abrir_tela navega e valida o destino', () => {
    const nav = vi.fn();
    run('abrir_tela', { tela: 'estoque' }, { navegar: nav });
    expect(nav).toHaveBeenCalledWith('/estoque');
    expect(() => run('abrir_tela', { tela: 'ordem_servico', id: 'nao-existe' })).toThrow(/não encontrada/);
  });
});

describe('ferramentas de ação', () => {
  it('cadastra cliente e abre OS para ele', () => {
    const c = run('criar_cliente', { nome: 'Novo Cliente', telefone: '(11) 91234-5678' });
    expect(S().clientes.find((x) => x.id === c.cliente_id)).toMatchObject({ telefone: '11912345678', origem: 'Assistente IA' });
    const o = run('criar_ordem_servico', { cliente_id: c.cliente_id, marca: 'Apple', modelo: 'iPhone 12', defeito: 'Não carrega', sinal: 30 });
    const os = S().ordens.find((x) => x.id === o.os_id)!;
    expect(os).toMatchObject({ status: 'aberta', defeito: 'Não carrega', sinal: 30 });
    expect(S().lancamentos.find((l) => l.ref === os.id)?.valor).toBe(30);
  });

  it('atualiza OS (itens, laudo e status) e bloqueia entrega sem pagamento', () => {
    const alvo = S().ordens.find((o) => o.status === 'aberta')!;
    const peca = S().produtos.find((p) => p.categoria === 'peca' && p.estoque > 0)!;
    const antes = peca.estoque;
    run('atualizar_ordem_servico', { os_id: alvo.id, laudo: 'Trocar tela', status: 'pronta', adicionar_itens: [{ tipo: 'peca', descricao: 'Tela', preco: 300, produto_id: peca.id, qtd: 1 }] });
    const depois = S().ordens.find((o) => o.id === alvo.id)!;
    expect(depois).toMatchObject({ laudo: 'Trocar tela', status: 'pronta' });
    expect(S().produtos.find((p) => p.id === peca.id)!.estoque).toBe(antes - 1);
    expect(() => run('atualizar_ordem_servico', { os_id: alvo.id, status: 'entregue' })).toThrow(/pagamento/);
  });

  it('estoque, preço, CRM e WhatsApp', () => {
    const p = run('cadastrar_produto', { nome: 'Capa X', categoria: 'acessorio', preco: 59.9, custo: 15, estoque: 4 });
    expect(S().produtos.find((x) => x.id === p.produto_id)!.estoque).toBe(4);
    expect(() => run('ajustar_estoque', { produto_id: p.produto_id, tipo: 'saida', quantidade: 9 })).toThrow(/insuficiente/);
    expect(run('ajustar_estoque', { produto_id: p.produto_id, tipo: 'saida', quantidade: 1, motivo: 'quebra' }).estoque_atual).toBe(3);
    run('atualizar_preco_produto', { produto_id: p.produto_id, preco: 69.9 });
    expect(S().produtos.find((x) => x.id === p.produto_id)!.preco).toBe(69.9);
    expect(() => run('atualizar_preco_produto', { produto_id: p.produto_id, preco: 0 })).toThrow();
    const cli = S().clientes[0];
    run('registrar_interacao_cliente', { cliente_id: cli.id, tipo: 'lembrete', texto: 'Oferecer película', lembrete_em: '2030-01-01' });
    expect(S().clientes[0].interacoes[0]).toMatchObject({ tipo: 'lembrete', lembreteEm: '2030-01-01' });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    run('preparar_whatsapp', { cliente_id: cli.id, mensagem: 'Oi!' });
    expect(open.mock.calls[0][0]).toMatch(/^https:\/\/wa\.me\/55\d+\?text=Oi!/);
  });

  it('valida entradas pelo schema', () => {
    const f = FERRAMENTAS.find((x) => x.name === 'criar_ordem_servico')!;
    expect(validarEntrada(f.input_schema, { cliente_id: 'x', modelo: 'a' })).toMatch(/defeito/);
    expect(validarEntrada(f.input_schema, { cliente_id: 'x', modelo: 'a', defeito: 'b', prioridade: 'altissima' })).toMatch(/inválido/);
    expect(validarEntrada(f.input_schema, { cliente_id: 'x', modelo: 'a', defeito: 'b', sinal: 'abc' })).toMatch(/numérico/);
    expect(validarEntrada(f.input_schema, { cliente_id: 'x', modelo: 'a', defeito: 'b', sinal: 10 })).toBeNull();
  });

  it('todas as ferramentas têm descrição, schema e rótulo', () => {
    for (const f of FERRAMENTAS) {
      expect(f.description.length).toBeGreaterThan(20);
      expect(f.input_schema.type).toBe('object');
      expect(f.rotulo).toBeTruthy();
      if (f.escrita) expect(f.resumo).toBeTypeOf('function');
      expect(f.name).toMatch(/^[a-z_]+$/);
    }
  });
});

/* --------------------------- Clientes de protocolo --------------------------- */

const sse = (eventos: string[]) =>
  new Response(new ReadableStream({ start(c) { const e = new TextEncoder(); for (const x of eventos) c.enqueue(e.encode(x)); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });

const cfgBase = (p: Partial<IAConfig>): IAConfig => ({ ...defaultSettings().ia, ativo: true, ...p });

describe('protocolo OpenAI (compatíveis)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('faz streaming de texto e junta chamadas de ferramenta fragmentadas', async () => {
    const corpos: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      corpos.push(JSON.parse(String(init.body)));
      return sse([
        'data: {"choices":[{"delta":{"role":"assistant","content":"Vou "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"ver."}}]}\n\ndata: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"buscar_produtos","arguments":"{\\"ter"}}]}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"mo\\":\\"cabo\\"}"}}]},"finish_reason":"tool_calls"}]}\n\n',
        'data: [DONE]\n\n',
      ]);
    }));
    await salvarChave('custom', 'k');
    const s = await criarSessao(cfgBase({ provedor: 'custom', protocolo: 'openai', baseUrl: 'http://x/v1', modelo: 'm' }), 'sys', [{ name: 'buscar_produtos', description: 'd', input_schema: { type: 'object', properties: {} } }]);
    s.adicionarUsuario('oi');
    let txt = '';
    const t = await s.turno({ onTexto: (d) => (txt += d) });
    expect(txt).toBe('Vou ver.');
    expect(t).toMatchObject({ parada: 'ferramentas', chamadas: [{ id: 'c1', name: 'buscar_produtos', input: { termo: 'cabo' } }] });
    expect(corpos[0]).toMatchObject({ model: 'm', stream: true, max_tokens: 16000, messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'oi' }] });
    expect(corpos[0].temperature).toBeUndefined();
    s.adicionarResultados([{ id: 'c1', conteudo: '{"ok":1}' }]);
    await s.turno({}).catch(() => {});
    expect(corpos[1].messages.slice(-2)).toEqual([
      { role: 'assistant', content: 'Vou ver.', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'buscar_produtos', arguments: '{"termo":"cabo"}' } }] },
      { role: 'tool', tool_call_id: 'c1', content: '{"ok":1}' },
    ]);
  });

  it('traduz erros HTTP em mensagens claras', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"message":"bad key"}}', { status: 401 })));
    const s = await criarSessao(cfgBase({ provedor: 'ollama', modelo: 'llama' }), 's', []);
    s.adicionarUsuario('x');
    await expect(s.turno({})).rejects.toThrow(/Chave de API inválida.*bad key/);
  });

  it('lista modelos e exige chave quando o provedor precisa', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"data":[{"id":"b"},{"id":"a"}]}', { status: 200, headers: { 'content-type': 'application/json' } })));
    expect(await listarModelos(cfgBase({ provedor: 'ollama' }))).toEqual(['a', 'b']);
    await salvarChave('openai', '');
    await expect(criarSessao(cfgBase({ provedor: 'openai', modelo: 'x' }), 's', [])).rejects.toBeInstanceOf(ErroIA);
  });
});

const anthropicSSE = (blocos: ({ type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: object })[], stop: string) => {
  const ev = (t: string, d: object) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`;
  const out = [ev('message_start', { message: { id: 'm1', type: 'message', role: 'assistant', model: 'claude-x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } })];
  blocos.forEach((b, i) => {
    if (b.type === 'text') {
      out.push(ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }), ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: b.text } }));
    } else {
      out.push(ev('content_block_start', { index: i, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } }), ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }));
    }
    out.push(ev('content_block_stop', { index: i }));
  });
  out.push(ev('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } }), ev('message_stop', {}));
  return sse(out);
};

describe('protocolo Anthropic (SDK oficial)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('envia cache no system, esforço, fallback e streaming de ferramentas na API oficial', async () => {
    const reqs: { url: string; headers: Headers; body: any }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string, init: RequestInit) => {
      reqs.push({ url: String(u), headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
      return anthropicSSE([{ type: 'text', text: 'Olá' }, { type: 'tool_use', id: 't1', name: 'painel_do_dia', input: {} }], 'tool_use');
    }));
    await salvarChave('anthropic', 'sk-teste');
    const s = await criarSessao(cfgBase({ provedor: 'anthropic', baseUrl: 'https://api.anthropic.com', modelo: 'claude-opus-5-5', esforco: 'medium' }), 'SYS', [{ name: 'painel_do_dia', description: 'd', input_schema: { type: 'object', properties: {} } }]);
    s.adicionarUsuario('oi');
    const t = await s.turno({});
    expect(t).toMatchObject({ texto: 'Olá', parada: 'ferramentas', chamadas: [{ id: 't1', name: 'painel_do_dia' }] });
    const r = reqs[0];
    expect(r.url).toBe('https://api.anthropic.com/v1/messages?beta=true');
    expect(r.headers.get('x-api-key')).toBe('sk-teste');
    expect(r.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(r.body).toMatchObject({ model: 'claude-opus-5-5', stream: true, fallbacks: 'default', output_config: { effort: 'medium' }, system: [{ type: 'text', text: 'SYS', cache_control: { type: 'ephemeral' } }] });
    expect(r.body.tools[0].eager_input_streaming).toBe(true);
    expect(r.body.thinking).toBeUndefined();
    expect(r.body.temperature).toBeUndefined();
    // resultados das ferramentas voltam numa única mensagem e o histórico só cresce
    s.adicionarResultados([{ id: 't1', conteudo: '{}' }]);
    await s.turno({});
    const msgs = reqs[1].body.messages;
    expect(msgs).toHaveLength(3);
    expect(msgs[1].role).toBe('assistant');
    expect(msgs[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
  });

  it('em proxy/servidor próprio não envia campos exclusivos da API oficial', async () => {
    let body: any;
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return anthropicSSE([{ type: 'text', text: 'ok' }], 'end_turn');
    }));
    await salvarChave('custom', 'k');
    const s = await criarSessao(cfgBase({ provedor: 'custom', protocolo: 'anthropic', baseUrl: 'http://proxy', modelo: 'claude-opus-5-5' }), 'S', [{ name: 'a', description: 'b', input_schema: { type: 'object', properties: {} } }]);
    s.adicionarUsuario('x');
    expect((await s.turno({})).parada).toBe('fim');
    expect(body.fallbacks).toBeUndefined();
    expect(body.tools[0].eager_input_streaming).toBeUndefined();
  });

  it('trata recusa sem anexar ao histórico e erros de autenticação', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => anthropicSSE([], 'refusal')));
    await salvarChave('anthropic', 'k');
    const s = await criarSessao(cfgBase({ provedor: 'anthropic', modelo: 'claude-opus-5-5' }), 'S', []);
    s.adicionarUsuario('x');
    expect((await s.turno({})).parada).toBe('recusa');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"type":"error","error":{"type":"authentication_error","message":"invalid"}}', { status: 401, headers: { 'content-type': 'application/json' } })));
    await expect(s.turno({})).rejects.toThrow(/Chave de API inválida/);
  });
});

describe('agente', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('executa ferramentas, pede confirmação para ações e respeita a recusa', async () => {
    let n = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      n++;
      if (n === 1) return anthropicSSE([{ type: 'tool_use', id: 'a', name: 'buscar_ordens_servico', input: {} }, { type: 'tool_use', id: 'b', name: 'criar_cliente', input: { nome: 'Via IA' } }], 'tool_use');
      return anthropicSSE([{ type: 'text', text: 'Feito.' }], 'end_turn');
    }));
    await salvarChave('custom', 'k');
    const cfg = cfgBase({ provedor: 'custom', protocolo: 'anthropic', baseUrl: 'http://mock', modelo: 'claude-x' });
    const eventos: string[] = [];
    const confirmar = vi.fn(async () => false);
    const ag = new Agente();
    await ag.enviar({ cfg, usuario: admin, pathname: '/', texto: 'Liste e cadastre', ctx: { usuario: admin, anonimizar: false, navegar: () => {} }, signal: new AbortController().signal, confirmar,
      onEvento: (e) => eventos.push(e.tipo === 'ferramenta_fim' ? `fim:${e.ok}:${e.detalhe || ''}` : e.tipo) });
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(eventos).toEqual(expect.arrayContaining(['ferramenta_inicio', 'fim:true:', 'fim:false:recusada', 'texto']));
    expect(S().clientes.some((c) => c.nome === 'Via IA')).toBe(false);
    expect(n).toBe(2);
  });

  it('monta prompt de sistema estável e contexto da tela separado', () => {
    const sys = promptSistema({ ...S().settings.ia, instrucoes: 'Abrimos às 9h.' });
    expect(sys).toContain(S().settings.loja.nome);
    expect(sys).toContain('Abrimos às 9h.');
    expect(sys).not.toMatch(/\d{2}\/\d{2}\/\d{4}/); // sem data no prefixo (preserva o cache)
    const os = S().ordens[0];
    expect(contextoTela(admin, `/os/${os.id}`)).toContain(`id ${os.id}`);
  });
});
