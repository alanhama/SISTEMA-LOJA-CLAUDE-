import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import type { Settings } from '../lib/types';
import { brandTokens } from '../lib/theme';
import { escapeHtml as e, maskPhone } from '../lib/format';

export type Formato = 'a4' | 'termica' | 'etiqueta';

export interface Pagina {
  widthMm: number;
  heightMm: number; // 0 = automático
  margemMm: number;
}

export function barcodeSVG(text: string, opts: { height?: number; width?: number; fontSize?: number; displayValue?: boolean } = {}) {
  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(svg, text, {
      format: 'CODE128',
      height: opts.height ?? 40,
      width: opts.width ?? 1.6,
      margin: 0,
      displayValue: opts.displayValue ?? false,
      fontSize: opts.fontSize ?? 12,
      font: 'monospace',
      background: 'transparent',
    });
    return svg.outerHTML;
  } catch {
    return '';
  }
}

export async function qrDataURL(text: string, size = 160) {
  try {
    return await QRCode.toDataURL(text, { margin: 0, width: size, errorCorrectionLevel: 'M' });
  } catch {
    return '';
  }
}

/** Desenho do padrão de desbloqueio (3x3) em SVG. */
/**
 * Desenho da senha de padrão (Android). Numerado: cada ponto mostra a ordem (1, 2, 3…), o início fica em
 * destaque e o fim com anel duplo — dá para seguir mesmo impresso em preto e branco.
 * responsivo: ocupa 100% da caixa (editor livre de impressão).
 */
export function patternSVG(seq: number[], size = 90, opts: { numerado?: boolean; responsivo?: boolean } = {}) {
  const numerado = opts.numerado ?? true;
  const pos = (n: number) => {
    const i = n - 1;
    return [((i % 3) + 0.5) * (size / 3), (Math.floor(i / 3) + 0.5) * (size / 3)];
  };
  const r = numerado ? size * 0.085 : 6;
  const fonte = r * 1.15;
  const dots = Array.from({ length: 9 }, (_, i) => {
    const [x, y] = pos(i + 1);
    const idx = seq.indexOf(i + 1);
    if (idx < 0) return `<circle cx="${x}" cy="${y}" r="${numerado ? r * 0.38 : 4}" fill="#bbb"/>`;
    const inicio = idx === 0;
    const fim = idx === seq.length - 1 && seq.length > 1;
    if (!numerado) return `<circle cx="${x}" cy="${y}" r="6" fill="${inicio ? '#16a34a' : '#111'}"/>`;
    return `${fim ? `<circle cx="${x}" cy="${y}" r="${r * 1.38}" fill="none" stroke="#111" stroke-width="${size * 0.018}"/>` : ''}
      <circle cx="${x}" cy="${y}" r="${r}" fill="${inicio ? '#15803d' : '#111'}" ${inicio ? `stroke="#111" stroke-width="${size * 0.02}" data-inicio` : ''}${fim ? ' data-fim' : ''}/>
      <text x="${x}" y="${y}" fill="#fff" font-family="Arial, sans-serif" font-weight="700" font-size="${fonte}" text-anchor="middle" dominant-baseline="central">${idx + 1}</text>`;
  }).join('');
  const line = seq.length > 1 ? `<polyline points="${seq.map((n) => pos(n).join(',')).join(' ')}" fill="none" stroke="#111" stroke-width="${numerado ? size * 0.035 : 3}" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>` : '';
  const dim = opts.responsivo ? 'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"' : `width="${size}" height="${size}"`;
  return `<svg ${dim} viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">${line}${dots}</svg>`;
}

export const nl2br = (s: string) => e(s).replace(/\n/g, '<br/>');

export function lojaLinhas(s: Settings) {
  const l = s.loja;
  const end = [l.endereco, l.cidade && `${l.cidade}${l.uf ? '/' + l.uf : ''}`, l.cep && `CEP ${l.cep}`].filter(Boolean).join(' • ');
  const contato = [l.telefone && `☎ ${maskPhone(l.telefone)}`, l.whatsapp && `WhatsApp ${maskPhone(l.whatsapp)}`, l.instagram && `@${l.instagram.replace(/^@/, '')}`, l.email]
    .filter(Boolean)
    .join(' • ');
  const doc = [l.cnpj && `CNPJ ${l.cnpj}`, l.ie && `IE ${l.ie}`].filter(Boolean).join(' • ');
  return { end, contato, doc };
}

/** Cabeçalho com a logo e os dados da loja (white-label). */
export function cabecalho(s: Settings, fmt: Formato, titulo: string, numero?: string, extra = '') {
  const { end, contato, doc } = lojaLinhas(s);
  const logo = s.logo ? `<img class="logo" src="${s.logo}"/>` : '';
  if (fmt === 'termica') {
    return `<div class="t-head">${logo}<div class="t-nome">${e(s.loja.nome)}</div>
      ${s.loja.slogan ? `<div class="t-small slogan">${e(s.loja.slogan)}</div>` : ''}
      ${doc ? `<div class="t-small">${e(doc)}</div>` : ''}${end ? `<div class="t-small">${e(end)}</div>` : ''}${contato ? `<div class="t-small">${e(contato)}</div>` : ''}
      <div class="t-sep"></div><div class="t-title">${e(titulo)}${numero ? ` Nº ${e(numero)}` : ''}</div>${extra}<div class="t-sep"></div></div>`;
  }
  return `<header class="head">
      <div class="head-l">${logo}<div><div class="nome">${e(s.loja.nome)}</div>
        ${s.loja.slogan ? `<div class="slogan">${e(s.loja.slogan)}</div>` : ''}
        <div class="small">${[doc, end].filter(Boolean).map(e).join('<br/>')}</div>
        ${contato ? `<div class="small">${e(contato)}</div>` : ''}</div></div>
      <div class="head-r"><div class="doc-title">${e(titulo)}</div>${numero ? `<div class="doc-num">Nº ${e(numero)}</div>` : ''}${extra}</div>
    </header>`;
}

export function baseDoc(s: Settings, pg: Pagina, fmt: Formato, body: string, titulo: string) {
  // tons da marca ajustados para papel branco: texto sempre legível e preenchimentos com texto contrastante
  const t = brandTokens(s.corPrimaria || '#0071e3', false);
  const rgb = (c: number[]) => `rgb(${c.join(',')})`;
  const cor = rgb(t.ink);
  const fill = rgb(t.brand);
  const fillFg = rgb(t.fg);
  const size = pg.heightMm ? `${pg.widthMm}mm ${pg.heightMm}mm` : `${pg.widthMm}mm auto`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>${e(titulo)}</title>
<style>
@page { size: ${size}; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: #fff; color: #111; }
body { font-family: 'Inter', 'Segoe UI', Roboto, Arial, sans-serif; font-size: ${fmt === 'termica' ? (pg.widthMm < 70 ? 10 : 11) : 11}px; line-height: 1.35; }
.page { width: ${pg.widthMm}mm; ${pg.heightMm ? `height: ${pg.heightMm}mm;` : ''} padding: ${pg.margemMm}mm; overflow: hidden; position: relative; }
.page + .page { page-break-before: always; break-before: page; }
.brand { color: ${cor}; }
/* A4 */
.head { display: flex; justify-content: space-between; gap: 16px; padding-bottom: 12px; border-bottom: 3px solid ${fill}; margin-bottom: 14px; }
.head-l { display: flex; gap: 14px; align-items: center; }
.head .logo { max-height: 70px; max-width: 150px; object-fit: contain; }
.nome { font-size: 19px; font-weight: 800; color: ${cor}; letter-spacing: -.3px; }
.slogan { font-size: 10.5px; color: #555; margin-bottom: 3px; }
.small { font-size: 9.5px; color: #555; }
.head-r { text-align: right; min-width: 180px; }
.doc-title { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: .5px; }
.doc-num { font-size: 22px; font-weight: 800; color: ${cor}; font-variant-numeric: tabular-nums; }
.via { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 99px; background: ${fill}; color: ${fillFg}; font-size: 9px; font-weight: 700; letter-spacing: .5px; }
.box { border: 1px solid #ddd; border-radius: 8px; padding: 9px 11px; margin-bottom: 10px; }
.box h4 { margin: 0 0 6px; font-size: 10px; text-transform: uppercase; letter-spacing: .8px; color: ${cor}; }
.grid { display: grid; gap: 4px 14px; }
.g2 { grid-template-columns: 1fr 1fr; } .g3 { grid-template-columns: repeat(3, 1fr); } .g4 { grid-template-columns: repeat(4, 1fr); }
.kv b { display: block; font-size: 8.5px; text-transform: uppercase; color: #777; font-weight: 600; letter-spacing: .4px; }
.kv span { font-weight: 600; }
table.items { width: 100%; border-collapse: collapse; margin-top: 2px; }
table.items th { background: ${fill}; color: ${fillFg}; font-size: 9px; text-transform: uppercase; letter-spacing: .5px; padding: 5px 7px; text-align: left; }
table.items td { padding: 5px 7px; border-bottom: 1px solid #eee; }
.r { text-align: right; } .c { text-align: center; }
.totais { margin-left: auto; width: 260px; margin-top: 6px; }
.totais div { display: flex; justify-content: space-between; padding: 3px 0; }
.totais .tot { font-size: 15px; font-weight: 800; border-top: 2px solid #111; padding-top: 6px; margin-top: 3px; }
.check { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px 12px; font-size: 10px; }
.check .ok { color: #15803d; font-weight: 700; } .check .no { color: #b91c1c; font-weight: 700; } .check .nt { color: #999; }
.aviso { border: 1.5px solid #b45309; background: #fff7ed; color: #7c2d12; border-radius: 8px; padding: 8px 11px; margin-bottom: 10px; font-size: 10px; line-height: 1.4; }
.aviso b { display: block; font-size: 10.5px; letter-spacing: .4px; text-transform: uppercase; margin-bottom: 2px; }
.entrada { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.entrada > div { border: 1px solid #e5e5e5; border-radius: 7px; padding: 6px 8px; font-size: 9.5px; }
.entrada h5 { margin: 0 0 4px; font-size: 9px; text-transform: uppercase; letter-spacing: .6px; }
.entrada .e-ok h5 { color: #15803d; } .entrada .e-no h5 { color: #b91c1c; } .entrada .e-nt h5 { color: #6b7280; }
.entrada ul { margin: 0; padding-left: 12px; } .entrada li { margin: 0 0 1px; }
.cobertura { font-size: 9.5px; margin: 0 0 4px; }
.cobertura p { margin: 0 0 3px; }
.termos { font-size: 8.8px; color: #444; text-align: justify; }
.termos p { margin: 0 0 3px; }
.assin { display: flex; gap: 40px; margin-top: 26px; }
.assin div { flex: 1; border-top: 1px solid #333; text-align: center; font-size: 9.5px; padding-top: 4px; }
.foot { display: flex; align-items: center; gap: 12px; margin-top: 12px; padding-top: 8px; border-top: 1px dashed #ccc; font-size: 9px; color: #666; }
.foot img { width: 64px; height: 64px; }
.termo-servico .ts-cab { display: flex; gap: 12px; align-items: center; margin-bottom: 6px; }
.ts-texto { font-size: 9.5px; }
.ts-texto p { margin: 0 0 3px; }
.termo-servico .ts-ref { font-size: 9px; color: #555; margin-top: 2px; }
.selo { display: inline-block; border: 2px solid ${cor}; color: ${cor}; border-radius: 8px; padding: 6px 12px; font-weight: 800; font-size: 13px; }
/* Térmica */
.t-head { text-align: center; }
.t-head .logo { max-width: 70%; max-height: 22mm; object-fit: contain; filter: grayscale(1) contrast(1.4); margin-bottom: 3px; }
.t-nome { font-weight: 800; font-size: 1.25em; }
.t-small { font-size: .85em; }
.t-title { font-weight: 800; font-size: 1.15em; text-transform: uppercase; }
.t-sep { border-top: 1px dashed #000; margin: 5px 0; }
.t-row { display: flex; justify-content: space-between; gap: 6px; }
.t-row span:last-child { text-align: right; white-space: nowrap; }
.t-b { font-weight: 700; }
.t-big { font-size: 1.35em; font-weight: 800; }
.t-c { text-align: center; }
.t-qr { text-align: center; margin-top: 6px; } .t-qr img { width: 26mm; height: 26mm; }
.t-termos { font-size: .82em; text-align: justify; }
.t-aviso { border: 1.5px solid #000; padding: 4px; margin: 4px 0; font-size: .86em; }
/* Etiqueta */
.lbl { display: flex; flex-direction: column; height: 100%; justify-content: space-between; overflow: hidden; }
.lbl-top { display: flex; align-items: center; gap: 4px; }
.lbl-top img { max-height: ${Math.max(4, Math.min(9, pg.heightMm * 0.22))}mm; max-width: 40%; object-fit: contain; filter: grayscale(1) contrast(1.5); }
.lbl-loja { font-size: 6.5pt; font-weight: 800; line-height: 1.05; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lbl-num { font-size: ${pg.heightMm < 26 ? 10 : 13}pt; font-weight: 900; line-height: 1; }
.lbl-txt { font-size: 6.5pt; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lbl-bar svg { width: 100%; height: ${Math.max(5, pg.heightMm * 0.24)}mm; display: block; }
.lbl-preco { font-size: ${pg.heightMm < 26 ? 11 : 14}pt; font-weight: 900; }
/* Blocos com layout editável (OS e garantia) */
.blocos { display: flex; flex-wrap: wrap; column-gap: 10px; }
.blk { flex: 0 0 100%; min-width: 0; }
.blk.metade { flex: 0 0 calc(50% - 5px); }
.blk.metade > .box { height: calc(100% - 10px); }
.blk.b-negrito { font-weight: 600; }
.blk.b-centro { text-align: center; }
.blk.b-dir { text-align: right; }
/* Catálogo */
.cat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.cat-item { border: 1px solid #e5e5e5; border-radius: 10px; overflow: hidden; break-inside: avoid; }
.cat-img { height: 120px; background: #f4f4f6; display: flex; align-items: center; justify-content: center; }
.cat-img img { max-width: 100%; max-height: 120px; object-fit: contain; }
.cat-body { padding: 7px 9px; }
.cat-nome { font-weight: 700; font-size: 11px; }
.cat-det { font-size: 9px; color: #666; }
.cat-preco { font-size: 15px; font-weight: 800; color: ${cor}; margin-top: 3px; }
.tag { display: inline-block; font-size: 8px; font-weight: 700; padding: 1px 6px; border-radius: 99px; background: ${fill}; color: ${fillFg}; text-transform: uppercase; }
</style></head><body>${body}</body></html>`;
}
