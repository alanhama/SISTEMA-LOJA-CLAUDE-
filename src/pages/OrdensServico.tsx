import { formatarPrevisao, osAtrasada } from '../lib/prazo';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Columns3, List, MessageCircle, Plus, Printer, ShieldCheck, Tag, Wrench, AlertCircle } from 'lucide-react';
import { useStore, totalOS } from '../lib/store';
import { STATUS_OS, STATUS_FLUXO } from '../lib/defaults';
import { dateBR, matches, money, padNum } from '../lib/format';
import type { OS, StatusOS } from '../lib/types';
import { AbasLaterais, Empty, PageHeader, SearchBox, cx, MaisItens, useLimite, useSecoes, type AbaLateral } from '../components/ui';
import { entregarEImprimirGarantia, imprimirEtiquetaOS, imprimirOS } from '../print/acoes';
import { enviarWhatsOS } from '../lib/whatsapp';

type AbaOS = StatusOS | 'ativas' | 'atrasadas' | 'kanban' | 'todas';
const ativas = (o: OS) => !['entregue', 'cancelada', 'sem_reparo'].includes(o.status);

export default function OrdensServico() {
  const nav = useNavigate();
  const { ordens, clientes, usuarios, statusOS } = useStore();
  const [q, setQ] = useState('');
  const [tec, setTec] = useState('');

  // clientes por id (milhares de OS × milhares de clientes: procurar um a um travava a tela)
  const porId = useMemo(() => new Map(clientes.map((c) => [c.id, c])), [clientes]);
  const nomeCli = (id: string) => porId.get(id)?.nome || '—';
  const tecnicos = usuarios.filter((u) => u.role === 'tecnico' || u.role === 'admin');

  const base = useMemo(
    () =>
      ordens
        .filter((o) => !tec || o.tecnicoId === tec)
        .filter((o) => !q || matches(q, padNum(o.numero), o.aparelho.marca, o.aparelho.modelo, o.aparelho.imei, o.defeito, porId.get(o.clienteId)?.nome, porId.get(o.clienteId)?.telefone))
        .sort((a, b) => b.numero - a.numero),
    [ordens, q, tec, porId],
  );
  // quantidade de cada aba numa passada só (e só quando a lista muda)
  const n = useMemo(() => {
    const c: Record<string, number> = { ativas: 0, atrasadas: 0 };
    for (const o of base) {
      c[o.status] = (c[o.status] || 0) + 1;
      if (ativas(o)) {
        c.ativas++;
        if (osAtrasada(o)) c.atrasadas++;
      }
    }
    return c;
  }, [base]);

  // visões à esquerda: andamento, atrasadas, quadro e cada situação da OS (com a quantidade)
  const abas: AbaLateral<AbaOS>[] = [
    { id: 'ativas', label: 'Em andamento', icon: Wrench, count: n.ativas, grupo: 'Visões' },
    { id: 'atrasadas', label: 'Atrasadas', icon: AlertCircle, count: n.atrasadas, tom: 'perigo' },
    { id: 'kanban', label: 'Quadro (Kanban)', icon: Columns3, desc: 'Arraste entre as etapas' },
    { id: 'todas', label: 'Todas', icon: List, count: base.length },
    ...(Object.keys(STATUS_OS) as StatusOS[]).map((k, i): AbaLateral<AbaOS> => ({ id: k, label: STATUS_OS[k].label, ponto: STATUS_OS[k].dot, count: n[k] || 0, grupo: i === 0 ? 'Por situação' : undefined, tom: k === 'pronta' ? 'atencao' : undefined })),
  ];
  const inicial: AbaOS = (() => {
    try {
      return localStorage.getItem('ct-os-view') === 'kanban' ? 'kanban' : 'ativas';
    } catch {
      return 'ativas';
    }
  })();
  const sec = useSecoes<AbaOS>(abas.map((a) => a.id), inicial, { param: 'status' });
  const ir = (a: AbaOS) => {
    sec.ir(a);
    try {
      localStorage.setItem('ct-os-view', a === 'kanban' ? 'kanban' : 'lista');
    } catch {
      /* ignora */
    }
  };
  const status = sec.atual;
  const lista = useMemo(() => base.filter((o) => (status === 'todas' ? true : status === 'ativas' ? ativas(o) : status === 'atrasadas' ? ativas(o) && osAtrasada(o) : o.status === status)), [base, status]);
  const umaSituacao = status !== 'todas' && status !== 'ativas' && status !== 'atrasadas';

  const lim = useLimite(lista, 100, status);
  return (
    <div>
      <PageHeader title="Ordens de serviço" subtitle="Controle completo da bancada: entrada, orçamento, reparo e entrega" icon={Wrench}
        actions={<button className="btn-primary" onClick={() => nav('/os/nova')}><Plus className="h-4 w-4" /> Nova OS <span className="kbd !bg-transparent !text-brand-fg !border-brand-fg/40">F3</span></button>} />

      <AbasLaterais titulo="Visões das ordens de serviço" abas={abas} atual={sec.atual} onChange={ir} direcao={sec.direcao}>
        <div className="card p-3 flex flex-wrap items-center gap-3">
          <SearchBox className="flex-1 min-w-[220px]" value={q} onChange={setQ} placeholder="Buscar por nº, cliente, telefone, modelo, IMEI ou defeito" />
          <select className="input !w-48" value={tec} onChange={(e) => setTec(e.target.value)} aria-label="Técnico">
            <option value="">Todos os técnicos</option>
            {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
        </div>

        {status === 'kanban' ? (
          <Kanban ordens={base} nomeCli={nomeCli} onMove={(id, s) => statusOS(id, s)} />
        ) : (
          <div className="card overflow-hidden">
            {lista.length === 0 ? (
              <Empty icon={Wrench} title={status === 'atrasadas' ? 'Nenhuma OS atrasada' : 'Nenhuma ordem encontrada'} text={status === 'atrasadas' ? 'Tudo dentro do prazo.' : 'Abra uma nova OS para registrar a entrada de um aparelho.'} action={status === 'atrasadas' ? undefined : <button className="btn-primary" onClick={() => nav('/os/nova')}><Plus className="h-4 w-4" /> Nova OS</button>} />
            ) : (
              <div className="overflow-auto max-h-[calc(100vh-17rem)]" data-lista-rolavel>
                <table className="table">
                  <thead className="sticky top-0 z-[1] bg-surface"><tr><th>Nº</th><th className="hidden 2xl:table-cell">Entrada</th><th>Cliente e aparelho</th><th className="hidden min-[1600px]:table-cell">Defeito</th><th className="hidden 2xl:table-cell">Técnico</th><th className={cx(umaSituacao && 'hidden')}>Status</th><th className={cx(!umaSituacao && 'hidden 2xl:table-cell')}>Previsão</th><th className="text-right">Valor</th><th /></tr></thead>
                  <tbody>
                    {lim.visiveis.map((o) => {
                      const atrasada = osAtrasada(o);
                      return (
                        <tr key={o.id} className="cursor-pointer" onClick={() => nav(`/os/${o.id}`)}>
                          <td className="whitespace-nowrap"><span className="font-mono font-bold text-brand-ink">{padNum(o.numero)}</span>{o.prioridade === 'urgente' && <span className="chip bg-rose-500/10 text-rose-700 dark:text-rose-400 ml-1.5 !px-1.5">URG</span>}</td>
                          <td className="text-muted whitespace-nowrap hidden 2xl:table-cell">{dateBR(o.criadaEm)}</td>
                          <td className="max-w-[150px] 2xl:max-w-[220px]"><div className="font-medium truncate">{nomeCli(o.clienteId)}</div><div className="text-xs text-muted truncate">{o.aparelho.marca} {o.aparelho.modelo}</div></td>
                          <td className="max-w-[220px] truncate text-muted hidden min-[1600px]:table-cell">{o.defeito}</td>
                          <td className="text-muted hidden 2xl:table-cell">{usuarios.find((u) => u.id === o.tecnicoId)?.nome.split(' ')[0] || '—'}</td>
                          {/* a coluna existe em todas as abas (só some numa situação): a posição das colunas não muda e a
                              largura ajustada em "Ajustar a tela" continua na coluna certa */}
                          <td className={cx(umaSituacao && 'hidden')}>
                            <span className={cx('chip whitespace-nowrap', STATUS_OS[o.status].cor)}><span className={cx('h-1.5 w-1.5 rounded-full', STATUS_OS[o.status].dot)} />{STATUS_OS[o.status].label}</span>
                            {/* telas médias: a previsão vem embaixo da situação (a coluna própria só nas largas) */}
                            <div className={cx('2xl:hidden text-[11.5px] mt-0.5 whitespace-nowrap', atrasada ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-muted')}>{atrasada && <AlertCircle className="h-3 w-3 inline mr-0.5 -mt-0.5" />}{formatarPrevisao(o.previsao)}</div>
                          </td>
                          <td className={cx('whitespace-nowrap', !umaSituacao && 'hidden 2xl:table-cell', atrasada && 'text-rose-700 dark:text-rose-400 font-semibold')}>{atrasada && <AlertCircle className="h-3.5 w-3.5 inline mr-1" />}{formatarPrevisao(o.previsao)}</td>
                          <td className="text-right font-semibold tabular-nums whitespace-nowrap">{money(totalOS(o))}</td>
                          <td onClick={(e) => e.stopPropagation()} className="whitespace-nowrap">
                            {/* imprimem direto na impressora escolhida em Impressoras (sem perguntar nada) */}
                            <button className="btn-icon btn-ghost !h-8 !w-8" title="Imprimir OS" aria-label="Imprimir OS" onClick={() => imprimirOS(o, true)} data-imprimir-os><Printer className="h-4 w-4" /></button>
                            <button className="btn-icon btn-ghost !h-8 !w-8" title="Etiqueta" aria-label="Imprimir etiqueta" onClick={() => imprimirEtiquetaOS(o, true)} data-imprimir-etiqueta><Tag className="h-4 w-4" /></button>
                            {/* garantia = fim do atendimento: marca a OS como entregue e paga e imprime */}
                            <button className="btn-icon btn-ghost !h-8 !w-8" title="Imprimir garantia (marca como entregue e pago)" aria-label="Imprimir garantia" onClick={() => entregarEImprimirGarantia(o)} data-imprimir-garantia><ShieldCheck className="h-4 w-4" /></button>
                            <button className="btn-icon btn-ghost !h-8 !w-8 text-emerald-700 dark:text-emerald-400" title="WhatsApp" onClick={() => enviarWhatsOS(o, o.status === 'pronta' ? 'osPronta' : o.status === 'orcamento' ? 'osOrcamento' : 'osAberta')}><MessageCircle className="h-4 w-4" /></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <MaisItens restantes={lim.restantes} onMais={lim.mais} />
              </div>
            )}
          </div>
        )}
      </AbasLaterais>
    </div>
  );
}

function Kanban({ ordens, nomeCli, onMove }: { ordens: OS[]; nomeCli: (id: string) => string; onMove: (id: string, s: StatusOS) => void }) {
  const nav = useNavigate();
  const [over, setOver] = useState<StatusOS | null>(null);
  // cada coluna mostra 12 cartões por vez (com milhares de OS o quadro abria travado)
  const [limite, setLimite] = useState<Record<string, number>>({});
  const cols = STATUS_FLUXO.filter((s) => s !== 'entregue');
  const porColuna = useMemo(() => {
    const m = new Map<StatusOS, OS[]>(cols.map((c) => [c, []]));
    for (const o of ordens) m.get(o.status)?.push(o);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordens]);
  return (
    <div className="flex gap-4 overflow-x-auto pb-4 -mx-2 px-2">
      {cols.map((col) => {
        const items = porColuna.get(col) || [];
        const max = limite[col] || 12;
        return (
          <div key={col} data-coluna={col}
            onDragOver={(e) => { e.preventDefault(); setOver(col); }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/os'); if (id) onMove(id, col); }}
            className={cx('w-[290px] shrink-0 rounded-2xl border bg-surface-2/60 flex flex-col max-h-[calc(100vh-17rem)] transition', over === col ? 'border-brand ring-4 ring-brand/10' : 'border-line')}>
            <div className="flex items-center gap-2 px-4 py-3 border-b border-line">
              <span className={cx('h-2.5 w-2.5 rounded-full', STATUS_OS[col].dot)} />
              <span className="font-bold text-sm flex-1">{STATUS_OS[col].label}</span>
              <span className="chip bg-surface border border-line">{items.length}</span>
            </div>
            <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
              {items.slice(0, max).map((o) => (
                <div key={o.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/os', o.id)} onClick={() => nav(`/os/${o.id}`)}
                  className="card p-3.5 cursor-grab active:cursor-grabbing hover:border-brand/50 transition">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-brand-ink">#{padNum(o.numero)}</span>
                    {o.prioridade === 'urgente' && <span className="chip bg-rose-500/10 text-rose-700 dark:text-rose-400 !py-0">Urgente</span>}
                  </div>
                  <div className="font-semibold text-sm mt-1.5">{o.aparelho.marca} {o.aparelho.modelo}</div>
                  <div className="text-xs text-muted truncate">{nomeCli(o.clienteId)}</div>
                  <div className="text-xs mt-2 line-clamp-2 text-ink/80">{o.defeito}</div>
                  <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-line/70 text-xs">
                    <span className={cx(osAtrasada(o) ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-muted')}>{formatarPrevisao(o.previsao)}</span>
                    <b className="tabular-nums">{money(totalOS(o))}</b>
                  </div>
                </div>
              ))}
              {items.length > max && <button type="button" className="btn-ghost btn-sm w-full" onClick={() => setLimite((l) => ({ ...l, [col]: max + 24 }))} data-mais-kanban>Mostrar mais {Math.min(24, items.length - max)} <span className="text-muted">(faltam {items.length - max})</span></button>}
              {!items.length && <div className="text-xs text-muted text-center py-6 border-2 border-dashed border-line rounded-xl">Arraste uma OS para cá</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
