import { describe, expect, it } from 'vitest';
import { planoAutoConfiguracao, usoDaImpressora } from '../../src/lib/impressorasAuto';
import { servicoDaOS, termosServicoPadrao } from '../../src/lib/garantiaServicos';
import { defaultPrinters } from '../../src/lib/defaults';

describe('reconhecimento das impressoras pelo nome', () => {
  it('etiquetas, cupom térmico, A4 e virtuais', () => {
    expect(usoDaImpressora('ELGIN L42 PRO FULL')).toBe('etiqueta');
    expect(usoDaImpressora('Elgin L42Pro')).toBe('etiqueta');
    expect(usoDaImpressora('ELGIN L42PRO FULL')).toBe('etiqueta');
    expect(usoDaImpressora('L42 PRO FULL')).toBe('etiqueta');
    expect(usoDaImpressora('EPSON TM-T20X Receipt5')).toBe('termica');
    expect(usoDaImpressora('EPSON L3250 Series (Cópia 1)')).toBe('a4');
    expect(usoDaImpressora('ZDesigner GC420t (EPL)')).toBe('etiqueta');
    expect(usoDaImpressora('Argox OS-214 plus series PPLA')).toBe('etiqueta');
    expect(usoDaImpressora('EPSON TM-T20X Receipt')).toBe('termica');
    expect(usoDaImpressora('ELGIN i9(USB)')).toBe('termica');
    expect(usoDaImpressora('MP-4200 TH')).toBe('termica');
    expect(usoDaImpressora('POS-80')).toBe('termica');
    expect(usoDaImpressora('EPSON L3250 Series')).toBe('a4');
    expect(usoDaImpressora('HP LaserJet Pro M404')).toBe('a4');
    expect(usoDaImpressora('Microsoft Print to PDF')).toBeNull();
    expect(usoDaImpressora('OneNote (Desktop)')).toBeNull();
    expect(usoDaImpressora('Fax')).toBeNull();
  });

  it('liga as três impressoras padrão às do computador (só as que ainda não têm impressora)', () => {
    const cadastradas = defaultPrinters();
    const plano = planoAutoConfiguracao(cadastradas, ['Microsoft Print to PDF', 'EPSON L3250 Series', 'ELGIN L42 PRO FULL', 'ELGIN i9(USB)']);
    const por = Object.fromEntries(plano.map((p) => [p.doc, p.sistema]));
    expect(por.etiqueta).toBe('ELGIN L42 PRO FULL');
    expect(por.os).toBe('ELGIN i9(USB)');
    expect(por.garantia).toBe('EPSON L3250 Series');
    // já configurada não muda; sem térmica no computador, a da OS fica como está
    const ja = cadastradas.map((i) => (i.documentos.includes('etiqueta') ? { ...i, deviceName: 'Outra' } : i));
    const plano2 = planoAutoConfiguracao(ja, ['ELGIN L42 PRO FULL', 'HP LaserJet']);
    expect(plano2.map((p) => p.doc).sort()).toEqual(['garantia']);
  });
});

describe('serviço na etiqueta da OS', () => {
  const termos = termosServicoPadrao();
  const item = (descricao: string, tipo: 'peca' | 'servico' = 'servico') => ({ id: descricao, tipo, descricao, qtd: 1, preco: 1, custo: 0 });
  it('usa os tipos reconhecidos, senão os serviços, senão o defeito', () => {
    expect(servicoDaOS({ itens: [item('Tela iPhone 11', 'peca'), item('Mão de obra')], defeito: '' }, termos)).toBe('Troca de tela');
    expect(servicoDaOS({ itens: [item('Troca de tela'), item('Troca de bateria')], defeito: '' }, termos)).toBe('Troca de tela + Troca de bateria');
    expect(servicoDaOS({ itens: [item('Limpeza interna'), item('Mão de obra')], defeito: 'Sujo' }, termos)).toBe('Limpeza interna');
    expect(servicoDaOS({ itens: [], defeito: 'Não liga\nCaiu na água' }, termos)).toBe('Não liga');
  });
});
