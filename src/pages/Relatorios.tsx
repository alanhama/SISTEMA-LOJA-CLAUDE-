import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DicaGrafico, animarGraficos, cursorBarra, eixo, grade, moedaCompacta } from '../components/Graficos';
import { BarChart3, Download, Sparkles, TrendingUp, Users, Wrench, Package, Percent } from 'lucide-react';
import { useStore, totalOS, custoOS } from '../lib/store';
import { diaLocal, downloadFile, money, toCSV, todayISO } from '../lib/format';
import { FORMAS_PAGAMENTO } from '../lib/defaults';
import { AbasLaterais, PageHeader, StatCard, useSecoes } from '../components/ui';
import { PainelIA } from '../ai/recursos';

export default function Relatorios() {
  const sec = useSecoes<'graficos' | 'comissoes' | 'ranking' | 'ia'>(['graficos', 'comissoes', 'ranking', 'ia'], 'graficos');
  const { vendas, ordens, usuarios, lancamentos } = useStore();
  const [de, setDe] = useState(todayISO().slice(0, 8) + '01');
  const [ate, setAte] = useState(todayISO());
  // dia no fuso da loja (vendas e OS são gravadas em UTC: uma venda às 21h30 não pode cair no dia seguinte)
  const noPeriodo = (d: string) => { const dia = diaLocal(d); return dia >= de && dia <= ate; };

  const r = useMemo(() => {
    const vs = vendas.filter((v) => v.status === 'concluida' && noPeriodo(v.data));
    const os = ordens.filter((o) => o.status === 'entregue' && noPeriodo(o.entregueEm || o.atualizadaEm));
    const fatVendas = vs.reduce((s, v) => s + v.total, 0);
    const custoVendas = vs.reduce((s, v) => s + v.itens.reduce((x, i) => x + i.custo * i.qtd, 0), 0);
    const fatOS = os.reduce((s, o) => s + totalOS(o), 0);
    const custoOs = os.reduce((s, o) => s + custoOS(o), 0);
    const despesas = lancamentos.filter((l) => l.tipo === 'despesa' && l.pago && noPeriodo(l.data) && l.categoria !== 'Compras de estoque').reduce((s, l) => s + l.valor, 0);

    const porVendedor = usuarios.map((u) => {
      const minhas = vs.filter((v) => v.vendedorId === u.id);
      const total = minhas.reduce((s, v) => s + v.total, 0);
      const minhasOS = os.filter((o) => o.tecnicoId === u.id);
      const totalServ = minhasOS.reduce((s, o) => s + totalOS(o) - custoOS(o), 0);
      return { nome: u.nome, vendas: minhas.length, total, comissaoV: (total * u.comissaoVenda) / 100, os: minhasOS.length, servico: totalServ, comissaoS: (totalServ * u.comissaoServico) / 100 };
    }).filter((x) => x.vendas || x.os);

    const prod = new Map<string, { nome: string; qtd: number; total: number; lucro: number }>();
    for (const v of vs) for (const i of v.itens) {
      const x = prod.get(i.descricao) || { nome: i.descricao, qtd: 0, total: 0, lucro: 0 };
      x.qtd += i.qtd; x.total += i.qtd * i.preco; x.lucro += i.qtd * (i.preco - i.custo);
      prod.set(i.descricao, x);
    }
    const servicos = new Map<string, { nome: string; qtd: number; total: number }>();
    for (const o of os) for (const i of o.itens) {
      const x = servicos.get(i.descricao) || { nome: i.descricao, qtd: 0, total: 0 };
      x.qtd += i.qtd; x.total += i.qtd * i.preco;
      servicos.set(i.descricao, x);
    }
    const formas = new Map<string, number>();
    for (const v of vs) for (const p of v.pagamentos) formas.set(p.forma, (formas.get(p.forma) || 0) + p.valor);
    const modelos = new Map<string, number>();
    for (const o of ordens.filter((o) => noPeriodo(o.criadaEm))) modelos.set(`${o.aparelho.marca} ${o.aparelho.modelo}`, (modelos.get(`${o.aparelho.marca} ${o.aparelho.modelo}`) || 0) + 1);

    return {
      vs, os, fatVendas, custoVendas, fatOS, custoOs, despesas,
      lucro: fatVendas - custoVendas + fatOS - custoOs - despesas,
      porVendedor,
      produtos: [...prod.values()].sort((a, b) => b.total - a.total).slice(0, 15),
      servicos: [...servicos.values()].sort((a, b) => b.total - a.total).slice(0, 10),
      formas: [...formas.entries()].map(([f, v]) => ({ forma: FORMAS_PAGAMENTO[f as keyof typeof FORMAS_PAGAMENTO], valor: v })),
      modelos: [...modelos.entries()].map(([m, q]) => ({ modelo: m, qtd: q })).sort((a, b) => b.qtd - a.qtd).slice(0, 8),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendas, ordens, usuarios, lancamentos, de, ate]);

  const exportar = () => {
    const rows: (string | number)[][] = [['Relatório', `${de} a ${ate}`], [], ['Faturamento vendas', r.fatVendas], ['Custo vendas', r.custoVendas], ['Faturamento serviços', r.fatOS], ['Custo peças OS', r.custoOs], ['Despesas', r.despesas], ['Lucro líquido estimado', r.lucro], [], ['Vendedor/Técnico', 'Vendas', 'Total vendido', 'Comissão vendas', 'OS', 'Lucro serviços', 'Comissão serviços']];
    for (const v of r.porVendedor) rows.push([v.nome, v.vendas, v.total, v.comissaoV, v.os, v.servico, v.comissaoS]);
    rows.push([], ['Produto', 'Qtd', 'Total', 'Lucro']);
    for (const p of r.produtos) rows.push([p.nome, p.qtd, p.total, p.lucro]);
    downloadFile(`relatorio_${de}_${ate}.csv`, toCSV(rows), 'text/csv');
  };


  return (
    <div>
      <PageHeader title="Relatórios" subtitle="Desempenho de vendas, serviços, comissões e lucratividade" icon={BarChart3}
        actions={<>
          <input type="date" className="input !w-44" value={de} onChange={(e) => setDe(e.target.value)} />
          <span className="text-muted text-sm">até</span>
          <input type="date" className="input !w-44" value={ate} onChange={(e) => setAte(e.target.value)} />
          <button className="btn-outline" onClick={exportar}><Download className="h-4 w-4" /> Exportar</button>
        </>} />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard label="Vendas" value={r.fatVendas} format={money} icon={TrendingUp} hint={`${r.vs.length} vendas • margem ${r.fatVendas ? (((r.fatVendas - r.custoVendas) / r.fatVendas) * 100).toFixed(0) : 0}%`} />
        <StatCard label="Serviços (OS entregues)" value={r.fatOS} format={money} icon={Wrench} tone="violet" hint={`${r.os.length} OS • ticket ${money(r.os.length ? r.fatOS / r.os.length : 0)}`} />
        <StatCard label="Despesas operacionais" value={r.despesas} format={money} icon={Percent} tone="rose" />
        <StatCard label="Lucro líquido estimado" value={r.lucro} format={money} icon={BarChart3} tone={r.lucro >= 0 ? 'emerald' : 'rose'} />
      </div>
      <AbasLaterais titulo="Relatórios" abas={[
        { id: 'graficos', label: 'Gráficos', icon: BarChart3, desc: 'Formas de pagamento e modelos' },
        { id: 'comissoes', label: 'Comissões', icon: Users, count: r.porVendedor.length },
        { id: 'ranking', label: 'Mais vendidos', icon: Package, desc: 'Produtos e serviços' },
        { id: 'ia', label: 'Análise com IA', icon: Sparkles, desc: 'Oportunidades e riscos' },
      ]} atual={sec.atual} onChange={sec.ir} direcao={sec.direcao}>
        {sec.atual === 'graficos' && (
      <div className="grid xl:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="font-bold mb-4">Recebimentos por forma de pagamento</h3>
          <div className="h-[240px]">
            <ResponsiveContainer><BarChart data={r.formas}><CartesianGrid {...grade} vertical={false} /><XAxis dataKey="forma" {...eixo} /><YAxis {...eixo} width={72} tickFormatter={moedaCompacta} /><Tooltip content={<DicaGrafico formato={money} />} cursor={cursorBarra} /><Bar dataKey="valor" name="Recebido" fill="rgb(var(--brand))" radius={[8, 8, 0, 0]} maxBarSize={56} isAnimationActive={animarGraficos()} /></BarChart></ResponsiveContainer>
          </div>
        </div>
        <div className="card p-5">
          <h3 className="font-bold mb-4">Modelos que mais entraram na assistência</h3>
          <div className="h-[240px]">
            <ResponsiveContainer><BarChart data={r.modelos} layout="vertical" margin={{ left: 8, right: 8 }}><CartesianGrid {...grade} horizontal={false} /><XAxis type="number" allowDecimals={false} {...eixo} /><YAxis type="category" dataKey="modelo" width={110} {...eixo} /><Tooltip content={<DicaGrafico />} cursor={cursorBarra} /><Bar dataKey="qtd" name="Ordens de serviço" fill="#8b5cf6" radius={[0, 8, 8, 0]} maxBarSize={22} isAnimationActive={animarGraficos()} /></BarChart></ResponsiveContainer>
          </div>
        </div>
      </div>
        )}
        {sec.atual === 'comissoes' && (
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-line font-bold flex items-center gap-2"><Users className="h-4 w-4 text-brand-ink" /> Comissões por colaborador</div>
        <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>Colaborador</th><th className="text-center">Vendas</th><th className="text-right">Total vendido</th><th className="text-right">Comissão vendas</th><th className="text-center">OS</th><th className="text-right hidden xl:table-cell">Lucro serviços</th><th className="text-right">Comissão serviços</th><th className="text-right">Total a pagar</th></tr></thead>
          <tbody>
            {r.porVendedor.map((v) => <tr key={v.nome}><td className="font-semibold">{v.nome}</td><td className="text-center">{v.vendas}</td><td className="text-right">{money(v.total)}</td><td className="text-right">{money(v.comissaoV)}</td><td className="text-center">{v.os}</td><td className="text-right hidden xl:table-cell">{money(v.servico)}</td><td className="text-right">{money(v.comissaoS)}</td><td className="text-right font-bold text-brand-ink">{money(v.comissaoV + v.comissaoS)}</td></tr>)}
            {!r.porVendedor.length && <tr><td colSpan={8} className="text-center text-muted py-6">Sem dados no período.</td></tr>}
          </tbody>
        </table>
        </div>
      </div>
        )}
        {sec.atual === 'ranking' && (
      <div className="grid xl:grid-cols-2 gap-5">
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-line font-bold flex items-center gap-2"><Package className="h-4 w-4 text-brand-ink" /> Produtos mais vendidos</div>
          <div className="max-h-[calc(100vh-25rem)] overflow-auto" data-lista-rolavel><table className="table"><thead className="sticky top-0 z-[1] bg-surface"><tr><th>Produto</th><th className="text-center">Qtd</th><th className="text-right">Total</th><th className="text-right">Lucro</th></tr></thead>
            <tbody>{r.produtos.map((p) => <tr key={p.nome}><td>{p.nome}</td><td className="text-center">{p.qtd}</td><td className="text-right">{money(p.total)}</td><td className="text-right text-emerald-700 dark:text-emerald-400">{money(p.lucro)}</td></tr>)}</tbody></table></div>
        </div>
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-line font-bold flex items-center gap-2"><Wrench className="h-4 w-4 text-brand-ink" /> Serviços mais executados</div>
          <div className="max-h-[calc(100vh-25rem)] overflow-auto" data-lista-rolavel><table className="table"><thead className="sticky top-0 z-[1] bg-surface"><tr><th>Serviço / peça</th><th className="text-center">Qtd</th><th className="text-right">Total</th></tr></thead>
            <tbody>{r.servicos.map((p) => <tr key={p.nome}><td>{p.nome}</td><td className="text-center">{p.qtd}</td><td className="text-right">{money(p.total)}</td></tr>)}</tbody></table></div>
        </div>
      </div>
        )}
        {sec.atual === 'ia' && (
      <div >
        <PainelIA recurso="insights" titulo="Análise inteligente do período" descricao="A IA lê os números deste relatório e aponta oportunidades e riscos" botao="Analisar com IA"
          montar={() => ({
            system: 'Você é um consultor de varejo e assistência técnica de celulares no Brasil. Analise os números e responda em português, em Markdown, com: 1) resumo em 2 frases, 2) destaques positivos, 3) pontos de atenção, 4) 3 a 5 ações práticas para o próximo período. Seja específico e use os números fornecidos. Não invente dados.',
            prompt: `Período: ${de} a ${ate}\n\nDados (JSON):\n${JSON.stringify({ faturamento_vendas: r.fatVendas, custo_vendas: r.custoVendas, quantidade_vendas: r.vs.length, faturamento_servicos: r.fatOS, custo_pecas_servicos: r.custoOs, quantidade_os_entregues: r.os.length, despesas_operacionais: r.despesas, lucro_liquido_estimado: r.lucro, recebimentos_por_forma: r.formas, modelos_mais_atendidos: r.modelos, comissoes: r.porVendedor, produtos_mais_vendidos: r.produtos, servicos_mais_executados: r.servicos }, null, 1)}`,
          })} />
      </div>
        )}
      </AbasLaterais>
    </div>
  );
}
