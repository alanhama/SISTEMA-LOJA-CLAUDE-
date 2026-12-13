import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Bell, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Plus, Search, ShoppingCart, Sparkles, Sun, Smartphone, Wrench, Package, User as UserIcon,
} from 'lucide-react';
import { useStore, useUsuario } from '../lib/store';
import { NAV } from '../lib/nav';
import { ROLES } from '../lib/defaults';
import { calcularAlertas } from '../lib/alertas';
import { rotaBase } from '../lib/interfaceAjuste';
import { BotaoAjustarTela, useLarguraMenu, useNome } from './AjusteInterface';
import { useMinuto } from './CampoPrevisao';
import { matches, padNum, money } from '../lib/format';
import { statusLicenca } from '../lib/licenca';
import { Avatar, EASE, SPRING, cx, usePresenca } from './ui';
import { trocarTemaAnimado } from '../lib/theme';
import { AssistantPanel, useAssistente } from '../ai/AssistantPanel';
import { BotaoAtualizacao } from './Atualizacoes';

export function LogoLoja({ size = 40, className }: { size?: number; className?: string }) {
  const logo = useStore((s) => s.settings.logo);
  const nome = useStore((s) => s.settings.loja.nome);
  if (logo) return <img src={logo} alt={nome} style={{ height: size, maxWidth: size * 2.6 }} className={cx('object-contain', className)} />;
  return (
    <div style={{ height: size, width: size }} className={cx('rounded-[28%] brand-gradient text-brand-fg grid place-items-center shadow-[0_6px_16px_-6px_rgb(var(--brand)/0.6)]', className)}>
      <Smartphone style={{ height: size * 0.5, width: size * 0.5 }} />
    </div>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('ct-sidebar') === '1';
    } catch {
      return false;
    }
  });
  const u = useUsuario()!;
  const loc = useLocation();
  const loja = useStore((s) => s.settings.loja);
  const logo = useStore((s) => s.settings.logo);
  const lic = useStore((s) => s.settings.licenca);
  const logout = useStore((s) => s.logout);
  const itens = NAV.filter((n) => n.roles.includes(u.role));
  const grupos = [...new Set(itens.map((i) => i.grupo))];
  const licenca = statusLicenca(loja.cnpj, lic.chave, lic.instaladoEm);
  const assistenteAberto = useAssistente((s) => s.open);
  const painelIA = usePresenca(assistenteAberto);
  const larguraMenu = useLarguraMenu();

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem('ct-sidebar', c ? '0' : '1');
      } catch {
        /* ignora */
      }
      return !c;
    });
  };

  return (
    <div className="h-full flex bg-canvas">
      <motion.aside animate={{ width: collapsed ? 72 : larguraMenu }} transition={SPRING} className="h-full shrink-0 flex flex-col vibrancy border-r border-black/[0.06] dark:border-white/[0.07] relative z-20 overflow-hidden" aria-label="Menu principal" data-ui-raiz="menu">
        <div className={cx('flex items-center gap-3 h-[60px] shrink-0', collapsed ? 'justify-center px-2' : 'px-4')}>
          {collapsed ? <LogoLoja size={34} className="!max-w-[48px]" /> : logo ? (
            <LogoLoja size={40} className="!max-w-[190px]" />
          ) : (
            <>
              <LogoLoja size={34} />
              <div className="min-w-0">
                <div className="font-semibold leading-tight text-[13.5px] line-clamp-2">{loja.nome}</div>
                <div className="text-[11px] text-muted truncate">Gestão & Assistência</div>
              </div>
            </>
          )}
        </div>
        <nav className="flex-1 overflow-y-auto overflow-x-hidden py-2 px-2.5 space-y-4">
          {grupos.map((g) => (
            <div key={g}>
              {!collapsed && <div className="px-2.5 mb-1 text-[11px] font-semibold text-muted">{g}</div>}
              <div className="space-y-px">
                {itens.filter((i) => i.grupo === g).map((i) => {
                  const active = i.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(i.to);
                  return (
                    <NavLink key={i.to} to={i.to} title={collapsed ? i.label : undefined} data-nav={i.to}
                      className={cx('group relative flex items-center gap-2.5 h-[34px] rounded-[9px] text-[13.5px] transition-colors duration-150', collapsed ? 'justify-center' : 'px-2.5',
                        active ? 'text-brand-fg font-medium' : 'text-ink/80 hover:bg-black/[0.045] dark:hover:bg-white/[0.06]')}>
                      {active && <motion.span layoutId="nav-pill" transition={SPRING} className="absolute inset-0 rounded-[9px] bg-brand shadow-[0_2px_8px_-2px_rgb(var(--brand)/0.5)]" />}
                      <motion.span key={active ? 'ativo' : 'inativo'} className="relative grid place-items-center shrink-0"
                        initial={active ? { scale: 0.55, rotate: -18 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 15 }}>
                        <i.icon className={cx('h-[17px] w-[17px]', !active && 'text-brand-ink')} strokeWidth={active ? 2.3 : 2} />
                      </motion.span>
                      {!collapsed && <NomeMenu to={i.to} label={i.label} />}
                      {!collapsed && i.atalho && <span className={cx('relative text-[10px] font-mono', active ? 'opacity-70' : 'text-muted')}>{i.atalho}</span>}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        {!licenca.ativa && !collapsed && (
          <NavLink to="/configuracoes?aba=licenca" className="mx-2.5 mb-2 p-3 rounded-[12px] bg-[#ff9500]/10 border border-[#ff9500]/25 text-[12px] hover:bg-[#ff9500]/15 transition-colors">
            <b className="text-[#a14300] dark:text-[#ff9f0a]">Versão de avaliação</b>
            <div className="text-muted">{licenca.diasRestantes} dias restantes · ativar licença</div>
          </NavLink>
        )}
        <div className={cx('border-t border-line/70 p-2.5 flex items-center gap-2.5', collapsed && 'flex-col')}>
          <Avatar name={u.nome} className="h-8 w-8" />
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-semibold truncate">{u.nome}</div>
              <div className="text-[11px] text-muted">{ROLES[u.role]}</div>
            </div>
          )}
          <button onClick={logout} className="btn-icon btn-ghost !h-8 !w-8 text-muted" title="Sair" aria-label="Sair">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </motion.aside>
      <div className="flex-1 min-w-0 flex flex-col relative">
        <Topbar collapsed={collapsed} onToggle={toggle} />
        <main className="flex-1 overflow-y-auto" id="main">
          {/* troca de tela leve: deslize curto + esmaecimento (só opacidade/transform, roda liso em qualquer PC) e conteúdo em cascata */}
          <motion.div key={loc.pathname} data-tela={loc.pathname} data-ui-raiz={rotaBase(loc.pathname)}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transitionEnd: { transform: 'none' } }}
            transition={{ duration: 0.26, ease: EASE }}
            className="cascata max-w-[1600px] mx-auto px-6 lg:px-9 py-7">
            {children}
          </motion.div>
        </main>
      </div>
      {painelIA.montado && <AssistantPanel aberto={assistenteAberto} aoTerminar={painelIA.aoTerminar} />}
    </div>
  );
}

function Topbar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const nav = useNavigate();
  const u = useUsuario()!;
  const tema = useStore((s) => s.settings.tema);
  const corPrimaria = useStore((s) => s.settings.corPrimaria);
  // aparência efetiva (o tema "automático" segue o sistema)
  const escuro = tema === 'dark' || (tema === 'system' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const setSettings = useStore((s) => s.setSettings);
  // número da abertura (0 = fechada): cada abertura começa com a busca limpa
  const [palette, setPaletteN] = useState(0);
  const setPalette = (v: boolean) => setPaletteN(v ? Date.now() : 0);
  const [bell, setBell] = useState(false);
  const busca = usePresenca(palette > 0);
  const menuAlertas = usePresenca(bell);
  const ordens = useStore((s) => s.ordens);
  const produtos = useStore((s) => s.produtos);
  const pedidos = useStore((s) => s.pedidos);
  const clientes = useStore((s) => s.clientes);
  const minuto = useMinuto();
  const alertas = useMemo(() => calcularAlertas({ ordens, produtos, clientes, pedidos }), [ordens, produtos, clientes, pedidos, minuto]);
  const toggleAssistente = useAssistente((s) => s.toggle);
  const iaAtiva = useStore((s) => s.settings.ia.ativo);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBell(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(true);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        toggleAssistente();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [toggleAssistente]);

  return (
    <header className="h-[60px] shrink-0 vibrancy border-b border-black/[0.06] dark:border-white/[0.07] flex items-center gap-2.5 px-4 lg:px-6 sticky top-0 z-10">
      <button className="btn-icon btn-ghost !h-8 !w-8 text-muted" onClick={onToggle} title={collapsed ? 'Expandir menu' : 'Recolher menu'} aria-label="Alternar menu">
        {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
      </button>
      <button onClick={() => setPalette(true)} data-testid="busca-global" className="flex-1 min-w-[200px] max-w-lg h-9 rounded-[10px] bg-black/[0.045] dark:bg-white/[0.07] flex items-center gap-2 px-3 text-[13px] text-muted hover:bg-black/[0.07] dark:hover:bg-white/[0.1] transition-colors whitespace-nowrap">
        <Search className="h-4 w-4" />
        <span className="flex-1 text-left truncate">Buscar cliente, OS, produto, IMEI…</span>
        <span className="kbd">Ctrl K</span>
      </button>
      <div className="flex-1" />
      <BotaoAtualizacao />
      <motion.button whileTap={{ scale: 0.96 }} onClick={toggleAssistente} data-testid="abrir-assistente"
        className="btn h-9 px-3.5 text-[13px] font-semibold text-white bg-[linear-gradient(120deg,#7b5cff,#d6246e_60%,#ff8a00)] shadow-[0_4px_14px_-4px_rgb(214_36_110/0.55)] hover:brightness-110" title="Assistente de IA (Ctrl+J)">
        <Sparkles className="h-4 w-4" /> <span className="hidden md:inline">Assistente</span>
        {!iaAtiva && <span className="h-1.5 w-1.5 rounded-full bg-white/80" />}
      </motion.button>
      {u.role !== 'tecnico' && (
        <button onClick={() => nav('/pdv')} className="btn-outline hidden lg:inline-flex">
          <ShoppingCart className="h-4 w-4" /> Nova venda
        </button>
      )}
      <button onClick={() => nav('/os/nova')} className="btn-primary">
        <Plus className="h-4 w-4" /> Nova OS
      </button>
      <BotaoAjustarTela />
      <button className="btn-icon btn-ghost !h-8 !w-8" title="Alternar tema" aria-label="Alternar tema"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const novo = escuro ? 'light' : 'dark';
          trocarTemaAnimado(corPrimaria, novo, { x: r.left + r.width / 2, y: r.top + r.height / 2 }, () => setSettings({ tema: novo }));
        }}>
        <motion.span key={escuro ? 'sol' : 'lua'} initial={{ rotate: -120, opacity: 0, scale: 0.4 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 18 }} className="grid place-items-center">
          {escuro ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </motion.span>
      </button>
      <div className="relative">
        <button className="btn-icon btn-ghost !h-8 !w-8 relative" onClick={() => setBell((b) => !b)} title="Alertas" aria-label="Alertas">
          <Bell className="h-[18px] w-[18px]" />
          {alertas.length > 0 && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={SPRING} className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-[#d70015] text-white text-[10px] font-bold grid place-items-center">{alertas.length}</motion.span>
          )}
        </button>
        {menuAlertas.montado && (
            <>
              {bell && <div className="fixed inset-0 z-30" onClick={() => setBell(false)} />}
              <motion.div initial={{ opacity: 0, scale: 0.95, y: -6 }} animate={bell ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.97, y: -4 }} transition={SPRING} style={{ transformOrigin: 'top right', pointerEvents: bell ? undefined : 'none' }}
                onAnimationComplete={menuAlertas.aoTerminar} aria-hidden={!bell || undefined}
                className="absolute right-0 top-11 z-40 w-[380px] glass rounded-[16px] border border-black/[0.07] dark:border-white/10 shadow-pop overflow-hidden" role="menu">
                <div className="px-4 py-3 border-b border-line/70 font-semibold text-[14px] flex items-center gap-2"><Bell className="h-4 w-4 text-brand-ink" /> Alertas e lembretes</div>
                <div className="max-h-[420px] overflow-y-auto">
                  {alertas.length === 0 && <p className="p-6 text-[13px] text-muted text-center">Tudo em dia! 🎉</p>}
                  {alertas.map((a) => (
                    <button key={a.id} onClick={() => { setBell(false); nav(a.link); }} className="w-full text-left px-4 py-2.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex gap-3 transition-colors">
                      <span className={cx('mt-1.5 h-2 w-2 rounded-full shrink-0', a.gravidade === 'critico' ? 'bg-[#ff3b30]' : a.gravidade === 'aviso' ? 'bg-[#ff9500]' : 'bg-[#0a84ff]')} />
                      <span>
                        <span className="block text-[13px] font-semibold">{a.titulo}</span>
                        <span className="block text-[12px] text-muted">{a.texto}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </motion.div>
            </>
          )}
      </div>
      {busca.montado && <CommandPalette aberta={palette > 0} abertura={palette} onClose={() => setPalette(false)} aoTerminar={busca.aoTerminar} />}
    </header>
  );
}

function CommandPalette({ aberta, abertura, onClose, aoTerminar }: { aberta: boolean; abertura: number; onClose: () => void; aoTerminar: () => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const clientes = useStore((s) => s.clientes);
  const ordens = useStore((s) => s.ordens);
  const produtos = useStore((s) => s.produtos);
  const inputRef = useRef<HTMLInputElement>(null);
  const abrirIA = useAssistente((s) => s.perguntar);

  const results = useMemo(() => {
    type R = { key: string; icon: typeof Search; title: string; sub: string; go: () => void; grupo: string };
    const out: R[] = [];
    if (!q.trim()) {
      for (const n of NAV) out.push({ key: n.to, icon: n.icon, title: n.label, sub: 'Ir para', go: () => nav(n.to), grupo: 'Navegação' });
      return out;
    }
    const nomeCli = (id: string) => clientes.find((c) => c.id === id)?.nome || '';
    for (const o of ordens.filter((o) => matches(q, padNum(o.numero), o.numero, o.aparelho.modelo, o.aparelho.marca, o.aparelho.imei, nomeCli(o.clienteId))).slice(0, 6))
      out.push({ key: 'os' + o.id, icon: Wrench, title: `OS ${padNum(o.numero)} — ${o.aparelho.marca} ${o.aparelho.modelo}`, sub: nomeCli(o.clienteId), go: () => nav(`/os/${o.id}`), grupo: 'Ordens de serviço' });
    for (const c of clientes.filter((c) => matches(q, c.nome, c.telefone, c.cpf, c.email)).slice(0, 6))
      out.push({ key: 'c' + c.id, icon: UserIcon, title: c.nome, sub: c.telefone, go: () => nav(`/clientes/${c.id}`), grupo: 'Clientes' });
    for (const p of produtos.filter((p) => matches(q, p.nome, p.sku, p.codigoBarras, p.imei, p.modelo)).slice(0, 6))
      out.push({ key: 'p' + p.id, icon: Package, title: p.nome, sub: `${p.sku} • ${money(p.preco)} • estoque ${p.estoque}`, go: () => nav(`/estoque?q=${encodeURIComponent(p.sku)}`), grupo: 'Produtos' });
    for (const n of NAV.filter((n) => matches(q, n.label))) out.push({ key: n.to, icon: n.icon, title: n.label, sub: 'Ir para', go: () => nav(n.to), grupo: 'Navegação' });
    out.push({ key: 'ia', icon: Sparkles, title: `Perguntar ao assistente: “${q}”`, sub: 'Inteligência artificial', go: () => abrirIA(q), grupo: 'Assistente' });
    return out;
  }, [q, clientes, ordens, produtos, nav, abrirIA]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    if (!abertura) return;
    setQ('');
    setSel(0);
    inputRef.current?.focus();
  }, [abertura]);

  const run = (i: number) => {
    const r = results[i];
    if (r) {
      r.go();
      onClose();
    }
  };

  return (
    <motion.div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[3px] flex items-start justify-center pt-[12vh] px-4" initial={{ opacity: 0 }} animate={{ opacity: aberta ? 1 : 0 }} transition={{ duration: 0.18 }}
      onAnimationComplete={aoTerminar} style={{ pointerEvents: aberta ? undefined : 'none' }} aria-hidden={!aberta || undefined}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ opacity: 0, scale: 0.96, y: -8 }} animate={aberta ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.98, y: 0 }} transition={SPRING}
        className="w-full max-w-[640px] glass rounded-[18px] border border-black/[0.07] dark:border-white/10 shadow-pop overflow-hidden" role="dialog" aria-label="Busca global">
        <div className="flex items-center gap-3 px-4 border-b border-line/70">
          <Search className="h-5 w-5 text-muted" />
          <input ref={inputRef} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Digite nome, telefone, nº da OS, IMEI, SKU…" aria-label="Buscar"
            className="flex-1 h-14 bg-transparent outline-none text-[17px] placeholder:text-muted"
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === 'Enter') run(sel);
            }} />
          <span className="kbd">Esc</span>
        </div>
        <div className="max-h-[52vh] overflow-y-auto p-2">
          {results.map((r, i) => (
            <div key={r.key}>
              {(i === 0 || results[i - 1].grupo !== r.grupo) && <div className="px-3 pt-2.5 pb-1 text-[11px] font-semibold text-muted">{r.grupo}</div>}
              <button onMouseEnter={() => setSel(i)} onClick={() => run(i)} className={cx('relative w-full flex items-center gap-3 px-3 py-2 rounded-[10px] text-left', sel === i ? 'text-brand-fg' : '')}>
                {sel === i && <motion.span layoutId="palette-sel" transition={SPRING} className="absolute inset-0 rounded-[10px] bg-brand" />}
                <r.icon className={cx('relative h-4 w-4 shrink-0', sel === i ? '' : 'text-brand-ink')} />
                <span className="relative flex-1 min-w-0">
                  <span className="block text-[13.5px] font-medium truncate">{r.title}</span>
                  <span className={cx('block text-[12px] truncate', sel === i ? 'opacity-80' : 'text-muted')}>{r.sub}</span>
                </span>
              </button>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

/** Nome do item do menu (o administrador pode trocar em "Ajustar a tela"). */
function NomeMenu({ to, label }: { to: string; label: string }) {
  const nome = useNome(`menu:${to}`, label);
  return <span className="relative flex-1 truncate" data-ui-nome={`menu:${to}`}>{nome}</span>;
}
