import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, KeyRound, Palette, Rocket, Smartphone, Store, Database } from 'lucide-react';
import { useStore } from '../lib/store';
import { uid } from '../lib/format';
import { gerarDemo } from '../lib/seed';
import { emptyDB } from '../lib/defaults';
import { desktop } from '../lib/bridge';
import { applyTheme } from '../lib/theme';
import type { DadosLoja, Usuario } from '../lib/types';
import { ColorPicker, DadosLojaForm, LogoUpload, PreviewImpressao } from '../components/Branding';
import { Field, Toggle, cx, toast } from '../components/ui';

const STEPS = [
  { icon: Rocket, label: 'Boas-vindas' },
  { icon: Store, label: 'Sua loja' },
  { icon: Palette, label: 'Marca' },
  { icon: KeyRound, label: 'Acesso' },
  { icon: Database, label: 'Concluir' },
];

/**
 * Versão de demonstração no navegador (build com VITE_DEMO_DIRETO=1): pula a configuração inicial e o login —
 * a loja já vem pronta com os dados de exemplo e o administrador entra direto. O programa instalado não usa isto.
 */
const DEMO_VERSAO = '3'; // muda quando os dados de exemplo mudam: quem já abriu a demonstração recebe os novos
export const demoDesatualizada = () => {
  try {
    return localStorage.getItem('ct-demo-versao') !== DEMO_VERSAO;
  } catch {
    return false;
  }
};
export function entrarDireto() {
  const s = useStore.getState();
  if (!s.settings.onboardingDone || demoDesatualizada()) {
    try {
      localStorage.setItem('ct-demo-versao', DEMO_VERSAO);
    } catch {
      /* sem armazenamento: usa os dados só nesta visita */
    }
    const user: Usuario = { id: uid(), nome: 'Administrador', pin: '1234', role: 'admin', comissaoVenda: 0, comissaoServico: 0, ativo: true };
    s.replaceAll({ ...emptyDB(), settings: s.settings, ...gerarDemo({ ...emptyDB(), settings: s.settings }, user) });
    useStore.getState().setSettings((cur) => ({ ...cur, loja: { ...cur.loja, nome: cur.loja.nome || 'Loja de Demonstração' }, onboardingDone: true }));
  }
  const st = useStore.getState();
  if (!st.usuarioId) {
    const admin = st.usuarios.find((x) => x.role === 'admin' && x.ativo) || st.usuarios[0];
    if (admin) st.login(admin.id);
  }
}

/** Primeira abertura do programa: cria a loja e o administrador (sem senha) e entra direto — sem assistente. */
export function criarLojaPadrao() {
  const s = useStore.getState();
  if (s.settings.onboardingDone) return;
  const user: Usuario = { id: uid(), nome: 'Administrador', pin: '', role: 'admin', comissaoVenda: 0, comissaoServico: 0, ativo: true };
  if (!s.usuarios.some((x) => x.role === 'admin' && x.ativo)) s.upsert('usuarios', user);
  useStore.getState().setSettings((cur) => ({ ...cur, loja: { ...cur.loja, nome: cur.loja.nome || 'Minha Loja' }, onboardingDone: true }));
}

/** Assistente de primeira execução: só nos testes automatizados (o programa abre direto). */
export const mostrarAssistente = () => {
  if (desktop()?.assistenteInicial) return true;
  try {
    return localStorage.getItem('ct-assistente') === '1';
  } catch {
    return false;
  }
};

export default function Onboarding() {
  const st = useStore();
  const [step, setStep] = useState(0);
  const [loja, setLoja] = useState<DadosLoja>({ ...st.settings.loja, nome: '' });
  const [logo, setLogo] = useState(st.settings.logo);
  const [cor, setCor] = useState(st.settings.corPrimaria);
  const [admin, setAdmin] = useState({ nome: '', pin: '', pin2: '' });
  const [demo, setDemo] = useState(true);

  const next = () => {
    if (step === 1 && !loja.nome.trim()) return toast.error('Informe o nome da loja.');
    if (step === 3) {
      if (!admin.nome.trim()) return toast.error('Informe seu nome.');
      if (!/^\d{4,6}$/.test(admin.pin)) return toast.error('O PIN deve ter de 4 a 6 números.');
      if (admin.pin !== admin.pin2) return toast.error('Os PINs não conferem.');
    }
    setStep((s) => s + 1);
  };

  const finish = () => {
    const user: Usuario = { id: uid(), nome: admin.nome.trim(), pin: admin.pin, role: 'admin', comissaoVenda: 0, comissaoServico: 0, ativo: true };
    const s = useStore.getState();
    if (demo) s.replaceAll({ ...JSON.parse(s.exportJSON()), ...gerarDemo(s, user) });
    else s.upsert('usuarios', user);
    useStore.getState().setSettings((cur) => ({ ...cur, loja, logo, corPrimaria: cor, onboardingDone: true }));
    useStore.getState().login(user.id);
    toast.success(`Tudo pronto! Bem-vindo(a) ao sistema da ${loja.nome}.`);
  };

  return (
    <div className="min-h-full flex">
      <div className="hidden lg:flex w-[420px] brand-gradient text-brand-fg p-10 flex-col relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-fg/10" />
        <div className="absolute -left-16 bottom-10 h-56 w-56 rounded-full bg-brand-fg/5" />
        <div className="flex items-center gap-3 relative">
          <div className="h-11 w-11 rounded-xl bg-brand-fg/15 grid place-items-center"><Smartphone className="h-6 w-6" /></div>
          <div className="font-extrabold text-lg">CellTech Pro</div>
        </div>
        <div className="mt-16 space-y-6 relative">
          {STEPS.map((s, i) => (
            <div key={s.label} className={cx('flex items-center gap-4 transition', i > step && 'opacity-50')}>
              <div className={cx('h-10 w-10 rounded-xl grid place-items-center', i < step ? 'bg-white text-brand-ink' : i === step ? 'bg-brand-fg/25 ring-2 ring-white' : 'bg-brand-fg/10')}>
                {i < step ? <Check className="h-5 w-5" /> : <s.icon className="h-5 w-5" />}
              </div>
              <div className="font-semibold">{s.label}</div>
            </div>
          ))}
        </div>
        <p className="mt-auto text-sm text-brand-fg/70 relative">Sistema completo para assistência técnica e venda de celulares. Ordens de serviço, PDV, estoque de peças com lista de pedidos, CRM, notas fiscais e impressão com sua marca.</p>
      </div>

      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto p-8 lg:p-12 animate-fade-in" key={step}>
            {step === 0 && (
              <div className="text-center pt-10">
                <div className="h-20 w-20 rounded-3xl brand-gradient grid place-items-center mx-auto shadow-xl shadow-brand/30"><Rocket className="h-10 w-10 text-brand-fg" /></div>
                <h1 className="text-3xl font-extrabold mt-6 tracking-tight">Vamos configurar sua loja</h1>
                <p className="text-muted mt-3 max-w-lg mx-auto">Em menos de 2 minutos o sistema estará com o nome, a logo e as cores da sua loja. Tudo que for impresso — ordens de serviço, etiquetas, garantias e cupons — já sairá com a sua marca.</p>
                <div className="grid grid-cols-3 gap-4 mt-10 text-left">
                  {[
                    ['Ordens de serviço', 'Checklist, senha/padrão, laudo, status e WhatsApp'],
                    ['Vendas e estoque', 'PDV com IMEI, troca, parcelamento e estoque de peças'],
                    ['Compras', 'Lista de pedidos de peças gerada pelas ordens de serviço'],
                  ].map(([t, d]) => (
                    <div key={t} className="card p-4"><div className="font-bold text-sm">{t}</div><div className="text-xs text-muted mt-1">{d}</div></div>
                  ))}
                </div>
              </div>
            )}
            {step === 1 && (
              <>
                <h2 className="text-2xl font-extrabold">Dados da loja</h2>
                <p className="text-muted mb-8">Essas informações aparecem no cabeçalho de todos os documentos impressos.</p>
                <DadosLojaForm loja={loja} onChange={setLoja} />
              </>
            )}
            {step === 2 && (
              <>
                <h2 className="text-2xl font-extrabold">Sua marca</h2>
                <p className="text-muted mb-8">Envie a logo e escolha a cor principal. O sistema inteiro se adapta à sua identidade visual.</p>
                <LogoUpload value={logo} onChange={setLogo} />
                <div className="mt-8">
                  <span className="label">Cor principal</span>
                  <ColorPicker value={cor} onChange={(c) => { setCor(c); applyTheme(c, st.settings.tema); }} />
                </div>
                <div className="mt-8">
                  <span className="label">Prévia da impressão</span>
                  <PreviewImpressao loja={loja} logo={logo} cor={cor} />
                </div>
              </>
            )}
            {step === 3 && (
              <>
                <h2 className="text-2xl font-extrabold">Acesso do administrador</h2>
                <p className="text-muted mb-8">Você usará esse PIN para entrar no sistema. Depois poderá cadastrar vendedores e técnicos com permissões próprias.</p>
                <div className="grid grid-cols-2 gap-4 max-w-lg">
                  <Field label="Seu nome" className="col-span-2"><input className="input" autoFocus value={admin.nome} onChange={(e) => setAdmin({ ...admin, nome: e.target.value })} /></Field>
                  <Field label="PIN (4 a 6 números)"><input className="input tracking-[.5em]" type="password" inputMode="numeric" maxLength={6} value={admin.pin} onChange={(e) => setAdmin({ ...admin, pin: e.target.value.replace(/\D/g, '') })} /></Field>
                  <Field label="Confirme o PIN"><input className="input tracking-[.5em]" type="password" inputMode="numeric" maxLength={6} value={admin.pin2} onChange={(e) => setAdmin({ ...admin, pin2: e.target.value.replace(/\D/g, '') })} /></Field>
                </div>
              </>
            )}
            {step === 4 && (
              <>
                <h2 className="text-2xl font-extrabold">Quase lá!</h2>
                <p className="text-muted mb-8">Deseja começar com dados de demonstração? Ótimo para conhecer o sistema ou apresentar para clientes. Você pode apagá-los depois em Configurações.</p>
                <div className="card p-5">
                  <Toggle checked={demo} onChange={setDemo} label="Carregar dados de demonstração" desc="Clientes, aparelhos, peças, ordens de serviço e vendas de exemplo." />
                </div>
                <div className="card p-5 mt-4 text-sm text-muted">
                  <b className="text-ink">Próximos passos sugeridos:</b>
                  <ol className="list-decimal ml-5 mt-2 space-y-1">
                    <li>Configure suas impressoras (A4, térmica e etiquetas) no menu <b>Impressoras</b>.</li>
                    <li>Cadastre seus produtos, aparelhos e peças no <b>Estoque</b>.</li>
                    <li>Ajuste termos de garantia e taxas da maquininha em <b>Configurações</b>.</li>
                  </ol>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="border-t border-line p-5 flex justify-between max-w-3xl w-full mx-auto">
          <button className="btn-ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}><ArrowLeft className="h-4 w-4" /> Voltar</button>
          {step < 4 ? (
            <button className="btn-primary" onClick={next}>Continuar <ArrowRight className="h-4 w-4" /></button>
          ) : (
            <button className="btn-primary" onClick={finish}><Rocket className="h-4 w-4" /> Começar a usar</button>
          )}
        </div>
      </div>
    </div>
  );
}
