import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { PRAZOS_RAPIDOS, dataHoraDe, formatarPrevisao, osAtrasada, paraPrevisao, previsaoEm, previsaoPadrao, dataDaPrevisao, temHora, tempoAte } from '../lib/prazo';
import { cx } from './ui';

/**
 * Previsão de saída da OS: botões de prazo (30 min, 40 min, 1 h … 7 dias, contados a partir de agora)
 * e campo de data e hora para ajustar. A hora de entrada é a da abertura da OS (automática).
 */
export function CampoPrevisao({ valor, entrada, status, onChange }: { valor: string; entrada?: string; status: string; onChange: (v: string) => void }) {
  // OS antigas só com data valem até o fim do dia
  const local = valor ? (temHora(valor) ? valor : `${valor}T23:59`) : '';
  const atrasada = osAtrasada({ status, previsao: valor });
  return (
    <div data-campo-previsao>
      <span className="label">Saída prevista</span>
      <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="Prazo rápido">
        {PRAZOS_RAPIDOS.map((p) => (
          <button key={p.rotulo} type="button" className="chip border border-line bg-surface hover:border-brand/50 hover:text-brand-ink !py-1" onClick={() => onChange(previsaoEm(p.minutos))} data-prazo={p.minutos}>
            +{p.rotulo}
          </button>
        ))}
      </div>
      <input className="input" type="datetime-local" value={local} onChange={(e) => onChange(e.target.value)} aria-label="Data e hora de saída" data-previsao-input />
      <div className={cx('text-[12px] mt-1.5 flex items-center gap-1.5', atrasada ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-muted')} data-resumo-prazo>
        <Clock className="h-3.5 w-3.5" />
        {entrada && <>Entrada {dataHoraDe(entrada)} · </>}
        {valor ? <>Saída {formatarPrevisao(valor)} ({atrasada ? `atrasada, ${tempoAte(valor)}` : tempoAte(valor)})</> : 'Sem previsão'}
      </div>
    </div>
  );
}

/** Muda a cada minuto: com prazos em horas, o "atrasada" precisa ser recalculado durante o dia. */
export function useMinuto() {
  const [m, setM] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    const t = setInterval(() => setM(Math.floor(Date.now() / 60_000)), 15_000);
    return () => clearInterval(t);
  }, []);
  return m;
}

export { paraPrevisao, dataDaPrevisao, previsaoPadrao, previsaoEm };
