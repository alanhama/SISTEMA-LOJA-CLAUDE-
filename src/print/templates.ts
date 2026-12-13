import type { Cliente, CompraUsado, DB, DocEditavel, ModeloImpressao, OS, Produto, Settings, Venda } from '../lib/types';
import { defBloco, mesclarLayout } from './blocos';
import { formatarPrevisao } from '../lib/prazo';
import { addDays, dateBR, dateTimeBR, escapeHtml as e, maskCPFCNPJ, maskPhone, money, onlyDigits, padNum } from '../lib/format';
import { FORMAS_PAGAMENTO, STATUS_OS } from '../lib/defaults';
import { pagoOS, totalItensOS, totalOS } from '../lib/store';
import { barcodeSVG, baseDoc, cabecalho, Formato, nl2br, Pagina, patternSVG, qrDataURL } from './helpers';
import { parcelamento } from '../lib/pdv';
import { CONDICOES_ENTRADA, clausulasEntrada, resumoEntrada, type ResumoEntrada } from '../lib/checklist';
import { diasDoTermo, termosAplicaveis } from '../lib/garantiaServicos';
import { dadosDaOS, modeloPadrao, recursosDaOS, renderModeloHTML } from './modelo';

type Ctx = Pick<DB, 'settings' | 'clientes' | 'usuarios'>;

const cliente = (ctx: Ctx, id?: string): Cliente | undefined => ctx.clientes.find((c) => c.id === id);
const usuario = (ctx: Ctx, id?: string) => ctx.usuarios.find((u) => u.id === id)?.nome || '';

const termosHTML = (t: string) => t.split('\n').filter(Boolean).map((l, i) => `<p>${i + 1}. ${e(l)}</p>`).join('');

async function qrLoja(ctx: Ctx, msg: string) {
  const w = onlyDigits(ctx.settings.loja.whatsapp);
  if (!w) return '';
  return qrDataURL(`https://wa.me/${w.length <= 11 ? '55' + w : w}?text=${encodeURIComponent(msg)}`);
}

/* ------------------------- Estado do aparelho na entrada ------------------------ */

const lista = (itens: string[], vazio: string) => (itens.length ? `<ul>${itens.map((i) => `<li>${e(i)}</li>`).join('')}</ul>` : `<div style="color:#999">${vazio}</div>`);

/** Quadro "funcionando / com defeito / não testado" usado na OS e na garantia (A4). */
function entradaA4(r: ResumoEntrada) {
  return `<div class="entrada">
    <div class="e-ok"><h5>✔ Funcionando na entrada</h5>${lista(r.ok, r.testavel ? 'Nenhum item marcado' : 'Não testado')}</div>
    <div class="e-no"><h5>✘ Com defeito na entrada</h5>${lista(r.defeito, 'Nenhum')}</div>
    <div class="e-nt"><h5>— Não testado</h5>${lista(r.naoTestado, 'Nenhum')}</div>
  </div>`;
}

function entradaTermica(r: ResumoEntrada) {
  const linha = (rot: string, itens: string[]) => (itens.length ? `<div><span class="t-b">${rot}:</span> ${itens.map((i) => e(i)).join(', ')}</div>` : '');
  return `${linha('Com defeito', r.defeito)}${linha('Não testado', r.naoTestado)}${r.testavel && r.ok.length ? `<div><span class="t-b">Funcionando:</span> ${r.ok.length} item(ns) testado(s)</div>` : ''}`;
}

/* --------------------------- Blocos (layout editável) --------------------------- */

/** Monta os blocos na ordem e com a aparência configurada pela loja (editor de impressão). */
function blocosHTML(doc: DocEditavel, s: Settings, conteudo: Record<string, string>, fmt: Formato) {
  const layout = mesclarLayout(s.layouts?.[doc], doc);
  const vis = layout.filter((b) => b.ativo && conteudo[b.id]);
  const html = vis.map((b) => {
    const cls = ['blk', fmt !== 'termica' && b.largura === 'metade' ? 'metade' : '', b.negrito ? 'b-negrito' : '', b.alinhamento && b.alinhamento !== 'esq' ? `b-${b.alinhamento}` : ''].filter(Boolean).join(' ');
    const zoom = b.escala && b.escala !== 1 ? ` style="zoom:${b.escala}"` : '';
    return `<div class="${cls}" data-bloco="${b.id}"${zoom}>${conteudo[b.id]}</div>`;
  });
  return `<div class="blocos">${html.join(fmt === 'termica' ? '<div class="t-sep"></div>' : '')}</div>`;
}

/** Título escrito pela loja (vazio quando ficou o padrão): na térmica só aparece se personalizado. */
const tituloProprio = (doc: DocEditavel, s: Settings, id: string) => {
  const t = s.layouts?.[doc]?.find((b) => b.id === id)?.titulo?.trim();
  return t ? `<div class="t-b t-small">${e(t)}</div>` : '';
};

/** Título do bloco: o que a loja escreveu ou o padrão. */
const tituloBloco = (doc: DocEditavel, s: Settings, id: string, padrao?: string) =>
  s.layouts?.[doc]?.find((b) => b.id === id)?.titulo?.trim() || padrao || defBloco(doc, id).titulo;

/* ------------------------------ Ordem de serviço ----------------------------- */

export async function docOS(ctx: Ctx, os: OS, fmt: Formato, pg: Pagina) {
  const s = ctx.settings;
  const livre = modeloFolha(s, 'os', fmt);
  if (livre) {
    return baseDoc(s, pg, fmt, await paginaDoModelo(ctx, os, livre, pg, false, Math.min(2, Math.max(1, s.os.vias))), `OS ${padNum(os.numero)}`);
  }
  const c = cliente(ctx, os.clienteId);
  const ap = os.aparelho;
  const num = padNum(os.numero);
  const qr = await qrLoja(ctx, `Olá! Gostaria de saber sobre a minha OS nº ${num}.`);
  const senha =
    ap.senhaTipo === 'nenhuma' ? 'Sem senha' : !s.os.imprimirSenha ? 'Informada (não impressa)' : ap.senhaTipo === 'padrao' ? 'Padrão (desenho)' : ap.senha || '—';
  const checklist = s.os.checklist.some((k) => os.checklist[k]);
  const sub = totalItensOS(os);
  const total = totalOS(os);
  const pago = pagoOS(os);
  const r = resumoEntrada(os, s.os.checklist);
  const alertaEntrada = r.testavel ? '' : clausulasEntrada(r, [], os.entradaObs).alerta || '';
  const tt = (id: string) => tituloBloco('os', s, id);

  if (fmt === 'termica') {
    const via = (nome: string) => `<div class="page">${blocosHTML('os', s, {
      cabecalho: `${cabecalho(s, 'termica', tt('cabecalho'), num, `<div class="t-small">${e(nome)}</div>`)}
        <div class="t-row"><span>Entrada:</span><span>${dateTimeBR(os.criadaEm)}</span></div>
        ${os.previsao ? `<div class="t-row"><span>Previsão:</span><span>${formatarPrevisao(os.previsao)}</span></div>` : ''}
        <div class="t-row"><span>Status:</span><span class="t-b">${STATUS_OS[os.status].label}</span></div>`,
      cliente: `${tituloProprio('os', s, 'cliente')}<div class="t-b">${e(c?.nome || tt('cliente'))}</div><div>${e(maskPhone(c?.telefone || ''))}${c?.cpf ? ' • ' + e(maskCPFCNPJ(c.cpf)) : ''}</div>`,
      aparelho: `${tituloProprio('os', s, 'aparelho')}<div class="t-b">${e(`${ap.marca} ${ap.modelo}`)}${ap.cor ? ' — ' + e(ap.cor) : ''}</div>
        ${ap.imei ? `<div>IMEI: ${e(ap.imei)}</div>` : ''}${ap.serial ? `<div>Série: ${e(ap.serial)}</div>` : ''}
        <div>Senha: ${e(senha)}</div>
        ${ap.acessorios ? `<div>Acessórios: ${e(ap.acessorios)}</div>` : ''}
        ${ap.estado ? `<div>Estado: ${e(ap.estado)}</div>` : ''}`,
      entrada: `${tituloProprio('os', s, 'entrada')}<div>Entrada: <span class="t-b">${CONDICOES_ENTRADA[r.condicao].curto}</span></div>
        ${alertaEntrada ? `<div class="t-aviso">${e(alertaEntrada)}</div>` : ''}
        ${entradaTermica(r)}`,
      defeito: `<div class="t-b">${e(tt('defeito'))}</div><div>${nl2br(os.defeito)}</div>`,
      laudo: os.laudo ? `<div class="t-b">${e(tt('laudo'))}</div><div>${nl2br(os.laudo)}</div>` : '',
      servicos: os.itens.length
        ? `${tituloProprio('os', s, 'servicos')}${os.itens.map((i) => `<div class="t-row"><span>${i.qtd}x ${e(i.descricao)}${i.qualidade ? ` (${e(i.qualidade)})` : ''}</span><span>${money(i.qtd * i.preco)}</span></div>`).join('')}
        ${os.desconto ? `<div class="t-row"><span>Desconto</span><span>- ${money(os.desconto)}</span></div>` : ''}
        <div class="t-row t-big"><span>TOTAL</span><span>${money(total)}</span></div>
        ${pago ? `<div class="t-row"><span>Pago / sinal</span><span>${money(pago)}</span></div><div class="t-row t-b"><span>Restante</span><span>${money(Math.max(0, total - pago))}</span></div>` : ''}`
        : '',
      responsaveis: `${usuario(ctx, os.tecnicoId) ? `<div>Técnico: ${e(usuario(ctx, os.tecnicoId))}</div>` : ''}<div>Garantia do serviço: ${os.garantiaDias} dias</div>`,
      observacoes: os.observacoes ? `<div class="t-b">${e(tt('observacoes'))}</div><div>${nl2br(os.observacoes)}</div>` : '',
      termos: `${tituloProprio('os', s, 'termos')}<div class="t-termos">${termosHTML(s.os.termosEntrada)}</div>`,
      assinaturas: `<br/><br/><div class="t-c">______________________________<br/>Assinatura do cliente</div>`,
      rodape: `<div class="t-c" style="margin-top:6px">${barcodeSVG(num, { height: 34, width: 1.6 })}</div>
        ${qr ? `<div class="t-qr"><img src="${qr}"/><div class="t-small">Acompanhe pelo WhatsApp</div></div>` : ''}`,
    }, fmt)}</div>`;
    const vias = Math.max(1, s.os.vias);
    return baseDoc(s, pg, fmt, [via('VIA DO CLIENTE'), vias > 1 ? via('VIA DA LOJA') : ''].join(''), `OS ${num}`);
  }

  const via = (nome: string) => `<div class="page">${blocosHTML('os', s, {
    cabecalho: cabecalho(s, 'a4', tt('cabecalho'), num, `<div class="small">Entrada: ${dateTimeBR(os.criadaEm)}</div>${os.previsao ? `<div class="small">Previsão: <b>${formatarPrevisao(os.previsao)}</b></div>` : ''}<span class="via">${e(nome)}</span>`),
    cliente: `<div class="box"><h4>${e(tt('cliente'))}</h4>
        <div class="grid g2 kv">
          <div><b>Nome</b><span>${e(c?.nome || '—')}</span></div>
          <div><b>CPF/CNPJ</b><span>${e(maskCPFCNPJ(c?.cpf || '')) || '—'}</span></div>
          <div><b>Telefone</b><span>${e(maskPhone(c?.telefone || '')) || '—'}</span></div>
          <div><b>E-mail</b><span>${e(c?.email || '—')}</span></div>
        </div>
        ${c?.endereco ? `<div class="kv" style="margin-top:4px"><b>Endereço</b><span>${e(c.endereco)}${c.cidade ? ' — ' + e(c.cidade) : ''}</span></div>` : ''}
      </div>`,
    aparelho: `<div class="box"><h4>${e(tt('aparelho'))}</h4>
        <div style="display:flex;gap:10px"><div class="grid g2 kv" style="flex:1">
          <div><b>Marca / Modelo</b><span>${e(`${ap.marca} ${ap.modelo}`)}</span></div>
          <div><b>Cor</b><span>${e(ap.cor || '—')}</span></div>
          <div><b>IMEI</b><span>${e(ap.imei || '—')}</span></div>
          <div><b>Nº de série</b><span>${e(ap.serial || '—')}</span></div>
          <div><b>Senha</b><span>${e(senha)}</span></div>
          <div><b>Acessórios</b><span>${e(ap.acessorios || 'Nenhum')}</span></div>
        </div>${ap.senhaTipo === 'padrao' && s.os.imprimirSenha && ap.padrao.length ? `<div>${patternSVG(ap.padrao, 70)}</div>` : ''}</div>
        ${ap.estado ? `<div class="kv" style="margin-top:4px"><b>Estado físico</b><span>${e(ap.estado)}</span></div>` : ''}
      </div>`,
    entrada: `${alertaEntrada ? `<div class="aviso"><b>${CONDICOES_ENTRADA[r.condicao].curto}</b>${e(alertaEntrada)}</div>` : ''}
      ${checklist ? `<div class="box"><h4>${e(tt('entrada'))} — ${CONDICOES_ENTRADA[r.condicao].curto.toLowerCase()}</h4>${entradaA4(r)}</div>` : ''}`.trim(),
    defeito: `<div class="box"><h4>${e(tt('defeito'))}</h4><div>${nl2br(os.defeito || '—')}</div></div>`,
    laudo: `<div class="box"><h4>${e(tt('laudo'))}</h4><div>${nl2br(os.laudo || 'Aguardando análise técnica.')}</div></div>`,
    servicos: os.itens.length
      ? `<div class="box"><h4>${e(tt('servicos'))}</h4>
      <table class="items"><thead><tr><th>Descrição</th><th class="c">Tipo</th><th class="c">Qtd</th><th class="r">Unitário</th><th class="r">Total</th></tr></thead>
      <tbody>${os.itens.map((i) => `<tr><td>${e(i.descricao)}${i.qualidade ? ` <small>(${e(i.qualidade)})</small>` : ''}</td><td class="c">${i.tipo === 'peca' ? 'Peça' : 'Serviço'}</td><td class="c">${i.qtd}</td><td class="r">${money(i.preco)}</td><td class="r">${money(i.qtd * i.preco)}</td></tr>`).join('')}</tbody></table>
      <div class="totais">
        <div><span>Subtotal</span><span>${money(sub)}</span></div>
        ${os.desconto ? `<div><span>Desconto</span><span>- ${money(os.desconto)}</span></div>` : ''}
        <div class="tot"><span>Total</span><span>${money(total)}</span></div>
        ${pago ? `<div><span>Pago / sinal</span><span>${money(pago)}</span></div><div style="font-weight:700"><span>A pagar</span><span>${money(Math.max(0, total - pago))}</span></div>` : ''}
      </div></div>`
      : '',
    responsaveis: `<div class="grid g3 kv" style="margin-bottom:8px">
      <div><b>Técnico responsável</b><span>${e(usuario(ctx, os.tecnicoId) || '—')}</span></div>
      <div><b>Atendente</b><span>${e(usuario(ctx, os.atendenteId) || '—')}</span></div>
      <div><b>Garantia do serviço</b><span>${os.garantiaDias} dias</span></div>
    </div>`,
    observacoes: os.observacoes ? `<div class="box"><h4>${e(tt('observacoes'))}</h4>${nl2br(os.observacoes)}</div>` : '',
    termos: `<div class="termos"><b>${e(tt('termos'))}</b>${termosHTML(s.os.termosEntrada)}</div>`,
    assinaturas: `<div class="assin"><div>${e(c?.nome || 'Cliente')}<br/>Assinatura do cliente</div><div>${e(s.loja.nome)}<br/>Responsável</div></div>`,
    rodape: `<div class="foot">
      ${qr ? `<img src="${qr}"/>` : ''}
      <div style="flex:1">Acompanhe sua ordem de serviço pelo WhatsApp apontando a câmera para o QR Code.<br/>Guarde este documento — ele é necessário para a retirada do aparelho.</div>
      <div style="width:160px">${barcodeSVG(num, { height: 36 })}</div>
    </div>`,
  }, fmt)}</div>`;
  const vias = Math.max(1, s.os.vias);
  return baseDoc(s, pg, fmt, [via('VIA DO CLIENTE'), vias > 1 ? via('VIA DA LOJA') : ''].join(''), `OS ${num}`);
}

/* ---------------------------------- Etiquetas -------------------------------- */

/** Etiqueta da OS: sempre pelo modelo livre (editor em Impressoras › Etiqueta da OS). */
export async function docEtiquetaOS(ctx: Ctx, os: OS, pg: Pagina) {
  const s = ctx.settings;
  // sem modelo salvo: etiqueta deitada (horizontal), girada sozinha se o papel estiver em pé
  const pw = pg.widthMm;
  const ph = pg.heightMm || 30;
  const modelo = s.modelos?.etiqueta || modeloPadrao('etiqueta', Math.max(pw, ph), Math.min(pw, ph));
  return baseDoc(s, pg, 'etiqueta', await paginaDoModelo(ctx, os, modelo, pg, true), `Etiqueta OS ${padNum(os.numero)}`);
}

/** Uma página montada pelo modelo livre (etiqueta, ou OS/garantia em folha). */
async function paginaDoModelo(ctx: Ctx, os: OS, modelo: ModeloImpressao, pg: Pagina, senhaSempre: boolean, vias = 1) {
  const comQr = modelo.elementos.some((el) => el.tipo === 'qrcode' && !el.oculto);
  const rec = await recursosDaOS(ctx, os, comQr);
  const dados = dadosDaOS(ctx, os);
  // na folha, a senha só sai se a loja permitir (Configurações › OS); na etiqueta sai sempre
  if (!senhaSempre && !ctx.settings.os.imprimirSenha && os.aparelho.senhaTipo !== 'nenhuma') {
    rec.senha = { tipo: 'texto', valor: 'Informada (não impressa)', padrao: [] };
    dados.senha = 'Informada (não impressa)';
  }
  return renderModeloHTML(modelo, dados, rec, pg, { vias, attrs: senhaSempre ? 'data-etiqueta-os' : 'data-folha-livre' });
}

/** OS/garantia em folha pelo modelo livre, quando a loja ligou "Usar este modelo". */
const modeloFolha = (s: Settings, doc: 'os' | 'garantia', fmt: Formato) => (fmt === 'a4' && s.modelos?.[doc]?.ativo ? s.modelos[doc] : undefined);

export async function docEtiquetaProduto(ctx: Ctx, p: Produto, pg: Pagina) {
  const s = ctx.settings;
  const code = p.codigoBarras || p.sku;
  const parc = parcelamento(s, p.preco, s.pdv.parcelasMax);
  const ultima = parc[parc.length - 1];
  const body = `<div class="page"><div class="lbl">
    <div class="lbl-top">${s.logo ? `<img src="${s.logo}"/>` : ''}<div class="lbl-loja">${e(s.loja.nome)}</div></div>
    <div class="lbl-txt" style="font-weight:700;font-size:7pt">${e(p.nome)}</div>
    <div class="lbl-txt">${[p.armazenamento, p.cor, p.condicao && p.condicao[0].toUpperCase() + p.condicao.slice(1), p.bateria ? `Bat. ${p.bateria}%` : ''].filter(Boolean).map((x) => e(x)).join(' • ')}</div>
    <div style="display:flex;justify-content:space-between;align-items:baseline"><div class="lbl-preco">${money(p.preco)}</div>${ultima ? `<div class="lbl-txt">${ultima.n}x ${money(ultima.parcela)}</div>` : ''}</div>
    <div class="lbl-bar">${barcodeSVG(code, { height: 30, width: 1.3 })}</div>
  </div></div>`;
  return baseDoc(s, pg, 'etiqueta', body, `Etiqueta ${p.sku}`);
}

/* ---------------------------------- Garantia --------------------------------- */

export async function docGarantiaOS(ctx: Ctx, os: OS, fmt: Formato, pg: Pagina) {
  const s = ctx.settings;
  const livre = modeloFolha(s, 'garantia', fmt);
  if (livre) return baseDoc(s, pg, fmt, await paginaDoModelo(ctx, os, livre, pg, false), `Garantia OS ${padNum(os.numero)}`);
  const c = cliente(ctx, os.clienteId);
  const num = padNum(os.numero);
  const inicio = os.entregueEm || os.atualizadaEm;
  const fim = addDays(inicio, os.garantiaDias);
  const qr = await qrLoja(ctx, `Olá! Preciso acionar a garantia da OS nº ${num}.`);
  const itens = os.itens.length ? os.itens : [{ descricao: os.laudo || os.defeito, qtd: 1, preco: totalOS(os), tipo: 'servico' as const }];
  // a garantia muda conforme o checklist de entrada: cobre só o serviço feito e ressalva o resto
  const r = resumoEntrada(os, s.os.checklist);
  const { alerta, clausulas } = clausulasEntrada(r, itens.map((i) => i.descricao).filter(Boolean), os.entradaObs);
  // termos específicos dos serviços feitos (tela, bateria…); sem nenhum, vale o termo geral
  const aplicados = termosAplicaveis(s.garantia.porServico, itens.map((i) => i.descricao)).map((a) => {
    const dias = diasDoTermo(a.termo, os.garantiaDias);
    return { ...a, dias, ate: addDays(inicio, dias) };
  });
  const gerais = !aplicados.length || s.garantia.condicoesGerais !== false;
  const linhas = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);
  const tt = (id: string, padrao?: string) => tituloBloco('garantia', s, id, padrao);
  const tituloCondicoes = tt('condicoes', aplicados.length ? 'Condições gerais' : 'Condições da garantia');

  if (fmt === 'termica') {
    return baseDoc(s, pg, fmt, `<div class="page">${blocosHTML('garantia', s, {
      cabecalho: cabecalho(s, 'termica', tt('cabecalho'), `OS ${num}`),
      cliente: `${tituloProprio('garantia', s, 'cliente')}<div class="t-b">${e(c?.nome || '')}</div><div>${e(maskCPFCNPJ(c?.cpf || ''))}</div>`,
      aparelho: `${tituloProprio('garantia', s, 'aparelho')}<div>${e(`${os.aparelho.marca} ${os.aparelho.modelo}`)} ${os.aparelho.imei ? '• IMEI ' + e(os.aparelho.imei) : ''}</div>
        <div class="t-row"><span>Entrada:</span><span>${dateTimeBR(os.criadaEm)}</span></div>${os.previsao ? `<div class="t-row"><span>Saída:</span><span>${formatarPrevisao(os.previsao)}</span></div>` : ''}`,
      servicos: tituloProprio('garantia', s, 'servicos') + itens.map((i) => `<div>• ${e(i.descricao)}${'qualidade' in i && i.qualidade ? ` (${e(i.qualidade)})` : ''}</div>`).join(''),
      prazo: aplicados.length
        ? aplicados.map((a) => `<div class="t-b t-c" data-termo-servico="${e(a.termo.id)}">${e(a.termo.nome.toUpperCase())} — ${a.dias} DIAS</div><div class="t-c">Até <b>${dateBR(a.ate)}</b></div>${linhas(a.termo.termo).map((l) => `<div class="t-termos"><p>• ${e(l)}</p></div>`).join('')}`).join('<div class="t-sep"></div>')
        : `<div class="t-c t-big">${os.garantiaDias} DIAS</div><div class="t-c">De ${dateBR(inicio)} até <b>${dateBR(fim)}</b></div>`,
      entrada: `${tituloProprio('garantia', s, 'entrada')}<div class="t-b">Aparelho na entrada: ${CONDICOES_ENTRADA[r.condicao].curto}</div>
        ${alerta ? `<div class="t-aviso">${e(alerta)}</div>` : ''}
        ${entradaTermica(r)}`,
      cobertura: `${tituloProprio('garantia', s, 'cobertura')}<div class="t-termos">${clausulas.map((c) => `<p>• ${e(c)}</p>`).join('')}</div>`,
      condicoes: gerais ? `${tituloProprio('garantia', s, 'condicoes')}<div class="t-termos">${termosHTML(s.garantia.termosServico)}</div>` : '',
      assinaturas: '',
      rodape: qr ? `<div class="t-qr"><img src="${qr}"/></div>` : '',
    }, fmt)}</div>`, `Garantia OS ${num}`);
  }
  return baseDoc(s, pg, fmt, `<div class="page">${blocosHTML('garantia', s, {
    cabecalho: cabecalho(s, 'a4', tt('cabecalho'), `OS ${num}`, `<div class="small">Emitido em ${dateBR(new Date().toISOString())}</div>`),
    cliente: `<div class="box"><h4>${e(tt('cliente'))}</h4><div class="grid g2 kv">
        <div><b>Nome</b><span>${e(c?.nome || '—')}</span></div><div><b>CPF/CNPJ</b><span>${e(maskCPFCNPJ(c?.cpf || '')) || '—'}</span></div>
        <div><b>Telefone</b><span>${e(maskPhone(c?.telefone || '')) || '—'}</span></div></div></div>`,
    aparelho: `<div class="box"><h4>${e(tt('aparelho'))}</h4><div class="grid g2 kv">
        <div><b>Marca / Modelo</b><span>${e(`${os.aparelho.marca} ${os.aparelho.modelo}`)}</span></div>
        <div><b>IMEI / Série</b><span>${e(os.aparelho.imei || os.aparelho.serial || '—')}</span></div>
        <div><b>Entrada</b><span>${dateTimeBR(os.criadaEm)}</span></div>${os.previsao ? `<div><b>Saída</b><span>${formatarPrevisao(os.previsao)}</span></div>` : ''}</div></div>`,
    servicos: `<div class="box"><h4>${e(tt('servicos'))}</h4>
      <table class="items"><thead><tr><th>Descrição</th><th class="c">Qtd</th><th class="r">Valor</th></tr></thead>
      <tbody>${itens.map((i) => `<tr><td>${e(i.descricao)}${'qualidade' in i && i.qualidade ? ` <small>(${e(i.qualidade)})</small>` : ''}</td><td class="c">${i.qtd}</td><td class="r">${money(i.preco * i.qtd)}</td></tr>`).join('')}</tbody></table></div>`,
    prazo: aplicados.length
      ? aplicados.map((a) => `<div class="box termo-servico" data-termo-servico="${e(a.termo.id)}">
          <div class="ts-cab"><div class="selo">${e(a.termo.nome.toUpperCase())} — ${a.dias} DIAS</div>
            <div>Válida de <b>${dateBR(inicio)}</b> até <b>${dateBR(a.ate)}</b>.<div class="ts-ref">Referente a: ${a.itens.map((i) => e(i)).join('; ')}</div></div></div>
          <div class="ts-texto">${linhas(a.termo.termo).map((l) => `<p>• ${e(l)}</p>`).join('')}</div></div>`).join('')
      : `<div style="display:flex;gap:16px;align-items:center;margin:14px 0">
      <div class="selo">GARANTIA DE ${os.garantiaDias} DIAS</div>
      <div>Válida de <b>${dateBR(inicio)}</b> até <b>${dateBR(fim)}</b>.</div>
    </div>`,
    entrada: `${alerta ? `<div class="aviso"><b>${CONDICOES_ENTRADA[r.condicao].curto}</b>${e(alerta)}</div>` : ''}
    <div class="box"><h4>${e(tt('entrada'))} — ${CONDICOES_ENTRADA[r.condicao].curto.toLowerCase()}</h4>${entradaA4(r)}
      ${os.aparelho.estado ? `<div class="kv" style="margin-top:6px"><b>Estado físico na entrada</b><span>${e(os.aparelho.estado)}</span></div>` : ''}</div>`,
    cobertura: `<div class="box"><h4>${e(tt('cobertura'))}</h4><div class="cobertura">${clausulas.map((c) => `<p>• ${e(c)}</p>`).join('')}</div></div>`,
    condicoes: gerais ? `<div class="termos"><b>${e(tituloCondicoes)}</b>${termosHTML(s.garantia.termosServico)}</div>` : '',
    assinaturas: `<div class="assin"><div>${e(c?.nome || 'Cliente')}<br/>Cliente</div><div>${e(s.loja.nome)}<br/>Responsável técnico</div></div>`,
    rodape: `<div class="foot">${qr ? `<img src="${qr}"/>` : ''}<div style="flex:1">Para acionar a garantia, fale conosco pelo WhatsApp (QR Code) informando o número da OS.</div><div style="width:150px">${barcodeSVG(num, { height: 32 })}</div></div>`,
  }, fmt)}</div>`, `Garantia OS ${num}`);
}

export async function docGarantiaVenda(ctx: Ctx, v: Venda, fmt: Formato, pg: Pagina) {
  const s = ctx.settings;
  const c = cliente(ctx, v.clienteId);
  const num = padNum(v.numero);
  const itens = v.itens.filter((i) => i.garantiaDias > 0);
  const qr = await qrLoja(ctx, `Olá! Preciso de suporte/garantia da compra nº ${num}.`);
  if (fmt === 'termica') {
    return baseDoc(s, pg, fmt, `<div class="page">
      ${cabecalho(s, 'termica', 'Termo de Garantia', `Venda ${num}`)}
      <div class="t-b">${e(c?.nome || 'Consumidor')}</div>
      <div class="t-sep"></div>
      ${itens.map((i) => `<div class="t-b">${e(i.descricao)}</div>${i.imei ? `<div>IMEI: ${e(i.imei)}</div>` : ''}<div>Garantia: ${i.garantiaDias} dias — até ${dateBR(addDays(v.data, i.garantiaDias))}</div><div class="t-sep"></div>`).join('')}
      <div class="t-termos">${termosHTML(s.garantia.termosVenda)}</div>
      ${qr ? `<div class="t-qr"><img src="${qr}"/></div>` : ''}
    </div>`, `Garantia venda ${num}`);
  }
  return baseDoc(s, pg, fmt, `<div class="page">
    ${cabecalho(s, 'a4', 'Termo de Garantia', `Venda ${num}`, `<div class="small">Data da compra: ${dateBR(v.data)}</div>`)}
    <div class="box"><h4>Cliente</h4><div class="grid g3 kv">
      <div><b>Nome</b><span>${e(c?.nome || 'Consumidor final')}</span></div>
      <div><b>CPF/CNPJ</b><span>${e(maskCPFCNPJ(c?.cpf || '')) || '—'}</span></div>
      <div><b>Telefone</b><span>${e(maskPhone(c?.telefone || '')) || '—'}</span></div></div></div>
    <div class="box"><h4>Produtos cobertos</h4>
      <table class="items"><thead><tr><th>Produto</th><th>IMEI / Série</th><th class="c">Garantia</th><th class="r">Válida até</th></tr></thead>
      <tbody>${itens.map((i) => `<tr><td>${e(i.descricao)}</td><td>${e(i.imei || '—')}</td><td class="c">${i.garantiaDias} dias</td><td class="r"><b>${dateBR(addDays(v.data, i.garantiaDias))}</b></td></tr>`).join('')}</tbody></table></div>
    <div class="termos"><b>Condições da garantia</b>${termosHTML(s.garantia.termosVenda)}</div>
    <div class="assin"><div>${e(c?.nome || 'Cliente')}<br/>Cliente</div><div>${e(s.loja.nome)}<br/>Vendedor: ${e(usuario(ctx, v.vendedorId))}</div></div>
    <div class="foot">${qr ? `<img src="${qr}"/>` : ''}<div style="flex:1">Guarde este termo junto com o comprovante de compra. Ele é indispensável para o atendimento em garantia.</div><div style="width:150px">${barcodeSVG(num, { height: 32 })}</div></div>
  </div>`, `Garantia venda ${num}`);
}

/* ------------------------------ Cupom / Recibo ------------------------------- */

const pagamentosLinhas = (v: Venda) =>
  v.pagamentos.map((p) => ({ nome: `${FORMAS_PAGAMENTO[p.forma]}${p.parcelas && p.parcelas > 1 ? ` ${p.parcelas}x` : ''}`, valor: p.valor }));

export async function docCupom(ctx: Ctx, v: Venda, pg: Pagina) {
  const s = ctx.settings;
  const c = cliente(ctx, v.clienteId);
  const num = padNum(v.numero);
  const qr = await qrLoja(ctx, `Olá! Sobre minha compra nº ${num}...`);
  return baseDoc(s, pg, 'termica', `<div class="page">
    ${cabecalho(s, 'termica', 'Comprovante de venda', num, `<div class="t-small">${dateTimeBR(v.data)}</div>`)}
    ${c ? `<div>Cliente: <b>${e(c.nome)}</b></div>${c.cpf ? `<div>CPF: ${e(maskCPFCNPJ(c.cpf))}</div>` : ''}<div class="t-sep"></div>` : ''}
    ${v.itens.map((i) => `<div>${e(i.descricao)}</div>${i.imei ? `<div class="t-small">IMEI ${e(i.imei)}</div>` : ''}<div class="t-row"><span>${i.qtd} x ${money(i.preco)}</span><span>${money(i.qtd * i.preco)}</span></div>`).join('')}
    <div class="t-sep"></div>
    <div class="t-row"><span>Subtotal</span><span>${money(v.subtotal)}</span></div>
    ${v.desconto ? `<div class="t-row"><span>Desconto</span><span>- ${money(v.desconto)}</span></div>` : ''}
    ${v.troca?.valor ? `<div class="t-row"><span>Troca: ${e(v.troca.descricao)}</span><span>- ${money(v.troca.valor)}</span></div>` : ''}
    ${v.acrescimo ? `<div class="t-row"><span>Juros cartão</span><span>+ ${money(v.acrescimo)}</span></div>` : ''}
    <div class="t-row t-big"><span>TOTAL</span><span>${money(v.total + v.acrescimo)}</span></div>
    <div class="t-sep"></div>
    ${pagamentosLinhas(v).filter((p) => !p.nome.startsWith('Aparelho')).map((p) => `<div class="t-row"><span>${e(p.nome)}</span><span>${money(p.valor)}</span></div>`).join('')}
    <div class="t-sep"></div>
    ${v.itens.some((i) => i.garantiaDias) ? `<div class="t-small">Garantia: ${v.itens.filter((i) => i.garantiaDias).map((i) => `${e(i.descricao)} — ${i.garantiaDias} dias`).join('; ')}</div><div class="t-sep"></div>` : ''}
    <div class="t-c t-small">Vendedor: ${e(usuario(ctx, v.vendedorId))}</div>
    <div class="t-c t-b" style="margin-top:4px">Obrigado pela preferência!</div>
    <div class="t-c t-small">*** NÃO É DOCUMENTO FISCAL ***</div>
    <div class="t-c" style="margin-top:6px">${barcodeSVG('V' + num, { height: 30, width: 1.4 })}</div>
    ${qr ? `<div class="t-qr"><img src="${qr}"/></div>` : ''}
  </div>`, `Cupom ${num}`);
}

export async function docRecibo(ctx: Ctx, v: Venda, pg: Pagina) {
  const s = ctx.settings;
  const c = cliente(ctx, v.clienteId);
  const num = padNum(v.numero);
  return baseDoc(s, pg, 'a4', `<div class="page">
    ${cabecalho(s, 'a4', 'Recibo de venda', num, `<div class="small">${dateTimeBR(v.data)}</div>`)}
    <div class="box"><h4>Cliente</h4><div class="grid g3 kv">
      <div><b>Nome</b><span>${e(c?.nome || 'Consumidor final')}</span></div>
      <div><b>CPF/CNPJ</b><span>${e(maskCPFCNPJ(c?.cpf || '')) || '—'}</span></div>
      <div><b>Telefone</b><span>${e(maskPhone(c?.telefone || '')) || '—'}</span></div></div></div>
    <div class="box"><h4>Itens</h4>
      <table class="items"><thead><tr><th>Descrição</th><th>IMEI</th><th class="c">Qtd</th><th class="r">Unitário</th><th class="r">Total</th></tr></thead>
      <tbody>${v.itens.map((i) => `<tr><td>${e(i.descricao)}</td><td>${e(i.imei || '')}</td><td class="c">${i.qtd}</td><td class="r">${money(i.preco)}</td><td class="r">${money(i.preco * i.qtd)}</td></tr>`).join('')}</tbody></table>
      <div class="totais">
        <div><span>Subtotal</span><span>${money(v.subtotal)}</span></div>
        ${v.desconto ? `<div><span>Desconto</span><span>- ${money(v.desconto)}</span></div>` : ''}
        ${v.troca?.valor ? `<div><span>Aparelho na troca</span><span>- ${money(v.troca.valor)}</span></div>` : ''}
        ${v.acrescimo ? `<div><span>Juros do cartão</span><span>+ ${money(v.acrescimo)}</span></div>` : ''}
        <div class="tot"><span>Total</span><span>${money(v.total + v.acrescimo)}</span></div>
      </div></div>
    <div class="box"><h4>Pagamento</h4>${pagamentosLinhas(v).map((p) => `<div style="display:flex;justify-content:space-between"><span>${e(p.nome)}</span><b>${money(p.valor)}</b></div>`).join('')}</div>
    <p style="margin-top:16px">Recebemos de <b>${e(c?.nome || 'consumidor final')}</b> a importância de <b>${money(v.total + v.acrescimo)}</b> referente aos itens acima descritos.</p>
    <div class="assin"><div>${e(s.loja.nome)}</div></div>
    <p class="small" style="text-align:center;margin-top:18px">Este recibo não substitui a nota fiscal.</p>
  </div>`, `Recibo ${num}`);
}

/* --------------------------------- Catálogo ---------------------------------- */

export async function docCatalogo(ctx: Ctx, produtos: Produto[], pg: Pagina) {
  const s = ctx.settings;
  const porPagina = 12;
  const pages: string[] = [];
  for (let i = 0; i < produtos.length; i += porPagina) {
    const chunk = produtos.slice(i, i + porPagina);
    pages.push(`<div class="page">
      ${cabecalho(s, 'a4', 'Catálogo', undefined, `<div class="small">Preços válidos em ${dateBR(new Date().toISOString())}</div>`)}
      <div class="cat-grid">${chunk.map((p) => {
        const parc = parcelamento(s, p.preco, s.pdv.parcelasMax);
        const ult = parc[parc.length - 1];
        return `<div class="cat-item"><div class="cat-img">${p.fotos[0] ? `<img src="${p.fotos[0]}"/>` : `<span style="color:#bbb;font-size:30px">📱</span>`}</div>
          <div class="cat-body">${p.condicao ? `<span class="tag">${e(p.condicao)}</span>` : ''}
          <div class="cat-nome">${e(p.nome)}</div>
          <div class="cat-det">${[p.armazenamento, p.cor, p.bateria ? `Bateria ${p.bateria}%` : '', p.garantiaDias ? `Garantia ${p.garantiaDias} dias` : ''].filter(Boolean).map((x) => e(x)).join(' • ')}</div>
          <div class="cat-preco">${money(p.preco)}</div>${ult ? `<div class="cat-det">ou ${ult.n}x de ${money(ult.parcela)}</div>` : ''}</div></div>`;
      }).join('')}</div>
    </div>`);
  }
  return baseDoc(s, pg, 'a4', pages.join('') || '<div class="page">Nenhum produto no catálogo.</div>', 'Catálogo');
}

/* ------------------------------ Compra de usado ------------------------------- */

/** Termo de compra de aparelho usado de pessoa física (declaração de procedência + recibo). */
export async function docTermoCompra(ctx: Ctx, c: CompraUsado, p: Produto | undefined, pg: Pagina) {
  const s = ctx.settings;
  const num = padNum(c.numero);
  const v = c.vendedor;
  const end = v.endereco ? [v.endereco.logradouro, v.endereco.numero, v.endereco.complemento, v.endereco.bairro, `${v.endereco.municipio}/${v.endereco.uf}`, v.endereco.cep && `CEP ${v.endereco.cep}`].filter(Boolean).join(', ') : '—';
  return baseDoc(s, pg, 'a4', `<div class="page">
    ${cabecalho(s, 'a4', 'Termo de compra de aparelho usado', num, `<div class="small">${dateTimeBR(c.data)}</div>`)}
    <div class="box"><h4>Vendedor (pessoa física)</h4><div class="grid g3 kv">
      <div><b>Nome</b><span>${e(v.nome)}</span></div>
      <div><b>CPF</b><span>${e(maskCPFCNPJ(v.cpf))}</span></div>
      <div><b>RG</b><span>${e(v.rg || '—')}</span></div>
      <div style="grid-column:span 2"><b>Endereço</b><span>${e(end)}</span></div>
      <div><b>Telefone</b><span>${e(maskPhone(v.telefone || '')) || '—'}</span></div></div></div>
    <div class="box"><h4>Aparelho</h4><div class="grid g3 kv">
      <div style="grid-column:span 2"><b>Descrição</b><span>${e(c.descricao)}</span></div>
      <div><b>IMEI</b><span>${e(c.imei || '—')}</span></div>
      ${p?.serial ? `<div><b>Série</b><span>${e(p.serial)}</span></div>` : ''}
      ${p?.bateria ? `<div><b>Bateria</b><span>${p.bateria}%</span></div>` : ''}
      <div><b>Valor pago</b><span>${money(c.valor)}</span></div></div></div>
    <p style="margin-top:12px;text-align:justify">Eu, <b>${e(v.nome)}</b>, CPF ${e(maskCPFCNPJ(v.cpf))}, declaro que sou o legítimo proprietário do aparelho acima, que ele não é produto de furto, roubo ou
      qualquer ilícito, que não possui restrição (bloqueio por IMEI, financiamento ou conta vinculada) e que o vendo a <b>${e(s.loja.razaoSocial || s.loja.nome)}</b>
      ${s.loja.cnpj ? `(CNPJ ${e(s.loja.cnpj)})` : ''} pelo valor de <b>${money(c.valor)}</b>, recebido nesta data${c.forma ? ` (${e(FORMAS_PAGAMENTO[c.forma] || c.forma)})` : ''}. Assumo a responsabilidade civil e criminal pela veracidade destas informações.</p>
    ${c.obs ? `<p class="small">Observações: ${e(c.obs)}</p>` : ''}
    <div class="assin" style="display:flex;gap:40px;margin-top:46px"><div style="flex:1">${e(v.nome)}<br/><span class="small">Vendedor</span></div><div style="flex:1">${e(s.loja.nome)}<br/><span class="small">Comprador</span></div></div>
    <p class="small" style="text-align:center;margin-top:18px">Anexar cópia do documento com foto do vendedor. Se a loja emite notas, a NF-e de entrada desta compra é emitida pelo sistema.</p>
  </div>`, `Termo de compra ${num}`);
}
