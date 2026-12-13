#!/usr/bin/env node
/**
 * Servidor de IA simulado para testes automatizados.
 * Fala os dois protocolos usados pelo sistema, com streaming (SSE) e chamadas de ferramenta:
 *   - Anthropic Messages API:  base http://localhost:4599/anthropic   (POST /v1/messages, GET /v1/models)
 *   - OpenAI Chat Completions: base http://localhost:4599/openai/v1   (POST /chat/completions, GET /models)
 * Chave aceita: "chave-teste". GET /requests devolve os corpos recebidos (para asserções).
 */
import http from 'node:http';

const PORT = Number(process.env.IA_MOCK_PORT || 4599);
const CHAVE = 'chave-teste';
const recebidas = [];

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pedacos = (t) => t.match(/\S+\s*|\s+/g) || [t];

function limparContexto(t) {
  return String(t || '').replace(/<contexto_da_tela>[\s\S]*?<\/contexto_da_tela>/g, '').trim();
}

/** Decide a resposta a partir do histórico normalizado. */
function roteiro({ system, ultimoUsuario, resultadoFerramenta, ferramentaAnterior, ferramentas }) {
  const temFerramenta = (n) => ferramentas.includes(n);
  if (resultadoFerramenta !== null) {
    if (ferramentaAnterior === 'criar_cliente') {
      return resultadoFerramenta.includes('"ok":true') ? { texto: 'Pronto! Cliente **Cliente IA Teste** cadastrado com sucesso.' } : { texto: 'Tudo bem, não cadastrei o cliente.' };
    }
    if (ferramentaAnterior === 'buscar_ordens_servico') {
      let n = '?';
      try {
        n = JSON.parse(resultadoFerramenta).total;
      } catch {}
      return { texto: `Encontrei **${n} ordens de serviço** em andamento.\n\n| Situação | Quantidade |\n|---|---|\n| Em andamento | ${n} |` };
    }
    if (ferramentaAnterior === 'buscar_produtos') return { texto: 'Estes são os itens com estoque baixo. Recomendo repor:\n- Carregador USB-C 20W\n- Flex de carga iPhone XR' };
    if (ferramentaAnterior === 'abrir_tela') return { texto: 'Abri a tela de estoque para você.' };
    if (ferramentaAnterior === 'erros_recentes') return { ferramenta: { name: 'relatar_problema', input: { titulo: 'Impressão da etiqueta não responde', descricao: 'Ao clicar em imprimir etiqueta na OS nada acontece.', passos: '1. Abrir OS 2. Imprimir etiqueta', gravidade: 'alta' } } };
    if (ferramentaAnterior === 'relatar_problema') return { texto: resultadoFerramenta.includes('"ok":true') ? 'Relatei o problema ao desenvolvedor.' : 'Tudo bem, não relatei.' };
    if (ferramentaAnterior === 'relatorio_servicos') {
      let n = '?';
      try {
        n = JSON.parse(resultadoFerramenta).total_abertas_no_periodo;
      } catch {}
      return { texto: `No período foram abertas **${n} OS**.` };
    }
    return { texto: `Resultado da ferramenta ${ferramentaAnterior}: ${resultadoFerramenta.slice(0, 120)}` };
  }
  const u = limparContexto(ultimoUsuario).toLowerCase();
  const anexos = /^\[anexos ([^\]]+)\]/.exec(limparContexto(ultimoUsuario).replace(/^\s+/, ''));
  if (anexos) return { texto: `Recebi ${anexos[1].split(',').length} anexo(s): ${anexos[1]}` };
  if (/técnico sênior/i.test(system)) {
    return {
      texto: JSON.stringify({
        resumo: 'Provável falha no flex do conector de carga.',
        causas: [{ causa: 'Flex de carga danificado', probabilidade: 'alta', explicacao: 'Sintoma típico de mau contato.' }, { causa: 'Bateria degradada', probabilidade: 'baixa', explicacao: 'Menos provável.' }],
        testes: ['Medir consumo com fonte', 'Testar com flex novo'],
        pecas: [{ descricao: 'Flex de carga', produto_id: null, preco_sugerido: 180 }],
        servicos: [{ descricao: 'Mão de obra troca de flex', preco_sugerido: 80 }],
        laudo: 'Constatado mau contato no conector de carga. Necessária a substituição do flex.',
        tempo_estimado: '1 hora',
        alertas: ['Verificar oxidação'],
      }),
    };
  }
  if (u.includes('responda somente com a palavra ok')) return { texto: 'OK' };
  if (/lento/.test(u)) return { texto: 'Esta resposta demora bastante para terminar de chegar porque é um teste de cancelamento '.repeat(8), lento: true };
  if (/cadastr/.test(u) && temFerramenta('criar_cliente')) return { ferramenta: { name: 'criar_cliente', input: { nome: 'Cliente IA Teste', telefone: '11911112222' } } };
  if (/(atrasad|ordens|os em andamento)/.test(u) && temFerramenta('buscar_ordens_servico')) return { texto: 'Vou verificar as ordens de serviço. ', ferramenta: { name: 'buscar_ordens_servico', input: { status: 'em_andamento' } } };
  if (/tela de estoque/.test(u) && temFerramenta('abrir_tela')) return { ferramenta: { name: 'abrir_tela', input: { tela: 'estoque' } } };
  if (/estoque/.test(u) && temFerramenta('buscar_produtos')) return { ferramenta: { name: 'buscar_produtos', input: { estoque_baixo: true } } };
  if (/(deu erro|travou)/.test(u) && temFerramenta('erros_recentes')) return { ferramenta: { name: 'erros_recentes', input: {} } };
  if (/relatório de serviços/.test(u) && temFerramenta('relatorio_servicos')) return { ferramenta: { name: 'relatorio_servicos', input: {} } };
  if (/ferramenta inexistente/.test(u)) return { ferramenta: { name: 'ferramenta_que_nao_existe', input: {} } };
  if (/entrada inválida/.test(u) && temFerramenta('criar_cliente')) return { ferramenta: { name: 'criar_cliente', input: { telefone: 123 } } };
  if (/recuse/.test(u)) return { recusa: true };
  if (/consultor de varejo/i.test(system)) return { texto: '## Resumo\nO período foi **positivo**.\n\n- Faturamento consistente\n- Margem saudável\n\n1. Reforçar estoque de acessórios\n2. Acompanhar OS atrasadas' };
  if (/placas de iPhone/i.test(system)) return { texto: '**Causa provável:** flex de carga (mic1).\n\n1. Trocar o flex\n2. Testar novamente' };
  if (/descrições curtas/i.test(system)) return { texto: 'Aparelho impecável, bateria saudável e garantia da loja. Pronto para uso!' };
  if (/redige laudos/i.test(system)) return { texto: 'Realizada a análise técnica. Constatado defeito no display, necessária a substituição.' };
  return { texto: `Você disse: ${limparContexto(ultimoUsuario).slice(0, 200)}` };
}

/* ------------------------------- Anthropic ------------------------------- */

async function anthropic(req, res, body) {
  const msgs = body.messages || [];
  const last = msgs[msgs.length - 1] || {};
  let resultadoFerramenta = null;
  let ferramentaAnterior = null;
  let ultimoUsuario = '';
  if (Array.isArray(last.content) && last.content.some((b) => b.type === 'tool_result')) {
    const tr = last.content.find((b) => b.type === 'tool_result');
    resultadoFerramenta = typeof tr.content === 'string' ? tr.content : JSON.stringify(tr.content);
    const prev = msgs[msgs.length - 2];
    ferramentaAnterior = (prev?.content || []).find?.((b) => b.type === 'tool_use')?.name || null;
  } else {
    const blocos = typeof last.content === 'string' ? [] : last.content || [];
    const anexos = blocos.filter((b) => b.type === 'image' || b.type === 'document').map((b) => `${b.type}:${b.source?.media_type}:${(b.source?.data || '').length > 20 ? 'ok' : 'vazio'}`);
    ultimoUsuario = (anexos.length ? `[anexos ${anexos.join(',')}] ` : '') + (typeof last.content === 'string' ? last.content : blocos.map((b) => b.text || '').join(''));
  }
  const system = Array.isArray(body.system) ? body.system.map((b) => b.text).join('\n') : body.system || '';
  const plano = roteiro({ system, ultimoUsuario, resultadoFerramenta, ferramentaAnterior, ferramentas: (body.tools || []).map((t) => t.name) });
  const id = 'msg_' + Math.random().toString(36).slice(2);
  const content = [];
  if (plano.texto) content.push({ type: 'text', text: plano.texto });
  if (plano.ferramenta) content.push({ type: 'tool_use', id: 'toolu_' + Math.random().toString(36).slice(2), name: plano.ferramenta.name, input: plano.ferramenta.input });
  const stop = plano.recusa ? 'refusal' : plano.ferramenta ? 'tool_use' : 'end_turn';
  const usage = { input_tokens: 120, output_tokens: 40 };

  if (!body.stream) {
    res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
    return res.end(JSON.stringify({ id, type: 'message', role: 'assistant', model: body.model, content, stop_reason: stop, stop_sequence: null, usage }));
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...cors });
  const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  ev('message_start', { message: { id, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 120, output_tokens: 1 } } });
  let idx = 0;
  for (const b of content) {
    if (b.type === 'text') {
      ev('content_block_start', { index: idx, content_block: { type: 'text', text: '' } });
      for (const p of pedacos(b.text)) {
        ev('content_block_delta', { index: idx, delta: { type: 'text_delta', text: p } });
        await sleep(plano.lento ? 120 : 8);
        if (res.destroyed) return;
      }
    } else {
      ev('content_block_start', { index: idx, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
      const json = JSON.stringify(b.input);
      for (let i = 0; i < json.length; i += 12) ev('content_block_delta', { index: idx, delta: { type: 'input_json_delta', partial_json: json.slice(i, i + 12) } });
    }
    ev('content_block_stop', { index: idx });
    idx++;
  }
  ev('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 40 } });
  ev('message_stop', {});
  res.end();
}

/* -------------------------------- OpenAI -------------------------------- */

async function openai(req, res, body) {
  const msgs = body.messages || [];
  const last = msgs[msgs.length - 1] || {};
  let resultadoFerramenta = null;
  let ferramentaAnterior = null;
  let ultimoUsuario = '';
  if (last.role === 'tool') {
    resultadoFerramenta = String(last.content);
    const prev = [...msgs].reverse().find((m) => m.role === 'assistant' && m.tool_calls);
    ferramentaAnterior = prev?.tool_calls?.[0]?.function?.name || null;
  } else if (Array.isArray(last.content)) {
    const anexos = last.content.filter((b) => b.type === 'image_url' || b.type === 'file').map((b) => (b.type === 'file' ? 'document:application/pdf:ok' : 'image:' + (b.image_url.url.match(/^data:([^;]+)/) || [])[1] + ':ok'));
    ultimoUsuario = (anexos.length ? `[anexos ${anexos.join(',')}] ` : '') + last.content.map((b) => b.text || '').join('');
  } else ultimoUsuario = String(last.content || '');
  const system = msgs.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const plano = roteiro({ system, ultimoUsuario, resultadoFerramenta, ferramentaAnterior, ferramentas: (body.tools || []).map((t) => t.function.name) });
  const id = 'chatcmpl-' + Math.random().toString(36).slice(2);
  const finish = plano.recusa ? 'content_filter' : plano.ferramenta ? 'tool_calls' : 'stop';
  if (!body.stream) {
    res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
    return res.end(JSON.stringify({ id, model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: plano.texto || null, ...(plano.ferramenta ? { tool_calls: [{ id: 'call_1', type: 'function', function: { name: plano.ferramenta.name, arguments: JSON.stringify(plano.ferramenta.input) } }] } : {}) }, finish_reason: finish }], usage: { prompt_tokens: 100, completion_tokens: 30 } }));
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...cors });
  const chunk = (delta, fr = null) => res.write(`data: ${JSON.stringify({ id, model: body.model, choices: [{ index: 0, delta, finish_reason: fr }] })}\n\n`);
  chunk({ role: 'assistant' });
  if (plano.texto)
    for (const p of pedacos(plano.texto)) {
      chunk({ content: p });
      await sleep(plano.lento ? 120 : 8);
      if (res.destroyed) return;
    }
  if (plano.ferramenta) {
    const args = JSON.stringify(plano.ferramenta.input);
    chunk({ tool_calls: [{ index: 0, id: 'call_' + Math.random().toString(36).slice(2), type: 'function', function: { name: plano.ferramenta.name, arguments: '' } }] });
    for (let i = 0; i < args.length; i += 10) chunk({ tool_calls: [{ index: 0, function: { arguments: args.slice(i, i + 10) } }] });
  }
  chunk({}, finish);
  if (body.stream_options?.include_usage) res.write(`data: ${JSON.stringify({ id, choices: [], usage: { prompt_tokens: 100, completion_tokens: 30 } })}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}

/* -------------------------------- Servidor -------------------------------- */

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/health') {
    res.writeHead(200, cors);
    return res.end('ok');
  }
  if (url.pathname === '/requests') {
    res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
    return res.end(JSON.stringify(recebidas.slice(-50)));
  }
  if (url.pathname === '/reset') {
    recebidas.length = 0;
    res.writeHead(200, cors);
    return res.end('ok');
  }
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', async () => {
    const isAnth = url.pathname.startsWith('/anthropic/');
    const isOA = url.pathname.startsWith('/openai/');
    const chave = isAnth ? req.headers['x-api-key'] : String(req.headers.authorization || '').replace(/^Bearer\s+/, '');
    let body = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {}
    recebidas.push({ path: url.pathname, method: req.method, headers: { 'x-api-key': req.headers['x-api-key'] ? '***' : undefined, 'anthropic-beta': req.headers['anthropic-beta'] }, body });
    if ((isAnth || isOA) && chave !== CHAVE) {
      res.writeHead(401, { 'Content-Type': 'application/json', ...cors });
      return res.end(JSON.stringify(isAnth ? { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } : { error: { message: 'Incorrect API key provided', type: 'invalid_request_error' } }));
    }
    // transcrição (Whisper, multipart/form-data): confere os campos e devolve um texto fixo
    if (isOA && url.pathname === '/openai/v1/audio/transcriptions') {
      const tipo = String(req.headers['content-type'] || '');
      const campo = (n) => new RegExp(`name="${n}"\\r\\n\\r\\n([^\\r]*)`).exec(raw)?.[1];
      const arquivo = /name="file"; filename="([^"]+)"\r\nContent-Type: ([^\r]+)/.exec(raw);
      recebidas[recebidas.length - 1].body = { multipart: tipo.startsWith('multipart/form-data; boundary='), model: campo('model'), language: campo('language'), prompt: campo('prompt'), arquivo: arquivo?.[1], tipoArquivo: arquivo?.[2], bytes: raw.length };
      if (!arquivo) {
        res.writeHead(400, { 'Content-Type': 'application/json', ...cors });
        return res.end(JSON.stringify({ error: { message: 'file is required' } }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
      return res.end(JSON.stringify({ text: ' Quais ordens estão atrasadas? ' }));
    }
    if (isAnth && url.pathname === '/anthropic/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
      return res.end(JSON.stringify({ data: [{ type: 'model', id: 'claude-teste-1', display_name: 'Claude Teste', created_at: '2026-01-01T00:00:00Z' }, { type: 'model', id: 'claude-teste-2', display_name: 'Claude Teste 2', created_at: '2026-01-01T00:00:00Z' }], has_more: false, first_id: 'claude-teste-1', last_id: 'claude-teste-2' }));
    }
    if (isAnth && url.pathname === '/anthropic/v1/messages') return anthropic(req, res, body);
    if (isOA && url.pathname === '/openai/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
      return res.end(JSON.stringify({ object: 'list', data: [{ id: 'gpt-teste-mini', object: 'model' }, { id: 'gpt-teste', object: 'model' }] }));
    }
    if (isOA && url.pathname === '/openai/v1/chat/completions') return openai(req, res, body);
    res.writeHead(404, { 'Content-Type': 'application/json', ...cors });
    res.end(JSON.stringify({ error: { message: 'not found' } }));
  });
});

server.listen(PORT, () => console.log(`IA simulada em http://localhost:${PORT}`));
