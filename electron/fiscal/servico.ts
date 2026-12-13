import fs from 'node:fs';
import * as armazem from './armazem';
import * as cofre from './cofre';
import { ErroProvedor, type ContextoProvedor, type ProvedorFiscal, type RespostaProvedor } from './provedor';
import { bloqueiosEmissao, NOME_MODELO } from './validacao';
import { traduzirMensagem } from './mensagens';
import type { Ambiente, DocumentoFiscal, EmpresaFiscal, EventoFiscal, ModeloDoc, NotaPreparada, Origem, UsuarioAcao } from './tipos';
import { STATUS_ATIVOS } from './tipos';

/**
 * Orquestra emissão, consulta, impressão e cancelamento — sempre na empresa dona do documento.
 * Proteções contra nota em duplicidade:
 *  1. trava por origem (a mesma venda/OS não é enviada duas vezes ao mesmo tempo);
 *  2. um item de origem só pode estar em UMA nota ativa (processando/verificando/autorizada);
 *  3. o documento é gravado ANTES do envio; a referência dele é a chave de idempotência no emissor;
 *  4. se a rede cair durante o envio, o documento fica "verificando" e só a consulta decide o próximo passo;
 *  5. imprimir/reimprimir/baixar usam o arquivo guardado ou baixam o já autorizado — nunca chamam a emissão.
 */

export class ErroFiscal extends Error {
  constructor(message: string, public codigo: string, public detalhe?: unknown) {
    super(message);
  }
}

let provedores: Record<string, ProvedorFiscal> = {};
export const registrarProvedor = (p: ProvedorFiscal) => {
  provedores[p.id] = p;
};
export const limparProvedores = () => {
  provedores = {};
};

const provedorDe = (e: EmpresaFiscal) => {
  const p = provedores[e.provedor];
  if (!p) throw new ErroFiscal('Emissor de notas não disponível nesta versão.', 'provedor');
  return p;
};

export function contexto(e: EmpresaFiscal, ambiente: Ambiente = e.ambiente): ContextoProvedor {
  const token = cofre.ler(e.id, cofre.nomeToken(ambiente));
  if (!token) throw new ErroFiscal(`Falta o token de ${ambiente === 'producao' ? 'produção' : 'homologação'} do emissor para esta empresa.`, 'credencial');
  return { empresa: e, ambiente, token };
}

export function empresaOuErro(empresaId: string) {
  const e = armazem.empresa(empresaId);
  if (!e) throw new ErroFiscal('Configure a empresa em Configurações › Notas fiscais antes de emitir.', 'sem_empresa');
  return e;
}

export const exigirGestor = (u: UsuarioAcao, acao: string) => {
  if (u.role !== 'admin' && u.role !== 'gerente') throw new ErroFiscal(`Só administrador ou gerente pode ${acao}.`, 'permissao');
};

const travas = new Set<string>();
/** A origem desta nota está sendo enviada agora (neste computador): quem envia acompanha a resposta. */
export const emEnvio = (d: Pick<DocumentoFiscal, 'empresaId' | 'origem'>) => travas.has(`${d.empresaId}|${d.origem.tipo}|${d.origem.id}`);
const agora = () => new Date().toISOString();
const evento = (doc: DocumentoFiscal, ev: Omit<EventoFiscal, 'em'>) => doc.eventos.push({ em: agora(), ...ev });

function aplicarResposta(doc: DocumentoFiscal, r: RespostaProvedor) {
  doc.status = r.status;
  doc.statusProvedor = r.statusProvedor;
  doc.mensagem = r.mensagem ? traduzirMensagem(r.mensagem) : undefined;
  if (r.numero) doc.numero = r.numero;
  if (r.serie) doc.serie = r.serie;
  if (r.chave) doc.chave = r.chave;
  if (r.protocolo) doc.protocolo = r.protocolo;
  if (r.codigoVerificacao) doc.codigoVerificacao = r.codigoVerificacao;
  doc.urls = { ...doc.urls, ...Object.fromEntries(Object.entries(r.urls).filter(([, v]) => v)) };
  if (r.status === 'autorizado' && !doc.autorizadoEm) doc.autorizadoEm = agora();
  if (r.status === 'cancelado' && !doc.canceladoEm) doc.canceladoEm = agora();
}

const tipoEvento = (s: DocumentoFiscal['status']): EventoFiscal['tipo'] =>
  s === 'autorizado' ? 'autorizacao' : s === 'rejeitado' || s === 'denegado' ? 'rejeicao' : s === 'cancelado' ? 'cancelamento' : s === 'erro' ? 'erro' : 'consulta';

/**
 * Referência única e estável no emissor (só letras e números — o emissor não aceita hífen, espaço nem acento):
 * raiz do CNPJ + origem + modelo + operação + tentativa + sufixo curto do id da origem (evita colisão quando
 * o número da venda/OS se repete, por exemplo depois de restaurar um backup antigo).
 */
export const referencia = (empresaId: string, o: Origem, modelo: ModeloDoc, operacao: string, tentativa: number) =>
  `${empresaId.slice(0, 8)}${o.tipo}${o.numero}${modelo}${operacao.replace(/[^a-z]/gi, '')}t${tentativa}${o.id.replace(/[^a-z0-9]/gi, '').slice(-6)}`
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 60);

/** Itens desta origem que já estão numa nota ativa (para não cobrar duas vezes). */
export function itensJaFaturados(empresaId: string, origem: Pick<Origem, 'tipo' | 'id'>) {
  const usados = new Map<string, DocumentoFiscal>();
  for (const d of armazem.documentosDa(empresaId))
    if (d.origem.tipo === origem.tipo && d.origem.id === origem.id && STATUS_ATIVOS.includes(d.status)) for (const i of d.origemItens) usados.set(i, d);
  return usados;
}

export interface PedidoEmissao {
  empresaId: string;
  origem: Origem;
  nota: NotaPreparada;
  origemItens: string[];
  usuario: UsuarioAcao;
  destinatario?: { nome: string; documento?: string };
  corrigeDocId?: string;
  referencia?: string;
}

export async function emitir(p: PedidoEmissao): Promise<DocumentoFiscal> {
  const e = empresaOuErro(p.empresaId);
  const prov = provedorDe(e);
  const operacao = p.nota.operacao;
  const motivo = prov.suporta(p.nota.modelo, operacao, e);
  if (motivo) throw new ErroFiscal(motivo, 'nao_suportado');
  const bloqueios = bloqueiosEmissao(e, e.ambiente);
  if (bloqueios.length)
    throw new ErroFiscal(`A empresa ainda não está pronta para emitir em ${e.ambiente === 'producao' ? 'produção' : 'homologação'}: ${bloqueios.map((b) => b.titulo).join('; ')}.`, 'nao_pronta', bloqueios);
  if (!p.origemItens.length) throw new ErroFiscal('Nenhum item para faturar.', 'sem_itens');

  const chaveTrava = `${e.id}|${p.origem.tipo}|${p.origem.id}`;
  if (travas.has(chaveTrava)) throw new ErroFiscal('Esta nota já está sendo enviada. Aguarde a resposta antes de tentar de novo.', 'em_andamento');
  travas.add(chaveTrava);
  try {
    // notas pendentes desta origem: consultar antes (podem ter sido autorizadas)
    for (const d of armazem.documentosDa(e.id).filter((x) => x.origem.tipo === p.origem.tipo && x.origem.id === p.origem.id && (x.status === 'processando' || x.status === 'verificando')))
      await atualizar(e.id, d.id).catch(() => undefined);
    const jaFaturados = itensJaFaturados(e.id, p.origem);
    const repetidos = p.origemItens.filter((i) => jaFaturados.has(i));
    if (repetidos.length) {
      const d = jaFaturados.get(repetidos[0])!;
      const desc =
        d.status === 'autorizado'
          ? `já está na ${NOME_MODELO[d.modelo]} nº ${d.numero || '—'} (autorizada). Para imprimir de novo use "Reimprimir" — não é preciso emitir outra.`
          : d.status === 'verificando'
            ? 'está numa nota cujo envio não teve resposta. Clique em "Consultar" para saber se ela foi autorizada antes de tentar de novo.'
            : 'já está numa nota em processamento. Aguarde a resposta.';
      throw new ErroFiscal(`Esta ${p.origem.tipo === 'os' ? 'OS' : p.origem.tipo} ${desc}`, 'duplicidade', { docId: d.id });
    }
    const anteriores = armazem.documentosDa(e.id).filter((x) => x.origem.tipo === p.origem.tipo && x.origem.id === p.origem.id && x.modelo === p.nota.modelo && x.operacao === operacao && x.ambiente === e.ambiente);
    const ctx = contexto(e);
    // nota rejeitada desta mesma origem: reenvia CORRIGIDA com a mesma referência (o emissor aceita e reaproveita
    // a numeração). O conteúdo anterior fica guardado no histórico — nada é apagado.
    const rejeitada = anteriores.filter((x) => x.status === 'rejeitado').sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0];
    if (rejeitada && !p.referencia) {
      evento(rejeitada, { tipo: 'envio', descricao: `Reenviada corrigida por ${p.usuario.nome} (tentativa ${rejeitada.tentativa + 1}), mesma referência ${rejeitada.ref}.`, detalhe: { notaAnterior: rejeitada.nota, motivoAnterior: rejeitada.mensagem } });
      Object.assign(rejeitada, { nota: p.nota, origemItens: p.origemItens, tentativa: rejeitada.tentativa + 1, status: 'processando', mensagem: undefined, destinatario: p.destinatario, valorTotal: valorDa(p.nota), usuario: p.usuario.nome });
      armazem.salvarDocumento(rejeitada);
      armazem.auditar({ empresaId: e.id, usuario: p.usuario.nome, acao: `reenviar ${rejeitada.modelo} corrigida`, docId: rejeitada.id, detalhe: `${p.origem.tipo} ${p.origem.numero}` });
      return enviarEAcompanhar(e, prov, ctx, rejeitada);
    }
    let tentativa = anteriores.length + 1;
    while (armazem.documentosDa(e.id).some((x) => x.ref === referencia(e.id, p.origem, p.nota.modelo, operacao, tentativa))) tentativa++;
    const doc: DocumentoFiscal = {
      id: `${e.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      empresaId: e.id,
      modelo: p.nota.modelo,
      operacao,
      ambiente: e.ambiente,
      ref: p.referencia || referencia(e.id, p.origem, p.nota.modelo, operacao, tentativa),
      tentativa,
      origem: p.origem,
      origemItens: p.origemItens,
      status: 'processando',
      valorTotal: valorDa(p.nota),
      destinatario: p.destinatario,
      criadoEm: agora(),
      arquivos: {},
      urls: {},
      corrigeDocId: p.corrigeDocId,
      referencia: p.nota.modelo !== 'nfse' ? p.nota.chavesReferenciadas?.[0] : undefined,
      nota: p.nota,
      eventos: [],
      usuario: p.usuario.nome,
    };
    if (doc.modelo === 'nfse' && e.nfse.padrao === 'nacional') {
      // a DPS precisa de série e número próprios; a sequência é por empresa e por ambiente
      const emp = armazem.empresa(e.id)!;
      const numero = Math.max(1, emp.nfse.proximoNumero?.[e.ambiente] || 1);
      doc.dps = { serie: emp.nfse.serie || '1', numero };
      emp.nfse = { ...emp.nfse, proximoNumero: { ...emp.nfse.proximoNumero, [e.ambiente]: numero + 1 } };
      armazem.salvarEmpresa(emp);
    }
    evento(doc, { tipo: 'envio', descricao: `Enviada ao emissor (${e.ambiente === 'producao' ? 'produção' : 'homologação — sem valor fiscal'}), referência ${doc.ref}.` });
    armazem.salvarDocumento(doc); // grava antes de enviar: se o app fechar no meio, o histórico mostra o envio
    armazem.auditar({ empresaId: e.id, usuario: p.usuario.nome, acao: `emitir ${doc.modelo}`, docId: doc.id, detalhe: `${p.origem.tipo} ${p.origem.numero}` });
    return await enviarEAcompanhar(e, prov, ctx, doc);
  } finally {
    travas.delete(chaveTrava);
  }
}

const valorDa = (n: NotaPreparada) => (n.modelo === 'nfse' ? Math.round((n.valorServicos - n.desconto) * 100) / 100 : n.valorTotal);

async function enviarEAcompanhar(e: EmpresaFiscal, prov: ProvedorFiscal, ctx: ContextoProvedor, doc: DocumentoFiscal) {
  try {
    const r = await prov.emitir(ctx, doc);
    aplicarResposta(doc, r);
    evento(doc, { tipo: tipoEvento(doc.status), descricao: descreverStatus(doc), detalhe: r.resumo });
  } catch (err) {
    tratarErroEnvio(doc, err);
  }
  armazem.salvarDocumento(doc);
  if (doc.status === 'autorizado') await posAutorizacao(e, doc);
  // ainda processando: o emissor costuma responder em segundos — consulta algumas vezes
  for (let i = 0; i < 6 && (doc.status === 'processando' || doc.status === 'verificando'); i++) {
    await new Promise((r) => setTimeout(r, Number(process.env.CELLTECH_FISCAL_ESPERA_MS ?? 1500)));
    await atualizar(e.id, doc.id).catch(() => undefined);
    Object.assign(doc, armazem.documento(e.id, doc.id));
  }
  return armazem.documento(e.id, doc.id);
}

/** Depois da primeira autorização: marca o teste de homologação, confirma o certificado e guarda os arquivos. */
async function posAutorizacao(e: EmpresaFiscal, doc: DocumentoFiscal) {
  const emp = armazem.empresa(e.id)!;
  let mudou = false;
  if (doc.ambiente === 'homologacao' && !emp.homologacaoOk[doc.modelo]) {
    emp.homologacaoOk = { ...emp.homologacaoOk, [doc.modelo]: agora() };
    mudou = true;
  }
  if (emp.certificado.situacao !== 'confirmado') {
    emp.certificado = { ...emp.certificado, situacao: 'confirmado', confirmadoEm: agora(), observacao: 'Confirmado pela primeira nota autorizada.' };
    mudou = true;
  }
  if (mudou) armazem.salvarEmpresa(emp);
  await guardarArquivos(e, doc).catch((err) => evento(doc, { tipo: 'download', descricao: `Arquivos não baixados ainda: ${(err as Error).message}` }));
  armazem.salvarDocumento(doc);
}

function tratarErroEnvio(doc: DocumentoFiscal, err: unknown) {
  const ep = err instanceof ErroProvedor ? err : null;
  if (ep && (ep.tipo === 'rede' || ep.tipo === 'tempo' || ep.tipo === 'indisponivel' || ep.tipo === 'limite')) {
    doc.status = 'verificando';
    doc.mensagem = 'O emissor não respondeu a tempo. A nota pode ter sido recebida: consulte antes de tentar de novo (o app consulta sozinho).';
    evento(doc, { tipo: 'verificacao', descricao: `${ep.message} — resultado desconhecido; será consultado pela referência.` });
  } else if (ep && ep.tipo === 'conflito') {
    // a referência já existe no emissor: a nota foi recebida antes — a consulta traz o resultado
    doc.status = 'verificando';
    doc.mensagem = 'O emissor já recebeu esta nota antes. Consultando o resultado…';
    evento(doc, { tipo: 'verificacao', descricao: ep.message });
  } else {
    doc.status = 'erro';
    doc.mensagem = traduzirMensagem(err instanceof Error ? err.message : String(err));
    evento(doc, { tipo: 'erro', descricao: doc.mensagem, detalhe: ep?.detalhe });
  }
}

export function descreverStatus(d: DocumentoFiscal) {
  switch (d.status) {
    case 'autorizado':
      return `Autorizada${d.numero ? ` — nº ${d.numero}${d.serie ? ` série ${d.serie}` : ''}` : ''}${d.protocolo ? `, protocolo ${d.protocolo}` : ''}.`;
    case 'rejeitado':
      return `Rejeitada: ${d.mensagem || 'motivo não informado'}`;
    case 'denegado':
      return `Uso denegado: ${d.mensagem || ''}`;
    case 'cancelado':
      return 'Cancelada.';
    case 'processando':
      return 'Aguardando autorização.';
    default:
      return d.mensagem || d.status;
  }
}

/** Consulta o resultado no emissor (pela referência) e atualiza o documento. */
export async function atualizar(empresaId: string, docId: string) {
  const e = empresaOuErro(empresaId);
  const doc = armazem.documento(e.id, docId);
  const ctx = contexto(e, doc.ambiente);
  let r: RespostaProvedor | null;
  try {
    r = await provedorDe(e).consultar(ctx, doc);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    evento(doc, { tipo: 'consulta', descricao: `Consulta sem resposta: ${traduzirMensagem(msg)}` });
    armazem.salvarDocumento(doc);
    throw new ErroFiscal(`Não foi possível consultar o emissor agora (${traduzirMensagem(msg)}). Tente de novo em instantes.`, 'consulta');
  }
  const antes = doc.status;
  if (!r) {
    if (doc.status === 'verificando' || doc.status === 'processando') {
      doc.status = 'erro';
      doc.mensagem = 'O emissor não recebeu esta nota (nada foi emitido). Pode enviar de novo com segurança.';
      evento(doc, { tipo: 'consulta', descricao: doc.mensagem });
    }
  } else {
    aplicarResposta(doc, r);
    if (doc.status !== antes) evento(doc, { tipo: tipoEvento(doc.status), descricao: descreverStatus(doc), detalhe: r.resumo });
  }
  if (doc.status === 'autorizado' && antes !== 'autorizado') await posAutorizacao(e, doc);
  armazem.salvarDocumento(doc);
  return doc;
}

/** Baixa e guarda no computador o XML e o PDF da nota autorizada (para reimprimir sem internet). */
async function guardarArquivos(e: EmpresaFiscal, doc: DocumentoFiscal) {
  const prov = provedorDe(e);
  const ctx = contexto(e, doc.ambiente);
  const base = `${doc.modelo}-${doc.chave || doc.ref}`;
  if (doc.urls.xml && !existe(doc.arquivos.xml)) doc.arquivos.xml = armazem.guardarArquivo(e.id, `${base}.xml`, await prov.baixar(ctx, doc.urls.xml));
  if (doc.urls.pdf && !existe(doc.arquivos.pdf)) {
    const conteudo = await prov.baixar(ctx, doc.urls.pdf);
    const html = conteudo.subarray(0, 64).toString().trimStart().startsWith('<');
    if (html) doc.arquivos.html = armazem.guardarArquivo(e.id, `${base}.html`, comBase(conteudo.toString('utf8'), doc.urls.pdf));
    else doc.arquivos.pdf = armazem.guardarArquivo(e.id, `${base}.pdf`, conteudo);
  }
}

const existe = (f?: string) => !!f && fs.existsSync(f);

/**
 * O DANFE da NFC-e vem em HTML com imagens e estilos em endereços relativos ao emissor: guardado no computador,
 * eles deixariam de carregar. Acrescenta <base> apontando para o endereço de origem do arquivo.
 */
export function comBase(html: string, origem?: string) {
  if (!origem || /<base\s/i.test(html)) return html;
  let href = '';
  try {
    href = new URL('.', origem).href;
  } catch {
    return html;
  }
  const tag = `<base href="${href.replace(/"/g, '')}">`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => `${h}${tag}`) : `${tag}${html}`;
}

/**
 * Arquivo para ver/imprimir/reimprimir/baixar: usa o guardado ou baixa o já autorizado.
 * Esta função não tem acesso à emissão — reimprimir nunca gera nota nova.
 */
export async function arquivo(empresaId: string, docId: string, tipo: 'pdf' | 'xml' | 'xmlCancelamento', usuario: UsuarioAcao) {
  const e = empresaOuErro(empresaId);
  const doc = armazem.documento(e.id, docId);
  if (doc.status !== 'autorizado' && doc.status !== 'cancelado' && doc.status !== 'cancelamento_pendente')
    throw new ErroFiscal('Esta nota não foi autorizada — não existe documento fiscal para imprimir.', 'nao_autorizada');
  if (tipo === 'xml' || tipo === 'pdf') await guardarArquivos(e, doc).catch(() => undefined);
  let caminho = tipo === 'xml' ? doc.arquivos.xml : tipo === 'pdf' ? doc.arquivos.pdf || doc.arquivos.html : doc.arquivos.xmlCancelamento;
  if (tipo === 'xmlCancelamento' && !existe(caminho) && doc.urls.xmlCancelamento) {
    doc.arquivos.xmlCancelamento = armazem.guardarArquivo(e.id, `${doc.modelo}-${doc.chave || doc.ref}-cancelamento.xml`, await provedorDe(e).baixar(contexto(e, doc.ambiente), doc.urls.xmlCancelamento));
    caminho = doc.arquivos.xmlCancelamento;
  }
  if (!existe(caminho)) throw new ErroFiscal('O arquivo ainda não está disponível no emissor. Tente "Consultar" e depois de novo.', 'sem_arquivo');
  evento(doc, { tipo: tipo === 'pdf' ? 'impressao' : 'download', descricao: `${tipo === 'pdf' ? 'Impressão/visualização' : 'Download do XML'} por ${usuario.nome}.` });
  armazem.salvarDocumento(doc);
  return caminho!;
}

/** Prazo de cancelamento (minutos) — conferir com a SEFAZ/prefeitura: valores das regras nacionais vigentes. */
export const PRAZO_CANCELAMENTO_MIN: Record<ModeloDoc, number | null> = { nfe: 24 * 60, nfce: 30, nfse: null };

export async function cancelar(empresaId: string, docId: string, justificativa: string, usuario: UsuarioAcao) {
  exigirGestor(usuario, 'cancelar notas');
  const e = empresaOuErro(empresaId);
  const doc = armazem.documento(e.id, docId);
  if (doc.status !== 'autorizado') throw new ErroFiscal('Só uma nota autorizada pode ser cancelada.', 'nao_autorizada');
  const j = justificativa.trim();
  if (j.length < 15 || j.length > 255) throw new ErroFiscal('A justificativa do cancelamento precisa ter de 15 a 255 caracteres.', 'justificativa');
  const prazo = PRAZO_CANCELAMENTO_MIN[doc.modelo];
  if (prazo && doc.autorizadoEm && Date.now() - Date.parse(doc.autorizadoEm) > prazo * 60_000)
    throw new ErroFiscal(
      doc.modelo === 'nfce'
        ? 'O prazo para cancelar esta NFC-e já passou. Se a mercadoria voltou, registre a devolução (NF-e de devolução); se foi erro, fale com o contador.'
        : 'O prazo para cancelar esta NF-e já passou. Se a mercadoria voltou, emita a NF-e de devolução; para corrigir dados permitidos, use a carta de correção.',
      'prazo',
    );
  const r = await provedorDe(e).cancelar(contexto(e, doc.ambiente), doc, j).catch((err) => {
    throw new ErroFiscal(`O cancelamento não foi aceito: ${traduzirMensagem((err as Error).message)}`, 'cancelamento');
  });
  aplicarResposta(doc, r);
  const cancelada = (doc.status as string) === 'cancelado';
  evento(doc, { tipo: 'cancelamento', descricao: cancelada ? `Cancelada por ${usuario.nome}: ${j}` : `Cancelamento não confirmado: ${doc.mensagem || r.statusProvedor}`, detalhe: r.resumo });
  if (cancelada && doc.urls.xmlCancelamento)
    doc.arquivos.xmlCancelamento = armazem.guardarArquivo(e.id, `${doc.modelo}-${doc.chave || doc.ref}-cancelamento.xml`, await provedorDe(e).baixar(contexto(e, doc.ambiente), doc.urls.xmlCancelamento).catch(() => Buffer.from('')));
  const motivo = doc.mensagem;
  if (!cancelada) doc.mensagem = undefined; // a nota continua autorizada
  armazem.salvarDocumento(doc);
  armazem.auditar({ empresaId: e.id, usuario: usuario.nome, acao: 'cancelar', docId: doc.id, detalhe: cancelada ? 'cancelada' : `recusado: ${motivo || r.statusProvedor}` });
  if (!cancelada) throw new ErroFiscal(`O cancelamento não foi aceito: ${motivo || 'o emissor não confirmou'}. A nota continua autorizada.`, 'cancelamento');
  return doc;
}

export async function cartaCorrecao(empresaId: string, docId: string, correcao: string, usuario: UsuarioAcao) {
  exigirGestor(usuario, 'emitir carta de correção');
  const e = empresaOuErro(empresaId);
  const doc = armazem.documento(e.id, docId);
  if (doc.modelo !== 'nfe') throw new ErroFiscal('Carta de correção só existe para NF-e (modelo 55). NFC-e não aceita correção: cancele no prazo ou registre a devolução.', 'nao_suportado');
  if (doc.status !== 'autorizado') throw new ErroFiscal('Só uma NF-e autorizada pode receber carta de correção.', 'nao_autorizada');
  const t = correcao.trim();
  if (t.length < 15 || t.length > 1000) throw new ErroFiscal('O texto da correção precisa ter de 15 a 1.000 caracteres.', 'texto');
  const prov = provedorDe(e);
  if (!prov.cartaCorrecao) throw new ErroFiscal('O emissor não oferece carta de correção.', 'nao_suportado');
  const r = await prov.cartaCorrecao(contexto(e, doc.ambiente), doc, t);
  evento(doc, { tipo: 'carta_correcao', descricao: r.ok ? `Carta de correção registrada por ${usuario.nome}: ${t}` : `Carta de correção recusada: ${traduzirMensagem(r.mensagem)}` });
  armazem.salvarDocumento(doc);
  armazem.auditar({ empresaId: e.id, usuario: usuario.nome, acao: 'carta de correção', docId: doc.id, detalhe: r.ok ? 'registrada' : 'recusada' });
  if (!r.ok) throw new ErroFiscal(traduzirMensagem(r.mensagem), 'cce');
  return doc;
}
