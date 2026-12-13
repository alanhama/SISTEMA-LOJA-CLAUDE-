import { describe, expect, it } from 'vitest';
import { citaTermo, diasDoTermo, termosAplicaveis, termosServicoPadrao } from '../../src/lib/garantiaServicos';

const termos = termosServicoPadrao();
const nomes = (descricoes: string[]) => termosAplicaveis(termos, descricoes).map((a) => a.termo.nome);

describe('garantia por tipo de serviço', () => {
  it('só tela → só o termo da tela', () => {
    expect(nomes(['Tela iPhone 11 (Incell)', 'Mão de obra — troca de tela'])).toEqual(['Troca de tela']);
  });

  it('só bateria → só o termo da bateria', () => {
    expect(nomes(['Bateria iPhone 12/12 Pro', 'Mão de obra'])).toEqual(['Troca de bateria']);
  });

  it('tela e bateria → um termo para cada, com os itens de cada um', () => {
    const r = termosAplicaveis(termos, ['Troca de tela iPhone 11', 'Troca de bateria', 'Mão de obra']);
    expect(r.map((a) => a.termo.nome)).toEqual(['Troca de tela', 'Troca de bateria']);
    expect(r[0].itens).toEqual(['Troca de tela iPhone 11']);
    expect(r[1].itens).toEqual(['Troca de bateria']);
  });

  it('nenhum reconhecido → lista vazia (vale o termo geral)', () => {
    expect(nomes(['Mão de obra', 'Película 3D'])).toEqual([]);
    expect(nomes([])).toEqual([]);
  });

  it('ignora acentos e maiúsculas, compara por início de palavra', () => {
    expect(nomes(['TROCA DE CÂMERA TRASEIRA'])).toEqual(['Câmera']);
    expect(nomes(['Formatação e atualização do sistema'])).toEqual(['Software']);
    expect(nomes(['Microsolda na placa'])).toEqual(['Reparo em placa']);
    expect(citaTermo('Displaylink adaptador', { palavras: 'display' })).toBe(true); // início de palavra
    expect(citaTermo('Autotela', { palavras: 'tela' })).toBe(false); // não no meio da palavra
    expect(nomes(['Câmera frontal'])).toEqual(['Câmera']); // "frontal" não confunde com tela
  });

  it('termo desativado ou sem palavras não entra; prazo 0 usa o da OS', () => {
    const ajustados = termos.map((t) => (t.id === 'tela' ? { ...t, ativo: false } : t.id === 'bateria' ? { ...t, palavras: '' } : t));
    expect(termosAplicaveis(ajustados, ['Troca de tela', 'Troca de bateria'])).toEqual([]);
    expect(diasDoTermo({ ...termos[0], dias: 0 }, 120)).toBe(120);
    expect(diasDoTermo({ ...termos[0], dias: 180 }, 120)).toBe(180);
  });
});
