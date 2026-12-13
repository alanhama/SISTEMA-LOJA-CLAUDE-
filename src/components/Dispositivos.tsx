import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Download, Loader2, Printer, RefreshCw, ShieldAlert, Smartphone, Usb, Wand2, X } from 'lucide-react';
import type { DocTipo, Impressora } from '../lib/types';
import { useStore } from '../lib/store';
import { uid } from '../lib/format';
import { planoAutoConfiguracao } from '../lib/impressorasAuto';
import { desktop, isDesktop, type DispositivoVisto, type EventoDispositivo, type ResultadoDriver } from '../lib/bridge';
import { SPRING, Section, Toggle, cx, toast } from './ui';

/* --------------------------------- Ações comuns --------------------------------- */

const mensagemResultado = (r: ResultadoDriver, ok: string) => {
  if (r.ok) toast.success(r.reiniciar ? `${ok} Reinicie o computador para concluir.` : ok);
  else toast.error(r.erro || 'Não foi possível instalar o driver.');
};

/** Liga sozinho as impressoras cadastradas às do computador (pelo nome). Retorna o que foi feito. */
export function aplicarAutoConfiguracao(nomes: string[]) {
  const st = useStore.getState();
  const plano = planoAutoConfiguracao(st.impressoras, nomes);
  for (const p of plano) {
    const imp = useStore.getState().impressoras.find((i) => i.id === p.impressoraId);
    if (imp) st.upsert('impressoras', { ...imp, deviceName: p.sistema });
  }
  return plano;
}

/** Atribui uma impressora do sistema ao documento (etiqueta, OS ou garantia). */
export function usarImpressoraPara(nomeSistema: string, doc: DocTipo) {
  const st = useStore.getState();
  const existente = st.impressoras.find((i) => i.ativa && i.documentos.includes(doc));
  if (existente) {
    st.upsert('impressoras', { ...existente, deviceName: nomeSistema });
    toast.success(`"${existente.apelido}" agora imprime em ${nomeSistema}.`);
    return;
  }
  const base: Record<string, Pick<Impressora, 'tipo' | 'larguraMm' | 'alturaMm' | 'margemMm' | 'apelido'>> = {
    etiqueta: { apelido: 'Etiquetas — adesivo do aparelho', tipo: 'etiqueta', larguraMm: 40, alturaMm: 60, margemMm: 1.5 },
    os: { apelido: 'Ordem de serviço — térmica 80mm', tipo: 'termica80', larguraMm: 80, alturaMm: 0, margemMm: 3 },
    garantia: { apelido: 'Garantia — A4 alta qualidade', tipo: 'a4', larguraMm: 210, alturaMm: 297, margemMm: 10 },
  };
  const b = base[doc] || base.garantia;
  st.upsert('impressoras', { id: uid(), deviceName: nomeSistema, documentos: [doc], copias: 1, silenciosa: false, ativa: true, ...b });
  toast.success(`Impressora "${b.apelido}" criada em ${nomeSistema}.`);
}

function AcoesDriver({ d, compacto }: { d: DispositivoVisto; compacto?: boolean }) {
  const api = desktop();
  const [ocupado, setOcupado] = useState<string | null>(null);
  if (!api) return null;
  const rodar = async (chave: string, fn: () => Promise<ResultadoDriver>, ok: string) => {
    setOcupado(chave);
    try {
      mensagemResultado(await fn(), ok);
    } finally {
      setOcupado(null);
    }
  };
  const cls = compacto ? 'btn-sm' : 'btn-sm';
  return (
    <div className="flex flex-wrap gap-1.5">
      {d.driverIncluido && (
        <button className={cx('btn-primary', cls)} disabled={!!ocupado} onClick={() => rodar('inc', () => api.dispositivos.instalarDriver(d.driverIncluido!.id), `Driver ${d.driverIncluido!.nome} instalado.`)}>
          {ocupado === 'inc' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />} Instalar driver
        </button>
      )}
      <button className={cx('btn-outline', cls)} disabled={!!ocupado} onClick={() => rodar('win', () => api.dispositivos.procurarWindows(), 'O Windows procurou e instalou os drivers disponíveis.')}>
        {ocupado === 'win' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Procurar no Windows
      </button>
      {d.ident.urlDriver && (
        <button className={cx('btn-ghost', cls)} onClick={() => api.dispositivos.abrirDownload(d.ident.urlDriver!)}>
          <Download className="h-3.5 w-3.5" /> {d.ident.rotuloDriver || 'Baixar driver'}
        </button>
      )}
    </div>
  );
}

const iconeDe = (d: DispositivoVisto) => (d.ident.tipo === 'impressora' ? Printer : d.ident.tipo === 'outro' ? Usb : Smartphone);

/* ------------------------------ Avisos ao conectar ------------------------------ */

type Aviso = { chave: string; ev: EventoDispositivo; auto?: string };

/** Pop-ups do app desktop quando um dispositivo é conectado (impressora, iPhone, Android) ou uma impressora nova aparece no sistema. */
export function DispositivosHost() {
  const nav = useNavigate();
  const ativo = useStore((s) => s.settings.avisosDispositivos !== false);
  const logado = useStore((s) => !!s.usuarioId);
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const fechar = useCallback((chave: string) => setAvisos((a) => a.filter((x) => x.chave !== chave)), []);

  useEffect(() => {
    const api = desktop();
    if (!api || !ativo || !logado) return;
    void api.dispositivos.iniciar();
    return api.dispositivos.onEvento((ev) => {
      if (ev.tipo === 'desconectado') return setAvisos((a) => a.filter((x) => !(x.ev.tipo === 'conectado' && x.ev.dispositivo.id === ev.dispositivo.id)));
      // dispositivos genéricos só geram aviso se estiverem sem driver
      if (ev.tipo === 'conectado' && ev.dispositivo.ident.tipo === 'outro' && ev.dispositivo.driverOk !== false) return;
      // o mesmo aparelho atualiza o cartão no lugar (ex.: "sem driver" → "driver instalado")
      const chave = ev.tipo === 'impressora-sistema' ? `imp:${ev.nome}` : `usb:${ev.dispositivo.id}`;
      // impressora nova no Windows: se a etiqueta/OS/garantia ainda não tem impressora, já liga sozinha
      const auto = ev.tipo === 'impressora-sistema' ? aplicarAutoConfiguracao([ev.nome]).map((p) => p.apelido.split(' — ')[0]).join(', ') : '';
      setAvisos((a) => (a.some((x) => x.chave === chave) ? a.map((x) => (x.chave === chave ? { chave, ev, auto } : x)) : [...a, { chave, ev, auto }].slice(-3)));
    });
  }, [ativo, logado]);

  if (!isDesktop()) return null;
  return (
    <div className="fixed left-4 bottom-4 z-[95] w-[380px] max-w-[calc(100vw-2rem)] flex flex-col gap-2 pointer-events-none" aria-live="polite">
      <AnimatePresence initial={false}>
        {avisos.map(({ chave, ev, auto }) => (
          <motion.div key={chave} layout initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: -30, transition: { duration: 0.15 } }} transition={SPRING}
            className="pointer-events-auto glass rounded-2xl border border-black/[0.07] dark:border-white/10 shadow-pop p-4" role="status" data-aviso-dispositivo={ev.tipo === 'impressora-sistema' ? 'impressora-sistema' : ev.dispositivo.ident.tipo}>
            {ev.tipo === 'impressora-sistema' ? (
              <>
                <Cabecalho icon={Printer} titulo="Nova impressora no computador" sub={ev.nome} onFechar={() => fechar(chave)} />
                {auto ? (
                  <p className="text-[12.5px] mt-2 flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400" data-configurada-auto><CheckCircle2 className="h-3.5 w-3.5" /> Configurada sozinha para: <b>{auto}</b>. Para trocar:</p>
                ) : (
                  <p className="text-[12.5px] text-muted mt-2">Usar esta impressora para:</p>
                )}
                <div className="grid grid-cols-3 gap-1.5 mt-1.5">
                  {([['etiqueta', 'Etiqueta'], ['os', 'Ordem de serviço'], ['garantia', 'Garantia']] as const).map(([doc, l]) => (
                    <button key={doc} className="btn-outline btn-sm !px-2" onClick={() => { usarImpressoraPara(ev.nome, doc); fechar(chave); }}>{l}</button>
                  ))}
                </div>
              </>
            ) : (
              <AvisoUSB d={ev.dispositivo} onFechar={() => fechar(chave)} onIr={(rota) => { nav(rota); fechar(chave); }} />
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function Cabecalho({ icon: Icon, titulo, sub, onFechar, alerta }: { icon: typeof Printer; titulo: string; sub?: string; onFechar: () => void; alerta?: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <span className={cx('h-10 w-10 rounded-xl grid place-items-center shrink-0', alerta ? 'bg-[#ff9500]/15 text-[#a14300] dark:text-[#ff9f0a]' : 'brand-gradient text-brand-fg')}><Icon className="h-5 w-5" /></span>
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-[14px] leading-tight">{titulo}</div>
        {sub && <div className="text-[12.5px] text-muted truncate">{sub}</div>}
      </div>
      <button className="h-7 w-7 rounded-full grid place-items-center text-muted hover:bg-black/[0.05] dark:hover:bg-white/10" onClick={onFechar} aria-label="Fechar aviso"><X className="h-4 w-4" /></button>
    </div>
  );
}

function AvisoUSB({ d, onFechar, onIr }: { d: DispositivoVisto; onFechar: () => void; onIr: (rota: string) => void }) {
  const semDriver = d.driverOk === false;
  const celular = d.ident.tipo === 'iphone' || d.ident.tipo === 'android';
  return (
    <>
      <Cabecalho icon={semDriver ? ShieldAlert : iconeDe(d)} alerta={semDriver} titulo={d.ident.titulo} sub={d.nome || d.ident.fabricante} onFechar={onFechar} />
      {semDriver ? (
        <>
          <p className="text-[12.5px] mt-2 text-amber-800 dark:text-amber-300">Driver não instalado — instale para o sistema conseguir {d.ident.tipo === 'impressora' ? 'imprimir' : 'se comunicar com o aparelho'}.</p>
          <div className="mt-2"><AcoesDriver d={d} compacto /></div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-2 mt-2">
          <span className="text-[12.5px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> {d.driverOk ? 'Driver instalado' : 'Conectado'}</span>
          {d.ident.tipo === 'impressora' && <button className="btn-tinted btn-sm" onClick={() => onIr('/impressoras')}>Configurar impressoras</button>}
          {celular && <button className="btn-tinted btn-sm" onClick={() => onIr('/os/nova')}>Abrir OS</button>}
        </div>
      )}
    </>
  );
}

/* ------------------------- Configurações › Dispositivos ------------------------- */

export function DispositivosConfig() {
  const api = desktop();
  const ativo = useStore((s) => s.settings.avisosDispositivos !== false);
  const setSettings = useStore((s) => s.setSettings);
  const [lista, setLista] = useState<DispositivoVisto[] | null>(null);
  const [info, setInfo] = useState<Awaited<ReturnType<NonNullable<typeof api>['dispositivos']['drivers']>> | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const atualizar = useCallback(async () => {
    if (!api) return;
    setLista(null);
    const [l, i] = await Promise.all([api.dispositivos.listar(), api.dispositivos.drivers()]);
    setLista(l);
    setInfo(i);
  }, [api]);
  useEffect(() => void atualizar(), [atualizar]);

  if (!api)
    return (
      <Section title="Dispositivos e drivers" desc="Detecção de impressoras e celulares conectados" icon={Usb}>
        <p className="text-sm text-muted">Recurso do aplicativo desktop: instale o CellTech Pro no computador da loja para detectar dispositivos e instalar drivers automaticamente.</p>
      </Section>
    );

  const relevantes = (lista || []).filter((d) => d.ident.tipo !== 'outro' || d.driverOk === false);
  return (
    <>
      <Section title="Dispositivos conectados" desc="Impressoras e aparelhos ligados por USB neste computador" icon={Usb}
        actions={<button className="btn-outline btn-sm" onClick={() => void atualizar()}><RefreshCw className="h-3.5 w-3.5" /> Atualizar</button>}>
        {lista === null ? (
          <p className="text-sm text-muted flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Verificando portas USB...</p>
        ) : relevantes.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma impressora ou celular conectado agora. Ao conectar, um aviso aparece no canto da tela.</p>
        ) : (
          <div className="divide-y divide-line/70" data-lista-dispositivos>
            {relevantes.map((d) => {
              const I = iconeDe(d);
              return (
                <div key={d.id} className="py-3 flex flex-wrap items-center gap-3" data-dispositivo={d.ident.tipo}>
                  <span className="h-9 w-9 rounded-xl bg-brand/10 text-brand-ink grid place-items-center shrink-0"><I className="h-4 w-4" /></span>
                  <div className="flex-1 min-w-[200px]">
                    <div className="font-semibold text-[13.5px]">{d.ident.titulo}</div>
                    <div className="text-[12px] text-muted">{d.nome || d.ident.fabricante} · USB {d.vid.toUpperCase()}:{d.pid.toUpperCase()}</div>
                  </div>
                  <span className={cx('chip', d.driverOk === false ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400')}>
                    {d.driverOk === false ? 'Sem driver' : d.driverOk ? 'Driver instalado' : 'Conectado'}
                  </span>
                  {d.driverOk === false && <div className="w-full"><AcoesDriver d={d} /></div>}
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Drivers incluídos no instalador" desc="Instalados junto com o CellTech Pro; também podem ser reinstalados por aqui" icon={Download}>
        {info && info.drivers.length > 0 ? (
          <ul className="text-sm space-y-1 mb-4">{info.drivers.map((d) => <li key={d.id} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> {d.nome}</li>)}</ul>
        ) : (
          <p className="text-sm text-muted mb-4">Nenhum driver incluído neste instalador. Coloque os pacotes (.inf) em <code className="font-mono text-[12px]">resources/drivers</code> antes de gerar o instalador — veja o LEIA-ME da pasta.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={ocupado || !info?.drivers.length} onClick={async () => { setOcupado(true); try { mensagemResultado(await api.dispositivos.instalarTodos(), 'Drivers incluídos instalados.'); } finally { setOcupado(false); } }}>
            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Instalar drivers incluídos
          </button>
          <button className="btn-outline" onClick={async () => mensagemResultado(await api.dispositivos.procurarWindows(), 'O Windows procurou e instalou os drivers disponíveis.')}>
            <RefreshCw className="h-4 w-4" /> Procurar drivers no Windows
          </button>
        </div>
        <div className="mt-5">
          <Toggle checked={ativo} onChange={(v) => setSettings({ avisosDispositivos: v })} label="Avisar ao conectar dispositivos" desc="Mostra um aviso com a ação certa quando uma impressora ou celular é conectado" />
        </div>
      </Section>
    </>
  );
}
