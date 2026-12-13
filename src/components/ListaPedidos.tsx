import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ClipboardCopy, MessageCircle, PackageCheck, Plus, ShoppingBasket, Trash2, Truck } from 'lucide-react';
import { useStore } from '../lib/store';
import type { PedidoPeca, Produto } from '../lib/types';
import { dateBR, money, padNum, whatsappLink } from '../lib/format';
import { openExternal } from '../lib/bridge';
import { QUALIDADES_PECA } from '../lib/prazo';
import { TIPOS_PECA, nomeTipo } from '../lib/pecas';
import { Empty, Field, Modal, MoneyInput, Tabs, confirmDialog, cx, toast } from './ui';
import { ProdutoSearch } from './ProdutoSearch';

type Filtro = PedidoPeca['status'];

const SITUACAO: Record<Filtro, { label: string; cor: string }> = {
  falta: { label: 'Falta pedir', cor: 'bg-[#ff9500]/15 text-[#8a3a00] dark:text-[#ff9f0a]' },
  pedido: { label: 'Pedido feito', cor: 'bg-sky-500/10 text-sky-800 dark:text-sky-300' },
  recebido: { label: 'Chegou', cor: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
};

/** Linha de texto de uma peça para mandar ao fornecedor. */
const linhaPedido = (p: PedidoPeca) => `• ${p.qtd}x ${p.descricao}${p.qualidade ? ` (${p.qualidade})` : ''}${p.modelo && !p.descricao.includes(p.modelo) ? ` — ${p.modelo}` : ''}`;

/**
 * Lista de pedidos: peças e acessórios para comprar. As peças de OS que faltam no estoque (ou nem estão cadastradas)
 * entram sozinhas; a loja marca o que já pediu e dá entrada quando chega (vai para o estoque e para a OS).
 */
export function ListaPedidos({ gestor }: { gestor: boolean }) {
  const nav = useNavigate();
  const { pedidos, fornecedores, produtos, upsert, remove, marcarPedido } = useStore();
  const [filtro, setFiltro] = useState<Filtro>('falta');
  const [novo, setNovo] = useState(false);
  const [chegou, setChegou] = useState<PedidoPeca | null>(null);
  const [fornEnvio, setFornEnvio] = useState('');
  const n = useMemo(() => ({ falta: pedidos.filter((p) => p.status === 'falta').length, pedido: pedidos.filter((p) => p.status === 'pedido').length, recebido: pedidos.filter((p) => p.status === 'recebido').length }), [pedidos]);
  const lista = useMemo(
    () => pedidos.filter((p) => p.status === filtro).sort((a, b) => (filtro === 'recebido' ? (b.recebidoEm || '').localeCompare(a.recebidoEm || '') : a.criadoEm.localeCompare(b.criadoEm))).slice(0, 300),
    [pedidos, filtro],
  );
  const nomeForn = (id?: string) => fornecedores.find((f) => f.id === id)?.nome;

  const textoLista = (itens: PedidoPeca[]) => `Olá! Gostaria de fazer um pedido:\n${itens.map(linhaPedido).join('\n')}\n\nObrigado!`;
  const doEnvio = () => lista.filter((p) => !fornEnvio || !p.fornecedorId || p.fornecedorId === fornEnvio);
  const copiar = async () => {
    const t = textoLista(doEnvio());
    try {
      await navigator.clipboard.writeText(t);
      toast.success('Lista copiada. Cole no WhatsApp ou no e-mail do fornecedor.');
    } catch {
      toast.error('Não foi possível copiar. Use "Enviar pelo WhatsApp".');
    }
  };
  const enviar = () => {
    const f = fornecedores.find((x) => x.id === fornEnvio);
    if (!f?.telefone) return toast.error('Escolha um fornecedor com telefone cadastrado (Estoque › Fornecedores).');
    openExternal(whatsappLink(f.telefone, textoLista(doEnvio())));
  };

  return (
    <div className="space-y-4" data-lista-pedidos>
      <div className="card p-3 flex flex-wrap items-center gap-3">
        <Tabs value={filtro} onChange={setFiltro} tabs={[
          { id: 'falta', label: 'Falta pedir', count: n.falta },
          { id: 'pedido', label: 'Pedido feito', count: n.pedido },
          { id: 'recebido', label: 'Chegou', count: n.recebido },
        ]} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {filtro === 'falta' && lista.length > 0 && (
            <>
              <select className="input !w-auto !h-9" value={fornEnvio} onChange={(e) => setFornEnvio(e.target.value)} aria-label="Fornecedor para enviar a lista">
                <option value="">Todos os fornecedores</option>
                {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
              <button className="btn-outline btn-sm" onClick={copiar} data-copiar-pedido><ClipboardCopy className="h-4 w-4" /> Copiar lista</button>
              <button className="btn-outline btn-sm text-emerald-700 dark:text-emerald-400" onClick={enviar}><MessageCircle className="h-4 w-4" /> Enviar pelo WhatsApp</button>
              {gestor && <button className="btn-tinted btn-sm" onClick={() => { const ids = doEnvio().map((p) => p.id); marcarPedido(ids, fornEnvio || undefined); toast.success(`${ids.length} item(ns) marcado(s) como pedido.`); }} data-marcar-todos><Truck className="h-4 w-4" /> Marcar como pedidos</button>}
            </>
          )}
          {gestor && <button className="btn-primary btn-sm" onClick={() => setNovo(true)} data-novo-pedido><Plus className="h-4 w-4" /> Adicionar à lista</button>}
        </div>
      </div>

      <div className="card overflow-hidden">
        {lista.length === 0 ? (
          <Empty icon={filtro === 'recebido' ? PackageCheck : ShoppingBasket}
            title={filtro === 'falta' ? 'Nada para pedir' : filtro === 'pedido' ? 'Nenhum pedido aguardando' : 'Nada recebido ainda'}
            text={filtro === 'falta' ? 'Quando uma OS usar uma peça que não tem no estoque, ela aparece aqui sozinha.' : undefined} />
        ) : (
          <div className="overflow-auto max-h-[calc(100vh-19rem)]" data-lista-rolavel>
            <table className="table">
              <thead className="sticky top-0 z-[1] bg-surface"><tr><th>Peça</th><th className="text-center">Qtd</th><th>Para</th><th>Fornecedor</th><th>Situação</th><th /></tr></thead>
              <tbody>
                {lista.map((p) => (
                  <tr key={p.id} data-pedido={p.id} data-pedido-status={p.status}>
                    <td className="max-w-[300px]">
                      <div className="font-semibold truncate">{p.descricao}</div>
                      <div className="text-xs text-muted flex flex-wrap gap-x-2">
                        {p.tipoPeca && <span>{nomeTipo(p.tipoPeca)}</span>}
                        {p.qualidade && <span className="text-brand-ink">{p.qualidade}</span>}
                        {p.modelo && <span>{p.modelo}</span>}
                        {!p.produtoId && p.status !== 'recebido' && <span className="text-[#8a3a00] dark:text-[#ff9f0a]">não cadastrada</span>}
                      </div>
                    </td>
                    <td className="text-center font-bold tabular-nums">{p.qtd}</td>
                    <td className="whitespace-nowrap">
                      {p.osId ? <button className="font-mono font-bold text-brand-ink hover:underline" onClick={() => nav(`/os/${p.osId}`)}>OS {padNum(p.osNumero || 0)}</button> : <span className="text-muted">Estoque</span>}
                    </td>
                    <td>
                      {p.status === 'recebido' ? <span className="text-muted text-sm">{nomeForn(p.fornecedorId) || '—'}</span> : (
                        <select className="input !h-8 !w-auto max-w-[150px] text-[13px]" value={p.fornecedorId || ''} onChange={(e) => upsert('pedidos', { ...p, fornecedorId: e.target.value || undefined })} aria-label={`Fornecedor de ${p.descricao}`} disabled={!gestor}>
                          <option value="">—</option>
                          {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                        </select>
                      )}
                    </td>
                    <td>
                      <span className={cx('chip whitespace-nowrap', SITUACAO[p.status].cor)}>{SITUACAO[p.status].label}</span>
                      <div className="text-[11.5px] text-muted mt-0.5">{p.status === 'recebido' ? dateBR(p.recebidoEm) : p.status === 'pedido' ? `pedido ${dateBR(p.pedidoEm)}` : `desde ${dateBR(p.criadoEm)}`}</div>
                    </td>
                    <td className="text-right">
                      <div className="flex flex-col min-[1700px]:flex-row items-stretch min-[1700px]:items-center justify-end gap-1">
                      {gestor && p.status === 'falta' && <button className="btn-ghost btn-sm" onClick={() => marcarPedido([p.id])} data-marcar-pedido><Truck className="h-3.5 w-3.5" /> Pedido feito</button>}
                      {gestor && p.status !== 'recebido' && <button className="btn-tinted btn-sm" onClick={() => setChegou(p)} data-chegou><CheckCircle2 className="h-3.5 w-3.5" /> Chegou</button>}
                      {gestor && (p.origem === 'manual' || p.status === 'pedido') && p.status !== 'recebido' && (
                        <button className="btn-icon btn-ghost !h-8 !w-8 text-muted" aria-label={`Tirar ${p.descricao} da lista`} onClick={async () => { if (await confirmDialog({ title: 'Tirar da lista?', text: p.descricao, confirm: 'Tirar', danger: true })) remove('pedidos', p.id); }}><Trash2 className="h-4 w-4" /></button>
                      )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {novo && <NovoPedidoModal onClose={() => setNovo(false)} />}
      {chegou && <ChegouModal pedido={chegou} produto={produtos.find((x) => x.id === chegou.produtoId)} onClose={() => setChegou(null)} />}
    </div>
  );
}

/** A peça chegou: entra no estoque (cadastra se for nova) e passa a valer para a OS. */
function ChegouModal({ pedido, produto, onClose }: { pedido: PedidoPeca; produto?: Produto; onClose: () => void }) {
  const receber = useStore((s) => s.receberPedido);
  const [qtd, setQtd] = useState(pedido.qtd);
  const [custo, setCusto] = useState(produto?.custo || 0);
  const [outro, setOutro] = useState<Produto | null>(null);
  const alvo = outro || produto;
  const ok = () => {
    if (qtd <= 0) return toast.error('Quantidade inválida.');
    const p = receber(pedido.id, { qtd, custo, produtoId: alvo?.id });
    toast.success(`${p?.nome || pedido.descricao}: entrada de ${qtd} no estoque.`);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Peça chegou" subtitle={pedido.descricao} icon={PackageCheck} size="sm"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={ok} data-confirmar-chegou>Dar entrada no estoque</button></>}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Quantidade que chegou"><input className="input" type="number" min={1} value={qtd} onChange={(e) => setQtd(Number(e.target.value))} data-chegou-qtd /></Field>
        <Field label="Custo unitário"><MoneyInput value={custo} onChange={setCusto} /></Field>
        <div className="col-span-2 rounded-xl bg-surface-2 border border-line p-3 text-[13px]">
          {alvo ? <>Entra no estoque como <b>{alvo.nome}</b> (hoje {alvo.estoque}).</> : <>Peça nova: será cadastrada no estoque como <b>{pedido.descricao}</b>{pedido.qualidade ? ` (${pedido.qualidade})` : ''}. Depois dá para completar o cadastro.</>}
          {!produto && (
            <div className="mt-2">
              <ProdutoSearch categorias={['peca', 'acessorio']} placeholder="Ou escolha uma peça já cadastrada..." onPick={setOutro} />
            </div>
          )}
        </div>
        {pedido.osNumero && <p className="col-span-2 text-xs text-muted">A peça fica reservada para a OS {padNum(pedido.osNumero)} e sai do estoque quando ela ficar pronta. Total: {money(qtd * custo)}.</p>}
      </div>
    </Modal>
  );
}

/** Acrescentar à mão: uma peça do estoque (para repor) ou uma peça/acessório que ainda não está cadastrado. */
function NovoPedidoModal({ onClose }: { onClose: () => void }) {
  const { addPedido, fornecedores } = useStore();
  const [f, setF] = useState<Partial<PedidoPeca>>({ qtd: 1, descricao: '' });
  const escolher = (p: Produto) => setF({ ...f, produtoId: p.id, descricao: p.nome, tipoPeca: p.tipoPeca, qualidade: p.qualidade, modelo: p.modelo, fornecedorId: p.fornecedorId, qtd: Math.max(1, (p.estoqueMin || 1) * 2 - Math.max(0, p.estoque)) });
  const ok = () => {
    if (!f.descricao?.trim()) return toast.error('Informe a peça.');
    addPedido({ ...f, descricao: f.descricao.trim(), qtd: f.qtd || 1 });
    toast.success('Adicionado à lista de pedidos.');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Adicionar à lista de pedidos" icon={ShoppingBasket}
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={ok} data-salvar-pedido>Adicionar</button></>}>
      <div className="grid grid-cols-6 gap-4">
        <div className="col-span-6"><ProdutoSearch categorias={['peca', 'acessorio']} placeholder="Peça do estoque (para repor)..." onPick={escolher} /></div>
        <Field label="Peça ou acessório *" className="col-span-6 md:col-span-4"><input className="input" value={f.descricao || ''} onChange={(e) => setF({ ...f, descricao: e.target.value, produtoId: undefined })} placeholder="Ex.: Tela Galaxy A32 Incell" data-pedido-descricao /></Field>
        <Field label="Quantidade" className="col-span-3 md:col-span-2"><input className="input" type="number" min={1} value={f.qtd || 1} onChange={(e) => setF({ ...f, qtd: Number(e.target.value) })} /></Field>
        <Field label="Tipo" className="col-span-3 md:col-span-2">
          <select className="input" value={f.tipoPeca || ''} onChange={(e) => setF({ ...f, tipoPeca: e.target.value || undefined })}>
            <option value="">—</option>
            {TIPOS_PECA.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Qualidade" className="col-span-3 md:col-span-2">
          <input className="input" list="np-qualidades" value={f.qualidade || ''} onChange={(e) => setF({ ...f, qualidade: e.target.value || undefined })} />
          <datalist id="np-qualidades">{QUALIDADES_PECA.map((q) => <option key={q} value={q} />)}</datalist>
        </Field>
        <Field label="Aparelho (modelo)" className="col-span-3 md:col-span-2"><input className="input" value={f.modelo || ''} onChange={(e) => setF({ ...f, modelo: e.target.value || undefined })} /></Field>
        <Field label="Fornecedor" className="col-span-6 md:col-span-3">
          <select className="input" value={f.fornecedorId || ''} onChange={(e) => setF({ ...f, fornecedorId: e.target.value || undefined })}>
            <option value="">—</option>
            {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  );
}
