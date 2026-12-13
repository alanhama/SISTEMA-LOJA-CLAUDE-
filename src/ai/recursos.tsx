import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Loader2, Plus, RotateCcw, Sparkles, Square, Stethoscope, Wand2 } from 'lucide-react';
import { useStore } from '../lib/store';
import type { IAConfig, ItemOS, OS } from '../lib/types';
import { money, matches, normalize } from '../lib/format';
import { KB_BASE } from '../lib/kb';
import type { ErroIA } from './llm';
/** O cliente de IA (biblioteca grande) só carrega quando um recurso de IA é usado. */
const llm = () => import('./llm');
import { Markdown } from './Markdown';
import { Modal, cx, toast } from '../components/ui';

export const useIA = (recurso: keyof IAConfig['recursos']) => {
  const ia = useStore((s) => s.settings.ia);
  return { cfg: ia, ativo: ia.ativo && ia.recursos[recurso] };
};

const BRILHO = 'bg-[linear-gradient(120deg,#7b5cff,#d6246e_60%,#ff8a00)]';

/** Botão com o visual padrão dos recursos de IA. */
export function BotaoIA({ children, onClick, disabled, loading, className, testid }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; loading?: boolean; className?: string; testid?: string }) {
  return (
    <motion.button whileTap={{ scale: 0.97 }} onClick={onClick} disabled={disabled || loading} data-testid={testid}
      className={cx('btn text-white hover:brightness-110 shadow-[0_4px_14px_-6px_rgb(214_36_110/0.6)]', BRILHO, className)}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {children}
    </motion.button>
  );
}

/* ------------------------------ Painel de texto IA ------------------------------ */

/** Gera e exibe uma análise em Markdown com streaming (relatórios, panic log…). */
export function PainelIA({ titulo, descricao, botao, montar, recurso = 'textos' }: { titulo: string; descricao: string; botao: string; montar: () => { system: string; prompt: string }; recurso?: keyof IAConfig['recursos'] }) {
  const { cfg, ativo } = useIA(recurso);
  const [texto, setTexto] = useState('');
  const [rodando, setRodando] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  if (!ativo) return null;
  const gerar = async () => {
    setTexto('');
    setRodando(true);
    ctrl.current = new AbortController();
    try {
      const m = montar();
      await (await llm()).gerarTexto(cfg, { ...m, signal: ctrl.current.signal, onTexto: (d) => setTexto((t) => t + d) });
    } catch (e) {
      if (!(e as ErroIA).cancelado) toast.error((e as Error).message);
    } finally {
      setRodando(false);
    }
  };
  return (
    <div className="card overflow-hidden" data-testid="painel-ia">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-line/70">
        <div className={cx('h-8 w-8 rounded-[10px] grid place-items-center text-white', BRILHO)}><Sparkles className="h-4 w-4" /></div>
        <div className="flex-1"><h3 className="font-semibold text-[15px]">{titulo}</h3><p className="text-[12px] text-muted">{descricao}</p></div>
        {rodando ? (
          <button className="btn-outline btn-sm" onClick={() => ctrl.current?.abort()}><Square className="h-3 w-3" fill="currentColor" /> Parar</button>
        ) : (
          <BotaoIA onClick={gerar} className="btn-sm" testid="gerar-ia">{texto ? 'Gerar novamente' : botao}</BotaoIA>
        )}
      </div>
      {(texto || rodando) && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-5 text-[13.5px] leading-relaxed" data-testid="texto-ia">
          {texto ? <Markdown text={texto} /> : <div className="space-y-2"><div className="skeleton h-3 w-3/4" /><div className="skeleton h-3 w-2/3" /><div className="skeleton h-3 w-1/2" /></div>}
        </motion.div>
      )}
    </div>
  );
}

/* --------------------------- Diagnóstico da OS com IA --------------------------- */

interface Diagnostico {
  resumo?: string;
  causas?: { causa: string; probabilidade?: string; explicacao?: string }[];
  testes?: string[];
  pecas?: { descricao: string; produto_id?: string | null; preco_sugerido?: number | null }[];
  servicos?: { descricao: string; preco_sugerido?: number | null }[];
  laudo?: string;
  tempo_estimado?: string;
  alertas?: string[];
}

function promptDiagnostico(os: OS) {
  const s = useStore.getState();
  const termos = normalize(`${os.aparelho.marca} ${os.aparelho.modelo}`).split(/\s+/).filter((t) => t.length > 1 && !['apple', 'samsung', 'galaxy', 'motorola', 'xiaomi'].includes(t));
  const pecas = s.produtos
    .filter((p) => p.ativo && (p.categoria === 'peca' || p.categoria === 'servico'))
    .filter((p) => !termos.length || termos.some((t) => normalize(`${p.nome} ${p.modelo}`).includes(t)) || p.categoria === 'servico')
    .slice(0, 40)
    .map((p) => `- id=${p.id} | ${p.nome} | custo ${money(p.custo)} | preço ${p.preco ? money(p.preco) : 'n/d'} | estoque ${p.estoque}`);
  const kb = [...s.kbCustom, ...KB_BASE].filter((e) => os.defeito.split(/[\s,.;]+/).some((w) => w.length > 4 && matches(w, e.titulo, e.descricao, e.tags.join(' ')))).slice(0, 4).map((e) => `- ${e.titulo}: causas ${e.causas.join('; ')}`);
  const defeitos = Object.entries(os.checklist).filter(([, v]) => v === 'defeito').map(([k]) => k);
  const ok = Object.entries(os.checklist).filter(([, v]) => v === 'ok').map(([k]) => k);
  return {
    system: 'Você é um técnico sênior de bancada especializado em reparo de smartphones (iPhone e Android) em uma assistência técnica no Brasil. Responda somente com JSON válido, sem texto fora do JSON.',
    prompt: [
      'Analise esta ordem de serviço e proponha um diagnóstico.',
      '',
      `Aparelho: ${os.aparelho.marca} ${os.aparelho.modelo} ${os.aparelho.cor}`.trim(),
      `Defeito relatado pelo cliente: ${os.defeito || '—'}`,
      `Checklist com defeito: ${defeitos.join(', ') || 'nenhum marcado'}`,
      `Checklist funcionando: ${ok.join(', ') || 'não testado'}`,
      `Estado físico: ${os.aparelho.estado || '—'}`,
      `Laudo atual do técnico: ${os.laudo || '—'}`,
      `Observações: ${os.observacoes || '—'}`,
      '',
      'Peças e serviços cadastrados no estoque (use o id quando houver correspondência):',
      ...(pecas.length ? pecas : ['(nenhuma peça compatível cadastrada)']),
      ...(kb.length ? ['', 'Base técnica da loja:', ...kb] : []),
      '',
      'Responda exatamente neste formato JSON:',
      '{"resumo": "1-2 frases", "causas": [{"causa": "", "probabilidade": "alta|media|baixa", "explicacao": ""}], "testes": ["teste de bancada para confirmar"], "pecas": [{"descricao": "", "produto_id": "id do estoque ou null", "preco_sugerido": 0}], "servicos": [{"descricao": "", "preco_sugerido": 0}], "laudo": "laudo técnico claro para o cliente", "tempo_estimado": "", "alertas": ["riscos como perda de dados, oxidação"]}',
      'Ordene as causas da mais para a menos provável. Preços em reais (número) apenas como sugestão; use null se não souber.',
    ].join('\n'),
  };
}

export function DiagnosticoIA({ os, onLaudo, onItem }: { os: OS; onLaudo: (texto: string) => void; onItem: (i: Partial<ItemOS>) => void }) {
  const { cfg, ativo } = useIA('diagnosticoOS');
  const [aberto, setAberto] = useState(false);
  const [rodando, setRodando] = useState(false);
  const [bruto, setBruto] = useState('');
  const [d, setD] = useState<Diagnostico | null>(null);
  const [usados, setUsados] = useState<string[]>([]);
  const ctrl = useRef<AbortController | null>(null);
  if (!ativo) return null;

  const rodar = async () => {
    if (!os.defeito.trim() && !os.aparelho.modelo.trim()) return toast.error('Informe o aparelho e o defeito antes de diagnosticar.');
    setAberto(true);
    setRodando(true);
    setBruto('');
    setD(null);
    setUsados([]);
    ctrl.current = new AbortController();
    try {
      const { gerarTexto, extrairJSON, ErroIA } = await llm();
      const r = await gerarTexto(cfg, { ...promptDiagnostico(os), signal: ctrl.current.signal, onTexto: (t) => setBruto((b) => b + t) });
      const j = extrairJSON<Diagnostico>(r.texto);
      if (!j) throw new ErroIA('A IA não retornou um diagnóstico estruturado. Tente novamente.');
      setD(j);
    } catch (e) {
      if (!(e as ErroIA).cancelado) toast.error((e as Error).message);
      if (!(e as ErroIA).cancelado) setAberto(false);
    } finally {
      setRodando(false);
    }
  };

  const prod = (id?: string | null) => (id ? useStore.getState().produtos.find((p) => p.id === id) : undefined);
  const corProb = (p?: string) => (p?.startsWith('a') ? 'bg-[#ff3b30]/10 text-[#c4000f] dark:text-[#ff6961]' : p?.startsWith('m') ? 'bg-[#ff9500]/[0.12] text-[#a14300] dark:text-[#ff9f0a]' : 'bg-black/[0.05] dark:bg-white/10 text-muted');

  return (
    <>
      <BotaoIA onClick={rodar} loading={rodando} className="btn-sm" testid="diagnosticar-ia">Diagnosticar com IA</BotaoIA>
      <Modal open={aberto} onClose={() => { ctrl.current?.abort(); setAberto(false); }} title="Diagnóstico com IA" subtitle={`${os.aparelho.marca} ${os.aparelho.modelo} — ${os.defeito}`} icon={Stethoscope} size="lg"
        footer={<>
          <span className="text-[11.5px] text-muted mr-auto self-center">Sugestão da IA — confirme com testes de bancada.</span>
          <button className="btn-ghost" onClick={rodar} disabled={rodando}><RotateCcw className="h-4 w-4" /> Refazer</button>
          {d?.laudo && <button className="btn-primary" onClick={() => { onLaudo(d.laudo!); toast.success('Laudo aplicado à OS.'); setAberto(false); }}><Wand2 className="h-4 w-4" /> Usar laudo sugerido</button>}
        </>}>
        {rodando && !d && (
          <div className="py-6">
            <div className="flex items-center gap-3 text-[13.5px]"><Loader2 className="h-5 w-5 animate-spin text-brand-ink" /> Analisando sintomas, checklist e peças do estoque…</div>
            <pre className="mt-4 text-[11px] text-muted max-h-40 overflow-hidden whitespace-pre-wrap font-mono opacity-60">{bruto.slice(-600)}</pre>
          </div>
        )}
        {d && (
          <div className="space-y-5" data-testid="diagnostico-resultado">
            {d.resumo && <p className="text-[14px]">{d.resumo}</p>}
            {!!d.causas?.length && (
              <div>
                <div className="label">Causas prováveis</div>
                <div className="space-y-2">
                  {d.causas.map((c, i) => (
                    <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="p-3 rounded-[12px] border border-line/80">
                      <div className="flex items-center gap-2"><span className={cx('chip', corProb(c.probabilidade))}>{c.probabilidade || '—'}</span><b className="text-[13.5px]">{c.causa}</b></div>
                      {c.explicacao && <p className="text-[12.5px] text-muted mt-1">{c.explicacao}</p>}
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
            {!!d.testes?.length && (
              <div><div className="label">Testes para confirmar</div><ol className="text-[13px] space-y-1 list-decimal pl-5">{d.testes.map((t, i) => <li key={i}>{t}</li>)}</ol></div>
            )}
            {(!!d.pecas?.length || !!d.servicos?.length) && (
              <div>
                <div className="label">Peças e serviços sugeridos</div>
                <div className="space-y-1.5">
                  {[...(d.pecas || []).map((p) => ({ ...p, tipo: 'peca' as const })), ...(d.servicos || []).map((p) => ({ ...p, tipo: 'servico' as const, produto_id: null }))].map((p, i) => {
                    const est = prod(p.produto_id);
                    const chave = `${p.tipo}${i}`;
                    const preco = est?.preco || p.preco_sugerido || 0;
                    return (
                      <div key={chave} className="flex items-center gap-3 p-2.5 rounded-[10px] bg-surface-2/60">
                        <span className={cx('chip', p.tipo === 'peca' ? 'bg-[#32ade6]/[0.12] text-[#00658f] dark:text-[#64d2ff]' : 'bg-[#af52de]/[0.12] text-[#7c3aa8] dark:text-[#d6a3ff]')}>{p.tipo === 'peca' ? 'Peça' : 'Serviço'}</span>
                        <div className="flex-1 min-w-0">
                          <div className="text-[13px] font-medium truncate">{est?.nome || p.descricao}</div>
                          <div className="text-[11.5px] text-muted">{est ? `No estoque: ${est.estoque} un. · custo ${money(est.custo)}` : 'Não cadastrado no estoque'}{preco ? ` · ${money(preco)}` : ''}</div>
                        </div>
                        <button className="btn-outline btn-sm" disabled={usados.includes(chave)} onClick={() => {
                          onItem({ tipo: p.tipo, produtoId: est?.id, descricao: est?.nome || p.descricao, preco: preco || (est ? Math.round(est.custo * 2.5) : 0), custo: est?.custo || 0, qtd: 1 });
                          setUsados([...usados, chave]);
                        }}>{usados.includes(chave) ? <><Check className="h-3.5 w-3.5" /> Adicionado</> : <><Plus className="h-3.5 w-3.5" /> Adicionar</>}</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {d.laudo && (
              <div><div className="label">Laudo sugerido</div><div className="p-3 rounded-[12px] bg-brand/[0.06] text-[13px] whitespace-pre-wrap">{d.laudo}</div></div>
            )}
            <div className="flex flex-wrap gap-4 text-[12.5px]">
              {d.tempo_estimado && <span><b>Tempo estimado:</b> {d.tempo_estimado}</span>}
              {!!d.alertas?.length && <span className="text-[#a14300] dark:text-[#ff9f0a]"><b>Atenção:</b> {d.alertas.join(' · ')}</span>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/* ------------------------------ Texto curto com IA ------------------------------ */

export function GerarTextoIA({ label = 'Gerar com IA', montar, onTexto }: { label?: string; montar: () => { system: string; prompt: string } | null; onTexto: (t: string) => void }) {
  const { cfg, ativo } = useIA('textos');
  const [rodando, setRodando] = useState(false);
  if (!ativo) return null;
  return (
    <button type="button" className="btn-ghost btn-sm text-brand-ink" data-testid="gerar-texto-ia" disabled={rodando} onClick={async () => {
      const m = montar();
      if (!m) return;
      setRodando(true);
      let acumulado = '';
      try {
        await (await llm()).gerarTexto(cfg, { ...m, maxTokens: 4096, onTexto: (d) => { acumulado += d; onTexto(acumulado.trim()); } });
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setRodando(false);
      }
    }}>
      {rodando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {label}
    </button>
  );
}
