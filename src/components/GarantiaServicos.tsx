import { useState } from 'react';
import { CheckCircle2, ListChecks, Plus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import type { TermoServico } from '../lib/types';
import { useStore } from '../lib/store';
import { uid } from '../lib/format';
import { termosAplicaveis, termosServicoPadrao } from '../lib/garantiaServicos';
import { Field, Section, Toggle, confirmDialog, cx } from './ui';

/** Configurações › Garantias: um termo por tipo de serviço (tela, bateria…), editável pela loja. */
export function GarantiaPorServicoConfig() {
  const garantia = useStore((s) => s.settings.garantia);
  const setSettings = useStore((s) => s.setSettings);
  const termos = garantia.porServico || [];
  const [teste, setTeste] = useState('Troca de tela iPhone 11 + troca de bateria');

  const salvar = (porServico: TermoServico[]) => setSettings((s) => ({ ...s, garantia: { ...s.garantia, porServico } }));
  const mudar = (id: string, p: Partial<TermoServico>) => salvar(termos.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const aplicados = termosAplicaveis(termos, teste.split(/\+|,|\be\b/).map((x) => x.trim()));

  return (
    <Section title="Garantia por tipo de serviço" desc="A garantia impressa traz só os termos dos serviços feitos na OS (pelas palavras das peças e serviços lançados)" icon={ListChecks}
      actions={
        <div className="flex gap-2">
          <button className="btn-ghost btn-sm" onClick={async () => { if (await confirmDialog({ title: 'Restaurar os termos padrão?', text: 'Os textos e prazos editados por tipo de serviço voltam ao padrão.', confirm: 'Restaurar', danger: true })) salvar(termosServicoPadrao()); }}>
            <RotateCcw className="h-3.5 w-3.5" /> Restaurar padrão
          </button>
          <button className="btn-primary btn-sm" onClick={() => salvar([...termos, { id: uid(), nome: 'Novo serviço', palavras: '', dias: 0, termo: '', ativo: true }])} data-novo-termo>
            <Plus className="h-3.5 w-3.5" /> Tipo de serviço
          </button>
        </div>
      }>
      <div className="rounded-xl bg-surface-2 p-3.5 mb-5">
        <Field label="Experimente: escreva os serviços como lançaria na OS" hint="Separe vários serviços com + ou vírgula">
          <input className="input" value={teste} onChange={(e) => setTeste(e.target.value)} data-testar-termos />
        </Field>
        <div className="flex flex-wrap items-center gap-2 mt-2.5 text-[13px]" data-resultado-termos>
          <span className="text-muted">A garantia vai trazer:</span>
          {aplicados.length ? aplicados.map((a) => <span key={a.termo.id} className="chip bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> {a.termo.nome}</span>) : <span className="chip bg-black/5 dark:bg-white/10 text-muted">só o termo geral</span>}
        </div>
      </div>

      <div className="space-y-4" data-lista-termos>
        {termos.map((t) => (
          <div key={t.id} className={cx('rounded-2xl border p-4', t.ativo ? 'border-line' : 'border-dashed border-line opacity-70')} data-termo={t.id}>
            <div className="grid md:grid-cols-[1fr_140px_auto_auto] gap-3 items-end">
              <Field label="Nome (aparece na garantia)"><input className="input" value={t.nome} onChange={(e) => mudar(t.id, { nome: e.target.value })} data-termo-nome /></Field>
              <Field label="Prazo (dias)" hint="0 = prazo da OS"><input className="input" type="number" min={0} value={t.dias} onChange={(e) => mudar(t.id, { dias: Math.max(0, Number(e.target.value) || 0) })} data-termo-dias /></Field>
              <div className="pb-2"><Toggle checked={t.ativo} onChange={(v) => mudar(t.id, { ativo: v })} label="Ativo" /></div>
              <button className="btn-icon btn-ghost !h-9 !w-9 mb-0.5 text-rose-600 dark:text-rose-400" title={`Remover ${t.nome}`} aria-label={`Remover ${t.nome}`}
                onClick={async () => { if (await confirmDialog({ title: `Remover "${t.nome}"?`, confirm: 'Remover', danger: true })) salvar(termos.filter((x) => x.id !== t.id)); }}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <Field className="mt-3" label="Palavras que identificam este serviço" hint="Separadas por vírgula. Basta uma aparecer na descrição da peça ou do serviço (acentos não importam).">
              <input className="input" value={t.palavras} onChange={(e) => mudar(t.id, { palavras: e.target.value })} placeholder="Ex.: tela, display, lcd" data-termo-palavras />
            </Field>
            <Field className="mt-3" label="Termo de garantia deste serviço" hint="Um parágrafo por linha. Vai impresso no termo de garantia quando o serviço for feito.">
              <textarea className="input" rows={5} value={t.termo} onChange={(e) => mudar(t.id, { termo: e.target.value })} data-termo-texto />
            </Field>
          </div>
        ))}
      </div>

      <div className="mt-5 pt-4 border-t border-line/70">
        <Toggle checked={garantia.condicoesGerais !== false} onChange={(v) => setSettings((s) => ({ ...s, garantia: { ...s.garantia, condicoesGerais: v } }))}
          label="Imprimir também as condições gerais" desc="Os termos de garantia de serviços (abaixo) vão junto, depois dos termos específicos" />
      </div>
      <p className="text-[12px] text-muted mt-3 flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Quando nenhum tipo de serviço é reconhecido, a garantia sai com o prazo da OS e as condições gerais.</p>
    </Section>
  );
}
