import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Columns2, GripVertical, Minus, Plus, RectangleHorizontal, RotateCcw, FileText, ShieldCheck } from 'lucide-react';
import type { Alinhamento, BlocoDoc, DocEditavel, OS } from '../lib/types';
import { useStore } from '../lib/store';
import { BLOCOS, defBloco, layoutPadrao, mesclarLayout } from '../print/blocos';
import { paginaDe } from '../print/engine';
import type { Formato } from '../print/helpers';
import * as T from '../print/templates';
import { Section, cx } from './ui';

/* ------------------------------ Lista arrastável ------------------------------ */

/** Lista que reordena arrastando pela alça (⋮⋮). Também aceita teclado (setas) pela alça. */
export function ListaArrastavel<I extends { id: string }>({ itens, onOrdem, linha, rotulo }: { itens: I[]; onOrdem: (novos: I[]) => void; linha: (item: I, i: number) => ReactNode; rotulo: (item: I) => string }) {
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [alvo, setAlvo] = useState<number | null>(null);
  const mover = (de: number, para: number) => {
    if (de === para || para < 0 || para >= itens.length) return;
    const n = [...itens];
    const [x] = n.splice(de, 1);
    n.splice(para, 0, x);
    onOrdem(n);
  };
  return (
    <div className="divide-y divide-line/70 rounded-xl border border-line" role="list">
      {itens.map((it, i) => (
        <div key={it.id} role="listitem" data-item-arrastavel={it.id}
          onDragOver={(e) => { if (arrastando === null) return; e.preventDefault(); setAlvo(i); }}
          onDrop={(e) => { e.preventDefault(); if (arrastando !== null) mover(arrastando, i); setArrastando(null); setAlvo(null); }}
          className={cx('relative flex items-center gap-2 px-2 py-1.5 transition-colors', arrastando === i && 'opacity-40', alvo === i && arrastando !== null && arrastando !== i && 'bg-brand/[0.07]')}>
          {alvo === i && arrastando !== null && arrastando !== i && <span className={cx('absolute left-2 right-2 h-0.5 rounded bg-brand', arrastando > i ? '-top-px' : '-bottom-px')} />}
          <button type="button" draggable aria-label={`Arrastar ${rotulo(it)}`} title="Arraste para mudar a ordem (ou use as setas ↑ ↓)" data-alca
            onDragStart={(e) => { setArrastando(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.id); }}
            onDragEnd={() => { setArrastando(null); setAlvo(null); }}
            onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); mover(i, i - 1); } else if (e.key === 'ArrowDown') { e.preventDefault(); mover(i, i + 1); } }}
            className="h-8 w-6 grid place-items-center text-muted hover:text-ink cursor-grab active:cursor-grabbing rounded focus-visible:ring-2 focus-visible:ring-brand/50">
            <GripVertical className="h-4 w-4" />
          </button>
          {linha(it, i)}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------- Controles reutilizáveis ---------------------------- */

export function BotaoNegrito({ ativo, onChange, nome }: { ativo: boolean; onChange: (v: boolean) => void; nome: string }) {
  return (
    <button type="button" aria-pressed={ativo} aria-label={`Negrito em ${nome}`} title="Negrito" onClick={() => onChange(!ativo)} data-negrito
      className={cx('h-7 w-7 rounded-md grid place-items-center', ativo ? 'bg-brand text-brand-fg' : 'text-muted hover:bg-black/[0.05] dark:hover:bg-white/10')}>
      <Bold className="h-3.5 w-3.5" />
    </button>
  );
}

export function BotoesAlinhamento({ valor, onChange, nome }: { valor: Alinhamento | undefined; onChange: (v: Alinhamento) => void; nome: string }) {
  const atual = valor || 'esq';
  return (
    <div className="flex" role="radiogroup" aria-label={`Alinhamento de ${nome}`}>
      {([['esq', AlignLeft, 'À esquerda'], ['centro', AlignCenter, 'Centralizado'], ['dir', AlignRight, 'À direita']] as const).map(([v, I, l]) => (
        <button key={v} type="button" role="radio" aria-checked={atual === v} aria-label={l} title={l} onClick={() => onChange(v)} data-alinhar={v}
          className={cx('h-7 w-7 rounded-md grid place-items-center', atual === v ? 'bg-brand/10 text-brand-ink' : 'text-muted hover:bg-black/[0.05] dark:hover:bg-white/10')}>
          <I className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}

export function Tamanho({ valor, texto, onMenos, onMais, nome }: { valor: number; texto: string; onMenos: () => void; onMais: () => void; nome: string }) {
  return (
    <div className="flex items-center" title="Tamanho">
      <button type="button" className="btn-icon btn-ghost !h-7 !w-7" aria-label={`Diminuir ${nome}`} onClick={onMenos}><Minus className="h-3.5 w-3.5" /></button>
      <span className="w-14 text-center text-[12.5px] tabular-nums" data-tamanho data-valor={valor}>{texto}</span>
      <button type="button" className="btn-icon btn-ghost !h-7 !w-7" aria-label={`Aumentar ${nome}`} onClick={onMais}><Plus className="h-3.5 w-3.5" /></button>
    </div>
  );
}

/* --------------------------- Editor da OS e da garantia --------------------------- */

const EXEMPLO_OS = (): OS =>
  ({
    id: 'exemplo', numero: 1024, clienteId: 'cliente-exemplo', criadaEm: new Date().toISOString(), atualizadaEm: new Date().toISOString(), entregueEm: new Date().toISOString(), previsao: '', status: 'entregue', prioridade: 'normal',
    aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 12', cor: 'Azul', imei: '356789123456780', serial: '', senhaTipo: 'pin', senha: '1234', padrao: [], acessorios: 'Capinha', estado: 'Riscos leves na tampa' },
    defeito: 'Tela quebrada após queda', laudo: 'Display danificado. Substituição da tela.', checklist: {}, itens: [{ id: 'i', tipo: 'servico', descricao: 'Troca de tela', qtd: 1, preco: 389, custo: 0 }], desconto: 0, sinal: 0, pagamentos: [], garantiaDias: 90, historico: [], fotos: [], observacoes: '',
  }) as unknown as OS;

const ICONE: Record<DocEditavel, typeof FileText> = { os: FileText, garantia: ShieldCheck };
const NOME: Record<DocEditavel, string> = { os: 'Ordem de serviço', garantia: 'Termo de garantia' };

export function EditorLayoutDoc({ doc }: { doc: DocEditavel }) {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const ordens = useStore((s) => s.ordens);
  const clientes = useStore((s) => s.clientes);
  const usuarios = useStore((s) => s.usuarios);
  const impressoras = useStore((s) => s.impressoras);
  const layout = mesclarLayout(settings.layouts?.[doc], doc);
  const [fmt, setFmt] = useState<Formato>('a4');
  const [html, setHtml] = useState('');

  // a OS mais recente com serviços (mostra tudo preenchido); senão um exemplo
  const os = useMemo(() => [...ordens].filter((o) => o.itens.length).sort((a, b) => b.criadaEm.localeCompare(a.criadaEm))[0] || EXEMPLO_OS(), [ordens]);
  const imp = impressoras.find((i) => i.ativa && i.documentos.includes(doc) && (fmt === 'a4' ? i.tipo === 'a4' : i.tipo.startsWith('termica')));
  const pg = paginaDe(imp, fmt);

  useEffect(() => {
    let vivo = true;
    const lista = os.id === 'exemplo' ? [...clientes, { id: 'cliente-exemplo', nome: 'Maria Souza', telefone: '11987654321', cpf: '', email: '' } as (typeof clientes)[number]] : clientes;
    const ctx = { settings, clientes: lista, usuarios };
    void (doc === 'os' ? T.docOS(ctx, os, fmt, pg) : T.docGarantiaOS(ctx, os, fmt, pg)).then((h) => vivo && setHtml(h));
    return () => {
      vivo = false;
    };
  }, [settings, clientes, usuarios, os, doc, fmt, pg.widthMm, pg.heightMm]);

  const salvar = (blocos: BlocoDoc[]) => setSettings((s) => ({ ...s, layouts: { ...(s.layouts || { os: layoutPadrao('os'), garantia: layoutPadrao('garantia') }), [doc]: blocos } }));
  const mudar = (id: string, p: Partial<BlocoDoc>) => salvar(layout.map((b) => (b.id === id ? { ...b, ...p } : b)));

  // prévia: folha inteira reduzida para caber
  const wPx = pg.widthMm * 3.78;
  const escala = fmt === 'a4' ? 400 / wPx : Math.min(1.2, 320 / wPx);
  const Icone = ICONE[doc];

  return (
    <Section title={`${NOME[doc]} — organizar a impressão`} desc="Arraste pela alça para mudar a ordem. Tudo é salvo na hora e vale para as próximas impressões." icon={Icone}
      actions={<button className="btn-ghost btn-sm" onClick={() => salvar(layoutPadrao(doc))} data-layout-padrao><RotateCcw className="h-3.5 w-3.5" /> Padrão</button>}>
      <div className="grid xl:grid-cols-[1fr_auto] gap-6 items-start" data-editor-layout={doc}>
        <ListaArrastavel itens={layout} rotulo={(b) => defBloco(doc, b.id).nome} onOrdem={salvar}
          linha={(b) => {
            const def = defBloco(doc, b.id);
            const nome = def.nome;
            return (
              <div className={cx('flex-1 flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0', !b.ativo && 'opacity-55')} data-bloco-editor={b.id}>
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--brand))]" checked={b.ativo} onChange={(e) => mudar(b.id, { ativo: e.target.checked })} aria-label={`Mostrar ${nome}`} />
                <div className="flex-1 min-w-[150px]">
                  <div className="text-[13px] font-medium leading-tight">{nome}</div>
                  {def.titulo && (
                    <input className="mt-1 w-full bg-transparent border-b border-dashed border-line focus:border-brand outline-none text-[12.5px] py-0.5" value={b.titulo} placeholder={`Título: ${def.titulo}`}
                      onChange={(e) => mudar(b.id, { titulo: e.target.value })} aria-label={`Título de ${nome}`} data-titulo-bloco />
                  )}
                </div>
                <Tamanho nome={nome} valor={b.escala} texto={`${Math.round(b.escala * 100)}%`} onMenos={() => mudar(b.id, { escala: Math.max(0.6, +(b.escala - 0.1).toFixed(2)) })} onMais={() => mudar(b.id, { escala: Math.min(2, +(b.escala + 0.1).toFixed(2)) })} />
                <BotaoNegrito nome={nome} ativo={b.negrito} onChange={(v) => mudar(b.id, { negrito: v })} />
                <BotoesAlinhamento nome={nome} valor={b.alinhamento} onChange={(v) => mudar(b.id, { alinhamento: v })} />
                <button type="button" className={cx('h-7 w-7 rounded-md grid place-items-center', b.largura === 'metade' ? 'bg-brand/10 text-brand-ink' : 'text-muted hover:bg-black/[0.05] dark:hover:bg-white/10')}
                  title={b.largura === 'metade' ? 'Metade da largura (lado a lado) — clique para linha inteira' : 'Linha inteira — clique para metade (lado a lado)'} aria-label={`Largura de ${nome}: ${b.largura}`} data-largura={b.largura}
                  onClick={() => mudar(b.id, { largura: b.largura === 'metade' ? 'inteira' : 'metade' })}>
                  {b.largura === 'metade' ? <Columns2 className="h-3.5 w-3.5" /> : <RectangleHorizontal className="h-3.5 w-3.5" />}
                </button>
              </div>
            );
          }} />

        <div className="flex flex-col items-center gap-2">
          <div className="flex gap-1" role="radiogroup" aria-label="Formato da prévia">
            {(['a4', 'termica'] as const).map((f) => (
              <button key={f} role="radio" aria-checked={fmt === f} onClick={() => setFmt(f)} className={cx('btn-sm btn border', fmt === f ? 'border-brand bg-brand/5 text-brand-ink' : 'border-line')} data-formato-previa={f}>{f === 'a4' ? 'Folha A4' : 'Térmica'}</button>
            ))}
          </div>
          <div className="rounded-xl bg-surface-2 p-3 max-h-[640px] overflow-y-auto">
            <div className="bg-white shadow-pop" style={{ width: wPx * escala, height: (fmt === 'a4' ? 297 * 3.78 : 1400) * escala, overflow: 'hidden' }}>
              <iframe title={`Prévia — ${NOME[doc]}`} srcDoc={html} style={{ width: wPx, height: fmt === 'a4' ? 297 * 3.78 : 1400, border: 0, transform: `scale(${escala})`, transformOrigin: 'top left' }} data-previa-layout={doc} />
            </div>
          </div>
          <div className="text-[11.5px] text-muted">{os.id === 'exemplo' ? 'Exemplo' : `OS ${String(os.numero).padStart(6, '0')}`} · {fmt === 'a4' ? 'Largura em metade vale só na folha A4' : 'Na térmica os blocos ficam um embaixo do outro'}</div>
        </div>
      </div>
      <p className="text-[12px] text-muted mt-3">Blocos disponíveis: {BLOCOS[doc].map((b) => b.nome).join(' · ')}.</p>
    </Section>
  );
}
