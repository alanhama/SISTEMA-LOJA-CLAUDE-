import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { ArrowDownToLine, ArrowUpToLine, Bold, Check, Columns3, Minus, MousePointerClick, PanelLeft, Plus, RotateCcw, SlidersHorizontal, Type, X } from 'lucide-react';
import { useStore, useUsuario } from '../lib/store';
import type { AjusteUI, InterfaceConfig } from '../lib/types';
import { colunaDe, cssDaInterface, nomeDe, seletorDe } from '../lib/interfaceAjuste';
import { desktop } from '../lib/bridge';
import { confirmDialog, cx, toast } from './ui';

/**
 * Modo de ajuste da tela (só administrador): clique em qualquer texto do programa para aumentar/diminuir
 * a letra ou pôr negrito — vale para todos os itens iguais (ex.: todos os nomes de clientes); arraste a borda
 * das colunas para alargar/estreitar; renomeie menus, abas e títulos; mude o tamanho geral e a largura do
 * menu. Tudo fica no banco local (Configurações), então continua depois de atualizar ou reinstalar.
 */

export const useAjusteUI = create<{ ativo: boolean; set: (v: boolean) => void }>((set) => ({ ativo: false, set: (ativo) => set({ ativo }) }));

const MENU_PADRAO = 252;
const SEM_AJUSTES: InterfaceConfig = {};

/** Nome que o administrador deu (menu, aba, título) ou o padrão. */
export function useNome(chave: string, padrao: string) {
  return useStore((s) => nomeDe(s.settings.interface, chave, padrao));
}

/** Largura do menu lateral (ajustável). */
export const useLarguraMenu = () => useStore((s) => s.settings.interface?.menuLargura || MENU_PADRAO);

const salvarInterface = (fn: (c: InterfaceConfig) => InterfaceConfig) =>
  useStore.getState().setSettings((s) => ({ ...s, interface: fn(s.interface || {}) }));

/** Estilos salvos + tamanho geral. Fica sempre montado (para todos os usuários). */
export function EstilosInterface() {
  const cfg = useStore((s) => s.settings.interface);
  const temp = useAjusteTemp((s) => s.extra);
  const escala = cfg?.escala || 1;
  useEffect(() => {
    const d = desktop();
    // no app desktop o zoom é o da janela (como Ctrl + / Ctrl -); no navegador, zoom da página
    if (d?.app.zoom) d.app.zoom(escala);
    else document.documentElement.style.zoom = escala === 1 ? '' : String(escala);
  }, [escala]);
  const css = useMemo(() => cssDaInterface(cfg, temp), [cfg, temp]);
  return css ? <style data-estilos-interface>{css}</style> : null;
}

const useAjusteTemp = create<{ extra?: Record<string, AjusteUI>; set: (e?: Record<string, AjusteUI>) => void }>((set) => ({ set: (extra) => set({ extra }) }));

/** Botão da barra de cima (só administrador). */
export function BotaoAjustarTela() {
  const u = useUsuario();
  const { ativo, set } = useAjusteUI();
  if (u?.role !== 'admin') return null;
  return (
    <button type="button" onClick={() => set(!ativo)} data-ajustar-tela aria-pressed={ativo} title="Ajustar a tela: tamanho de textos, colunas, nomes de menus e abas"
      className={cx('btn-icon !h-9 !w-9', ativo ? 'btn-primary' : 'btn-ghost')} aria-label="Ajustar a tela">
      <SlidersHorizontal className="h-[18px] w-[18px]" />
    </button>
  );
}

type Selecao = { el: HTMLElement; todos: boolean };

/** Painel e comportamento do modo de ajuste. */
export function PainelAjuste() {
  const { ativo, set } = useAjusteUI();
  const u = useUsuario();
  const cfg = useStore((s) => s.settings.interface) ?? SEM_AJUSTES;
  const [sel, setSel] = useState<Selecao | null>(null);
  const [emCima, setEmCima] = useState(false);
  const [caixas, setCaixas] = useState<DOMRect[]>([]);
  const [, setTick] = useState(0);
  const arrasto = useRef<{ chave: string; x0: number; w0: number } | null>(null);
  const permitido = ativo && u?.role === 'admin';

  const seletor = sel ? seletorDe(sel.el, sel.todos) : null;
  const coluna = sel ? colunaDe(sel.el) : null;
  const ajuste: AjusteUI = (seletor && cfg.ajustes?.[seletor]) || {};
  const ajusteCol: AjusteUI = (coluna && cfg.ajustes?.[coluna]) || {};
  const chaveNome = sel?.el.closest<HTMLElement>('[data-ui-nome]')?.dataset.uiNome;

  // classe na página: contorno ao passar o mouse e alças das colunas
  useEffect(() => {
    document.documentElement.classList.toggle('ui-ajustando', permitido);
    if (!permitido) setSel(null);
    return () => document.documentElement.classList.remove('ui-ajustando');
  }, [permitido]);

  // cliques na tela escolhem o item (não abrem nada); a borda direita das colunas arrasta a largura
  useEffect(() => {
    if (!permitido) return;
    const naTela = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-ui-raiz]') && !t.closest('[data-ui-painel]');
    const alvo = (t: Element) => (t.closest('svg') ? (t.closest('svg')!.parentElement as HTMLElement) : (t as HTMLElement));
    const bloquear = (e: Event) => {
      if (!naTela(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const pointerdown = (e: PointerEvent) => {
      if (!naTela(e.target)) return;
      const cel = (e.target as Element).closest<HTMLElement>('th, td');
      if (cel) {
        const r = cel.getBoundingClientRect();
        const chave = colunaDe(cel);
        if (chave && r.right - e.clientX <= 8) {
          arrasto.current = { chave, x0: e.clientX, w0: r.width };
          setSel({ el: cel, todos: true });
        }
      }
      e.preventDefault();
      e.stopPropagation();
    };
    const pointermove = (e: PointerEvent) => {
      const a = arrasto.current;
      if (!a) return;
      const w = Math.round(Math.max(40, a.w0 + e.clientX - a.x0));
      useAjusteTemp.getState().set({ [a.chave]: { ...(useStore.getState().settings.interface?.ajustes?.[a.chave] || {}), largura: w } });
    };
    const pointerup = () => {
      const a = arrasto.current;
      if (!a) return;
      arrasto.current = null;
      const extra = useAjusteTemp.getState().extra?.[a.chave];
      useAjusteTemp.getState().set(undefined);
      if (extra?.largura) salvarInterface((c) => ({ ...c, ajustes: { ...(c.ajustes || {}), [a.chave]: extra } }));
    };
    const click = (e: MouseEvent) => {
      if (!naTela(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      if ((e.target as Element).closest('th, td') && arrasto.current) return;
      setSel((s) => ({ el: alvo(e.target as Element), todos: s?.todos ?? true }));
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSel((s) => (s ? null : (set(false), null)));
    };
    document.addEventListener('pointerdown', pointerdown, true);
    document.addEventListener('mousedown', bloquear, true);
    document.addEventListener('click', click, true);
    document.addEventListener('dblclick', bloquear, true);
    document.addEventListener('dragstart', bloquear, true);
    document.addEventListener('keydown', tecla);
    window.addEventListener('pointermove', pointermove);
    window.addEventListener('pointerup', pointerup);
    return () => {
      document.removeEventListener('pointerdown', pointerdown, true);
      document.removeEventListener('mousedown', bloquear, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('dblclick', bloquear, true);
      document.removeEventListener('dragstart', bloquear, true);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('pointermove', pointermove);
      window.removeEventListener('pointerup', pointerup);
    };
  }, [permitido, set]);

  // destaca todos os itens iguais ao escolhido (acompanha rolagem e mudanças)
  useEffect(() => {
    if (!permitido || !seletor) return setCaixas((c) => (c.length ? [] : c));
    let vivo = true;
    const medir = () => {
      if (!vivo) return;
      let lista: DOMRect[] = [];
      try {
        lista = Array.from(document.querySelectorAll(seletor)).slice(0, 300).map((x) => x.getBoundingClientRect()).filter((r) => r.width && r.height);
      } catch {
        lista = [];
      }
      setCaixas(lista);
    };
    medir();
    const t = setInterval(medir, 250);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [permitido, seletor, cfg]);

  if (!permitido) return null;

  const primeiro = seletor ? (document.querySelector(seletor) as HTMLElement | null) : null;
  const tamanhoAtual = ajuste.tamanho || (primeiro ? Math.round(parseFloat(getComputedStyle(primeiro).fontSize) * 2) / 2 : 14);
  const negritoAtual = ajuste.negrito ?? (primeiro ? Number(getComputedStyle(primeiro).fontWeight) >= 600 : false);
  const larguraCol = ajusteCol.largura || (sel && coluna ? Math.round(sel.el.closest('th, td')!.getBoundingClientRect().width) : 0);

  const mudar = (chave: string, p: Partial<AjusteUI> | null) =>
    salvarInterface((c) => {
      const ajustes = { ...(c.ajustes || {}) };
      if (p === null) delete ajustes[chave];
      else ajustes[chave] = { ...(ajustes[chave] || {}), ...p };
      return { ...c, ajustes };
    });
  const mudarGeral = (p: Partial<InterfaceConfig>) => salvarInterface((c) => ({ ...c, ...p }));
  const renomear = (v: string) =>
    chaveNome && salvarInterface((c) => ({ ...c, nomes: { ...(c.nomes || {}), [chaveNome]: v } }));
  const escala = cfg.escala || 1;
  const menu = cfg.menuLargura || MENU_PADRAO;
  const texto = (sel?.el.textContent || '').trim().replace(/\s+/g, ' ');

  return (
    <>
      {/* contorno dos itens iguais ao escolhido */}
      <div className="fixed inset-0 pointer-events-none z-[110]" aria-hidden>
        {caixas.map((r, i) => (
          <div key={i} className={cx('absolute rounded-[3px] border-2', i === 0 ? 'border-brand' : 'border-brand/60 border-dashed')} style={{ left: r.left - 2, top: r.top - 2, width: r.width + 4, height: r.height + 4 }} />
        ))}
      </div>

      <div data-ui-painel className={cx('fixed z-[120] left-1/2 -translate-x-1/2 w-[min(760px,calc(100vw-2rem))] glass rounded-2xl border border-black/[0.08] dark:border-white/10 shadow-pop p-3.5 text-[13px]', emCima ? 'top-[68px]' : 'bottom-4')} role="dialog" aria-label="Ajustar a tela">
        <div className="flex items-center gap-2 mb-2.5">
          <span className="h-8 w-8 rounded-[10px] brand-gradient text-brand-fg grid place-items-center"><SlidersHorizontal className="h-4 w-4" /></span>
          <div className="flex-1 min-w-0">
            <div className="font-semibold leading-tight">Ajustar a tela</div>
            <div className="text-[12px] text-muted truncate">
              {sel ? <>Escolhido: <b className="text-ink">"{texto.slice(0, 50) || sel.el.tagName.toLowerCase()}"</b> · {caixas.length} {caixas.length === 1 ? 'item' : 'itens iguais'}</> : 'Clique em qualquer texto, título, aba ou coluna para mudar o tamanho. Arraste a borda direita de uma coluna para alargar.'}
            </div>
          </div>
          <button type="button" className="btn-icon btn-ghost !h-8 !w-8" onClick={() => setEmCima(!emCima)} title={emCima ? 'Levar o painel para baixo' : 'Levar o painel para cima'} aria-label="Mudar o painel de lugar" data-ajuste-mover-painel>
            {emCima ? <ArrowDownToLine className="h-4 w-4" /> : <ArrowUpToLine className="h-4 w-4" />}
          </button>
          <button type="button" className="btn-primary btn-sm" onClick={() => set(false)} data-ajuste-concluir><Check className="h-3.5 w-3.5" /> Concluir</button>
        </div>

        {sel && seletor ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5" data-ajuste-item>
            <div className="flex rounded-[9px] bg-black/[0.05] dark:bg-white/[0.08] p-[3px]" role="radiogroup" aria-label="Aplicar em">
              {([[true, 'Todos iguais'], [false, 'Só este']] as const).map(([v, l]) => (
                <button key={l} type="button" role="radio" aria-checked={sel.todos === v} onClick={() => setSel({ ...sel, todos: v })} data-ajuste-todos={v ? 'sim' : 'nao'}
                  className={cx('h-7 px-2.5 rounded-[7px] text-[12px] font-medium', sel.todos === v ? 'bg-surface shadow-sm' : 'text-muted')}>{l}</button>
              ))}
            </div>
            <div className="flex items-center gap-1" title="Tamanho da letra">
              <Type className="h-4 w-4 text-muted" />
              <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Letra menor" onClick={() => mudar(seletor, { tamanho: Math.max(8, tamanhoAtual - 1) })} data-ajuste-menor><Minus className="h-4 w-4" /></button>
              <span className="w-12 text-center tabular-nums font-semibold" data-ajuste-tamanho>{tamanhoAtual} px</span>
              <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Letra maior" onClick={() => mudar(seletor, { tamanho: Math.min(48, tamanhoAtual + 1) })} data-ajuste-maior><Plus className="h-4 w-4" /></button>
            </div>
            <button type="button" aria-pressed={negritoAtual} onClick={() => mudar(seletor, { negrito: !negritoAtual })} data-ajuste-negrito
              className={cx('btn-icon !h-8 !w-8', negritoAtual ? 'btn-tinted' : 'btn-ghost')} aria-label="Negrito" title="Negrito"><Bold className="h-4 w-4" /></button>
            {coluna && (
              <div className="flex items-center gap-1" title="Largura da coluna">
                <Columns3 className="h-4 w-4 text-muted" />
                <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Coluna mais estreita" onClick={() => mudar(coluna, { largura: Math.max(40, larguraCol - 10) })} data-ajuste-coluna-menor><Minus className="h-4 w-4" /></button>
                <span className="w-14 text-center tabular-nums font-semibold" data-ajuste-coluna>{larguraCol} px</span>
                <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Coluna mais larga" onClick={() => mudar(coluna, { largura: larguraCol + 10 })} data-ajuste-coluna-maior><Plus className="h-4 w-4" /></button>
              </div>
            )}
            {chaveNome && (
              <label className="flex items-center gap-1.5">
                <span className="text-muted">Nome:</span>
                <input className="input !h-8 !py-0 !text-[13px] w-44" defaultValue={sel.el.closest<HTMLElement>('[data-ui-nome]')?.textContent || ''} key={chaveNome}
                  onChange={(e) => renomear(e.target.value)} aria-label="Novo nome" data-ajuste-nome />
              </label>
            )}
            <button type="button" className="btn-ghost btn-sm ml-auto" onClick={() => { mudar(seletor, null); if (coluna) mudar(coluna, null); if (chaveNome) salvarInterface((c) => { const nomes = { ...(c.nomes || {}) }; delete nomes[chaveNome]; return { ...c, nomes }; }); setTick((t) => t + 1); }} data-ajuste-padrao-item>
              <RotateCcw className="h-3.5 w-3.5" /> Padrão deste
            </button>
            <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Escolher outro" title="Escolher outro" onClick={() => setSel(null)}><X className="h-4 w-4" /></button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5" data-ajuste-geral>
            <div className="flex items-center gap-1" title="Tamanho geral do programa">
              <MousePointerClick className="h-4 w-4 text-muted" />
              <span className="text-muted mr-1">Tamanho geral</span>
              <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Diminuir tudo" onClick={() => mudarGeral({ escala: Math.max(0.7, +(escala - 0.05).toFixed(2)) })} data-ajuste-escala-menor><Minus className="h-4 w-4" /></button>
              <span className="w-12 text-center tabular-nums font-semibold" data-ajuste-escala>{Math.round(escala * 100)}%</span>
              <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Aumentar tudo" onClick={() => mudarGeral({ escala: Math.min(1.5, +(escala + 0.05).toFixed(2)) })} data-ajuste-escala-maior><Plus className="h-4 w-4" /></button>
            </div>
            <div className="flex items-center gap-1" title="Largura do menu lateral">
              <PanelLeft className="h-4 w-4 text-muted" />
              <span className="text-muted mr-1">Menu</span>
              <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Menu mais estreito" onClick={() => mudarGeral({ menuLargura: Math.max(190, menu - 10) })} data-ajuste-menu-menor><Minus className="h-4 w-4" /></button>
              <span className="w-14 text-center tabular-nums font-semibold" data-ajuste-menu>{menu} px</span>
              <button type="button" className="btn-icon btn-ghost !h-8 !w-8" aria-label="Menu mais largo" onClick={() => mudarGeral({ menuLargura: Math.min(360, menu + 10) })} data-ajuste-menu-maior><Plus className="h-4 w-4" /></button>
            </div>
            <button type="button" className="btn-ghost btn-sm ml-auto" data-ajuste-padrao-tudo onClick={async () => {
              if (!(await confirmDialog({ title: 'Voltar a tela ao padrão?', text: 'Tamanhos de letras, colunas, nomes de menus e abas e o tamanho geral voltam ao original.', confirm: 'Voltar ao padrão' }))) return;
              useStore.getState().setSettings((s) => ({ ...s, interface: {} }));
              toast.success('Tela de volta ao padrão.');
            }}><RotateCcw className="h-3.5 w-3.5" /> Tudo ao padrão</button>
          </div>
        )}
      </div>
    </>
  );
}
