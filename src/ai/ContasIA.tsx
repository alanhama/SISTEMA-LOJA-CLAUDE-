import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardPaste, ExternalLink, Gauge, KeyRound, Loader2, LogIn, Plug, RefreshCw, Search, Sparkles, Unplug } from 'lucide-react';
import { useStore } from '../lib/store';
import type { ProvedorIA } from '../lib/types';
import { openExternal } from '../lib/bridge';
import { dateTimeBR as fmtDateTime } from '../lib/format';
import { brandTokens } from '../lib/theme';
import { Modal, Section, Toggle, cx, toast, useLimite, MaisItens } from '../components/ui';
import { PROVEDORES, provedor, provedorDaChave, type ProvedorInfo } from './providers';
import { lerChave, salvarChave } from './transport';
import { useLimites, type LimiteConta } from './limites';
import { atualizarCatalogo, consultarConta, desconectarConta, entrarOpenRouter, medirLimite, usarConta } from './contas';
import { useAssistente } from './AssistantPanel';

const NUVEM = PROVEDORES.filter((p) => p.id !== 'custom');
const fmt = (n: number) => n.toLocaleString('pt-BR');
const usd = (n: number) => `US$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Contas de IA conectadas: cada provedor é um cartão com o status, os modelos da conta (a lista se atualiza
 * sozinha) e o limite de uso. Conecta pelo login (OpenRouter) ou colando a chave da conta.
 */
export function ContasIA() {
  const ia = useStore((s) => s.settings.ia);
  const setSettings = useStore((s) => s.setSettings);
  const limites = useLimites((s) => s.porProvedor);
  const reiniciarConversa = useAssistente((s) => s.limpar);
  const [conectadas, setConectadas] = useState<Partial<Record<ProvedorIA, boolean>>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [chaveDe, setChaveDe] = useState<ProvedorIA | null>(null);
  const [modelosDe, setModelosDe] = useState<ProvedorIA | null>(null);

  const recarregar = async () => {
    const r: Partial<Record<ProvedorIA, boolean>> = {};
    for (const p of NUVEM) r[p.id] = p.precisaChave ? !!(await lerChave(p.id)) : ia.provedor === p.id;
    setConectadas(r);
  };
  useEffect(() => {
    void recarregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ia.provedor]);

  const tarefa = async (id: string, f: () => Promise<unknown>, ok?: string) => {
    setOcupado(id);
    try {
      await f();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(null);
      void recarregar();
    }
  };

  const aposConectar = async (p: ProvedorInfo) => {
    const modelos = await atualizarCatalogo(p.id).catch(() => [] as string[]);
    await consultarConta(p.id).catch(() => undefined);
    if (!useStore.getState().settings.ia.ativo || !(await lerChave(useStore.getState().settings.ia.provedor))) {
      usarConta(p.id);
      setSettings((s) => ({ ...s, ia: { ...s.ia, ativo: true } }));
      reiniciarConversa();
    }
    toast.success(`${p.nome} conectado${modelos.length ? ` · ${modelos.length} modelo(s) disponível(is)` : ''}.`);
  };

  const entrar = (p: ProvedorInfo) =>
    tarefa(`login-${p.id}`, async () => {
      toast.info('Abrimos o site do OpenRouter: entre com sua conta (Google, GitHub ou e-mail) e clique em autorizar.');
      await entrarOpenRouter();
      await aposConectar(p);
    });

  const colarCopiada = () =>
    tarefa('colar', async () => {
      let texto = '';
      try {
        texto = (await navigator.clipboard.readText()).trim();
      } catch {
        throw new Error('Não deu para ler a área de transferência. Clique em "Conectar com chave" e cole manualmente.');
      }
      const prov = provedorDaChave(texto);
      if (!prov) throw new Error('A chave copiada não foi reconhecida. Clique em "Conectar com chave" no cartão do provedor e cole lá.');
      await salvarChave(prov, texto);
      await aposConectar(provedor(prov));
    });

  const ligadas = useMemo(() => NUVEM.filter((p) => conectadas[p.id]), [conectadas]);
  const desligadas = useMemo(() => NUVEM.filter((p) => !conectadas[p.id]), [conectadas]);

  return (
    <div className="space-y-5">
      <Section title="Contas conectadas" desc="Conecte uma ou mais contas: os modelos e o limite de cada uma aparecem aqui" icon={Plug}
        actions={<button className="btn-outline btn-sm" onClick={colarCopiada} disabled={!!ocupado} data-colar-chave>{ocupado === 'colar' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ClipboardPaste className="h-3.5 w-3.5" />} Colar chave copiada</button>}>
        <div className="grid md:grid-cols-2 gap-4">
          <Toggle checked={ia.atualizarModelo !== false} onChange={(v) => setSettings((s) => ({ ...s, ia: { ...s.ia, atualizarModelo: v } }))}
            label="Usar sozinho a versão nova do modelo" desc="Quando sair o GPT, Claude ou Gemini novo da mesma linha, o assistente passa a usar o novo e avisa." />
          <p className="text-[12.5px] text-muted leading-snug">
            A lista de modelos de cada conta é atualizada sozinha ao abrir o programa e a cada 6 horas. Os limites mostrados são os que a própria conta informa (pedidos e tokens por minuto, crédito ou saldo).
          </p>
        </div>
      </Section>

      {ligadas.length > 0 && (
      <div className="grid lg:grid-cols-2 2xl:grid-cols-3 gap-3" data-contas-ia>
        {ligadas.map((p) => {
          const emUso = ia.provedor === p.id;
          const cat = ia.catalogo?.[p.id];
          return (
            <div key={p.id} className={cx('card p-4 flex flex-col gap-3', emUso && 'ring-2 ring-brand/50')} data-conta={p.id} data-conectada>
              <div className="flex items-start gap-3">
                <Logo cor={p.cor} letra={p.nome[0]} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[14px] flex flex-wrap items-center gap-1.5">
                    {p.nome}
                    <span className="chip bg-[#34c759]/[0.14] text-[#1f7a37] dark:text-[#30d158] !py-0 !px-1.5 !text-[10.5px]"><Check className="h-3 w-3" /> conectada</span>
                    {emUso && <span className="chip bg-brand/10 text-brand-ink !py-0 !px-1.5 !text-[10.5px]">em uso</span>}
                  </div>
                  <p className="text-[12px] text-muted leading-snug mt-0.5">{p.descricao}</p>
                </div>
              </div>
              <div className="space-y-2">
                <button type="button" className="w-full flex items-center gap-2 rounded-lg bg-surface-2/70 hover:bg-surface-2 px-3 py-2 text-left text-[12.5px]" onClick={() => setModelosDe(p.id)} data-ver-modelos={p.id}>
                  <Sparkles className="h-3.5 w-3.5 text-brand-ink shrink-0" />
                  <span className="flex-1 min-w-0 truncate">
                    {cat ? <><b>{cat.modelos.length}</b> modelos{cat.novos?.length ? <> · <b className="text-brand-ink">{cat.novos.length} novo(s)</b></> : null}</> : 'Modelos ainda não buscados'}
                    {emUso && ia.modelo && <span className="text-muted"> · usando <span className="font-mono">{ia.modelo}</span></span>}
                  </span>
                  <span className="text-brand-ink shrink-0">ver</span>
                </button>
                <LimitesConta lim={limites[p.id]} prov={p} />
              </div>
              <div className="flex flex-wrap gap-1.5 mt-auto">
                {!emUso && (
                  <button className="btn-primary btn-sm" onClick={() => { usarConta(p.id); reiniciarConversa(); toast.success(`O assistente agora usa ${p.nome}.`); }} data-usar-conta={p.id}><Check className="h-3.5 w-3.5" /> Usar esta</button>
                )}
                <button className="btn-outline btn-sm" disabled={!!ocupado} data-atualizar-conta={p.id}
                  onClick={() => tarefa(`att-${p.id}`, async () => { const l = await atualizarCatalogo(p.id, { avisar: true }); await consultarConta(p.id).catch(() => undefined); toast.success(`${p.nome}: ${l.length} modelo(s).`); })}>
                  {ocupado === `att-${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Atualizar
                </button>
                {p.precisaChave && (
                  <button className="btn-ghost btn-sm" disabled={!!ocupado} data-medir-limite={p.id} title="Faz uma pergunta curtinha (custa quase nada) para ler o limite da conta"
                    onClick={() => tarefa(`lim-${p.id}`, () => medirLimite(p.id), 'Limite atualizado.')}>
                    {ocupado === `lim-${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gauge className="h-3.5 w-3.5" />} Ver limite
                  </button>
                )}
                {p.usoUrl && <button className="btn-ghost btn-sm text-brand-ink" onClick={() => openExternal(p.usoUrl!)}><ExternalLink className="h-3.5 w-3.5" /> Uso no site</button>}
                {p.precisaChave && (
                  <button className="btn-ghost btn-sm text-[#c4000f] dark:text-[#ff6961]" data-desconectar={p.id}
                    onClick={() => tarefa(`des-${p.id}`, () => desconectarConta(p.id), `${p.nome} desconectado.`)}><Unplug className="h-3.5 w-3.5" /> Desconectar</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}

      <Section title={ligadas.length ? 'Conectar outra conta' : 'Conectar uma conta'} desc="Entre com a conta (OpenRouter) ou cole a chave da conta do provedor" icon={LogIn}>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2" data-contas-desligadas>
          {desligadas.map((p) => (
            <div key={p.id} className="rounded-[14px] border border-line px-3 py-2.5 flex flex-col gap-2" data-conta={p.id}>
              <div className="flex items-center gap-2.5">
                <Logo cor={p.cor} letra={p.nome[0]} pequeno />
                <div className="min-w-0">
                  <div className="font-semibold text-[13.5px] truncate">{p.nome}</div>
                  <div className="text-[11.5px] text-muted leading-snug line-clamp-1" title={p.descricao}>{p.descricao}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {p.login === 'openrouter' && (
                  <button className="btn-primary btn-sm" onClick={() => entrar(p)} disabled={!!ocupado} data-entrar-conta={p.id}>
                    {ocupado === `login-${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogIn className="h-3.5 w-3.5" />} Entrar com a conta
                  </button>
                )}
                {p.precisaChave ? (
                  <button className={cx(p.login ? 'btn-ghost' : 'btn-outline', 'btn-sm')} onClick={() => setChaveDe(p.id)} data-conectar-chave={p.id}><KeyRound className="h-3.5 w-3.5" /> {p.login ? 'Usar chave' : 'Conectar'}</button>
                ) : (
                  <button className="btn-outline btn-sm" onClick={() => tarefa(`usar-${p.id}`, async () => { usarConta(p.id); reiniciarConversa(); await atualizarCatalogo(p.id); }, `${p.nome} em uso.`)} disabled={!!ocupado}><Plug className="h-3.5 w-3.5" /> Usar neste computador</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <ConectarChave prov={chaveDe} onClose={() => setChaveDe(null)} onConectado={async (p) => { setChaveDe(null); await tarefa(`att-${p.id}`, () => aposConectar(p)); }} />
      <ModelosConta prov={modelosDe} onClose={() => setModelosDe(null)} />
    </div>
  );
}

/** Barras do limite da conta (pedidos/tokens que restam, crédito, saldo). */
function LimitesConta({ lim, prov }: { lim?: LimiteConta; prov: ProvedorInfo }) {
  if (!lim || (!lim.janelas.length && !lim.credito && !lim.saldo))
    return <p className="text-[11.5px] text-muted" data-limite-vazio>{prov.id === 'gemini' ? 'O Google não informa o limite pela API: veja em "Uso no site".' : 'O limite aparece depois do primeiro uso (ou clique em "Ver limite").'}</p>;
  return (
    <div className="space-y-1.5" data-limites={prov.id}>
      {lim.credito && (
        <Barra nome={lim.credito.gratis ? 'Crédito (conta grátis)' : 'Crédito da conta'} usado={lim.credito.usado} total={lim.credito.limite}
          texto={lim.credito.limite === null ? `${usd(lim.credito.usado)} usados · sem limite de gasto` : `${usd(lim.credito.usado)} de ${usd(lim.credito.limite)} usados`} />
      )}
      {lim.saldo && <div className="flex justify-between text-[12px]"><span className="text-muted">Saldo da conta</span><b className="tabular-nums">{lim.saldo.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} {lim.saldo.moeda}</b></div>}
      {lim.janelas.slice(0, 4).map((j) => (
        <Barra key={j.id} nome={j.nome} usado={j.limite - j.restante} total={j.limite}
          texto={`restam ${fmt(j.restante)} de ${fmt(j.limite)}${j.renova ? ` · renova ${renovaEm(j.renova)}` : ''}`} />
      ))}
      <p className="text-[10.5px] text-muted">Atualizado em {fmtDateTime(lim.atualizadoEm)}</p>
    </div>
  );
}

function renovaEm(iso: string) {
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 'agora';
  if (ms < 90_000) return `em ${Math.ceil(ms / 1000)} s`;
  if (ms < 90 * 60_000) return `em ${Math.round(ms / 60_000)} min`;
  return `às ${new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

function Barra({ nome, usado, total, texto }: { nome: string; usado: number; total: number | null; texto: string }) {
  const pct = total && total > 0 ? Math.min(100, Math.max(0, (usado / total) * 100)) : 0;
  const cor = pct >= 90 ? 'bg-[#ff3b30]' : pct >= 70 ? 'bg-[#ff9f0a]' : 'bg-brand';
  return (
    <div>
      <div className="flex justify-between gap-2 text-[11.5px]"><span className="font-medium">{nome}</span><span className="text-muted tabular-nums text-right">{texto}</span></div>
      {total !== null && <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden mt-0.5" role="progressbar" aria-label={nome} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><div className={cx('h-full rounded-full', cor)} style={{ width: `${pct}%` }} /></div>}
    </div>
  );
}

/** Colar a chave da conta (com link para gerar a chave no site do provedor). */
function ConectarChave({ prov, onClose, onConectado }: { prov: ProvedorIA | null; onClose: () => void; onConectado: (p: ProvedorInfo) => void }) {
  const [chave, setChave] = useState('');
  useEffect(() => setChave(''), [prov]);
  if (!prov) return null;
  const p = provedor(prov);
  const outro = chave.trim() ? provedorDaChave(chave) : undefined;
  const salvar = async () => {
    if (!chave.trim()) return;
    await salvarChave(p.id, chave);
    onConectado(p);
  };
  return (
    <Modal open onClose={onClose} title={`Conectar ${p.nome}`} subtitle="A chave fica criptografada neste computador e não entra nos backups" icon={KeyRound}
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={salvar} disabled={!chave.trim()} data-salvar-chave-conta><Check className="h-4 w-4" /> Conectar</button></>}>
      <ol className="text-[13px] space-y-1.5 list-decimal pl-5">
        <li>Abra o site e entre na sua conta {p.nome}.{p.chaveUrl && <button className="btn-ghost btn-sm text-brand-ink ml-1" onClick={() => openExternal(p.chaveUrl!)}><ExternalLink className="h-3.5 w-3.5" /> Abrir site</button>}</li>
        <li>Crie uma chave de API e copie.</li>
        <li>Cole aqui embaixo e clique em Conectar.</li>
      </ol>
      <div className="flex gap-2 mt-4">
        <input className="input flex-1 font-mono text-[13px]" type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} placeholder="Cole a chave aqui" aria-label={`Chave de ${p.nome}`} data-chave-conta autoFocus />
        <button className="btn-outline" type="button" onClick={async () => { try { setChave((await navigator.clipboard.readText()).trim()); } catch { toast.error('Não deu para ler a área de transferência: cole com Ctrl+V.'); } }}><ClipboardPaste className="h-4 w-4" /> Colar</button>
      </div>
      {outro && outro !== p.id && <p className="text-[12px] text-[#b25000] dark:text-[#ffb340] mt-2">Esta chave parece ser de {provedor(outro).nome}, não de {p.nome}.</p>}
    </Modal>
  );
}

/** Todos os modelos da conta, com busca; clique para usar. */
function ModelosConta({ prov, onClose }: { prov: ProvedorIA | null; onClose: () => void }) {
  const ia = useStore((s) => s.settings.ia);
  const reiniciarConversa = useAssistente((s) => s.limpar);
  const [busca, setBusca] = useState('');
  useEffect(() => setBusca(''), [prov]);
  const cat = prov ? ia.catalogo?.[prov] : undefined;
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const novos = new Set(cat?.novos || []);
    return (cat?.modelos || []).filter((m) => !t || m.toLowerCase().includes(t)).sort((a, b) => Number(novos.has(b)) - Number(novos.has(a)));
  }, [cat, busca]);
  const { visiveis, restantes, mais } = useLimite(lista, 100, `${prov}|${busca}`);
  if (!prov) return null;
  const p = provedor(prov);
  const novos = new Set(cat?.novos || []);
  return (
    <Modal open onClose={onClose} size="lg" title={`Modelos de ${p.nome}`} subtitle={cat ? `${cat.modelos.length} modelos · lista de ${fmtDateTime(cat.atualizadoEm)}` : 'Clique em Atualizar no cartão da conta'} icon={Sparkles}>
      <div className="relative mb-3">
        <Search className="h-4 w-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
        <input className="input pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar modelo (ex.: gpt, claude, gemini)" aria-label="Procurar modelo" data-busca-modelo />
      </div>
      <div className="rounded-xl border border-line divide-y divide-line/70 max-h-[55vh] overflow-y-auto">
        {visiveis.map((m) => {
          const usando = ia.provedor === prov && ia.modelo === m;
          return (
            <button key={m} type="button" className={cx('w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-surface-2/60', usando && 'bg-brand/[0.06]')} data-modelo={m}
              onClick={() => { usarConta(prov, m); reiniciarConversa(); toast.success(`O assistente agora usa ${m}.`); onClose(); }}>
              <span className="flex-1 min-w-0 font-mono text-[12.5px] truncate">{m}</span>
              {novos.has(m) && <span className="chip bg-brand/10 text-brand-ink !py-0 !px-1.5 !text-[10.5px]">novo</span>}
              {usando ? <span className="chip bg-[#34c759]/[0.14] text-[#1f7a37] dark:text-[#30d158] !py-0 !px-1.5 !text-[10.5px]">em uso</span> : <span className="text-[12px] text-brand-ink">usar</span>}
            </button>
          );
        })}
        {!lista.length && <p className="p-4 text-[13px] text-muted text-center">{cat ? 'Nenhum modelo encontrado.' : 'Ainda não buscamos os modelos desta conta.'}</p>}
        <MaisItens restantes={restantes} onMais={mais} />
      </div>
    </Modal>
  );
}

function Logo({ cor, letra, pequeno }: { cor: string; letra: string; pequeno?: boolean }) {
  const t = brandTokens(cor, false);
  return <span className={cx(pequeno ? 'h-8 w-8 text-[13px]' : 'h-9 w-9 text-[14px]', 'rounded-[10px] grid place-items-center font-bold shrink-0')} style={{ background: `rgb(${t.brand.join(' ')})`, color: `rgb(${t.fg.join(' ')})` }} aria-hidden="true">{letra}</span>;
}
