import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Download, Loader2, Printer, Settings2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { DocTipo, Impressora } from '../lib/types';
import { useStore } from '../lib/store';
import { desktop, isDesktop } from '../lib/bridge';
import { Modal, toast } from '../components/ui';
import type { Formato, Pagina } from './helpers';

export const DOC_LABEL: Record<DocTipo, string> = {
  os: 'Ordem de serviço',
  etiqueta: 'Etiqueta de OS',
  garantia: 'Termo de garantia',
  cupom: 'Cupom de venda (térmica)',
  recibo: 'Recibo de venda (A4)',
  etiquetaProduto: 'Etiqueta de preço / produto',
  catalogo: 'Catálogo de produtos',
};

export type Builder = (fmt: Formato, pg: Pagina) => Promise<string>;

interface Job {
  doc: DocTipo;
  titulo: string;
  build: Builder;
  formatos?: Formato[]; // formatos suportados (padrão: todos)
  impressoraId?: string; // impressora pré-selecionada (ex.: "imprimir teste" de uma impressora específica)
}

const usePrintJob = create<{ job: Job | null; open: (j: Job) => void; close: () => void }>((set) => ({
  job: null,
  open: (job) => set({ job }),
  close: () => set({ job: null }),
}));

export const formatoDe = (imp?: Impressora): Formato =>
  !imp ? 'a4' : imp.tipo === 'a4' ? 'a4' : imp.tipo === 'etiqueta' ? 'etiqueta' : 'termica';

export const paginaDe = (imp?: Impressora, fmtFallback: Formato = 'a4'): Pagina => {
  if (!imp) return fmtFallback === 'termica' ? { widthMm: 80, heightMm: 0, margemMm: 3 } : fmtFallback === 'etiqueta' ? { widthMm: 50, heightMm: 30, margemMm: 1.5 } : { widthMm: 210, heightMm: 297, margemMm: 10 };
  if (imp.tipo === 'a4') return { widthMm: imp.larguraMm || 210, heightMm: imp.alturaMm || 297, margemMm: imp.margemMm };
  if (imp.tipo === 'termica80') return { widthMm: imp.larguraMm || 80, heightMm: 0, margemMm: imp.margemMm };
  if (imp.tipo === 'termica58') return { widthMm: imp.larguraMm || 58, heightMm: 0, margemMm: imp.margemMm };
  return { widthMm: imp.larguraMm || 50, heightMm: imp.alturaMm || 30, margemMm: imp.margemMm };
};

/** Abre a central de impressão com pré-visualização e escolha da impressora. */
export const imprimir = (doc: DocTipo, titulo: string, build: Builder, formatos?: Formato[], impressoraId?: string) =>
  usePrintJob.getState().open({ doc, titulo, build, formatos, impressoraId });

/**
 * Imprime direto na impressora escolhida para o documento em Impressoras — sem pré-visualização e sem perguntar
 * nada (só o aviso "Enviado para…"). Sem impressora configurada (ou no navegador), abre a central de impressão.
 */
export async function imprimirDireto(doc: DocTipo, titulo: string, build: Builder, formatos?: Formato[]) {
  const imps = useStore.getState().impressoras.filter((i) => i.ativa && i.documentos.includes(doc));
  if (!imps.length || !isDesktop()) return imprimir(doc, titulo, build, formatos);
  await enviar(imps[0], build, undefined, true);
}

async function enviar(imp: Impressora | undefined, build: Builder, overrideFmt?: Formato, semDialogo = false) {
  const fmt = overrideFmt || formatoDe(imp);
  const pg = imp && formatoDe(imp) === fmt ? paginaDe(imp) : paginaDe(undefined, fmt);
  const html = await build(fmt, pg);
  const d = desktop();
  if (d) {
    const r = await d.printers.print({ html, deviceName: imp?.deviceName, silent: semDialogo || imp?.silenciosa, copies: imp?.copias, widthMm: pg.widthMm, heightMm: pg.heightMm || undefined });
    if (r.ok) toast.success(`Enviado para ${imp?.apelido || 'impressora'}`);
    else if (r.erro && r.erro !== 'cancelled') toast.error(`Falha na impressão: ${r.erro}`);
    return;
  }
  browserPrint(html, pg);
}

/** Impressão no navegador (modo web): usa um iframe oculto e o diálogo do sistema. */
export function browserPrint(html: string, pg: Pagina) {
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  const go = () => {
    if (!pg.heightMm) {
      const h = Math.ceil((doc.documentElement.scrollHeight * 25.4) / 96) + 4;
      const st = doc.createElement('style');
      st.textContent = `@page { size: ${pg.widthMm}mm ${h}mm; margin: 0 }`;
      doc.head.appendChild(st);
    }
    iframe.contentWindow!.focus();
    iframe.contentWindow!.print();
    setTimeout(() => iframe.remove(), 1500);
  };
  const imgs = Array.from(doc.images);
  Promise.all(imgs.map((i) => (i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r))))).then(() => setTimeout(go, 150));
}

export function PrintCenter() {
  const { job, close } = usePrintJob();
  const impressoras = useStore((s) => s.impressoras);
  const nav = useNavigate();
  const candidatas = useMemo(() => (job ? impressoras.filter((i) => i.ativa && i.documentos.includes(job.doc)) : []), [job, impressoras]);
  const todas = useMemo(() => impressoras.filter((i) => i.ativa), [impressoras]);
  const [impId, setImpId] = useState<string>('');
  const [fmt, setFmt] = useState<Formato>('a4');
  const [html, setHtml] = useState('');
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  const imp = todas.find((i) => i.id === impId);
  const permitidos = job?.formatos || (['a4', 'termica', 'etiqueta'] as Formato[]);

  useEffect(() => {
    if (!job) return;
    const first = todas.find((i) => i.id === job.impressoraId) || candidatas[0];
    setImpId(first?.id || '');
    const f = formatoDe(first);
    setFmt(permitidos.includes(f) ? f : permitidos[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job]);

  const pg = imp && formatoDe(imp) === fmt ? paginaDe(imp) : paginaDe(undefined, fmt);

  useEffect(() => {
    if (!job) return;
    let alive = true;
    job.build(fmt, pg).then((h) => alive && setHtml(h));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job, fmt, impId]);

  if (!job) return null;

  const onPrint = async () => {
    setBusy(true);
    try {
      await enviar(imp, job.build, fmt);
      close();
    } finally {
      setBusy(false);
    }
  };

  const onPDF = async () => {
    const d = desktop();
    if (!d) return browserPrint(html, pg);
    setBusy(true);
    try {
      await d.printers.pdf({ html, widthMm: pg.widthMm, heightMm: pg.heightMm || undefined, nome: `${job.titulo}.pdf` });
    } finally {
      setBusy(false);
    }
  };

  const previewW = Math.ceil((pg.widthMm * 96) / 25.4); // para cima: sem barra de rolagem por fração de pixel
  // etiquetas e bobinas ganham zoom para facilitar a conferência
  const scale = Math.min(620 / previewW, pg.heightMm && pg.widthMm < 120 ? 3 : pg.widthMm < 120 ? 1.6 : 1);

  return (
    <Modal open onClose={close} size="xl" icon={Printer} title={`Imprimir — ${job.titulo}`} subtitle={DOC_LABEL[job.doc]}
      footer={
        <>
          <button className="btn-ghost mr-auto" onClick={() => { close(); nav('/impressoras'); }}>
            <Settings2 className="h-4 w-4" /> Configurar impressoras
          </button>
          <button className="btn-outline" onClick={onPDF} disabled={busy || !html}>
            <Download className="h-4 w-4" /> {isDesktop() ? 'Salvar PDF' : 'PDF / Diálogo'}
          </button>
          <button className="btn-primary" onClick={onPrint} disabled={busy || !html}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Imprimir
          </button>
        </>
      }>
      <div className="grid grid-cols-[280px_1fr] gap-6">
        <div className="space-y-4">
          <div>
            <span className="label">Impressora</span>
            <div className="space-y-2">
              {todas.map((i) => (
                <button key={i.id} onClick={() => { setImpId(i.id); const f = formatoDe(i); if (permitidos.includes(f)) setFmt(f); }}
                  className={`w-full text-left p-3 rounded-xl border transition ${impId === i.id ? 'border-brand bg-brand/5 ring-4 ring-brand/10' : 'border-line hover:bg-surface-2'}`}>
                  <div className="flex items-center gap-2">
                    <Printer className={`h-4 w-4 ${impId === i.id ? 'text-brand-ink' : 'text-muted'}`} />
                    <span className="text-sm font-semibold flex-1 truncate">{i.apelido}</span>
                    {candidatas.includes(i) && <span className="chip bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 !px-1.5 !py-0">padrão</span>}
                  </div>
                  <div className="text-[11px] text-muted mt-0.5 truncate">{i.deviceName || 'Diálogo do sistema'} • {i.tipo === 'etiqueta' ? `${i.larguraMm}×${i.alturaMm}mm` : i.tipo.toUpperCase()}</div>
                </button>
              ))}
              {!todas.length && <p className="text-sm text-muted">Nenhuma impressora cadastrada.</p>}
            </div>
          </div>
          {permitidos.length > 1 && (
            <div>
              <span className="label">Layout</span>
              <div className="flex gap-1.5">
                {permitidos.map((f) => (
                  <button key={f} onClick={() => setFmt(f)} className={`btn-sm btn flex-1 ${fmt === f ? 'bg-brand text-brand-fg' : 'btn-outline'}`}>
                    {f === 'a4' ? 'A4' : f === 'termica' ? 'Térmica' : 'Etiqueta'}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="rounded-xl bg-surface-2 border border-line p-3 text-xs text-muted space-y-1">
            <div>Papel: <b className="text-ink">{pg.widthMm}mm × {pg.heightMm ? `${pg.heightMm}mm` : 'contínuo'}</b></div>
            <div>Cópias: <b className="text-ink">{imp?.copias || 1}</b></div>
            <div>Modo: <b className="text-ink">{imp?.silenciosa && isDesktop() ? 'Direto (silencioso)' : 'Com diálogo'}</b></div>
          </div>
        </div>
        <div className="bg-grid rounded-2xl border border-line p-6 overflow-auto max-h-[64vh] flex justify-center">
          {html ? (
            <iframe ref={frame} title="preview" srcDoc={html} className="bg-white shadow-pop rounded-sm shrink-0"
              style={{ width: previewW, height: 400, zoom: scale, border: 0 }}
              onLoad={(e) => {
                const el = e.target as HTMLIFrameElement;
                const d = el.contentDocument;
                if (d) el.style.height = Math.max(Math.ceil(d.documentElement.getBoundingClientRect().height), d.body.scrollHeight, 40) + 'px';
              }} />
          ) : (
            <Loader2 className="h-6 w-6 animate-spin text-muted self-center" />
          )}
        </div>
      </div>
    </Modal>
  );
}
