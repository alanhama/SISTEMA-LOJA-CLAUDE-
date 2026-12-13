import { useEffect, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { useStore } from '../lib/store';
import { ROLES } from '../lib/defaults';
import { Avatar, cx, toast } from '../components/ui';
import { LogoLoja } from '../components/Layout';

export default function Login() {
  const usuarios = useStore((s) => s.usuarios.filter((u) => u.ativo));
  const loja = useStore((s) => s.settings.loja);
  const login = useStore((s) => s.login);
  const [sel, setSel] = useState(usuarios[0]?.id || '');
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState(false);

  const tentar = (p: string) => {
    const u = usuarios.find((x) => x.id === sel);
    if (!u) return;
    if (u.pin === p) {
      login(u.id);
      toast.success(`Olá, ${u.nome.split(' ')[0]}!`);
    } else if (p.length >= u.pin.length) {
      setErro(true);
      setTimeout(() => {
        setErro(false);
        setPin('');
      }, 500);
    }
  };

  const digit = (d: string) => {
    const p = (pin + d).slice(0, 6);
    setPin(p);
    tentar(p);
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) digit(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  return (
    <div className="min-h-full grid place-items-center p-6 relative overflow-hidden">
      <div className="absolute inset-0 brand-gradient opacity-[.07]" />
      <div className="absolute -top-40 -right-40 h-[520px] w-[520px] rounded-full bg-brand/20 blur-3xl" />
      <div className="absolute -bottom-40 -left-40 h-[420px] w-[420px] rounded-full bg-brand/10 blur-3xl" />
      <div className="relative w-full max-w-4xl card overflow-hidden grid md:grid-cols-2 shadow-pop">
        <div className="brand-gradient text-brand-fg p-10 flex flex-col">
          <div className="bg-white rounded-2xl p-4 self-start shadow-lg"><LogoLoja size={56} /></div>
          <h1 className="text-3xl font-extrabold mt-8 leading-tight">{loja.nome}</h1>
          <p className="text-brand-fg/80 mt-2">{loja.slogan}</p>
          <div className="mt-auto pt-10 text-xs text-brand-fg/60">CellTech Pro • Sistema de gestão para assistência técnica e venda de celulares</div>
        </div>
        <div className="p-10">
          <h2 className="text-xl font-bold flex items-center gap-2"><Lock className="h-5 w-5 text-brand-ink" /> Entrar</h2>
          <p className="text-sm text-muted">Selecione seu usuário e digite o PIN.</p>
          <div className="flex gap-2 mt-5 overflow-x-auto pb-1">
            {usuarios.map((u) => (
              <button key={u.id} onClick={() => { setSel(u.id); setPin(''); }} className={cx('flex flex-col items-center gap-1.5 p-3 rounded-2xl border min-w-[92px] transition', sel === u.id ? 'border-brand bg-brand/5 ring-4 ring-brand/10' : 'border-line hover:bg-surface-2')}>
                <Avatar name={u.nome} className="h-11 w-11 text-sm" />
                <span className="text-xs font-semibold truncate max-w-[80px]">{u.nome.split(' ')[0]}</span>
                <span className="text-[10px] text-muted">{ROLES[u.role]}</span>
              </button>
            ))}
          </div>
          {usuarios.find((u) => u.id === sel)?.pin === '' ? (
            // usuário sem PIN (o administrador criado na primeira abertura): entra com um clique
            <button className="btn-primary w-full mt-7" onClick={() => tentar('')} data-entrar-sem-pin>Entrar</button>
          ) : <>
          <div className="flex justify-center gap-3 my-7" style={erro ? { animation: 'shake .4s' } : undefined}>
            {Array.from({ length: Math.max(4, usuarios.find((u) => u.id === sel)?.pin.length || 4) }).map((_, i) => (
              <span key={i} className={cx('h-3.5 w-3.5 rounded-full transition', erro ? 'bg-rose-500' : i < pin.length ? 'bg-brand scale-110' : 'bg-line')} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2.5 max-w-[280px] mx-auto">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '<'].map((k, i) =>
              k === '' ? <span key={i} /> : (
                <button key={i} onClick={() => (k === '<' ? setPin((p) => p.slice(0, -1)) : digit(k))} className="h-14 rounded-2xl bg-surface-2 border border-line text-lg font-bold hover:bg-brand hover:text-brand-fg hover:border-brand transition active:scale-95 grid place-items-center">
                  {k === '<' ? <Delete className="h-5 w-5" /> : k}
                </button>
              ),
            )}
          </div>
          </>}
        </div>
      </div>
      <style>{`@keyframes shake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-8px)}40%,80%{transform:translateX(8px)}}`}</style>
    </div>
  );
}
