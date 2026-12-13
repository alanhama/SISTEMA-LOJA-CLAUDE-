import { Printer, Wand2 } from 'lucide-react';
import type { DocTipo } from '../lib/types';
import { useStore } from '../lib/store';
import { desktop } from '../lib/bridge';
import { usoDaImpressora, type UsoImpressora } from '../lib/impressorasAuto';
import { aplicarAutoConfiguracao, usarImpressoraPara } from './Dispositivos';

export { aplicarAutoConfiguracao };
import { Section, cx, toast } from './ui';

/* --------------------------- Impressoras deste computador --------------------------- */

const USO: Record<UsoImpressora, { label: string; doc: DocTipo }> = {
  etiqueta: { label: 'Etiquetas', doc: 'etiqueta' },
  termica: { label: 'Térmica (cupom/OS)', doc: 'os' },
  a4: { label: 'Folha A4', doc: 'garantia' },
};

export function ImpressorasDoComputador({ nomes, onAtualizar }: { nomes: string[]; onAtualizar: () => void }) {
  const impressoras = useStore((s) => s.impressoras);
  if (!desktop()) return null;
  const emUso = (nome: string) => impressoras.filter((i) => i.ativa && i.deviceName === nome).map((i) => i.apelido);
  return (
    <Section title="Impressoras deste computador" desc="Reconhecidas pelo nome: escolha para que cada uma serve" icon={Printer}
      actions={
        <div className="flex gap-2">
          <button className="btn-ghost btn-sm" onClick={onAtualizar}>Atualizar</button>
          <button className="btn-primary btn-sm" data-configurar-auto onClick={() => {
            const feito = aplicarAutoConfiguracao(nomes);
            if (feito.length) toast.success(`Configurado: ${feito.map((p) => `${p.apelido.split(' — ')[0]} → ${p.sistema}`).join('; ')}`);
            else toast.info('Nada a configurar: as impressoras cadastradas já estão ligadas a uma impressora do computador.');
          }}><Wand2 className="h-3.5 w-3.5" /> Configurar automaticamente</button>
        </div>
      }>
      {nomes.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma impressora instalada no Windows. Conecte a impressora e instale o driver do fabricante — o app avisa quando ela aparecer.</p>
      ) : (
        <div className="divide-y divide-line/70" data-impressoras-sistema>
          {nomes.map((n) => {
            const uso = usoDaImpressora(n);
            const usos = emUso(n);
            return (
              <div key={n} className="py-2.5 flex flex-wrap items-center gap-3" data-impressora-sistema={n}>
                <Printer className="h-4 w-4 text-muted" />
                <div className="flex-1 min-w-[200px]">
                  <div className="font-semibold text-[13.5px]">{n}</div>
                  <div className="text-[12px] text-muted">{uso ? `Parece: ${USO[uso].label}` : 'Impressora virtual'}{usos.length ? ` · usada em: ${usos.join(', ')}` : ''}</div>
                </div>
                {uso && (
                  <div className="flex gap-1.5">
                    {([['etiqueta', 'Etiqueta'], ['os', 'OS'], ['garantia', 'Garantia']] as const).map(([d, l]) => (
                      <button key={d} className={cx('btn-sm', USO[uso].doc === d ? 'btn-tinted' : 'btn-ghost')} onClick={() => usarImpressoraPara(n, d)}>{l}</button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}
