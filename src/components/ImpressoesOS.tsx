import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, ClipboardList, Lock, Printer, ShieldCheck, Tag, type LucideIcon } from 'lucide-react';
import type { DocTipo, OS } from '../lib/types';
import { useStore } from '../lib/store';
import { padNum } from '../lib/format';
import { CONDICOES_ENTRADA, resumoEntrada } from '../lib/checklist';
import { entregarEImprimirGarantia, imprimirEtiquetaOS, imprimirOS } from '../print/acoes';
import { Modal, SPRING, cx } from './ui';

type Opcao = { doc: DocTipo; titulo: string; desc: string; icon: LucideIcon; imprimir: (os: OS, direto?: boolean) => unknown };

const OPCOES: Opcao[] = [
  { doc: 'etiqueta', titulo: 'Etiqueta', desc: 'Adesivo para colar no fundo do aparelho', icon: Tag, imprimir: imprimirEtiquetaOS },
  { doc: 'os', titulo: 'Ordem de serviço', desc: 'Comprovante de entrada para o cliente', icon: ClipboardList, imprimir: imprimirOS },
  { doc: 'garantia', titulo: 'Garantia', desc: 'Marca a OS como entregue e paga e imprime o termo', icon: ShieldCheck, imprimir: (os) => entregarEImprimirGarantia(os) },
];

export const garantiaLiberada = (os: OS) => os.status === 'pronta' || os.status === 'entregue';

/** Painel com as três impressões da OS: etiqueta, ordem de serviço e garantia. */
export function ImpressoesOS({ os, open, onClose }: { os: OS; open: boolean; onClose: () => void }) {
  const impressoras = useStore((s) => s.impressoras);
  const ordem = useStore((s) => s.settings.os.checklist);
  const [feitos, setFeitos] = useState<DocTipo[]>([]);
  const r = resumoEntrada(os, ordem);
  const destino = (doc: DocTipo) => impressoras.find((i) => i.ativa && i.documentos.includes(doc))?.apelido || 'Escolher na hora';

  return (
    <Modal open={open} onClose={onClose} title={`Impressões da OS ${padNum(os.numero)}`} subtitle="Cada documento vai para a impressora configurada para ele" icon={Printer} size="lg">
      <div className="grid md:grid-cols-3 gap-3" data-impressoes>
        {OPCOES.map((o, i) => {
          const bloqueada = o.doc === 'garantia' && os.status === 'cancelada';
          const feito = feitos.includes(o.doc);
          return (
            <motion.button
              key={o.doc}
              type="button"
              data-imprimir={o.doc}
              disabled={bloqueada}
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ ...SPRING, delay: 0.04 + i * 0.05 }}
              whileHover={bloqueada ? undefined : { y: -3 }}
              whileTap={bloqueada ? undefined : { scale: 0.97 }}
              onClick={() => {
                o.imprimir(os, true); // direto na impressora configurada, sem perguntar
                setFeitos((f) => (f.includes(o.doc) ? f : [...f, o.doc]));
              }}
              className={cx(
                'relative text-left rounded-[18px] border p-4 flex flex-col gap-3 min-h-[188px] transition-colors',
                bloqueada ? 'border-line bg-surface-2/50 cursor-not-allowed' : 'border-line bg-surface hover:border-brand/50 hover:shadow-pop',
              )}>
              <div className="flex items-center justify-between">
                <span className={cx('h-11 w-11 rounded-[13px] grid place-items-center', bloqueada ? 'bg-black/[0.05] dark:bg-white/10 text-muted' : 'brand-gradient text-brand-fg')}>
                  <o.icon className="h-5 w-5" />
                </span>
                {feito && (
                  <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={SPRING} className="chip bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                    <Check className="h-3 w-3" /> Enviado
                  </motion.span>
                )}
                {bloqueada && <Lock className="h-4 w-4 text-muted" />}
              </div>
              <div>
                <div className="font-semibold text-[15px]">{o.titulo}</div>
                <div className="text-[12.5px] text-muted leading-snug mt-0.5">{o.desc}</div>
              </div>
              <div className="mt-auto text-[12px]">
                {bloqueada ? (
                  <span className="text-muted">OS cancelada não tem garantia</span>
                ) : o.doc === 'garantia' ? (
                  <span className="text-muted">
                    {CONDICOES_ENTRADA[r.condicao].curto} · {r.defeito.length} com defeito · {r.naoTestado.length} não testado(s)
                  </span>
                ) : (
                  <span className="text-muted">
                    Impressora: <b className="text-ink font-medium">{destino(o.doc)}</b>
                  </span>
                )}
              </div>
            </motion.button>
          );
        })}
      </div>
    </Modal>
  );
}
