import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Eye, EyeOff, KeyRound, Loader2, Lock, Mic, RefreshCw, ShieldCheck, Sparkles, Zap, Wrench, MessageSquareText, BarChart3, Stethoscope, Trash2, ExternalLink, Cpu, Plug } from 'lucide-react';
import type { ProvedorTranscricao, TranscricaoConfig } from '../lib/types';
import { PROVEDORES_TRANSCRICAO, testarTranscricao } from './transcricao';
import { useStore } from '../lib/store';
import type { IAConfig, ProvedorIA } from '../lib/types';
import { isDesktop, openExternal } from '../lib/bridge';
import { PROVEDORES, provedor, suportaEsforco } from './providers';
import { chaveCriptografada, lerChave, salvarChave } from './transport';
import { listarModelos, protocoloDe, testarConexao, ErroIA } from './llm';
import { useAssistente } from './AssistantPanel';
import { ContasIA } from './ContasIA';
import { brandTokens } from '../lib/theme';
import { Field, Section, SubAbas, Toggle, cx, toast, SPRING, useSecoes } from '../components/ui';

const USOS = [
  { icon: Sparkles, titulo: 'Assistente que opera o sistema', texto: 'Pergunte “quais OS estão atrasadas?”, “abra uma OS para a Maria, iPhone 13 com tela quebrada” ou “quanto vendemos este mês?”. Ele consulta e executa — sempre com sua confirmação para alterações.' },
  { icon: Stethoscope, titulo: 'Diagnóstico técnico', texto: 'Na OS, a IA analisa modelo, defeito, checklist e laudo e sugere causas prováveis, testes, peças do seu estoque e um laudo pronto.' },
  { icon: Cpu, titulo: 'Diagnóstico de defeitos', texto: 'Explica códigos de erro (4013, 9, 53…) e sintomas em linguagem simples, com o passo a passo de bancada.' },
  { icon: MessageSquareText, titulo: 'Textos prontos', texto: 'Descrições de produtos, laudos técnicos e mensagens de WhatsApp para clientes.' },
  { icon: BarChart3, titulo: 'Análise do negócio', texto: 'Nos relatórios, a IA aponta o que está vendendo, margens, gargalos da bancada e ações recomendadas.' },
  { icon: ShieldCheck, titulo: 'Seguro e sob controle', texto: 'Respeita o perfil de quem está logado, pede confirmação, pode mascarar dados pessoais e a chave fica criptografada no computador.' },
];

export function ConfigIA() {
  const ia = useStore((s) => s.settings.ia);
  const setSettings = useStore((s) => s.setSettings);
  const reiniciarConversa = useAssistente((s) => s.limpar);
  const set = (p: Partial<IAConfig>) => setSettings((s) => ({ ...s, ia: { ...s.ia, ...p } }));
  const info = provedor(ia.provedor);
  const protocolo = protocoloDe(ia);
  const [chave, setChave] = useState('');
  const [temChave, setTemChave] = useState(false);
  const [mostrar, setMostrar] = useState(false);
  const [cripto, setCripto] = useState(false);
  const [modelos, setModelos] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [teste, setTeste] = useState<{ ok: boolean; texto: string } | null>(null);
  const [testando, setTestando] = useState(false);

  useEffect(() => {
    setChave('');
    setModelos([]);
    setTeste(null);
    lerChave(ia.provedor).then((k) => setTemChave(!!k));
    chaveCriptografada().then(setCripto);
  }, [ia.provedor]);

  const escolher = (id: ProvedorIA) => {
    const p = provedor(id);
    set({ provedor: id, baseUrl: p.baseUrl, modelo: p.modeloPadrao, protocolo: p.protocolo });
    reiniciarConversa();
  };

  const guardarChave = async () => {
    if (!chave.trim()) return toast.error('Cole a chave de API.');
    await salvarChave(ia.provedor, chave);
    setChave('');
    setTemChave(true);
    reiniciarConversa();
    toast.success(cripto ? 'Chave salva e criptografada neste computador.' : 'Chave salva neste navegador.');
  };

  const removerChave = async () => {
    await salvarChave(ia.provedor, '');
    setTemChave(false);
    toast.info('Chave removida.');
  };

  const buscar = async () => {
    setCarregando(true);
    try {
      const l = await listarModelos(ia);
      setModelos(l);
      toast.success(`${l.length} modelo(s) disponível(is).`);
      if (!ia.modelo && l[0]) set({ modelo: l[0] });
    } catch (e) {
      toast.error((e as ErroIA).message);
    } finally {
      setCarregando(false);
    }
  };

  const testar = async () => {
    setTestando(true);
    setTeste(null);
    try {
      const r = await testarConexao(ia);
      setTeste({ ok: true, texto: `Conectado em ${r.ms} ms · modelo ${r.modelo} · resposta: “${r.resposta || '(vazia)'}”` });
    } catch (e) {
      setTeste({ ok: false, texto: (e as ErroIA).message });
    } finally {
      setTestando(false);
    }
  };

  const opcoesModelo = [...new Set([...(ia.modelo ? [ia.modelo] : []), ...info.sugestoes, ...modelos, ...(ia.catalogo?.[ia.provedor]?.modelos || [])])];
  // configuração dividida em subabas (cada uma cabe na tela): conexão, modelo, regras, recursos, voz e o que a IA faz
  const sub = useSecoes<'contas' | 'provedor' | 'chave' | 'modelo' | 'regras' | 'recursos' | 'voz' | 'sobre'>(['contas', 'provedor', 'chave', 'modelo', 'regras', 'recursos', 'voz', 'sobre'], 'contas', { param: 'sub' });

  return (
    <div className="space-y-5" data-testid="config-ia">
      <div className="card overflow-hidden">
        <div className="px-5 py-4 text-white bg-[radial-gradient(120%_140%_at_100%_0%,rgb(255_255_255/0.18),transparent_55%),linear-gradient(120deg,#5b3df5,#b5179e_55%,#f15a24)]">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-[12px] bg-white/20 grid place-items-center"><Sparkles className="h-5 w-5" /></div>
            <div className="flex-1">
              <h2 className="text-[18px] font-bold">Inteligência artificial</h2>
              <p className="text-[13px] text-white/85">Use o provedor e o modelo que preferir — nuvem ou local.</p>
            </div>
            <Toggle checked={ia.ativo} onChange={(v) => set({ ativo: v })} label={ia.ativo ? 'Ativada' : 'Desativada'} />
          </div>
        </div>
      </div>

      <SubAbas atual={sub.atual} onChange={sub.ir} direcao={sub.direcao} abas={[
        { id: 'contas', label: 'Contas e limites', icon: Plug },
        { id: 'provedor', label: 'Provedor (avançado)', icon: Zap },
        { id: 'chave', label: 'Chave de API', icon: KeyRound },
        { id: 'modelo', label: 'Modelo e teste', icon: Cpu },
        { id: 'regras', label: 'Comportamento', icon: ShieldCheck },
        { id: 'recursos', label: 'Recursos', icon: Wrench },
        { id: 'voz', label: 'Voz', icon: Mic },
        { id: 'sobre', label: 'O que a IA faz', icon: Sparkles },
      ]}>
      {sub.atual === 'contas' && <ContasIA />}

      {sub.atual === 'sobre' && (
        <div className="card overflow-hidden">
          <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-px bg-line/60">
            {USOS.map((u, i) => (
              <motion.div key={u.titulo} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="bg-surface p-4">
                <u.icon className="h-[18px] w-[18px] text-brand-ink" />
                <div className="font-semibold text-[13.5px] mt-2">{u.titulo}</div>
                <p className="text-[12.5px] text-muted mt-0.5 leading-snug">{u.texto}</p>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {sub.atual === 'provedor' && (<>
      <Section title="1. Provedor" desc="Onde o modelo de IA roda" icon={Zap}>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
          {PROVEDORES.map((p) => {
            const sel = ia.provedor === p.id;
            return (
              <motion.button key={p.id} whileTap={{ scale: 0.98 }} onClick={() => escolher(p.id)} data-provedor={p.id}
                className={cx('relative text-left px-3 py-2.5 rounded-[14px] border transition-colors', sel ? 'border-brand bg-brand/[0.06]' : 'border-line hover:bg-surface-2/60')}>
                {sel && <motion.span layoutId="prov-sel" transition={SPRING} className="absolute inset-0 rounded-[14px] ring-2 ring-brand/60" />}
                <div className="flex items-center gap-2.5">
                  <LogoProvedor cor={p.cor} letra={p.nome[0]} />
                  <div className="min-w-0">
                    <div className="font-semibold text-[13.5px] flex items-center gap-1.5">{p.nome}{p.local && <span className="chip bg-[#34c759]/[0.12] text-[#1f7a37] dark:text-[#30d158] !py-0 !px-1.5 !text-[10px]">local</span>}</div>
                    <div className="text-[11.5px] text-muted leading-snug line-clamp-1" title={p.descricao}>{p.descricao}</div>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
        <div className="grid md:grid-cols-3 gap-4 mt-5">
          <Field label="URL base da API" className="md:col-span-2" hint={ia.provedor === 'custom' ? 'Ex.: https://meu-servidor/v1 (OpenAI) ou https://meu-proxy (Anthropic)' : 'Pode ser alterada para usar um proxy corporativo.'}>
            <input className="input font-mono text-[13px]" value={ia.baseUrl} onChange={(e) => set({ baseUrl: e.target.value.trim() })} placeholder={info.baseUrl || 'https://…'} />
          </Field>
          <Field label="Protocolo">
            <select className="input" value={protocolo} disabled={ia.provedor !== 'custom'} onChange={(e) => set({ protocolo: e.target.value as IAConfig['protocolo'] })}>
              <option value="openai">Compatível com OpenAI (chat/completions)</option>
              <option value="anthropic">Anthropic Messages API</option>
            </select>
          </Field>
        </div>
      </Section>
      </>)}

      {sub.atual === 'chave' && (<>
      <Section title="2. Chave de API" desc={info.precisaChave ? 'Necessária para este provedor' : 'Opcional para este provedor'} icon={KeyRound}
        actions={info.chaveUrl && <button className="btn-ghost btn-sm text-brand-ink" onClick={() => openExternal(info.chaveUrl!)}><ExternalLink className="h-3.5 w-3.5" /> Obter chave</button>}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[260px]">
            <input className="input pr-10 font-mono text-[13px]" type={mostrar ? 'text' : 'password'} value={chave} onChange={(e) => setChave(e.target.value)} placeholder={temChave ? '•••••••••••••••• (chave salva — cole outra para substituir)' : 'Cole aqui a sua chave de API'} aria-label="Chave de API" autoComplete="off" />
            <button type="button" onClick={() => setMostrar(!mostrar)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label="Mostrar chave">{mostrar ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
          </div>
          <button className="btn-primary" onClick={guardarChave} disabled={!chave.trim()}><Lock className="h-4 w-4" /> Salvar chave</button>
          {temChave && <button className="btn-ghost text-[#c4000f] dark:text-[#ff6961]" onClick={removerChave}><Trash2 className="h-4 w-4" /> Remover</button>}
        </div>
        <p className={cx('text-[12px] mt-2 flex items-center gap-1.5', temChave ? 'text-[#1f7a37] dark:text-[#30d158]' : 'text-muted')} data-testid="status-chave">
          {temChave ? <><Check className="h-3.5 w-3.5" /> Chave salva {cripto ? 'e criptografada pelo sistema operacional' : 'neste navegador'}. Ela não entra nos backups.</> : 'Nenhuma chave salva para este provedor.'}
        </p>
      </Section>
      </>)}

      {sub.atual === 'modelo' && (
      <Section title="3. Modelo" desc="Escolha entre os modelos disponíveis na sua conta" icon={Cpu}
        actions={<button className="btn-outline btn-sm" onClick={buscar} disabled={carregando}>{carregando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Buscar modelos</button>}>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Modelo selecionado">
            <select className="input font-mono text-[13px]" value={ia.modelo} onChange={(e) => { set({ modelo: e.target.value }); reiniciarConversa(); }} data-testid="select-modelo">
              {!ia.modelo && <option value="">— selecione —</option>}
              {opcoesModelo.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="Ou digite o identificador do modelo">
            <input className="input font-mono text-[13px]" value={ia.modelo} onChange={(e) => set({ modelo: e.target.value.trim() })} placeholder="ex.: claude-opus-5-5" />
          </Field>
        </div>
        {info.sugestoes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {info.sugestoes.map((m) => (
              <button key={m} onClick={() => set({ modelo: m })} className={cx('chip border font-mono !text-[11px]', ia.modelo === m ? 'bg-brand text-brand-fg border-brand' : 'bg-surface border-line text-muted hover:text-ink')}>{m}{m === info.modeloPadrao && ' · recomendado'}</button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 mt-5 pt-4 border-t border-line/70">
          <button className="btn-tinted" onClick={testar} disabled={testando || !ia.modelo} data-testid="testar-ia">{testando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />} Testar conexão</button>
          {teste && (
            <motion.p initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} data-testid="resultado-teste" data-ok={teste.ok}
              className={cx('text-[12.5px] flex-1 min-w-[240px]', teste.ok ? 'text-[#1f7a37] dark:text-[#30d158]' : 'text-[#c4000f] dark:text-[#ff6961]')}>
              {teste.ok ? '✓ ' : '✕ '}{teste.texto}
            </motion.p>
          )}
        </div>
        {!isDesktop() && protocolo === 'anthropic' && (
          <p className="text-[11.5px] text-muted mt-3">No navegador, as chamadas vão direto do seu computador para o provedor. No aplicativo desktop elas passam pelo processo seguro do aplicativo.</p>
        )}
      </Section>
      )}

      {sub.atual === 'regras' && (
      <Section title="4. Comportamento e segurança" icon={ShieldCheck}>
        <div className="grid md:grid-cols-2 gap-x-8 gap-y-5">
          <Toggle checked={ia.permitirAcoes} onChange={(v) => { set({ permitirAcoes: v }); reiniciarConversa(); }} label="Permitir que a IA execute ações" desc="Abrir OS, cadastrar clientes/produtos, ajustar estoque, preparar WhatsApp." />
          <Toggle checked={ia.confirmarAcoes} onChange={(v) => set({ confirmarAcoes: v })} label="Pedir confirmação antes de cada ação" desc="Recomendado. Você aprova ou recusa cada alteração." />
          <Toggle checked={ia.anonimizar} onChange={(v) => { set({ anonimizar: v }); reiniciarConversa(); }} label="Mascarar dados pessoais" desc="Telefone, CPF e e-mail chegam ao provedor parcialmente ocultos." />
          <div />
          <Field label="Máximo de tokens por resposta" hint="Limite de tamanho de cada resposta do modelo.">
            <input className="input" type="number" min={512} max={128000} step={512} value={ia.maxTokens} onChange={(e) => set({ maxTokens: Math.max(512, Number(e.target.value) || 16000) })} />
          </Field>
          {protocolo === 'anthropic' ? (
            <Field label="Esforço de raciocínio (Claude)" hint={suportaEsforco(ia.modelo) ? 'Baixo = mais rápido e barato; alto = mais cuidadoso.' : 'Este modelo não usa o parâmetro de esforço.'}>
              <select className="input" value={ia.esforco} onChange={(e) => set({ esforco: e.target.value as IAConfig['esforco'] })}>
                <option value="padrao">Padrão do modelo</option><option value="low">Baixo</option><option value="medium">Médio (recomendado)</option><option value="high">Alto</option>
              </select>
            </Field>
          ) : (
            <Field label="Temperatura" hint="Deixe em branco para usar o padrão do modelo (alguns modelos não aceitam ajuste).">
              <input className="input" type="number" min={0} max={2} step={0.1} value={ia.temperatura ?? ''} placeholder="padrão" onChange={(e) => set({ temperatura: e.target.value === '' ? null : Math.min(2, Math.max(0, Number(e.target.value))) })} />
            </Field>
          )}
        </div>
        <Field label="Instruções da loja para a IA (opcional)" className="mt-5" hint="Ex.: tom de voz, políticas de garantia, horário de atendimento, regras de desconto.">
          <textarea className="input" rows={3} value={ia.instrucoes} onChange={(e) => set({ instrucoes: e.target.value })} placeholder="Ex.: Atendemos de segunda a sábado, 9h às 19h. Nunca prometa prazo menor que 2 dias úteis." />
        </Field>
      </Section>
      )}

      {sub.atual === 'recursos' && (
      <Section title="5. Recursos de IA no sistema" icon={Wrench}>
        <div className="grid md:grid-cols-2 gap-x-8 gap-y-5">
          {([
            ['assistente', 'Assistente (Ctrl+J)', 'Painel de conversa que consulta e opera o sistema.'],
            ['diagnosticoOS', 'Diagnóstico na OS', 'Botão “Diagnosticar com IA” na ordem de serviço.'],
            ['textos', 'Textos automáticos', 'Descrições de produtos, laudos e explicações técnicas.'],
            ['insights', 'Análise de relatórios', 'Resumo inteligente com recomendações nos relatórios.'],
          ] as const).map(([k, l, d]) => (
            <Toggle key={k} checked={ia.recursos[k]} onChange={(v) => set({ recursos: { ...ia.recursos, [k]: v } })} label={l} desc={d} />
          ))}
        </div>
      </Section>
      )}

      {sub.atual === 'voz' && <ConfigTranscricao />}
      </SubAbas>
    </div>
  );
}

/** Mensagens de voz: transcrição pelo Whisper (Groq grátis, OpenAI ou servidor compatível). */
function ConfigTranscricao() {
  const t = useStore((s) => s.settings.ia.transcricao);
  const setSettings = useStore((s) => s.setSettings);
  const set = (p: Partial<TranscricaoConfig>) => setSettings((s) => ({ ...s, ia: { ...s.ia, transcricao: { ...s.ia.transcricao, ...p } } }));
  const info = PROVEDORES_TRANSCRICAO[t.provedor];
  const [chave, setChave] = useState('');
  const [temChave, setTemChave] = useState(false);
  const [testando, setTestando] = useState(false);
  useEffect(() => {
    setChave('');
    void lerChave(info.chaveId).then((k) => setTemChave(!!k));
  }, [info.chaveId]);

  const escolher = (p: ProvedorTranscricao) => set({ provedor: p, baseUrl: PROVEDORES_TRANSCRICAO[p].baseUrl, modelo: PROVEDORES_TRANSCRICAO[p].modelo });
  const testar = async () => {
    setTestando(true);
    try {
      await testarTranscricao(t);
      toast.success('Transcrição pronta: no assistente, clique no microfone e fale.');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTestando(false);
    }
  };

  return (
    <Section title="6. Mensagens de voz" desc="Fale com o assistente: o áudio vira texto (Whisper)" icon={Mic}
      actions={info.chaveUrl && <button className="btn-ghost btn-sm text-brand-ink" onClick={() => openExternal(info.chaveUrl!)}><ExternalLink className="h-3.5 w-3.5" /> Obter chave{t.provedor === 'groq' ? ' grátis' : ''}</button>}>
      <Toggle checked={t.ativo} onChange={(v) => set({ ativo: v })} label="Botão de microfone no assistente" desc="Clique no microfone, fale e clique de novo: o texto aparece no campo de mensagem." />
      {t.ativo && (
        <div className="mt-5 space-y-4">
          <div className="grid md:grid-cols-3 gap-2" role="radiogroup" aria-label="Serviço de transcrição">
            {(Object.keys(PROVEDORES_TRANSCRICAO) as ProvedorTranscricao[]).map((p) => (
              <button key={p} role="radio" aria-checked={t.provedor === p} data-transcricao={p} onClick={() => escolher(p)}
                className={cx('text-left rounded-xl border p-3 transition-colors', t.provedor === p ? 'border-brand bg-brand/5' : 'border-line hover:bg-black/[0.03] dark:hover:bg-white/[0.05]')}>
                <div className="font-semibold text-[13.5px]">{PROVEDORES_TRANSCRICAO[p].nome}</div>
                <div className="text-[12px] text-muted mt-0.5">{PROVEDORES_TRANSCRICAO[p].desc}</div>
              </button>
            ))}
          </div>
          {info.precisaChave || t.provedor === 'custom' ? (
            <div>
              <span className="label">Chave de API {t.provedor === 'groq' ? 'do Groq' : t.provedor === 'openai' ? 'da OpenAI' : '(se o servidor pedir)'}</span>
              <div className="flex flex-wrap gap-2">
                <input className="input flex-1 min-w-[240px] font-mono text-[13px]" type="password" value={chave} onChange={(e) => setChave(e.target.value)} placeholder={temChave ? '•••••••• (chave salva — cole outra para substituir)' : 'Cole a chave aqui'} aria-label="Chave da transcrição" autoComplete="off" data-chave-transcricao />
                <button className="btn-primary" disabled={!chave.trim()} onClick={async () => { await salvarChave(info.chaveId, chave); setChave(''); setTemChave(true); toast.success('Chave da transcrição salva.'); }}><Lock className="h-4 w-4" /> Salvar chave</button>
              </div>
              <p className={cx('text-[12px] mt-1.5', temChave ? 'text-[#1f7a37] dark:text-[#30d158]' : 'text-muted')}>
                {temChave ? 'Chave salva (a mesma usada se este provedor também for o da IA).' : t.provedor === 'groq' ? 'Crie uma conta grátis no Groq, gere a chave em "API Keys" e cole aqui.' : 'Nenhuma chave salva.'}
              </p>
            </div>
          ) : null}
          <div className="grid md:grid-cols-2 gap-4">
            {t.provedor === 'custom' && <Field label="Endereço do servidor"><input className="input font-mono text-[13px]" value={t.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} placeholder="http://localhost:8000/v1" data-url-transcricao /></Field>}
            <Field label="Modelo"><input className="input font-mono text-[13px]" value={t.modelo} onChange={(e) => set({ modelo: e.target.value })} /></Field>
          </div>
          <Toggle checked={t.enviarAutomatico} onChange={(v) => set({ enviarAutomatico: v })} label="Enviar assim que transcrever" desc="Desligado: o texto fica no campo para você conferir antes de enviar." />
          <button className="btn-outline btn-sm" onClick={testar} disabled={testando} data-testar-transcricao>{testando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Testar conexão</button>
        </div>
      )}
    </Section>
  );
}

/** Monograma do provedor com contraste garantido (texto claro ou escuro conforme a cor). */
function LogoProvedor({ cor, letra }: { cor: string; letra: string }) {
  const t = brandTokens(cor, false);
  return <span className="h-8 w-8 rounded-[9px] grid place-items-center text-[13px] font-bold shrink-0" style={{ background: `rgb(${t.brand.join(' ')})`, color: `rgb(${t.fg.join(' ')})` }} aria-hidden="true">{letra}</span>;
}
