import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, BellRing, Cake, Columns3, Download, Edit3, Megaphone, MessageCircle, NotebookPen, Phone, Plus, Receipt, Trash2, UserX, Users, Wrench, Check,
} from 'lucide-react';
import { useStore, totalOS } from '../lib/store';
import type { Cliente, EtapaFunil, Interacao } from '../lib/types';
import { ETAPAS_FUNIL, STATUS_OS } from '../lib/defaults';
import { dateBR, dateTimeBR, daysBetween, downloadFile, fillTemplate, maskCPFCNPJ, maskPhone, matches, money, nowISO, padNum, toCSV, todayISO, whatsappLink } from '../lib/format';
import { openExternal } from '../lib/bridge';
import { AbasLaterais, Avatar, Empty, Field, PageHeader, SearchBox, StatCard, Tabs, confirmDialog, cx, toast, useSecoes, MaisItens, useLimite, type AbaLateral } from '../components/ui';
import { ClienteModal } from '../components/ClientePicker';
import { enviarWhatsCliente } from '../lib/whatsapp';

export default function Clientes() {
  const { id } = useParams();
  return id ? <ClienteDetalhe id={id} /> : <ClientesLista />;
}

function useMetricas() {
  const { vendas, ordens } = useStore();
  return useMemo(() => {
    const m = new Map<string, { gasto: number; compras: number; os: number; ultima: string }>();
    const bump = (cid: string | undefined, valor: number, data: string, tipo: 'v' | 'o') => {
      if (!cid) return;
      const x = m.get(cid) || { gasto: 0, compras: 0, os: 0, ultima: '' };
      x.gasto += valor;
      if (tipo === 'v') x.compras++;
      else x.os++;
      if (data > x.ultima) x.ultima = data;
      m.set(cid, x);
    };
    for (const v of vendas) if (v.status === 'concluida') bump(v.clienteId, v.total, v.data, 'v');
    for (const o of ordens) bump(o.clienteId, o.status === 'entregue' ? totalOS(o) : 0, o.criadaEm, 'o');
    return m;
  }, [vendas, ordens]);
}

function ClientesLista() {
  const nav = useNavigate();
  const { clientes, settings, upsert } = useStore();
  const met = useMetricas();
  const [q, setQ] = useState('');
  const [novo, setNovo] = useState(false);
  const mes = todayISO().slice(5, 7);
  // listas das abas calculadas só quando os clientes mudam
  const { aniversariantes, inativos, leads } = useMemo(() => {
    const agora = nowISO();
    return {
      aniversariantes: clientes.filter((c) => c.nascimento && c.nascimento.slice(5, 7) === mes),
      inativos: clientes.filter((c) => {
        const u = met.get(c.id)?.ultima;
        return u && daysBetween(u, agora) > 120;
      }),
      leads: clientes.filter((c) => c.etapa === 'lead' || c.etapa === 'negociacao'),
    };
  }, [clientes, met, mes]);

  type AbaCli = 'lista' | 'leads' | 'aniversariantes' | 'inativos' | 'funil' | 'campanhas';
  const abas: AbaLateral<AbaCli>[] = [
    { id: 'lista', label: 'Todos os clientes', icon: Users, count: clientes.length, grupo: 'Clientes' },
    { id: 'leads', label: 'Leads em aberto', icon: Megaphone, count: leads.length, tom: 'atencao' },
    { id: 'aniversariantes', label: 'Aniversariantes do mês', icon: Cake, count: aniversariantes.length },
    { id: 'inativos', label: 'Inativos (+120 dias)', icon: UserX, count: inativos.length },
    { id: 'funil', label: 'Funil', icon: Columns3, desc: 'Arraste entre as etapas', grupo: 'Relacionamento' },
    { id: 'campanhas', label: 'Campanhas', icon: MessageCircle, desc: 'Mensagens no WhatsApp' },
  ];
  const sec = useSecoes<AbaCli>(abas.map((a) => a.id), 'lista');
  const aba = sec.atual;
  const base = aba === 'leads' ? leads : aba === 'aniversariantes' ? aniversariantes : aba === 'inativos' ? inativos : clientes;
  const lista = useMemo(() => base.filter((c) => !q || matches(q, c.nome, c.telefone, c.cpf, c.email, c.tags.join(' '), c.cidade)).sort((a, b) => a.nome.localeCompare(b.nome)), [base, q]);
  const ehLista = aba === 'lista' || aba === 'leads' || aba === 'aniversariantes' || aba === 'inativos';

  const exportar = () => {
    const rows: (string | number)[][] = [['Nome', 'Telefone', 'CPF', 'E-mail', 'Cidade', 'Etapa', 'Origem', 'Tags', 'Total gasto', 'Compras', 'OS']];
    for (const c of lista) {
      const m = met.get(c.id);
      rows.push([c.nome, c.telefone, c.cpf, c.email, c.cidade, ETAPAS_FUNIL[c.etapa].label, c.origem, c.tags.join(', '), m?.gasto || 0, m?.compras || 0, m?.os || 0]);
    }
    downloadFile('clientes.csv', toCSV(rows), 'text/csv');
  };

  const lim = useLimite(lista, 100, aba);
  return (
    <div>
      <PageHeader title="Clientes & CRM" subtitle="Relacionamento, funil de vendas, lembretes e campanhas pelo WhatsApp" icon={Users}
        actions={<>
          <button className="btn-outline" onClick={exportar}><Download className="h-4 w-4" /> CSV</button>
          <button className="btn-primary" onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Novo cliente</button>
        </>} />

      <AbasLaterais titulo="Clientes" abas={abas} atual={aba} onChange={sec.ir} direcao={sec.direcao}>
      {ehLista && (
        <>
          <div className="card p-3"><SearchBox value={q} onChange={setQ} placeholder="Buscar por nome, telefone, CPF, e-mail, tag ou cidade" /></div>
          <div className="card overflow-hidden">
            {lista.length === 0 ? <Empty icon={Users} title={aba === 'lista' ? 'Nenhum cliente' : 'Nenhum cliente nesta lista'} action={aba === 'lista' && <button className="btn-primary" onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Cadastrar</button>} /> : (
              <div className="overflow-auto max-h-[calc(100vh-17rem)]" data-lista-rolavel>
              <table className="table">
                <thead className="sticky top-0 z-[1] bg-surface"><tr><th>Cliente</th><th>Contato</th><th className="hidden 2xl:table-cell">Etapa</th><th className="hidden min-[1600px]:table-cell">Tags</th><th className="text-right">Total gasto</th><th className="text-center hidden 2xl:table-cell">Compras / OS</th><th className="hidden min-[1600px]:table-cell">Último contato</th><th /></tr></thead>
                <tbody>
                  {lim.visiveis.map((c) => {
                    const m = met.get(c.id);
                    return (
                      <tr key={c.id} className="cursor-pointer" onClick={() => nav(`/clientes/${c.id}`)}>
                        <td><div className="flex items-center gap-3"><Avatar name={c.nome} /><div><div className="font-semibold">{c.nome}</div><div className="text-xs text-muted">{aba === 'aniversariantes' ? `Aniversário ${dateBR(c.nascimento).slice(0, 5)}` : c.cidade || c.origem}</div>
                          {/* colunas que só cabem em telas largas aparecem aqui embaixo (é um <p>: o nome e a cidade continuam
                              sendo os únicos <div> irmãos — o "Ajustar a tela" reconhece o nome como item da linha) */}
                          <p className="text-xs text-muted flex flex-wrap items-center gap-x-2 min-[1600px]:hidden">
                            <span className="inline-flex items-center gap-1 2xl:hidden"><span className={cx('h-2 w-2 rounded-full', ETAPAS_FUNIL[c.etapa].cor)} />{ETAPAS_FUNIL[c.etapa].label}</span>
                            <span className="2xl:hidden">{m?.compras || 0} compras / {m?.os || 0} OS</span>
                            {c.tags.length > 0 && <span className="text-brand-ink">{c.tags.slice(0, 3).join(', ')}</span>}
                            {m?.ultima && <span>último contato {dateBR(m.ultima)}</span>}
                          </p></div></div></td>
                        <td className="text-sm"><div>{maskPhone(c.telefone)}</div><div className="text-xs text-muted">{c.email}</div></td>
                        <td className="hidden 2xl:table-cell"><span className="chip bg-surface-2 border border-line whitespace-nowrap"><span className={cx('h-2 w-2 rounded-full', ETAPAS_FUNIL[c.etapa].cor)} />{ETAPAS_FUNIL[c.etapa].label}</span></td>
                        <td className="hidden min-[1600px]:table-cell"><div className="flex flex-wrap gap-1">{c.tags.slice(0, 3).map((t) => <span key={t} className="chip bg-brand/10 text-brand-ink">{t}</span>)}</div></td>
                        <td className="text-right font-semibold tabular-nums whitespace-nowrap">{money(m?.gasto || 0)}</td>
                        <td className="text-center text-muted hidden 2xl:table-cell">{m?.compras || 0} / {m?.os || 0}</td>
                        <td className="text-muted text-xs hidden min-[1600px]:table-cell">{dateBR(m?.ultima)}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          {c.telefone && <button className="btn-icon btn-ghost !h-8 !w-8 text-emerald-700 dark:text-emerald-400" title="WhatsApp" aria-label={`WhatsApp de ${c.nome}`} onClick={() => openExternal(whatsappLink(c.telefone, `Olá ${c.nome.split(' ')[0]}! Aqui é da ${settings.loja.nome}.`))}><MessageCircle className="h-4 w-4" /></button>}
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
        </>
      )}

      {aba === 'funil' && <Funil clientes={clientes} onMove={(c, etapa) => upsert('clientes', { ...c, etapa })} />}

      {aba === 'campanhas' && (
        <div className="grid xl:grid-cols-2 gap-5">
          <Campanha titulo="Aniversariantes do mês" icon={Cake} clientes={aniversariantes} extra={(c) => dateBR(c.nascimento).slice(0, 5)} tipo="aniversario" />
          <Campanha titulo="Clientes inativos há mais de 120 dias" icon={UserX} clientes={inativos} extra={(c) => `última: ${dateBR(met.get(c.id)?.ultima)}`} tipo="posVenda" />
        </div>
      )}
      </AbasLaterais>

      {novo && <ClienteModal open onClose={() => setNovo(false)} />}
    </div>
  );
}

function Campanha({ titulo, icon: Icon, clientes, extra, tipo }: { titulo: string; icon: typeof Cake; clientes: Cliente[]; extra: (c: Cliente) => string; tipo: 'aniversario' | 'posVenda' }) {
  const [feitos, setFeitos] = useState<string[]>([]);
  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-line flex items-center gap-2 font-bold"><Icon className="h-4 w-4 text-brand-ink" /> {titulo}<span className="chip bg-brand/10 text-brand-ink ml-auto">{clientes.length}</span></div>
      <div className="divide-y divide-line/70 max-h-[calc(100vh-17rem)] overflow-y-auto">
        {clientes.length === 0 && <p className="p-8 text-center text-sm text-muted">Nenhum cliente nesta lista.</p>}
        {clientes.map((c) => (
          <div key={c.id} className="flex items-center gap-3 px-5 py-3">
            <Avatar name={c.nome} />
            <div className="flex-1 min-w-0"><div className="font-semibold text-sm truncate">{c.nome}</div><div className="text-xs text-muted">{extra(c)} • {maskPhone(c.telefone)}</div></div>
            <button className={cx('btn-sm btn', feitos.includes(c.id) ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-emerald-700 text-white hover:bg-emerald-800')} onClick={() => { enviarWhatsCliente(c.id, tipo); setFeitos([...feitos, c.id]); }}>
              {feitos.includes(c.id) ? <><Check className="h-3.5 w-3.5" /> Enviado</> : <><MessageCircle className="h-3.5 w-3.5" /> Enviar</>}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Funil({ clientes, onMove }: { clientes: Cliente[]; onMove: (c: Cliente, e: EtapaFunil) => void }) {
  const nav = useNavigate();
  const [over, setOver] = useState<string | null>(null);
  // cada etapa mostra 12 clientes por vez (com milhares de clientes o funil abria travado)
  const [limite, setLimite] = useState<Record<string, number>>({});
  const porEtapa = useMemo(() => {
    const m = new Map<EtapaFunil, Cliente[]>();
    for (const c of clientes) {
      const lista = m.get(c.etapa);
      if (lista) lista.push(c);
      else m.set(c.etapa, [c]);
    }
    return m;
  }, [clientes]);
  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {(Object.keys(ETAPAS_FUNIL) as EtapaFunil[]).map((e) => {
        const items = porEtapa.get(e) || [];
        const max = limite[e] || 12;
        return (
          <div key={e} data-etapa={e} onDragOver={(ev) => { ev.preventDefault(); setOver(e); }} onDragLeave={() => setOver(null)}
            onDrop={(ev) => { ev.preventDefault(); setOver(null); const c = clientes.find((x) => x.id === ev.dataTransfer.getData('text/cli')); if (c) onMove(c, e); }}
            className={cx('w-[260px] shrink-0 rounded-2xl border bg-surface-2/60 max-h-[calc(100vh-14rem)] flex flex-col', over === e ? 'border-brand ring-4 ring-brand/10' : 'border-line')}>
            <div className="px-4 py-3 border-b border-line flex items-center gap-2"><span className={cx('h-2.5 w-2.5 rounded-full', ETAPAS_FUNIL[e].cor)} /><b className="text-sm flex-1">{ETAPAS_FUNIL[e].label}</b><span className="chip bg-surface border border-line">{items.length}</span></div>
            <div className="p-2.5 space-y-2 overflow-y-auto">
              {items.slice(0, max).map((c) => (
                <div key={c.id} draggable onDragStart={(ev) => ev.dataTransfer.setData('text/cli', c.id)} onClick={() => nav(`/clientes/${c.id}`)} className="card p-3 cursor-grab flex items-center gap-2.5 hover:border-brand/50">
                  <Avatar name={c.nome} className="h-8 w-8" />
                  <div className="min-w-0"><div className="text-sm font-semibold truncate">{c.nome}</div><div className="text-xs text-muted">{maskPhone(c.telefone)}</div></div>
                </div>
              ))}
              {items.length > max && <button type="button" className="btn-ghost btn-sm w-full" onClick={() => setLimite((l) => ({ ...l, [e]: max + 24 }))} data-mais-funil>Mostrar mais {Math.min(24, items.length - max)} <span className="text-muted">(faltam {items.length - max})</span></button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ClienteDetalhe({ id }: { id: string }) {
  const nav = useNavigate();
  const st = useStore();
  const c = st.clientes.find((x) => x.id === id);
  const met = useMetricas().get(id);
  const [edit, setEdit] = useState(false);
  const [nota, setNota] = useState<{ tipo: Interacao['tipo']; texto: string; lembreteEm: string }>({ tipo: 'nota', texto: '', lembreteEm: '' });
  // ficha dividida em seções: histórico (padrão), compras, ordens de serviço e dados cadastrais
  const sec = useSecoes<'historico' | 'compras' | 'ordens' | 'dados'>(['historico', 'compras', 'ordens', 'dados'], 'historico');
  if (!c) return <Empty icon={Users} title="Cliente não encontrado" action={<button className="btn-primary" onClick={() => nav('/clientes')}>Voltar</button>} />;

  const vendas = st.vendas.filter((v) => v.clienteId === id);
  const ordens = st.ordens.filter((o) => o.clienteId === id);
  type Ev = { data: string; tipo: string; titulo: string; sub: string; link?: string; icon: typeof Receipt; cor: string; inter?: Interacao };
  const timeline: Ev[] = [
    ...vendas.map((v) => ({ data: v.data, tipo: 'venda', titulo: `Compra nº ${padNum(v.numero)} — ${money(v.total)}`, sub: v.itens.map((i) => i.descricao).join(', '), icon: Receipt, cor: 'bg-emerald-500' })),
    ...ordens.map((o) => ({ data: o.criadaEm, tipo: 'os', titulo: `OS ${padNum(o.numero)} — ${o.aparelho.marca} ${o.aparelho.modelo}`, sub: `${STATUS_OS[o.status].label} • ${o.defeito}`, link: `/os/${o.id}`, icon: Wrench, cor: 'bg-violet-500' })),
    ...(c.interacoes || []).map((i) => ({ data: i.data, tipo: i.tipo, titulo: i.tipo === 'lembrete' ? `Lembrete para ${dateBR(i.lembreteEm)}` : i.tipo === 'whatsapp' ? 'Mensagem no WhatsApp' : i.tipo === 'ligacao' ? 'Ligação' : i.tipo === 'visita' ? 'Visita à loja' : 'Anotação', sub: i.texto, icon: i.tipo === 'lembrete' ? BellRing : i.tipo === 'whatsapp' ? MessageCircle : i.tipo === 'ligacao' ? Phone : NotebookPen, cor: i.tipo === 'lembrete' ? 'bg-amber-500' : 'bg-sky-500', inter: i })),
  ].sort((a, b) => b.data.localeCompare(a.data));

  const addNota = () => {
    if (!nota.texto.trim()) return;
    st.addInteracao(c.id, { tipo: nota.tipo, texto: nota.texto.trim(), lembreteEm: nota.tipo === 'lembrete' ? nota.lembreteEm || todayISO() : undefined });
    setNota({ tipo: 'nota', texto: '', lembreteEm: '' });
    toast.success('Registrado no histórico.');
  };

  const concluir = (i: Interacao) => st.upsert('clientes', { ...c, interacoes: c.interacoes.map((x) => (x.id === i.id ? { ...x, concluido: true } : x)) });

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button className="btn-icon btn-ghost" onClick={() => nav('/clientes')}><ArrowLeft className="h-5 w-5" /></button>
        <Avatar name={c.nome} className="h-14 w-14 text-lg" />
        <div className="flex-1">
          <h1 className="text-2xl font-extrabold">{c.nome}</h1>
          <p className="text-sm text-muted">{maskPhone(c.telefone)} {c.cpf && `• ${maskCPFCNPJ(c.cpf)}`} {c.email && `• ${c.email}`}</p>
        </div>
        <select className="input !w-48" value={c.etapa} onChange={(e) => st.upsert('clientes', { ...c, etapa: e.target.value as EtapaFunil })}>
          {(Object.keys(ETAPAS_FUNIL) as EtapaFunil[]).map((e) => <option key={e} value={e}>{ETAPAS_FUNIL[e].label}</option>)}
        </select>
        {c.telefone && <button className="btn-success" onClick={() => openExternal(whatsappLink(c.telefone, fillTemplate('Olá {c}!', { c: c.nome.split(' ')[0] })))}><MessageCircle className="h-4 w-4" /> WhatsApp</button>}
        <button className="btn-outline" onClick={() => setEdit(true)}><Edit3 className="h-4 w-4" /> Editar</button>
        <button className="btn-icon btn-ghost text-rose-700 dark:text-rose-400" title="Excluir" onClick={async () => {
          if (vendas.length || ordens.length) return toast.error('Cliente possui vendas ou OS vinculadas e não pode ser excluído.');
          if (await confirmDialog({ title: 'Excluir cliente?', danger: true, confirm: 'Excluir' })) { st.remove('clientes', c.id); nav('/clientes'); }
        }}><Trash2 className="h-4 w-4" /></button>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Total gasto" value={met?.gasto || 0} format={money} icon={Receipt} tone="emerald" />
        <StatCard label="Compras" value={met?.compras || 0} icon={Receipt} />
        <StatCard label="Ordens de serviço" value={met?.os || 0} icon={Wrench} tone="violet" />
        <StatCard label="Cliente desde" value={dateBR(c.criadoEm)} icon={Users} tone="sky" />
      </div>

      <AbasLaterais titulo="Ficha do cliente" abas={[
        { id: 'historico', label: 'Histórico', icon: NotebookPen, count: timeline.length },
        { id: 'compras', label: 'Compras', icon: Receipt, count: vendas.length },
        { id: 'ordens', label: 'Ordens de serviço', icon: Wrench, count: ordens.length },
        { id: 'dados', label: 'Dados do cliente', icon: Users },
      ]} atual={sec.atual} onChange={sec.ir} direcao={sec.direcao}>
        {sec.atual === 'historico' && (
        <div className="card">
          <div className="p-5 border-b border-line">
            <div className="flex gap-2 mb-3">
              <Tabs value={nota.tipo} onChange={(v) => setNota({ ...nota, tipo: v })} tabs={[{ id: 'nota', label: 'Anotação', icon: NotebookPen }, { id: 'ligacao', label: 'Ligação', icon: Phone }, { id: 'visita', label: 'Visita', icon: Users }, { id: 'lembrete', label: 'Lembrete', icon: BellRing }]} />
            </div>
            <div className="flex gap-2">
              <input className="input flex-1" value={nota.texto} onChange={(e) => setNota({ ...nota, texto: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addNota()} placeholder={nota.tipo === 'lembrete' ? 'Ex.: oferecer iPhone 15 quando chegar' : 'Registrar interação com o cliente...'} />
              {nota.tipo === 'lembrete' && <input type="date" className="input !w-44" value={nota.lembreteEm} onChange={(e) => setNota({ ...nota, lembreteEm: e.target.value })} />}
              <button className="btn-primary" onClick={addNota}><Plus className="h-4 w-4" /> Registrar</button>
            </div>
          </div>
          <div className="p-5">
            {timeline.length === 0 && <p className="text-sm text-muted text-center py-8">Nenhum histórico ainda.</p>}
            <ol className="relative border-l-2 border-line ml-4 space-y-5">
              {timeline.map((e, i) => (
                <li key={i} className="ml-6">
                  <span className={cx('absolute -left-[13px] h-6 w-6 rounded-full grid place-items-center text-white ring-4 ring-surface', e.cor)}><e.icon className="h-3 w-3" /></span>
                  <div className={cx('flex items-start gap-2', e.link && 'cursor-pointer')} onClick={() => e.link && nav(e.link)}>
                    <div className="flex-1">
                      <div className={cx('text-sm font-semibold', e.inter?.concluido && 'line-through text-muted')}>{e.titulo}</div>
                      <div className="text-sm text-muted">{e.sub}</div>
                      <div className="text-xs text-muted mt-0.5">{dateTimeBR(e.data)}</div>
                    </div>
                    {e.inter?.tipo === 'lembrete' && !e.inter.concluido && <button className="btn-sm btn-outline" onClick={() => concluir(e.inter!)}><Check className="h-3.5 w-3.5" /> Concluir</button>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
        )}
        {sec.atual === 'compras' && (
          <div className="card overflow-hidden">
            {vendas.length === 0 ? <Empty icon={Receipt} title="Nenhuma compra ainda" action={<button className="btn-primary" onClick={() => nav('/pdv')}>Nova venda</button>} /> : (
              <div className="overflow-x-auto"><table className="table">
                <thead><tr><th>Nº</th><th>Data</th><th>Itens</th><th className="text-right">Total</th></tr></thead>
                <tbody>{[...vendas].sort((a, b) => b.data.localeCompare(a.data)).map((v) => (
                  <tr key={v.id}><td className="font-mono font-bold text-brand-ink">{padNum(v.numero)}</td><td className="text-muted whitespace-nowrap">{dateTimeBR(v.data)}</td><td className="max-w-[420px] truncate">{v.itens.map((i) => `${i.qtd}x ${i.descricao}`).join(', ')}</td><td className="text-right font-semibold tabular-nums">{money(v.total)}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
        )}
        {sec.atual === 'ordens' && (
          <div className="card overflow-hidden">
            {ordens.length === 0 ? <Empty icon={Wrench} title="Nenhuma ordem de serviço" action={<button className="btn-primary" onClick={() => nav('/os/nova')}>Nova OS</button>} /> : (
              <div className="overflow-x-auto"><table className="table">
                <thead><tr><th>OS</th><th>Aparelho</th><th>Status</th><th>Entrada</th><th className="text-right">Valor</th></tr></thead>
                <tbody>{[...ordens].sort((a, b) => b.criadaEm.localeCompare(a.criadaEm)).map((o) => (
                  <tr key={o.id} className="cursor-pointer" onClick={() => nav(`/os/${o.id}`)}><td className="font-mono font-bold text-brand-ink">{padNum(o.numero)}</td><td>{o.aparelho.marca} {o.aparelho.modelo}</td><td><span className={cx('chip', STATUS_OS[o.status].cor)}>{STATUS_OS[o.status].label}</span></td><td className="text-muted">{dateBR(o.criadaEm)}</td><td className="text-right font-semibold tabular-nums">{money(totalOS(o))}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
        )}
        {sec.atual === 'dados' && (
        <div className="card p-6 grid md:grid-cols-2 gap-x-8 gap-y-4 text-sm">
          <Field label="Endereço"><div>{c.endereco || '—'} {c.cidade && `— ${c.cidade}`}</div></Field>
          <Field label="Nascimento"><div>{dateBR(c.nascimento)}</div></Field>
          <Field label="Origem"><div>{c.origem || '—'}</div></Field>
          <Field label="Tags"><div className="flex flex-wrap gap-1">{c.tags.length ? c.tags.map((t) => <span key={t} className="chip bg-brand/10 text-brand-ink">{t}</span>) : '—'}</div></Field>
          <Field label="Observações"><div className="whitespace-pre-line">{c.observacoes || '—'}</div></Field>
          <div className="pt-2 grid grid-cols-2 gap-2">
            <button className="btn-outline btn-sm" onClick={() => nav('/os/nova')}><Wrench className="h-3.5 w-3.5" /> Nova OS</button>
            <button className="btn-outline btn-sm" onClick={() => nav('/pdv')}><Receipt className="h-3.5 w-3.5" /> Nova venda</button>
          </div>
        </div>
        )}
      </AbasLaterais>
      {edit && <ClienteModal open initial={c} onClose={() => setEdit(false)} />}
    </div>
  );
}
