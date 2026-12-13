import type { BlocoDoc, DocEditavel } from '../lib/types';

/**
 * Blocos dos documentos impressos (OS e garantia). A loja reorganiza no editor de impressão:
 * ordem (arrastando), mostrar/ocultar, título, tamanho, negrito, alinhamento e largura (inteira/metade).
 */

export interface DefBloco {
  id: string;
  nome: string;
  /** título impresso padrão (vazio = bloco sem título) */
  titulo: string;
  largura: 'inteira' | 'metade';
}

export const BLOCOS: Record<DocEditavel, DefBloco[]> = {
  os: [
    { id: 'cabecalho', nome: 'Cabeçalho da loja', titulo: 'Ordem de Serviço', largura: 'inteira' },
    { id: 'cliente', nome: 'Cliente', titulo: 'Cliente', largura: 'metade' },
    { id: 'aparelho', nome: 'Aparelho e senha', titulo: 'Aparelho', largura: 'metade' },
    { id: 'entrada', nome: 'Checklist de entrada', titulo: 'Checklist de entrada', largura: 'inteira' },
    { id: 'defeito', nome: 'Defeito relatado', titulo: 'Defeito relatado pelo cliente', largura: 'metade' },
    { id: 'laudo', nome: 'Laudo técnico', titulo: 'Laudo técnico', largura: 'metade' },
    { id: 'servicos', nome: 'Serviços, peças e valores', titulo: 'Serviços e peças', largura: 'inteira' },
    { id: 'responsaveis', nome: 'Técnico, atendente e garantia', titulo: '', largura: 'inteira' },
    { id: 'observacoes', nome: 'Observações', titulo: 'Observações', largura: 'inteira' },
    { id: 'termos', nome: 'Termos e condições', titulo: 'Termos e condições', largura: 'inteira' },
    { id: 'assinaturas', nome: 'Assinaturas', titulo: '', largura: 'inteira' },
    { id: 'rodape', nome: 'QR Code e código de barras', titulo: '', largura: 'inteira' },
  ],
  garantia: [
    { id: 'cabecalho', nome: 'Cabeçalho da loja', titulo: 'Termo de Garantia', largura: 'inteira' },
    { id: 'cliente', nome: 'Cliente', titulo: 'Cliente', largura: 'metade' },
    { id: 'aparelho', nome: 'Aparelho', titulo: 'Aparelho', largura: 'metade' },
    { id: 'servicos', nome: 'Serviços e peças cobertos', titulo: 'Serviços e peças cobertos', largura: 'inteira' },
    { id: 'prazo', nome: 'Prazo e termos por serviço', titulo: '', largura: 'inteira' },
    { id: 'entrada', nome: 'Estado do aparelho na entrada', titulo: 'Estado do aparelho na entrada', largura: 'inteira' },
    { id: 'cobertura', nome: 'Cobertura desta garantia', titulo: 'Cobertura desta garantia', largura: 'inteira' },
    { id: 'condicoes', nome: 'Condições gerais', titulo: 'Condições gerais', largura: 'inteira' },
    { id: 'assinaturas', nome: 'Assinaturas', titulo: '', largura: 'inteira' },
    { id: 'rodape', nome: 'QR Code e código de barras', titulo: '', largura: 'inteira' },
  ],
};

export const layoutPadrao = (doc: DocEditavel): BlocoDoc[] =>
  BLOCOS[doc].map((b) => ({ id: b.id, ativo: true, titulo: '', escala: 1, negrito: false, alinhamento: 'esq', largura: b.largura }));

/** Layout salvo + blocos novos de versões futuras (no fim), sem blocos que deixaram de existir. */
export function mesclarLayout(salvo: BlocoDoc[] | undefined, doc: DocEditavel): BlocoDoc[] {
  const padrao = layoutPadrao(doc);
  if (!salvo?.length) return padrao;
  const conhecidos = new Set(padrao.map((b) => b.id));
  const lista = salvo.filter((b) => conhecidos.has(b.id)).map((b) => ({ ...padrao.find((p) => p.id === b.id)!, ...b }));
  for (const p of padrao) if (!lista.some((b) => b.id === p.id)) lista.push(p);
  return lista;
}

export const defBloco = (doc: DocEditavel, id: string) => BLOCOS[doc].find((b) => b.id === id)!;
