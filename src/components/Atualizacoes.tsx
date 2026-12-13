import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { motion } from 'framer-motion';
import { ArrowDownToLine, CheckCircle2, CloudUpload, Download, Loader2, RefreshCw, RotateCw, Sparkles } from 'lucide-react';
import { desktop, type EstadoAtualizacao } from '../lib/bridge';
import { dateTimeBR } from '../lib/format';
import { descarregarLogTela } from '../lib/relatorios';
import { Modal, Section, cx, toast } from './ui';

/**
 * Atualização automática: aviso no topo quando há versão nova; um clique baixa e instala
 * (o app grava os dados, fecha, instala e abre a nova versão sozinho).
 */

interface StoreAtualizacao {
  estado: EstadoAtualizacao | null;
  aberto: boolean;
  /** depois do download, instalar sem pedir outro clique */
  instalarAoBaixar: boolean;
  abrir: () => void;
  fechar: () => void;
  baixarEInstalar: () => void;
}

export const useAtualizacao = create<StoreAtualizacao>((set, get) => ({
  estado: null,
  aberto: false,
  instalarAoBaixar: false,
  abrir: () => set({ aberto: true }),
  fechar: () => set({ aberto: false }),
  baixarEInstalar: () => {
    const d = desktop();
    const e = get().estado;
    if (!d || !e) return;
    set({ instalarAoBaixar: true });
    if (e.fase === 'pronto') void d.atualizacao.instalar();
    else if (e.fase === 'disponivel') void d.atualizacao.baixar();
  },
}));

let iniciado = false;
/** Liga a tela aos eventos do processo principal (uma vez). */
export function iniciarAtualizacoes() {
  const d = desktop();
  if (!d || iniciado) return;
  iniciado = true;
  void d.atualizacao.estado().then((estado) => useAtualizacao.setState({ estado }));
  d.atualizacao.onEvento((estado) => {
    const antes = useAtualizacao.getState().estado;
    useAtualizacao.setState({ estado });
    if (estado.fase === 'pronto' && useAtualizacao.getState().instalarAoBaixar) void d.atualizacao.instalar();
    if (estado.fase === 'disponivel' && antes?.fase !== 'disponivel' && !estado.erro) toast.info(`Nova versão ${estado.nova?.versao} disponível.`);
  });
}

const VISIVEL = ['disponivel', 'baixando', 'pronto', 'instalando'];

/** Botão do topo: só aparece quando há atualização. */
export function BotaoAtualizacao() {
  const estado = useAtualizacao((s) => s.estado);
  const abrir = useAtualizacao((s) => s.abrir);
  if (!estado || !VISIVEL.includes(estado.fase)) return null;
  const baixando = estado.fase === 'baixando';
  return (
    <motion.button initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} whileTap={{ scale: 0.96 }} onClick={abrir} data-atualizacao={estado.fase}
      className="relative btn h-9 px-3 text-[13px] font-semibold bg-emerald-700 text-white hover:bg-emerald-800 overflow-hidden" title="Nova versão do CellTech Pro">
      {baixando && <span className="absolute inset-y-0 left-0 bg-white/20 transition-[width] duration-300" style={{ width: `${estado.progresso?.porcento || 0}%` }} />}
      <span className="relative flex items-center gap-1.5">
        {baixando || estado.fase === 'instalando' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
        <span className="hidden md:inline">{baixando ? `Baixando ${estado.progresso?.porcento || 0}%` : estado.fase === 'pronto' ? 'Pronta para instalar' : estado.fase === 'instalando' ? 'Instalando…' : 'Atualização disponível'}</span>
      </span>
    </motion.button>
  );
}

/** Janela com as novidades, progresso e o botão "Baixar e instalar". */
export function JanelaAtualizacao() {
  const { estado, aberto, fechar, baixarEInstalar, instalarAoBaixar } = useAtualizacao();
  if (!estado) return null;
  const f = estado.fase;
  const ocupado = f === 'baixando' || f === 'instalando' || (f === 'pronto' && instalarAoBaixar);
  return (
    <Modal open={aberto} onClose={fechar} title={`CellTech Pro ${estado.nova?.versao || ''}`} subtitle={`Você está na versão ${estado.versaoAtual}`} icon={Sparkles}
      footer={
        <>
          <button className="btn-ghost" onClick={fechar}>{ocupado ? 'Continuar usando' : 'Depois'}</button>
          <button className="btn-primary" onClick={baixarEInstalar} disabled={ocupado || !['disponivel', 'pronto'].includes(f)} data-baixar-instalar>
            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {f === 'pronto' ? 'Instalar agora' : f === 'baixando' ? 'Baixando…' : f === 'instalando' ? 'Instalando…' : 'Baixar e instalar'}
          </button>
        </>
      }>
      <div className="space-y-4" data-janela-atualizacao={f}>
        {estado.nova?.notas && (
          <div>
            <span className="label">Novidades</span>
            <div className="text-[13.5px] whitespace-pre-wrap rounded-xl bg-surface-2 p-3.5 max-h-60 overflow-y-auto">{estado.nova.notas.replace(/^##\s*Novidades\s*/i, '')}</div>
          </div>
        )}
        {(f === 'baixando' || f === 'pronto' || f === 'instalando') && (
          <div>
            <div className="flex justify-between text-[12.5px] mb-1.5">
              <span>{f === 'baixando' ? 'Baixando a atualização…' : f === 'pronto' ? 'Download concluído' : 'Instalando — o app vai fechar e abrir de novo sozinho'}</span>
              {f === 'baixando' && estado.progresso && <span className="text-muted tabular-nums">{estado.progresso.baixadoMB}/{estado.progresso.totalMB} MB · {estado.progresso.mbps} MB/s</span>}
            </div>
            <div className="h-2 rounded-full bg-surface-2 overflow-hidden"><div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${f === 'baixando' ? estado.progresso?.porcento || 0 : 100}%` }} /></div>
          </div>
        )}
        {estado.erro && <p className="text-[13px] text-amber-800 dark:text-amber-300">{estado.erro}</p>}
        <p className="text-[12px] text-muted">Seus dados ficam guardados: o app salva tudo antes de instalar. A instalação leva menos de um minuto.</p>
      </div>
    </Modal>
  );
}

/* ----------------------- Configurações › Atualizações ----------------------- */

export function AtualizacoesConfig() {
  const api = desktop();
  const estado = useAtualizacao((s) => s.estado);
  const abrir = useAtualizacao((s) => s.abrir);
  const [diag, setDiag] = useState<Awaited<ReturnType<NonNullable<typeof api>['diagnostico']['estado']>> | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    if (api) void api.diagnostico.estado().then(setDiag);
  }, [api]);

  if (!api)
    return (
      <Section title="Atualizações" desc="Versão do sistema" icon={RefreshCw}>
        <p className="text-sm text-muted">Na versão web o sistema é sempre o mais recente. A atualização automática funciona no aplicativo instalado.</p>
      </Section>
    );

  const f = estado?.fase;
  const enviarDiag = async () => {
    setEnviando(true);
    try {
      await descarregarLogTela();
      const r = await api.diagnostico.enviarAgora();
      if (r.ok) toast.success(`Diagnóstico enviado (${r.arquivos} arquivo(s)).`);
      else toast.error(r.erro || 'Não foi possível enviar agora.');
    } finally {
      setEnviando(false);
      setDiag(await api.diagnostico.estado());
    }
  };

  return (
    <>
      <Section title="Atualizações" desc="O app procura versões novas sozinho ao abrir e a cada 4 horas" icon={RefreshCw}>
        <div className="flex flex-wrap items-center gap-4" data-estado-atualizacao={f}>
          <div className="flex-1 min-w-[220px]">
            <div className="text-[13px] text-muted">Versão instalada</div>
            <div className="text-[22px] font-bold tabular-nums">{estado?.versaoAtual || '—'}</div>
            <div className={cx('text-[13px] mt-1 flex items-center gap-1.5', f === 'atualizado' ? 'text-emerald-700 dark:text-emerald-400' : f === 'erro' ? 'text-amber-800 dark:text-amber-300' : 'text-muted')}>
              {f === 'verificando' && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Procurando atualizações…</>}
              {f === 'atualizado' && <><CheckCircle2 className="h-3.5 w-3.5" /> Você está na versão mais recente</>}
              {f === 'disponivel' && <>Nova versão {estado?.nova?.versao} disponível</>}
              {f === 'baixando' && <>Baixando {estado?.progresso?.porcento || 0}%</>}
              {f === 'pronto' && <>Versão {estado?.nova?.versao} pronta para instalar</>}
              {f === 'erro' && <>{estado?.erro}</>}
              {f === 'indisponivel' && <>Atualização automática disponível no app instalado</>}
              {f === 'ocioso' && <>Aguardando a primeira verificação</>}
            </div>
            {estado?.ultimaVerificacao && <div className="text-[11.5px] text-muted mt-0.5">Última verificação: {dateTimeBR(estado.ultimaVerificacao)}</div>}
          </div>
          {f && VISIVEL.includes(f) ? (
            <button className="btn-primary" onClick={abrir}><ArrowDownToLine className="h-4 w-4" /> Ver atualização</button>
          ) : (
            <button className="btn-outline" onClick={() => void api.atualizacao.verificar()} disabled={f === 'verificando' || f === 'indisponivel'} data-procurar-atualizacoes>
              <RotateCw className={cx('h-4 w-4', f === 'verificando' && 'animate-spin')} /> Procurar atualizações
            </button>
          )}
        </div>
      </Section>

      <Section title="Diagnóstico automático" desc="Ajuda o desenvolvedor a encontrar e corrigir problemas sem você precisar relatar" icon={CloudUpload}>
        <p className="text-[13px]">
          A cada 6 horas o app envia o registro de atividade (erros, lentidão, impressões, dispositivos, tempo de resposta da IA) e as informações do computador.
          <b> Nenhum dado de cliente, venda, senha ou chave é enviado.</b>
        </p>
        {diag && (
          <div className="text-[12.5px] text-muted mt-2" data-diagnostico>
            Instalação <b className="font-mono text-ink">{diag.instalacao}</b>
            {' · '}
            {diag.pasta ? (diag.ultimoEnvio ? `último envio ${dateTimeBR(diag.ultimoEnvio)}` : 'nenhum envio ainda') : 'envio não configurado neste instalador (fica só neste computador)'}
            {diag.ultimaFalha && <span className="block text-amber-800 dark:text-amber-300">Última tentativa falhou: {diag.ultimaFalha.split(' — ')[1]}</span>}
          </div>
        )}
        <div className="flex gap-2 mt-3">
          <button className="btn-outline btn-sm" onClick={enviarDiag} disabled={enviando || !diag?.pasta} data-enviar-diagnostico>
            {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />} Enviar diagnóstico agora
          </button>
          <button className="btn-ghost btn-sm" onClick={() => void api.relatorios.abrirPasta()}>Abrir pasta de logs</button>
        </div>
      </Section>
    </>
  );
}
