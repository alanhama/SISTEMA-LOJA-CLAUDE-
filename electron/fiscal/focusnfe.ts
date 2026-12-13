/**
 * Emissor Focus NFe (https://focusnfe.com.br/doc/) — implementação da camada de provedor.
 * Contrato usado (documentação pública da API v2):
 *  - autenticação HTTP Basic: token da empresa como usuário, senha vazia; um token por empresa e por ambiente;
 *  - homologação https://homologacao.focusnfe.com.br · produção https://api.focusnfe.com.br;
 *  - NF-e   POST /v2/nfe?ref=  (assíncrona) · GET /v2/nfe/{ref}?completa=0 · DELETE /v2/nfe/{ref} · POST /v2/nfe/{ref}/carta_correcao
 *  - NFC-e  POST /v2/nfce?ref= (síncrona)   · GET /v2/nfce/{ref}          · DELETE /v2/nfce/{ref}
 *  - NFS-e Nacional POST /v2/nfsen?ref= · GET /v2/nfsen/{ref} · DELETE /v2/nfsen/{ref}
 *  - NFS-e municipal POST /v2/nfse?ref= · GET /v2/nfse/{ref} · DELETE /v2/nfse/{ref}
 *  - a referência (ref) é a chave de idempotência: única por token, só letras e números; depois de autorizada fica
 *    presa àquela nota para sempre; depois de rejeitada pode ser reenviada corrigida.
 *  - 422 "already_processed"/"pending_operation"/"Já existe" = o emissor já recebeu esta referência → consultar.
 * O token nunca vai para a interface nem para os logs; as respostas guardadas no histórico são resumidas.
 */
import type { DocumentoFiscal, EmpresaFiscal, ItemNota, ModeloDoc, NotaMercadoria, NotaServico, Operacao, StatusFiscal } from './tipos';
import { ErroProvedor, type ContextoProvedor, type ProvedorFiscal, type RespostaProvedor } from './provedor';
import { soDigitos } from './validacao';

export const URL_FOCUS = { homologacao: 'https://homologacao.focusnfe.com.br', producao: 'https://api.focusnfe.com.br' } as const;
export const NOME_HOMOLOGACAO = 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';
export const ITEM_HOMOLOGACAO_NFCE = 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';
/** Salvador (BA): a NFS-e municipal ("Nota Salvador") não aceita cancelamento pela API — só no portal da prefeitura */
const MUNICIPIOS_CANCELAMENTO_SO_PORTAL = ['2927408'];

/** Endereço do emissor. Só os testes automáticos podem apontar para um servidor local (127.0.0.1/localhost). */
export function baseUrl(ambiente: ContextoProvedor['ambiente']) {
  const teste = process.env.CELLTECH_FOCUS_URL;
  if (teste && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(teste.replace(/\/$/, ''))) return teste.replace(/\/$/, '');
  return URL_FOCUS[ambiente];
}

const rota = (doc: Pick<DocumentoFiscal, 'modelo'>, e: EmpresaFiscal) => (doc.modelo === 'nfse' ? (e.nfse.padrao === 'nacional' ? 'nfsen' : 'nfse') : doc.modelo);
const r2 = (n: number) => Math.round(n * 100) / 100;
const tempoLimite = () => Number(process.env.CELLTECH_FISCAL_TIMEOUT_MS || 30000);

type Json = Record<string, any>;

async function requisicao(ctx: ContextoProvedor, metodo: 'GET' | 'POST' | 'DELETE' | 'PUT', caminho: string, corpo?: unknown, opcoes: { binario?: boolean; base?: string } = {}) {
  const url = /^https?:\/\//.test(caminho) ? caminho : `${opcoes.base || baseUrl(ctx.ambiente)}${caminho}`;
  const base = opcoes.base || baseUrl(ctx.ambiente);
  // compara a ORIGEM inteira (protocolo + host + porta): "https://api.focusnfe.com.br.outro.site" não é o emissor
  let mesmoHost = false;
  try {
    mesmoHost = new URL(url).origin === new URL(base).origin;
  } catch {
    throw new ErroProvedor('Endereço de arquivo inválido recusado.', 'outro');
  }
  if (!mesmoHost && !url.startsWith('https://')) throw new ErroProvedor('Endereço de arquivo inseguro recusado.', 'outro');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), tempoLimite());
  let resp: Response;
  try {
    resp = await fetch(url, {
      method: metodo,
      signal: ctrl.signal,
      headers: {
        // o token só vai para o próprio emissor (arquivos públicos em outro endereço são baixados sem ele)
        ...(mesmoHost ? { Authorization: `Basic ${Buffer.from(`${ctx.token}:`).toString('base64')}` } : {}),
        Accept: opcoes.binario ? '*/*' : 'application/json',
        ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
  } catch (err) {
    const abortado = (err as Error)?.name === 'AbortError';
    throw new ErroProvedor(abortado ? 'Tempo esgotado esperando o emissor.' : `Sem conexão com o emissor (${(err as Error)?.message || 'rede'}).`, abortado ? 'tempo' : 'rede');
  } finally {
    clearTimeout(t);
  }
  if (opcoes.binario && resp.ok) return { status: resp.status, json: {} as Json, bin: Buffer.from(await resp.arrayBuffer()) };
  const texto = await resp.text().catch(() => '');
  let json: Json = {};
  try {
    json = texto ? JSON.parse(texto) : {};
  } catch {
    json = { mensagem: texto.slice(0, 300) };
  }
  return { status: resp.status, json, bin: undefined as Buffer | undefined };
}

function mensagemDe(j: Json): string {
  const erros = Array.isArray(j.erros) ? j.erros.map((x: Json) => [x.codigo, x.mensagem, x.correcao && `Correção sugerida: ${x.correcao}`].filter(Boolean).join(' - ')).join('; ') : '';
  const sefaz = j.status_sefaz && j.mensagem_sefaz ? `${j.status_sefaz} - ${j.mensagem_sefaz}` : j.mensagem_sefaz;
  return [sefaz, erros, !sefaz && !erros ? j.mensagem : ''].filter(Boolean).join(' · ');
}

/** Erros HTTP → tipos que o serviço sabe tratar (rede/tempo = consultar antes de reenviar). */
function erroHttp(status: number, j: Json): ErroProvedor {
  const msg = mensagemDe(j) || `Resposta ${status} do emissor.`;
  const cod = String(j.codigo || '');
  if (status === 401) return new ErroProvedor('HTTP Basic: Access denied — token recusado pelo emissor.', 'autenticacao', status);
  if (status === 403) return new ErroProvedor(`permissao_negada: ${msg}`, 'autenticacao', status);
  if (status === 404) return new ErroProvedor(msg, 'nao_encontrado', status);
  if (status === 429) return new ErroProvedor('429 — muitas requisições ao emissor.', 'limite', status);
  if (status === 422 && (/already_processed|pending_operation|em_processamento/.test(cod) || /j[aá] existe|j[aá] foi|already/i.test(msg))) return new ErroProvedor(msg, 'conflito', status, resumo(j));
  if (status >= 500) return new ErroProvedor(`Emissor indisponível (${status}).`, 'indisponivel', status);
  return new ErroProvedor(msg, 'validacao', status, resumo(j));
}

const STATUS: Record<string, StatusFiscal> = {
  processando_autorizacao: 'processando',
  autorizado: 'autorizado',
  erro_autorizacao: 'rejeitado',
  negado: 'rejeitado',
  denegado: 'denegado',
  cancelado: 'cancelado',
  substituido: 'cancelado',
  erro_cancelamento: 'autorizado',
};

function resumo(j: Json) {
  const r: Json = {};
  for (const k of ['status', 'status_sefaz', 'mensagem_sefaz', 'numero', 'serie', 'codigo', 'mensagem', 'codigo_verificacao']) if (j[k] !== undefined) r[k] = j[k];
  if (Array.isArray(j.erros)) r.erros = j.erros.slice(0, 10);
  return r;
}

const absoluto = (base: string, c?: string) => (!c ? undefined : /^https?:\/\//.test(c) ? c : `${base}${c.startsWith('/') ? '' : '/'}${c}`);

export function mapearResposta(j: Json, base: string): RespostaProvedor {
  const st = String(j.status || '');
  const chaveBruta = j.chave_nfe || j.chave_nfce || j.chave || (typeof j.url === 'string' && /[?&]chave=(\d{44,50})/.exec(j.url)?.[1]) || '';
  const proto = j.protocolo || j.protocolo_nota_fiscal?.numero_protocolo;
  return {
    status: STATUS[st] || (st ? 'erro' : 'processando'),
    statusProvedor: st,
    mensagem: st === 'autorizado' || st === 'processando_autorizacao' || st === 'cancelado' ? undefined : mensagemDe(j) || undefined,
    numero: j.numero != null ? String(j.numero) : undefined,
    serie: j.serie != null ? String(j.serie) : undefined,
    chave: soDigitos(chaveBruta) || undefined,
    protocolo: proto != null ? String(proto) : undefined,
    codigoVerificacao: j.codigo_verificacao != null ? String(j.codigo_verificacao) : undefined,
    urls: {
      xml: absoluto(base, j.caminho_xml_nota_fiscal),
      pdf: absoluto(base, j.caminho_danfe || j.url_danfse || j.caminho_pdf_nota_fiscal),
      xmlCancelamento: absoluto(base, j.caminho_xml_cancelamento),
    },
    resumo: resumo(j),
  };
}

// ---------------------------------------------------------------- montagem do JSON de cada modelo

function destinatarioNFe(n: NotaMercadoria, homologacao: boolean): Json {
  const d = n.destinatario;
  if (!d) return {};
  const o: Json = { nome_destinatario: homologacao ? NOME_HOMOLOGACAO : d.nome.slice(0, 60) };
  if (d.cnpj) o.cnpj_destinatario = d.cnpj;
  if (d.cpf) o.cpf_destinatario = d.cpf;
  o.indicador_inscricao_estadual_destinatario = d.inscricaoEstadual ? '1' : '9';
  if (d.inscricaoEstadual) o.inscricao_estadual_destinatario = d.inscricaoEstadual;
  if (d.email) o.email_destinatario = d.email;
  if (d.telefone) o.telefone_destinatario = soDigitos(d.telefone);
  const e = d.endereco;
  if (e?.logradouro) {
    Object.assign(o, {
      logradouro_destinatario: e.logradouro,
      numero_destinatario: e.numero || 'S/N',
      bairro_destinatario: e.bairro,
      municipio_destinatario: e.municipio,
      uf_destinatario: e.uf,
      cep_destinatario: soDigitos(e.cep),
      pais_destinatario: 'Brasil',
    });
    if (e.complemento) o.complemento_destinatario = e.complemento;
    if (e.codigoMunicipio) o.codigo_municipio_destinatario = e.codigoMunicipio;
  }
  return o;
}

function itemFocus(i: ItemNota, modelo: 'nfe' | 'nfce', homologacao: boolean, primeiro: boolean, regime: EmpresaFiscal['regime']): Json {
  const o: Json = {
    numero_item: i.numero,
    codigo_produto: i.codigo,
    descricao: homologacao && modelo === 'nfce' && primeiro ? ITEM_HOMOLOGACAO_NFCE : i.descricao,
    cfop: i.cfop,
    codigo_ncm: i.ncm,
    unidade_comercial: i.unidade,
    quantidade_comercial: i.quantidade,
    valor_unitario_comercial: i.valorUnitario,
    valor_bruto: i.valorBruto,
    unidade_tributavel: i.unidade,
    quantidade_tributavel: i.quantidade,
    valor_unitario_tributavel: i.valorUnitario,
    codigo_barras_comercial: 'SEM GTIN',
    codigo_barras_tributavel: 'SEM GTIN',
    inclui_no_total: 1,
    icms_origem: i.origemMercadoria,
    icms_situacao_tributaria: i.icmsSituacao,
    pis_situacao_tributaria: i.pisSituacao,
    cofins_situacao_tributaria: i.cofinsSituacao,
  };
  if (i.cest) o.cest = i.cest;
  if (i.desconto > 0) o.valor_desconto = i.desconto;
  if (i.informacoesAdicionais) o.informacoes_adicionais_item = i.informacoesAdicionais.slice(0, 500);
  // ICMS próprio só quando o contador informou a alíquota (regime normal, CST 00/20) ou o crédito do Simples (CSOSN 101)
  if (i.icmsAliquota !== undefined && i.icmsAliquota > 0) {
    const base = r2(i.valorBruto - i.desconto);
    if (regime === 'normal' && ['00', '20'].includes(i.icmsSituacao)) Object.assign(o, { icms_modalidade_base_calculo: 3, icms_base_calculo: base, icms_aliquota: i.icmsAliquota, icms_valor: r2((base * i.icmsAliquota) / 100) });
    if (i.icmsSituacao === '101') Object.assign(o, { icms_aliquota_credito_simples: i.icmsAliquota, icms_valor_credito_simples: r2((base * i.icmsAliquota) / 100) });
  }
  return o;
}

export function payloadMercadoria(e: EmpresaFiscal, n: NotaMercadoria, ambiente: ContextoProvedor['ambiente']): Json {
  const homologacao = ambiente === 'homologacao';
  const produtos = r2(n.itens.reduce((t, i) => t + i.valorBruto, 0));
  const desconto = r2(n.itens.reduce((t, i) => t + i.desconto, 0));
  const o: Json = {
    natureza_operacao: n.naturezaOperacao.slice(0, 60),
    data_emissao: n.dataEmissao,
    tipo_documento: n.tipoDocumento,
    finalidade_emissao: n.finalidade,
    local_destino: n.localDestino,
    consumidor_final: n.consumidorFinal ? 1 : 0,
    presenca_comprador: n.presenca,
    modalidade_frete: 9,
    cnpj_emitente: e.cnpj,
    ...destinatarioNFe(n, homologacao),
    items: n.itens.map((i, k) => itemFocus(i, n.modelo, homologacao, k === 0, e.regime)),
    valor_produtos: produtos,
    valor_desconto: desconto,
    valor_total: r2(produtos - desconto),
    formas_pagamento: n.pagamentos.map((p) => {
      const f: Json = { forma_pagamento: p.forma, valor_pagamento: p.valor };
      if (['03', '04', '17'].includes(p.forma)) f.tipo_integracao = 2; // maquininha não integrada ao sistema
      if (p.forma === '99') f.descricao_pagamento = (p.descricao || 'Outros').slice(0, 60);
      return f;
    }),
  };
  if (n.informacoesAdicionais) o.informacoes_adicionais_contribuinte = n.informacoesAdicionais.slice(0, 2000);
  if (n.chavesReferenciadas?.length) o.notas_referenciadas = n.chavesReferenciadas.map((c) => ({ chave_nfe: c }));
  if (n.modelo === 'nfce') {
    // NFC-e: sempre consumidor final não contribuinte, dentro do estado, sem frete; destinatário opcional
    o.consumidor_final = 1;
    o.local_destino = 1;
    o.indicador_inscricao_estadual_destinatario = '9';
    delete o.inscricao_estadual_destinatario;
  }
  return o;
}

const opcaoSimples = (r: EmpresaFiscal['regime']) => (r === 'mei' ? 2 : r === 'simples' || r === 'simples_excesso' ? 3 : 1);

export function payloadServicoNacional(e: EmpresaFiscal, n: NotaServico, dps: { serie: string; numero: number }): Json {
  const t = n.tomador;
  const o: Json = {
    data_emissao: n.dataEmissao,
    data_competencia: n.dataEmissao.slice(0, 10),
    serie_dps: Number(soDigitos(dps.serie) || 1),
    numero_dps: dps.numero,
    emitente_dps: 1,
    codigo_municipio_emissora: e.endereco.codigoMunicipio,
    cnpj_prestador: e.cnpj,
    inscricao_municipal_prestador: soDigitos(e.inscricaoMunicipal) || undefined,
    codigo_opcao_simples_nacional: opcaoSimples(e.regime),
    regime_especial_tributacao: 0,
    codigo_municipio_prestacao: n.codigoMunicipioPrestacao || e.endereco.codigoMunicipio,
    codigo_tributacao_nacional_iss: soDigitos(n.codigoTributacaoNacional),
    descricao_servico: n.discriminacao,
    valor_servico: r2(n.valorServicos),
    tributacao_iss: 1,
    tipo_retencao_iss: n.issRetido ? 2 : 1,
  };
  if (e.regime === 'simples') o.regime_tributario_simples_nacional = 1;
  if (e.regime === 'simples_excesso') o.regime_tributario_simples_nacional = 2;
  if (n.codigoTributarioMunicipio) o.codigo_tributacao_municipal_iss = n.codigoTributarioMunicipio;
  if (n.desconto > 0) o.desconto_incondicionado = r2(n.desconto);
  // fora do Simples a alíquota do município vai na nota; no Simples o ISS segue a tabela do Simples
  if (e.regime === 'normal' && n.aliquotaIss !== undefined) o.percentual_aliquota_relativa_municipio = n.aliquotaIss;
  if (t) {
    if (t.cnpj) o.cnpj_tomador = t.cnpj;
    if (t.cpf) o.cpf_tomador = t.cpf;
    o.razao_social_tomador = t.nome.slice(0, 150);
    if (t.email) o.email_tomador = t.email;
    if (t.telefone) o.telefone_tomador = soDigitos(t.telefone);
    const en = t.endereco;
    if (en?.logradouro && en.codigoMunicipio)
      Object.assign(o, { logradouro_tomador: en.logradouro, numero_tomador: en.numero || 'S/N', complemento_tomador: en.complemento || undefined, bairro_tomador: en.bairro, codigo_municipio_tomador: en.codigoMunicipio, cep_tomador: soDigitos(en.cep) });
  }
  return JSON.parse(JSON.stringify(o));
}

export function payloadServicoMunicipal(e: EmpresaFiscal, n: NotaServico): Json {
  const t = n.tomador;
  const o: Json = {
    data_emissao: n.dataEmissao,
    natureza_operacao: '1',
    optante_simples_nacional: e.regime !== 'normal',
    prestador: { cnpj: e.cnpj, inscricao_municipal: soDigitos(e.inscricaoMunicipal), codigo_municipio: e.endereco.codigoMunicipio },
    servico: {
      valor_servicos: r2(n.valorServicos),
      iss_retido: n.issRetido,
      item_lista_servico: n.itemListaServico,
      codigo_tributario_municipio: n.codigoTributarioMunicipio || undefined,
      aliquota: n.aliquotaIss,
      discriminacao: n.discriminacao,
      codigo_municipio: n.codigoMunicipioPrestacao || e.endereco.codigoMunicipio,
      desconto_incondicionado: n.desconto > 0 ? r2(n.desconto) : undefined,
    },
  };
  if (t) {
    o.tomador = { cpf: t.cpf, cnpj: t.cnpj, razao_social: t.nome.slice(0, 115), email: t.email, telefone: t.telefone ? soDigitos(t.telefone) : undefined };
    const en = t.endereco;
    if (en?.logradouro) o.tomador.endereco = { logradouro: en.logradouro, numero: en.numero || 'S/N', complemento: en.complemento, bairro: en.bairro, codigo_municipio: en.codigoMunicipio, uf: en.uf, cep: soDigitos(en.cep) };
  }
  return JSON.parse(JSON.stringify(o));
}

export function payload(e: EmpresaFiscal, doc: DocumentoFiscal): Json {
  const n = doc.nota;
  if (n.modelo !== 'nfse') return payloadMercadoria(e, n, doc.ambiente);
  if (e.nfse.padrao === 'nacional') {
    if (!doc.dps) throw new ErroProvedor('Falta a numeração da DPS desta nota de serviço.', 'validacao');
    return payloadServicoNacional(e, n, doc.dps);
  }
  return payloadServicoMunicipal(e, n);
}

// ---------------------------------------------------------------- provedor

export const focusNFe: ProvedorFiscal = {
  id: 'focusnfe',
  nome: 'Focus NFe',

  suporta(modelo: ModeloDoc, operacao: Operacao) {
    if (modelo === 'nfce' && operacao !== 'venda' && operacao !== 'pecas_os') return 'NFC-e só serve para venda ao consumidor final. Para esta operação use NF-e.';
    if (modelo === 'nfse' && operacao !== 'servico_os') return 'NFS-e é só para serviço (mão de obra).';
    if (modelo !== 'nfse' && operacao === 'servico_os') return 'Serviço vai em NFS-e, não em nota de mercadoria.';
    if ((operacao === 'compra_usado_pf' || operacao === 'devolucao_venda') && modelo !== 'nfe') return 'Entrada de usado e devolução só por NF-e (modelo 55).';
    return null;
  },

  async testarAcesso(ctx) {
    // consulta uma referência que não existe: 404 = token aceito; 401/403 = token errado
    const r = await requisicao(ctx, 'GET', '/v2/nfe/celltechtesteacesso0?completa=0');
    if (r.status === 404 || r.status === 200) return { ok: true, mensagem: `Acesso ao emissor confirmado (${ctx.ambiente === 'producao' ? 'produção' : 'homologação'}).` };
    if (r.status === 401) return { ok: false, mensagem: 'O emissor recusou o token. Confira se colou o token certo (homologação ou produção) desta empresa.' };
    if (r.status === 403) return { ok: false, mensagem: 'Este token não tem permissão. Confira no painel do emissor se a empresa está habilitada.' };
    throw erroHttp(r.status, r.json);
  },

  async emitir(ctx, doc) {
    const caminho = `/v2/${rota(doc, ctx.empresa)}?ref=${encodeURIComponent(doc.ref)}`;
    const r = await requisicao(ctx, 'POST', caminho, payload(ctx.empresa, doc));
    if (r.status >= 200 && r.status < 300) return mapearResposta(r.json, baseUrl(ctx.ambiente));
    throw erroHttp(r.status, r.json);
  },

  async consultar(ctx, doc) {
    const rt = rota(doc, ctx.empresa);
    const r = await requisicao(ctx, 'GET', `/v2/${rt}/${encodeURIComponent(doc.ref)}${rt === 'nfe' || rt === 'nfce' ? '?completa=0' : ''}`);
    if (r.status === 404) return null;
    if (r.status >= 200 && r.status < 300) return mapearResposta(r.json, baseUrl(ctx.ambiente));
    throw erroHttp(r.status, r.json);
  },

  async cancelar(ctx, doc, justificativa) {
    if (doc.modelo === 'nfse' && ctx.empresa.nfse.padrao === 'municipal' && MUNICIPIOS_CANCELAMENTO_SO_PORTAL.includes(ctx.empresa.endereco.codigoMunicipio || ''))
      throw new ErroProvedor('Nesta prefeitura a NFS-e só pode ser cancelada no portal da prefeitura. Cancele lá e depois clique em "Consultar".', 'validacao');
    const r = await requisicao(ctx, 'DELETE', `/v2/${rota(doc, ctx.empresa)}/${encodeURIComponent(doc.ref)}`, { justificativa });
    if (r.status >= 200 && r.status < 300) {
      const m = mapearResposta(r.json, baseUrl(ctx.ambiente));
      if (r.json.status === 'erro_cancelamento') m.mensagem = mensagemDe(r.json) || 'O cancelamento foi recusado.';
      return m;
    }
    throw erroHttp(r.status, r.json);
  },

  async cartaCorrecao(ctx, doc, correcao) {
    const r = await requisicao(ctx, 'POST', `/v2/nfe/${encodeURIComponent(doc.ref)}/carta_correcao`, { correcao });
    if (r.status >= 200 && r.status < 300 && r.json.status !== 'erro_autorizacao')
      return { ok: true, mensagem: 'Carta de correção registrada.', urls: { xml: absoluto(baseUrl(ctx.ambiente), r.json.caminho_xml_carta_correcao), pdf: absoluto(baseUrl(ctx.ambiente), r.json.caminho_pdf_carta_correcao) } };
    return { ok: false, mensagem: mensagemDe(r.json) || `Resposta ${r.status} do emissor.` };
  },

  async baixar(ctx, url) {
    const r = await requisicao(ctx, 'GET', url, undefined, { binario: true });
    if (r.bin) return r.bin;
    throw erroHttp(r.status, r.json);
  },
};

// ---------------------------------------------------------------- cadastro automático (modo revenda)

/**
 * Cadastro da empresa no emissor pela API de Empresas (exige o "Token Master" da conta de revenda — só existe em
 * produção). Usado apenas no computador do dono do sistema (revenda), nunca no instalador das lojas: o Token Master
 * dá acesso a todas as empresas da conta.
 */
export interface CadastroEmissor {
  certificadoBase64?: string;
  senhaCertificado?: string;
  csc?: { homologacao?: { id: string; codigo: string }; producao?: { id: string; codigo: string } };
}

const REGIME_FOCUS: Record<string, number> = { simples: 1, simples_excesso: 2, normal: 3, mei: 4 };

export function payloadEmpresa(e: EmpresaFiscal, c: CadastroEmissor): Json {
  const o: Json = {
    nome: e.razaoSocial,
    nome_fantasia: e.nomeFantasia || e.razaoSocial,
    cnpj: e.cnpj,
    inscricao_estadual: soDigitos(e.inscricaoEstadual) || undefined,
    inscricao_municipal: soDigitos(e.inscricaoMunicipal) || undefined,
    regime_tributario: REGIME_FOCUS[e.regime] || undefined,
    email: e.email || undefined,
    telefone: e.telefone ? soDigitos(e.telefone) : undefined,
    logradouro: e.endereco.logradouro,
    numero: e.endereco.numero,
    complemento: e.endereco.complemento || undefined,
    bairro: e.endereco.bairro,
    cep: soDigitos(e.endereco.cep),
    municipio: e.endereco.municipio,
    uf: e.endereco.uf,
    habilita_nfe: e.nfe.habilitado,
    habilita_nfce: e.nfce.habilitado,
    habilita_nfse: e.nfse.habilitado && e.nfse.padrao === 'municipal',
    habilita_nfsen_homologacao: e.nfse.habilitado && e.nfse.padrao === 'nacional',
    habilita_nfsen_producao: e.nfse.habilitado && e.nfse.padrao === 'nacional',
    enviar_email_destinatario: false,
    serie_nfe_producao: e.nfe.serie,
    serie_nfe_homologacao: e.nfe.serie,
    serie_nfce_producao: e.nfce.serie,
    serie_nfce_homologacao: e.nfce.serie,
  };
  if (c.certificadoBase64) o.arquivo_certificado_base64 = c.certificadoBase64;
  if (c.senhaCertificado) o.senha_certificado = c.senhaCertificado;
  if (c.csc?.producao) Object.assign(o, { id_token_nfce_producao: c.csc.producao.id, csc_nfce_producao: c.csc.producao.codigo });
  if (c.csc?.homologacao) Object.assign(o, { id_token_nfce_homologacao: c.csc.homologacao.id, csc_nfce_homologacao: c.csc.homologacao.codigo });
  return JSON.parse(JSON.stringify(o));
}

export async function cadastrarEmpresaNoEmissor(tokenMaster: string, e: EmpresaFiscal, c: CadastroEmissor) {
  const ctx: ContextoProvedor = { empresa: e, ambiente: 'producao', token: tokenMaster };
  const base = baseUrl('producao');
  const busca = await requisicao(ctx, 'GET', `/v2/empresas?cnpj=${e.cnpj}`, undefined, { base });
  if (busca.status === 401 || busca.status === 403) throw new ErroProvedor('O emissor recusou o Token Master da revenda.', 'autenticacao', busca.status);
  const existente = Array.isArray(busca.json) ? busca.json[0] : Array.isArray((busca.json as Json).empresas) ? (busca.json as Json).empresas[0] : undefined;
  const corpo = payloadEmpresa(e, c);
  const r = existente?.id ? await requisicao(ctx, 'PUT', `/v2/empresas/${existente.id}`, corpo, { base }) : await requisicao(ctx, 'POST', '/v2/empresas', corpo, { base });
  if (r.status < 200 || r.status >= 300) throw erroHttp(r.status, r.json);
  const j = r.json;
  return {
    id: String(j.id || existente?.id || ''),
    tokenProducao: String(j.token_producao || ''),
    tokenHomologacao: String(j.token_homologacao || ''),
    certificadoValidoAte: j.certificado_valido_ate ? String(j.certificado_valido_ate) : undefined,
    certificadoCnpj: j.certificado_cnpj ? soDigitos(j.certificado_cnpj) : undefined,
  };
}
