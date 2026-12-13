import { useMemo, useRef, useState } from 'react';
import { Minus, Plus, Printer, Repeat2, ShieldCheck, ShoppingCart, Trash2, User, Package, Smartphone, Check, Receipt } from 'lucide-react';
import { useStore, useUsuario } from '../lib/store';
import type { ItemVenda, Pagamento, Produto, Venda } from '../lib/types';
import { imeiValido, money, onlyDigits, padNum } from '../lib/format';
import { parcelamento } from '../lib/pdv';
import { ProdutoSearch } from '../components/ProdutoSearch';
import { ClientePicker } from '../components/ClientePicker';
import { PagamentoModal } from '../components/Pagamento';
import { Field, Modal, MoneyInput, PageHeader, cx, toast } from '../components/ui';
import { imprimirCupom, imprimirGarantiaVenda, imprimirRecibo } from '../print/acoes';
import { enviarWhatsCliente } from '../lib/whatsapp';
import { NotaFiscalPainel } from '../components/fiscal/NotaFiscalPainel';
import { fiscalDisponivel } from '../lib/fiscal';

interface Linha extends ItemVenda {
  key: string;
  estoqueMax?: number;
}

export default function PDV() {
  const u = useUsuario()!;
  const { settings, usuarios, produtos, registrarVenda } = useStore();
  const [itens, setItens] = useState<Linha[]>([]);
  const [clienteId, setClienteId] = useState<string | undefined>();
  const [vendedorId, setVendedorId] = useState(u.id);
  const [desconto, setDesconto] = useState(0);
  const [troca, setTroca] = useState<{ descricao: string; imei: string; valor: number } | null>(null);
  const [trocaOpen, setTrocaOpen] = useState(false);
  const [avulsoOpen, setAvulsoOpen] = useState(false);
  const [pagOpen, setPagOpen] = useState(false);
  const [finalizada, setFinalizada] = useState<{ venda: Venda; troco: number } | null>(null);
  const [obs, setObs] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  const subtotal = itens.reduce((s, i) => s + i.preco * i.qtd, 0);
  const total = Math.max(0, subtotal - desconto - (troca?.valor || 0));
  const descPct = subtotal ? (desconto / subtotal) * 100 : 0;
  const podeDesconto = u.role === 'admin' || u.role === 'gerente' || descPct <= settings.pdv.descontoMaxPct;
  const parc = useMemo(() => parcelamento(settings, total), [settings, total]);

  const garantiaPadrao = (p: Produto) =>
    p.garantiaDias ?? (p.categoria === 'aparelho' ? (p.condicao === 'novo' ? settings.garantia.diasAparelhoNovo : settings.garantia.diasSeminovo) : settings.garantia.diasAcessorio);

  // leitores de código de barras disparam leituras muito rápidas: o carrinho é lido de uma
  // referência sempre atual para que nenhuma leitura sobrescreva a anterior
  const itensRef = useRef(itens);
  itensRef.current = itens;
  const atualizar = (next: Linha[]) => {
    itensRef.current = next;
    setItens(next);
  };

  const add = (p: Produto) => {
    const atual = itensRef.current;
    const jaNoCarrinho = atual.filter((i) => i.produtoId === p.id).reduce((s, i) => s + i.qtd, 0);
    if (p.imei || p.categoria === 'aparelho') {
      // aparelho serializado: uma linha por unidade
      if (jaNoCarrinho) return toast.warning('Este aparelho já está no carrinho.');
      if (p.estoque < 1) return toast.warning(`Sem estoque disponível de "${p.nome}".`);
      atualizar([...atual, { key: p.id + Date.now(), produtoId: p.id, descricao: p.nome, qtd: 1, preco: p.preco, custo: p.custo, imei: p.imei, garantiaDias: garantiaPadrao(p), estoqueMax: 1 }]);
    } else {
      if (p.categoria !== 'servico' && jaNoCarrinho >= p.estoque) return toast.warning(`Sem estoque disponível de "${p.nome}".`);
      const ex = atual.find((i) => i.produtoId === p.id);
      if (ex) atualizar(atual.map((i) => (i === ex ? { ...i, qtd: i.qtd + 1 } : i)));
      else atualizar([...atual, { key: p.id, produtoId: p.id, descricao: p.nome, qtd: 1, preco: p.preco, custo: p.custo, garantiaDias: garantiaPadrao(p), estoqueMax: p.estoque }]);
    }
    focarLeitor();
  };

  /** Volta o foco ao leitor de código de barras sem roubar o foco de um campo em que o usuário já esteja digitando. */
  const focarLeitor = () =>
    setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      const digitando = !!a && a !== searchRef.current && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
      if (!digitando) searchRef.current?.focus();
    }, 0);

  const upd = (key: string, patch: Partial<Linha>) => atualizar(itensRef.current.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const finalizar = (pags: Pagamento[], acrescimo: number, troco: number) => {
    const pagamentos = [...pags];
    if (troca?.valor) pagamentos.push({ forma: 'troca', valor: troca.valor });
    const venda = registrarVenda({
      clienteId,
      vendedorId,
      itens: itens.map(({ key: _k, estoqueMax: _e, ...i }) => i),
      subtotal,
      desconto,
      acrescimo,
      total,
      pagamentos,
      troca: troca ? { ...troca } : undefined,
      obs,
    });
    setPagOpen(false);
    setFinalizada({ venda, troco });
    toast.success(`Venda nº ${padNum(venda.numero)} concluída!`);
    const temCupom = useStore.getState().impressoras.some((i) => i.ativa && i.documentos.includes('cupom') && i.silenciosa);
    if (temCupom) imprimirCupom(venda, true);
  };

  const novaVenda = () => {
    atualizar([]);
    setClienteId(undefined);
    setDesconto(0);
    setTroca(null);
    setObs('');
    setFinalizada(null);
    focarLeitor();
  };

  const sugestoes = useMemo(() => produtos.filter((p) => p.ativo && p.estoque > 0 && p.categoria === 'acessorio').sort((a, b) => b.preco - a.preco).slice(0, 8), [produtos]);

  return (
    <div>
      <PageHeader title="Ponto de venda" subtitle="Venda de aparelhos, acessórios e serviços — com leitor de código de barras e IMEI" icon={ShoppingCart} />
      <div className="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <div className="card p-5">
            <div className="flex gap-2">
              <div className="flex-1"><ProdutoSearch ref={searchRef} autoFocus categorias={['aparelho', 'acessorio', 'servico', 'peca']} onPick={add} /></div>
              <button className="btn-outline !h-12" onClick={() => setAvulsoOpen(true)}><Plus className="h-4 w-4" /> Item avulso</button>
            </div>
            {sugestoes.length > 0 && itens.length === 0 && (
              <div className="mt-4">
                <span className="label">Acessórios mais vendidos</span>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {sugestoes.map((p) => (
                    <button key={p.id} onClick={() => add(p)} className="p-3 rounded-xl border border-line hover:border-brand hover:bg-brand/5 text-left transition">
                      <Package className="h-4 w-4 text-brand-ink mb-1.5" />
                      <div className="text-xs font-semibold line-clamp-2 min-h-[2rem]">{p.nome}</div>
                      <div className="text-sm font-bold mt-1">{money(p.preco)}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line flex items-center gap-2 font-bold"><ShoppingCart className="h-4 w-4 text-brand-ink" /> Carrinho <span className="chip bg-brand/10 text-brand-ink">{itens.reduce((s, i) => s + i.qtd, 0)} itens</span></div>
            {itens.length === 0 ? (
              <div className="py-16 text-center text-muted">
                <ShoppingCart className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Bipe o código de barras, digite o IMEI ou busque o produto.</p>
              </div>
            ) : (
              // duas linhas por item: cabe em qualquer largura (a lixeira nunca fica escondida)
              <ul className="divide-y divide-line/70" data-carrinho>
                {itens.map((i) => (
                  <li key={i.key} className="px-5 py-3.5" data-item-carrinho>
                    <div className="flex items-start gap-3">
                      {i.imei ? <Smartphone className="h-4 w-4 mt-0.5 text-brand-ink shrink-0" /> : <Package className="h-4 w-4 mt-0.5 text-muted shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold truncate" title={i.descricao}>{i.descricao}</div>
                        {i.imei && <div className="text-xs text-muted font-mono">IMEI {i.imei}</div>}
                      </div>
                      <div className="font-bold tabular-nums whitespace-nowrap">{money(i.preco * i.qtd)}</div>
                      <button className="btn-icon btn-ghost !h-8 !w-8 -mt-1 text-rose-600 dark:text-rose-400" title="Remover do carrinho" aria-label="Remover do carrinho" onClick={() => atualizar(itensRef.current.filter((x) => x.key !== i.key))}><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-2.5 pl-7">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted mr-1">Qtd</span>
                        <button className="btn-icon btn-ghost !h-8 !w-8" aria-label="Diminuir quantidade" title="Diminuir quantidade" disabled={i.qtd <= 1} onClick={() => upd(i.key, { qtd: i.qtd - 1 })}><Minus className="h-3.5 w-3.5" /></button>
                        <span className="w-7 text-center font-bold tabular-nums" data-qtd>{i.qtd}</span>
                        <button className="btn-icon btn-ghost !h-8 !w-8" aria-label="Aumentar quantidade" title="Aumentar quantidade" disabled={!!i.imei || (i.estoqueMax !== undefined && i.produtoId !== undefined && i.qtd >= i.estoqueMax)} onClick={() => upd(i.key, { qtd: i.qtd + 1 })}><Plus className="h-3.5 w-3.5" /></button>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-muted">Preço <MoneyInput className="w-[128px]" value={i.preco} onChange={(v) => upd(i.key, { preco: v })} /></label>
                      <label className="flex items-center gap-2 text-xs text-muted">Garantia
                        <span className="relative w-[96px]"><input className="input !h-9 pr-11 text-right text-ink" type="number" min={0} value={i.garantiaDias} onChange={(e) => upd(i.key, { garantiaDias: Number(e.target.value) })} /><span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted">dias</span></span>
                      </label>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="space-y-5 xl:sticky xl:top-4 min-w-0">
          <div className="card p-5 space-y-4">
            <div><span className="label flex items-center gap-1.5"><User className="h-3.5 w-3.5" /> Cliente</span><ClientePicker value={clienteId} onChange={setClienteId} allowEmpty /></div>
            <Field label="Vendedor">
              <select className="input" value={vendedorId} onChange={(e) => setVendedorId(e.target.value)}>
                {usuarios.filter((x) => x.ativo && x.role !== 'tecnico').map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </Field>
          </div>

          <div className="card p-5">
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between"><span className="text-muted">Subtotal</span><b className="tabular-nums">{money(subtotal)}</b></div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Desconto {descPct > 0 && <span className={cx('text-xs', podeDesconto ? '' : 'text-rose-700 dark:text-rose-400 font-bold')}>({descPct.toFixed(1)}%)</span>}</span>
                <div className="w-36"><MoneyInput value={desconto} onChange={setDesconto} /></div>
              </div>
              {troca ? (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300">
                  <span className="flex items-center gap-1.5 min-w-0"><Repeat2 className="h-4 w-4 shrink-0" /><span className="truncate">{troca.descricao}</span></span>
                  <b className="tabular-nums whitespace-nowrap">- {money(troca.valor)}</b>
                  <button onClick={() => setTroca(null)}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <button className="btn-outline btn-sm w-full" onClick={() => setTrocaOpen(true)}><Repeat2 className="h-3.5 w-3.5" /> Receber aparelho na troca</button>
              )}
              <div className="border-t border-line pt-3 flex items-end justify-between">
                <span className="font-semibold">Total</span>
                <span className="text-3xl font-extrabold tabular-nums tracking-tight text-brand-ink">{money(total)}</span>
              </div>
              {parc.length > 1 && total > 0 && (
                <p className="text-xs text-muted text-right">ou {parc[parc.length - 1].n}x de {money(parc[parc.length - 1].parcela)} no cartão</p>
              )}
            </div>
            <Field label="Observação" className="mt-4"><input className="input" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
            {!podeDesconto && <p className="text-xs text-rose-700 dark:text-rose-400 mt-3">Desconto acima de {settings.pdv.descontoMaxPct}% exige gerente ou administrador.</p>}
            <button className="btn-success w-full !h-12 text-base mt-4" disabled={!itens.length || !podeDesconto} onClick={() => setPagOpen(true)}>
              <Check className="h-5 w-5" /> Finalizar venda
            </button>
          </div>
        </div>
      </div>

      {pagOpen && <PagamentoModal open onClose={() => setPagOpen(false)} total={total} titulo="Pagamento da venda" onConfirm={finalizar} permitirCrediario={!!clienteId} />}
      {trocaOpen && <TrocaModal onClose={() => setTrocaOpen(false)} onOk={(t) => { setTroca(t); setTrocaOpen(false); }} />}
      {avulsoOpen && <AvulsoModal onClose={() => setAvulsoOpen(false)} onOk={(i) => { atualizar([...itensRef.current, i]); setAvulsoOpen(false); }} />}
      {finalizada && (
        <Modal open onClose={novaVenda} title={`Venda nº ${padNum(finalizada.venda.numero)} concluída!`} icon={Check} size={fiscalDisponivel() ? 'md' : 'sm'}
          footer={<button className="btn-primary w-full" onClick={novaVenda}>Nova venda</button>}>
          <div className="text-center">
            <div className="text-4xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">{money(finalizada.venda.total + finalizada.venda.acrescimo)}</div>
            {finalizada.troco > 0 && <div className="mt-2 inline-flex px-4 py-2 rounded-xl bg-amber-500/10 text-amber-800 dark:text-amber-400 font-bold">Troco: {money(finalizada.troco)}</div>}
          </div>
          <div className="grid grid-cols-2 gap-2 mt-6">
            <button className="btn-outline" onClick={() => imprimirCupom(finalizada.venda)}><Printer className="h-4 w-4" /> Cupom</button>
            <button className="btn-outline" onClick={() => imprimirRecibo(finalizada.venda)}><Receipt className="h-4 w-4" /> Recibo A4</button>
            <button className="btn-outline col-span-2" onClick={() => imprimirGarantiaVenda(finalizada.venda)} disabled={!finalizada.venda.itens.some((i) => i.garantiaDias)}><ShieldCheck className="h-4 w-4" /> Termo de garantia</button>
            {finalizada.venda.clienteId && <button className="btn-outline col-span-2 text-emerald-700 dark:text-emerald-400" onClick={() => enviarWhatsCliente(finalizada.venda.clienteId!, 'posVenda')}>Enviar agradecimento no WhatsApp</button>}
          </div>
          {fiscalDisponivel() && (
            <div className="mt-5 pt-4 border-t border-line/70" data-pdv-nota>
              <NotaFiscalPainel tipo="venda" venda={finalizada.venda} ocultarSemConfig />
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function TrocaModal({ onClose, onOk }: { onClose: () => void; onOk: (t: { descricao: string; imei: string; valor: number }) => void }) {
  const [t, setT] = useState({ descricao: '', imei: '', valor: 0 });
  return (
    <Modal open onClose={onClose} title="Aparelho na troca" subtitle="O aparelho entra no estoque como seminovo (em triagem)" icon={Repeat2}
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={() => (t.descricao && t.valor > 0 ? onOk(t) : toast.error('Informe o aparelho e o valor.'))}>Aplicar troca</button></>}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Aparelho (modelo, capacidade, cor)" className="col-span-2"><input className="input" autoFocus value={t.descricao} onChange={(e) => setT({ ...t, descricao: e.target.value })} placeholder="Ex.: iPhone 12 128GB Preto" /></Field>
        <Field label="IMEI" hint={t.imei.length === 15 ? (imeiValido(t.imei) ? '✔ IMEI válido' : '✘ IMEI inválido') : undefined}><input className="input font-mono" value={t.imei} onChange={(e) => setT({ ...t, imei: onlyDigits(e.target.value).slice(0, 15) })} /></Field>
        <Field label="Valor avaliado"><MoneyInput value={t.valor} onChange={(v) => setT({ ...t, valor: v })} /></Field>
      </div>
      <p className="text-xs text-muted mt-4">Dica: confira bloqueio de iCloud/conta Google, saúde da bateria, Face ID/Touch ID e se o IMEI não é impedido antes de aceitar o aparelho.</p>
    </Modal>
  );
}

function AvulsoModal({ onClose, onOk }: { onClose: () => void; onOk: (i: Linha) => void }) {
  const [d, setD] = useState({ descricao: '', preco: 0, qtd: 1, garantiaDias: 0 });
  return (
    <Modal open onClose={onClose} title="Item avulso" subtitle="Serviço rápido ou produto sem cadastro" icon={Plus} size="sm"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={() => (d.descricao && d.preco > 0 ? onOk({ ...d, key: 'av' + Date.now(), custo: 0 }) : toast.error('Preencha descrição e valor.'))}>Adicionar</button></>}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Descrição" className="col-span-2"><input className="input" autoFocus value={d.descricao} onChange={(e) => setD({ ...d, descricao: e.target.value })} placeholder="Ex.: Aplicação de película" /></Field>
        <Field label="Valor"><MoneyInput value={d.preco} onChange={(v) => setD({ ...d, preco: v })} /></Field>
        <Field label="Quantidade"><input className="input" type="number" min={1} value={d.qtd} onChange={(e) => setD({ ...d, qtd: Math.max(1, Number(e.target.value)) })} /></Field>
        <Field label="Garantia (dias)" className="col-span-2"><input className="input" type="number" min={0} value={d.garantiaDias} onChange={(e) => setD({ ...d, garantiaDias: Number(e.target.value) })} /></Field>
      </div>
    </Modal>
  );
}
