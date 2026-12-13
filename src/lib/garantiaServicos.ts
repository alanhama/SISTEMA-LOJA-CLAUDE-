import type { OS, TermoServico } from './types';

/**
 * Garantia por tipo de serviço: cada termo (troca de tela, bateria, conector…) tem palavras que o
 * identificam, prazo e texto próprios. A garantia impressa traz só os termos dos serviços feitos na OS.
 * Os textos abaixo são o ponto de partida; a loja edita em Configurações › Garantias.
 */

export const termosServicoPadrao = (): TermoServico[] => [
  {
    id: 'tela',
    nome: 'Troca de tela',
    palavras: 'tela, display, lcd, oled, incell, touch',
    dias: 90,
    ativo: true,
    termo: [
      'Cobre defeitos de funcionamento da tela substituída: falhas de imagem, manchas, linhas, pixels apagados e falhas no toque (touch).',
      'Não cobre tela trincada, quebrada, com manchas de pressão ou marcas de impacto após a entrega, nem danos por contato com líquidos.',
      'Telas de reposição podem ter pequenas diferenças de brilho, cor e sensibilidade em relação à original.',
      'Em alguns modelos (ex.: iPhone), o sistema pode exibir aviso de peça não original e funções como True Tone podem ser afetadas; isso não caracteriza defeito.',
    ].join('\n'),
  },
  {
    id: 'bateria',
    nome: 'Troca de bateria',
    palavras: 'bateria',
    dias: 90,
    ativo: true,
    termo: [
      'Cobre defeitos de fabricação da bateria substituída: desligamentos inesperados, não reter carga e estufamento sem causa externa.',
      'A capacidade da bateria diminui naturalmente com o uso e os ciclos de carga; essa perda gradual não é defeito.',
      'Não cobre danos causados por carregadores não homologados, calor excessivo, umidade, queda ou perfuração.',
      'Em alguns modelos (ex.: iPhone), a saúde da bateria pode aparecer como "peça desconhecida"; isso não caracteriza defeito.',
    ].join('\n'),
  },
  {
    id: 'conector',
    nome: 'Conector de carga',
    palavras: 'conector, dock, flex de carga, porta de carga, entrada de carga',
    dias: 90,
    ativo: true,
    termo: [
      'Cobre defeitos de funcionamento do conector de carga substituído (não carregar, mau contato, não reconhecer o cabo).',
      'Não cobre conector danificado por cabos forçados, sujeira, oxidação ou contato com líquidos após a entrega.',
    ].join('\n'),
  },
  {
    id: 'camera',
    nome: 'Câmera',
    palavras: 'camera, lente da camera, modulo da camera',
    dias: 90,
    ativo: true,
    termo: [
      'Cobre defeitos de funcionamento da câmera ou lente substituída (não abrir, imagem borrada ou manchada por falha da peça).',
      'Não cobre lente riscada ou quebrada após a entrega, nem danos por queda ou umidade.',
    ].join('\n'),
  },
  {
    id: 'placa',
    nome: 'Reparo em placa',
    palavras: 'placa, solda, microsolda, reballing, curto, oxidacao',
    dias: 90,
    ativo: true,
    termo: [
      'Cobre o defeito reparado na placa, descrito nesta ordem de serviço.',
      'Aparelhos com oxidação ou reparos anteriores podem apresentar novos defeitos em outros pontos da placa, que não estão cobertos.',
      'A garantia é perdida se o aparelho for aberto ou reparado por terceiros.',
    ].join('\n'),
  },
  {
    id: 'software',
    nome: 'Software',
    palavras: 'software, sistema, formatacao, atualizacao, restauracao, reinstalacao',
    dias: 90,
    ativo: true,
    termo: [
      'Cobre o funcionamento do sistema conforme entregue (restauração, atualização ou formatação).',
      'Não cobre perda de dados, aplicativos instalados depois, vírus, desbloqueios ou alterações feitas pelo usuário.',
    ].join('\n'),
  },
];

const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Palavras do termo (separadas por vírgula), já sem acento. */
export const palavrasDe = (t: Pick<TermoServico, 'palavras'>) =>
  t.palavras
    .split(/[,;\n]/)
    .map((p) => normalizar(p.trim()))
    .filter(Boolean);

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O texto (peça/serviço) cita alguma palavra do termo? Compara sem acento e por início de palavra. */
export function citaTermo(texto: string, t: Pick<TermoServico, 'palavras'>) {
  const n = normalizar(texto);
  return palavrasDe(t).some((p) => new RegExp(`(^|[^a-z0-9])${escapar(p)}`).test(n));
}

export interface TermoAplicado {
  termo: TermoServico;
  /** peças/serviços da OS que levaram a este termo */
  itens: string[];
}

/** Termos de garantia que valem para os serviços/peças informados (na ordem configurada). */
export function termosAplicaveis(termos: TermoServico[] | undefined, descricoes: string[]): TermoAplicado[] {
  const lista = (termos || []).filter((t) => t.ativo && palavrasDe(t).length);
  const out: TermoAplicado[] = [];
  for (const termo of lista) {
    const itens = descricoes.filter((d) => d && citaTermo(d, termo));
    if (itens.length) out.push({ termo, itens: [...new Set(itens)] });
  }
  return out;
}

/** Prazo efetivo do termo: o dele ou, se 0, o prazo da OS. */
export const diasDoTermo = (t: TermoServico, diasOS: number) => (t.dias > 0 ? t.dias : diasOS);

/**
 * O que vai ser feito no aparelho, em poucas palavras (etiqueta da OS): os tipos de serviço reconhecidos
 * ("Troca de tela + Troca de bateria"); senão as descrições dos serviços/peças; senão o defeito relatado.
 */
export function servicoDaOS(os: Pick<OS, 'itens' | 'defeito'>, termos: TermoServico[] | undefined) {
  const descricoes = os.itens.map((i) => i.descricao).filter(Boolean);
  const reconhecidos = termosAplicaveis(termos, descricoes).map((a) => a.termo.nome);
  if (reconhecidos.length) return reconhecidos.join(' + ');
  const servicos = os.itens.filter((i) => i.tipo === 'servico' && i.descricao && !/^m[aã]o de obra$/i.test(i.descricao.trim())).map((i) => i.descricao);
  const lista = servicos.length ? servicos : descricoes;
  if (lista.length) return lista.join(' + ');
  return (os.defeito || '').split('\n')[0].trim();
}
