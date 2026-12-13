import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowUpFromLine, Boxes, Cpu, Download, Edit3, HandCoins, Headphones, History, Percent, Plus, ShoppingBasket, Smartphone, Tag, Truck, Trash2, Wrench } from 'lucide-react';
import { CompraUsadoModal } from '../components/fiscal/CompraUsado';
import { useStore, useUsuario } from '../lib/store';
import type { Categoria, Fornecedor, Produto, TipoMovimento } from '../lib/types';
import { dateTimeBR, downloadFile, maskPhone, matches, money, toCSV, uid } from '../lib/format';
import { nomeTipo, precoPorMargem, tiposDa } from '../lib/pecas';
import { ListaPedidos } from '../components/ListaPedidos';
import { AbasLaterais, Empty, Field, Modal, MoneyInput, PageHeader, SearchBox, confirmDialog, cx, toast, MaisItens, useLimite, useSecoes, type AbaLateral } from '../components/ui';
import { ProdutoModal } from '../components/ProdutoModal';
import { imprimirEtiquetaProduto } from '../print/acoes';

const MOV_LABEL: Record<TipoMovimento, string> = { entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste', venda: 'Venda', os: 'Usado em OS', troca: 'Recebido na troca', devolucao: 'Devolução', compra: 'Compra de usado' };

type AbaEst = 'todos' | Categoria | 'pedidos' | 'baixo' | 'zerado' | 'movimentos' | 'fornecedores' | 'resumo';

export default function Estoque() {
  const [params] = useSearchParams();
  const u = useUsuario()!;
  const st = useStore();
  const { produtos, movimentos, fornecedores, pedidos } = st;
  const [q, setQ] = useState(params.get('q') || '');
  const [edit, setEdit] = useState<Produto | null | 'novo'>(null);
  const [mov, setMov] = useState<{ p: Produto; tipo: 'entrada' | 'saida' } | null>(null);
  const [forn, setForn] = useState<Fornecedor | null>(null);
  const [compra, setCompra] = useState(false);
  // situação do estoque combinada com a categoria (ex.: peças sem estoque, para o pedido ao fornecedor)
  // estoque baixo / sem estoque viraram um filtro dentro de cada aba (o alerta do sino abre "Peças" já filtrado)
  const [situacao, setSituacao] = useState<'' | 'com' | 'baixo' | 'zerado'>(params.get('filtro') === 'baixo' ? 'baixo' : params.get('filtro') === 'zerado' ? 'zerado' : '');
  const [margemAberta, setMargemAberta] = useState(false);
  const gestor = u.role === 'admin' || u.role === 'gerente';

  const ehBaixo = (p: Produto) => p.ativo && p.estoqueMin > 0 && p.estoque <= p.estoqueMin;
  const ehZerado = (p: Produto) => p.categoria !== 'servico' && p.estoque <= 0;
  // quantidade de cada aba numa passada só
  const conta = useMemo(() => {
    const c: Record<string, number> = { baixo: 0, zerado: 0 };
    for (const p of produtos) {
      c[p.categoria] = (c[p.categoria] || 0) + 1;
      if (ehBaixo(p)) c.baixo++;
      if (ehZerado(p)) c.zerado++;
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produtos]);
  const daCat = (c: Categoria) => conta[c] || 0;
  const nomeProduto = useMemo(() => new Map(produtos.map((p) => [p.id, p.nome])), [produtos]);
  const aPedir = pedidos.filter((p) => p.status !== 'recebido').length;
  const abas: AbaLateral<AbaEst>[] = [
    { id: 'peca', label: 'Peças', icon: Cpu, count: daCat('peca'), desc: 'Telas, baterias, conectores…', grupo: 'Produtos' },
    { id: 'acessorio', label: 'Acessórios', icon: Headphones, count: daCat('acessorio'), desc: 'Películas, capinhas, carregadores…' },
    { id: 'aparelho', label: 'Aparelhos', icon: Smartphone, count: daCat('aparelho') },
    { id: 'servico', label: 'Serviços', icon: Wrench, count: daCat('servico') },
    { id: 'pedidos', label: 'Lista de pedidos', icon: ShoppingBasket, count: aPedir, tom: 'atencao', desc: 'O que falta comprar', grupo: 'Compras' },
    { id: 'fornecedores', label: 'Fornecedores', icon: Truck, count: fornecedores.length },
    { id: 'movimentos', label: 'Movimentações', icon: History },
  ];
  const sec = useSecoes<AbaEst>(abas.map((a) => a.id), 'peca');
  const aba = sec.atual;
  // peças e acessórios: filtro por tipo (telas, baterias, películas…)
  const [tipo, setTipo] = useState('');
  const tiposAba = aba === 'peca' || aba === 'acessorio' ? tiposDa(aba) : [];
  const tipoAtivo = tiposAba.some((t) => t.id === tipo) ? tipo : '';
  const porTipo = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of produtos) if (p.tipoPeca) m[p.tipoPeca] = (m[p.tipoPeca] || 0) + 1;
    return m;
  }, [produtos]);
  const ehLista = aba === 'todos' || aba === 'baixo' || aba === 'zerado' || ['aparelho', 'acessorio', 'peca', 'servico'].includes(aba);
  const comSituacao = ehLista && aba !== 'baixo' && aba !== 'zerado' && aba !== 'servico';

  const lista = useMemo(
    () =>
      produtos
        .filter((p) => (aba === 'baixo' ? ehBaixo(p) : aba === 'zerado' ? ehZerado(p) : aba === 'todos' ? true : p.categoria === aba))
        .filter((p) => !tipoAtivo || p.tipoPeca === tipoAtivo)
        .filter((p) => !comSituacao || !situacao || (situacao === 'com' ? p.categoria !== 'servico' && p.estoque > 0 : situacao === 'baixo' ? ehBaixo(p) : ehZerado(p)))
        .filter((p) => matches(q, p.nome, p.sku, p.codigoBarras, p.imei, p.imei2, p.serial, p.marca, p.modelo, p.localizacao))
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [produtos, q, aba, situacao, tipoAtivo],
  );

  const exportar = () => {
    const rows: (string | number)[][] = [['SKU', 'Nome', 'Categoria', 'Marca', 'IMEI', 'Custo', 'Preço', 'Estoque', 'Mínimo', 'Localização']];
    for (const p of lista) rows.push([p.sku, p.nome, p.categoria, p.marca, p.imei || '', p.custo, p.preco, p.estoque, p.estoqueMin, p.localizacao]);
    downloadFile('estoque.csv', toCSV(rows), 'text/csv');
  };

  const lim = useLimite(lista, 100, `${aba}|${situacao}|${tipoAtivo}`);
  return (
    <div>
      <PageHeader title="Estoque" subtitle="Aparelhos com IMEI, acessórios, peças de reposição e fornecedores" icon={Boxes}
        actions={gestor && <>
          <button className="btn-outline" onClick={() => setMargemAberta(true)} title="Margem usada para calcular o preço de venda a partir do custo" data-margem>
            <Percent className="h-4 w-4" /> Margem {st.settings.estoque?.margemPadraoPct ?? 100}%
          </button>
          <button className="btn-outline" onClick={() => setCompra(true)} data-comprar-usado><HandCoins className="h-4 w-4" /> Comprar usado</button>
          <button className="btn-primary" onClick={() => setEdit('novo')}><Plus className="h-4 w-4" /> Novo produto</button>
        </>} />

      <AbasLaterais titulo="Estoque" abas={abas} atual={aba} onChange={sec.ir} direcao={sec.direcao}>
        {aba === 'pedidos' && <ListaPedidos gestor={gestor} />}

        {ehLista && (
          <>
            {tiposAba.length > 0 && (
              <div className="flex flex-wrap gap-1.5" data-filtro-tipo>
                <button type="button" className={cx('chip cursor-pointer !py-1.5 !px-3', !tipoAtivo ? 'bg-brand text-brand-fg' : 'bg-surface border border-line hover:border-brand/50')} onClick={() => setTipo('')} data-tipo="">Todos</button>
                {tiposAba.map((t) => (
                  <button key={t.id} type="button" className={cx('chip cursor-pointer !py-1.5 !px-3', tipoAtivo === t.id ? 'bg-brand text-brand-fg' : 'bg-surface border border-line hover:border-brand/50')} onClick={() => setTipo(t.id)} data-tipo={t.id}>
                    {t.plural} <span className={cx('tabular-nums', tipoAtivo === t.id ? 'opacity-90' : 'text-muted')}>{porTipo[t.id] || 0}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="card p-3 flex flex-wrap gap-3 items-center">
              <SearchBox className="flex-1 min-w-[220px]" value={q} onChange={setQ} placeholder="Nome, SKU, código de barras, IMEI, série ou localização" />
              {comSituacao && (
                <select className="input !w-auto" value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)} aria-label="Situação do estoque" data-situacao-estoque>
                  <option value="">Qualquer estoque</option>
                  <option value="com">Com estoque</option>
                  <option value="baixo">Estoque baixo</option>
                  <option value="zerado">Sem estoque</option>
                </select>
              )}
              <button className="btn-outline" onClick={exportar}><Download className="h-4 w-4" /> CSV</button>
            </div>
            <div className="card overflow-hidden">
              {lista.length === 0 ? <Empty icon={Boxes} title={aba === 'baixo' ? 'Nenhum item abaixo do mínimo' : aba === 'zerado' ? 'Nenhum item zerado' : 'Nenhum produto encontrado'} action={gestor && ehLista && aba !== 'baixo' && aba !== 'zerado' && <button className="btn-primary" onClick={() => setEdit('novo')}><Plus className="h-4 w-4" /> Cadastrar produto</button>} /> : (
                <div className="overflow-auto max-h-[calc(100vh-17rem)]" data-lista-rolavel>
                  <table className="table">
                    <thead className="sticky top-0 z-[1] bg-surface"><tr><th>Produto</th><th className="hidden 2xl:table-cell">SKU / IMEI</th><th className="hidden min-[1600px]:table-cell">Local</th>{gestor && <th className="text-right hidden 2xl:table-cell">Custo</th>}<th className="text-right">Preço</th><th className="text-center">Estoque</th><th /></tr></thead>
                    <tbody>
                      {lim.visiveis.map((p) => {
                        const baixo = p.estoqueMin > 0 && p.estoque <= p.estoqueMin;
                        return (
                          <tr key={p.id} className={cx(!p.ativo && 'opacity-50')}>
                            <td>
                              <div className="flex items-center gap-3">
                                {p.fotos[0] ? <img src={p.fotos[0]} className="h-10 w-10 rounded-lg object-cover" /> : <div className="h-10 w-10 shrink-0 rounded-lg bg-surface-2 border border-line grid place-items-center text-[10px] font-bold text-muted uppercase">{p.categoria.slice(0, 3)}</div>}
                                <div className="min-w-0">
                                  <div className="font-semibold truncate max-w-[260px]">{p.nome}</div>
                                  <div className="text-xs text-muted flex gap-2">
                                    <span className={cx(!p.tipoPeca && 'capitalize')}>{nomeTipo(p.tipoPeca) || (p.categoria === 'peca' ? 'peça' : p.categoria)}</span>
                                    {p.qualidade && <span className="text-brand-ink">• {p.qualidade}</span>}
                                    {p.modelo && p.categoria !== 'aparelho' && !p.nome.includes(p.modelo) && <span>• {p.modelo}</span>}
                                    {p.condicao && <span className="capitalize">• {p.condicao}</span>}
                                    {p.bateria && <span>• bat. {p.bateria}%</span>}
                                  </div>
                                  {/* colunas que só cabem em telas largas aparecem aqui embaixo (<p>, para o "Ajustar a tela" ainda
                                      reconhecer o nome como item da linha) */}
                                  <p className="text-xs text-muted flex flex-wrap gap-x-2 min-[1600px]:hidden">
                                    <span className="font-mono 2xl:hidden">{p.sku}{p.imei && ` • ${p.imei}`}</span>
                                    {gestor && <span className="2xl:hidden">custo {money(p.custo)}</span>}
                                    {p.localizacao && <span>local {p.localizacao}</span>}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="font-mono text-xs hidden 2xl:table-cell"><div>{p.sku}</div>{p.imei && <div className="text-muted">{p.imei}</div>}</td>
                            <td className="text-muted text-xs hidden min-[1600px]:table-cell">{p.localizacao || '—'}</td>
                            {gestor && <td className="text-right tabular-nums text-muted hidden 2xl:table-cell">{money(p.custo)}</td>}
                            <td className="text-right tabular-nums font-semibold whitespace-nowrap">{p.preco ? money(p.preco) : '—'}</td>
                            <td className="text-center">{p.categoria === 'servico' ? '—' : <span className={cx('chip', p.estoque <= 0 ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400' : baixo ? 'bg-amber-500/10 text-amber-800 dark:text-amber-400' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400')}>{p.estoque}</span>}</td>
                            <td className="whitespace-nowrap text-right">
                              {p.categoria !== 'servico' && gestor && (
                                <>
                                  <button className="btn-icon btn-ghost !h-8 !w-8 text-emerald-700 dark:text-emerald-400" title="Entrada" onClick={() => setMov({ p, tipo: 'entrada' })}><ArrowDownToLine className="h-4 w-4" /></button>
                                  <button className="btn-icon btn-ghost !h-8 !w-8 text-rose-500" title="Saída / perda" onClick={() => setMov({ p, tipo: 'saida' })}><ArrowUpFromLine className="h-4 w-4" /></button>
                                </>
                              )}
                              {(p.categoria === 'peca' || p.categoria === 'acessorio') && gestor && (
                                <button className="btn-icon btn-ghost !h-8 !w-8" title="Pôr na lista de pedidos" aria-label={`Pôr ${p.nome} na lista de pedidos`} data-pedir={p.id} onClick={() => {
                                  if (pedidos.some((x) => x.produtoId === p.id && x.status === 'falta' && x.origem === 'manual')) return toast.info('Esta peça já está na lista de pedidos.');
                                  st.addPedido({ produtoId: p.id, descricao: p.nome, tipoPeca: p.tipoPeca, qualidade: p.qualidade, modelo: p.modelo || undefined, fornecedorId: p.fornecedorId, qtd: Math.max(1, (p.estoqueMin || 1) * 2 - Math.max(0, p.estoque)) });
                                  toast.success('Adicionado à lista de pedidos.');
                                }}><ShoppingBasket className="h-4 w-4" /></button>
                              )}
                              <button className="btn-icon btn-ghost !h-8 !w-8" title="Etiqueta de preço" onClick={() => imprimirEtiquetaProduto(p)}><Tag className="h-4 w-4" /></button>
                              {gestor && <button className="btn-icon btn-ghost !h-8 !w-8" title="Editar" onClick={() => setEdit(p)}><Edit3 className="h-4 w-4" /></button>}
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

        {aba === 'movimentos' && (
          <div className="card overflow-hidden">
            {movimentos.length === 0 ? <Empty icon={History} title="Sem movimentações" /> : (
              <div className="overflow-auto max-h-[calc(100vh-13rem)]" data-lista-rolavel>
                <table className="table">
                  <thead className="sticky top-0 z-[1] bg-surface"><tr><th>Data</th><th>Produto</th><th>Tipo</th><th className="text-center">Qtd</th><th className="hidden 2xl:table-cell">Observação</th><th className="hidden min-[1600px]:table-cell">Usuário</th></tr></thead>
                  <tbody>
                    {movimentos.slice(0, 300).map((m) => (
                      <tr key={m.id}>
                        <td className="text-muted whitespace-nowrap">{dateTimeBR(m.data)}</td>
                        <td className="max-w-[260px]"><div className="truncate">{nomeProduto.get(m.produtoId) || '(removido)'}</div>{m.obs && <div className="text-xs text-muted truncate 2xl:hidden">{m.obs}</div>}<p className="text-xs text-muted truncate min-[1600px]:hidden">{st.usuarios.find((x) => x.id === m.usuarioId)?.nome || ''}</p></td>
                        <td><span className="chip bg-surface-2 border border-line whitespace-nowrap">{MOV_LABEL[m.tipo]}</span></td>
                        <td className={cx('text-center font-bold tabular-nums', m.qtd > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400')}>{m.qtd > 0 ? '+' : ''}{m.qtd}</td>
                        <td className="text-muted text-xs hidden 2xl:table-cell">{m.obs || ''}</td>
                        <td className="text-muted text-xs hidden min-[1600px]:table-cell">{st.usuarios.find((x) => x.id === m.usuarioId)?.nome || ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {aba === 'fornecedores' && (
          <>
            <div className="flex justify-end"><button className="btn-primary" onClick={() => setForn({ id: uid(), nome: '', contato: '', telefone: '', cnpj: '', obs: '' })}><Plus className="h-4 w-4" /> Fornecedor</button></div>
            <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4">
              {fornecedores.length === 0 && <div className="card col-span-full"><Empty icon={Truck} title="Nenhum fornecedor" text="Cadastre distribuidoras de peças e aparelhos." /></div>}
              {fornecedores.map((f) => (
                <div key={f.id} className="card p-5">
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-xl bg-brand/10 text-brand-ink grid place-items-center"><Truck className="h-5 w-5" /></div>
                    <div className="flex-1 min-w-0"><div className="font-bold truncate">{f.nome}</div><div className="text-xs text-muted">{f.contato} • {maskPhone(f.telefone)}</div></div>
                    <button className="btn-icon btn-ghost !h-8 !w-8" aria-label={`Editar ${f.nome}`} onClick={() => setForn(f)}><Edit3 className="h-4 w-4" /></button>
                  </div>
                  {f.obs && <p className="text-sm text-muted mt-3">{f.obs}</p>}
                  <div className="text-xs text-muted mt-3">{produtos.filter((p) => p.fornecedorId === f.id).length} produtos vinculados</div>
                </div>
              ))}
            </div>
          </>
        )}

      </AbasLaterais>

      {margemAberta && <MargemModal onClose={() => setMargemAberta(false)} />}
      {compra && <CompraUsadoModal onClose={() => setCompra(false)} />}
      {edit && <ProdutoModal initial={edit === 'novo' ? undefined : edit} onClose={() => setEdit(null)} />}
      {mov && <MovModal p={mov.p} tipo={mov.tipo} onClose={() => setMov(null)} />}
      {forn && <FornecedorModal f={forn} onClose={() => setForn(null)} />}
    </div>
  );
}

function MovModal({ p, tipo, onClose }: { p: Produto; tipo: 'entrada' | 'saida'; onClose: () => void }) {
  const st = useStore();
  const [qtd, setQtd] = useState(1);
  const [custo, setCusto] = useState(p.custo);
  const [obs, setObs] = useState('');
  const ok = () => {
    if (qtd <= 0) return toast.error('Quantidade inválida.');
    if (tipo === 'saida' && qtd > p.estoque) return toast.error('Quantidade maior que o estoque.');
    if (tipo === 'entrada' && custo !== p.custo) {
      // custo médio ponderado
      const novoCusto = (p.estoque * p.custo + qtd * custo) / Math.max(1, p.estoque + qtd);
      st.upsert('produtos', { ...p, custo: Math.round(novoCusto * 100) / 100 });
    }
    st.movimentar(p.id, tipo === 'entrada' ? qtd : -qtd, tipo, { custoUnit: custo, obs });
    toast.success('Estoque atualizado.');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={tipo === 'entrada' ? 'Entrada de estoque' : 'Saída / perda'} subtitle={p.nome} icon={tipo === 'entrada' ? ArrowDownToLine : ArrowUpFromLine} size="sm"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={ok}>Confirmar</button></>}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Quantidade"><input className="input" type="number" min={1} autoFocus value={qtd} onChange={(e) => setQtd(Number(e.target.value))} /></Field>
        {tipo === 'entrada' && <Field label="Custo unitário"><MoneyInput value={custo} onChange={setCusto} /></Field>}
        <Field label={tipo === 'entrada' ? 'Nota / fornecedor' : 'Motivo (quebra, defeito, uso interno...)'} className="col-span-2"><input className="input" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
      </div>
      <p className="text-xs text-muted mt-3">Estoque atual: {p.estoque} → <b>{tipo === 'entrada' ? p.estoque + qtd : p.estoque - qtd}</b></p>
    </Modal>
  );
}

function FornecedorModal({ f, onClose }: { f: Fornecedor; onClose: () => void }) {
  const st = useStore();
  const [d, setD] = useState(f);
  const existe = st.fornecedores.some((x) => x.id === f.id);
  return (
    <Modal open onClose={onClose} title={existe ? 'Editar fornecedor' : 'Novo fornecedor'} icon={Truck}
      footer={<>
        {existe && <button className="btn-ghost text-rose-700 dark:text-rose-400 mr-auto" onClick={async () => { if (await confirmDialog({ title: 'Excluir fornecedor?', danger: true, confirm: 'Excluir' })) { st.remove('fornecedores', f.id); onClose(); } }}><Trash2 className="h-4 w-4" /> Excluir</button>}
        <button className="btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn-primary" onClick={() => { if (!d.nome) return toast.error('Informe o nome.'); st.upsert('fornecedores', d); onClose(); }}>Salvar</button>
      </>}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Nome / razão social" className="col-span-2"><input className="input" autoFocus value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} /></Field>
        <Field label="Contato"><input className="input" value={d.contato} onChange={(e) => setD({ ...d, contato: e.target.value })} /></Field>
        <Field label="Telefone / WhatsApp"><input className="input" value={maskPhone(d.telefone)} onChange={(e) => setD({ ...d, telefone: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="CNPJ" className="col-span-2"><input className="input" value={d.cnpj} onChange={(e) => setD({ ...d, cnpj: e.target.value })} /></Field>
        <Field label="Observações" className="col-span-2"><textarea className="input" rows={2} value={d.obs} onChange={(e) => setD({ ...d, obs: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/** Margem da loja: o preço de venda sugerido é o custo + margem (cadastro, OS e entrada de nota pelo assistente). */
function MargemModal({ onClose }: { onClose: () => void }) {
  const st = useStore();
  const [m, setM] = useState(st.settings.estoque?.margemPadraoPct ?? 100);
  return (
    <Modal open onClose={onClose} title="Margem de lucro" icon={Percent} size="sm"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={() => { st.setSettings((s) => ({ ...s, estoque: { ...s.estoque, margemPadraoPct: Math.max(0, m) } })); toast.success('Margem salva.'); onClose(); }} data-salvar-margem>Salvar</button></>}>
      <Field label="Margem sobre o custo (%)" hint={`Ex.: custo ${money(100)} → venda ${money(precoPorMargem(100, m))}`}>
        <input className="input" type="number" min={0} value={m} onChange={(e) => setM(Number(e.target.value))} autoFocus data-margem-input />
      </Field>
      <p className="text-xs text-muted mt-3">Vale para produtos novos e para peças sem preço. Os preços que você já definiu não mudam.</p>
    </Modal>
  );
}
