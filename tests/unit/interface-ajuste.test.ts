import { describe, expect, it } from 'vitest';
import { colunaDe, cssDaInterface, nomeDe, rotaBase, seletorDe } from '../../src/lib/interfaceAjuste';

describe('ajustar a tela', () => {
  const montar = () => {
    document.body.innerHTML = `<div data-ui-raiz="/clientes"><div><h1>Clientes</h1><table><thead><tr><th>Cliente</th><th>Contato</th></tr></thead><tbody>
      ${['Ana', 'Bruno', 'Carla'].map((n) => `<tr><td><div><span class="av">X</span><div><div class="nome">${n}</div><div class="cid">SP</div></div></div></td><td>(11) 9</td></tr>`).join('')}
      </tbody></table></div></div>`;
  };

  it('um nome escolhido vale para os nomes de todas as linhas (e não para a cidade)', () => {
    montar();
    const nome = document.querySelectorAll('.nome')[1];
    const todos = seletorDe(nome)!;
    expect([...document.querySelectorAll(todos)].map((e) => e.textContent)).toEqual(['Ana', 'Bruno', 'Carla']);
    const so = seletorDe(nome, false)!;
    expect([...document.querySelectorAll(so)].map((e) => e.textContent)).toEqual(['Bruno']);
    const col = colunaDe(nome)!;
    expect(document.querySelectorAll(col).length).toBe(4); // cabeçalho + 3 linhas
    expect(seletorDe(document.querySelector('h1')!)).toContain('h1:nth-child(1)');
  });

  it('gera o CSS salvo e ignora chaves estranhas; rota sem identificador; nomes', () => {
    const css = cssDaInterface({ ajustes: { '[data-ui-raiz="/x"] > div': { tamanho: 12, negrito: true }, 'a{}b': { tamanho: 9 }, '[data-ui-raiz="/x"] tr > :nth-child(2)': { largura: 120 } } });
    expect(css).toContain('font-size:12px !important');
    expect(css).toContain('font-weight:700 !important');
    expect(css).toContain('max-width:120px !important');
    expect(css).not.toContain('a{}b');
    expect(rotaBase('/os/abc123')).toBe('/os/:id');
    expect(rotaBase('/')).toBe('/');
    expect(nomeDe({ nomes: { 'menu:/os': 'Bancada' } }, 'menu:/os', 'Ordens')).toBe('Bancada');
    expect(nomeDe({ nomes: { 'menu:/os': '  ' } }, 'menu:/os', 'Ordens')).toBe('Ordens');
  });
});
