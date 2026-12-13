import { useMemo, useState } from 'react';
import { Banknote, CreditCard, HandCoins, QrCode, Trash2, Wallet, Check, LucideIcon } from 'lucide-react';
import { useStore } from '../lib/store';
import type { FormaPagamento, Pagamento } from '../lib/types';
import { FORMAS_PAGAMENTO } from '../lib/defaults';
import { parcelamento } from '../lib/pdv';
import { money } from '../lib/format';
import { Modal, MoneyInput, cx, toast } from './ui';

const ICONS: Record<Exclude<FormaPagamento, 'troca'>, LucideIcon> = {
  dinheiro: Banknote,
  pix: QrCode,
  debito: CreditCard,
  credito: CreditCard,
  crediario: HandCoins,
};

/** Recebimento com múltiplas formas de pagamento, parcelamento com juros e troco. */
export function PagamentoModal({ open, onClose, total, titulo = 'Receber pagamento', onConfirm, permitirCrediario = true }: {
  open: boolean;
  onClose: () => void;
  total: number;
  titulo?: string;
  permitirCrediario?: boolean;
  onConfirm: (pagamentos: Pagamento[], acrescimo: number, troco: number) => void;
}) {
  const settings = useStore((s) => s.settings);
  const [pags, setPags] = useState<Pagamento[]>([]);
  const [forma, setForma] = useState<Exclude<FormaPagamento, 'troca'>>('pix');
  const [parcelas, setParcelas] = useState(1);
  const pagoBase = pags.reduce((s, p) => s + p.valor - (p.acrescimo || 0), 0);
  const restante = Math.max(0, Math.round((total - pagoBase) * 100) / 100);
  const [valor, setValor] = useState(total);
  const [troco, setTroco] = useState(0);
  const simul = useMemo(() => parcelamento(settings, valor || restante), [settings, valor, restante]);

  const add = () => {
    const v = Math.min(valor || restante, forma === 'dinheiro' ? Infinity : restante);
    if (v <= 0) return;
    if (forma === 'credito') {
      const p = simul[parcelas - 1];
      setPags([...pags, { forma, valor: p.total, parcelas, acrescimo: p.acrescimo }]);
    } else setPags([...pags, { forma, valor: forma === 'dinheiro' ? Math.min(v, restante) : v }]);
    if (forma === 'dinheiro' && v > restante) setTroco(v - restante);
    const novoRest = Math.max(0, restante - Math.min(v, restante));
    setValor(novoRest);
    setParcelas(1);
  };

  const confirmar = () => {
    let final = pags;
    let trocoFinal = troco;
    if (restante > 0.009) {
      // atalho: o valor que está no campo (com a forma selecionada) entra sozinho, sem precisar "Adicionar forma"
      const v = valor || restante;
      if (v + 0.009 < restante) return toast.error(`Ainda faltam ${money(restante)}. Informe o valor ou clique em "Adicionar forma".`);
      const p = forma === 'credito' ? parcelamento(settings, restante)[parcelas - 1] : null;
      final = [...pags, { forma, valor: p ? p.total : restante, parcelas: p ? parcelas : undefined, acrescimo: p?.acrescimo }];
      if (forma === 'dinheiro') trocoFinal = troco + Math.max(0, v - restante);
    }
    const acrescimo = final.reduce((s, p) => s + (p.acrescimo || 0), 0);
    onConfirm(final, acrescimo, trocoFinal);
    setPags([]);
    setTroco(0);
  };

  const acrescimoTotal = pags.reduce((s, p) => s + (p.acrescimo || 0), 0);
  const formas = (Object.keys(ICONS) as Exclude<FormaPagamento, 'troca'>[]).filter((f) => permitirCrediario || f !== 'crediario');

  return (
    <Modal open={open} onClose={onClose} title={titulo} icon={Wallet} size="lg"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-success" onClick={confirmar}><Check className="h-4 w-4" /> Confirmar recebimento</button></>}>
      <div className="grid md:grid-cols-[1fr_280px] gap-6">
        <div className="space-y-4">
          <div className="grid grid-cols-5 gap-2">
            {formas.map((f) => {
              const I = ICONS[f];
              return (
                <button key={f} onClick={() => { setForma(f); setParcelas(1); }} className={cx('flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-semibold transition', forma === f ? 'border-brand bg-brand/5 text-brand-ink ring-4 ring-brand/10' : 'border-line hover:bg-surface-2')}>
                  <I className="h-5 w-5" />
                  {f === 'debito' ? 'Débito' : f === 'credito' ? 'Crédito' : f === 'crediario' ? 'Crediário' : FORMAS_PAGAMENTO[f]}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <span className="label">{forma === 'dinheiro' ? 'Valor recebido em dinheiro' : 'Valor'}</span>
              <MoneyInput value={valor} onChange={setValor} autoFocus />
            </div>
            <button className="btn-outline" onClick={add}>Adicionar forma</button>
          </div>
          {forma === 'credito' && (
            <div>
              <span className="label">Parcelamento {settings.pdv.repassarJuros ? '(juros da maquininha repassados)' : '(sem juros)'}</span>
              <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pr-1">
                {simul.map((p) => (
                  <button key={p.n} onClick={() => setParcelas(p.n)} className={cx('text-left px-3 py-2 rounded-lg border text-xs', parcelas === p.n ? 'border-brand bg-brand/5' : 'border-line hover:bg-surface-2')}>
                    <b className="text-sm">{p.n}x</b> {money(p.parcela)}
                    <span className="block text-muted">{p.semJuros ? 'sem juros' : `total ${money(p.total)}`}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {forma === 'pix' && settings.loja.cnpj && <p className="text-xs text-muted">Chave Pix sugerida: CNPJ {settings.loja.cnpj}</p>}
        </div>
        <div className="rounded-2xl bg-surface-2 border border-line p-4 space-y-3 self-start">
          <div className="flex justify-between text-sm"><span className="text-muted">Total</span><b className="tabular-nums">{money(total)}</b></div>
          {acrescimoTotal > 0 && <div className="flex justify-between text-sm"><span className="text-muted">Juros cartão</span><b className="tabular-nums">+ {money(acrescimoTotal)}</b></div>}
          <div className="space-y-1.5">
            {pags.map((p, i) => (
              <div key={i} className="flex items-center gap-2 text-sm bg-surface rounded-lg px-2.5 py-1.5 border border-line">
                <span className="flex-1">{FORMAS_PAGAMENTO[p.forma]}{p.parcelas && p.parcelas > 1 ? ` ${p.parcelas}x` : ''}</span>
                <b className="tabular-nums">{money(p.valor)}</b>
                <button onClick={() => { setPags(pags.filter((_, j) => j !== i)); if (p.forma === 'dinheiro') setTroco(0); }} className="text-muted hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
          <div className="border-t border-line pt-3 flex justify-between">
            <span className="font-semibold">Restante</span>
            <b className={cx('text-xl tabular-nums', restante > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}>{money(restante)}</b>
          </div>
          {forma === 'dinheiro' && valor > restante && restante > 0 && (
            <div className="rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 p-3 text-sm flex justify-between"><span>Troco</span><b>{money(valor - restante)}</b></div>
          )}
          {troco > 0 && (
            <div className="rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 p-3 text-sm flex justify-between"><span>Troco a devolver</span><b>{money(troco)}</b></div>
          )}
        </div>
      </div>
    </Modal>
  );
}
