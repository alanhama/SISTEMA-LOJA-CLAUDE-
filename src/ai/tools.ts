import { formatarPrevisao, normalizarPrevisao, osAtrasada, previsaoPadrao } from '../lib/prazo';

/** Previsão vinda da IA no formato guardado (hora local) ou erro claro para ela corrigir. */
function previsaoValida(v: string) {
  const p = normalizarPrevisao(v);
  if (!p) throw new Error(`Previsão inválida ("${v}"): use AAAA-MM-DDTHH:mm (ex.: 2026-10-17T14:30) ou AAAA-MM-DD.`);
  return p;
}
import type { ChecklistValor, Cliente, Interacao, ItemOS, OS, Produto, Role, StatusOS, Usuario } from '../lib/types';
import { useStore, totalOS, pagoOS, custoOS } from '../lib/store';
import { STATUS_OS, ETAPAS_FUNIL, FORMAS_PAGAMENTO, CHECKLIST_PADRAO } from '../lib/defaults';
import { addDays, dateBR, dateTimeBR, daysBetween, diaLocal, imeiValido, matches, money, nowISO, onlyDigits, padNum, todayISO, uid, whatsappLink } from '../lib/format';
import { TIPOS_PECA, precoPorMargem } from '../lib/pecas';
import { QUALIDADES_PECA } from '../lib/prazo';
import { KB_BASE } from '../lib/kb';
import { casarItensCompra, type ItemCompra } from '../lib/compras';
import { parcelamento } from '../lib/pdv';
import { calcularAlertas } from '../lib/alertas';
import { openExternal } from '../lib/bridge';
import { estadoRelatorios, relatarProblema } from '../lib/relatorios';
import { novoCliente } from '../components/ClientePicker';
import { imprimirEtiquetaOS, imprimirGarantiaOS, imprimirOS } from '../print/acoes';
import type { ToolDef } from './llm';
import { FERRAMENTAS_FISCAIS } from './toolsFiscal';

/**
 * Ferramentas que o assistente pode usar para consultar e operar o sistema.
 * - "escrita": altera dados → a interface pede confirmação do usuário antes de executar.
 * - "roles": perfis que podem usar a ferramenta (o assistente herda as permissões de quem está logado).
 */

export interface CtxFerramenta {
  usuario: Usuario;
  anonimizar: boolean;
  navegar: (path: string) => void;
}

export interface Ferramenta extends ToolDef {
  escrita?: boolean;
  roles?: Role[];
  rotulo: string; // texto curto exibido enquanto a ferramenta roda
  resumo?: (input: Record<string, unknown>) => string; // descrição para a confirmação
  run: (input: Record<string, unknown>, ctx: CtxFerramenta) => unknown | Promise<unknown>;
}

const GESTAO: Role[] = ['admin', 'gerente'];
const COMERCIAL: Role[] = ['admin', 'gerente', 'vendedor'];

const S = () => useStore.getState();
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();
const num = (v: unknown, d = 0) => (v === undefined || v === null || v === '' || isNaN(Number(v)) ? d : Number(v));
const lim = (v: unknown, d: number, max = 50) => Math.min(max, Math.max(1, Math.round(num(v, d))));

/* ------------------------------ Privacidade ------------------------------ */

const mascTel = (t: string) => {
  const d = onlyDigits(t);
  return d.length >= 4 ? `(**) *****-${d.slice(-4)}` : '';
};
const mascDoc = (c: string) => {
  const d = onlyDigits(c);
  return d ? `***.***.***-${d.slice(-2)}` : '';
};
const mascEmail = (e: string) => (e.includes('@') ? `${e[0]}***@${e.split('@')[1]}` : '');

function cliPublico(c: Cliente, ctx: CtxFerramenta) {
  return {
    id: c.id,
    nome: c.nome,
    telefone: ctx.anonimizar ? mascTel(c.telefone) : c.telefone,
    cpf: ctx.anonimizar ? mascDoc(c.cpf) : c.cpf,
    email: ctx.anonimizar ? mascEmail(c.email) : c.email,
    cidade: c.cidade,
    etapa_funil: ETAPAS_FUNIL[c.etapa]?.label,
    tags: c.tags,
  };
}

const nomeCli = (id?: string) => S().clientes.find((c) => c.id === id)?.nome || '';
const nomeUsr = (id?: string) => S().usuarios.find((u) => u.id === id)?.nome || '';

function osResumo(o: OS) {
  return {
    id: o.id,
    numero: padNum(o.numero),
    cliente: nomeCli(o.clienteId),
    aparelho: `${o.aparelho.marca} ${o.aparelho.modelo}`.trim(),
    defeito: o.defeito,
    status: STATUS_OS[o.status].label,
    status_codigo: o.status,
    prioridade: o.prioridade,
    entrada: dateTimeBR(o.criadaEm),
    previsao: formatarPrevisao(o.previsao),
    atrasada: osAtrasada(o),
    tecnico: nomeUsr(o.tecnicoId),
    total: totalOS(o),
  };
}

function acharOS(input: Record<string, unknown>) {
  const id = str(input.os_id);
  const n = num(onlyDigits(str(input.numero) || id), NaN);
  const os = S().ordens.find((o) => o.id === id || (!isNaN(n) && o.numero === n));
  if (!os) throw new Error(`Ordem de serviço não encontrada (${id || input.numero}). Use buscar_ordens_servico para localizar.`);
  return os;
}

function acharProduto(input: Record<string, unknown>) {
  const id = str(input.produto_id);
  const p = S().produtos.find((x) => x.id === id || x.sku === id.toUpperCase());
  if (!p) throw new Error(`Produto não encontrado (${id}). Use buscar_produtos para localizar.`);
  return p;
}

function acharCliente(input: Record<string, unknown>) {
  const id = str(input.cliente_id);
  const c = S().clientes.find((x) => x.id === id);
  if (!c) throw new Error(`Cliente não encontrado (${id}). Use buscar_clientes para localizar.`);
  return c;
}

const prodPublico = (p: Produto) => ({
  id: p.id,
  sku: p.sku,
  nome: p.nome,
  categoria: p.categoria,
  marca: p.marca,
  modelo: p.modelo,
  condicao: p.condicao,
  armazenamento: p.armazenamento,
  cor: p.cor,
  bateria: p.bateria,
  imei: p.imei,
  preco: p.preco,
  custo: p.custo,
  estoque: p.estoque,
  estoque_minimo: p.estoqueMin,
  localizacao: p.localizacao,
  tipo_peca: p.tipoPeca,
  qualidade: p.qualidade,
  codigo_barras: p.codigoBarras || undefined,
  garantia_dias: p.garantiaDias,
});

const periodo = (input: Record<string, unknown>) => {
  const ate = str(input.ate) || todayISO();
  const de = str(input.de) || ate.slice(0, 8) + '01';
  // dia no fuso da loja (vendas e OS são gravadas em UTC; lançamentos já são o dia local)
  return { de, ate, dentro: (d: string) => { const dia = diaLocal(d); return dia >= de && dia <= ate; } };
};

const TELAS: Record<string, string> = {
  pdv: '/pdv', vendas: '/vendas', ordens: '/os', nova_os: '/os/nova', clientes: '/clientes', estoque: '/estoque',
  lista_pedidos: '/estoque?s=pedidos', garantias: '/garantias', notas_fiscais: '/notas-fiscais', relatorios: '/relatorios',
  impressoras: '/impressoras', configuracoes: '/configuracoes',
};

/* --------------------------------- Ferramentas --------------------------------- */

export const FERRAMENTAS: Ferramenta[] = [
  {
    name: 'painel_do_dia',
    rotulo: 'Consultando o painel',
    description: 'Resumo atual da loja: OS em andamento, prontas, atrasadas, faturamento de hoje e do mês, estoque baixo, contas vencendo e alertas. Use para perguntas gerais sobre "como está a loja".',
    input_schema: { type: 'object', properties: {} },
    run: (_i, ctx) => {
      const s = S();
      const hoje = todayISO();
      const mes = hoje.slice(0, 7);
      const rec = s.lancamentos.filter((l) => l.tipo === 'receita' && l.pago);
      const gestor = GESTAO.includes(ctx.usuario.role);
      return {
        data: dateBR(hoje),
        os_em_andamento: s.ordens.filter((o) => !['entregue', 'cancelada', 'sem_reparo', 'pronta'].includes(o.status)).length,
        os_prontas: s.ordens.filter((o) => o.status === 'pronta').length,
        os_aguardando_aprovacao: s.ordens.filter((o) => o.status === 'orcamento').length,
        os_atrasadas: s.ordens.filter((o) => osResumo(o).atrasada).map(osResumo),
        ...(gestor
          ? {
              faturamento_hoje: rec.filter((l) => l.data === hoje).reduce((a, l) => a + l.valor, 0),
              faturamento_mes: rec.filter((l) => l.data.startsWith(mes)).reduce((a, l) => a + l.valor, 0),
            }
          : {}),
        vendas_hoje: s.vendas.filter((v) => v.status === 'concluida' && diaLocal(v.data) === hoje).length,
        estoque_baixo: s.produtos.filter((p) => p.ativo && p.estoqueMin > 0 && p.estoque <= p.estoqueMin).map((p) => ({ id: p.id, nome: p.nome, estoque: p.estoque, minimo: p.estoqueMin })),
        alertas: calcularAlertas(s).map((a) => `${a.titulo} — ${a.texto}`),
      };
    },
  },
  {
    name: 'buscar_ordens_servico',
    rotulo: 'Buscando ordens de serviço',
    description: 'Lista ordens de serviço (OS). Filtra por texto livre (número, cliente, telefone, modelo, IMEI, defeito), por status e por atraso. Sem filtros retorna as OS em andamento mais recentes.',
    input_schema: {
      type: 'object',
      properties: {
        termo: { type: 'string', description: 'Texto de busca (opcional)' },
        status: { type: 'string', enum: [...Object.keys(STATUS_OS), 'em_andamento', 'todas'], description: 'Status (padrão: em_andamento)' },
        apenas_atrasadas: { type: 'boolean' },
        limite: { type: 'integer', description: 'Máximo de resultados (padrão 15)' },
      },
    },
    run: (i) => {
      const st = str(i.status) || 'em_andamento';
      const cli = (id: string) => S().clientes.find((c) => c.id === id);
      const lista = S()
        .ordens.filter((o) => (st === 'todas' ? true : st === 'em_andamento' ? !['entregue', 'cancelada', 'sem_reparo'].includes(o.status) : o.status === st))
        .filter((o) => matches(str(i.termo), padNum(o.numero), o.numero, o.aparelho.marca, o.aparelho.modelo, o.aparelho.imei, o.defeito, cli(o.clienteId)?.nome, cli(o.clienteId)?.telefone))
        .map(osResumo)
        .filter((o) => !i.apenas_atrasadas || o.atrasada)
        .sort((a, b) => Number(b.numero) - Number(a.numero));
      return { total: lista.length, ordens: lista.slice(0, lim(i.limite, 15)) };
    },
  },
  {
    name: 'detalhar_ordem_servico',
    rotulo: 'Abrindo a ordem de serviço',
    description: 'Detalhes completos de uma OS: cliente, aparelho, checklist, defeito, laudo, itens, valores, pagamentos e histórico.',
    input_schema: { type: 'object', properties: { os_id: { type: 'string', description: 'ID interno da OS' }, numero: { type: 'string', description: 'Número da OS (ex.: 1023)' } } },
    run: (i, ctx) => {
      const o = acharOS(i);
      const c = S().clientes.find((x) => x.id === o.clienteId);
      return {
        ...osResumo(o),
        cliente: c ? cliPublico(c, ctx) : null,
        aparelho: { ...o.aparelho, senha: o.aparelho.senhaTipo === 'nenhuma' ? 'sem senha' : 'informada (oculta)', padrao: undefined },
        checklist_com_defeito: Object.entries(o.checklist).filter(([, v]) => v === 'defeito').map(([k]) => k),
        laudo: o.laudo,
        observacoes: o.observacoes,
        itens: o.itens.map((x) => ({ tipo: x.tipo, descricao: x.descricao, qtd: x.qtd, preco: x.preco })),
        desconto: o.desconto,
        total: totalOS(o),
        pago: pagoOS(o),
        restante: Math.max(0, totalOS(o) - pagoOS(o)),
        ...(GESTAO.includes(ctx.usuario.role) ? { custo_pecas: custoOS(o) } : {}),
        garantia_dias: o.garantiaDias,
        historico: o.historico.map((h) => `${dateBR(h.data)} — ${h.texto}`),
      };
    },
  },
  {
    name: 'buscar_clientes',
    rotulo: 'Buscando clientes',
    description: 'Busca clientes por nome, telefone, CPF, e-mail ou tag. Retorna dados de contato, etapa do funil e métricas (total gasto, compras, OS).',
    input_schema: { type: 'object', properties: { termo: { type: 'string' }, limite: { type: 'integer' } }, required: ['termo'] },
    run: (i, ctx) => {
      const s = S();
      const lista = s.clientes.filter((c) => matches(str(i.termo), c.nome, c.telefone, c.cpf, c.email, c.tags.join(' ')));
      return {
        total: lista.length,
        clientes: lista.slice(0, lim(i.limite, 10)).map((c) => {
          const vendas = s.vendas.filter((v) => v.clienteId === c.id && v.status === 'concluida');
          return { ...cliPublico(c, ctx), total_gasto: vendas.reduce((a, v) => a + v.total, 0), compras: vendas.length, ordens_servico: s.ordens.filter((o) => o.clienteId === c.id).length };
        }),
      };
    },
  },
  {
    name: 'detalhar_cliente',
    rotulo: 'Abrindo o cadastro do cliente',
    description: 'Ficha completa do cliente: contato, compras, OS e histórico de interações/lembretes do CRM.',
    input_schema: { type: 'object', properties: { cliente_id: { type: 'string' } }, required: ['cliente_id'] },
    run: (i, ctx) => {
      const s = S();
      const c = acharCliente(i);
      return {
        ...cliPublico(c, ctx),
        nascimento: c.nascimento ? dateBR(c.nascimento) : '',
        origem: c.origem,
        observacoes: c.observacoes,
        compras: s.vendas.filter((v) => v.clienteId === c.id).slice(0, 10).map((v) => ({ numero: padNum(v.numero), data: dateBR(v.data), total: v.total, itens: v.itens.map((x) => x.descricao), status: v.status })),
        ordens: s.ordens.filter((o) => o.clienteId === c.id).slice(0, 10).map(osResumo),
        interacoes: (c.interacoes || []).slice(0, 15).map((x) => ({ data: dateBR(x.data), tipo: x.tipo, texto: x.texto, lembrete: x.lembreteEm ? dateBR(x.lembreteEm) : undefined, concluido: x.concluido })),
      };
    },
  },
  {
    name: 'buscar_produtos',
    rotulo: 'Consultando o estoque',
    description: 'Consulta produtos do estoque (aparelhos, acessórios, peças, serviços) com preço, custo, quantidade e localização.',
    input_schema: {
      type: 'object',
      properties: {
        termo: { type: 'string', description: 'Nome, modelo, SKU, código de barras ou IMEI' },
        categoria: { type: 'string', enum: ['aparelho', 'acessorio', 'peca', 'servico'] },
        apenas_com_estoque: { type: 'boolean' },
        estoque_baixo: { type: 'boolean', description: 'Somente itens no ou abaixo do mínimo' },
        limite: { type: 'integer' },
      },
    },
    run: (i) => {
      const lista = S()
        .produtos.filter((p) => p.ativo)
        .filter((p) => !i.categoria || p.categoria === i.categoria)
        .filter((p) => !i.apenas_com_estoque || p.estoque > 0)
        .filter((p) => !i.estoque_baixo || (p.estoqueMin > 0 && p.estoque <= p.estoqueMin))
        .filter((p) => matches(str(i.termo), p.nome, p.sku, p.codigoBarras, p.imei, p.modelo, p.marca));
      return { total: lista.length, produtos: lista.slice(0, lim(i.limite, 20)).map(prodPublico) };
    },
  },
  {
    name: 'resumo_vendas',
    roles: COMERCIAL,
    rotulo: 'Calculando as vendas',
    description: 'Resumo de vendas em um período: quantidade, faturamento, ticket médio, lucro bruto, formas de pagamento, produtos mais vendidos e vendas por vendedor. Datas no formato AAAA-MM-DD (padrão: mês atual).',
    input_schema: { type: 'object', properties: { de: { type: 'string' }, ate: { type: 'string' } } },
    run: (i, ctx) => {
      const p = periodo(i);
      let vs = S().vendas.filter((v) => v.status === 'concluida' && p.dentro(v.data));
      if (ctx.usuario.role === 'vendedor') vs = vs.filter((v) => v.vendedorId === ctx.usuario.id);
      const total = vs.reduce((a, v) => a + v.total, 0);
      const prod = new Map<string, { qtd: number; total: number }>();
      for (const v of vs) for (const it of v.itens) {
        const x = prod.get(it.descricao) || { qtd: 0, total: 0 };
        x.qtd += it.qtd;
        x.total += it.qtd * it.preco;
        prod.set(it.descricao, x);
      }
      const formas: Record<string, number> = {};
      for (const v of vs) for (const pg of v.pagamentos) formas[FORMAS_PAGAMENTO[pg.forma]] = (formas[FORMAS_PAGAMENTO[pg.forma]] || 0) + pg.valor;
      const porVendedor: Record<string, number> = {};
      for (const v of vs) porVendedor[nomeUsr(v.vendedorId) || '—'] = (porVendedor[nomeUsr(v.vendedorId) || '—'] || 0) + v.total;
      return {
        periodo: `${dateBR(p.de)} a ${dateBR(p.ate)}`,
        quantidade: vs.length,
        faturamento: total,
        ticket_medio: vs.length ? total / vs.length : 0,
        ...(GESTAO.includes(ctx.usuario.role) ? { lucro_bruto: vs.reduce((a, v) => a + v.itens.reduce((x, it) => x + (it.preco - it.custo) * it.qtd, 0) - v.desconto, 0) } : {}),
        formas_pagamento: formas,
        por_vendedor: porVendedor,
        mais_vendidos: [...prod.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 10).map(([nome, x]) => ({ nome, ...x })),
      };
    },
  },
  {
    name: 'resumo_financeiro',
    roles: GESTAO,
    rotulo: 'Consultando o faturamento',
    description: 'Receitas (vendas e serviços recebidos), despesas registradas e resultado de um período. Datas AAAA-MM-DD (padrão: mês atual).',
    input_schema: { type: 'object', properties: { de: { type: 'string' }, ate: { type: 'string' } } },
    run: (i) => {
      const s = S();
      const p = periodo(i);
      const pagos = s.lancamentos.filter((l) => l.pago && p.dentro(l.data));
      const rec = pagos.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0);
      const desp = pagos.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0);
      const aReceber = s.lancamentos.filter((l) => l.tipo === 'receita' && !l.pago).map((l) => ({ descricao: l.descricao, valor: l.valor, vencimento: dateBR(l.vencimento), vencida: l.vencimento < todayISO() }));
      const porCategoria: Record<string, number> = {};
      for (const l of pagos.filter((x) => x.tipo === 'despesa')) porCategoria[l.categoria] = (porCategoria[l.categoria] || 0) + l.valor;
      return { periodo: `${dateBR(p.de)} a ${dateBR(p.ate)}`, receitas: rec, despesas: desp, resultado: rec - desp, despesas_por_categoria: porCategoria, crediario_a_receber: aReceber };
    },
  },
  {
    name: 'relatorio_servicos',
    roles: ['admin', 'gerente', 'tecnico'],
    rotulo: 'Montando o relatório de serviços',
    description: 'Relatório da assistência técnica em um período (pela data de abertura da OS): quantidade por status, por técnico, por marca e modelo, valor dos serviços entregues, ticket médio, tempo médio até a entrega e taxa de aprovação de orçamentos. Datas AAAA-MM-DD (padrão: mês atual).',
    input_schema: { type: 'object', properties: { de: { type: 'string' }, ate: { type: 'string' } } },
    run: (i, ctx) => {
      const p = periodo(i);
      let os = S().ordens.filter((o) => p.dentro(o.criadaEm));
      if (ctx.usuario.role === 'tecnico') os = os.filter((o) => !o.tecnicoId || o.tecnicoId === ctx.usuario.id);
      const conta = (f: (o: OS) => string) => {
        const r: Record<string, number> = {};
        for (const o of os) r[f(o) || '—'] = (r[f(o) || '—'] || 0) + 1;
        return Object.fromEntries(Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, 15));
      };
      const entregues = os.filter((o) => o.status === 'entregue');
      const valor = entregues.reduce((a, o) => a + totalOS(o), 0);
      const dias = entregues.filter((o) => o.entregueEm).map((o) => daysBetween(o.criadaEm, o.entregueEm!));
      const orcadas = os.filter((o) => o.historico.some((h) => h.status === 'orcamento'));
      const aprovadas = orcadas.filter((o) => o.historico.some((h) => h.status === 'aprovada') || ['em_reparo', 'pronta', 'entregue', 'aguardando_peca'].includes(o.status));
      return {
        periodo: `${dateBR(p.de)} a ${dateBR(p.ate)}`,
        total_abertas_no_periodo: os.length,
        por_status: Object.fromEntries(Object.entries(conta((o) => o.status)).map(([k, v]) => [STATUS_OS[k as StatusOS]?.label || k, v])),
        por_tecnico: conta((o) => nomeUsr(o.tecnicoId) || 'Sem técnico'),
        por_marca: conta((o) => o.aparelho.marca),
        por_modelo: conta((o) => `${o.aparelho.marca} ${o.aparelho.modelo}`.trim()),
        entregues: entregues.length,
        valor_servicos_entregues: valor,
        ticket_medio: entregues.length ? valor / entregues.length : 0,
        dias_medios_ate_entrega: dias.length ? Math.round((dias.reduce((a, d) => a + d, 0) / dias.length) * 10) / 10 : null,
        taxa_aprovacao_orcamento: orcadas.length ? `${Math.round((aprovadas.length / orcadas.length) * 100)}%` : null,
      };
    },
  },
  {
    name: 'erros_recentes',
    rotulo: 'Verificando erros do sistema',
    description: 'Lista as falhas do programa registradas neste computador (mensagem, tela, quantas vezes, se já foi enviada ao desenvolvedor). Use quando o usuário disser que algo deu erro, travou ou não funcionou, antes de relatar o problema.',
    input_schema: { type: 'object', properties: {} },
    run: async () => {
      const e = await estadoRelatorios();
      return { envio_automatico: e.configurado ? (e.ativo ? 'ativo' : 'desligado') : 'não configurado', aguardando_envio: e.pendentes, registros: e.grupos.slice(0, 15) };
    },
  },
  {
    name: 'relatar_problema',
    escrita: true,
    rotulo: 'Relatando problema ao desenvolvedor',
    description: 'Envia ao desenvolvedor do sistema um relatório de problema (defeito, botão que não funciona, cálculo errado, tela travando ou sugestão de melhoria), para ser corrigido em uma próxima versão. Descreva com clareza o que aconteceu, o que era esperado, a tela e os passos. Inclua o código CT-… de erros_recentes quando houver. Nunca inclua dados pessoais de clientes.',
    input_schema: {
      type: 'object',
      properties: {
        titulo: { type: 'string', description: 'Resumo em poucas palavras' },
        descricao: { type: 'string', description: 'O que aconteceu, o que era esperado e possíveis causas' },
        passos: { type: 'string', description: 'Como repetir o problema' },
        gravidade: { type: 'string', enum: ['baixa', 'media', 'alta'] },
      },
      required: ['titulo', 'descricao'],
    },
    resumo: (i) => `Enviar ao desenvolvedor o relatório:\n“${str(i.titulo)}”\n\n${str(i.descricao)}`,
    run: async (i) => {
      const codigo = await relatarProblema({ titulo: str(i.titulo), descricao: str(i.descricao), passos: str(i.passos) || undefined, gravidade: (['baixa', 'media', 'alta'].includes(str(i.gravidade)) ? str(i.gravidade) : 'media') as 'baixa' | 'media' | 'alta', origem: 'assistente' });
      return { ok: true, codigo: codigo || 'registrado localmente (versão web)' };
    },
  },
  {
    name: 'consultar_garantia',
    rotulo: 'Verificando garantias',
    description: 'Verifica se um aparelho/serviço está na garantia, buscando por IMEI, nome do cliente ou número da OS/venda.',
    input_schema: { type: 'object', properties: { termo: { type: 'string' } }, required: ['termo'] },
    run: (i) => {
      const s = S();
      const t = str(i.termo);
      const agora = nowISO();
      const out: unknown[] = [];
      for (const o of s.ordens)
        if (o.status === 'entregue' && o.garantiaDias > 0 && matches(t, padNum(o.numero), o.numero, o.aparelho.imei, nomeCli(o.clienteId), o.aparelho.modelo)) {
          const fim = addDays(o.entregueEm || o.atualizadaEm, o.garantiaDias);
          out.push({ origem: `OS ${padNum(o.numero)}`, cliente: nomeCli(o.clienteId), item: `${o.aparelho.modelo} — ${o.itens.map((x) => x.descricao).join(', ')}`, valida_ate: dateBR(fim), ativa: fim >= agora, dias_restantes: Math.max(0, daysBetween(agora, fim)) });
        }
      for (const v of s.vendas)
        if (v.status === 'concluida')
          for (const it of v.itens)
            if (it.garantiaDias > 0 && matches(t, padNum(v.numero), v.numero, it.imei, nomeCli(v.clienteId), it.descricao)) {
              const fim = addDays(v.data, it.garantiaDias);
              out.push({ origem: `Venda ${padNum(v.numero)}`, cliente: nomeCli(v.clienteId), item: it.descricao, imei: it.imei, valida_ate: dateBR(fim), ativa: fim >= agora, dias_restantes: Math.max(0, daysBetween(agora, fim)) });
            }
      return { encontradas: out.length, garantias: out.slice(0, 20) };
    },
  },
  {
    name: 'base_diagnostico',
    rotulo: 'Consultando a base técnica',
    description: 'Pesquisa a base técnica da loja: códigos de erro de restauração do iPhone (iTunes/Finder/3uTools), problemas Android e sintomas, com causas e procedimentos.',
    input_schema: { type: 'object', properties: { termo: { type: 'string', description: 'Código do erro ou sintoma' } }, required: ['termo'] },
    run: (i) => {
      const all = [...S().kbCustom, ...KB_BASE];
      const r = all.filter((e) => matches(str(i.termo), e.codigo, e.titulo, e.descricao, e.causas.join(' '), e.tags.join(' '))).slice(0, 6);
      return { resultados: r.map((e) => ({ codigo: e.codigo, titulo: e.titulo, descricao: e.descricao, causas: e.causas, procedimento: e.solucoes, gravidade: e.gravidade })) };
    },
  },
  {
    name: 'lista_pedidos',
    rotulo: 'Consultando a lista de pedidos',
    description: 'Peças e acessórios que faltam comprar (gerados sozinhos pelas OS sem a peça no estoque, ou acrescentados pela loja) e os já pedidos ao fornecedor.',
    input_schema: { type: 'object', properties: {} },
    run: () => {
      const s = S();
      const forn = (id?: string) => s.fornecedores.find((f) => f.id === id)?.nome;
      const item = (p: (typeof s.pedidos)[number]) => ({ peca: p.descricao, qtd: p.qtd, qualidade: p.qualidade, aparelho: p.modelo, os: p.osNumero ? padNum(p.osNumero) : undefined, fornecedor: forn(p.fornecedorId), cadastrada_no_estoque: !!p.produtoId });
      return { falta_pedir: s.pedidos.filter((p) => p.status === 'falta').map(item), ja_pedidos: s.pedidos.filter((p) => p.status === 'pedido').map(item) };
    },
  },
  {
    name: 'validar_imei',
    rotulo: 'Validando IMEI',
    description: 'Valida o formato de um IMEI (dígito verificador de Luhn) e informa TAC.',
    input_schema: { type: 'object', properties: { imei: { type: 'string' } }, required: ['imei'] },
    run: (i) => {
      const d = onlyDigits(str(i.imei));
      return { imei: d, valido: imeiValido(d), tac: d.slice(0, 8), observacao: 'A validação confere apenas o formato. Consulte bloqueio em consultaaparelhoimpedido.com.br.' };
    },
  },
  {
    name: 'simular_parcelamento',
    rotulo: 'Simulando parcelamento',
    description: 'Simula o parcelamento no cartão de crédito (1 a 12x) usando as taxas da maquininha configuradas na loja.',
    input_schema: { type: 'object', properties: { valor: { type: 'number' } }, required: ['valor'] },
    run: (i) => ({ parcelas: parcelamento(S().settings, num(i.valor)).map((p) => ({ vezes: p.n, parcela: p.parcela, total: p.total, sem_juros: p.semJuros })) }),
  },
  {
    name: 'abrir_tela',
    rotulo: 'Abrindo a tela',
    description: 'Navega o sistema para uma tela. Use "ordem_servico" com id para abrir uma OS específica e "cliente" com id para a ficha de um cliente.',
    input_schema: {
      type: 'object',
      properties: { tela: { type: 'string', enum: [...Object.keys(TELAS), 'ordem_servico', 'cliente'] }, id: { type: 'string' } },
      required: ['tela'],
    },
    run: (i, ctx) => {
      const tela = str(i.tela);
      const path = tela === 'ordem_servico' ? `/os/${acharOS({ os_id: i.id, numero: i.id }).id}` : tela === 'cliente' ? `/clientes/${acharCliente({ cliente_id: i.id }).id}` : TELAS[tela];
      if (!path) throw new Error('Tela desconhecida.');
      ctx.navegar(path);
      return { ok: true, aberta: path };
    },
  },
  {
    name: 'imprimir_documento',
    rotulo: 'Preparando impressão',
    description: 'Abre a pré-visualização de impressão de um documento da OS (a impressão só acontece quando o usuário clicar em Imprimir).',
    input_schema: { type: 'object', properties: { documento: { type: 'string', enum: ['ordem_servico', 'etiqueta', 'garantia'] }, os_id: { type: 'string' }, numero: { type: 'string' } }, required: ['documento'] },
    run: (i) => {
      const o = acharOS(i);
      if (i.documento === 'etiqueta') imprimirEtiquetaOS(o);
      else if (i.documento === 'garantia') imprimirGarantiaOS(o);
      else imprimirOS(o);
      return { ok: true, mensagem: 'Pré-visualização aberta para o usuário.' };
    },
  },

  /* ------------------------------- Ações (escrita) ------------------------------- */

  {
    name: 'criar_cliente',
    escrita: true,
    rotulo: 'Cadastrando cliente',
    description: 'Cadastra um novo cliente. Antes, verifique com buscar_clientes se ele já existe.',
    input_schema: {
      type: 'object',
      properties: { nome: { type: 'string' }, telefone: { type: 'string' }, cpf: { type: 'string' }, email: { type: 'string' }, cidade: { type: 'string' }, observacoes: { type: 'string' } },
      required: ['nome'],
    },
    resumo: (i) => `Cadastrar o cliente "${str(i.nome)}"${i.telefone ? ` — tel. ${str(i.telefone)}` : ''}`,
    run: (i) => {
      const c = novoCliente({ nome: str(i.nome), telefone: onlyDigits(str(i.telefone)), cpf: onlyDigits(str(i.cpf)), email: str(i.email), cidade: str(i.cidade), observacoes: str(i.observacoes), origem: 'Assistente IA' });
      if (!c.nome) throw new Error('Nome obrigatório.');
      S().upsert('clientes', c);
      return { ok: true, cliente_id: c.id, nome: c.nome };
    },
  },
  {
    name: 'criar_ordem_servico',
    escrita: true,
    rotulo: 'Abrindo ordem de serviço',
    description: 'Abre uma nova ordem de serviço para um cliente existente (use buscar_clientes/criar_cliente antes para obter o cliente_id).',
    input_schema: {
      type: 'object',
      properties: {
        cliente_id: { type: 'string' },
        marca: { type: 'string' },
        modelo: { type: 'string' },
        defeito: { type: 'string', description: 'Defeito relatado pelo cliente' },
        cor: { type: 'string' },
        imei: { type: 'string' },
        acessorios: { type: 'string' },
        prioridade: { type: 'string', enum: ['normal', 'urgente'] },
        previsao: { type: 'string', description: 'Saída prevista: AAAA-MM-DDTHH:mm (ou AAAA-MM-DD)' },
        sinal: { type: 'number', description: 'Adiantamento pago na abertura' },
      },
      required: ['cliente_id', 'modelo', 'defeito'],
    },
    resumo: (i) => `Abrir OS de ${nomeCli(str(i.cliente_id)) || 'cliente'}: ${str(i.marca)} ${str(i.modelo)} — "${str(i.defeito)}"`,
    run: (i, ctx) => {
      const s = S();
      const c = acharCliente(i);
      const os: OS = {
        id: uid(), numero: 0, criadaEm: nowISO(), atualizadaEm: nowISO(), clienteId: c.id, atendenteId: ctx.usuario.id,
        aparelho: { tipo: 'celular', marca: str(i.marca), modelo: str(i.modelo), cor: str(i.cor), imei: onlyDigits(str(i.imei)), serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: str(i.acessorios), estado: '' },
        checklist: Object.fromEntries((s.settings.os.checklist.length ? s.settings.os.checklist : CHECKLIST_PADRAO).map((k) => [k, 'nt' as ChecklistValor])),
        defeito: str(i.defeito), laudo: '', observacoes: 'Aberta pelo assistente de IA.', itens: [], desconto: 0, status: 'aberta',
        prioridade: i.prioridade === 'urgente' ? 'urgente' : 'normal',
        previsao: str(i.previsao) ? previsaoValida(str(i.previsao)) : previsaoPadrao(s.settings.os.prazoPadraoDias),
        garantiaDias: s.settings.garantia.diasServico, pagamentos: [], sinal: num(i.sinal), historico: [], fotos: [],
      };
      const salva = s.salvarOS(os);
      return { ok: true, os_id: salva.id, numero: padNum(salva.numero) };
    },
  },
  {
    name: 'atualizar_ordem_servico',
    escrita: true,
    rotulo: 'Atualizando a ordem de serviço',
    description: 'Atualiza uma OS: muda o status, registra laudo/observação, define previsão e técnico, e adiciona serviços/peças. Status "entregue" exige recebimento na tela da OS e não pode ser feito aqui.',
    input_schema: {
      type: 'object',
      properties: {
        os_id: { type: 'string' },
        numero: { type: 'string' },
        status: { type: 'string', enum: Object.keys(STATUS_OS).filter((k) => k !== 'entregue') },
        laudo: { type: 'string' },
        observacao: { type: 'string' },
        previsao: { type: 'string', description: 'Saída prevista: AAAA-MM-DDTHH:mm (ou AAAA-MM-DD)' },
        tecnico_id: { type: 'string' },
        adicionar_itens: {
          type: 'array',
          items: {
            type: 'object',
            properties: { tipo: { type: 'string', enum: ['servico', 'peca'] }, descricao: { type: 'string' }, qtd: { type: 'number' }, preco: { type: 'number' }, produto_id: { type: 'string' } },
            required: ['tipo', 'descricao', 'preco'],
          },
        },
      },
    },
    resumo: (i) => {
      const o = (() => {
        try {
          return acharOS(i);
        } catch {
          return null;
        }
      })();
      const partes = [i.status && `status → ${STATUS_OS[str(i.status) as StatusOS]?.label || i.status}`, i.laudo && 'registrar laudo', i.previsao && `previsão ${formatarPrevisao(str(i.previsao))}`, Array.isArray(i.adicionar_itens) && i.adicionar_itens.length && `adicionar ${i.adicionar_itens.length} item(ns)`, i.observacao && 'observação'].filter(Boolean);
      return `OS ${o ? padNum(o.numero) : str(i.numero || i.os_id)}: ${partes.join(', ') || 'atualizar'}`;
    },
    run: (i) => {
      const s = S();
      let o = acharOS(i);
      if (i.status === 'entregue') throw new Error('A entrega exige registrar o pagamento na tela da OS (botão "Entregar e receber").');
      const itens: ItemOS[] = Array.isArray(i.adicionar_itens)
        ? (i.adicionar_itens as Record<string, unknown>[]).map((x) => {
            const p = x.produto_id ? s.produtos.find((pp) => pp.id === x.produto_id) : undefined;
            return { id: uid(), tipo: x.tipo === 'peca' ? 'peca' : 'servico', produtoId: p?.id, descricao: str(x.descricao) || p?.nome || 'Item', qtd: Math.max(1, num(x.qtd, 1)), preco: num(x.preco), custo: p?.custo || 0 };
          })
        : [];
      o = {
        ...o,
        laudo: i.laudo !== undefined ? str(i.laudo) : o.laudo,
        observacoes: i.observacao ? `${o.observacoes ? o.observacoes + '\n' : ''}${str(i.observacao)}` : o.observacoes,
        previsao: str(i.previsao) ? previsaoValida(str(i.previsao)) : o.previsao,
        tecnicoId: str(i.tecnico_id) || o.tecnicoId,
        itens: [...o.itens, ...itens],
      };
      s.salvarOS(o);
      if (i.status && i.status !== o.status) {
        const st = str(i.status) as StatusOS;
        if (!STATUS_OS[st]) throw new Error('Status inválido.');
        s.statusOS(o.id, st, `Status alterado para "${STATUS_OS[st].label}" pelo assistente`);
      }
      const atual = S().ordens.find((x) => x.id === o.id)!;
      return { ok: true, os: osResumo(atual) };
    },
  },
  {
    name: 'registrar_interacao_cliente',
    escrita: true,
    rotulo: 'Registrando no CRM',
    description: 'Registra uma anotação, ligação, visita ou lembrete (com data) no histórico do cliente.',
    input_schema: {
      type: 'object',
      properties: { cliente_id: { type: 'string' }, tipo: { type: 'string', enum: ['nota', 'ligacao', 'visita', 'lembrete'] }, texto: { type: 'string' }, lembrete_em: { type: 'string', description: 'AAAA-MM-DD (para lembretes)' } },
      required: ['cliente_id', 'tipo', 'texto'],
    },
    resumo: (i) => `${i.tipo === 'lembrete' ? `Lembrete para ${dateBR(str(i.lembrete_em) || todayISO())}` : 'Anotação'} em ${nomeCli(str(i.cliente_id))}: "${str(i.texto)}"`,
    run: (i) => {
      const c = acharCliente(i);
      const tipo = (['nota', 'ligacao', 'visita', 'lembrete'].includes(str(i.tipo)) ? str(i.tipo) : 'nota') as Interacao['tipo'];
      S().addInteracao(c.id, { tipo, texto: str(i.texto), lembreteEm: tipo === 'lembrete' ? str(i.lembrete_em) || todayISO() : undefined });
      return { ok: true };
    },
  },
  {
    name: 'cadastrar_produto',
    escrita: true,
    roles: GESTAO,
    rotulo: 'Cadastrando produto',
    description: 'Cadastra um produto no estoque (aparelho, acessório, peça ou serviço).',
    input_schema: {
      type: 'object',
      properties: {
        nome: { type: 'string' }, categoria: { type: 'string', enum: ['aparelho', 'acessorio', 'peca', 'servico'] }, marca: { type: 'string' }, modelo: { type: 'string' },
        preco: { type: 'number' }, custo: { type: 'number' }, estoque: { type: 'integer' }, estoque_minimo: { type: 'integer' },
        condicao: { type: 'string', enum: ['novo', 'seminovo', 'vitrine', 'recondicionado'] }, armazenamento: { type: 'string' }, cor: { type: 'string' }, imei: { type: 'string' },
        tipo_peca: { type: 'string', enum: TIPOS_PECA.map((t) => t.id) }, qualidade: { type: 'string' },
      },
      required: ['nome', 'categoria'],
    },
    resumo: (i) => `Cadastrar "${str(i.nome)}" (${str(i.categoria)}) por ${money(num(i.preco) || precoPorMargem(num(i.custo), S().settings.estoque?.margemPadraoPct ?? 100))}${i.estoque ? `, ${num(i.estoque)} un.` : ''}`,
    run: (i) => {
      const s = S();
      const cat = str(i.categoria) as Produto['categoria'];
      const p: Produto = {
        id: uid(), sku: (cat === 'aparelho' ? 'AP' : cat === 'peca' ? 'PC' : cat === 'servico' ? 'SV' : 'AC') + String(s.nextSeq('sku')).padStart(5, '0'), codigoBarras: '',
        nome: str(i.nome), categoria: cat, marca: str(i.marca), modelo: str(i.modelo), custo: num(i.custo), preco: num(i.preco) || precoPorMargem(num(i.custo), s.settings.estoque?.margemPadraoPct ?? 100), estoque: 0, estoqueMin: num(i.estoque_minimo),
        tipoPeca: str(i.tipo_peca) || undefined, qualidade: str(i.qualidade) || undefined,
        localizacao: '', condicao: cat === 'aparelho' ? ((str(i.condicao) || 'seminovo') as Produto['condicao']) : undefined, armazenamento: str(i.armazenamento) || undefined, cor: str(i.cor) || undefined,
        imei: onlyDigits(str(i.imei)) || undefined, fotos: [], descricao: '', noCatalogo: false, destaque: false, ativo: true, criadoEm: nowISO(),
      };
      s.upsert('produtos', p);
      const qtd = Math.max(0, Math.round(num(i.estoque)));
      if (qtd && cat !== 'servico') s.movimentar(p.id, qtd, 'entrada', { custoUnit: p.custo, obs: 'Cadastro pelo assistente' });
      return { ok: true, produto_id: p.id, sku: p.sku };
    },
  },
  {
    name: 'dar_entrada_compra_fornecedor',
    escrita: true,
    roles: GESTAO,
    rotulo: 'Dando entrada na compra',
    description: 'Dá entrada no estoque de uma compra do fornecedor (nota ou pedido lido de PDF/foto): soma a quantidade aos produtos que já existem (por SKU, código de barras ou nome), cadastra os novos com o preço pela margem da loja e quita a lista de pedidos (a peça fica reservada para a OS). Mande TODOS os itens de uma vez. Se algum item for parecido com mais de um produto, nada é gravado e volta "duvidas": pergunte ao usuário qual é e chame de novo com produto_id. Nunca invente custo.',
    input_schema: {
      type: 'object',
      properties: {
        fornecedor: { type: 'string', description: 'nome (ou CNPJ) do fornecedor, como está no documento' },
        documento: { type: 'string', description: 'número da nota/pedido' },
        margem_pct: { type: 'number', description: 'só se o usuário pedir outra margem; padrão = margem da loja' },
        itens: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              descricao: { type: 'string' }, quantidade: { type: 'integer' }, custo_unitario: { type: 'number' },
              codigo: { type: 'string', description: 'SKU, código de barras ou referência' },
              produto_id: { type: 'string', description: 'quando o usuário já disse qual produto é' },
              categoria: { type: 'string', enum: ['peca', 'acessorio', 'aparelho'] },
              tipo_peca: { type: 'string', enum: TIPOS_PECA.map((t) => t.id) },
              qualidade: { type: 'string', description: QUALIDADES_PECA.join(', ') },
              modelo: { type: 'string', description: 'aparelho em que a peça serve (ex.: iPhone 11)' },
              preco_venda: { type: 'number', description: 'só se o usuário informar; senão usa a margem' },
            },
            required: ['descricao', 'quantidade', 'custo_unitario'],
          },
        },
      },
      required: ['itens'],
    },
    resumo: (i) => {
      const s = S();
      const margem = i.margem_pct !== undefined ? num(i.margem_pct) : s.settings.estoque?.margemPadraoPct ?? 100;
      const itens = (Array.isArray(i.itens) ? i.itens : []) as ItemCompra[];
      const casos = casarItensCompra(s.produtos, itens, margem);
      const linhas = casos.map((k) =>
        k.acao === 'somar' ? `• ${k.item.quantidade}× ${k.item.descricao} — custo ${money(k.item.custo_unitario)} (soma em "${k.produto.nome}", hoje ${k.produto.estoque})`
          : k.acao === 'cadastrar' ? `• ${k.item.quantidade}× ${k.item.descricao} — custo ${money(k.item.custo_unitario)} (novo → venda ${money(k.preco)})`
            : `• ${k.item.descricao} — parecido com mais de um produto (vou perguntar)`);
      const total = itens.reduce((t, x) => t + num(x.quantidade) * num(x.custo_unitario), 0);
      return `Entrada da compra${i.documento ? ` ${str(i.documento)}` : ''}${i.fornecedor ? ` — ${str(i.fornecedor)}` : ''} (margem ${margem}%):\n${linhas.join('\n')}\nTotal: ${money(total)}`;
    },
    run: (i) => {
      const itens = (Array.isArray(i.itens) ? i.itens : []) as ItemCompra[];
      if (!itens.length) throw new Error('Nenhum item na compra.');
      itens.forEach((x, n) => {
        if (!str(x.descricao)) throw new Error(`Item ${n + 1}: falta a descrição.`);
        if (!(num(x.quantidade) >= 1)) throw new Error(`Item ${n + 1} (${x.descricao}): quantidade inválida.`);
        if (!(num(x.custo_unitario) >= 0)) throw new Error(`Item ${n + 1} (${x.descricao}): custo inválido.`);
      });
      const r = S().registrarCompraFornecedor({ fornecedor: str(i.fornecedor) || undefined, documento: str(i.documento) || undefined, itens: itens.map((x) => ({ ...x, quantidade: num(x.quantidade), custo_unitario: num(x.custo_unitario) })), margemPct: i.margem_pct !== undefined ? num(i.margem_pct) : undefined });
      if (r.duvidas.length) return { ok: false, gravado: false, duvidas: r.duvidas, orientacao: 'Pergunte ao usuário qual produto é cada item e chame de novo com produto_id (ou sem ele para cadastrar como novo).' };
      return { ok: true, ...r };
    },
  },
  {
    name: 'ajustar_estoque',
    escrita: true,
    roles: GESTAO,
    rotulo: 'Ajustando estoque',
    description: 'Registra entrada ou saída (perda, quebra, uso interno) de estoque de um produto.',
    input_schema: { type: 'object', properties: { produto_id: { type: 'string' }, tipo: { type: 'string', enum: ['entrada', 'saida'] }, quantidade: { type: 'integer' }, motivo: { type: 'string' } }, required: ['produto_id', 'tipo', 'quantidade'] },
    resumo: (i) => {
      const p = S().produtos.find((x) => x.id === i.produto_id);
      return `${i.tipo === 'entrada' ? 'Entrada' : 'Saída'} de ${num(i.quantidade)} un. de "${p?.nome || i.produto_id}"${i.motivo ? ` (${str(i.motivo)})` : ''}`;
    },
    run: (i) => {
      const p = acharProduto(i);
      const q = Math.max(1, Math.round(num(i.quantidade, 1)));
      if (i.tipo === 'saida' && q > p.estoque) throw new Error(`Estoque insuficiente (atual: ${p.estoque}).`);
      S().movimentar(p.id, i.tipo === 'saida' ? -q : q, i.tipo === 'saida' ? 'saida' : 'entrada', { obs: str(i.motivo) || 'Ajuste pelo assistente' });
      return { ok: true, estoque_atual: S().produtos.find((x) => x.id === p.id)!.estoque };
    },
  },
  {
    name: 'atualizar_preco_produto',
    escrita: true,
    roles: GESTAO,
    rotulo: 'Atualizando preço',
    description: 'Altera o preço de venda de um produto.',
    input_schema: { type: 'object', properties: { produto_id: { type: 'string' }, preco: { type: 'number' } }, required: ['produto_id', 'preco'] },
    resumo: (i) => {
      const p = S().produtos.find((x) => x.id === i.produto_id);
      return `Preço de "${p?.nome || i.produto_id}": R$ ${p?.preco.toFixed(2) ?? '?'} → R$ ${num(i.preco).toFixed(2)}`;
    },
    run: (i) => {
      const p = acharProduto(i);
      if (num(i.preco) <= 0) throw new Error('Preço inválido.');
      S().upsert('produtos', { ...p, preco: num(i.preco) });
      return { ok: true };
    },
  },
  {
    name: 'preparar_whatsapp',
    escrita: true,
    rotulo: 'Preparando WhatsApp',
    description: 'Abre uma conversa no WhatsApp com o cliente já com a mensagem escrita (o envio final é feito pelo usuário no WhatsApp).',
    input_schema: { type: 'object', properties: { cliente_id: { type: 'string' }, mensagem: { type: 'string' } }, required: ['cliente_id', 'mensagem'] },
    resumo: (i) => `Abrir WhatsApp de ${nomeCli(str(i.cliente_id))} com a mensagem:\n“${str(i.mensagem)}”`,
    run: (i) => {
      const c = acharCliente(i);
      if (!c.telefone) throw new Error('Cliente sem telefone cadastrado.');
      S().addInteracao(c.id, { tipo: 'whatsapp', texto: str(i.mensagem) });
      openExternal(whatsappLink(c.telefone, str(i.mensagem)));
      return { ok: true };
    },
  },
  ...FERRAMENTAS_FISCAIS,
];

export function ferramentasPara(u: Usuario, permitirAcoes: boolean) {
  return FERRAMENTAS.filter((f) => (!f.roles || f.roles.includes(u.role)) && (permitirAcoes || !f.escrita));
}

/** Validação leve do JSON Schema (tipos, obrigatórios, enum) antes de executar a ferramenta. */
export function validarEntrada(schema: ToolDef['input_schema'], input: Record<string, unknown>): string | null {
  for (const r of schema.required || []) if (input[r] === undefined || input[r] === null || input[r] === '') return `Campo obrigatório ausente: ${r}`;
  for (const [k, def] of Object.entries(schema.properties) as [string, { type?: string; enum?: unknown[] }][]) {
    const v = input[k];
    if (v === undefined || v === null) continue;
    const t = def.type;
    if (t === 'string' && typeof v !== 'string') return `Campo ${k} deve ser texto`;
    if ((t === 'number' || t === 'integer') && (typeof v !== 'number' || isNaN(v)) && !(typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)))) return `Campo ${k} deve ser numérico`;
    if (t === 'boolean' && typeof v !== 'boolean') return `Campo ${k} deve ser verdadeiro/falso`;
    if (t === 'array' && !Array.isArray(v)) return `Campo ${k} deve ser uma lista`;
    if (def.enum && !def.enum.includes(v)) return `Valor inválido em ${k}: ${String(v)}`;
  }
  return null;
}
