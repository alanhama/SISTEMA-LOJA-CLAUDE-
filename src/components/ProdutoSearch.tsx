import { forwardRef, useMemo, useState } from 'react';
import { Package, Smartphone, Wrench } from 'lucide-react';
import { useStore } from '../lib/store';
import type { Categoria, Produto } from '../lib/types';
import { matches, money, onlyDigits } from '../lib/format';
import { cx } from './ui';

export const ProdutoSearch = forwardRef<HTMLInputElement, {
  onPick: (p: Produto) => void;
  categorias?: Categoria[];
  placeholder?: string;
  autoFocus?: boolean;
  somenteComEstoque?: boolean;
}>(function ProdutoSearch({ onPick, categorias, placeholder, autoFocus, somenteComEstoque }, ref) {
  const produtos = useStore((s) => s.produtos);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const res = useMemo(() => {
    if (!q.trim()) return [];
    return produtos
      .filter((p) => p.ativo && (!categorias || categorias.includes(p.categoria)) && (!somenteComEstoque || p.estoque > 0))
      .filter((p) => matches(q, p.nome, p.sku, p.codigoBarras, p.imei, p.imei2, p.serial, p.modelo, p.marca))
      .slice(0, 10);
  }, [q, produtos, categorias, somenteComEstoque]);

  const pick = (p: Produto) => {
    onPick(p);
    setQ('');
    setOpen(false);
  };

  const Icon = (c: Categoria) => (c === 'aparelho' ? Smartphone : c === 'peca' ? Wrench : Package);

  return (
    <div className="relative">
      <input ref={ref} autoFocus={autoFocus} className="input !h-12 !text-base" value={q} placeholder={placeholder || 'Buscar produto, código de barras, SKU ou IMEI...'}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setSel(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(res.length - 1, s + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
          if (e.key === 'Enter') {
            e.preventDefault();
            // leitor de código de barras: correspondência exata tem prioridade
            const d = onlyDigits(q);
            const exato = produtos.find((p) => p.ativo && (p.codigoBarras === q.trim() || p.sku === q.trim().toUpperCase() || (d.length >= 14 && (p.imei === d || p.imei2 === d))));
            if (exato) pick(exato);
            else if (res[sel]) pick(res[sel]);
          }
          if (e.key === 'Escape') setOpen(false);
        }} />
      {open && res.length > 0 && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute z-20 left-0 right-0 top-14 card shadow-pop p-1.5 max-h-80 overflow-y-auto animate-scale-in">
            {res.map((p, i) => {
              const I = Icon(p.categoria);
              return (
                <button type="button" key={p.id} onMouseEnter={() => setSel(i)} onClick={() => pick(p)} className={cx('w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left', sel === i ? 'bg-brand/10' : 'hover:bg-surface-2')}>
                  {p.fotos[0] ? <img src={p.fotos[0]} className="h-10 w-10 rounded-lg object-cover" /> : <span className="h-10 w-10 rounded-lg bg-surface-2 grid place-items-center"><I className="h-5 w-5 text-muted" /></span>}
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold truncate">{p.nome}</span>
                    <span className="block text-xs text-muted truncate">{p.sku}{p.imei ? ` • IMEI ${p.imei}` : ''} • estoque {p.estoque}</span>
                  </span>
                  <span className="text-sm font-bold tabular-nums">{p.categoria === 'peca' ? money(p.custo) : money(p.preco)}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
});
