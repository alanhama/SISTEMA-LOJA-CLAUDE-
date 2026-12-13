import { memo, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, Check, CircleSlash, FileText, Loader2, Paperclip, Settings2, ShieldQuestion, Sparkles, Square, SquarePen, X, AlertTriangle, Wrench } from 'lucide-react';
import { useStore } from '../lib/store';
import { uid } from '../lib/format';
import type { Agente, Confirmacao } from './agent';
import type { Anexo, ErroIA } from './llm';
import { provedor } from './providers';
import { lerChave } from './transport';
import { Markdown } from './Markdown';
import { logTela } from '../lib/relatorios';
import { BotaoMicrofone } from './Microfone';
import { SPRING, cx, haModalAberto, toast } from '../components/ui';

const toastErro = (m: string) => toast.error(m);

type Item =
  | { id: string; tipo: 'usuario'; texto: string; anexos?: string[] }
  | { id: string; tipo: 'assistente'; texto: string; streaming: boolean }
  | { id: string; tipo: 'ferramenta'; rotulo: string; nome: string; status: 'rodando' | 'ok' | 'erro'; detalhe?: string }
  | { id: string; tipo: 'confirmacao'; resumo: string; nome: string; status: 'pendente' | 'aprovada' | 'recusada' }
  | { id: string; tipo: 'erro'; texto: string }
  | { id: string; tipo: 'aviso'; texto: string };

interface AssistState {
  open: boolean;
  abertura: number; // muda a cada abertura (devolve o foco ao campo de mensagem)
  itens: Item[];
  ocupado: boolean;
  uso: { entrada: number; saida: number };
  /** tempos da última resposta (ms): até a primeira palavra e total */
  tempo: { primeira?: number; total?: number };
  toggle: () => void;
  fechar: () => void;
  perguntar: (texto: string, anexos?: Anexo[]) => void;
  enviar: (texto: string, anexos?: Anexo[]) => Promise<void>;
  limpar: () => void;
  responder: (id: string, ok: boolean) => void;
  parar: () => void;
}

/** O agente (e a biblioteca do provedor de IA) só carrega na primeira mensagem: o programa abre mais leve. */
let agente: Agente | null = null;
const carregarIA = async () => {
  const [{ Agente }, llm] = await Promise.all([import('./agent'), import('./llm')]);
  agente ??= new Agente();
  return { agente, llm };
};
const pendentes = new Map<string, (ok: boolean) => void>();
let controller: AbortController | null = null;
let navegar: (p: string) => void = (p) => {
  window.location.hash = '#' + p;
};

export const useAssistente = create<AssistState>((set, get) => {
  const patch = (id: string, p: Partial<Item>) => set((s) => ({ itens: s.itens.map((i) => (i.id === id ? ({ ...i, ...p } as Item) : i)) }));
  const add = (i: Item) => set((s) => ({ itens: [...s.itens, i] }));

  const enviar = async (texto: string, anexos: Anexo[] = []) => {
    const st = useStore.getState();
    const usuario = st.usuarios.find((u) => u.id === st.usuarioId);
    if (!usuario || get().ocupado || (!texto.trim() && !anexos.length)) return;
    if (!texto.trim()) texto = 'Leia o arquivo anexado e me diga o que fazer com ele.';
    const cfg = st.settings.ia;
    add({ id: uid(), tipo: 'usuario', texto: texto.trim(), anexos: anexos.length ? anexos.map((a) => a.nome) : undefined });
    set({ ocupado: true, tempo: {} });
    controller = new AbortController();
    let atual: string | null = null;
    const t0 = performance.now();
    let primeira = false;
    // o texto chega em pedaços muito pequenos: acumula e desenha uma vez por quadro
    let buffer = '';
    let quadro = 0;
    const descarregar = () => {
      if (quadro) cancelAnimationFrame(quadro);
      quadro = 0;
      if (!buffer) return;
      const delta = buffer;
      buffer = '';
      if (!atual) {
        atual = uid();
        add({ id: atual, tipo: 'assistente', texto: delta, streaming: true });
      } else {
        const id = atual;
        set((s) => ({ itens: s.itens.map((i) => (i.id === id && i.tipo === 'assistente' ? { ...i, texto: i.texto + delta } : i)) }));
      }
    };
    const encerrarTexto = () => {
      descarregar();
      if (atual) patch(atual, { streaming: false });
      atual = null;
    };
    const pathname = (window.location.hash.replace(/^#/, '') || '/').split('?')[0];
    try {
      const ia = await carregarIA();
      if (!cfg.ativo) throw new ia.llm.ErroIA('O assistente está desativado. Ative em Configurações › Inteligência artificial.');
      await ia.agente.enviar({
        cfg,
        usuario,
        pathname,
        texto: texto.trim(),
        anexos,
        signal: controller.signal,
        ctx: { usuario, anonimizar: cfg.anonimizar, navegar: (p) => navegar(p) },
        onEvento: (e) => {
          if (e.tipo === 'texto') {
            if (!primeira) {
              primeira = true;
              set({ tempo: { primeira: performance.now() - t0 } });
            }
            buffer += e.delta;
            if (!atual) descarregar(); // a primeira palavra aparece na hora
            else if (!quadro) quadro = requestAnimationFrame(descarregar);
          } else if (e.tipo === 'ferramenta_inicio') {
            encerrarTexto();
            add({ id: 'f' + e.id, tipo: 'ferramenta', rotulo: e.rotulo, nome: e.nome, status: 'rodando' });
          } else if (e.tipo === 'ferramenta_fim') {
            patch('f' + e.id, { status: e.ok ? 'ok' : 'erro', detalhe: e.detalhe });
          } else if (e.tipo === 'uso') {
            set((s) => ({ uso: { entrada: s.uso.entrada + e.entrada, saida: s.uso.saida + e.saida } }));
          } else if (e.tipo === 'aviso') {
            encerrarTexto();
            add({ id: uid(), tipo: 'aviso', texto: e.texto });
          }
        },
        confirmar: (c: Confirmacao) =>
          new Promise<boolean>((resolve) => {
            encerrarTexto();
            const id = uid();
            add({ id, tipo: 'confirmacao', resumo: c.resumo, nome: c.ferramenta.name, status: 'pendente' });
            const done = (ok: boolean) => {
              pendentes.delete(id);
              patch(id, { status: ok ? 'aprovada' : 'recusada' });
              resolve(ok);
            };
            pendentes.set(id, done);
            controller?.signal.addEventListener('abort', () => pendentes.has(id) && done(false), { once: true });
          }),
      });
    } catch (err) {
      encerrarTexto();
      const Erro = await carregarIA().then((x) => x.llm.ErroIA).catch(() => null);
      const e: Pick<ErroIA, 'message' | 'cancelado' | 'status'> = Erro && err instanceof Erro ? err : { message: String((err as Error)?.message || err), cancelado: false, status: undefined };
      if (!e.cancelado) logTela('aviso', 'ia', `Assistente: ${e.message}`, { provedor: cfg.provedor, modelo: cfg.modelo, status: e.status });
      if (e.cancelado) add({ id: uid(), tipo: 'aviso', texto: 'Resposta interrompida.' });
      else add({ id: uid(), tipo: 'erro', texto: e.message });
    } finally {
      encerrarTexto();
      const total = performance.now() - t0;
      set((s) => ({ ocupado: false, tempo: { ...s.tempo, total } }));
      logTela('info', 'ia', 'Resposta do assistente', { provedor: cfg.provedor, modelo: cfg.modelo, msPrimeiraPalavra: get().tempo.primeira !== undefined ? Math.round(get().tempo.primeira!) : null, msTotal: Math.round(total) });
      controller = null;
    }
  };

  return {
    open: false,
    abertura: 0,
    itens: [],
    ocupado: false,
    uso: { entrada: 0, saida: 0 },
    tempo: {},
    toggle: () => set((s) => ({ open: !s.open, abertura: s.open ? s.abertura : s.abertura + 1 })),
    fechar: () => set({ open: false }),
    perguntar: (texto, anexos) => {
      set((s) => ({ open: true, abertura: s.open ? s.abertura : s.abertura + 1 }));
      setTimeout(() => enviar(texto, anexos), 50);
    },
    limpar: () => {
      controller?.abort();
      agente?.reiniciar();
      set({ itens: [], uso: { entrada: 0, saida: 0 }, tempo: {} });
    },
    responder: (id, ok) => pendentes.get(id)?.(ok),
    parar: () => controller?.abort(),
    enviar,
  };
});

const enviarMensagem = (texto: string, anexos?: Anexo[]) => useAssistente.getState().enviar(texto, anexos);

const MAX_PDF = 20 * 1024 * 1024;
/** Lê foto (reduzida para JPEG nítido) ou PDF para enviar ao modelo. */
async function lerAnexo(f: File): Promise<Anexo> {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
    if (f.size > MAX_PDF) throw new Error(`O PDF "${f.name}" passa de 20 MB.`);
    const buf = new Uint8Array(await f.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { nome: f.name, tipo: 'pdf', mime: 'application/pdf', base64: btoa(bin) };
  }
  if (!f.type.startsWith('image/')) throw new Error(`"${f.name}" não é foto nem PDF.`);
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => erro(new Error(`Não consegui abrir a imagem "${f.name}".`));
      i.src = url;
    });
    const escala = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return { nome: f.name || 'foto.jpg', tipo: 'imagem', mime: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.88).split(',')[1] };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const SUGESTOES: Record<string, string[]> = {
  geral: ['Como está a loja hoje?', 'Quais OS estão atrasadas?', 'Quais peças estão acabando?', 'O que significa o erro 4013 do iPhone?'],
  gestor: ['Resumo das vendas deste mês', 'O que está na lista de pedidos?'],
  tecnico: ['Liste as OS aguardando peça', 'iPhone XR reiniciando a cada 3 minutos: o que pode ser?'],
};

/** Um balão da conversa. Memoizado: durante a resposta só o balão que está sendo escrito é redesenhado. */
const ItemConversa = memo(function ItemConversa({ it, responder }: { it: Item; responder: (id: string, ok: boolean) => void }) {
  return (
    <>
      {it.tipo === 'usuario' && (
        <div className="flex flex-col items-end gap-1">
          {it.anexos?.map((n) => <span key={n} className="inline-flex items-center gap-1.5 text-[12px] px-2.5 py-1 rounded-full border border-line bg-surface" data-anexo-enviado><FileText className="h-3.5 w-3.5 text-brand-ink" />{n}</span>)}
          <div className="max-w-[85%] rounded-[18px] rounded-br-[6px] bg-brand text-brand-fg px-3.5 py-2 text-[13.5px] whitespace-pre-wrap [overflow-wrap:anywhere]" data-msg="usuario">{it.texto}</div>
        </div>
      )}
      {it.tipo === 'assistente' && (
        <div className="text-[13.5px] leading-relaxed min-w-0 [overflow-wrap:anywhere]" data-msg="assistente">
          <Markdown text={it.texto} />
          {it.streaming && <span className="inline-block w-[7px] h-[15px] align-middle bg-brand/70 rounded-sm animate-blink ml-0.5" />}
        </div>
      )}
      {it.tipo === 'ferramenta' && (
        <div className={cx('inline-flex items-center gap-2 text-[12px] px-2.5 py-1 rounded-full border', it.status === 'erro' ? 'border-[#ff3b30]/30 text-[#c4000f] dark:text-[#ff6961] bg-[#ff3b30]/5' : 'border-line text-muted bg-surface/60')} data-ferramenta={it.nome} data-status={it.status} title={it.detalhe}>
          {it.status === 'rodando' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : it.status === 'ok' ? <Check className="h-3.5 w-3.5 text-[#248a3d] dark:text-[#30d158]" /> : <CircleSlash className="h-3.5 w-3.5" />}
          <Wrench className="h-3 w-3 opacity-60" />
          <span>{it.rotulo}{it.status === 'erro' && it.detalhe ? ` — ${it.detalhe}` : ''}</span>
        </div>
      )}
      {it.tipo === 'confirmacao' && (
        <div className={cx('card p-4 border', it.status === 'pendente' ? 'border-brand/40 ring-4 ring-brand/10' : 'opacity-80')} data-confirmacao={it.nome} data-status={it.status}>
          <div className="flex items-center gap-2 text-[12px] font-semibold text-brand-ink"><ShieldQuestion className="h-4 w-4" /> Confirmar ação</div>
          <p className="text-[13.5px] mt-1.5 whitespace-pre-wrap">{it.resumo}</p>
          {it.status === 'pendente' ? (
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button className="btn-outline btn-sm" onClick={() => responder(it.id, false)}>Recusar</button>
              <button className="btn-primary btn-sm" onClick={() => responder(it.id, true)} autoFocus><Check className="h-3.5 w-3.5" /> Aprovar</button>
            </div>
          ) : (
            <div className={cx('text-[12px] mt-2 font-medium', it.status === 'aprovada' ? 'text-[#248a3d] dark:text-[#30d158]' : 'text-muted')}>{it.status === 'aprovada' ? '✓ Aprovada' : 'Recusada'}</div>
          )}
        </div>
      )}
      {it.tipo === 'erro' && (
        <div className="flex gap-2 text-[13px] p-3 rounded-[12px] bg-[#ff3b30]/[0.08] text-[#c4000f] dark:text-[#ff6961] border border-[#ff3b30]/20" role="alert" data-msg="erro">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" /><span>{it.texto}</span>
        </div>
      )}
      {it.tipo === 'aviso' && <div className="text-center text-[12px] text-muted">{it.texto}</div>}
    </>
  );
});

export function AssistantPanel({ aberto, aoTerminar }: { aberto: boolean; aoTerminar: () => void }) {
  const nav = useNavigate();
  const { itens, ocupado, uso, tempo, fechar, limpar, responder, parar, abertura } = useAssistente();
  const cfg = useStore((s) => s.settings.ia);
  const usuario = useStore((s) => s.usuarios.find((u) => u.id === s.usuarioId));
  const [texto, setTexto] = useState('');
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [temChave, setTemChave] = useState<boolean | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const info = provedor(cfg.provedor);
  const configurado = cfg.ativo && !!cfg.modelo && (temChave || !info.precisaChave);

  useEffect(() => {
    navegar = (p) => nav(p);
  }, [nav]);

  useEffect(() => {
    lerChave(cfg.provedor).then((k) => setTemChave(!!k));
  }, [cfg.provedor, cfg.ativo]);

  // acompanha o fim da conversa sem animação (rolagem suave a cada quadro deixava o texto "atrasado")
  useEffect(() => {
    const el = listaRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 200) el.scrollTop = el.scrollHeight;
  }, [itens]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && !haModalAberto() && !document.querySelector('[role="alertdialog"],[aria-label="Busca global"]') && fechar();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [fechar]);
  // reabrir (mesmo durante a animação de saída) devolve o foco ao campo de mensagem
  useEffect(() => taRef.current?.focus(), [abertura]);

  const mandar = (t = texto) => {
    if ((!t.trim() && !anexos.length) || ocupado) return;
    setTexto('');
    const a = anexos;
    setAnexos([]);
    enviarMensagem(t, a);
  };
  const anexar = async (arquivos: File[]) => {
    for (const f of arquivos.slice(0, 5)) {
      try {
        const a = await lerAnexo(f);
        setAnexos((atual) => [...atual, a].slice(-5));
      } catch (e) {
        toastErro((e as Error).message);
      }
    }
  };

  const gestor = usuario && (usuario.role === 'admin' || usuario.role === 'gerente');
  const sugestoes = [...SUGESTOES.geral, ...(gestor ? SUGESTOES.gestor : []), ...(usuario?.role === 'tecnico' || gestor ? SUGESTOES.tecnico : [])].slice(0, 6);

  return (
    <motion.aside initial={{ x: '100%', opacity: 0.6 }} animate={aberto ? { x: 0, opacity: 1 } : { x: '100%', opacity: 0.6 }} transition={SPRING}
      onAnimationComplete={aoTerminar} style={{ pointerEvents: aberto ? undefined : 'none' }} aria-hidden={!aberto || undefined}
      className="fixed right-0 top-0 h-full w-[460px] max-w-[100vw] z-[55] bg-surface/[0.97] backdrop-blur-2xl border-l border-black/[0.07] dark:border-white/10 shadow-pop flex flex-col" aria-label="Assistente de IA" data-testid="painel-assistente">
      <div className="h-[60px] shrink-0 flex items-center gap-2.5 px-4 border-b border-line/70">
        <div className="h-8 w-8 rounded-[10px] grid place-items-center text-white bg-[linear-gradient(135deg,#7b5cff,#d6246e_60%,#ff8a00)]"><Sparkles className="h-4 w-4" /></div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-[14px] leading-tight">Assistente</div>
          <div className="text-[11.5px] text-muted truncate">{configurado ? `${info.nome} · ${cfg.modelo}` : 'Não configurado'}</div>
        </div>
        <button className="btn-icon btn-ghost !h-8 !w-8" title="Nova conversa" aria-label="Nova conversa" onClick={limpar} disabled={!itens.length}><SquarePen className="h-4 w-4" /></button>
        <button className="btn-icon btn-ghost !h-8 !w-8" title="Configurar IA" aria-label="Configurar IA" onClick={() => nav('/configuracoes?aba=ia')}><Settings2 className="h-4 w-4" /></button>
        <button className="btn-icon btn-ghost !h-8 !w-8" title="Fechar (Esc)" aria-label="Fechar assistente" onClick={fechar}><X className="h-4 w-4" /></button>
      </div>

      <div ref={listaRef} className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 space-y-3" aria-live="polite">
        {!configurado && temChave !== null && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card p-5">
            <div className="h-11 w-11 rounded-[13px] grid place-items-center text-white bg-[linear-gradient(135deg,#7b5cff,#d6246e_60%,#ff8a00)] mb-3"><Sparkles className="h-5 w-5" /></div>
            <h3 className="font-semibold text-[15px]">Configure a inteligência artificial</h3>
            <p className="text-[13px] text-muted mt-1">Escolha o provedor (Claude, OpenAI, Gemini, Ollama local…), informe sua chave de API e selecione o modelo. Depois é só conversar:</p>
            <ul className="text-[13px] mt-3 space-y-1.5">
              <li>• Consultar OS, clientes, estoque, vendas e faturamento</li>
              <li>• Abrir OS, cadastrar clientes e produtos, lançar despesas (com sua confirmação)</li>
              <li>• Diagnóstico técnico de defeitos e códigos de erro</li>
              <li>• Redigir mensagens de WhatsApp e laudos</li>
            </ul>
            <button className="btn-primary w-full mt-4" onClick={() => nav('/configuracoes?aba=ia')}><Settings2 className="h-4 w-4" /> Configurar agora</button>
          </motion.div>
        )}

        {configurado && itens.length === 0 && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pt-6">
            <div className="text-center">
              <div className="h-14 w-14 mx-auto rounded-[18px] grid place-items-center text-white bg-[linear-gradient(135deg,#7b5cff,#d6246e_60%,#ff8a00)] shadow-[0_10px_30px_-10px_rgb(214_36_110/0.6)]"><Sparkles className="h-6 w-6" /></div>
              <h3 className="font-semibold text-[17px] mt-4">Olá{usuario ? `, ${usuario.nome.split(' ')[0]}` : ''}! Como posso ajudar?</h3>
              <p className="text-[13px] text-muted mt-1">Pergunte sobre a loja ou peça uma ação. Alterações sempre pedem sua confirmação.</p>
            </div>
            <div className="mt-6 grid gap-2">
              {sugestoes.map((s, i) => (
                <motion.button key={s} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i }} onClick={() => mandar(s)}
                  className="text-left text-[13px] px-3.5 py-2.5 rounded-[12px] bg-surface/80 border border-line/70 hover:border-brand/40 hover:bg-surface transition-colors">{s}</motion.button>
              ))}
            </div>
          </motion.div>
        )}

        <AnimatePresence initial={false}>
          {itens.map((it) => (
            <motion.div key={it.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
              <ItemConversa it={it} responder={responder} />
            </motion.div>
          ))}
        </AnimatePresence>
        {ocupado && !itens.some((i) => (i.tipo === 'assistente' && i.streaming) || (i.tipo === 'confirmacao' && i.status === 'pendente') || (i.tipo === 'ferramenta' && i.status === 'rodando')) && (
          <div className="flex gap-1 px-1 py-2" aria-label="Pensando">
            {[0, 1, 2].map((d) => <motion.span key={d} className="h-2 w-2 rounded-full bg-muted/60" animate={{ y: [0, -4, 0], opacity: [0.5, 1, 0.5] }} transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.15 }} />)}
          </div>
        )}
        <div ref={fimRef} />
      </div>

      <div className="p-3 border-t border-line/70">
        {!!anexos.length && (
          <div className="flex flex-wrap gap-1.5 mb-2" data-anexos>
            {anexos.map((a, i) => (
              <span key={i} className="inline-flex items-center gap-1.5 text-[12px] pl-2.5 pr-1 py-1 rounded-full border border-line bg-surface">
                <FileText className="h-3.5 w-3.5 text-brand-ink" /><span className="max-w-[180px] truncate">{a.nome}</span>
                <button className="h-5 w-5 grid place-items-center rounded-full hover:bg-black/[0.06] dark:hover:bg-white/10" aria-label={`Remover ${a.nome}`} onClick={() => setAnexos(anexos.filter((_, j) => j !== i))}><X className="h-3 w-3" /></button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2 rounded-[16px] bg-surface border border-line/80 px-3 py-2 focus-within:border-brand/50 focus-within:ring-4 focus-within:ring-brand/10 transition"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); anexar(Array.from(e.dataTransfer.files)); }}>
          <button className="h-8 w-8 rounded-full grid place-items-center shrink-0 text-muted hover:text-ink hover:bg-black/[0.05] dark:hover:bg-white/10 disabled:opacity-30" disabled={!configurado || ocupado} onClick={() => arquivoRef.current?.click()} title="Anexar foto ou PDF (ex.: cartão CNPJ)" aria-label="Anexar foto ou PDF"><Paperclip className="h-4 w-4" /></button>
          <input ref={arquivoRef} type="file" hidden multiple accept="image/*,application/pdf" data-testid="assistente-anexo" onChange={(e) => { anexar(Array.from(e.target.files || [])); e.target.value = ''; }} />
          <textarea ref={taRef} rows={1} value={texto} disabled={!configurado} data-testid="assistente-input"
            onPaste={(e) => { const fotos = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/')); if (fotos.length) { e.preventDefault(); anexar(fotos); } }}
            onChange={(e) => {
              setTexto(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = Math.min(160, e.target.scrollHeight) + 'px';
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                mandar();
              }
            }}
            placeholder={configurado ? 'Pergunte ou peça algo… (Enter envia)' : 'Configure a IA para começar'}
            aria-label="Mensagem para o assistente"
            className="flex-1 resize-none bg-transparent outline-none text-[13.5px] py-1 max-h-40 placeholder:text-muted" />
          <BotaoMicrofone desabilitado={!configurado || ocupado} onTexto={(t) => {
            // transcrição pronta: envia direto ou deixa no campo para conferir
            if (cfg.transcricao?.enviarAutomatico) return mandar(t);
            setTexto((atual) => (atual.trim() ? `${atual.trim()} ${t}` : t));
            requestAnimationFrame(() => taRef.current?.focus());
          }} />
          {ocupado ? (
            <button className="h-8 w-8 rounded-full bg-ink text-surface grid place-items-center shrink-0" onClick={parar} title="Parar" aria-label="Parar resposta"><Square className="h-3 w-3" fill="currentColor" /></button>
          ) : (
            <motion.button whileTap={{ scale: 0.9 }} className="h-8 w-8 rounded-full bg-brand text-brand-fg grid place-items-center shrink-0 disabled:opacity-30" onClick={() => mandar()} disabled={(!texto.trim() && !anexos.length) || !configurado} title="Enviar" aria-label="Enviar mensagem"><ArrowUp className="h-4 w-4" strokeWidth={2.5} /></motion.button>
          )}
        </div>
        <div className="flex justify-between text-[10.5px] text-muted mt-1.5 px-1">
          <span>A IA pode errar. Confira informações importantes.</span>
          <span className="tabular-nums flex gap-2">
            {tempo.primeira !== undefined && (
              <span data-tempo-ia title="Tempo até a primeira palavra · tempo total da última resposta">
                {(tempo.primeira / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s{tempo.total !== undefined && ` · ${(tempo.total / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`}
              </span>
            )}
            {uso.entrada + uso.saida > 0 && <span title="Tokens usados nesta conversa">{(uso.entrada + uso.saida).toLocaleString('pt-BR')} tokens</span>}
          </span>
        </div>
      </div>
    </motion.aside>
  );
}
