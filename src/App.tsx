import { Suspense, lazy, useEffect, useMemo } from 'react';
import { MotionConfig } from 'framer-motion';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { startAutoSave, useStore, useUsuario } from './lib/store';
import { aplicarEfeitos, applyTheme } from './lib/theme';
import { desktop } from './lib/bridge';
import { statusLicenca } from './lib/licenca';
import { NAV } from './lib/nav';
import { ConfirmHost, Toaster, toast } from './components/ui';
import { EstilosInterface, PainelAjuste } from './components/AjusteInterface';
import { PrintCenter } from './print/engine';
import { DispositivosHost } from './components/Dispositivos';
import { ErroTela, RelatarProblemaHost } from './components/RelatoriosErro';
import { JanelaAtualizacao, iniciarAtualizacoes } from './components/Atualizacoes';
import { aplicarAutoConfiguracao } from './components/ImpressorasDoComputador';
import { anotar, instalarCapturaErros, logTela, resumoParaDiagnostico } from './lib/relatorios';
import Layout from './components/Layout';
import Onboarding, { criarLojaPadrao, demoDesatualizada, entrarDireto, mostrarAssistente } from './pages/Onboarding';
import Login from './pages/Login';
import LicencaExpirada from './pages/LicencaExpirada';
import { Skeleton } from './components/ui';

instalarCapturaErros();
iniciarAtualizacoes();

const PDV = lazy(() => import('./pages/PDV'));
const Vendas = lazy(() => import('./pages/Vendas'));
const OrdensServico = lazy(() => import('./pages/OrdensServico'));
const OSDetalhe = lazy(() => import('./pages/OSDetalhe'));
const Estoque = lazy(() => import('./pages/Estoque'));
const Clientes = lazy(() => import('./pages/Clientes'));
const Relatorios = lazy(() => import('./pages/Relatorios'));
const Garantias = lazy(() => import('./pages/Garantias'));
const Impressoras = lazy(() => import('./pages/Impressoras'));
const Configuracoes = lazy(() => import('./pages/Configuracoes'));
const NotasFiscais = lazy(() => import('./pages/NotasFiscais'));

import { useAtualizacaoDasContas } from './ai/contas';

export default function App() {
  const hydrated = useStore((s) => s.hydrated);
  const settings = useStore((s) => s.settings);
  const usuario = useUsuario();
  const nav = useNavigate();
  const location = useLocation();
  // trilha das telas abertas (vai junto nos relatórios de erro)
  useEffect(() => {
    anotar(`tela ${location.pathname}`);
    logTela('info', 'navegacao', location.pathname);
  }, [location.pathname]);
  // retrato da configuração para o diagnóstico automático (desktop): ao entrar e a cada 30 min
  const logado = !!usuario;
  // contas de IA: modelos novos e limites atualizados sozinhos (ao entrar e a cada 6 horas)
  useAtualizacaoDasContas(logado && settings.ia.ativo);
  // primeira abertura no computador da loja: liga sozinho etiqueta/OS/garantia às impressoras instaladas
  const autoImpressoras = settings.impressorasAutoConfiguradas;
  useEffect(() => {
    const d = desktop();
    if (!d || !logado || autoImpressoras) return;
    void d.printers.list().then((lista) => {
      if (!lista.length) return;
      const feito = aplicarAutoConfiguracao(lista.map((p) => p.name));
      useStore.getState().setSettings({ impressorasAutoConfiguradas: true });
      if (feito.length) {
        logTela('info', 'impressoras', 'Impressoras configuradas automaticamente', { ligacoes: feito.map((p) => `${p.doc}→${p.sistema}`).join('; ') });
        toast.success(`Impressoras configuradas: ${feito.map((p) => `${p.apelido.split(' — ')[0]} → ${p.sistema}`).join(' · ')}. Confira em Impressoras.`);
      }
    });
  }, [logado, autoImpressoras]);
  useEffect(() => {
    const d = desktop();
    if (!d || !logado) return;
    const enviar = () => void d.diagnostico.resumo(resumoParaDiagnostico(useStore.getState())).catch(() => undefined);
    enviar();
    const t = setInterval(enviar, 30 * 60 * 1000);
    return () => clearInterval(t);
  }, [logado]);

  useEffect(() => {
    useStore.getState().hydrate();
    const unsub = startAutoSave();
    const onErr = (e: Event) => toast.error('Não foi possível salvar os dados: ' + (e as CustomEvent).detail);
    window.addEventListener('celltech:save-error', onErr);
    return () => {
      unsub();
      window.removeEventListener('celltech:save-error', onErr);
    };
  }, []);

  const efeitosLeves = useMemo(() => aplicarEfeitos(settings.efeitos), [settings.efeitos]);

  useEffect(() => {
    applyTheme(settings.corPrimaria, settings.tema);
    document.title = settings.loja.nome ? `${settings.loja.nome} — CellTech Pro` : 'CellTech Pro';
  }, [settings.corPrimaria, settings.tema, settings.loja.nome]);

  useEffect(() => {
    desktop()?.devices.setTools({ libimobiledevice: settings.ferramentas.libimobiledevicePath, adb: settings.ferramentas.adbPath });
  }, [settings.ferramentas.libimobiledevicePath, settings.ferramentas.adbPath]);

  useEffect(() => {
    if (!usuario) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'F2' && usuario.role !== 'tecnico') {
        e.preventDefault();
        nav('/pdv');
      } else if (e.key === 'F3') {
        e.preventDefault();
        nav('/os/nova');
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [usuario, nav]);

  // demonstração no navegador: entra direto no sistema (sem boas-vindas nem PIN)
  const direto = import.meta.env.VITE_DEMO_DIRETO === '1';
  const precisaEntrar = direto && (!settings.onboardingDone || !usuario || demoDesatualizada());
  useEffect(() => {
    if (hydrated && precisaEntrar) entrarDireto();
  }, [hydrated, precisaEntrar]);
  // o programa abre direto: primeira vez cria a loja e o administrador; com um único usuário, entra sem PIN
  const assistente = !direto && !settings.onboardingDone && mostrarAssistente();
  const ativos = useStore((s) => s.usuarios.filter((x) => x.ativo));
  const unico = ativos.length === 1 ? ativos[0] : null;
  const precisaCriar = hydrated && !direto && !assistente && !settings.onboardingDone;
  const entrarSozinho = hydrated && !direto && settings.onboardingDone && !usuario && !!unico && !unico.pin;
  useEffect(() => {
    if (precisaCriar) criarLojaPadrao();
    else if (entrarSozinho && unico) useStore.getState().login(unico.id);
  }, [precisaCriar, entrarSozinho, unico]);

  if (!hydrated || precisaEntrar || precisaCriar || entrarSozinho)
    return (
      <div className="h-full grid place-items-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-ink" />
      </div>
    );

  const lic = statusLicenca(settings.loja.cnpj, settings.licenca.chave, settings.licenca.instaladoEm);

  const body = !settings.onboardingDone ? (
    <Onboarding />
  ) : lic.expirada ? (
    <LicencaExpirada />
  ) : !usuario ? (
    <Login />
  ) : (
    <Layout>
      <ErroTela chave={location.pathname}>
      <Suspense fallback={<CarregandoPagina />}>
      <Routes>
        {/* sem Painel (pedido do dono): o programa abre nas ordens de serviço */}
        <Route path="/" element={<Navigate to="/os" replace />} />
        <Route path="/pdv" element={<Guard path="/pdv"><PDV /></Guard>} />
        <Route path="/vendas" element={<Guard path="/vendas"><Vendas /></Guard>} />
        <Route path="/os" element={<OrdensServico />} />
        <Route path="/os/:id" element={<OSDetalhe />} />
        <Route path="/estoque" element={<Estoque />} />
        <Route path="/clientes" element={<Clientes />} />
        <Route path="/clientes/:id" element={<Clientes />} />
        <Route path="/relatorios" element={<Guard path="/relatorios"><Relatorios /></Guard>} />
        <Route path="/notas-fiscais" element={<Guard path="/notas-fiscais"><NotasFiscais /></Guard>} />
        <Route path="/garantias" element={<Garantias />} />
        <Route path="/impressoras" element={<Guard path="/impressoras"><Impressoras /></Guard>} />
        <Route path="/configuracoes" element={<Guard path="/configuracoes"><Configuracoes /></Guard>} />
        <Route path="*" element={<Navigate to="/os" replace />} />
      </Routes>
      </Suspense>
      </ErroTela>
    </Layout>
  );

  return (
    <MotionConfig reducedMotion={efeitosLeves ? 'always' : 'user'}>
      {body}
      <PrintCenter />
      <DispositivosHost />
      <RelatarProblemaHost />
      <JanelaAtualizacao />
      <ConfirmHost />
      <Toaster />
      <EstilosInterface />
      {usuario && <PainelAjuste />}
    </MotionConfig>
  );
}

function CarregandoPagina() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex items-center gap-3.5"><Skeleton className="h-11 w-11 !rounded-[13px]" /><div className="space-y-2"><Skeleton className="h-6 w-56" /><Skeleton className="h-3.5 w-80" /></div></div>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[106px] !rounded-[18px]" />)}</div>
      <Skeleton className="h-72 !rounded-[18px]" />
    </div>
  );
}

function Guard({ path, children }: { path: string; children: JSX.Element }) {
  const u = useUsuario();
  const item = NAV.find((n) => n.to === path);
  if (!u || (item && !item.roles.includes(u.role)))
    return (
      <div className="card p-10 text-center">
        <h2 className="text-lg font-bold">Acesso restrito</h2>
        <p className="text-sm text-muted mt-1">Seu perfil não tem permissão para acessar esta área.</p>
      </div>
    );
  return children;
}
