import { describe, expect, it } from 'vitest';
import { dataDaPrevisao, formatarPrevisao, normalizarPrevisao, osAtrasada, paraPrevisao, previsaoEm, previsaoPadrao, tempoAte } from '../../src/lib/prazo';

describe('prazo de saída com hora', () => {
  const base = new Date(2026, 9, 16, 14, 2); // 16/10/2026 14:02

  it('atalhos: agora + prazo, arredondado para os 5 minutos seguintes', () => {
    expect(previsaoEm(30, base)).toBe('2026-10-16T14:35');
    expect(previsaoEm(40, base)).toBe('2026-10-16T14:45');
    expect(previsaoEm(120, base)).toBe('2026-10-16T16:05');
    expect(previsaoEm(7 * 24 * 60, base)).toBe('2026-10-23T14:05');
    expect(paraPrevisao(base)).toBe('2026-10-16T14:02');
  });

  it('formata com e sem hora (OS antigas só com data)', () => {
    expect(formatarPrevisao('2026-10-16T15:40')).toBe('16/10/2026 15:40');
    expect(formatarPrevisao('2026-10-16')).toBe('16/10/2026');
    expect(formatarPrevisao('')).toBe('');
    expect(dataDaPrevisao('2026-10-16')?.getHours()).toBe(23); // só data vale até o fim do dia
  });

  it('atraso considera a hora; pronta/entregue nunca atrasam', () => {
    const agora = new Date(2026, 9, 16, 15, 41);
    expect(osAtrasada({ status: 'em_reparo', previsao: '2026-10-16T15:40' }, agora)).toBe(true);
    expect(osAtrasada({ status: 'em_reparo', previsao: '2026-10-16T16:00' }, agora)).toBe(false);
    expect(osAtrasada({ status: 'em_reparo', previsao: '2026-10-16' }, agora)).toBe(false);
    expect(osAtrasada({ status: 'em_reparo', previsao: '2026-10-15' }, agora)).toBe(true);
    expect(osAtrasada({ status: 'pronta', previsao: '2026-10-15' }, agora)).toBe(false);
    expect(tempoAte('2026-10-16T16:20', agora)).toBe('em 39 min');
    expect(tempoAte('2026-10-16T13:41', agora)).toBe('há 2 h');
    expect(tempoAte('2026-10-19T15:41', agora)).toBe('em 3 dias');
  });

  it('formatos aceitos para a previsão (ex.: vindos do assistente) e prazo padrão de 0 dias', () => {
    expect(normalizarPrevisao('2026-10-17')).toBe('2026-10-17');
    expect(normalizarPrevisao('2026-10-17 14:30')).toBe('2026-10-17T14:30');
    expect(normalizarPrevisao('2026-10-17T14:30:00')).toBe('2026-10-17T14:30');
    expect(normalizarPrevisao(new Date(2026, 9, 17, 14, 30).toISOString())).toBe('2026-10-17T14:30'); // ISO com Z → hora local
    expect(normalizarPrevisao('amanhã')).toBeNull();
    expect(normalizarPrevisao('2026-10-17T25:00')).toBeNull();
    expect(previsaoPadrao(0, base)).toBe('2026-10-16T18:00'); // mesmo dia: 18h
    expect(previsaoPadrao(0, new Date(2026, 9, 16, 17, 50))).toBe('2026-10-16T18:50'); // já perto das 18h: daqui a 1 h
    expect(previsaoPadrao(2, base)).toBe('2026-10-18T14:05');
  });
});
