import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { List, Printer, ShieldCheck, ShieldX, Wrench, Receipt, ShieldAlert } from 'lucide-react';
import { useStore } from '../lib/store';
import { addDays, dateBR, daysBetween, matches, nowISO, padNum } from '../lib/format';
import { AbasLaterais, Empty, PageHeader, SearchBox, cx, MaisItens, useLimite, usePrimeiroDesenho, useSecoes, type AbaLateral } from '../components/ui';
import { imprimirGarantiaOS, imprimirGarantiaVenda } from '../print/acoes';

interface G {
  id: string;
  origem: 'os' | 'venda';
  ref: string;
  numero: number;
  cliente: string;
  descricao: string;
  imei: string;
  inicio: string;
  fim: string;
  dias: number;
}

type AbaG = 'ativas' | 'vencendo' | 'expiradas' | 'todas' | 'os' | 'venda';

export default function Garantias() {
  const focoInicial = usePrimeiroDesenho();
  const nav = useNavigate();
  const { ordens, vendas, clientes } = useStore();
  const [q, setQ] = useState('');
  const agora = nowISO();
  const porId = useMemo(() => new Map(clientes.map((c) => [c.id, c.nome])), [clientes]);
  const nome = (id?: string) => (id && porId.get(id)) || 'Consumidor final';

  const todas = useMemo<G[]>(() => {
    const out: G[] = [];
    for (const o of ordens)
      if (o.status === 'entregue' && o.garantiaDias > 0) {
        const inicio = o.entregueEm || o.atualizadaEm;
        out.push({ id: 'o' + o.id, origem: 'os', ref: o.id, numero: o.numero, cliente: nome(o.clienteId), descricao: `${o.aparelho.marca} ${o.aparelho.modelo} — ${o.itens.map((i) => i.descricao).join(', ') || o.laudo}`, imei: o.aparelho.imei, inicio, fim: addDays(inicio, o.garantiaDias), dias: o.garantiaDias });
      }
    for (const v of vendas)
      if (v.status === 'concluida')
        v.itens.forEach((i, k) => {
          if (i.garantiaDias > 0) out.push({ id: `v${v.id}-${k}`, origem: 'venda', ref: v.id, numero: v.numero, cliente: nome(v.clienteId), descricao: i.descricao, imei: i.imei || '', inicio: v.data, fim: addDays(v.data, i.garantiaDias), dias: i.garantiaDias });
        });
    return out.sort((a, b) => a.fim.localeCompare(b.fim));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordens, vendas, porId]);

  const status = (g: G) => (g.fim < agora ? 'expirada' : daysBetween(agora, g.fim) <= 15 ? 'vencendo' : 'ativa');
  const filtro: Record<AbaG, (g: G) => boolean> = {
    ativas: (g) => status(g) !== 'expirada',
    vencendo: (g) => status(g) === 'vencendo',
    expiradas: (g) => status(g) === 'expirada',
    todas: () => true,
    os: (g) => g.origem === 'os' && status(g) !== 'expirada',
    venda: (g) => g.origem === 'venda' && status(g) !== 'expirada',
  };
  const contagens = useMemo(() => {
    const c: Record<AbaG, number> = { ativas: 0, vencendo: 0, expiradas: 0, todas: todas.length, os: 0, venda: 0 };
    for (const g of todas) {
      const st = status(g);
      if (st === 'expirada') c.expiradas++;
      else {
        c.ativas++;
        if (st === 'vencendo') c.vencendo++;
        if (g.origem === 'os') c.os++;
        else c.venda++;
      }
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todas]);
  const n = (a: AbaG) => contagens[a];
  const abas: AbaLateral<AbaG>[] = [
    { id: 'ativas', label: 'Ativas', icon: ShieldCheck, count: n('ativas'), grupo: 'Situação' },
    { id: 'vencendo', label: 'Vencendo em 15 dias', icon: ShieldAlert, count: n('vencendo'), tom: 'atencao' },
    { id: 'expiradas', label: 'Expiradas', icon: ShieldX, count: n('expiradas') },
    { id: 'todas', label: 'Todas', icon: List, count: todas.length },
    { id: 'os', label: 'De serviços (OS)', icon: Wrench, count: n('os'), grupo: 'Ativas por origem' },
    { id: 'venda', label: 'De vendas', icon: Receipt, count: n('venda') },
  ];
  const sec = useSecoes<AbaG>(abas.map((a) => a.id), 'ativas');
  const lista = useMemo(() => todas.filter(filtro[sec.atual]).filter((g) => !q || matches(q, g.cliente, g.descricao, g.imei, padNum(g.numero))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todas, sec.atual, q]);

  const lim = useLimite(lista, 100, sec.atual);
  return (
    <div>
      <PageHeader title="Garantias" subtitle="Consulte rapidamente se um aparelho ou serviço está na garantia (por IMEI, cliente ou número)" icon={ShieldCheck} />
      <AbasLaterais titulo="Garantias" abas={abas} atual={sec.atual} onChange={sec.ir} direcao={sec.direcao}>
        <div className="card p-3">
          <SearchBox value={q} onChange={setQ} placeholder="Digite o IMEI, nome do cliente, nº da OS ou venda" autoFocus={focoInicial} />
        </div>
        <div className="card overflow-hidden">
          {lista.length === 0 ? <Empty icon={ShieldCheck} title="Nenhuma garantia encontrada" text={q ? 'Confira o IMEI, o nome ou o número digitado.' : undefined} /> : (
            <div className="overflow-auto max-h-[calc(100vh-17rem)]" data-lista-rolavel>
              <table className="table">
                <thead className="sticky top-0 z-[1] bg-surface"><tr><th>Origem</th><th>Cliente e item coberto</th><th className="hidden 2xl:table-cell">IMEI</th><th className="hidden min-[1600px]:table-cell">Início</th><th className="hidden 2xl:table-cell">Válida até</th><th>Situação</th><th /></tr></thead>
                <tbody>
                  {lim.visiveis.map((g) => {
                    const s = status(g);
                    return (
                      <tr key={g.id}>
                        <td><button className="flex items-center gap-1.5 font-mono text-xs font-bold text-brand-ink whitespace-nowrap" onClick={() => (g.origem === 'os' ? nav(`/os/${g.ref}`) : nav('/vendas'))}>{g.origem === 'os' ? <Wrench className="h-3.5 w-3.5" /> : <Receipt className="h-3.5 w-3.5" />}{g.origem === 'os' ? 'OS' : 'Venda'} {padNum(g.numero)}</button></td>
                        <td className="max-w-[230px] 2xl:max-w-[320px]"><div className="font-medium truncate">{g.cliente}</div><div className="text-xs text-muted truncate">{g.descricao}{g.imei ? <span className="2xl:hidden"> · IMEI {g.imei}</span> : null}</div></td>
                        <td className="font-mono text-xs hidden 2xl:table-cell">{g.imei || '—'}</td>
                        <td className="text-muted hidden min-[1600px]:table-cell">{dateBR(g.inicio)}</td>
                        <td className="font-semibold whitespace-nowrap hidden 2xl:table-cell">{dateBR(g.fim)}</td>
                        <td><div className="2xl:hidden text-[11.5px] text-muted mb-0.5 whitespace-nowrap">até <b className="text-ink">{dateBR(g.fim)}</b></div><span className={cx('chip whitespace-nowrap', s === 'ativa' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : s === 'vencendo' ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300' : 'bg-rose-500/10 text-rose-700 dark:text-rose-400')}>{s === 'ativa' ? `Ativa (${daysBetween(agora, g.fim)}d)` : s === 'vencendo' ? `Vence em ${daysBetween(agora, g.fim)}d` : 'Expirada'}</span></td>
                        <td><button className="btn-icon btn-ghost !h-8 !w-8" title="Reimprimir termo" onClick={() => {
                          const st = useStore.getState();
                          if (g.origem === 'os') { const o = st.ordens.find((x) => x.id === g.ref); if (o) imprimirGarantiaOS(o, true); }
                          else { const v = st.vendas.find((x) => x.id === g.ref); if (v) imprimirGarantiaVenda(v); }
                        }}><Printer className="h-4 w-4" /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <MaisItens restantes={lim.restantes} onMais={lim.mais} />
            </div>
          )}
        </div>
      </AbasLaterais>
    </div>
  );
}
