import type { ReactNode } from 'react';

/** Padrão visual dos gráficos (recharts): eixos discretos, dica no estilo do app e valores compactos. */

export const eixo = { tick: { fontSize: 11, fill: 'rgb(var(--muted))' }, tickLine: false, axisLine: false } as const;
export const grade = { strokeDasharray: '3 3', stroke: 'rgb(var(--line))' } as const;
/** destaque da coluna sob o mouse */
export const cursorBarra = { fill: 'rgb(var(--ink) / 0.05)', radius: 8 } as const;

/** No modo de efeitos leves os gráficos aparecem sem animação de entrada. */
export const animarGraficos = () => typeof document === 'undefined' || !document.documentElement.classList.contains('fx-leve');

/** R$ 1,2 mil · R$ 3,4 mi — para eixos */
export function moedaCompacta(v: number) {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `R$ ${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (a >= 1_000) return `R$ ${(v / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}

type Item = { name?: string | number; value?: number | string; color?: string; payload?: Record<string, unknown> & { fill?: string } };

/** Conteúdo da dica (Tooltip content={...}): título + linhas com a cor da série. */
export function DicaGrafico({ active, payload, label, formato, rotulo, titulo }: {
  active?: boolean;
  payload?: Item[];
  label?: ReactNode;
  formato?: (v: number) => string;
  rotulo?: (nome: string) => string;
  titulo?: (label: ReactNode, payload: Item[]) => ReactNode;
}) {
  if (!active || !payload?.length) return null;
  const cab = titulo ? titulo(label, payload) : label;
  return (
    <div className="rounded-xl border border-line bg-surface text-ink shadow-pop px-3 py-2 text-[12px] min-w-[140px]">
      {cab !== undefined && cab !== '' && <div className="font-semibold mb-1">{cab}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 py-0.5">
          <span className="h-2 w-2 rounded-full shrink-0" style={{ background: p.color || p.payload?.fill }} />
          <span className="text-muted flex-1">{rotulo ? rotulo(String(p.name ?? '')) : p.name}</span>
          <b className="tabular-nums">{typeof p.value === 'number' && formato ? formato(p.value) : p.value}</b>
        </div>
      ))}
    </div>
  );
}
