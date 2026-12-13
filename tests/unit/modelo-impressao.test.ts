import { describe, expect, it } from 'vitest';
import { dadosDaOS, linhaVertical, modeloPadrao, preencherTexto, renderModeloHTML, htmlElemento, rotacaoEfetiva } from '../../src/print/modelo';
import { patternSVG } from '../../src/print/helpers';
import { defaultSettings } from '../../src/lib/defaults';
import type { ElementoModelo, OS } from '../../src/lib/types';

const os = (o: Partial<OS> = {}): OS =>
  ({
    id: 'o', numero: 42, clienteId: 'c', criadaEm: new Date(2026, 9, 16, 9, 5).toISOString(), atualizadaEm: new Date(2026, 9, 16, 9, 5).toISOString(), previsao: '2026-10-16T09:45',
    status: 'aberta', prioridade: 'normal', defeito: 'Não liga', laudo: '', checklist: {}, desconto: 0, sinal: 0, pagamentos: [], garantiaDias: 90, historico: [], fotos: [], observacoes: '',
    aparelho: { tipo: 'celular', marca: 'Samsung', modelo: 'A32', cor: 'Preto', imei: '', serial: '', senhaTipo: 'padrao', senha: '', padrao: [1, 2, 3, 6, 9], acessorios: '', estado: '' },
    itens: [{ id: 'i', tipo: 'peca', descricao: 'Troca de tela', qtd: 1, preco: 350, custo: 0, qualidade: 'Incell' }],
    ...o,
  }) as OS;
const ctx = { settings: defaultSettings(), clientes: [{ id: 'c', nome: 'Ana Lima', telefone: '11912345678', cpf: '' } as never], usuarios: [] };

describe('modelo livre de impressão', () => {
  it('dados da OS: cliente, serviço, qualidade da peça, valor e horários de entrada e saída', () => {
    const d = dadosDaOS(ctx, os());
    expect(d).toMatchObject({ cliente: 'Ana Lima', telefone: '(11) 91234-5678', aparelho: 'Samsung A32', servico: 'Troca de tela', qualidade_peca: 'Incell', entrada_hora: '09:05', saida: '16/10/2026 09:45', saida_hora: '09:45', os: '000042' });
    expect(d.valor).toMatch(/350,00/);
    expect(d.senha).toBe('Padrão 1-2-3-6-9');
    // OS antiga só com data: sem hora de saída
    expect(dadosDaOS(ctx, os({ previsao: '2026-10-20' }))).toMatchObject({ saida: '20/10/2026', saida_hora: '' });
  });

  it('linhas com informação vazia somem; texto fixo fica', () => {
    const dados = { cliente: 'Ana', cpf: '', telefone: '(11) 9' };
    expect(preencherTexto('CLIENTE\n{cliente}\nCPF: {cpf}\nTel: {telefone}', dados).texto).toBe('CLIENTE\nAna\nTel: (11) 9');
    expect(preencherTexto('Peça: {qualidade_peca}', { qualidade_peca: '' }).vazio).toBe(true);
    expect(preencherTexto('Texto fixo', {}).vazio).toBe(false);
    expect(preencherTexto('Chave {desconhecida}', {}).texto).toBe('Chave {desconhecida}');
    const el: ElementoModelo = { id: 'x', tipo: 'texto', nome: 'Peça', x: 0, y: 0, w: 10, h: 5, texto: 'Peça: {qualidade_peca}' };
    expect(htmlElemento(el, { qualidade_peca: '' }, { numeroOS: '1' })).toBe('');
    expect(htmlElemento(el, { qualidade_peca: '' }, { numeroOS: '1' }, true)).toContain('me-vazio'); // no editor aparece em cinza
  });

  it('etiqueta padrão cabe no papel (50×30, 40×60, 60×40, 100×50) com a senha na lateral direita', () => {
    for (const [w, h] of [[50, 30], [40, 60], [60, 40], [100, 50]]) {
      const m = modeloPadrao('etiqueta', w, h);
      expect(m).toMatchObject({ larguraMm: w, alturaMm: h });
      for (const el of m.elementos) {
        expect(el.x).toBeGreaterThanOrEqual(0);
        expect(el.y).toBeGreaterThanOrEqual(0);
        expect(el.x + el.w).toBeLessThanOrEqual(w + 0.01);
        expect(el.y + el.h).toBeLessThanOrEqual(h + 0.01);
      }
      const senha = m.elementos.find((e) => e.tipo === 'senha')!;
      const cliente = m.elementos.find((e) => e.texto === '{cliente}')!;
      expect(senha.x).toBeGreaterThan(cliente.x + cliente.w);
      expect(linhaVertical(m.elementos.find((e) => e.tipo === 'linha')!)).toBe(true);
    }
    // garantia e OS em folha começam desligadas (até a loja mexer no modelo)
    expect(modeloPadrao('garantia')).toMatchObject({ larguraMm: 210, alturaMm: 297, ativo: false });
  });

  it('impressão: esconde vazios, mantém posições em mm e reduz para outro papel', () => {
    const m = modeloPadrao('etiqueta', 50, 30);
    const dados = dadosDaOS(ctx, os({ itens: [] }));
    const html = renderModeloHTML(m, dados, { numeroOS: '000042', senha: { tipo: 'pin', valor: '1234', padrao: [] } }, { widthMm: 50, heightMm: 30, margemMm: 0 }, { attrs: 'data-etiqueta-os' });
    expect(html).toContain('data-etiqueta-os');
    expect(html).toContain('Ana Lima');
    expect(html).toContain('1234');
    expect(html).not.toContain('Peça:'); // OS sem qualidade de peça
    expect(html).not.toContain('transform:scale');
    const menor = renderModeloHTML(m, dados, { numeroOS: '1' }, { widthMm: 40, heightMm: 25, margemMm: 0 });
    expect(menor).toContain('transform:scale(0.8000)');
    expect(renderModeloHTML(m, dados, { numeroOS: '1' }, { widthMm: 50, heightMm: 30, margemMm: 0 }, { vias: 2 }).match(/class="page"/g)).toHaveLength(2);
  });

  it('senha em padrão: desenho com os números da ordem, início e fim marcados', () => {
    const svg = patternSVG([1, 5, 9, 6], 90, { numerado: true });
    for (const n of ['1', '2', '3', '4']) expect(svg).toContain(`>${n}</text>`);
    expect(svg).toMatch(/data-inicio/);
    expect(svg).toMatch(/data-fim/);
  });

  it('giro na impressão: etiqueta deitada em papel em pé gira 90° sozinha; giro escolhido vale', () => {
    const deitada = modeloPadrao('etiqueta', 60, 40);
    expect(rotacaoEfetiva(deitada, 40, 60)).toBe(90);
    expect(rotacaoEfetiva(deitada, 60, 40)).toBe(0);
    expect(rotacaoEfetiva({ ...deitada, rotacao: 270 }, 40, 60)).toBe(270);
    expect(rotacaoEfetiva({ ...deitada, rotacao: 0 }, 40, 60)).toBe(0);
    const dados = dadosDaOS(ctx, os());
    const html = renderModeloHTML(deitada, dados, { numeroOS: '1' }, { widthMm: 40, heightMm: 60, margemMm: 0 });
    expect(html).toContain('data-giro="90"');
    expect(html).toContain('transform:translate(40mm,0mm) rotate(90deg)'); // ocupa exatamente o papel 40×60
    const vira = renderModeloHTML({ ...deitada, rotacao: 180 }, dados, { numeroOS: '1' }, { widthMm: 60, heightMm: 40, margemMm: 0 });
    expect(vira).toContain('translate(60mm,40mm) rotate(180deg)');
  });

  it('letra com aspas (Georgia, Arial Black…) não quebra o estilo impresso; 2 vias trazem a via', () => {
    const el: ElementoModelo = { id: 'f', tipo: 'texto', nome: 'T', x: 1, y: 1, w: 20, h: 5, texto: 'Oi {via}', tamanho: 14, negrito: true, fonte: '"Arial Black", Arial, sans-serif', borda: 1 };
    const m = { larguraMm: 50, alturaMm: 30, elementos: [el] };
    const html = renderModeloHTML(m, { via: '' }, { numeroOS: '1' }, { widthMm: 50, heightMm: 30, margemMm: 0 }, { vias: 2 });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const st = (doc.querySelector('[data-elemento="f"]') as HTMLElement).style;
    expect(st.fontSize).toBe('14pt');
    expect(st.fontWeight).toBe('800');
    expect(st.fontFamily).toContain('Arial Black');
    expect(st.borderTopStyle).toBe('solid');
    expect([...doc.querySelectorAll('[data-elemento="f"]')].map((x) => x.textContent)).toEqual(['Oi VIA DO CLIENTE', 'Oi VIA DA LOJA']);
  });
});
