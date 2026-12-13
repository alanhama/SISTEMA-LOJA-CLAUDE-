import { useMemo, useState } from 'react';
import { Plus, Trash2, Wrench } from 'lucide-react';
import { useStore } from '../../lib/store';
import type { ItemOS, Produto } from '../../lib/types';
import { money } from '../../lib/format';
import { SERVICOS_RAPIDOS, precoPorMargem, servePara } from '../../lib/pecas';
import { MoneyInput, cx } from '../ui';

/**
 * "O que fazer" na OS nova: um clique no serviço (Tela, Bateria…) traz a peça do estoque que serve no modelo do
 * aparelho, já com o preço. Sem peça no estoque, a linha entra como "peça que não tenho" e vai para a lista de pedidos.
 */
export function ServicoRapido({ modelo, itens, onAdd, onUpd, onRemove }: {
  modelo: string;
  itens: ItemOS[];
  onAdd: (it: Partial<ItemOS>) => void;
  onUpd: (id: string, patch: Partial<ItemOS>) => void;
  onRemove: (id: string) => void;
}) {
  const produtos = useStore((s) => s.produtos);
  const margem = useStore((s) => s.settings.estoque?.margemPadraoPct ?? 100);
  const [escolhendo, setEscolhendo] = useState<string | null>(null);
  const preco = (p: Produto) => p.preco || precoPorMargem(p.custo, margem);
  const opcoes = useMemo(() => {
    const s = SERVICOS_RAPIDOS.find((x) => x.id === escolhendo);
    if (!s?.tipoPeca) return [];
    return produtos.filter((p) => p.ativo && p.tipoPeca === s.tipoPeca && servePara(p, modelo)).sort((a, b) => b.estoque - a.estoque);
  }, [escolhendo, produtos, modelo]);
  const servico = SERVICOS_RAPIDOS.find((x) => x.id === escolhendo);

  const clicar = (id: string) => {
    const s = SERVICOS_RAPIDOS.find((x) => x.id === id)!;
    if (s.semPeca) {
      onAdd({ tipo: 'servico', descricao: s.label, preco: 0 });
      return;
    }
    setEscolhendo(escolhendo === id ? null : id);
  };
  const usar = (p: Produto) => {
    onAdd({ tipo: 'peca', produtoId: p.id, descricao: p.nome, preco: preco(p), custo: p.custo, qualidade: p.qualidade });
    setEscolhendo(null);
  };
  const semEstoque = () => {
    onAdd({ tipo: 'peca', descricao: `${servico!.label} ${modelo}`.trim(), preco: 0 });
    setEscolhendo(null);
  };
  const total = itens.reduce((t, i) => t + i.qtd * i.preco, 0);

  return (
    <div className="space-y-3" data-servico-rapido>
      <div className="flex flex-wrap gap-1.5">
        {SERVICOS_RAPIDOS.map((s) => (
          <button key={s.id} type="button" onClick={() => clicar(s.id)} data-servico={s.id}
            className={cx('chip cursor-pointer !py-1.5 !px-3 text-[13px]', escolhendo === s.id ? 'bg-brand text-brand-fg' : 'bg-surface border border-line hover:border-brand/50')}>
            <Plus className="h-3.5 w-3.5" /> {s.label}
          </button>
        ))}
        <button type="button" onClick={() => onAdd({ tipo: 'servico', descricao: '', preco: 0 })} className="chip cursor-pointer !py-1.5 !px-3 text-[13px] bg-surface border border-line hover:border-brand/50" data-servico="outro">
          <Plus className="h-3.5 w-3.5" /> Outro
        </button>
      </div>

      {servico && (
        <div className="rounded-xl border border-brand/30 bg-brand/[0.04] p-3 space-y-2" data-opcoes-peca>
          <div className="text-[12.5px] text-muted">{modelo ? <>{servico.label} para <b className="text-ink">{modelo}</b>: escolha a peça</> : 'Informe o modelo do aparelho para achar a peça no estoque.'}</div>
          {opcoes.map((p) => (
            <button key={p.id} type="button" onClick={() => usar(p)} className="w-full flex items-center gap-3 rounded-lg bg-surface border border-line hover:border-brand/50 px-3 py-2 text-left" data-opcao-peca={p.id}>
              <span className="flex-1 min-w-0"><span className="font-semibold text-[13.5px] block truncate">{p.nome}</span><span className="text-[12px] text-muted">{p.qualidade || 'sem qualidade informada'} · {p.estoque > 0 ? `${p.estoque} no estoque` : 'sem estoque (vai para a lista de pedidos)'}</span></span>
              <b className="tabular-nums">{money(preco(p))}</b>
            </button>
          ))}
          <button type="button" onClick={semEstoque} className="w-full rounded-lg border border-dashed border-line hover:border-brand/50 px-3 py-2 text-left text-[13px]" data-peca-pedir>
            {opcoes.length ? 'Outra peça (não tenho no estoque)' : `Não tenho no estoque — ${servico.label} ${modelo}`.trim()} <span className="text-muted">· entra na lista de pedidos</span>
          </button>
        </div>
      )}

      {itens.length > 0 && (
        <div className="rounded-xl border border-line divide-y divide-line/70">
          {itens.map((i) => (
            <div key={i.id} className="flex items-center gap-2 px-3 py-2" data-item-os={i.id}>
              <Wrench className="h-4 w-4 text-brand-ink shrink-0" />
              <input className="input !h-9 flex-1 min-w-0" value={i.descricao} onChange={(e) => onUpd(i.id, { descricao: e.target.value })} placeholder="O que vai ser feito" aria-label="Serviço" />
              {i.qualidade && <span className="chip bg-brand/10 text-brand-ink shrink-0">{i.qualidade}</span>}
              <MoneyInput className="!w-32 shrink-0" value={i.preco} onChange={(v) => onUpd(i.id, { preco: v })} />
              <button type="button" className="btn-icon btn-ghost !h-8 !w-8 text-rose-500 shrink-0" aria-label={`Tirar ${i.descricao || 'item'}`} onClick={() => onRemove(i.id)}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <div className="flex justify-between px-3 py-2 text-sm"><span className="text-muted">Total</span><b className="tabular-nums" data-total-os>{money(total)}</b></div>
        </div>
      )}
    </div>
  );
}
