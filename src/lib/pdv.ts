import type { Settings } from './types';

export interface Parcela {
  n: number;
  parcela: number;
  total: number;
  taxa: number;
  acrescimo: number;
  semJuros: boolean;
}

/**
 * Simulação de parcelamento no cartão de crédito.
 * Quando "repassar juros" está ativo, o total é calculado para que a loja receba o valor
 * líquido integral após a taxa da maquininha: total = valor / (1 - taxa).
 */
export function parcelamento(s: Settings, valor: number, max = s.pdv.parcelasMax): Parcela[] {
  const out: Parcela[] = [];
  if (valor <= 0) return out;
  for (let n = 1; n <= Math.min(max, 12); n++) {
    const taxa = s.pdv.taxasCredito[n - 1] ?? 0;
    const semJuros = !s.pdv.repassarJuros || n <= s.pdv.parcelasSemJuros;
    const total = semJuros ? valor : Math.round((valor / (1 - taxa / 100)) * 100) / 100;
    out.push({ n, parcela: Math.round((total / n) * 100) / 100, total, taxa, acrescimo: Math.round((total - valor) * 100) / 100, semJuros });
  }
  return out;
}

export const liquidoCartao = (s: Settings, valor: number, forma: 'debito' | 'credito', parcelas = 1) =>
  valor * (1 - (forma === 'debito' ? s.pdv.taxaDebito : s.pdv.taxasCredito[parcelas - 1] ?? 0) / 100);
