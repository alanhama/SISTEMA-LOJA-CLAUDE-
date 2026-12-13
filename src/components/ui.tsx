import { useLocation } from 'react-router-dom';
import { Fragment, ReactNode, useCallback, useEffect, useId, useRef, useState, InputHTMLAttributes, forwardRef } from 'react';
import type React from 'react';
import { create } from 'zustand';
import { useStore } from '../lib/store';
import { nomeDe, rotaBase } from '../lib/interfaceAjuste';
import { AnimatePresence, animate, motion, useAnimationControls } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, Search, X, XCircle, LucideIcon } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Curvas de animação no estilo Apple: molas rápidas e amortecidas. */
export const SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.9 } as const;
export const SPRING_SOFT = { type: 'spring', stiffness: 300, damping: 30 } as const;
export const EASE = [0.32, 0.72, 0, 1] as const;

/**
 * Presença animada para elementos que abrem e fecham (janelas, busca, painel, menus).
 * O elemento continua montado enquanto anima a saída e só é removido se ainda estiver fechado
 * quando a animação termina; reabrir durante a saída apenas inverte a animação.
 * Substitui o AnimatePresence nesses casos: ao reabrir um elemento que ainda estava saindo,
 * ele podia descartá-lo — a janela sumia com o estado ainda "aberto" (em máquinas lentas).
 */
export function usePresenca(aberto: boolean) {
  const [montado, setMontado] = useState(aberto);
  const abertoRef = useRef(aberto);
  abertoRef.current = aberto;
  if (aberto && !montado) setMontado(true);
  const aoTerminar = useCallback(() => {
    if (!abertoRef.current) setMontado(false);
  }, []);
  useEffect(() => {
    if (aberto || !montado) return;
    // garantia: remove mesmo que a animação não informe o fim (ex.: interrompida)
    const t = setTimeout(aoTerminar, 900);
    return () => clearTimeout(t);
  }, [aberto, montado, aoTerminar]);
  return { montado: aberto || montado, aoTerminar };
}

/** Durante a saída, mantém o último conteúdo exibido (o estado de quem abriu pode já ter mudado). */
function useUltimo<T>(valor: T, ativo: boolean) {
  const ref = useRef(valor);
  if (ativo) ref.current = valor;
  return ativo ? valor : ref.current;
}

/* ----------------------------------- Toast ----------------------------------- */

type ToastKind = 'success' | 'error' | 'info' | 'warning';
interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}
const useToasts = create<{ items: ToastItem[]; push: (k: ToastKind, t: string) => void; drop: (id: number) => void }>((set) => ({
  items: [],
  push: (kind, text) => {
    const id = Date.now() + Math.random();
    set((s) => ({ items: [...s.items.slice(-3), { id, kind, text }] }));
    setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), kind === 'error' ? 6000 : 3800);
  },
  drop: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

export const toast = {
  success: (t: string) => useToasts.getState().push('success', t),
  error: (t: string) => useToasts.getState().push('error', t),
  info: (t: string) => useToasts.getState().push('info', t),
  warning: (t: string) => useToasts.getState().push('warning', t),
};

export function Toaster() {
  const { items, drop } = useToasts();
  const icons = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle };
  const colors = { success: 'text-[#248a3d] dark:text-[#30d158]', error: 'text-[#d70015] dark:text-[#ff453a]', info: 'text-brand-ink', warning: 'text-[#b25000] dark:text-[#ff9f0a]' };
  return (
    // no alto e centralizado (sobre a busca): nunca cobre botões de janelas nem o botão de fechar
    <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 w-[420px] max-w-[calc(100vw-2rem)] pointer-events-none" aria-live="polite">
      <AnimatePresence initial={false}>
        {items.map((t) => {
          const I = icons[t.kind];
          return (
            <motion.div key={t.id} layout initial={{ opacity: 0, y: -18, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -14, scale: 0.97, transition: { duration: 0.18 } }} transition={SPRING}
              role={t.kind === 'error' ? 'alert' : 'status'} data-toast={t.kind}
              className="pointer-events-auto w-full glass rounded-2xl border border-black/[0.06] dark:border-white/10 shadow-pop flex items-start gap-3 p-3.5">
              <I className={cx('h-5 w-5 shrink-0 mt-0.5', colors[t.kind])} />
              <p className="text-[13.5px] flex-1 leading-snug">{t.text}</p>
              <button onClick={() => drop(t.id)} className="text-muted hover:text-ink" aria-label="Fechar">
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/* ---------------------------------- Confirm ---------------------------------- */

interface ConfirmReq {
  title: string;
  text?: string;
  confirm?: string;
  danger?: boolean;
  resolve: (v: boolean) => void;
}
const useConfirmStore = create<{ req: ConfirmReq | null; set: (r: ConfirmReq | null) => void }>((set) => ({ req: null, set: (req) => set({ req }) }));

export const confirmDialog = (o: Omit<ConfirmReq, 'resolve'>) =>
  new Promise<boolean>((resolve) => {
    useConfirmStore.getState().req?.resolve(false);
    useConfirmStore.getState().set({ ...o, resolve });
  });

/** Alerta de confirmação no estilo do macOS/iOS. */
export function ConfirmHost() {
  const { req: atual, set } = useConfirmStore();
  const { montado, aoTerminar } = usePresenca(!!atual);
  const req = useUltimo(atual, !!atual);
  const close = (v: boolean) => {
    atual?.resolve(v);
    set(null);
  };
  useEffect(() => {
    if (!atual) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(false);
      }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  });
  if (!montado || !req) return null;
  const aberto = !!atual;
  return (
        <motion.div className="fixed inset-0 z-[90] grid place-items-center p-4 bg-black/30 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: aberto ? 1 : 0 }} transition={{ duration: 0.18 }}
          onAnimationComplete={aoTerminar} style={{ pointerEvents: aberto ? undefined : 'none' }} aria-hidden={!aberto || undefined}
          onMouseDown={(e) => e.target === e.currentTarget && close(false)}>
          <motion.div role="alertdialog" aria-modal="true" aria-label={req.title} data-confirm
            initial={{ opacity: 0, scale: 0.92 }} animate={aberto ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.96 }} transition={SPRING}
            className="w-full max-w-[340px] glass rounded-[20px] shadow-pop border border-black/[0.06] dark:border-white/10 p-5 text-center">
            <h3 className="text-[15px] font-semibold">{req.title}</h3>
            {req.text && <p className="text-[13px] text-muted mt-1.5 whitespace-pre-line leading-snug">{req.text}</p>}
            <div className="grid grid-cols-2 gap-2 mt-5">
              <button className="btn-outline" onClick={() => close(false)}>Cancelar</button>
              <button className={req.danger ? 'btn-danger' : 'btn-primary'} onClick={() => close(true)} autoFocus>
                {req.confirm || 'Confirmar'}
              </button>
            </div>
          </motion.div>
        </motion.div>
  );
}

/* ----------------------------------- Modal ----------------------------------- */

const pilhaModais: string[] = [];
export const haModalAberto = () => pilhaModais.length > 0;

export function Modal({
  open, onClose, title, subtitle, children, footer, size = 'md', icon: Icon,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  icon?: LucideIcon;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const id = useId();
  useEffect(() => {
    if (!open) return;
    pilhaModais.push(id);
    // Esc fecha somente o diálogo do topo (diálogos empilhados não fecham juntos)
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pilhaModais[pilhaModais.length - 1] === id && !document.querySelector('[role="alertdialog"]')) closeRef.current();
    };
    window.addEventListener('keydown', h);
    return () => {
      window.removeEventListener('keydown', h);
      const i = pilhaModais.lastIndexOf(id);
      if (i >= 0) pilhaModais.splice(i, 1);
    };
  }, [open, id]);
  const w = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl', full: 'max-w-[96vw]' }[size];
  const { montado, aoTerminar } = usePresenca(open);
  // durante a saída mostra o último conteúdo (quem abriu pode já ter limpado o estado)
  const conteudo = useUltimo({ title, subtitle, children, footer, Icon }, open);
  if (!montado) return null;
  return (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-[3px]"
          initial={{ opacity: 0 }} animate={{ opacity: open ? 1 : 0 }} transition={{ duration: 0.2, ease: EASE }}
          onAnimationComplete={aoTerminar} style={{ pointerEvents: open ? undefined : 'none' }} aria-hidden={!open || undefined}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div role="dialog" aria-modal="true" aria-label={typeof conteudo.title === 'string' ? conteudo.title : undefined}
            initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={open ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.97, y: 6 }} transition={SPRING}
            className={cx('bg-surface rounded-[22px] border border-black/[0.06] dark:border-white/10 w-full max-h-[92vh] flex flex-col shadow-pop', w)}>
            {conteudo.title && (
              <div className="flex items-start gap-3 px-6 pt-5 pb-4">
                {conteudo.Icon && (
                  <div className="h-10 w-10 rounded-[12px] bg-brand/10 text-brand-ink grid place-items-center shrink-0">
                    <conteudo.Icon className="h-5 w-5" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h3 className="text-[17px] font-semibold leading-tight">{conteudo.title}</h3>
                  {conteudo.subtitle && <p className="text-[13px] text-muted mt-0.5">{conteudo.subtitle}</p>}
                </div>
                <button onClick={onClose} className="h-7 w-7 rounded-full bg-black/[0.05] dark:bg-white/10 grid place-items-center text-muted hover:text-ink -mr-1" aria-label="Fechar">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            <div className="px-6 pb-5 pt-1 overflow-y-auto flex-1">{conteudo.children}</div>
            {conteudo.footer && <div className="px-6 py-4 border-t border-line/70 flex justify-end gap-2">{conteudo.footer}</div>}
          </motion.div>
        </motion.div>
  );
}

/* ---------------------------------- Layout ----------------------------------- */

export function PageHeader({ title, subtitle, icon: Icon, actions }: { title: string; subtitle?: string; icon?: LucideIcon; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-4 mb-7">
      <div className="flex items-center gap-3.5 flex-1 min-w-[240px]">
        {Icon && (
          <div className="h-11 w-11 rounded-[13px] brand-gradient text-brand-fg grid place-items-center shadow-[0_6px_16px_-6px_rgb(var(--brand)/0.6)]">
            <Icon className="h-[22px] w-[22px]" />
          </div>
        )}
        <div className="min-w-0">
          <TituloPagina padrao={title} />
          {subtitle && <p className="text-[13.5px] text-muted mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="block text-[11.5px] text-muted mt-1">{hint}</span>}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} {...p} className={cx('input', className)} />;
});

export function SearchBox({ value, onChange, placeholder = 'Buscar...', className, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean }) {
  const limpar = usePresenca(!!value);
  return (
    <div className={cx('relative', className)}>
      <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
      <input autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input pl-9 pr-8" aria-label={placeholder} />
      {limpar.montado && (
        <motion.button initial={{ opacity: 0, scale: 0.6 }} animate={value ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }} transition={SPRING} onAnimationComplete={limpar.aoTerminar}
          tabIndex={value ? undefined : -1} style={{ pointerEvents: value ? undefined : 'none' }}
          onClick={() => onChange('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-muted/30 text-surface grid place-items-center hover:bg-muted/50" aria-label="Limpar busca">
          <X className="h-3 w-3" strokeWidth={3} />
        </motion.button>
      )}
    </div>
  );
}

/** Campo monetário que aceita digitação no formato brasileiro. */
export function MoneyInput({ value, onChange, className, placeholder, autoFocus, disabled }: { value: number; onChange: (v: number) => void; className?: string; placeholder?: string; autoFocus?: boolean; disabled?: boolean }) {
  const fmt = (v: number) => (v ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
  const [txt, setTxt] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setTxt(fmt(value));
  }, [value]);
  return (
    <div className={cx('relative', className)}>
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-muted pointer-events-none">R$</span>
      <input
        className="input pl-9 text-right tabular-nums"
        inputMode="decimal"
        value={txt}
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder ?? '0,00'}
        onFocus={(e) => {
          focused.current = true;
          e.target.select();
        }}
        onBlur={() => {
          focused.current = false;
          setTxt(fmt(value));
        }}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d,.-]/g, '');
          setTxt(raw);
          const n = Number(raw.replace(/\./g, '').replace(',', '.'));
          onChange(isNaN(n) ? 0 : Math.round(n * 100) / 100);
        }}
      />
    </div>
  );
}

export function Toggle({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; desc?: ReactNode }) {
  const [pressionado, setPressionado] = useState(false);
  return (
    <label className="flex items-start gap-3 cursor-pointer select-none">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={typeof label === 'string' ? label : undefined}
        onClick={() => onChange(!checked)}
        onPointerDown={() => setPressionado(true)}
        onPointerUp={() => setPressionado(false)}
        onPointerLeave={() => setPressionado(false)}
        className={cx('relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors duration-300 ease-apple flex items-center px-[2px]', checked ? 'bg-[#248a3d] justify-end' : 'bg-black/[0.12] dark:bg-white/[0.16] justify-start')}>
        {/* layoutDependency: só anima quando liga/desliga (um Toggle numa parte escondida que volta a aparecer não "voa"
            do canto da tela) */}
        <motion.span layout layoutDependency={checked} animate={{ width: pressionado ? 28 : 22 }} transition={SPRING} className="h-[22px] rounded-full bg-white shadow-[0_2px_4px_rgb(0_0_0/0.2),0_0_0_0.5px_rgb(0_0_0/0.04)]" />
      </button>
      {(label || desc) && (
        <span className="pt-0.5">
          {label && <span className="block text-[13.5px] font-medium">{label}</span>}
          {desc && <span className="block text-[12px] text-muted leading-snug">{desc}</span>}
        </span>
      )}
    </label>
  );
}

/** Controle segmentado (segmented control) com indicador deslizante. */
export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode; icon?: LucideIcon; count?: number }[]; className?: string }) {
  const id = useId();
  const base = rotaBase(useLocation().pathname);
  return (
    <div role="tablist" className={cx('inline-flex p-[3px] rounded-[10px] bg-black/[0.05] dark:bg-white/[0.08] gap-0.5 flex-wrap', className)}>
      {tabs.map((t) => {
        const active = value === t.id;
        return (
          <motion.button
            key={t.id}
            role="tab"
            aria-selected={active}
            data-tab={t.id}
            whileTap={{ scale: 0.94 }}
            onClick={() => onChange(t.id)}
            className={cx('relative h-[28px] px-3 rounded-[8px] text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors duration-200', active ? 'text-ink' : 'text-muted hover:text-ink')}>
            {active && <motion.span layoutId={`seg-${id}`} transition={SPRING} className="absolute inset-0 rounded-[8px] bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.12),0_0_0_0.5px_rgb(0_0_0/0.04)] dark:bg-white/[0.14]" />}
            <span className="relative inline-flex items-center gap-1.5">
              {t.icon && <t.icon className="h-3.5 w-3.5" />}
              {typeof t.label === 'string' ? <NomeAba chave={`aba:${base}:${t.id}`} padrao={t.label} solto /> : t.label}
              {t.count !== undefined && <span className={cx('px-1.5 rounded-md text-[10.5px] tabular-nums', active ? 'bg-brand/10 text-brand-ink dark:bg-brand dark:text-brand-fg' : 'bg-surface text-muted dark:bg-white/10 dark:text-ink')}>{t.count}</span>}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

/** Número que anima suavemente até o novo valor. */
export function AnimatedNumber({ value, format = (n) => String(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value) return;
    const c = animate(from, value, { duration: 0.7, ease: EASE, onUpdate: setShown });
    return () => c.stop();
  }, [value]);
  return <span className="tabular-nums">{format(shown)}</span>;
}

export function StatCard({ label, value, icon: Icon, hint, tone = 'brand', onClick, format }: { label: string; value: ReactNode; icon: LucideIcon; hint?: ReactNode; tone?: 'brand' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet'; onClick?: () => void; format?: (n: number) => string }) {
  const tones = {
    brand: 'bg-brand/10 text-brand-ink',
    emerald: 'bg-[#34c759]/[0.12] text-[#1f7a37] dark:text-[#30d158]',
    amber: 'bg-[#ff9500]/[0.12] text-[#a14300] dark:text-[#ff9f0a]',
    rose: 'bg-[#ff3b30]/10 text-[#c4000f] dark:text-[#ff6961]',
    sky: 'bg-[#32ade6]/[0.12] text-[#00658f] dark:text-[#64d2ff]',
    violet: 'bg-[#af52de]/[0.12] text-[#7c3aa8] dark:text-[#d6a3ff]',
  };
  const Comp = onClick ? motion.button : motion.div;
  return (
    <Comp onClick={onClick} whileHover={onClick ? { y: -2 } : undefined} whileTap={onClick ? { scale: 0.985 } : undefined} transition={SPRING}
      className={cx('card p-5 text-left w-full relative overflow-hidden', onClick && 'cursor-pointer hover:shadow-float')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-medium text-muted">{label}</p>
          <p className="text-[26px] font-bold mt-1.5 tabular-nums tracking-tight truncate font-display leading-tight" data-stat={label}>
            {typeof value === 'number' ? <AnimatedNumber value={value} format={format} /> : value}
          </p>
          {hint && <p className="text-[12px] text-muted mt-1 leading-snug">{hint}</p>}
        </div>
        <div className={cx('h-10 w-10 rounded-[12px] grid place-items-center shrink-0', tones[tone])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Comp>
  );
}

export function Empty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }} className="flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="h-16 w-16 rounded-[20px] bg-brand/10 text-brand-ink grid place-items-center mb-4">
        <Icon className="h-8 w-8" strokeWidth={1.6} />
      </div>
      <h3 className="font-semibold text-[16px]">{title}</h3>
      {text && <p className="text-[13px] text-muted mt-1 max-w-sm">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = (name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  const hue = [...(name || '')].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  return (
    <div className={cx('h-9 w-9 rounded-full grid place-items-center text-[12px] font-semibold text-white shrink-0', className)}
      style={{ background: `linear-gradient(160deg, hsl(${hue} 55% 58%), hsl(${(hue + 25) % 360} 60% 38%))` }}>
      {initials}
    </div>
  );
}

export function Section({ title, desc, children, actions, icon: Icon }: { title: string; desc?: string; children: ReactNode; actions?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="card">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-line/70">
        {Icon && <Icon className="h-[18px] w-[18px] text-brand-ink" />}
        <div className="flex-1">
          <h3 className="font-semibold text-[15px]">{title}</h3>
          {desc && <p className="text-[12px] text-muted">{desc}</p>}
        </div>
        {actions}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} />;
}

/** Entrada suave de listas/grades (escalonada, com limite para não atrasar listas longas). */
export function FadeIn({ children, i = 0, className }: { children: ReactNode; i?: number; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_SOFT, delay: Math.min(i, 12) * 0.025 }} className={className}>
      {children}
    </motion.div>
  );
}

/* ---------------------------------- Seções ----------------------------------- */

export interface Secao<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  /** seção preenchida (mostra ✓) */
  ok?: boolean;
  /** seção obrigatória ainda incompleta (mostra ponto de atenção) */
  pendente?: boolean;
}

/**
 * Barra de seções numeradas e clicáveis: divide telas longas em partes que ocupam a tela inteira,
 * uma de cada vez. ✓ mostra o que já foi preenchido; o ponto laranja, o que é obrigatório e falta.
 */
export function BarraSecoes<T extends string>({ secoes, atual, onChange, className }: { secoes: Secao<T>[]; atual: T; onChange: (id: T) => void; className?: string }) {
  const id = useId();
  const base = rotaBase(useLocation().pathname);
  return (
    <nav role="tablist" aria-label="Seções" className={cx('card p-1.5 flex gap-1 overflow-x-auto', className)}>
      {secoes.map((s, i) => {
        const ativa = s.id === atual;
        return (
          <button key={s.id} type="button" role="tab" aria-selected={ativa} data-secao={s.id} onClick={() => onChange(s.id)}
            className={cx('relative flex-1 min-w-[112px] h-11 px-3 rounded-[12px] flex items-center gap-2.5 text-[13px] font-medium transition-colors', ativa ? 'text-brand-fg' : 'text-ink/80 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]')}>
            {ativa && <motion.span layoutId={`secao-${id}`} transition={SPRING} className="absolute inset-0 rounded-[12px] bg-brand shadow-[0_2px_10px_-3px_rgb(var(--brand)/0.6)]" />}
            <span className={cx('relative h-6 w-6 shrink-0 rounded-full grid place-items-center text-[11px] font-bold',
              ativa ? 'ring-[1.5px] ring-inset ring-brand-fg/70' : s.ok ? 'bg-emerald-600 text-white' : 'bg-black/[0.06] dark:bg-white/10 text-muted')}>
              {s.ok && !ativa ? <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.6} /> : i + 1}
            </span>
            <NomeAba chave={`aba:${base}:${s.id}`} padrao={s.label} />
            {s.pendente && !ativa && <span className="relative ml-auto h-2 w-2 rounded-full bg-[#ff9500] shrink-0" title="Obrigatório" />}
          </button>
        );
      })}
    </nav>
  );
}

/** Conteúdo de uma seção: entra com um deslize curto na direção da navegação. */
export function PainelSecao({ chave, direcao, children, className }: { chave: string; direcao: number; children: ReactNode; className?: string }) {
  return (
    <motion.div key={chave} role="tabpanel" initial={{ opacity: 0, x: direcao * 18 }} animate={{ opacity: 1, x: 0, transitionEnd: { transform: 'none' } }} transition={{ duration: 0.22, ease: EASE }} className={className}>
      {children}
    </motion.div>
  );
}

/**
 * Navegação entre seções (com direção da animação), sincronizada com a URL (?s= por padrão; subabas usam outro
 * nome, ex.: ?sub=). `limpar` apaga parâmetros de subabas ao trocar de seção.
 */
export function useSecoes<T extends string>(ids: T[], inicial: T, opts: { url?: boolean; param?: string; limpar?: string[] } = {}) {
  const usarUrl = opts.url !== false;
  const param = opts.param || 's';
  const daUrl = usarUrl ? (new URLSearchParams(window.location.hash.split('?')[1] || '').get(param) as T | null) : null;
  const [atual, setAtual] = useState<T>(daUrl && ids.includes(daUrl) ? daUrl : inicial);
  // a direção do deslize sai da posição da aba de origem e da de destino na lista ATUAL (uma aba criada agora,
  // como uma impressora nova, só entra na lista no próximo desenho)
  const [de, setDe] = useState<T | null>(null);
  const [direcaoGuardada, setDirecao] = useState(1);
  const iDe = de === null ? -1 : ids.indexOf(de);
  const iPara = ids.indexOf(atual);
  const direcao = iDe >= 0 && iPara >= 0 && iDe !== iPara ? (iPara > iDe ? 1 : -1) : direcaoGuardada;
  // a seção aberta deixou de existir (ex.: impressora removida): volta para a inicial
  if (!ids.includes(atual) && ids.includes(inicial)) {
    setDe(null);
    setDirecao(-1);
    setAtual(inicial);
  }
  // um link para outra seção da mesma tela (ex.: /impressoras?s=etiqueta) troca a seção aberta; abrir a tela de novo
  // sem dizer a seção (ex.: pelo menu) volta para a primeira
  const loc = useLocation();
  const ref = useRef({ atual, ids, inicial });
  ref.current = { atual, ids, inicial };
  const sincronizar = useCallback((busca: string) => {
    const { atual: a, ids: l, inicial: ini } = ref.current;
    const s = new URLSearchParams(busca).get(param) as T | null;
    const alvo = s && l.includes(s) ? s : !s && l.includes(ini) ? ini : null;
    if (!alvo || alvo === a) return;
    setDe(a);
    setDirecao(l.indexOf(alvo) >= l.indexOf(a) ? 1 : -1);
    setAtual(alvo);
  }, [param]);
  useEffect(() => {
    // lê o endereço real: a aba é gravada sem o roteador, então o loc.search dele pode estar velho (uma subaba
    // montada de novo voltaria para a parte que estava aberta antes)
    if (usarUrl) sincronizar(window.location.hash.split('?')[1] || '');
  }, [loc.key, loc.search, usarUrl, sincronizar]);
  useEffect(() => {
    if (!usarUrl) return;
    // o roteador não avisa quando o endereço volta a ser igual ao último que ele conhecia (a seção é gravada sem ele)
    const aoMudar = () => sincronizar(window.location.hash.split('?')[1] || '');
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, [usarUrl, sincronizar]);
  const ir = useCallback(
    (id: T) => {
      if (id === atual) return;
      setDe(atual);
      setDirecao(ids.indexOf(id) >= ids.indexOf(atual) ? 1 : -1);
      setAtual(id);
      if (!usarUrl) return;
      // parte do endereço ATUAL (outra lista de abas da mesma tela pode ter mudado o dela)
      const [rota, busca] = window.location.hash.split('?');
      const p = new URLSearchParams(busca || '');
      p.set(param, id);
      for (const x of opts.limpar || []) p.delete(x);
      window.history.replaceState(window.history.state, '', `${rota}?${p.toString()}`);
      document.getElementById('main')?.scrollTo({ top: 0 });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids.join('|'), atual, usarUrl, param],
  );
  const idx = ids.indexOf(atual);
  return { atual, direcao, ir, anterior: idx > 0 ? ids[idx - 1] : null, proxima: idx < ids.length - 1 ? ids[idx + 1] : null };
}

/**
 * Verdadeiro só no primeiro desenho da tela. Para `autoFocus` dentro de abas: o campo ganha o foco ao abrir a
 * tela, mas não a cada troca de aba (o conteúdo da aba é montado de novo e roubaria o foco da lista de abas).
 */
export function usePrimeiroDesenho() {
  const primeiro = useRef(true);
  useEffect(() => {
    primeiro.current = false;
  }, []);
  return primeiro.current;
}

/* ------------------------------- Abas laterais -------------------------------- */

export interface AbaLateral<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  /** segunda linha curta (ex.: tipo da impressora) */
  desc?: string;
  /** número à direita (ex.: quantos itens há na aba) */
  count?: number;
  /** cor do número: atenção (laranja) ou perigo (vermelho) */
  tom?: 'atencao' | 'perigo';
  /** seção preenchida (mostra ✓ no modo numerado) */
  ok?: boolean;
  /** obrigatória e ainda incompleta (ponto laranja) */
  pendente?: boolean;
  /** título do grupo que começa nesta aba */
  grupo?: string;
  /** esmaecida (ex.: impressora desligada) */
  apagada?: boolean;
  /** bolinha colorida no lugar do ícone (classe de fundo, ex.: a cor de uma situação da OS) */
  ponto?: string;
}

/**
 * Tela organizada em abas laterais (como as Configurações): a lista fica fixa à esquerda enquanto o conteúdo
 * da aba aparece à direita com um deslize curto — nada de rolar a página para achar a próxima função.
 * Em janelas estreitas as abas viram uma faixa no topo. Setas ↑/↓ trocam de aba pelo teclado.
 */
export function AbasLaterais<T extends string>({ abas, atual, onChange, direcao = 1, children, numeradas, rodape, className, titulo, atributo = 'secao' }: {
  abas: AbaLateral<T>[];
  atual: T;
  onChange: (id: T) => void;
  direcao?: number;
  children: ReactNode;
  /** mostra 1, 2, 3… (e ✓) no lugar dos ícones — para etapas, como na OS */
  numeradas?: boolean;
  /** botão no fim da lista (ex.: "Adicionar impressora") */
  rodape?: ReactNode;
  className?: string;
  titulo?: string;
  /** atributo data-* de cada aba (os testes e o "Ajustar a tela" localizam por ele) */
  atributo?: string;
}) {
  const id = useId();
  const base = rotaBase(useLocation().pathname);
  const iface = useStore((s) => s.settings.interface);
  // muitas abas: linhas mais baixas para a lista caber inteira na tela
  const compacta = abas.length > 9;
  const nav = useRef<HTMLElement>(null);
  const teclas = (e: React.KeyboardEvent) => {
    const passo = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key as 'ArrowDown'];
    if (!passo && e.key !== 'Home' && e.key !== 'End') return;
    if ((e.target as HTMLElement).getAttribute('role') !== 'tab') return;
    e.preventDefault();
    const i = abas.findIndex((a) => a.id === atual);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? abas.length - 1 : (i + passo + abas.length) % abas.length;
    onChange(abas[n].id);
    const alvo = () => nav.current?.querySelector<HTMLElement>(`[data-aba-id="${abas[n].id}"]`);
    alvo()?.focus();
    // o conteúdo novo é montado em seguida: se algum campo dele pegar o foco, o foco volta para a aba (as setas
    // continuam percorrendo a lista)
    requestAnimationFrame(() => {
      const a = alvo();
      if (a && document.activeElement !== a && !nav.current?.contains(document.activeElement)) a.focus();
    });
  };
  // a aba aberta fica visível na faixa horizontal (janelas estreitas)
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>(`[data-aba-id="${atual}"]`);
    const n = nav.current;
    if (el && n && n.scrollWidth > n.clientWidth) n.scrollTo({ left: el.offsetLeft - 8, behavior: 'smooth' });
  }, [atual]);
  return (
    <div className={cx('grid xl:grid-cols-[236px_minmax(0,1fr)] gap-5 xl:gap-6 items-start', className)} data-abas-laterais>
      <nav ref={nav} role="tablist" aria-orientation="vertical" aria-label={titulo || 'Seções'} onKeyDown={teclas}
        className="card p-1.5 xl:p-2 flex xl:flex-col gap-0.5 overflow-x-auto xl:overflow-x-hidden xl:sticky xl:top-4 xl:max-h-[calc(100vh-11.5rem)] xl:overflow-y-auto">
        {abas.map((a, i) => {
          const ativa = a.id === atual;
          // o nome da aba é só o rótulo (renomeável); a quantidade e a descrição são lidas como descrição
          const idDesc = `${id}-d-${a.id}`;
          const idNum = `${id}-n-${a.id}`;
          const descritores = [a.desc && idDesc, a.count !== undefined && idNum].filter(Boolean).join(' ') || undefined;
          return (
            <Fragment key={a.id}>
              {a.grupo && <div className={cx('hidden xl:block px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted', i === 0 ? 'pt-1.5' : compacta ? 'pt-2' : 'pt-3.5')}>{a.grupo}</div>}
              <button type="button" role="tab" aria-selected={ativa} tabIndex={ativa ? 0 : -1} {...{ [`data-${atributo}`]: a.id }} data-aba-id={a.id} onClick={() => onChange(a.id)}
                aria-label={nomeDe(iface, `aba:${base}:${a.id}`, a.label)} aria-describedby={descritores} title={a.desc ? `${a.label} — ${a.desc}` : undefined}
                className={cx('relative shrink-0 xl:w-full flex items-center gap-2.5 px-3 py-1.5 rounded-[10px] text-left text-[13.5px] font-medium transition-colors duration-200', compacta ? 'min-h-[32px]' : 'min-h-[38px]',
                  ativa ? 'text-brand-fg' : 'text-ink/85 hover:bg-black/[0.045] dark:hover:bg-white/[0.06]', a.apagada && !ativa && 'opacity-60')}>
                {ativa && <motion.span layoutId={`aba-lat-${id}`} transition={SPRING} className="absolute inset-0 rounded-[10px] bg-brand shadow-[0_2px_10px_-3px_rgb(var(--brand)/0.55)]" />}
                {numeradas ? (
                  <span className={cx('relative h-[22px] w-[22px] shrink-0 rounded-full grid place-items-center text-[11px] font-bold',
                    ativa ? 'ring-[1.5px] ring-inset ring-brand-fg/70' : a.ok ? 'bg-emerald-600 text-white' : 'bg-black/[0.06] dark:bg-white/10 text-muted')}>
                    {a.ok && !ativa ? <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.6} /> : i + 1}
                  </span>
                ) : a.ponto ? (
                  <span className="relative h-4 w-4 shrink-0 grid place-items-center"><span className={cx('h-2.5 w-2.5 rounded-full', a.ponto, ativa && 'ring-2 ring-brand-fg/80')} /></span>
                ) : (
                  a.icon && <a.icon className={cx('relative h-4 w-4 shrink-0', !ativa && 'text-brand-ink')} />
                )}
                <span className="relative min-w-0 flex-1 leading-tight">
                  <span className="block truncate"><NomeAba chave={`aba:${base}:${a.id}`} padrao={a.label} solto /></span>
                  {a.desc && <span id={idDesc} className={cx('hidden xl:block text-[11.5px] font-normal truncate mt-0.5', ativa ? 'text-brand-fg' : 'text-muted')}>{a.desc}</span>}
                </span>
                {a.count !== undefined && (
                  <span id={idNum} className={cx('relative shrink-0 min-w-[22px] h-[20px] px-1.5 rounded-full grid place-items-center text-[11px] font-semibold tabular-nums',
                    ativa ? 'bg-surface text-brand-ink' : a.tom === 'perigo' && a.count ? 'bg-[#ff3b30]/[0.12] text-[#c4000f] dark:text-[#ff6961]' : a.tom === 'atencao' && a.count ? 'bg-[#ff9500]/15 text-[#8a3a00] dark:text-[#ff9f0a]' : 'bg-black/[0.06] dark:bg-white/10 text-muted')}>
                    {a.count}
                  </span>
                )}
                {a.pendente && !ativa && <span className="relative h-2 w-2 rounded-full bg-[#ff9500] shrink-0" title="Obrigatório" />}
              </button>
            </Fragment>
          );
        })}
        {rodape && <div className="shrink-0 flex xl:block items-center xl:mt-1.5 xl:pt-2 xl:border-t xl:border-line/70">{rodape}</div>}
      </nav>
      <motion.div key={atual} role="tabpanel" initial={{ opacity: 0, y: direcao * 12 }} animate={{ opacity: 1, y: 0, transitionEnd: { transform: 'none' } }} transition={{ duration: 0.24, ease: EASE }}
        className="min-w-0 space-y-5" data-aba-aberta={atual}>
        {children}
      </motion.div>
    </div>
  );
}

/**
 * Subabas dentro de uma aba (controle segmentado no topo do conteúdo), para dividir uma parte longa em pedaços
 * que cabem na tela. O conteúdo desliza para o lado da navegação.
 * `manter`: as partes continuam montadas (cada uma num `<div hidden>` desenhado pela tela) — para formulários com
 * botão Salvar, o que foi digitado não se perde ao olhar outra subaba.
 */
export function SubAbas<T extends string>({ abas, atual, onChange, direcao = 1, children, acoes, className, manter }: {
  abas: { id: T; label: string; icon?: LucideIcon; count?: number }[];
  atual: T;
  onChange: (id: T) => void;
  direcao?: number;
  children: ReactNode;
  /** botões à direita da faixa de subabas */
  acoes?: ReactNode;
  className?: string;
  manter?: boolean;
}) {
  const controles = useAnimationControls();
  const primeira = useRef(true);
  useEffect(() => {
    if (!manter) return;
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    controles.set({ opacity: 0, x: direcao * 16 });
    // sem transitionEnd { transform: 'none' }: o elemento é sempre o mesmo e, com ele, o deslize das próximas trocas
    // deixaria de aparecer (com x = 0 o framer já escreve transform: none)
    controles.start({ opacity: 1, x: 0, transition: { duration: 0.22, ease: EASE } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atual, manter]);
  return (
    <div className={cx('space-y-4', className)} data-subabas>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={atual} onChange={onChange} tabs={abas} />
        {acoes && <div className="ml-auto flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
      {manter ? (
        <motion.div animate={controles} className="space-y-5" data-subaba-aberta={atual}>
          {children}
        </motion.div>
      ) : (
        <motion.div key={atual} initial={{ opacity: 0, x: direcao * 16 }} animate={{ opacity: 1, x: 0, transitionEnd: { transform: 'none' } }} transition={{ duration: 0.22, ease: EASE }} className="space-y-5" data-subaba-aberta={atual}>
          {children}
        </motion.div>
      )}
    </div>
  );
}

/* Nomes que o administrador pode trocar em "Ajustar a tela" (salvos nas configurações). */
function NomeAba({ chave, padrao, solto }: { chave: string; padrao: string; solto?: boolean }) {
  const nome = useStore((s) => nomeDe(s.settings.interface, chave, padrao));
  return <span className={solto ? undefined : 'relative truncate'} data-ui-nome={chave}>{nome}</span>;
}

function TituloPagina({ padrao }: { padrao: string }) {
  const chave = `titulo:${rotaBase(useLocation().pathname)}`;
  const nome = useStore((s) => nomeDe(s.settings.interface, chave, padrao));
  return <h1 className="text-[28px] leading-[1.15] font-bold tracking-tight" data-ui-nome={chave}>{nome}</h1>;
}

/**
 * Listas grandes (anos de OS, vendas, clientes) aparecem aos poucos: 100 por vez, com "Mostrar mais".
 * A busca e os filtros continuam valendo para todos os itens.
 */
export function useLimite<T>(itens: T[], passo = 100, chave?: unknown) {
  // desenha primeiro o que cabe na tela (a troca de tela fica lisa) e completa o lote logo depois da animação
  const inicial = Math.min(passo, 30);
  const [n, setN] = useState(inicial);
  const total = itens.length;
  // trocou a lista (outra aba ou outro filtro): já começa pequena neste mesmo desenho, sem montar o lote anterior
  const assinatura = `${total}|${String(chave ?? '')}`;
  const [ultima, setUltima] = useState(assinatura);
  if (ultima !== assinatura) {
    setUltima(assinatura);
    setN(Math.min(inicial, n));
  }
  useEffect(() => {
    if (total <= inicial) {
      setN(passo);
      return;
    }
    setN(inicial);
    // completa o lote aos poucos (um pedaço por quadro), para nenhum quadro ficar pesado em PC fraco
    let quadro = 0;
    let atual = inicial;
    const crescer = () => {
      atual = Math.min(passo, atual + 25);
      setN(atual);
      if (atual < passo) quadro = requestAnimationFrame(crescer);
    };
    const t = setTimeout(() => (quadro = requestAnimationFrame(crescer)), 320);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(quadro);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assinatura, passo, inicial]);
  const visiveis = total > n ? itens.slice(0, n) : itens;
  return { visiveis, restantes: n < passo && total > n ? 0 : Math.max(0, total - n), mais: () => setN((x) => Math.max(x, passo) + passo) };
}

export function MaisItens({ restantes, onMais, passo = 100, solto }: { restantes: number; onMais: () => void; passo?: number; solto?: boolean }) {
  if (!restantes) return null;
  return (
    <div className={cx('p-3 text-center', !solto && 'border-t border-line/70')}>
      <button type="button" className="btn-ghost btn-sm" onClick={onMais} data-mais-itens>Mostrar mais {Math.min(restantes, passo)} <span className="text-muted">(faltam {restantes})</span></button>
    </div>
  );
}
