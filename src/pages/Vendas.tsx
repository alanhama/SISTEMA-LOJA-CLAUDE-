import { NotaFiscalPainel } from '../components/fiscal/NotaFiscalPainel';
import { fiscalApi, fiscalDisponivel, NOME_MODELO } from '../lib/fiscal';
import { type ReactNode, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ban, BarChart3, CalendarDays, CalendarRange, CalendarSearch, Download, Eye, History, List, Printer, Receipt, ShieldCheck, ShoppingCart } from 'lucide-react';
import { useStore, useUsuario } from '../lib/store';
import type { Venda } from '../lib/types';
import { FORMAS_PAGAMENTO } from '../lib/defaults';
import { dateBR, dateTimeBR, diaLocal, downloadFile, matches, money, padNum, toCSV, todayISO } from '../lib/format';
import { AbasLaterais, Empty, Modal, PageHeader, SearchBox, StatCard, confirmDialog, cx, toast, MaisItens, useLimite, useSecoes, type AbaLateral } from '../components/ui';
import { imprimirCupom, imprimirGarantiaVenda, imprimirRecibo } from '../print/acoes';

type AbaVendas = 'hoje' | 'mes' | 'mesPassado' | 'periodo' | 'todas' | 'canceladas' | 'resumo';

const mesesAtras = (n: number) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  const ini = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  const ult = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return [ini, ini.slice(0, 8) + String(ult).padStart(2, '0')] as const;
};

export default function Vendas() {
  const nav = useNavigate();
  const u = useUsuario()!;
  const { vendas, clientes, usuarios, cancelarVenda } = useStore();
  const [q, setQ] = useState('');
  const [de, setDe] = useState(() => todayISO().slice(0, 8) + '01');
  const [ate, setAte] = useState(todayISO());
  const [ver, setVer] = useState<Venda | null>(null);
  const porId = useMemo(() => new Map(clientes.map((c) => [c.id, c.nome])), [clientes]);
  const nomeCli = (id?: string) => (id && porId.get(id)) || 'Consumidor final';
  const nomeUsr = (id?: string) => usuarios.find((x) => x.id === id)?.nome || '—';
  const gestor = u.role === 'admin' || u.role === 'gerente';

  const hoje = todayISO();
  const [mesIni] = mesesAtras(0);
  const [passadoIni, passadoFim] = mesesAtras(1);
  const intervalo = (a: AbaVendas): [string, string] | null =>
    a === 'hoje' ? [hoje, hoje] : a === 'mes' ? [mesIni, hoje] : a === 'mesPassado' ? [passadoIni, passadoFim] : a === 'periodo' || a === 'resumo' ? [de, ate] : null;
  // dia de cada venda no fuso da loja (a data é gravada em UTC)
  const dias = useMemo(() => new Map(vendas.map((v) => [v.id, diaLocal(v.data)])), [vendas]);
  const noIntervalo = (v: Venda, i: [string, string] | null) => {
    if (!i) return true;
    const d = dias.get(v.id) || diaLocal(v.data);
    return d >= i[0] && d <= i[1];
  };
  // quantidade de cada aba numa passada só
  const n = useMemo(() => {
    const c = { hoje: 0, mes: 0, mesPassado: 0, todas: 0, canceladas: 0 };
    for (const v of vendas) {
      if (v.status === 'cancelada') { c.canceladas++; continue; }
      if (v.status !== 'concluida') continue;
      const d = dias.get(v.id) || diaLocal(v.data);
      c.todas++;
      if (d === hoje) c.hoje++;
      if (d >= mesIni && d <= hoje) c.mes++;
      if (d >= passadoIni && d <= passadoFim) c.mesPassado++;
    }
    return c;
  }, [vendas, dias, hoje, mesIni, passadoIni, passadoFim]);

  const abas: AbaLateral<AbaVendas>[] = [
    { id: 'hoje', label: 'Hoje', icon: CalendarDays, count: n.hoje, grupo: 'Vendas' },
    { id: 'mes', label: 'Este mês', icon: CalendarRange, count: n.mes },
    { id: 'mesPassado', label: 'Mês passado', icon: History, count: n.mesPassado },
    { id: 'periodo', label: 'Escolher período', icon: CalendarSearch, desc: `${dateBR(de)} a ${dateBR(ate)}` },
    { id: 'todas', label: 'Todas', icon: List, count: n.todas },
    { id: 'canceladas', label: 'Canceladas', icon: Ban, count: n.canceladas, grupo: 'Outras' },
    { id: 'resumo', label: 'Resumo do período', icon: BarChart3, desc: 'Totais, formas e vendedores' },
  ];
  const sec = useSecoes<AbaVendas>(abas.map((a) => a.id), 'mes');
  const aba = sec.atual;

  const lista = useMemo(
    () =>
      vendas
        .filter((v) => (aba === 'canceladas' ? v.status === 'cancelada' : aba === 'todas' || aba === 'resumo' ? true : noIntervalo(v, intervalo(aba))))
        .filter((v) => aba !== 'resumo' || noIntervalo(v, intervalo('resumo')))
        .filter((v) => !q || matches(q, padNum(v.numero), nomeCli(v.clienteId), v.itens.map((i) => `${i.descricao} ${i.imei || ''}`).join(' '))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vendas, dias, q, de, ate, porId, aba],
  );
  const ok = lista.filter((v) => v.status === 'concluida');
  const totalPeriodo = ok.reduce((s, v) => s + v.total, 0);
  const lucro = ok.reduce((s, v) => s + v.itens.reduce((x, i) => x + (i.preco - i.custo) * i.qtd, 0) - v.desconto, 0);

  const exportar = () => {
    const rows: (string | number)[][] = [['Nº', 'Data', 'Cliente', 'Vendedor', 'Itens', 'Subtotal', 'Desconto', 'Total', 'Pagamento', 'Status']];
    for (const v of lista)
      rows.push([v.numero, dateTimeBR(v.data), nomeCli(v.clienteId), nomeUsr(v.vendedorId), v.itens.map((i) => `${i.qtd}x ${i.descricao}`).join(' | '), v.subtotal, v.desconto, v.total, v.pagamentos.map((p) => FORMAS_PAGAMENTO[p.forma]).join(' + '), v.status]);
    const i = intervalo(aba);
    downloadFile(`vendas_${i ? `${i[0]}_${i[1]}` : aba}.csv`, toCSV(rows), 'text/csv');
  };

  const datas = (
    <div className="flex items-center gap-2">
      <input type="date" className="input !w-40" value={de} onChange={(e) => setDe(e.target.value)} aria-label="De" />
      <span className="text-muted text-sm">até</span>
      <input type="date" className="input !w-40" value={ate} onChange={(e) => setAte(e.target.value)} aria-label="Até" />
    </div>
  );

  const lim = useLimite(lista, 100, aba);
  return (
    <div>
      <PageHeader title="Vendas" subtitle="Histórico, reimpressão de comprovantes e garantias" icon={Receipt}
        actions={<><button className="btn-outline" onClick={exportar}><Download className="h-4 w-4" /> Exportar CSV</button><button className="btn-primary" onClick={() => nav('/pdv')}><ShoppingCart className="h-4 w-4" /> Nova venda</button></>} />

      <AbasLaterais titulo="Vendas" abas={abas} atual={aba} onChange={sec.ir} direcao={sec.direcao}>
        {aba === 'resumo' ? (
          <ResumoVendas vendas={ok} gestor={gestor} total={totalPeriodo} lucro={lucro} nomeUsr={nomeUsr} datas={datas}
            busca={<SearchBox className="flex-1 min-w-[220px]" value={q} onChange={setQ} placeholder="Filtrar o resumo por cliente, produto ou IMEI" />} />
        ) : (
          <>
            <div className="card p-3 flex flex-wrap gap-3 items-center">
              <SearchBox className="flex-1 min-w-[220px]" value={q} onChange={setQ} placeholder="Buscar por nº, cliente, produto ou IMEI" />
              {aba === 'periodo' && datas}
              {aba !== 'canceladas' && (
                <div className="flex items-center gap-4 text-[13px] px-1" data-totais-vendas>
                  <span className="text-muted"><b className="text-ink tabular-nums">{ok.length}</b> venda{ok.length === 1 ? '' : 's'}</span>
                  <span className="text-muted">Total <b className="text-ink tabular-nums">{money(totalPeriodo)}</b></span>
                  {gestor && <span className="text-muted hidden 2xl:inline">Lucro <b className="text-ink tabular-nums">{money(lucro)}</b></span>}
                </div>
              )}
            </div>
            <div className="card overflow-hidden">
              {lista.length === 0 ? <Empty icon={Receipt} title={aba === 'canceladas' ? 'Nenhuma venda cancelada' : 'Nenhuma venda no período'} /> : (
                <div className="overflow-auto max-h-[calc(100vh-17rem)]" data-lista-rolavel>
                  <table className="table">
                    <thead className="sticky top-0 z-[1] bg-surface"><tr><th>Nº</th><th>Data</th><th>Cliente</th><th className="hidden 2xl:table-cell">Itens</th><th className="hidden min-[1600px]:table-cell">Vendedor</th><th className="hidden 2xl:table-cell">Pagamento</th><th className="text-right">Total</th><th /></tr></thead>
                    <tbody>
                      {lim.visiveis.map((v) => (
                        <tr key={v.id} className={cx('cursor-pointer', v.status === 'cancelada' && aba !== 'canceladas' && 'opacity-50')} onClick={() => setVer(v)}>
                          <td className="font-mono font-bold text-brand-ink">{padNum(v.numero)}</td>
                          <td className="whitespace-nowrap text-muted">{dateTimeBR(v.data)}</td>
                          <td className="max-w-[220px]"><div className="truncate">{nomeCli(v.clienteId)}</div><div className="text-xs text-muted truncate 2xl:hidden">{v.itens.map((i) => `${i.qtd}x ${i.descricao}`).join(', ')}</div></td>
                          <td className="max-w-[240px] truncate hidden 2xl:table-cell">{v.itens.map((i) => `${i.qtd}x ${i.descricao}`).join(', ')}</td>
                          <td className="text-muted hidden min-[1600px]:table-cell">{nomeUsr(v.vendedorId).split(' ')[0]}</td>
                          <td className="text-xs hidden 2xl:table-cell">{v.pagamentos.map((p) => `${FORMAS_PAGAMENTO[p.forma]}${p.parcelas && p.parcelas > 1 ? ` ${p.parcelas}x` : ''}`).join(' + ')}</td>
                          <td className="text-right font-bold tabular-nums whitespace-nowrap">{v.status === 'cancelada' ? <span className="chip bg-rose-500/10 text-rose-700 dark:text-rose-400">Cancelada</span> : money(v.total)}</td>
                          <td className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <button className="btn-icon btn-ghost !h-8 !w-8" title="Detalhes" onClick={() => setVer(v)}><Eye className="h-4 w-4" /></button>
                            <button className="btn-icon btn-ghost !h-8 !w-8" title="Cupom" onClick={() => imprimirCupom(v)}><Printer className="h-4 w-4" /></button>
                            <button className="btn-icon btn-ghost !h-8 !w-8" title="Garantia" onClick={() => imprimirGarantiaVenda(v)}><ShieldCheck className="h-4 w-4" /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <MaisItens restantes={lim.restantes} onMais={lim.mais} />
                </div>
              )}
            </div>
          </>
        )}
      </AbasLaterais>
      {ver && (
        <Modal open onClose={() => setVer(null)} title={`Venda nº ${padNum(ver.numero)}`} subtitle={dateTimeBR(ver.data)} icon={Receipt}
          footer={<>
            {gestor && ver.status === 'concluida' && (
              <button className="btn-ghost text-rose-700 dark:text-rose-400 mr-auto" onClick={async () => {
                const notas = await fiscalApi()?.documentos(undefined, { origemTipo: 'venda', origemId: ver.id });
                const autorizada = notas?.ok ? notas.dados.find((d) => d.status === 'autorizado' && d.operacao === 'venda') : undefined;
                const aviso = autorizada
                  ? `Esta venda tem a ${NOME_MODELO[autorizada.modelo]} nº ${autorizada.numero} autorizada. Cancele a nota primeiro (painel "Nota fiscal" abaixo) ou emita a devolução — cancelar só a venda não cancela a nota na SEFAZ.`
                  : 'Os produtos voltam ao estoque e os lançamentos financeiros são removidos.';
                if (await confirmDialog({ title: 'Cancelar esta venda?', text: aviso, confirm: autorizada ? 'Cancelar só a venda' : 'Cancelar venda', danger: true })) {
                  cancelarVenda(ver.id);
                  setVer(null);
                  toast.success('Venda cancelada.');
                }
              }}><Ban className="h-4 w-4" /> Cancelar venda</button>
            )}
            <button className="btn-outline" onClick={() => imprimirRecibo(ver)}>Recibo A4</button>
            <button className="btn-outline" onClick={() => imprimirGarantiaVenda(ver)}>Garantia</button>
            <button className="btn-primary" onClick={() => imprimirCupom(ver)}><Printer className="h-4 w-4" /> Cupom</button>
          </>}>
          <div className="grid grid-cols-2 gap-4 text-sm mb-4">
            <div><span className="label">Cliente</span>{nomeCli(ver.clienteId)}</div>
            <div><span className="label">Vendedor</span>{nomeUsr(ver.vendedorId)}</div>
          </div>
          <table className="table border border-line rounded-xl overflow-hidden">
            <thead><tr><th>Item</th><th>Qtd</th><th>Garantia</th><th className="text-right">Total</th></tr></thead>
            <tbody>{ver.itens.map((i, k) => <tr key={k}><td>{i.descricao}{i.imei && <div className="text-xs text-muted font-mono">IMEI {i.imei}</div>}</td><td>{i.qtd}</td><td>{i.garantiaDias} dias</td><td className="text-right">{money(i.qtd * i.preco)}</td></tr>)}</tbody>
          </table>
          <div className="mt-4 space-y-1 text-sm text-right">
            <div>Subtotal: <b>{money(ver.subtotal)}</b></div>
            {ver.desconto > 0 && <div>Desconto: <b>- {money(ver.desconto)}</b></div>}
            {ver.troca && <div>Troca ({ver.troca.descricao}): <b>- {money(ver.troca.valor)}</b></div>}
            {ver.acrescimo > 0 && <div>Juros cartão: <b>+ {money(ver.acrescimo)}</b></div>}
            <div className="text-lg">Total: <b>{money(ver.total + ver.acrescimo)}</b></div>
            <div className="text-muted">{ver.pagamentos.map((p) => `${FORMAS_PAGAMENTO[p.forma]} ${money(p.valor)}`).join(' + ')}</div>
          </div>
          {fiscalDisponivel() && (
            <div className="mt-5 pt-4 border-t border-line/70">
              <span className="label">Nota fiscal</span>
              <NotaFiscalPainel tipo="venda" venda={ver} />
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

/** Totais do período escolhido: quantidade, faturamento, ticket, lucro e a divisão por forma de pagamento e vendedor. */
function ResumoVendas({ vendas, gestor, total, lucro, nomeUsr, datas, busca }: { vendas: Venda[]; gestor: boolean; total: number; lucro: number; nomeUsr: (id?: string) => string; datas: ReactNode; busca: ReactNode }) {
  const porForma = new Map<string, number>();
  const porVendedor = new Map<string, { n: number; total: number }>();
  for (const v of vendas) {
    for (const p of v.pagamentos) porForma.set(FORMAS_PAGAMENTO[p.forma], (porForma.get(FORMAS_PAGAMENTO[p.forma]) || 0) + p.valor);
    const k = nomeUsr(v.vendedorId);
    const x = porVendedor.get(k) || { n: 0, total: 0 };
    porVendedor.set(k, { n: x.n + 1, total: x.total + v.total });
  }
  const formas = [...porForma.entries()].sort((a, b) => b[1] - a[1]);
  const maxForma = Math.max(1, ...formas.map(([, v]) => v));
  return (
    <>
      {/* a mesma busca das listas vale aqui (ex.: só as vendas de iPhone), à vista para poder limpar */}
      <div className="card p-3 flex flex-wrap items-center gap-3"><span className="text-[13px] font-medium px-1">Período</span>{datas}{busca}</div>
      <div className="grid grid-cols-2 2xl:grid-cols-4 gap-4">
        <StatCard label="Vendas no período" value={vendas.length} icon={Receipt} />
        <StatCard label="Faturamento" value={total} format={money} icon={ShoppingCart} tone="emerald" />
        <StatCard label="Ticket médio" value={vendas.length ? total / vendas.length : 0} format={money} icon={Receipt} tone="sky" />
        {gestor && <StatCard label="Lucro bruto" value={lucro} format={money} icon={Receipt} tone="violet" />}
      </div>
      <div className="grid 2xl:grid-cols-2 gap-4 items-start">
        <div className="card p-5">
          <span className="label">Por forma de pagamento</span>
          {formas.length ? (
            <div className="space-y-2.5">
              {formas.map(([f, v]) => (
                <div key={f}>
                  <div className="flex justify-between text-[13px]"><span>{f}</span><b className="tabular-nums">{money(v)}</b></div>
                  <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/10 mt-1 overflow-hidden"><div className="h-full rounded-full bg-brand" style={{ width: `${(v / maxForma) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <p className="text-[13px] text-muted">Nenhuma venda no período.</p>}
        </div>
        <div className="card p-5">
          <span className="label">Por vendedor</span>
          {porVendedor.size ? (
            <div className="divide-y divide-line/70">
              {[...porVendedor.entries()].sort((a, b) => b[1].total - a[1].total).map(([n, x]) => (
                <div key={n} className="flex items-center justify-between py-2 text-[13px]"><span>{n}</span><span className="text-muted">{x.n} venda{x.n === 1 ? '' : 's'} · <b className="text-ink tabular-nums">{money(x.total)}</b></span></div>
              ))}
            </div>
          ) : <p className="text-[13px] text-muted">Nenhuma venda no período.</p>}
        </div>
      </div>
    </>
  );
}
