#!/usr/bin/env node
/**
 * Emissor fiscal SIMULADO para testes automatizados — imita a API v2 da Focus NFe conforme a documentação pública
 * (autenticação Basic com token, referência como chave de idempotência, NF-e assíncrona, NFC-e síncrona,
 * NFS-e Nacional, cancelamento, carta de correção, arquivos XML/DANFE) e as consultas públicas de CNPJ/CEP.
 * NÃO é a SEFAZ: serve só para provar o comportamento do app (duplicidade, queda de rede, rejeição, isolamento).
 *
 * Gatilhos de cenário no conteúdo da nota:
 *   - item com codigo_ncm "00000000"  → rejeição 778 (NCM inexistente);
 *   - item com codigo_produto "DEMORA" → o emissor autoriza, mas a resposta do envio demora mais que o tempo
 *     limite do app (simula queda da conexão depois do envio);
 *   - item com codigo_produto "FORA"   → o emissor responde 503 (fora do ar) e NÃO recebe a nota.
 * Tokens válidos: os de TOKENS abaixo (um por empresa e ambiente). GET /__requisicoes lista o que chegou.
 */
import http from 'node:http';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NOME_HOMOLOG = 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';

export const TOKENS = {
  tokenhomologacaoempresaA01: '11222333000181',
  tokenproducaoempresaA000001: '11222333000181',
  tokenhomologacaoempresaB01: '45723174000110',
};
export const TOKEN_MASTER = 'tokenmasterrevenda000000001';

export function criarFocusMock() {
  const notas = new Map(); // `${token}|${rota}|${ref}` -> nota
  const requisicoes = [];
  const empresas = new Map();
  let numero = 100;
  let atraso = 1500;

  const json = (res, status, corpo) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(corpo));
  };
  const tokenDe = (req) => {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Basic ')) return '';
    return Buffer.from(h.slice(6), 'base64').toString().split(':')[0];
  };
  const chave = (cnpj, modelo) => `29${new Date().toISOString().slice(2, 4)}${new Date().toISOString().slice(5, 7)}${cnpj}${modelo}001${String(numero).padStart(9, '0')}1${String(numero).padStart(8, '0')}7`;

  function autorizar(n) {
    numero++;
    const modelo = n.rota === 'nfce' ? '65' : '55';
    n.status = 'autorizado';
    n.numero = String(numero);
    n.serie = '1';
    if (n.rota === 'nfsen' || n.rota === 'nfse') {
      n.codigo_verificacao = 'AB12CD34';
      n.chave = `2927408${n.cnpj}${String(numero).padStart(30, '0')}`.slice(0, 50);
      n.url = `https://www.nfse.gov.br/consulta?chave=${n.chave}`;
      n.url_danfse = `/arquivos/${n.cnpj}/danfse-${n.ref}.pdf`;
      n.caminho_xml_nota_fiscal = `/arquivos/${n.cnpj}/nfse-${n.ref}.xml`;
    } else {
      n.chave = chave(n.cnpj, modelo);
      n.caminho_xml_nota_fiscal = `/arquivos/${n.cnpj}/${n.chave}-nfe.xml`;
      n.caminho_danfe = n.rota === 'nfce' ? `/notas_fiscais_consumidor/NFCe${n.chave}.html` : `/arquivos/${n.cnpj}/${n.chave}.pdf`;
      n.status_sefaz = '100';
      n.mensagem_sefaz = 'Autorizado o uso da NF-e';
      n.protocolo = `1292400${String(numero).padStart(8, '0')}`;
    }
  }

  function validar(rota, corpo, homologacao) {
    const itens = corpo.items || [];
    if (rota === 'nfe' || rota === 'nfce') {
      if (!itens.length) return 'Nenhum item informado';
      if (homologacao && corpo.nome_destinatario && corpo.nome_destinatario !== NOME_HOMOLOG) return '598 - Rejeição: NF-e emitida em ambiente de homologação com Razão Social do destinatário diferente de NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';
      if (rota === 'nfce' && corpo.local_destino && String(corpo.local_destino) !== '1') return '707 - Rejeição: NFC-e para operação interestadual ou com o exterior';
      const soma = Math.round(itens.reduce((t, i) => t + Number(i.valor_bruto) - Number(i.valor_desconto || 0), 0) * 100) / 100;
      const pag = Math.round((corpo.formas_pagamento || []).reduce((t, p) => t + Number(p.valor_pagamento), 0) * 100) / 100;
      if (corpo.valor_total !== undefined && Math.abs(Number(corpo.valor_total) - soma) > 0.001) return '598 - Rejeição: total da nota difere do somatório dos itens';
      if (rota === 'nfce' && pag + 0.001 < soma) return '866 - Rejeição: ausência de troco quando o valor dos pagamentos informados for maior que o total da nota';
      for (const i of itens) for (const c of ['cfop', 'codigo_ncm', 'icms_situacao_tributaria', 'pis_situacao_tributaria', 'cofins_situacao_tributaria']) if (!i[c]) return `campo ${c} obrigatório no item ${i.numero_item}`;
    }
    if (rota === 'nfsen') for (const c of ['cnpj_prestador', 'serie_dps', 'numero_dps', 'codigo_municipio_emissora', 'codigo_tributacao_nacional_iss', 'descricao_servico', 'valor_servico', 'codigo_opcao_simples_nacional']) if (corpo[c] === undefined || corpo[c] === '') return `campo ${c} obrigatório`;
    return null;
  }

  const visao = (n) => {
    const o = { cnpj_emitente: n.cnpj, ref: n.ref, status: n.status };
    for (const k of ['status_sefaz', 'mensagem_sefaz', 'numero', 'serie', 'caminho_xml_nota_fiscal', 'caminho_danfe', 'caminho_xml_cancelamento', 'codigo_verificacao', 'url', 'url_danfse', 'protocolo', 'erros']) if (n[k] !== undefined) o[k] = n[k];
    if (n.chave && n.rota !== 'nfsen' && n.rota !== 'nfse') o[n.rota === 'nfce' ? 'chave_nfe' : 'chave_nfe'] = `${n.rota === 'nfce' ? 'NFe' : 'NFe'}${n.chave}`;
    return o;
  };

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let corpo = '';
    for await (const c of req) corpo += c;
    let body = {};
    try {
      body = corpo ? JSON.parse(corpo) : {};
    } catch {
      body = {};
    }
    requisicoes.push({ metodo: req.method, caminho: url.pathname, ref: url.searchParams.get('ref'), corpo: body, temAuth: !!req.headers.authorization });
    const p = url.pathname;

    // ---- utilidades dos testes
    if (p === '/__requisicoes') return json(res, 200, requisicoes);
    if (p === '/__limpar') {
      requisicoes.length = 0;
      notas.clear();
      return json(res, 200, { ok: true });
    }
    if (p === '/__atraso') {
      atraso = Number(url.searchParams.get('ms') || 1500);
      return json(res, 200, { ok: true });
    }

    // ---- consultas públicas
    let m;
    if ((m = /^\/(?:consulta\/)?brasilapi\/api\/cnpj\/v1\/(\d{14})$/.exec(p))) {
      if (m[1] !== '11222333000181') return json(res, 404, { message: 'CNPJ não encontrado' });
      return json(res, 200, {
        cnpj: m[1], razao_social: 'LOJA DE CELULARES TESTE LTDA', nome_fantasia: 'CELL TESTE', descricao_situacao_cadastral: 'ATIVA',
        descricao_tipo_de_logradouro: 'AVENIDA', logradouro: 'SETE DE SETEMBRO', numero: '100', complemento: 'LOJA 2', bairro: 'CENTRO', municipio: 'SALVADOR', uf: 'BA', cep: '40060001',
        codigo_municipio_ibge: 2927408, cnae_fiscal: 9512600, cnae_fiscal_descricao: 'Reparação e manutenção de equipamentos de comunicação', opcao_pelo_simples: true, opcao_pelo_mei: false, email: 'contato@cellteste.com.br', ddd_telefone_1: '7133334444',
      });
    }
    if ((m = /^\/(?:consulta\/)?cnpja\/office\/(\d{14})$/.exec(p))) return json(res, 200, { registrations: m[1] === '11222333000181' ? [{ state: 'BA', number: '123.456.789', enabled: true }] : [] });
    if ((m = /^\/(?:consulta\/)?viacep\/ws\/(\d{8})\/json\/$/.exec(p))) return json(res, 200, m[1] === '40060001' ? { logradouro: 'Avenida Sete de Setembro', bairro: 'Centro', localidade: 'Salvador', uf: 'BA', ibge: '2927408' } : { erro: true });

    // ---- arquivos
    if (p.startsWith('/arquivos/') || p.startsWith('/notas_fiscais_consumidor/')) {
      if (p.endsWith('.xml')) {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        return res.end(`<?xml version="1.0"?><nfeProc><protNFe><infProt><chNFe>${p}</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>`);
      }
      if (p.endsWith('.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end('<html><body><h1>DANFE NFC-e</h1><p>Documento auxiliar da nota fiscal de consumidor eletrônica</p></body></html>');
      }
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      return res.end(Buffer.from('%PDF-1.4\n% DANFE simulado\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'));
    }

    // ---- API v2 (autenticada)
    const token = tokenDe(req);
    if (p.startsWith('/v2/empresas')) {
      if (token !== TOKEN_MASTER) return json(res, 401, { codigo: 'nao_autorizado', mensagem: 'HTTP Basic: Access denied.' });
      if (req.method === 'GET') return json(res, 200, [...empresas.values()].filter((e) => e.cnpj === url.searchParams.get('cnpj')));
      const id = (m = /^\/v2\/empresas\/(\d+)$/.exec(p)) ? Number(m[1]) : empresas.size + 1;
      const e = { ...(empresas.get(id) || {}), ...body, id, token_homologacao: `tokenhomologacaorevenda${id}0001`, token_producao: `tokenproducaorevenda${id}000001`, certificado_valido_ate: body.arquivo_certificado_base64 ? '2027-08-31T23:59:59-03:00' : undefined, certificado_cnpj: body.arquivo_certificado_base64 ? body.cnpj : undefined };
      empresas.set(id, e);
      TOKENS[e.token_homologacao] = e.cnpj;
      return json(res, 200, e);
    }
    const cnpj = TOKENS[token];
    if (!cnpj) {
      res.writeHead(401, { 'Content-Type': 'text/html' });
      return res.end('HTTP Basic: Access denied.\n');
    }
    const homologacao = token.includes('homologacao');
    const rotaRef = /^\/v2\/(nfe|nfce|nfsen|nfse)(?:\/([^/]+))?(\/carta_correcao)?$/.exec(p);
    if (!rotaRef) return json(res, 404, { codigo: 'nao_encontrado', mensagem: 'Rota não encontrada' });
    const [, rota, refPath, cce] = rotaRef;

    if (req.method === 'POST' && !refPath) {
      const ref = url.searchParams.get('ref') || '';
      if (!/^[A-Za-z0-9]+$/.test(ref)) return json(res, 422, { codigo: 'erro_validacao', mensagem: 'Referência inválida: use apenas letras e números' });
      const k = `${token}|${rota}|${ref}`;
      const ex = notas.get(k);
      if (ex && ex.status !== 'erro_autorizacao') return json(res, 422, { codigo: 'already_processed', mensagem: 'Já existe uma nota com esta referência' });
      const itens = body.items || [];
      if (itens.some((i) => i.codigo_produto === 'FORA')) return json(res, 503, { codigo: 'indisponivel', mensagem: 'Serviço temporariamente indisponível' });
      const erroValidacao = validar(rota, body, homologacao);
      if (erroValidacao && !/^\d{3} - /.test(erroValidacao)) return json(res, 422, { codigo: 'erro_validacao', mensagem: erroValidacao });
      const n = { token, rota, ref, cnpj, corpo: body, status: 'processando_autorizacao', consultas: 0 };
      if (ex) n.numero = ex.numero;
      notas.set(k, n);
      const rejeitar = erroValidacao || (itens.some((i) => i.codigo_ncm === '00000000') ? '778 - Rejeição: Informado NCM inexistente' : null);
      const definir = () => {
        if (rejeitar) {
          n.status = 'erro_autorizacao';
          n.status_sefaz = rejeitar.slice(0, 3);
          n.mensagem_sefaz = rejeitar.slice(6);
        } else autorizar(n);
      };
      if (itens.some((i) => i.codigo_produto === 'DEMORA')) {
        definir(); // o emissor recebeu e autorizou…
        await sleep(atraso); // …mas a resposta chega tarde demais para o app
        return json(res, 202, visao(n));
      }
      if (rota === 'nfce') {
        definir();
        return json(res, 201, visao(n));
      }
      n.definir = definir; // NF-e / NFS-e: assíncrona — o resultado aparece na consulta
      return json(res, 202, visao(n));
    }

    const k = `${token}|${rota}|${refPath}`;
    const n = notas.get(k);
    if (!n) return json(res, 404, { codigo: 'nao_encontrado', mensagem: 'Nota fiscal não encontrada' });

    if (req.method === 'GET') {
      if (n.definir) {
        n.definir();
        delete n.definir;
      }
      return json(res, 200, visao(n));
    }
    if (req.method === 'DELETE') {
      if (n.status !== 'autorizado') return json(res, 422, { codigo: 'requisicao_invalida', mensagem: 'Apenas notas autorizadas podem ser canceladas' });
      if (!body.justificativa || body.justificativa.length < 15) return json(res, 200, { status: 'erro_cancelamento', status_sefaz: '215', mensagem_sefaz: 'Rejeição: justificativa com menos de 15 caracteres' });
      n.status = 'cancelado';
      n.status_sefaz = '135';
      n.mensagem_sefaz = 'Evento registrado e vinculado a NF-e';
      n.caminho_xml_cancelamento = `/arquivos/${n.cnpj}/${n.chave || n.ref}-can.xml`;
      return json(res, 200, visao(n));
    }
    if (req.method === 'POST' && cce) {
      if (n.status !== 'autorizado') return json(res, 422, { codigo: 'requisicao_invalida', mensagem: 'Nota não autorizada' });
      n.cces = (n.cces || 0) + 1;
      return json(res, 200, { status: 'autorizado', status_sefaz: '135', mensagem_sefaz: 'Evento registrado', caminho_xml_carta_correcao: `/arquivos/${n.cnpj}/${n.chave}-cce${n.cces}.xml`, numero_carta_correcao: n.cces });
    }
    return json(res, 405, { mensagem: 'método não suportado' });
  });

  return {
    servidor,
    requisicoes,
    notas,
    iniciar: (porta = 0) => new Promise((r) => servidor.listen(porta, '127.0.0.1', () => r(`http://127.0.0.1:${servidor.address().port}`))),
    parar: () => new Promise((r) => servidor.close(() => r())),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const m = criarFocusMock();
  m.iniciar(Number(process.env.FOCUS_MOCK_PORT || 4610)).then((u) => console.log(`Emissor fiscal simulado em ${u}`));
}
