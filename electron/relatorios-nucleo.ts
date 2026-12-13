/**
 * Relatórios de erro para o desenvolvedor: limpeza de dados pessoais, agrupamento de
 * ocorrências iguais e texto das issues do GitHub. Sem dependências do Electron
 * (usado pelo processo principal e pelos testes unitários).
 */

export type OrigemOcorrencia = 'interface' | 'principal' | 'usuario' | 'assistente';
export type Gravidade = 'baixa' | 'media' | 'alta';

export interface Ocorrencia {
  /** erro = falha do programa; relato = problema descrito por uma pessoa ou pelo assistente */
  tipo: 'erro' | 'relato';
  origem: OrigemOcorrencia;
  mensagem: string;
  pilha?: string;
  /** rota aberta quando aconteceu */
  tela?: string;
  /** últimas telas/ações antes do erro */
  trilha?: string[];
  titulo?: string;
  descricao?: string;
  passos?: string;
  gravidade?: Gravidade;
  data: string;
}

export interface Ambiente {
  versao: string;
  sistema: string;
  electron?: string;
  instalacao: string;
  /** pasta desta instalação no repositório de diagnósticos */
  linkLogs?: string;
}

/* ------------------------------ Dados pessoais ------------------------------ */

const REGRAS: [RegExp, string][] = [
  // chaves e tokens (antes dos números, para não sobrar pedaço)
  [/\b(sk-ant-[\w-]{8,}|sk-[\w-]{16,}|gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|AIza[\w-]{20,}|xox[abp]-[\w-]{10,})/g, '<chave>'],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, '$1 <chave>'],
  [/([?&](?:key|token|apikey|api_key|senha|password)=)[^&\s"']+/gi, '$1<oculto>'],
  // e-mails
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>'],
  // pastas do usuário no Windows, macOS e Linux
  [/([A-Za-z]:\\+(?:Users|Usuários|Documents and Settings)\\+)[^\\/"'\s]+/gi, '$1<usuário>'],
  [/(\/(?:Users|home)\/)[^/"'\s]+/g, '$1<usuário>'],
  // CNPJ, CPF, telefones, IMEI e outras sequências longas de dígitos
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '<cnpj>'],
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '<cpf>'],
  [/(\+?55\s?)?\(?\b\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}\b/g, '<telefone>'],
  [/\b\d{8,}\b/g, '<número>'],
];

/** Remove dados pessoais e segredos de um texto antes de sair do computador da loja. */
export function limparDadosPessoais(texto: string | undefined): string {
  let t = String(texto ?? '');
  for (const [re, sub] of REGRAS) t = t.replace(re, sub);
  return t;
}

/* ------------------------------ Agrupamento ------------------------------ */

/** FNV-1a 32 bits em hexadecimal: estável entre computadores e versões. */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Mensagem sem as partes que mudam a cada ocorrência (números, ids, textos entre aspas). */
export function normalizarMensagem(m: string) {
  return limparDadosPessoais(m)
    .replace(/<[a-zçãáéíóú]+>/gi, '#')
    .replace(/["'`][^"'`]{0,80}["'`]/g, '"…"')
    .replace(/\b[0-9a-f]{8,}\b/gi, '#')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/** Primeira linha útil da pilha, sem número de linha/coluna nem hash do arquivo compilado. */
export function primeiroQuadro(pilha?: string) {
  const linha = (pilha || '').split('\n').map((l) => l.trim()).find((l) => /^at\s|@/.test(l));
  if (!linha) return '';
  return linha
    .replace(/\(?(?:file|https?|app):\/\/[^)]*\/([^/)]+?)(?:-[\w]{6,})?\.(?:js|ts|tsx|mjs)[^)]*\)?/g, '$1')
    .replace(/:\d+(:\d+)?/g, '')
    .slice(0, 120);
}

/** Identifica erros iguais vindos de qualquer instalação (mesma issue no GitHub). */
export function impressaoDigital(o: Pick<Ocorrencia, 'tipo' | 'mensagem' | 'pilha' | 'titulo' | 'descricao'>) {
  if (o.tipo === 'relato') return hash(`relato|${(o.titulo || '').trim().toLowerCase()}|${(o.descricao || '').trim().toLowerCase()}`);
  return hash(`erro|${normalizarMensagem(o.mensagem)}|${primeiroQuadro(o.pilha)}`);
}

/* ------------------------------ Texto das issues ------------------------------ */

export const MARCA_TITULO = (fp: string) => `CT-${fp}`;

const curto = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function tituloIssue(o: Ocorrencia, fp: string) {
  const base = o.tipo === 'relato' ? `[Relato] ${limparDadosPessoais(o.titulo || o.mensagem)}` : `[Erro automático] ${limparDadosPessoais(o.mensagem.split('\n')[0])}`;
  return `${curto(base, 110)} (${MARCA_TITULO(fp)})`;
}

const ORIGEM: Record<OrigemOcorrencia, string> = {
  interface: 'Interface (tela do app)',
  principal: 'Processo principal (Electron)',
  usuario: 'Relatado por um usuário',
  assistente: 'Relatado pelo assistente de IA',
};

const bloco = (s: string) => '```\n' + s.replace(/```/g, "'''") + '\n```';

export function corpoIssue(o: Ocorrencia, fp: string, amb: Ambiente) {
  const linhas = [
    o.tipo === 'relato' ? '## Problema relatado' : '## Erro capturado automaticamente',
    '',
    '| | |',
    '| --- | --- |',
    `| Origem | ${ORIGEM[o.origem]} |`,
    ...(o.gravidade ? [`| Gravidade | ${o.gravidade} |`] : []),
    `| Versão do app | ${amb.versao} |`,
    `| Sistema | ${amb.sistema}${amb.electron ? ` · Electron ${amb.electron}` : ''} |`,
    `| Tela | ${o.tela ? '`' + limparDadosPessoais(o.tela) + '`' : '—'} |`,
    `| Primeira ocorrência | ${o.data} |`,
    `| Instalação (anônima) | ${amb.linkLogs ? `[\`${amb.instalacao.slice(0, 8)}\`](${amb.linkLogs}) — logs e ambiente` : `\`${amb.instalacao.slice(0, 8)}\``} |`,
    `| Agrupamento | \`${MARCA_TITULO(fp)}\` |`,
    '',
  ];
  if (o.tipo === 'relato') {
    if (o.descricao) linhas.push('### Descrição', '', limparDadosPessoais(o.descricao), '');
    if (o.passos) linhas.push('### Como reproduzir', '', limparDadosPessoais(o.passos), '');
    if (o.mensagem && o.mensagem !== o.titulo) linhas.push('### Detalhes', '', bloco(limparDadosPessoais(o.mensagem)), '');
  } else {
    linhas.push('### Mensagem', '', bloco(limparDadosPessoais(o.mensagem)), '');
  }
  if (o.pilha) linhas.push('### Pilha', '', bloco(curto(limparDadosPessoais(o.pilha), 6000)), '');
  if (o.trilha?.length) linhas.push('### O que aconteceu antes', '', ...o.trilha.slice(-15).map((t) => `- ${limparDadosPessoais(t)}`), '');
  linhas.push('---', '_Relatório gerado pelo CellTech Pro. Dados pessoais (nomes de clientes, telefones, CPF, e-mails, IMEI e chaves) são removidos antes do envio._');
  return linhas.join('\n');
}

export function comentarioRepeticao(o: Ocorrencia, amb: Ambiente, vezes: number, reaberta: boolean) {
  return [
    reaberta ? '**Voltou a ocorrer depois de fechada.**' : `**Ocorreu de novo** (${vezes}× desde o último aviso desta instalação).`,
    '',
    `- Versão: ${amb.versao} · ${amb.sistema}`,
    `- Instalação: \`${amb.instalacao.slice(0, 8)}\``,
    `- Última vez: ${o.data}${o.tela ? ` · tela \`${limparDadosPessoais(o.tela)}\`` : ''}`,
  ].join('\n');
}

/** Erros que não indicam defeito do programa e não devem gerar relatório. */
export function ignorarErro(mensagem: string) {
  return /ResizeObserver loop|AbortError|Resposta interrompida|cancelad[oa]|The user aborted|Load failed|NetworkError when attempting/i.test(mensagem);
}

/** O token do instalador vem ofuscado por tools/preparar-relatorios.mjs (não é criptografia: só evita texto puro). */
export function desofuscar(t: string, chave = 'celltech-relatorios') {
  const b = Buffer.from(t, 'base64');
  const k = Buffer.from(chave);
  return Buffer.from(b.map((x, i) => x ^ k[i % k.length])).toString('utf8');
}
