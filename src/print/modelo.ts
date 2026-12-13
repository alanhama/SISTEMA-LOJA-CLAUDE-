import type { Cliente, DB, DocModelo, ElementoModelo, ModeloImpressao, OS, TipoElemento } from '../lib/types';
import { addDays, dateBR, escapeHtml as e, maskCPFCNPJ, maskPhone, money, onlyDigits, padNum, uid } from '../lib/format';
import { STATUS_OS } from '../lib/defaults';
import { pagoOS, totalOS } from '../lib/store';
import { diasDoTermo, servicoDaOS, termosAplicaveis } from '../lib/garantiaServicos';
import { CONDICOES_ENTRADA, clausulasEntrada, resumoEntrada } from '../lib/checklist';
import { dataHoraDe, formatarPrevisao, horaDe } from '../lib/prazo';
import { barcodeSVG, patternSVG, qrDataURL, type Pagina } from './helpers';

/**
 * Editor livre de impressão: modelos com elementos posicionados em mm (etiqueta, garantia, OS).
 * Textos usam informações automáticas entre chaves ("Serviço: {servico}"); o mesmo código monta a
 * prévia do editor e a impressão, então sai exatamente o que se vê.
 */

type Ctx = Pick<DB, 'settings' | 'clientes' | 'usuarios'>;

/* ------------------------------ Informações automáticas ------------------------------ */

export interface Variavel {
  chave: string;
  rotulo: string;
  grupo: 'Cliente' | 'Ordem de serviço' | 'Aparelho' | 'Serviço e valores' | 'Garantia' | 'Loja';
}

export const VARIAVEIS: Variavel[] = [
  { chave: 'cliente', rotulo: 'Nome do cliente', grupo: 'Cliente' },
  { chave: 'cliente_primeiro_nome', rotulo: 'Primeiro nome', grupo: 'Cliente' },
  { chave: 'telefone', rotulo: 'Telefone / WhatsApp', grupo: 'Cliente' },
  { chave: 'cpf', rotulo: 'CPF / CNPJ', grupo: 'Cliente' },
  { chave: 'email', rotulo: 'E-mail', grupo: 'Cliente' },
  { chave: 'endereco', rotulo: 'Endereço', grupo: 'Cliente' },
  { chave: 'os', rotulo: 'Número da OS', grupo: 'Ordem de serviço' },
  { chave: 'status', rotulo: 'Situação da OS', grupo: 'Ordem de serviço' },
  { chave: 'entrada', rotulo: 'Entrada (data e hora)', grupo: 'Ordem de serviço' },
  { chave: 'entrada_hora', rotulo: 'Hora de entrada', grupo: 'Ordem de serviço' },
  { chave: 'saida', rotulo: 'Saída prevista (data e hora)', grupo: 'Ordem de serviço' },
  { chave: 'saida_hora', rotulo: 'Hora de saída', grupo: 'Ordem de serviço' },
  { chave: 'tecnico', rotulo: 'Técnico responsável', grupo: 'Ordem de serviço' },
  { chave: 'via', rotulo: 'Via (do cliente / da loja)', grupo: 'Ordem de serviço' },
  { chave: 'atendente', rotulo: 'Atendente', grupo: 'Ordem de serviço' },
  { chave: 'data_hoje', rotulo: 'Data de hoje', grupo: 'Ordem de serviço' },
  { chave: 'aparelho', rotulo: 'Aparelho (marca e modelo)', grupo: 'Aparelho' },
  { chave: 'marca', rotulo: 'Marca', grupo: 'Aparelho' },
  { chave: 'modelo', rotulo: 'Modelo', grupo: 'Aparelho' },
  { chave: 'cor', rotulo: 'Cor', grupo: 'Aparelho' },
  { chave: 'imei', rotulo: 'IMEI / série', grupo: 'Aparelho' },
  { chave: 'senha', rotulo: 'Senha (texto)', grupo: 'Aparelho' },
  { chave: 'acessorios', rotulo: 'Acessórios', grupo: 'Aparelho' },
  { chave: 'estado', rotulo: 'Estado físico', grupo: 'Aparelho' },
  { chave: 'condicao_entrada', rotulo: 'Como chegou (ligado/desligado)', grupo: 'Aparelho' },
  { chave: 'checklist_ok', rotulo: 'Checklist: funcionando', grupo: 'Aparelho' },
  { chave: 'checklist_defeito', rotulo: 'Checklist: com defeito', grupo: 'Aparelho' },
  { chave: 'checklist_nao_testado', rotulo: 'Checklist: não testado', grupo: 'Aparelho' },
  { chave: 'servico', rotulo: 'Serviço (ex.: Troca de tela)', grupo: 'Serviço e valores' },
  { chave: 'servicos_lista', rotulo: 'Lista de serviços e peças com valores', grupo: 'Serviço e valores' },
  { chave: 'qualidade_peca', rotulo: 'Qualidade da peça (OLED, Incell…)', grupo: 'Serviço e valores' },
  { chave: 'defeito', rotulo: 'Defeito relatado', grupo: 'Serviço e valores' },
  { chave: 'laudo', rotulo: 'Laudo técnico', grupo: 'Serviço e valores' },
  { chave: 'valor', rotulo: 'Valor total', grupo: 'Serviço e valores' },
  { chave: 'valor_pago', rotulo: 'Valor pago / sinal', grupo: 'Serviço e valores' },
  { chave: 'valor_restante', rotulo: 'Valor a pagar', grupo: 'Serviço e valores' },
  { chave: 'garantia_dias', rotulo: 'Dias de garantia', grupo: 'Garantia' },
  { chave: 'garantia_inicio', rotulo: 'Início da garantia', grupo: 'Garantia' },
  { chave: 'garantia_ate', rotulo: 'Garantia válida até', grupo: 'Garantia' },
  { chave: 'termos_servico', rotulo: 'Termos por serviço (tela, bateria…)', grupo: 'Garantia' },
  { chave: 'cobertura', rotulo: 'Cobertura (pelo checklist)', grupo: 'Garantia' },
  { chave: 'alerta_entrada', rotulo: 'Aviso de aparelho sem teste', grupo: 'Garantia' },
  { chave: 'condicoes_gerais', rotulo: 'Condições gerais da garantia', grupo: 'Garantia' },
  { chave: 'termos_os', rotulo: 'Termos da ordem de serviço', grupo: 'Garantia' },
  { chave: 'loja', rotulo: 'Nome da loja', grupo: 'Loja' },
  { chave: 'loja_slogan', rotulo: 'Slogan', grupo: 'Loja' },
  { chave: 'loja_telefone', rotulo: 'Telefone / WhatsApp da loja', grupo: 'Loja' },
  { chave: 'loja_endereco', rotulo: 'Endereço da loja', grupo: 'Loja' },
  { chave: 'loja_cnpj', rotulo: 'CNPJ', grupo: 'Loja' },
];

const linhasTexto = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);

/** Todas as informações da OS, prontas para os textos do modelo. */
export function dadosDaOS(ctx: Ctx, os: OS): Record<string, string> {
  const s = ctx.settings;
  const c: Cliente | undefined = ctx.clientes.find((x) => x.id === os.clienteId);
  const ap = os.aparelho;
  const usuario = (id?: string) => ctx.usuarios.find((u) => u.id === id)?.nome || '';
  const r = resumoEntrada(os, s.os.checklist);
  const itens = os.itens.length ? os.itens : [];
  const { alerta, clausulas } = clausulasEntrada(r, (itens.length ? itens.map((i) => i.descricao) : [os.laudo || os.defeito]).filter(Boolean), os.entradaObs);
  const inicio = os.entregueEm || os.atualizadaEm || os.criadaEm;
  const total = totalOS(os);
  const pago = pagoOS(os);
  const termos = termosAplicaveis(s.garantia.porServico, itens.map((i) => i.descricao));
  const senha = ap.senhaTipo === 'nenhuma' ? 'Sem senha' : ap.senhaTipo === 'padrao' ? `Padrão ${ap.padrao.join('-')}` : ap.senha || '';
  const loja = s.loja;
  const qualidade = [...new Set(itens.filter((i) => i.qualidade).map((i) => i.qualidade!.trim()))].join(', ');
  return {
    cliente: c?.nome || '',
    cliente_primeiro_nome: (c?.nome || '').split(' ')[0],
    telefone: maskPhone(c?.telefone || ''),
    cpf: maskCPFCNPJ(c?.cpf || ''),
    email: c?.email || '',
    endereco: [c?.endereco, c?.cidade].filter(Boolean).join(' — '),
    os: padNum(os.numero),
    status: STATUS_OS[os.status]?.label || '',
    entrada: dataHoraDe(os.criadaEm),
    entrada_hora: horaDe(os.criadaEm),
    saida: formatarPrevisao(os.previsao),
    saida_hora: horaDe(os.previsao && os.previsao.includes('T') ? os.previsao : ''),
    tecnico: usuario(os.tecnicoId),
    via: '', // preenchida na impressão em 2 vias
    atendente: usuario(os.atendenteId),
    data_hoje: dateBR(new Date().toISOString()),
    aparelho: [ap.marca, ap.modelo].filter(Boolean).join(' '),
    marca: ap.marca,
    modelo: ap.modelo,
    cor: ap.cor,
    imei: ap.imei || ap.serial || '',
    senha,
    acessorios: ap.acessorios,
    estado: ap.estado,
    condicao_entrada: CONDICOES_ENTRADA[r.condicao].curto,
    checklist_ok: r.ok.join(', '),
    checklist_defeito: r.defeito.join(', '),
    checklist_nao_testado: r.naoTestado.join(', '),
    servico: servicoDaOS(os, s.garantia.porServico),
    servicos_lista: itens.map((i) => `${i.qtd}× ${i.descricao}${i.qualidade ? ` (${i.qualidade})` : ''} — ${money(i.qtd * i.preco)}`).join('\n'),
    qualidade_peca: qualidade,
    defeito: os.defeito,
    laudo: os.laudo,
    valor: total ? money(total) : '',
    valor_pago: pago ? money(pago) : '',
    valor_restante: total ? money(Math.max(0, total - pago)) : '',
    garantia_dias: String(os.garantiaDias || ''),
    garantia_inicio: dateBR(inicio),
    garantia_ate: dateBR(addDays(inicio, os.garantiaDias || 0)),
    termos_servico: termos
      .map((a) => {
        const dias = diasDoTermo(a.termo, os.garantiaDias);
        return `${a.termo.nome.toUpperCase()} — ${dias} dias (até ${dateBR(addDays(inicio, dias))})\n${linhasTexto(a.termo.termo).map((l) => `• ${l}`).join('\n')}`;
      })
      .join('\n\n'),
    cobertura: clausulas.map((l) => `• ${l}`).join('\n'),
    alerta_entrada: alerta || '',
    condicoes_gerais: linhasTexto(s.garantia.termosServico).map((l, i) => `${i + 1}. ${l}`).join('\n'),
    termos_os: linhasTexto(s.os.termosEntrada).map((l, i) => `${i + 1}. ${l}`).join('\n'),
    loja: loja.nome,
    loja_slogan: loja.slogan,
    loja_telefone: [loja.telefone && maskPhone(loja.telefone), loja.whatsapp && loja.whatsapp !== loja.telefone ? `WhatsApp ${maskPhone(loja.whatsapp)}` : ''].filter(Boolean).join(' · '),
    loja_endereco: [loja.endereco, [loja.cidade, loja.uf].filter(Boolean).join('/')].filter(Boolean).join(' — '),
    loja_cnpj: loja.cnpj ? `CNPJ ${maskCPFCNPJ(loja.cnpj)}` : '',
  };
}

const RE_VAR = /\{([a-z_]+)\}/g;

/**
 * Troca {variaveis} pelos dados, linha por linha. Uma linha que usa informações e todas vierem vazias
 * some (ex.: "CPF: {cpf}" de um cliente sem CPF); se todas as linhas sumirem, o elemento inteiro some.
 */
export function preencherTexto(texto: string, dados: Record<string, string>) {
  const linhas = texto.split('\n').map((original) => {
    let usadas = 0;
    let cheias = 0;
    const out = original.replace(RE_VAR, (m, k: string) => {
      if (!(k in dados)) return m;
      usadas++;
      if (dados[k]) cheias++;
      return dados[k];
    });
    return { original, texto: out, vazia: usadas > 0 && cheias === 0 };
  });
  const usaDados = linhas.some((l) => l.texto !== l.original || l.vazia);
  const visiveis = linhas.filter((l) => !l.vazia);
  return { texto: visiveis.map((l) => l.texto).join('\n'), vazio: usaDados && !visiveis.some((l) => l.texto.trim()), linhas };
}

/* ------------------------------------ Elementos ------------------------------------ */

export interface Recursos {
  logo?: string;
  qr?: string;
  numeroOS: string;
  senha?: { tipo: 'nenhuma' | 'pin' | 'padrao' | 'texto'; valor: string; padrao: number[] };
}

export const FONTES: { valor: string; rotulo: string }[] = [
  { valor: 'Inter, "Segoe UI", Arial, sans-serif', rotulo: 'Padrão (Inter)' },
  { valor: 'Arial, Helvetica, sans-serif', rotulo: 'Arial' },
  { valor: '"Arial Narrow", "Roboto Condensed", Arial, sans-serif', rotulo: 'Arial estreita' },
  { valor: '"Arial Black", Arial, sans-serif', rotulo: 'Arial Black' },
  { valor: 'Georgia, "Times New Roman", serif', rotulo: 'Georgia (serifa)' },
  { valor: '"Courier New", Consolas, monospace', rotulo: 'Courier (máquina)' },
  { valor: 'Impact, "Arial Black", sans-serif', rotulo: 'Impact' },
];

/** Conteúdo de um elemento (sem posição). mostrarVazio: no editor, mostra o texto mesmo sem dados. */
export function htmlElemento(el: ElementoModelo, dados: Record<string, string>, rec: Recursos, mostrarVazio = false): string {
  switch (el.tipo) {
    case 'texto': {
      const { texto, vazio, linhas } = preencherTexto(el.texto || '', dados);
      if (!mostrarVazio) return vazio ? '' : `<div class="me-txt">${e(texto).replace(/\n/g, '<br/>')}</div>`;
      // no editor, as linhas vazias aparecem em cinza (não saem na impressão)
      return `<div class="me-txt">${linhas.map((l) => (l.vazia ? `<span class="me-vazio">${e(l.original)}</span>` : e(l.texto))).join('<br/>')}</div>`;
    }
    case 'codigoBarras':
      // as barras esticam na largura toda da caixa (barras mais largas = leitura melhor em 203 dpi)
      return `<div class="me-bar">${barcodeSVG(rec.numeroOS, { height: 60, width: 2, displayValue: false }).replace('<svg', '<svg preserveAspectRatio="none" shape-rendering="crispEdges"')}${el.mostrarNumero ? `<div class="me-bar-num">${e(rec.numeroOS)}</div>` : ''}</div>`;
    case 'qrcode':
      return rec.qr ? `<img class="me-img" src="${rec.qr}" alt="QR"/>` : mostrarVazio ? '<div class="me-txt me-vazio">QR do WhatsApp (informe o WhatsApp da loja)</div>' : '';
    case 'logo':
      return rec.logo ? `<img class="me-img" src="${rec.logo}" alt="Logo"/>` : mostrarVazio ? '<div class="me-txt me-vazio">Logo da loja</div>' : '';
    case 'senha': {
      const sn = rec.senha;
      if (sn?.tipo === 'padrao' && sn.padrao.length) return `<div class="me-pad">${patternSVG(sn.padrao, 100, { numerado: true, responsivo: true })}</div>`;
      const valor = sn && (sn.tipo === 'pin' || sn.tipo === 'texto') && sn.valor ? sn.valor : sn?.tipo === 'nenhuma' ? 'Sem senha' : mostrarVazio ? '1234' : '';
      return valor ? `<div class="me-txt me-senha">${e(valor)}</div>` : '';
    }
    case 'linha':
    case 'caixa':
      return '';
  }
}

const mm = (n: number) => `${+n.toFixed(2)}mm`;

export const linhaVertical = (el: ElementoModelo) => el.tipo === 'linha' && el.h > el.w;

/** Estilo do elemento (posição, letra, alinhamento, borda). */
export function estiloElemento(el: ElementoModelo) {
  const just = el.vertical === 'meio' ? 'center' : el.vertical === 'base' ? 'flex-end' : 'flex-start';
  const partes = [
    `left:${mm(el.x)}`, `top:${mm(el.y)}`, `width:${mm(el.w)}`, `height:${mm(el.h)}`,
    `justify-content:${just}`,
    `text-align:${el.alinhamento === 'centro' ? 'center' : el.alinhamento === 'dir' ? 'right' : 'left'}`,
  ];
  if (el.fonte) partes.push(`font-family:${el.fonte}`);
  if (el.tamanho) partes.push(`font-size:${el.tamanho}pt`);
  if (el.negrito) partes.push('font-weight:800');
  if (el.italico) partes.push('font-style:italic');
  if (el.sublinhado) partes.push('text-decoration:underline');
  if (el.invertido) partes.push('background:#000;color:#fff');
  if (el.tipo === 'linha') {
    // linha deitada ou em pé, conforme o formato da caixa
    const esp = `${Math.max(0.2, (el.borda || 1) * 0.3).toFixed(2)}mm solid #000`;
    partes.push(linhaVertical(el) ? `border-left:${esp}` : `border-top:${esp}`);
    return partes.join(';');
  }
  if (el.borda) partes.push(`border:${el.borda * 0.35}mm solid #000`);
  if (el.raio) partes.push(`border-radius:${mm(el.raio)}`);
  return partes.join(';');
}

/** CSS dos elementos (prévia e impressão). */
export const CSS_MODELO = `
.mdl { position: relative; overflow: hidden; background: #fff; color: #000; }
.me { position: absolute; display: flex; flex-direction: column; overflow: hidden; box-sizing: border-box; line-height: 1.15; font-family: Inter, "Segoe UI", Arial, sans-serif; font-size: 9pt; }
.me-txt { white-space: normal; word-break: break-word; }
.me-vazio { opacity: .45; font-style: italic; }
.me-bar { width: 100%; height: 100%; display: flex; flex-direction: column; padding: 0 1.5mm; box-sizing: border-box; } /* margem branca nas pontas: o leitor precisa */
.me-bar svg { width: 100%; flex: 1; min-height: 0; display: block; }
.me-bar-num { font-size: 7pt; text-align: center; letter-spacing: 1px; font-family: "Courier New", monospace; }
.me-img { width: 100%; height: 100%; object-fit: contain; }
.me-pad { width: 100%; height: 100%; }
.me-senha { font-weight: 900; font-family: Consolas, "Courier New", monospace; white-space: nowrap; }
`;

/** Ajuste automático (prévia e impressão): diminui a letra dos textos marcados até caber na caixa. */
export const SCRIPT_AJUSTE = `<script>(function(){
function ajustar(){[].slice.call(document.querySelectorAll('.me[data-ajustar]')).forEach(function(el){
  var f=parseFloat(el.style.fontSize)||9,n=0;while((el.scrollHeight>el.clientHeight+0.5||el.scrollWidth>el.clientWidth+0.5)&&f>4&&n<60){f-=0.25;el.style.fontSize=f+'pt';n++;}});}
ajustar();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(ajustar);
})();</script>`;

/** Mesmo ajuste para a prévia do editor (elementos já no DOM). */
export function ajustarNoDOM(raiz: HTMLElement) {
  raiz.querySelectorAll<HTMLElement>('.me[data-ajustar]').forEach((el) => {
    let f = parseFloat(el.dataset.pt || '') || parseFloat(el.style.fontSize) || 9;
    el.style.fontSize = `${f}pt`;
    let n = 0;
    while ((el.scrollHeight > el.clientHeight + 0.5 || el.scrollWidth > el.clientWidth + 0.5) && f > 4 && n < 60) {
      f -= 0.25;
      el.style.fontSize = `${f}pt`;
      n++;
    }
  });
}

/** Giro usado na impressão: o escolhido, ou automático (90° quando o papel está no outro sentido). */
export function rotacaoEfetiva(modelo: Pick<ModeloImpressao, 'larguraMm' | 'alturaMm' | 'rotacao'>, pw: number, ph: number): 0 | 90 | 180 | 270 {
  if (modelo.rotacao !== undefined) return modelo.rotacao;
  const deitado = modelo.larguraMm > modelo.alturaMm + 0.5;
  const empe = modelo.alturaMm > modelo.larguraMm + 0.5;
  if ((deitado && ph > pw + 0.5) || (empe && pw > ph + 0.5)) return 90;
  return 0;
}

/** HTML da página a partir do modelo (gira e escala para o papel da impressora quando preciso). */
export function renderModeloHTML(modelo: ModeloImpressao, dados: Record<string, string>, rec: Recursos, pg: Pagina, o: { vias?: number; attrs?: string } = {}) {
  const W = modelo.larguraMm;
  const H = modelo.alturaMm;
  const pw = pg.widthMm || W;
  const ph = pg.heightMm || H;
  const rot = rotacaoEfetiva(modelo, pw, ph);
  const vira = rot === 90 || rot === 270;
  // espaço ocupado no papel depois de girar
  const escala = Math.min(pw / (vira ? H : W), ph / (vira ? W : H));
  const elementos = (d: Record<string, string>) =>
    modelo.elementos
      .filter((el) => !el.oculto)
      .map((el) => {
        const conteudo = htmlElemento(el, d, rec);
        if (!conteudo && el.tipo !== 'caixa' && el.tipo !== 'linha') return '';
        return `<div class="me me-${el.tipo}" data-elemento="${e(el.id)}"${el.ajustar ? ` data-ajustar` : ''} style="${e(estiloElemento(el))}">${conteudo}</div>`;
      })
      .join('');
  const t: string[] = [];
  if (rot === 90) t.push(`translate(${mm(H * escala)},0mm)`, 'rotate(90deg)');
  if (rot === 180) t.push(`translate(${mm(W * escala)},${mm(H * escala)})`, 'rotate(180deg)');
  if (rot === 270) t.push(`translate(0mm,${mm(W * escala)})`, 'rotate(270deg)');
  if (Math.abs(escala - 1) > 0.001) t.push(`scale(${escala.toFixed(4)})`);
  const transform = t.length ? `transform:${t.join(' ')};transform-origin:top left;` : '';
  const pagina = (d: Record<string, string>) =>
    `<div class="page" style="padding:0"><div class="mdl" data-modelo${o.attrs ? ` ${o.attrs}` : ''} data-giro="${rot}" style="width:${mm(W)};height:${mm(H)};${transform}">${elementos(d)}</div></div>`;
  const vias = Math.max(1, o.vias || 1);
  const paginas = vias > 1 ? ['VIA DO CLIENTE', 'VIA DA LOJA'].slice(0, vias).map((via) => pagina({ ...dados, via })) : [pagina(dados)];
  return `<style>${CSS_MODELO}</style>${paginas.join('')}${SCRIPT_AJUSTE}`;
}

/** Recursos de impressão da OS (logo, QR do WhatsApp da loja, senha). */
export async function recursosDaOS(ctx: Ctx, os: OS, comQr: boolean): Promise<Recursos> {
  const s = ctx.settings;
  const w = onlyDigits(s.loja.whatsapp);
  const qr = comQr && w ? await qrDataURL(`https://wa.me/${w.length <= 11 ? '55' + w : w}?text=${encodeURIComponent(`Olá! Sobre a minha OS nº ${padNum(os.numero)}.`)}`) : undefined;
  return { logo: s.logo || undefined, qr, numeroOS: padNum(os.numero), senha: { tipo: os.aparelho.senhaTipo, valor: os.aparelho.senha, padrao: os.aparelho.padrao || [] } };
}

/* --------------------------------- Modelos iniciais --------------------------------- */

const r1 = (n: number) => Math.round(n * 10) / 10;
const T = (nome: string, x: number, y: number, w: number, h: number, texto: string, o: Partial<ElementoModelo> = {}): ElementoModelo =>
  ({ id: uid(), tipo: 'texto', nome, x: r1(x), y: r1(y), w: r1(w), h: r1(h), texto, ajustar: true, ...o, ...(o.tamanho ? { tamanho: r1(o.tamanho) } : {}) });
const E = (tipo: TipoElemento, nome: string, x: number, y: number, w: number, h: number, o: Partial<ElementoModelo> = {}): ElementoModelo =>
  ({ id: uid(), tipo, nome, x: r1(x), y: r1(y), w: r1(w), h: r1(h), ...o });

/** Etiqueta: dados à esquerda e senha na lateral direita; proporções se adaptam ao papel. */
function etiquetaPadrao(W: number, H: number): ElementoModelo[] {
  const m = Math.max(1, Math.min(W, H) * 0.04);
  const colSenha = Math.min(Math.max(W * 0.3, 10), 22);
  const xS = W - m - colSenha;
  const wL = xS - m - 1;
  const linhas: [string, string, number, Partial<ElementoModelo>][] = [
    ['Número da OS', 'OS {os}', 1.25, { negrito: true }],
    ['Nome do cliente', '{cliente}', 1.15, { negrito: true }],
    ['Telefone', '{telefone}', 1, {}],
    ['Aparelho', '{aparelho} {cor}', 1, {}],
    ['Serviço', 'Serviço: {servico}', 1.05, { negrito: true }],
    ['Qualidade da peça', 'Peça: {qualidade_peca}', 0.9, {}],
    ['Valor', 'Valor: {valor}', 1, { negrito: true }],
    ['Entrada e saída', 'Entrada {entrada_hora} · Saída {saida}', 0.85, {}],
  ];
  const hBar = Math.max(4, H * 0.14);
  const disponivel = H - 2 * m - hBar - 0.8;
  const soma = linhas.reduce((t, l) => t + l[2], 0);
  let y = m;
  const els: ElementoModelo[] = linhas.map(([nome, texto, peso, o]) => {
    const h = (disponivel * peso) / soma;
    const el = T(nome, m, y, wL, h, texto, { tamanho: Math.max(6, Math.min(14, h * 2.3)), vertical: 'meio', ...o });
    y += h;
    return el;
  });
  els.push(E('codigoBarras', 'Código de barras', m, H - m - hBar, wL, hBar));
  els.push(T('Título da senha', xS, m, colSenha, Math.max(3, H * 0.1), 'SENHA', { tamanho: 6, negrito: true, alinhamento: 'centro', ajustar: false }));
  els.push(E('senha', 'Senha do aparelho', xS, m + Math.max(3, H * 0.1), colSenha, H - 2 * m - Math.max(3, H * 0.1), { tamanho: 13, alinhamento: 'centro', vertical: 'meio', ajustar: true }));
  els.push(E('linha', 'Divisória da senha', xS - 0.8, m, 0.4, H - 2 * m, { borda: 1 }));
  return els;
}

function cabecalhoA4(titulo: string): ElementoModelo[] {
  return [
    E('logo', 'Logo da loja', 10, 8, 32, 22),
    T('Nome da loja', 46, 8, 100, 9, '{loja}', { tamanho: 17, negrito: true }),
    T('Contatos da loja', 46, 17.5, 100, 13, '{loja_slogan}\n{loja_cnpj}\n{loja_endereco}\n{loja_telefone}', { tamanho: 7.5 }),
    T('Título do documento', 140, 8, 60, 8, titulo, { tamanho: 13, negrito: true, alinhamento: 'dir' }),
    T('Número', 140, 16, 60, 9, 'Nº OS {os}', { tamanho: 16, negrito: true, alinhamento: 'dir' }),
    T('Emissão', 140, 25, 60, 5, 'Emitido em {data_hoje}', { tamanho: 7, alinhamento: 'dir' }),
    E('linha', 'Linha do cabeçalho', 10, 33, 190, 0.5, { borda: 2 }),
  ];
}

function garantiaPadrao(): ElementoModelo[] {
  return [
    ...cabecalhoA4('TERMO DE GARANTIA'),
    E('caixa', 'Caixa do cliente', 10, 37, 92, 24, { borda: 1, raio: 2 }),
    T('Cliente', 13, 39, 86, 20, 'CLIENTE\n{cliente}\nCPF/CNPJ: {cpf}\nTelefone: {telefone}', { tamanho: 9 }),
    E('caixa', 'Caixa do aparelho', 108, 37, 92, 24, { borda: 1, raio: 2 }),
    T('Aparelho', 111, 39, 86, 20, 'APARELHO\n{aparelho} {cor}\nIMEI/Série: {imei}\nEntrada: {entrada} · Saída: {saida}', { tamanho: 9 }),
    T('Serviços cobertos', 10, 65, 190, 22, 'SERVIÇOS E PEÇAS COBERTOS\n{servicos_lista}', { tamanho: 9 }),
    T('Prazo', 10, 89, 190, 9, 'GARANTIA DE {garantia_dias} DIAS — válida de {garantia_inicio} até {garantia_ate}', { tamanho: 12, negrito: true, borda: 2, raio: 2, vertical: 'meio', alinhamento: 'centro' }),
    T('Termos por serviço', 10, 101, 190, 52, '{termos_servico}', { tamanho: 8.5 }),
    T('Aviso de entrada', 10, 155, 190, 12, '{alerta_entrada}', { tamanho: 8.5, negrito: true, borda: 1, raio: 1.5 }),
    T('Cobertura', 10, 169, 190, 30, 'COBERTURA DESTA GARANTIA\n{cobertura}', { tamanho: 8.5 }),
    T('Condições gerais', 10, 201, 190, 48, 'CONDIÇÕES GERAIS\n{condicoes_gerais}', { tamanho: 8 }),
    E('linha', 'Assinatura do cliente (linha)', 15, 262, 80, 0.3, { borda: 1 }),
    T('Assinatura do cliente', 15, 263, 80, 8, '{cliente}\nCliente', { tamanho: 8, alinhamento: 'centro' }),
    E('linha', 'Assinatura da loja (linha)', 115, 262, 80, 0.3, { borda: 1 }),
    T('Assinatura da loja', 115, 263, 80, 8, '{loja}\nResponsável técnico', { tamanho: 8, alinhamento: 'centro' }),
    E('qrcode', 'QR Code do WhatsApp', 10, 274, 18, 18),
    T('Texto do QR', 31, 277, 110, 12, 'Para acionar a garantia, fale conosco pelo WhatsApp (QR Code) informando o número da OS.', { tamanho: 8 }),
    E('codigoBarras', 'Código de barras', 150, 276, 50, 13, { mostrarNumero: true }),
  ];
}

function osPadrao(): ElementoModelo[] {
  return [
    ...cabecalhoA4('ORDEM DE SERVIÇO'),
    T('Via', 150, 29.6, 50, 3.2, '{via}', { tamanho: 7, negrito: true, alinhamento: 'dir', ajustar: false }),
    E('caixa', 'Caixa do cliente', 10, 37, 92, 26, { borda: 1, raio: 2 }),
    T('Cliente', 13, 39, 86, 22, 'CLIENTE\n{cliente}\nCPF/CNPJ: {cpf}\nTelefone: {telefone}\n{endereco}', { tamanho: 9 }),
    E('caixa', 'Caixa do aparelho', 108, 37, 92, 26, { borda: 1, raio: 2 }),
    T('Aparelho', 111, 39, 62, 22, 'APARELHO\n{aparelho} {cor}\nIMEI/Série: {imei}\nAcessórios: {acessorios}\nEstado: {estado}', { tamanho: 9 }),
    E('senha', 'Senha do aparelho', 175, 40, 22, 21, { tamanho: 11, alinhamento: 'centro', vertical: 'meio', ajustar: true }),
    T('Entrada e saída', 10, 66, 190, 8, 'Entrada: {entrada}   ·   Saída prevista: {saida}   ·   Técnico: {tecnico}', { tamanho: 9.5, negrito: true, borda: 1, raio: 1.5, vertical: 'meio' }),
    T('Checklist', 10, 77, 190, 22, 'CHECKLIST DE ENTRADA — {condicao_entrada}\nFuncionando: {checklist_ok}\nCom defeito: {checklist_defeito}\nNão testado: {checklist_nao_testado}', { tamanho: 8 }),
    T('Aviso de entrada', 10, 100, 190, 10, '{alerta_entrada}', { tamanho: 8.5, negrito: true, borda: 1, raio: 1.5 }),
    T('Defeito', 10, 112, 92, 26, 'DEFEITO RELATADO\n{defeito}', { tamanho: 9 }),
    T('Laudo', 108, 112, 92, 26, 'LAUDO TÉCNICO\n{laudo}', { tamanho: 9 }),
    T('Serviços', 10, 141, 130, 34, 'SERVIÇOS E PEÇAS\n{servicos_lista}', { tamanho: 9 }),
    T('Valores', 145, 141, 55, 34, 'Total: {valor}\nPago: {valor_pago}\nA pagar: {valor_restante}', { tamanho: 11, negrito: true, alinhamento: 'dir' }),
    T('Termos', 10, 179, 190, 70, 'TERMOS E CONDIÇÕES\n{termos_os}', { tamanho: 8 }),
    E('linha', 'Assinatura do cliente (linha)', 15, 262, 80, 0.3, { borda: 1 }),
    T('Assinatura do cliente', 15, 263, 80, 8, '{cliente}\nAssinatura do cliente', { tamanho: 8, alinhamento: 'centro' }),
    E('linha', 'Assinatura da loja (linha)', 115, 262, 80, 0.3, { borda: 1 }),
    T('Assinatura da loja', 115, 263, 80, 8, '{loja}\nResponsável', { tamanho: 8, alinhamento: 'centro' }),
    E('qrcode', 'QR Code do WhatsApp', 10, 274, 18, 18),
    T('Texto do QR', 31, 277, 110, 12, 'Acompanhe sua ordem de serviço pelo WhatsApp (QR Code). Guarde este documento: ele é necessário para a retirada do aparelho.', { tamanho: 8 }),
    E('codigoBarras', 'Código de barras', 150, 276, 50, 13, { mostrarNumero: true }),
  ];
}

export function modeloPadrao(doc: DocModelo, larguraMm = doc === 'etiqueta' ? 50 : 210, alturaMm = doc === 'etiqueta' ? 30 : 297): ModeloImpressao {
  if (doc === 'etiqueta') return { larguraMm, alturaMm, elementos: etiquetaPadrao(larguraMm, alturaMm) };
  return { larguraMm: 210, alturaMm: 297, elementos: doc === 'garantia' ? garantiaPadrao() : osPadrao(), ativo: false };
}

/** Novo elemento ao clicar em "Adicionar" no editor (no meio da folha). */
export function novoElemento(tipo: TipoElemento, modelo: ModeloImpressao, texto?: string, nome?: string): ElementoModelo {
  const W = modelo.larguraMm;
  const H = modelo.alturaMm;
  const pequeno = W < 120;
  const w = tipo === 'linha' ? W * 0.5 : tipo === 'qrcode' || tipo === 'logo' || tipo === 'senha' ? Math.min(W, H) * (pequeno ? 0.35 : 0.12) : W * (pequeno ? 0.6 : 0.4);
  const h = tipo === 'linha' ? 0.3 : tipo === 'qrcode' || tipo === 'logo' || tipo === 'senha' ? w : tipo === 'codigoBarras' ? H * (pequeno ? 0.18 : 0.04) : H * (pequeno ? 0.14 : 0.03);
  const base: ElementoModelo = {
    id: uid(),
    tipo,
    nome: nome || { texto: 'Texto', codigoBarras: 'Código de barras', qrcode: 'QR Code do WhatsApp', logo: 'Logo da loja', senha: 'Senha do aparelho', linha: 'Linha', caixa: 'Caixa' }[tipo],
    x: +(W / 2 - w / 2).toFixed(1),
    y: +(H / 2 - h / 2).toFixed(1),
    w: +w.toFixed(1),
    h: +Math.max(0.3, h).toFixed(1),
  };
  if (tipo === 'texto') Object.assign(base, { texto: texto ?? 'Texto', tamanho: pequeno ? 8 : 10, ajustar: true });
  if (tipo === 'senha') Object.assign(base, { tamanho: 12, alinhamento: 'centro', vertical: 'meio', ajustar: true });
  if (tipo === 'linha') Object.assign(base, { borda: 1 });
  if (tipo === 'caixa') Object.assign(base, { borda: 1, raio: 1.5 });
  return base;
}
