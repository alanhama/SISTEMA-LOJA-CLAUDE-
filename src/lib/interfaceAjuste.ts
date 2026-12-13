import type { AjusteUI, InterfaceConfig } from './types';

/**
 * Ajuste da tela pelo administrador: ao clicar num texto, descobre "todos os itens iguais" (ex.: o nome do
 * cliente em todas as linhas da tabela) e guarda um seletor CSS para eles. O estilo é gerado a partir do
 * que ficou salvo no banco local, então continua igual depois de atualizar ou reinstalar o programa.
 */

/** Rota sem o identificador (/os/abc123 → /os/:id), para o ajuste valer em todas as OS. */
export function rotaBase(pathname: string) {
  const partes = pathname.split('/').filter(Boolean);
  if (!partes.length) return '/';
  return `/${partes[0]}${partes.length > 1 ? '/:id' : ''}`;
}

const esc = (v: string) => v.replace(/["\\]/g, '\\$&');

/** Um item que se repete (linha de tabela, item de lista, cartões/abas lado a lado). Células não contam: são colunas. */
function itemDeLista(n: Element) {
  const p = n.parentElement;
  if (!p) return false;
  const t = n.tagName;
  if (t === 'TD' || t === 'TH') return false;
  if (t === 'TR' || t === 'LI') return true;
  let iguais = 0;
  for (const c of Array.from(p.children)) if (c.tagName === t) iguais++;
  return iguais >= 3;
}

export const raizDe = (el: Element) => el.closest<HTMLElement>('[data-ui-raiz]');

/**
 * Seletor do elemento a partir da raiz da tela. Com "todos", o primeiro item repetido acima dele (a linha,
 * o cartão, a aba) vale para todos — assim diminuir um nome de cliente diminui todos os nomes.
 */
export function seletorDe(el: Element, todos = true): string | null {
  const raiz = raizDe(el);
  if (!raiz || el === raiz) return null;
  const partes: string[] = [];
  let generalizou = false;
  for (let n: Element | null = el; n && n !== raiz; n = n.parentElement) {
    const tag = n.tagName.toLowerCase();
    if (todos && !generalizou && itemDeLista(n)) {
      generalizou = true;
      partes.unshift(tag);
    } else {
      const i = n.parentElement ? Array.from(n.parentElement.children).indexOf(n) + 1 : 1;
      partes.unshift(`${tag}:nth-child(${i})`);
    }
  }
  return `[data-ui-raiz="${esc(raiz.dataset.uiRaiz || '')}"] > ${partes.join(' > ')}`;
}

/** Coluna da tabela onde o elemento está (para mudar a largura): seletor de todas as células dela. */
export function colunaDe(el: Element): string | null {
  const cel = el.closest('td, th');
  const tabela = cel?.closest('table');
  if (!cel || !tabela || !raizDe(tabela)) return null;
  const linha = cel.parentElement!;
  const n = Array.from(linha.children).indexOf(cel) + 1;
  const t = seletorDe(tabela, false);
  return t ? `${t} tr > :nth-child(${n})` : null;
}

/** CSS gerado a partir dos ajustes salvos (e de um ajuste temporário enquanto arrasta). */
export function cssDaInterface(cfg: InterfaceConfig | undefined, extra?: Record<string, AjusteUI>) {
  const ajustes = { ...(cfg?.ajustes || {}), ...(extra || {}) };
  const regras: string[] = [];
  for (const [sel, a] of Object.entries(ajustes)) {
    if (!sel || /[{}<]/.test(sel)) continue; // só seletores gerados pelo próprio app
    const d: string[] = [];
    if (a.tamanho) d.push(`font-size:${a.tamanho}px !important`, 'line-height:1.25 !important');
    if (a.negrito !== undefined) d.push(`font-weight:${a.negrito ? 700 : 400} !important`);
    if (a.largura) {
      d.push(`width:${a.largura}px !important`, `min-width:${a.largura}px !important`, `max-width:${a.largura}px !important`);
      // coluna estreita: textos numa linha só, cortados com "…"
      regras.push(`${sel} :is(div, span, p, a, b) { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }`);
    }
    if (d.length) regras.push(`${sel} { ${d.join('; ')} }`);
  }
  return regras.join('\n');
}

/** Nome trocado pelo administrador ou o padrão. */
export const nomeDe = (cfg: InterfaceConfig | undefined, chave: string, padrao: string) => cfg?.nomes?.[chave]?.trim() || padrao;
