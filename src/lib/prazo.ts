/**
 * Previsão de saída da OS com hora. Guardada como texto local:
 *  - "AAAA-MM-DDTHH:mm" (com hora, o padrão novo), ou
 *  - "AAAA-MM-DD" (OS antigas, só data: vale até o fim do dia).
 */

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** Data local → "AAAA-MM-DDTHH:mm". */
export function paraPrevisao(d: Date) {
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}T${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

export const temHora = (p?: string) => !!p && p.length > 10 && p.includes('T');

/** Momento da previsão (só data = 23:59 daquele dia). */
export function dataDaPrevisao(p?: string): Date | null {
  if (!p) return null;
  const [d, h] = p.split('T');
  const [a, m, dia] = d.split('-').map(Number);
  if (!a || !m || !dia) return null;
  const [hh, mm] = h ? h.split(':').map(Number) : [23, 59];
  return new Date(a, m - 1, dia, hh || 0, mm || 0);
}

/** "16/10/2026 15:40" ou "16/10/2026". */
export function formatarPrevisao(p?: string) {
  const d = dataDaPrevisao(p);
  if (!d) return '';
  const data = `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()}`;
  return temHora(p) ? `${data} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}` : data;
}

/** Hora (HH:mm) de um instante ISO ou de uma previsão com hora. */
export function horaDe(iso?: string) {
  if (!iso) return '';
  const d = iso.length > 16 || iso.endsWith('Z') ? new Date(iso) : dataDaPrevisao(iso);
  return d ? `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}` : '';
}

/** Data e hora (dd/mm/aaaa HH:mm) de um instante ISO. */
export function dataHoraDe(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

/** A OS passou do horário previsto (e ainda não está pronta/entregue/cancelada)? */
export function osAtrasada(os: { status: string; previsao?: string }, agora = new Date()) {
  if (['pronta', 'entregue', 'cancelada', 'sem_reparo'].includes(os.status)) return false;
  const d = dataDaPrevisao(os.previsao);
  return !!d && d.getTime() < agora.getTime();
}

/** Atalhos de prazo para a previsão de saída (a partir de agora). */
export const PRAZOS_RAPIDOS: { rotulo: string; minutos: number }[] = [
  { rotulo: '30 min', minutos: 30 },
  { rotulo: '40 min', minutos: 40 },
  { rotulo: '1 h', minutos: 60 },
  { rotulo: '2 h', minutos: 120 },
  { rotulo: '4 h', minutos: 240 },
  { rotulo: '1 dia', minutos: 24 * 60 },
  { rotulo: '2 dias', minutos: 2 * 24 * 60 },
  { rotulo: '3 dias', minutos: 3 * 24 * 60 },
  { rotulo: '7 dias', minutos: 7 * 24 * 60 },
];

/** Previsão = agora + prazo (minutos), arredondada para os 5 minutos seguintes. */
export function previsaoEm(minutos: number, base = new Date()) {
  const d = new Date(base.getTime() + minutos * 60_000);
  d.setSeconds(0, 0);
  const resto = d.getMinutes() % 5;
  if (resto) d.setMinutes(d.getMinutes() + (5 - resto));
  return paraPrevisao(d);
}

/**
 * Aceita "AAAA-MM-DD", "AAAA-MM-DD HH:mm", "AAAA-MM-DDTHH:mm(:ss)" e ISO com fuso ("…Z", "…-03:00")
 * e devolve no formato guardado (hora local). Inválido → null.
 */
export function normalizarPrevisao(v: string): string | null {
  const t = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return dataDaPrevisao(t) ? t : null;
  const m = t.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return null;
  if (m[4]) {
    const d = new Date(t.replace(' ', 'T'));
    return Number.isNaN(d.getTime()) ? null : paraPrevisao(d);
  }
  return Number(m[2]) < 24 && Number(m[3]) < 60 && dataDaPrevisao(m[1]) ? `${m[1]}T${m[2]}:${m[3]}` : null;
}

/** Saída padrão de uma OS nova: dias a partir de agora; 0 dias = hoje às 18h (ou daqui a 1 h, se já passou). */
export function previsaoPadrao(dias: number, base = new Date()) {
  if (dias > 0) return previsaoEm(dias * 24 * 60, base);
  const d = new Date(base);
  d.setHours(18, 0, 0, 0);
  return d.getTime() > base.getTime() + 30 * 60_000 ? paraPrevisao(d) : previsaoEm(60, base);
}

/** Quanto falta (ou quanto passou) em linguagem simples: "em 35 min", "há 2 h", "em 3 dias". */
export function tempoAte(p?: string, agora = new Date()) {
  const d = dataDaPrevisao(p);
  if (!d) return '';
  const min = Math.round((d.getTime() - agora.getTime()) / 60_000);
  const abs = Math.abs(min);
  const txt = abs < 60 ? `${abs} min` : abs < 48 * 60 ? `${Math.round(abs / 60)} h` : `${Math.round(abs / 1440)} dias`;
  return min >= 0 ? `em ${txt}` : `há ${txt}`;
}

/** Qualidades comuns de peças (sugestões; a loja pode escrever outra). */
export const QUALIDADES_PECA = ['Original', 'OLED', 'Incell', 'Diamond', 'Premium', 'Nacional', 'Importada', 'Paralela', 'Retirada (usada)'];
