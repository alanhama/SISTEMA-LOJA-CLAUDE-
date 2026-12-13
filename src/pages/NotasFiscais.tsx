import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Ban, CheckCircle2, FileCode2, FileText, HandCoins, Loader2, Printer, Receipt, RefreshCw, Settings2, AlertTriangle, Wrench } from 'lucide-react';
import { useStore, useUsuario } from '../lib/store';
import { dateTimeBR, diaLocal, matches, money, padNum, todayISO } from '../lib/format';
import { compraIn, fiscalApi, usuarioAcao, NOME_MODELO, STATUS_FISCAL, ATIVOS, useEstadoFiscal, type DocLeve, type DocumentoFiscal, type ModeloDoc, type StatusFiscal } from '../lib/fiscal';
import { imprimir } from '../print/engine';
import { imprimirTermoCompra } from '../print/acoes';
import { AvisoArquivoFiscal } from '../components/fiscal/ConfigFiscal';
import { AbasLaterais, Empty, MaisItens, Modal, PageHeader, SearchBox, StatCard, cx, toast, useLimite, useSecoes, type AbaLateral } from '../components/ui';

const ORIGEM: Record<string, string> = { venda: 'Venda', os: 'OS', compra: 'Compra de usado', devolucao: 'Devolução' };

export default function NotasFiscais() {
  const api = fiscalApi();
  const { estado, carregando, erro, recarregar: recarregarEstado } = useEstadoFiscal();
  const [docs, setDocs] = useState<DocLeve[]>([]);
  const [q, setQ] = useState('');
  const [ver, setVer] = useState<DocLeve | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const empresaId = estado?.atual?.empresa.id;

  const recarregar = async () => {
    if (!api) return;
    const r = await api.documentos(undefined, { limite: 2000 });
    if (r.ok) setDocs(r.dados);
  };
  useEffect(() => {
    recarregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId]);

  // situações e tipos de nota à esquerda (com a quantidade de cada um)
  type AbaNF = 'todas' | 'autorizadas' | 'aguardando' | 'problema' | 'canceladas' | ModeloDoc | 'compras';
  const filtros: Record<Exclude<AbaNF, 'compras'>, (d: DocLeve) => boolean> = {
    todas: () => true,
    autorizadas: (d) => d.status === 'autorizado',
    aguardando: (d) => d.status === 'processando' || d.status === 'verificando',
    problema: (d) => d.status === 'rejeitado' || d.status === 'erro',
    canceladas: (d) => d.status === 'cancelado',
    nfce: (d) => d.modelo === 'nfce',
    nfe: (d) => d.modelo === 'nfe',
    nfse: (d) => d.modelo === 'nfse',
  };
  const n = (a: Exclude<AbaNF, 'compras'>) => docs.filter(filtros[a]).length;
  const abas: AbaLateral<AbaNF>[] = [
    { id: 'todas', label: 'Todas as notas', icon: FileText, count: docs.length, grupo: 'Situação' },
    { id: 'autorizadas', label: 'Autorizadas', icon: CheckCircle2, count: n('autorizadas') },
    { id: 'aguardando', label: 'Aguardando resposta', icon: RefreshCw, count: n('aguardando'), tom: 'atencao' },
    { id: 'problema', label: 'Com problema', icon: AlertTriangle, count: n('problema'), tom: 'perigo' },
    { id: 'canceladas', label: 'Canceladas', icon: Ban, count: n('canceladas') },
    { id: 'nfce', label: 'NFC-e (cupom)', icon: Receipt, count: n('nfce'), grupo: 'Por tipo' },
    { id: 'nfe', label: 'NF-e', icon: FileText, count: n('nfe') },
    { id: 'nfse', label: 'NFS-e (serviço)', icon: Wrench, count: n('nfse') },
    { id: 'compras', label: 'Compras de usados', icon: HandCoins, grupo: 'Entradas' },
  ];
  const sec = useSecoes<AbaNF>(abas.map((a) => a.id), 'todas');
  const aba = sec.atual;
  const lista = useMemo(
    () => (aba === 'compras' ? [] : docs.filter((d) => filtros[aba](d) && matches(q, d.numero, d.chave, d.destinatario?.nome, d.destinatario?.documento, String(d.origem.numero), NOME_MODELO[d.modelo]))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docs, q, aba],
  );
  const lim = useLimite(lista, 100, aba);
  const mes = todayISO().slice(0, 7);
  // os números seguem o ambiente em uso: em teste mostra as notas de teste (sem valor fiscal)
  const ambiente = estado?.atual?.empresa.ambiente || 'homologacao';
  const doMes = docs.filter((d) => d.status === 'autorizado' && d.ambiente === ambiente && diaLocal(d.autorizadoEm || d.criadoEm).startsWith(mes));
  const pendentes = docs.filter((d) => d.status === 'verificando' || d.status === 'processando');
  const comProblema = docs.filter((d) => d.status === 'rejeitado' || d.status === 'erro');
  const teste = ambiente === 'homologacao';

  if (!api)
    return (
      <div>
        <PageHeader title="Notas fiscais" icon={FileText} subtitle="NFC-e, NF-e e NFS-e da loja" />
        <div className="card"><Empty icon={FileText} title="Disponível no aplicativo instalado" text="A emissão de notas usa o cofre de credenciais do computador da loja. Abra o CellTech Pro instalado para emitir e consultar notas." /></div>
      </div>
    );
  if (erro)
    return (
      <div>
        <PageHeader title="Notas fiscais" icon={FileText} subtitle="NFC-e, NF-e e NFS-e da loja" />
        <AvisoArquivoFiscal erro={erro} onRestaurado={() => { recarregarEstado(); recarregar(); }} />
      </div>
    );
  if (carregando) return <div className="card p-8 grid place-items-center"><Loader2 className="h-5 w-5 animate-spin text-muted" /></div>;
  if (!estado?.atual)
    return (
      <div>
        <PageHeader title="Notas fiscais" icon={FileText} subtitle="NFC-e, NF-e e NFS-e da loja" />
        <div className="card"><Empty icon={FileText} title="Notas fiscais ainda não configuradas" text="Em poucos minutos o app guia o cadastro: CNPJ, emissor, certificado, contador e nota de teste." action={<Link className="btn-primary" to="/configuracoes?aba=fiscal"><Settings2 className="h-4 w-4" /> Configurar agora</Link>} /></div>
      </div>
    );

  const consultarPendentes = async () => {
    setAtualizando(true);
    for (const d of pendentes) await api.consultar(estado.atual!.empresa.id, d.id);
    setAtualizando(false);
    recarregar();
  };

  return (
    <div>
      <PageHeader title="Notas fiscais" icon={FileText} subtitle={`${estado.atual.empresa.nomeFantasia || estado.atual.empresa.razaoSocial} — ${estado.atual.empresa.ambiente === 'producao' ? 'produção' : 'modo de teste (homologação)'}`}
        actions={<Link className="btn-outline" to="/configuracoes?aba=fiscal"><Settings2 className="h-4 w-4" /> Configurar</Link>} />

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard label={teste ? 'Autorizadas no mês (teste)' : 'Autorizadas no mês'} value={doMes.length} icon={CheckCircle2} tone="emerald" hint={teste ? 'Sem valor fiscal' : undefined} />
        <StatCard label={teste ? 'Valor no mês (teste)' : 'Valor no mês'} value={money(doMes.reduce((t, d) => t + d.valorTotal, 0))} icon={FileText} tone="sky" />
        <StatCard label="Aguardando resposta" value={pendentes.length} icon={RefreshCw} tone="amber" onClick={pendentes.length ? consultarPendentes : undefined} hint={pendentes.length ? 'Clique para consultar agora' : undefined} />
        <StatCard label="Com problema" value={comProblema.length} icon={AlertTriangle} tone="rose" onClick={() => sec.ir('problema')} hint={comProblema.length ? 'Rejeitadas ou não enviadas — clique para ver' : undefined} />
      </div>

      <AbasLaterais titulo="Notas fiscais" abas={abas} atual={aba} onChange={sec.ir} direcao={sec.direcao}>
      {aba === 'compras' ? (
        <ComprasUsados />
      ) : (
        <>
          <div className="card p-3 flex flex-wrap gap-3 items-center">
            <SearchBox value={q} onChange={setQ} placeholder="Buscar por número, chave, cliente, CPF/CNPJ" className="flex-1 min-w-[220px]" />
            {aba === 'aguardando' && pendentes.length > 0 && <button className="btn-outline" onClick={consultarPendentes} disabled={atualizando}>{atualizando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Consultar agora</button>}
            {atualizando && aba !== 'aguardando' && <Loader2 className="h-4 w-4 animate-spin text-muted" />}
          </div>
          <div className="card overflow-hidden">
            {!lista.length ? (
              <Empty icon={FileText} title="Nenhuma nota aqui" text="As notas emitidas nas vendas, OS e compras de usados aparecem nesta lista." />
            ) : (
              <div className="overflow-auto max-h-[calc(100vh-24rem)] min-h-[240px]" data-lista-rolavel>
                <table className="table" data-tabela-notas>
                  <thead className="sticky top-0 z-[1] bg-surface"><tr><th>Nota</th><th>Data</th><th className="hidden 2xl:table-cell">Origem</th><th>Cliente</th><th>Situação</th><th className="text-right">Valor</th></tr></thead>
                  <tbody>
                    {lim.visiveis.map((d) => (
                      <tr key={d.id} className="cursor-pointer" onClick={() => setVer(d)}>
                        <td className="whitespace-nowrap"><b>{NOME_MODELO[d.modelo]}</b> {d.numero ? `nº ${d.numero}` : <span className="text-muted">sem número</span>}{d.ambiente === 'homologacao' && <span className="chip text-[10.5px] ml-1.5">teste</span>}</td>
                        <td className="whitespace-nowrap text-muted">{dateTimeBR(d.autorizadoEm || d.criadoEm)}</td>
                        <td className="whitespace-nowrap hidden 2xl:table-cell">{ORIGEM[d.origem.tipo]} {d.origem.numero ? padNum(d.origem.numero) : ''}</td>
                        <td className="max-w-[200px]"><div className="truncate">{d.destinatario?.nome || 'Consumidor'}</div><div className="text-xs text-muted 2xl:hidden">{ORIGEM[d.origem.tipo]} {d.origem.numero ? padNum(d.origem.numero) : ''}</div></td>
                        <td><span className={cx('chip text-[11px]', STATUS_FISCAL[d.status].cor)}>{STATUS_FISCAL[d.status].label}</span></td>
                        <td className="text-right tabular-nums font-semibold">{money(d.valorTotal)}</td>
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
      {ver && <DetalheNota empresaId={estado.atual.empresa.id} doc={ver} onClose={() => { setVer(null); recarregar(); }} />}
    </div>
  );
}

function DetalheNota({ empresaId, doc, onClose }: { empresaId: string; doc: DocLeve; onClose: () => void }) {
  const api = fiscalApi()!;
  const u = usuarioAcao(useUsuario());
  const navigate = useNavigate();
  const [completo, setCompleto] = useState<DocumentoFiscal | null>(null);
  const [d, setD] = useState(doc);
  useEffect(() => {
    api.documento(empresaId, d.id).then((r) => r.ok && setCompleto(r.dados));
  }, [api, empresaId, d.id, d.status]);
  const imprimirDoc = async () => {
    const r = await api.arquivo(empresaId, d.id, 'pdf', 'html', u);
    if (!r.ok) return toast.error(r.erro);
    if (r.dados.html) {
      const html = r.dados.html;
      imprimir('cupom', `${NOME_MODELO[d.modelo]} nº ${d.numero || ''}`, async () => html, ['termica']);
    } else await api.arquivo(empresaId, d.id, 'pdf', 'abrir', u);
  };
  const temArquivo = d.status === 'autorizado' || d.status === 'cancelado';
  return (
    <Modal open onClose={onClose} title={`${NOME_MODELO[d.modelo as ModeloDoc]}${d.numero ? ` nº ${d.numero}` : ''}`} subtitle={STATUS_FISCAL[d.status as StatusFiscal].label + (d.ambiente === 'homologacao' ? ' — teste, sem valor fiscal' : '')} icon={FileText} size="lg"
      footer={<>
        {(d.origem.tipo === 'venda' || d.origem.tipo === 'os') && <button className="btn-ghost mr-auto" onClick={() => navigate(d.origem.tipo === 'os' ? `/os/${d.origem.id}` : '/vendas')}>Abrir {ORIGEM[d.origem.tipo].toLowerCase()}</button>}
        {(d.status === 'processando' || d.status === 'verificando') && <button className="btn-primary" onClick={async () => { const r = await api.consultar(empresaId, d.id); if (r.ok) setD(r.dados); else toast.error(r.erro); }}><RefreshCw className="h-4 w-4" /> Consultar</button>}
        {temArquivo && <button className="btn-outline" onClick={() => api.arquivo(empresaId, d.id, d.status === 'cancelado' ? 'xmlCancelamento' : 'xml', 'salvar', u)}><FileCode2 className="h-4 w-4" /> XML</button>}
        {temArquivo && <button className="btn-primary" onClick={imprimirDoc}><Printer className="h-4 w-4" /> Reimprimir</button>}
      </>}>
      <div className="grid sm:grid-cols-2 gap-3 text-sm">
        <div><span className="label">Cliente</span>{d.destinatario?.nome || 'Consumidor'}{d.destinatario?.documento ? ` — ${d.destinatario.documento}` : ''}</div>
        <div><span className="label">Valor</span><b>{money(d.valorTotal)}</b></div>
        {d.chave && <div className="sm:col-span-2"><span className="label">Chave de acesso</span><span className="font-mono text-[12.5px] break-all">{d.chave.replace(/(\d{4})/g, '$1 ').trim()}</span></div>}
        {d.protocolo && <div><span className="label">Protocolo</span>{d.protocolo}</div>}
        {d.codigoVerificacao && <div><span className="label">Código de verificação</span>{d.codigoVerificacao}</div>}
        <div><span className="label">Referência no emissor</span><span className="font-mono text-[12px]">{d.ref}</span></div>
        <div><span className="label">Emitida por</span>{d.usuario}</div>
      </div>
      {d.mensagem && d.status !== 'autorizado' && <p className="mt-3 rounded-xl border border-line p-3 text-[13px]">{d.mensagem}</p>}
      <div className="mt-4">
        <span className="label">Itens</span>
        <ul className="text-[13px] divide-y divide-line/70">{d.itens.map((i, k) => <li key={k} className="py-1.5 flex justify-between gap-3"><span>{i.quantidade ? `${i.quantidade}x ` : ''}{i.descricao}</span><span className="tabular-nums">{money(i.valor)}</span></li>)}</ul>
      </div>
      <div className="mt-4">
        <span className="label">Histórico (nunca é apagado)</span>
        <ol className="text-[12.5px] space-y-1.5">
          {(completo?.eventos || d.eventos).map((ev, i) => (
            <li key={i} className="flex gap-3"><span className="text-muted tabular-nums shrink-0">{dateTimeBR(ev.em)}</span><span>{ev.descricao}</span></li>
          ))}
        </ol>
      </div>
    </Modal>
  );
}

function ComprasUsados() {
  const compras = useStore((s) => s.compras);
  const produtos = useStore((s) => s.produtos);
  const u = usuarioAcao(useUsuario());
  const [ocupado, setOcupado] = useState('');
  const [docs, setDocs] = useState<DocLeve[]>([]);
  const api = fiscalApi()!;
  const recarregar = () => api.documentos(undefined, { origemTipo: 'compra', limite: 2000 }).then((r) => r.ok && setDocs(r.dados));
  useEffect(() => {
    recarregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lim = useLimite(compras, 100);
  if (!compras.length) return <div className="card"><Empty icon={HandCoins} title="Nenhuma compra de usado" text="Registre em Estoque › Comprar usado. Cada compra gera o termo de procedência e, se a loja emite, a NF-e de entrada." /></div>;
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead><tr><th>Nº</th><th>Data</th><th>Vendedor</th><th>Aparelho</th><th className="text-right">Valor</th><th>Nota de entrada</th><th /></tr></thead>
        <tbody>
          {lim.visiveis.map((c) => {
            const doc = docs.find((d) => d.origem.id === c.id && ATIVOS.includes(d.status)) || docs.find((d) => d.origem.id === c.id);
            const p = produtos.find((x) => x.id === c.produtoId);
            return (
              <tr key={c.id}>
                <td className="font-mono font-bold text-brand-ink">{padNum(c.numero)}</td>
                <td className="text-muted whitespace-nowrap">{dateTimeBR(c.data)}</td>
                <td className="max-w-[180px] truncate">{c.vendedor.nome}</td>
                <td className="max-w-[220px] truncate">{c.descricao}</td>
                <td className="text-right tabular-nums">{money(c.valor)}</td>
                <td>{doc ? <span className={cx('chip text-[11px]', STATUS_FISCAL[doc.status].cor)}>{STATUS_FISCAL[doc.status].label}{doc.numero ? ` nº ${doc.numero}` : ''}</span> : <span className="text-muted text-[12.5px]">—</span>}</td>
                <td className="whitespace-nowrap">
                  <button className="btn-ghost btn-sm" onClick={() => imprimirTermoCompra(c)}><Printer className="h-3.5 w-3.5" /> Termo</button>
                  {(!doc || !ATIVOS.includes(doc.status)) && p && (
                    <button className="btn-outline btn-sm" disabled={!!ocupado} onClick={async () => {
                      setOcupado(c.id);
                      const pedido = { tipo: 'compra' as const, usuario: u, compra: compraIn(c, p) };
                      const prep = await api.preparar(pedido);
                      if (!prep.ok) toast.error(prep.erro);
                      else if (!prep.dados.nota) toast.error(prep.dados.pendencias.map((x) => x.mensagem).join(' '));
                      else {
                        const r = await api.emitir(pedido);
                        if (!r.ok) toast.error(r.erro);
                        else r.dados.status === 'autorizado' ? toast.success(`NF-e de entrada nº ${r.dados.numero} autorizada.`) : toast.error(r.dados.mensagem || 'Não autorizada.');
                      }
                      setOcupado('');
                      recarregar();
                    }}>{ocupado === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} Emitir NF-e de entrada</button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <MaisItens restantes={lim.restantes} onMais={lim.mais} />
    </div>
  );
}

