import type { DocTipo, Impressora } from './types';

/**
 * Reconhece, pelo nome que o Windows dá à impressora, para que ela serve:
 * etiquetas (Elgin L42, Zebra, Argox…), cupom térmico 80/58mm (Epson TM, Elgin i9, Bematech…)
 * ou folha A4 (jato de tinta/laser). Impressoras virtuais (PDF, XPS, OneNote, Fax) são ignoradas.
 */

export type UsoImpressora = 'etiqueta' | 'termica' | 'a4';

const VIRTUAL = /\b(pdf|xps|onenote|fax|send to|enviar para|microsoft print|document writer|anydesk|teamviewer)\b/i;
const ETIQUETA = /\b(l42|l42\s*pro|elgin l\d|label|etiq|zebra|zd\d{3}|gc420|gk420|tlp|lp\s?28|argox|os-?2\d\d|tsc|ttp-?\d|te2\d\d|gainscha|ga-?2\d{3}|ql-?\d{3}|brother ql|dymo|xp-?3\d{2}b|xp-?4\d{2}b|bt-?100|elgin l)/i;
const TERMICA = /\b(tm-?t\d+|elgin i\d|tm-?m\d+|i[79]\b|i9 |elgin i|mp-?\d{4}|bematech|daruma|dr-?\d{3}|sweda|si-?\d{3}|tanca|tp-?\d{3}|control ?id|print ?id|pos-?\d{2}|pos\b|80mm|58mm|xp-?58|xp-?80|receipt|thermal|t[eé]rmica|cupom|nfc-?e|epson tm)/i;

export function usoDaImpressora(nome: string): UsoImpressora | null {
  if (!nome || VIRTUAL.test(nome)) return null;
  if (ETIQUETA.test(nome)) return 'etiqueta';
  if (TERMICA.test(nome)) return 'termica';
  return 'a4';
}

const DOC_POR_USO: Record<UsoImpressora, DocTipo> = { etiqueta: 'etiqueta', termica: 'os', a4: 'garantia' };

export interface Associacao {
  impressoraId: string;
  apelido: string;
  doc: DocTipo;
  sistema: string;
}

/**
 * Plano para ligar as impressoras cadastradas (sem impressora do sistema escolhida) às do computador:
 * a de etiqueta da OS → impressora de etiquetas; a da OS → térmica; a da garantia → A4.
 * Também vale para cupom (térmica), recibo/catálogo (A4) e etiqueta de produto (etiquetas).
 */
export function planoAutoConfiguracao(cadastradas: Impressora[], doSistema: string[]): Associacao[] {
  const porUso: Record<UsoImpressora, string[]> = { etiqueta: [], termica: [], a4: [] };
  for (const n of doSistema) {
    const u = usoDaImpressora(n);
    if (u) porUso[u].push(n);
  }
  const usoDoDoc = (d: DocTipo): UsoImpressora => (d === 'etiqueta' || d === 'etiquetaProduto' ? 'etiqueta' : d === 'os' || d === 'cupom' ? 'termica' : 'a4');
  const plano: Associacao[] = [];
  for (const imp of cadastradas) {
    if (!imp.ativa || imp.deviceName || !imp.documentos.length) continue;
    // o tipo da impressora cadastrada manda (etiqueta, térmica, A4); senão o primeiro documento dela
    const uso: UsoImpressora = imp.tipo === 'etiqueta' ? 'etiqueta' : imp.tipo === 'a4' ? 'a4' : imp.tipo.startsWith('termica') ? 'termica' : usoDoDoc(imp.documentos[0]);
    const escolhida = porUso[uso][0];
    if (escolhida) plano.push({ impressoraId: imp.id, apelido: imp.apelido, doc: imp.documentos[0] ?? DOC_POR_USO[uso], sistema: escolhida });
  }
  return plano;
}
