import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { logTela } from '../lib/relatorios';
import { cx, toast } from '../components/ui';
import { ErroIA } from './erros';
import { transcrever } from './transcricao';

/**
 * Mensagem de voz no assistente: clique para gravar, clique de novo para transcrever (Whisper).
 * Grava no máximo 2 minutos; Esc ou o X cancelam.
 */

type Estado = 'parado' | 'gravando' | 'transcrevendo';
const LIMITE_S = 120;

function tipoGravacao() {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'])
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)) return t;
  return '';
}

export function BotaoMicrofone({ onTexto, desabilitado }: { onTexto: (t: string) => void; desabilitado?: boolean }) {
  const cfg = useStore((s) => s.settings.ia.transcricao);
  const [estado, setEstado] = useState<Estado>('parado');
  const [segundos, setSegundos] = useState(0);
  const [nivel, setNivel] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const partes = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const cancelado = useRef(false);
  const inicio = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);

  const limpar = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void audioCtx.current?.close().catch(() => undefined);
    audioCtx.current = null;
    setNivel(0);
  };

  useEffect(() => () => {
    cancelado.current = true;
    rec.current?.state === 'recording' && rec.current.stop();
    ctrl.current?.abort();
    limpar();
  }, []);

  // contador e limite de tempo
  useEffect(() => {
    if (estado !== 'gravando') return;
    const t = setInterval(() => {
      const s = Math.floor((Date.now() - inicio.current) / 1000);
      setSegundos(s);
      if (s >= LIMITE_S) parar();
    }, 250);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), cancelar());
    window.addEventListener('keydown', esc, true);
    return () => {
      clearInterval(t);
      window.removeEventListener('keydown', esc, true);
    };
  }, [estado]);

  const iniciar = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return toast.error('Este computador não permite gravar áudio.');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      const n = (e as DOMException)?.name;
      logTela('aviso', 'voz', `Microfone indisponível: ${n || (e as Error).message}`);
      return toast.error(n === 'NotAllowedError' ? 'Permita o uso do microfone para mandar mensagens de voz.' : n === 'NotFoundError' ? 'Nenhum microfone encontrado. Conecte um microfone ou fone com microfone.' : 'Não foi possível usar o microfone.');
    }
    // nível da voz (anima o botão enquanto fala)
    try {
      audioCtx.current = new AudioContext();
      const an = audioCtx.current.createAnalyser();
      an.fftSize = 256;
      audioCtx.current.createMediaStreamSource(stream.current).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const loop = () => {
        if (!audioCtx.current) return;
        an.getByteTimeDomainData(buf);
        let pico = 0;
        for (const v of buf) pico = Math.max(pico, Math.abs(v - 128));
        setNivel(Math.min(1, pico / 64));
        requestAnimationFrame(loop);
      };
      loop();
    } catch {
      /* sem medidor */
    }
    partes.current = [];
    cancelado.current = false;
    const tipo = tipoGravacao();
    const r = new MediaRecorder(stream.current, tipo ? { mimeType: tipo } : undefined);
    r.ondataavailable = (ev) => ev.data.size && partes.current.push(ev.data);
    r.onstop = () => void finalizar(r.mimeType || tipo || 'audio/webm');
    rec.current = r;
    r.start(250);
    inicio.current = Date.now();
    setSegundos(0);
    setEstado('gravando');
  };

  const parar = () => {
    if (rec.current?.state === 'recording') rec.current.stop();
  };

  const cancelar = () => {
    cancelado.current = true;
    parar();
  };

  const finalizar = async (tipo: string) => {
    limpar();
    const duracao = (Date.now() - inicio.current) / 1000;
    if (cancelado.current) return setEstado('parado');
    if (duracao < 0.6 || !partes.current.length) {
      setEstado('parado');
      return toast.info('Segure um pouco mais: a gravação ficou curta demais.');
    }
    setEstado('transcrevendo');
    ctrl.current = new AbortController();
    const t0 = performance.now();
    try {
      const texto = await transcrever(new Blob(partes.current, { type: tipo }), cfg, ctrl.current.signal);
      logTela('info', 'voz', 'Mensagem de voz transcrita', { segundosAudio: Math.round(duracao), msTranscricao: Math.round(performance.now() - t0), provedor: cfg.provedor });
      if (texto) onTexto(texto);
      else toast.info('Não consegui entender o áudio. Tente falar mais perto do microfone.');
    } catch (e) {
      const err = e instanceof ErroIA ? e : new ErroIA((e as Error).message);
      if (!err.cancelado) {
        logTela('aviso', 'voz', `Falha na transcrição: ${err.message}`, { provedor: cfg.provedor, status: err.status });
        toast.error(err.message);
      }
    } finally {
      setEstado('parado');
    }
  };

  if (!cfg?.ativo) return null;
  const mm = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;

  if (estado === 'gravando')
    return (
      <div className="flex items-center gap-1.5 shrink-0" data-gravando>
        <span className="text-[12px] tabular-nums text-[#c4000f] dark:text-[#ff6961] font-semibold w-9 text-right" aria-live="polite">{mm}</span>
        <button className="h-8 w-8 rounded-full grid place-items-center text-muted hover:bg-black/[0.05] dark:hover:bg-white/10" onClick={cancelar} title="Cancelar (Esc)" aria-label="Cancelar gravação"><X className="h-4 w-4" /></button>
        <button className="relative h-8 w-8 rounded-full bg-[#ff3b30] text-white grid place-items-center" onClick={parar} title="Parar e transcrever" aria-label="Parar e transcrever" data-parar-gravacao>
          <span className="absolute inset-0 rounded-full bg-[#ff3b30]/40 transition-transform duration-75" style={{ transform: `scale(${1 + nivel * 0.7})` }} />
          <Square className="relative h-3 w-3" fill="currentColor" />
        </button>
      </div>
    );
  return (
    <button className={cx('h-8 w-8 rounded-full grid place-items-center shrink-0 text-muted hover:text-ink hover:bg-black/[0.05] dark:hover:bg-white/10 disabled:opacity-30')} onClick={() => void iniciar()} disabled={desabilitado || estado === 'transcrevendo'}
      title={estado === 'transcrevendo' ? 'Transcrevendo…' : 'Mensagem de voz'} aria-label={estado === 'transcrevendo' ? 'Transcrevendo áudio' : 'Gravar mensagem de voz'} data-microfone={estado}>
      {estado === 'transcrevendo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
    </button>
  );
}
