import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, LayoutGrid, PenTool, Plus, Printer, RefreshCw, Rows3, Trash2, FileText, Receipt, Tag, ShieldCheck, Store, Wrench } from 'lucide-react';
import { useStore } from '../lib/store';
import type { DocTipo, Impressora, OS, TipoImpressora, Venda, Produto } from '../lib/types';
import { desktop, isDesktop } from '../lib/bridge';
import type { SystemPrinter } from '../lib/bridge';
import { nowISO, uid } from '../lib/format';
import { CHECKLIST_PADRAO } from '../lib/defaults';
import { DOC_LABEL, imprimir } from '../print/engine';
import * as T from '../print/templates';
import { AbasLaterais, Empty, Field, PageHeader, SubAbas, Toggle, confirmDialog, cx, toast, useSecoes, type AbaLateral } from '../components/ui';
import { EditorLayoutDoc } from '../components/EditorImpressao';
import { ImpressorasDoComputador } from '../components/ImpressorasDoComputador';
import { Designer } from '../components/Designer';

const TIPOS: Record<TipoImpressora, { label: string; desc: string }> = {
  a4: { label: 'A4 / Carta', desc: 'Jato de tinta ou laser' },
  termica80: { label: 'Térmica 80mm', desc: 'Bobina (Epson, Elgin, Bematech...)' },
  termica58: { label: 'Térmica 58mm', desc: 'Bobina estreita / portátil' },
  etiqueta: { label: 'Etiquetas', desc: 'Zebra, Argox, Elgin L42...' },
};

const ETIQUETAS = [[40, 60], [60, 40], [50, 30], [40, 25], [100, 50], [30, 20], [100, 150]];

const DOC_ICON: Record<DocTipo, typeof Printer> = { os: Wrench, etiqueta: Tag, garantia: ShieldCheck, cupom: Receipt, recibo: FileText, etiquetaProduto: Tag, catalogo: Store };

type Aba = 'impressoras' | 'etiqueta' | 'os' | 'garantia' | `imp-${string}`;

const ICONE_TIPO: Record<TipoImpressora, typeof Printer> = { a4: Printer, termica80: Receipt, termica58: Receipt, etiqueta: Tag };

export default function Impressoras() {
  const { impressoras, upsert, remove } = useStore();
  const [sys, setSys] = useState<SystemPrinter[]>([]);
  const carregar = () => desktop()?.printers.list().then(setSys);
  useEffect(() => {
    carregar();
  }, []);

  // o catálogo de vitrine saiu do programa: o documento não aparece mais aqui
  const cobertura = (Object.keys(DOC_LABEL) as DocTipo[]).filter((d) => d !== 'catalogo').map((d) => ({ d, imps: impressoras.filter((i) => i.ativa && i.documentos.includes(d)) }));
  // cada impressora tem a sua aba; os modelos de impressão ficam num grupo separado
  const abas: AbaLateral<Aba>[] = [
    { id: 'impressoras', label: 'Visão geral', icon: LayoutGrid, desc: 'Para onde vai cada documento', grupo: 'Impressoras', count: cobertura.filter((c) => !c.imps.length).length || undefined, tom: 'atencao' },
    ...impressoras.map((i): AbaLateral<Aba> => ({ id: `imp-${i.id}`, label: i.apelido || 'Sem nome', icon: ICONE_TIPO[i.tipo], desc: `${TIPOS[i.tipo].label}${i.ativa ? '' : ' · desligada'}`, apagada: !i.ativa })),
    { id: 'etiqueta', label: 'Etiqueta da OS', icon: Tag, desc: 'Editor livre', grupo: 'Modelos de impressão' },
    { id: 'os', label: 'Ordem de serviço', icon: Wrench, desc: 'Editor livre e blocos' },
    { id: 'garantia', label: 'Garantia', icon: ShieldCheck, desc: 'Editor livre e blocos' },
  ];
  const sec = useSecoes<Aba>(abas.map((a) => a.id), 'impressoras', { limpar: ['sub'] });
  const nova = () => {
    const id = uid();
    upsert('impressoras', { id, apelido: 'Nova impressora', deviceName: '', tipo: 'a4', larguraMm: 210, alturaMm: 297, margemMm: 10, documentos: [], copias: 1, silenciosa: false, ativa: true });
    sec.ir(`imp-${id}`);
  };
  const aberta = impressoras.find((i) => sec.atual === `imp-${i.id}`);

  return (
    <div>
      <PageHeader title="Impressoras" subtitle="Conecte várias impressoras e defina qual imprime cada documento — OS, etiquetas, garantias e cupons" icon={Printer}
        actions={isDesktop() && <button className="btn-outline" onClick={carregar}><RefreshCw className="h-4 w-4" /> Detectar impressoras</button>} />

      <AbasLaterais titulo="Impressoras" abas={abas} atual={sec.atual} onChange={sec.ir} direcao={sec.direcao}
        rodape={<button className="btn-ghost btn-sm w-full xl:justify-start" onClick={nova}><Plus className="h-4 w-4" /> Adicionar impressora</button>}>
        {sec.atual === 'impressoras' && (
          <>
            <div className="card p-5">
              <h3 className="font-bold mb-1">Para onde vai cada documento</h3>
              <p className="text-[12.5px] text-muted mb-3">Clique numa impressora para mudar o que ela imprime. "Testar" abre a prévia com a logo da loja.</p>
              <div className="grid sm:grid-cols-2 2xl:grid-cols-3 gap-2" data-cobertura>
                {cobertura.map(({ d, imps }) => {
                  const I = DOC_ICON[d];
                  return (
                    <div key={d} className={cx('rounded-xl border p-3 flex items-start gap-2.5', imps.length ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-amber-500/30 bg-amber-500/5')} data-cobertura-doc={d}>
                      <I className={cx('h-4 w-4 mt-0.5 shrink-0', imps.length ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')} />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold">{DOC_LABEL[d]}</div>
                        {imps.length ? (
                          <div className="flex flex-wrap gap-x-1.5 text-[11.5px]">
                            {imps.map((i) => <button key={i.id} className="text-brand-ink hover:underline truncate max-w-full" onClick={() => sec.ir(`imp-${i.id}`)}>{i.apelido}</button>)}
                          </div>
                        ) : (
                          <div className="text-[11.5px] text-muted">Sem impressora — usa o diálogo</div>
                        )}
                      </div>
                      <button className="btn-ghost btn-sm !h-7 !px-2 shrink-0" data-teste={d} title={`Imprimir teste — ${DOC_LABEL[d]}`} onClick={() => teste(d, imps[0]?.id)}><Printer className="h-3.5 w-3.5" /> Testar</button>
                    </div>
                  );
                })}
              </div>
              {!isDesktop() && <p className="text-xs text-muted mt-3">No navegador a impressão abre o diálogo do sistema (escolha a impressora lá). No aplicativo desktop as impressoras são detectadas automaticamente e é possível imprimir direto, sem diálogo.</p>}
            </div>
            <ImpressorasDoComputador nomes={sys.map((p) => p.name)} onAtualizar={carregar} />
            {impressoras.length === 0 && <div className="card"><Empty icon={Printer} title="Nenhuma impressora" text="Adicione a impressora de etiquetas, a térmica e a de folha A4." action={<button className="btn-primary" onClick={nova}><Plus className="h-4 w-4" /> Adicionar</button>} /></div>}
          </>
        )}
        {aberta && (
          <PrinterCard key={aberta.id} imp={aberta} sys={sys} onChange={(p) => upsert('impressoras', p)}
            onDelete={async () => { if (await confirmDialog({ title: `Remover "${aberta.apelido}"?`, danger: true, confirm: 'Remover' })) remove('impressoras', aberta.id); }}
            onDuplicate={() => { const id = uid(); upsert('impressoras', { ...aberta, id, apelido: aberta.apelido + ' (cópia)' }); sec.ir(`imp-${id}`); }} />
        )}
        {sec.atual === 'etiqueta' && <Designer doc="etiqueta" />}
        {(sec.atual === 'os' || sec.atual === 'garantia') && <ModeloDoc key={sec.atual} doc={sec.atual} />}
      </AbasLaterais>
    </div>
  );
}

/** OS e garantia: o editor livre (folha A4) e a ordem dos blocos (térmica e A4 sem modelo livre) em subabas. */
function ModeloDoc({ doc }: { doc: 'os' | 'garantia' }) {
  const sub = useSecoes<'livre' | 'blocos'>(['livre', 'blocos'], 'livre', { param: 'sub' });
  return (
    <SubAbas atual={sub.atual} onChange={sub.ir} direcao={sub.direcao}
      abas={[{ id: 'livre', label: 'Editor livre', icon: PenTool }, { id: 'blocos', label: 'Blocos (A4 e térmica)', icon: Rows3 }]}>
      {sub.atual === 'livre' ? <Designer doc={doc} /> : <EditorLayoutDoc doc={doc} />}
    </SubAbas>
  );
}

function PrinterCard({ imp, sys, onChange, onDelete, onDuplicate }: { imp: Impressora; sys: SystemPrinter[]; onChange: (p: Impressora) => void; onDelete: () => void; onDuplicate: () => void }) {
  const set = <K extends keyof Impressora>(k: K, v: Impressora[K]) => onChange({ ...imp, [k]: v });
  const setTipo = (t: TipoImpressora) => {
    const dims = t === 'a4' ? { larguraMm: 210, alturaMm: 297, margemMm: 10 } : t === 'termica80' ? { larguraMm: 80, alturaMm: 0, margemMm: 3 } : t === 'termica58' ? { larguraMm: 58, alturaMm: 0, margemMm: 2 } : { larguraMm: 40, alturaMm: 60, margemMm: 1.5 };
    const docs: DocTipo[] = t === 'a4' ? ['os', 'garantia', 'recibo'] : t === 'etiqueta' ? ['etiqueta', 'etiquetaProduto'] : ['cupom'];
    onChange({ ...imp, tipo: t, ...dims, documentos: docs });
  };
  const permitidos: DocTipo[] = imp.tipo === 'etiqueta' ? ['etiqueta', 'etiquetaProduto'] : imp.tipo === 'a4' ? ['os', 'garantia', 'recibo', 'cupom'] : ['cupom', 'os', 'garantia'];
  const Icone = ICONE_TIPO[imp.tipo];

  return (
    <div className={cx('card overflow-hidden transition-opacity', !imp.ativa && 'opacity-70')} data-impressora={imp.id}>
      <div className="p-5 border-b border-line flex items-center gap-3">
        <div className="h-11 w-11 rounded-xl brand-gradient text-brand-fg grid place-items-center shrink-0"><Icone className="h-5 w-5" /></div>
        <input className="flex-1 min-w-0 bg-transparent font-bold text-lg outline-none border-b border-transparent focus:border-brand" aria-label="Nome da impressora" value={imp.apelido} onChange={(e) => set('apelido', e.target.value)} data-apelido />
        <Toggle checked={imp.ativa} onChange={(v) => set('ativa', v)} label="Ligada" />
        <button className="btn-icon btn-ghost" title="Duplicar" onClick={onDuplicate}><Copy className="h-4 w-4" /></button>
        <button className="btn-icon btn-ghost text-rose-500" title="Remover" onClick={onDelete}><Trash2 className="h-4 w-4" /></button>
      </div>
      <div className="p-5 grid xl:grid-cols-2 gap-x-8 gap-y-5">
        <div className="space-y-5">
          <div>
            <span className="label">Tipo de impressora</span>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(TIPOS) as TipoImpressora[]).map((t) => (
                <button key={t} onClick={() => setTipo(t)} aria-pressed={imp.tipo === t} className={cx('p-2.5 rounded-xl border text-left transition', imp.tipo === t ? 'border-brand bg-brand/5 ring-4 ring-brand/10' : 'border-line hover:bg-surface-2')}>
                  <div className="text-xs font-bold">{TIPOS[t].label}</div>
                  <div className="text-[11px] text-muted leading-tight">{TIPOS[t].desc}</div>
                </button>
              ))}
            </div>
          </div>
          <Field label="Impressora do sistema" hint={isDesktop() ? 'Deixe em branco para escolher no diálogo a cada impressão.' : 'Disponível no aplicativo desktop.'}>
            {sys.length ? (
              <select className="input" value={imp.deviceName} onChange={(e) => set('deviceName', e.target.value)}>
                <option value="">— Diálogo do sistema —</option>
                {sys.map((p) => <option key={p.name} value={p.name}>{p.displayName}{p.isDefault ? ' (padrão)' : ''}</option>)}
                {imp.deviceName && !sys.some((p) => p.name === imp.deviceName) && <option value={imp.deviceName}>{imp.deviceName} (não encontrada)</option>}
              </select>
            ) : (
              <input className="input" value={imp.deviceName} onChange={(e) => set('deviceName', e.target.value)} placeholder="Nome exato da impressora no Windows/macOS" />
            )}
          </Field>
          {imp.tipo === 'etiqueta' ? (
            <div>
              <span className="label">Tamanho da etiqueta (largura × altura)</span>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {ETIQUETAS.map(([w, h]) => <button key={`${w}x${h}`} onClick={() => onChange({ ...imp, larguraMm: w, alturaMm: h })} className={cx('chip border', imp.larguraMm === w && imp.alturaMm === h ? 'bg-brand text-brand-fg border-brand' : 'bg-surface border-line')}>{w}×{h}mm</button>)}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Largura (mm)"><input className="input" type="number" value={imp.larguraMm} onChange={(e) => set('larguraMm', Number(e.target.value))} /></Field>
                <Field label="Altura (mm)"><input className="input" type="number" value={imp.alturaMm} onChange={(e) => set('alturaMm', Number(e.target.value))} /></Field>
                <Field label="Margem (mm)"><input className="input" type="number" step="0.5" value={imp.margemMm} onChange={(e) => set('margemMm', Number(e.target.value))} /></Field>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              <Field label="Largura do papel (mm)"><input className="input" type="number" value={imp.larguraMm} onChange={(e) => set('larguraMm', Number(e.target.value))} /></Field>
              <Field label="Margem (mm)"><input className="input" type="number" step="0.5" value={imp.margemMm} onChange={(e) => set('margemMm', Number(e.target.value))} /></Field>
              <Field label="Cópias"><input className="input" type="number" min={1} value={imp.copias} onChange={(e) => set('copias', Math.max(1, Number(e.target.value)))} /></Field>
            </div>
          )}
        </div>
        <div className="space-y-5">
          <div>
            <span className="label">Documentos que esta impressora imprime</span>
            <div className="flex flex-wrap gap-1.5">
              {permitidos.map((d) => {
                const on = imp.documentos.includes(d);
                const I = DOC_ICON[d];
                return (
                  <button key={d} data-doc={d} aria-pressed={on} onClick={() => set('documentos', on ? imp.documentos.filter((x) => x !== d) : [...imp.documentos, d])} className={cx('chip border !py-1.5 !px-3 text-xs', on ? 'bg-brand text-brand-fg border-brand' : 'bg-surface border-line text-muted hover:text-ink')}>
                    {on ? <CheckCircle2 className="h-3.5 w-3.5" /> : <I className="h-3.5 w-3.5" />}{DOC_LABEL[d]}
                  </button>
                );
              })}
            </div>
          </div>
          <Toggle checked={imp.silenciosa} onChange={(v) => set('silenciosa', v)} label="Impressão direta (sem diálogo)" desc="Envia direto para a impressora selecionada. Cupons de venda saem automaticamente ao finalizar." />
          <div className="rounded-xl bg-surface-2 border border-line p-3.5">
            <span className="label">Imprimir teste</span>
            {imp.documentos.length ? (
              <div className="flex flex-wrap gap-2">
                {imp.documentos.filter((d) => d !== 'catalogo').map((d) => <button key={d} data-teste={d} className="btn-outline btn-sm" onClick={() => teste(d, imp.id)}><Printer className="h-3.5 w-3.5" /> {DOC_LABEL[d]}</button>)}
              </div>
            ) : (
              <p className="text-[12.5px] text-muted">Escolha acima os documentos desta impressora.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Documentos de exemplo para testar o layout com a logo da loja. */
function teste(doc: DocTipo, impressoraId?: string) {
  const st = useStore.getState();
  const ctx = { settings: st.settings, clientes: [{ id: 'x', nome: 'Cliente Exemplo da Silva', cpf: '12345678909', telefone: '11999998888', email: 'cliente@email.com', nascimento: '', endereco: 'Rua Exemplo, 100', cidade: 'São Paulo', observacoes: '', tags: [], origem: '', etapa: 'cliente' as const, criadoEm: nowISO(), interacoes: [] }], usuarios: st.usuarios };
  const os: OS = {
    id: 't', numero: 1234, criadaEm: nowISO(), atualizadaEm: nowISO(), entregueEm: nowISO(), clienteId: 'x', tecnicoId: st.usuarioId || undefined, atendenteId: st.usuarioId || undefined,
    aparelho: { tipo: 'celular', marca: 'Apple', modelo: 'iPhone 13 Pro', cor: 'Grafite', imei: '356789123456780', serial: 'F2LXK0ABC123', senhaTipo: 'padrao', senha: '', padrao: [1, 2, 3, 5, 7, 8, 9], acessorios: 'Capinha', estado: 'Riscos leves na lateral' },
    checklist: Object.fromEntries(CHECKLIST_PADRAO.map((c, i) => [c, i === 1 ? 'defeito' : 'ok'])), defeito: 'Tela quebrada após queda', laudo: 'Display OLED danificado, substituição necessária.', observacoes: '',
    itens: [{ id: '1', tipo: 'peca', descricao: 'Tela OLED iPhone 13 Pro', qtd: 1, preco: 1290, custo: 0 }, { id: '2', tipo: 'servico', descricao: 'Mão de obra', qtd: 1, preco: 80, custo: 0 }],
    desconto: 0, status: 'pronta', prioridade: 'normal', previsao: nowISO().slice(0, 10), garantiaDias: 90, pagamentos: [], sinal: 100, historico: [], fotos: [],
  };
  const venda: Venda = { id: 't', numero: 567, data: nowISO(), clienteId: 'x', vendedorId: st.usuarioId || undefined, itens: [{ descricao: 'iPhone 14 128GB Meia-noite (seminovo)', qtd: 1, preco: 3499, custo: 0, imei: '353456789012348', garantiaDias: 90 }, { descricao: 'Película 3D', qtd: 2, preco: 39.9, custo: 0, garantiaDias: 0 }], subtotal: 3578.8, desconto: 78.8, acrescimo: 0, total: 3500, pagamentos: [{ forma: 'pix', valor: 1500 }, { forma: 'credito', valor: 2000, parcelas: 10 }], status: 'concluida', obs: '' };
  const prod: Produto = { id: 't', sku: 'AP00042', codigoBarras: '', nome: 'iPhone 14 128GB Meia-noite', categoria: 'aparelho', marca: 'Apple', modelo: 'iPhone 14', custo: 0, preco: 3499, estoque: 1, estoqueMin: 0, localizacao: '', condicao: 'seminovo', armazenamento: '128GB', cor: 'Meia-noite', bateria: 89, fotos: [], descricao: '', noCatalogo: true, destaque: false, ativo: true, criadoEm: nowISO() };
  const map: Record<DocTipo, () => void> = {
    os: () => imprimir('os', 'Teste — OS', (f, pg) => T.docOS(ctx, os, f, pg), ['a4', 'termica'], impressoraId),
    etiqueta: () => imprimir('etiqueta', 'Teste — etiqueta OS', (_f, pg) => T.docEtiquetaOS(ctx, os, pg), ['etiqueta'], impressoraId),
    garantia: () => imprimir('garantia', 'Teste — garantia', (f, pg) => T.docGarantiaOS(ctx, os, f, pg), ['a4', 'termica'], impressoraId),
    cupom: () => imprimir('cupom', 'Teste — cupom', (_f, pg) => T.docCupom(ctx, venda, pg), undefined, impressoraId),
    recibo: () => imprimir('recibo', 'Teste — recibo', (_f, pg) => T.docRecibo(ctx, venda, pg), ['a4'], impressoraId),
    etiquetaProduto: () => imprimir('etiquetaProduto', 'Teste — etiqueta de preço', (_f, pg) => T.docEtiquetaProduto(ctx, prod, pg), ['etiqueta'], impressoraId),
    catalogo: () => imprimir('catalogo', 'Teste — catálogo', (_f, pg) => T.docCatalogo(ctx, [prod, { ...prod, id: '2', nome: 'Galaxy S24 Ultra 256GB', condicao: 'novo', preco: 6999 }], pg), ['a4'], impressoraId),
  };
  map[doc]();
  toast.info('Abrindo pré-visualização de teste.');
}
