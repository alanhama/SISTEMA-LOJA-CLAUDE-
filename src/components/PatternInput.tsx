import { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

/** Captura do padrão de desbloqueio Android (grade 3x3) arrastando ou clicando. */
export function PatternInput({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const size = 168;
  const cell = size / 3;
  const [drawing, setDrawing] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  const seq = useRef<number[]>(value);
  const pos = (n: number) => [((n - 1) % 3) * cell + cell / 2, Math.floor((n - 1) / 3) * cell + cell / 2];

  const hit = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    // converte para o sistema de coordenadas do SVG (robusto a zoom/escala)
    const x = ((clientX - r.left) * size) / r.width;
    const y = ((clientY - r.top) * size) / r.height;
    for (let n = 1; n <= 9; n++) {
      const [cx, cy] = pos(n);
      if (Math.hypot(cx - x, cy - y) < cell * 0.32) return n;
    }
    return 0;
  };
  const add = (n: number, cur: number[]) => (n && !cur.includes(n) ? [...cur, n] : cur);

  return (
    <div className="flex items-start gap-3">
      <svg ref={ref} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Grade do padrão de desbloqueio" className="shrink-0 rounded-2xl bg-surface-2 border border-line touch-none select-none cursor-crosshair"
        onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); setDrawing(true); seq.current = add(hit(e.clientX, e.clientY), []); onChange(seq.current); }}
        onPointerMove={(e) => { if (drawing) { const n = hit(e.clientX, e.clientY); if (n && !seq.current.includes(n)) { seq.current = [...seq.current, n]; onChange(seq.current); } } }}
        onPointerUp={() => setDrawing(false)}>
        {value.length > 1 && <polyline points={value.map((n) => pos(n).join(',')).join(' ')} fill="none" stroke="rgb(var(--brand))" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={0.75} />}
        {Array.from({ length: 9 }, (_, i) => {
          const [x, y] = pos(i + 1);
          const idx = value.indexOf(i + 1);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={idx >= 0 ? 13 : 8} fill={idx >= 0 ? 'rgb(var(--brand))' : 'rgb(var(--muted) / .45)'} />
              {idx >= 0 && <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{idx + 1}</text>}
            </g>
          );
        })}
      </svg>
      <div className="text-xs text-muted space-y-2">
        <p>Desenhe o padrão arrastando o mouse sobre os pontos.</p>
        <p>Sequência: <b className="text-ink font-mono">{value.join('-') || '—'}</b></p>
        <button type="button" className="btn-outline btn-sm" onClick={() => { seq.current = []; onChange([]); }}><RotateCcw className="h-3.5 w-3.5" /> Limpar</button>
      </div>
    </div>
  );
}
