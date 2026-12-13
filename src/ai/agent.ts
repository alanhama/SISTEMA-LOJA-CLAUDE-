import { osAtrasada } from '../lib/prazo';
import type { IAConfig, Usuario } from '../lib/types';
import { useStore } from '../lib/store';
import { ROLES } from '../lib/defaults';
import { dateTimeBR, diaLocal, money, nowISO, padNum, todayISO } from '../lib/format';
import { criarSessao, ErroIA, mensagemErro, protocoloDe, type Anexo, type SessaoLLM } from './llm';
import { ferramentasPara, validarEntrada, type CtxFerramenta, type Ferramenta } from './tools';
import { SKILL_FISCAL } from './toolsFiscal';

/**
 * Agente do assistente: conversa com o modelo e executa as ferramentas pedidas,
 * pedindo confirmação ao usuário antes de qualquer alteração de dados.
 */

export type EventoAgente =
  | { tipo: 'texto'; delta: string }
  | { tipo: 'ferramenta_inicio'; id: string; nome: string; rotulo: string; escrita: boolean }
  | { tipo: 'ferramenta_fim'; id: string; ok: boolean; detalhe?: string }
  | { tipo: 'uso'; entrada: number; saida: number }
  | { tipo: 'aviso'; texto: string };

export interface Confirmacao {
  ferramenta: Ferramenta;
  input: Record<string, unknown>;
  resumo: string;
}

const MAX_RODADAS = 10;

export function promptSistema(cfg: IAConfig) {
  const s = useStore.getState().settings;
  const loja = s.loja;
  return [
    `Você é o assistente de inteligência artificial integrado ao sistema de gestão da loja "${loja.nome}", uma loja de assistência técnica e venda de celulares no Brasil.`,
    'Você ajuda atendentes, vendedores, técnicos e gestores no dia a dia: consulta e opera ordens de serviço, clientes (CRM), estoque (peças, acessórios e lista de pedidos), vendas, garantias e notas fiscais, e apoia diagnósticos técnicos de smartphones (iPhone e Android).',
    '',
    '## Como trabalhar',
    '- Use as ferramentas para obter dados reais do sistema antes de responder. Nunca invente números de OS, preços, estoques, clientes ou valores.',
    '- Para alterar dados (cadastrar, atualizar, lançar), chame diretamente a ferramenta correspondente: o sistema mostra a ação ao usuário e pede confirmação antes de executar. Não peça permissão em texto antes de chamar.',
    '- Se faltar uma informação essencial para uma ação (por exemplo, o modelo do aparelho ou o defeito), pergunte de forma objetiva.',
    '- Quando a ferramenta retornar erro, explique o motivo em linguagem simples e sugira o próximo passo.',
    '- Para encontrar registros por nome ou número, busque primeiro (buscar_clientes, buscar_ordens_servico, buscar_produtos) e use os IDs retornados.',
    '',
    '## Estilo',
    '- Responda em português do Brasil, de forma direta e cordial, com frases curtas.',
    '- Valores em reais (R$ 1.234,56) e datas no formato dd/mm/aaaa.',
    '- Use listas ou tabelas em Markdown quando apresentar vários itens. Destaque números de OS (ex.: OS 001023).',
    '- Ao redigir mensagens para clientes, use tom profissional e simpático, sem promessas de prazo ou preço que o sistema não confirme.',
    '',
    '## Diagnóstico técnico',
    '- Sugira causas prováveis em ordem de probabilidade, testes para confirmar e peças envolvidas. Deixe claro quando algo é hipótese.',
    '- Consulte a base técnica (base_diagnostico) para códigos de erro e sintomas.',
    '',
    '## Problemas no sistema',
    '- Se o usuário disser que algo deu erro, travou, sumiu ou não funcionou no programa, consulte erros_recentes, explique o que for possível resolver na hora e use relatar_problema para enviar o caso ao desenvolvedor (com tela, passos e o código CT-… quando houver). Você não altera o código do programa: o desenvolvedor corrige e publica uma nova versão.',
    '',
    '## Compras do fornecedor (nota ou pedido em PDF/foto)',
    `- Quando o usuário mandar a nota/pedido do distribuidor e pedir para pôr no estoque: leia TODOS os itens (descrição, quantidade, custo unitário, código), identifique tipo de peça, qualidade e o aparelho em que serve, e chame dar_entrada_compra_fornecedor UMA vez com a lista inteira. O preço de venda dos novos sai da margem da loja (${s.estoque?.margemPadraoPct ?? 100}%), a não ser que o usuário diga outro.`,
    '- Se voltar "duvidas", pergunte qual produto é cada item e chame de novo. Nunca invente custo nem quantidade: o que não der para ler, pergunte.',
    '',
    SKILL_FISCAL,
    '',
    '## Limites',
    '- Não ajude a remover ou contornar Bloqueio de Ativação (iCloud), conta Google (FRP), bloqueios de operadora/IMEI ou alterar IMEI. Oriente a exigir comprovante de propriedade e procurar os canais oficiais.',
    '- Não exponha senhas de desbloqueio de aparelhos.',
    '- Você só tem as permissões do usuário logado; algumas ferramentas não estão disponíveis para todos os perfis.',
    ...(cfg.anonimizar ? ['- Dados pessoais (telefone, CPF, e-mail) chegam mascarados por privacidade; não tente deduzi-los.'] : []),
    ...(cfg.instrucoes.trim() ? ['', '## Instruções da loja', cfg.instrucoes.trim()] : []),
  ].join('\n');
}

/** Contexto que muda a cada mensagem (fica fora do prompt de sistema para aproveitar o cache). */
export function contextoTela(u: Usuario, pathname: string) {
  const s = useStore.getState();
  const partes = [`Data e hora: ${dateTimeBR(nowISO())}`, `Usuário: ${u.nome} (${ROLES[u.role]})`, `Tela aberta: ${pathname}`];
  const m = pathname.match(/^\/os\/([^/]+)$/);
  if (m && m[1] !== 'nova') {
    const os = s.ordens.find((o) => o.id === m[1]);
    if (os) partes.push(`OS aberta na tela: ${padNum(os.numero)} (id ${os.id}) — ${os.aparelho.marca} ${os.aparelho.modelo}`);
  }
  const c = pathname.match(/^\/clientes\/([^/]+)$/);
  if (c) {
    const cli = s.clientes.find((x) => x.id === c[1]);
    if (cli) partes.push(`Cliente aberto na tela: ${cli.nome} (id ${cli.id})`);
  }
  partes.push(resumoRapido(u));
  return `<contexto_da_tela>\n${partes.join('\n')}\n</contexto_da_tela>`;
}

/**
 * Números principais da loja em uma linha: o modelo responde perguntas comuns
 * ("como está a loja hoje?") sem precisar de uma rodada extra de ferramentas.
 */
export function resumoRapido(u: Usuario) {
  const s = useStore.getState();
  const hoje = todayISO();
  const conta = (st: string) => s.ordens.filter((o) => o.status === st).length;
  const andamento = s.ordens.filter((o) => !['entregue', 'cancelada', 'sem_reparo', 'pronta'].includes(o.status)).length;
  const atrasadas = s.ordens.filter((o) => osAtrasada(o)).length;
  const baixo = s.produtos.filter((p) => p.ativo && p.estoqueMin > 0 && p.estoque <= p.estoqueMin).length;
  const linhas = [
    `Resumo rápido (use as ferramentas para detalhes): OS em andamento ${andamento} (orçamento aguardando aprovação ${conta('orcamento')}, aguardando peça ${conta('aguardando_peca')}, em reparo ${conta('em_reparo')}, atrasadas ${atrasadas}), prontas para retirada ${conta('pronta')}; produtos com estoque baixo ${baixo}.`,
  ];
  if (u.role === 'admin' || u.role === 'gerente') {
    const receitasHoje = s.lancamentos.filter((l) => l.tipo === 'receita' && l.pago && l.data === hoje);
    const vendasHoje = s.vendas.filter((v) => v.status === 'concluida' && diaLocal(v.data) === hoje);
    linhas.push(`Hoje: ${vendasHoje.length} vendas, recebido ${money(receitasHoje.reduce((t, l) => t + l.valor, 0))}.`);
  }
  return linhas.join('\n');
}

export class Agente {
  private sessao: SessaoLLM | null = null;
  private chaveConfig = '';

  /** Recria a conversa quando o provedor/modelo muda. */
  async preparar(cfg: IAConfig, u: Usuario) {
    const chave = `${cfg.provedor}|${protocoloDe(cfg)}|${cfg.baseUrl}|${cfg.modelo}|${u.id}|${cfg.permitirAcoes}|${cfg.anonimizar}|${cfg.instrucoes}`;
    if (this.sessao && chave === this.chaveConfig) return;
    this.sessao = await criarSessao(cfg, promptSistema(cfg), ferramentasPara(u, cfg.permitirAcoes));
    this.chaveConfig = chave;
  }

  reiniciar() {
    this.sessao = null;
    this.chaveConfig = '';
  }

  async enviar(o: {
    cfg: IAConfig;
    usuario: Usuario;
    pathname: string;
    texto: string;
    anexos?: Anexo[];
    ctx: CtxFerramenta;
    onEvento: (e: EventoAgente) => void;
    confirmar: (c: Confirmacao) => Promise<boolean>;
    signal: AbortSignal;
  }) {
    await this.preparar(o.cfg, o.usuario);
    const sessao = this.sessao!;
    const ferramentas = ferramentasPara(o.usuario, o.cfg.permitirAcoes);
    sessao.adicionarUsuario(`${contextoTela(o.usuario, o.pathname)}\n\n${o.texto}`, o.anexos);

    for (let rodada = 0; rodada < MAX_RODADAS; rodada++) {
      let turno;
      try {
        turno = await sessao.turno({ onTexto: (d) => o.onEvento({ tipo: 'texto', delta: d }), signal: o.signal });
      } catch (err) {
        throw mensagemErro(err);
      }
      o.onEvento({ tipo: 'uso', entrada: turno.uso.entrada, saida: turno.uso.saida });
      if (turno.parada === 'recusa') {
        o.onEvento({ tipo: 'aviso', texto: 'O modelo recusou esta solicitação.' });
        return;
      }
      if (turno.parada === 'limite') throw new ErroIA('A resposta atingiu o limite de tokens. Aumente o "máximo de tokens" nas configurações de IA.');
      if (turno.parada === 'pausa') continue;
      if (turno.parada === 'fim' || !turno.chamadas.length) return;

      const resultados: { id: string; conteudo: string; erro?: boolean }[] = [];
      for (const ch of turno.chamadas) {
        const f = ferramentas.find((x) => x.name === ch.name);
        o.onEvento({ tipo: 'ferramenta_inicio', id: ch.id, nome: ch.name, rotulo: f?.rotulo || ch.name, escrita: !!f?.escrita });
        if (!f) {
          resultados.push({ id: ch.id, conteudo: `Ferramenta "${ch.name}" indisponível para este usuário.`, erro: true });
          o.onEvento({ tipo: 'ferramenta_fim', id: ch.id, ok: false, detalhe: 'indisponível' });
          continue;
        }
        const invalido = ch.erroParse || validarEntrada(f.input_schema, ch.input);
        if (invalido) {
          resultados.push({ id: ch.id, conteudo: `Entrada inválida: ${invalido}`, erro: true });
          o.onEvento({ tipo: 'ferramenta_fim', id: ch.id, ok: false, detalhe: invalido });
          continue;
        }
        if (f.escrita && o.cfg.confirmarAcoes) {
          let resumo = f.rotulo;
          try {
            resumo = f.resumo?.(ch.input) || f.rotulo;
          } catch {
            /* usa o rótulo */
          }
          const ok = await o.confirmar({ ferramenta: f, input: ch.input, resumo });
          if (!ok) {
            resultados.push({ id: ch.id, conteudo: 'O usuário recusou esta ação. Não tente novamente sem que ele peça.', erro: true });
            o.onEvento({ tipo: 'ferramenta_fim', id: ch.id, ok: false, detalhe: 'recusada' });
            continue;
          }
        }
        try {
          const r = await f.run(ch.input, o.ctx);
          resultados.push({ id: ch.id, conteudo: JSON.stringify(r ?? { ok: true }) });
          o.onEvento({ tipo: 'ferramenta_fim', id: ch.id, ok: true });
        } catch (err) {
          resultados.push({ id: ch.id, conteudo: (err as Error).message, erro: true });
          o.onEvento({ tipo: 'ferramenta_fim', id: ch.id, ok: false, detalhe: (err as Error).message });
        }
      }
      sessao.adicionarResultados(resultados);
      if (o.signal.aborted) throw new ErroIA('Resposta interrompida.', undefined, true);
    }
    o.onEvento({ tipo: 'aviso', texto: 'Limite de etapas atingido. Peça para continuar se necessário.' });
  }
}
