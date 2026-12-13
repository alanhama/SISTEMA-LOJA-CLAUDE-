import type { ChecklistValor, CondicaoEntrada, OS } from './types';

/** Condições de entrada do aparelho e como aparecem na tela e nos documentos. */
export const CONDICOES_ENTRADA: Record<CondicaoEntrada, { label: string; curto: string; desc: string }> = {
  ligado: { label: 'Ligado', curto: 'Ligado e testado', desc: 'Funções testadas na frente do cliente' },
  desligado: { label: 'Chegou desligado', curto: 'Recebido desligado', desc: 'Não liga — as funções não podem ser testadas' },
  sem_teste: { label: 'Sem condições de teste', curto: 'Sem condições de teste', desc: 'Liga, mas não dá para testar (sem imagem, sem senha, molhado...)' },
};

/** Item do checklist que se confere sem ligar o aparelho: "com defeito" = o aparelho veio sem a gaveta. */
export const GAVETA = 'Gaveta de chip';

export interface ResumoEntrada {
  condicao: CondicaoEntrada;
  testavel: boolean;
  ok: string[];
  defeito: string[];
  naoTestado: string[];
}

/** Itens do checklist da OS na ordem das configurações (itens antigos/removidos vão ao final). */
export function itensChecklist(os: Pick<OS, 'checklist'>, ordem: string[]) {
  const chaves = Object.keys(os.checklist || {});
  return [...ordem.filter((k) => chaves.includes(k)), ...chaves.filter((k) => !ordem.includes(k))];
}

/** Separa o checklist em funcionando / com defeito / não testado, considerando a condição de entrada. */
export function resumoEntrada(os: Pick<OS, 'checklist' | 'entrada'>, ordem: string[]): ResumoEntrada {
  const condicao = os.entrada || 'ligado';
  const testavel = condicao === 'ligado';
  const r: ResumoEntrada = { condicao, testavel, ok: [], defeito: [], naoTestado: [] };
  for (const item of itensChecklist(os, ordem)) {
    const v: ChecklistValor = os.checklist[item] || 'nt';
    if (v === 'defeito') r.defeito.push(item === GAVETA ? `${GAVETA} (veio sem)` : item);
    else if (v === 'ok' && (testavel || item === GAVETA)) r.ok.push(item);
    else r.naoTestado.push(item);
  }
  return r;
}

/** Checklist ao mudar a condição de entrada: sem teste possível, nada fica como "funcionando". */
export function checklistParaCondicao(checklist: Record<string, ChecklistValor>, condicao: CondicaoEntrada): Record<string, ChecklistValor> {
  if (condicao === 'ligado') return checklist;
  const out: Record<string, ChecklistValor> = {};
  for (const [k, v] of Object.entries(checklist)) out[k] = v === 'defeito' || k === GAVETA ? v : 'nt';
  if (condicao === 'desligado' && 'Liga' in out) out['Liga'] = 'defeito';
  return out;
}

/**
 * Cláusulas da garantia geradas a partir do checklist de entrada.
 * A garantia cobre somente os serviços/peças executados; itens com defeito na entrada
 * e itens que não puderam ser testados ficam expressamente fora da cobertura.
 */
export function clausulasEntrada(r: ResumoEntrada, servicos: string[], obs?: string): { alerta?: string; clausulas: string[] } {
  const cobertos = servicos.length ? servicos.join('; ') : 'o serviço descrito nesta ordem';
  const clausulas = [`A garantia cobre exclusivamente: ${cobertos}.`];
  let alerta: string | undefined;
  if (r.condicao === 'desligado')
    alerta = `Aparelho recebido DESLIGADO (não ligava). Não foi possível testar as funções no ato da entrada${obs ? ` (${obs})` : ''}. A loja não se responsabiliza por componentes e periféricos que não puderam ser testados.`;
  else if (r.condicao === 'sem_teste')
    alerta = `Aparelho recebido SEM CONDIÇÕES DE TESTE${obs ? ` (${obs})` : ''}. As funções não puderam ser verificadas no ato da entrada. A loja não se responsabiliza por componentes e periféricos que não puderam ser testados.`;
  if (r.defeito.length) clausulas.push(`Não estão cobertos os itens que já apresentavam defeito na entrada: ${r.defeito.join(', ')}.`);
  if (r.naoTestado.length) clausulas.push(`Não estão cobertos os itens que não puderam ser testados na entrada: ${r.naoTestado.join(', ')}.`);
  if (r.defeito.length || r.naoTestado.length)
    clausulas.push('O serviço executado e as peças substituídas continuam cobertos, mesmo quando se referem a um item listado acima como com defeito ou não testado na entrada.');
  return { alerta, clausulas };
}
