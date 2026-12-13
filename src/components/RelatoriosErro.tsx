import { Component, useCallback, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { create } from 'zustand';
import { AlertTriangle, Bug, CheckCircle2, CloudUpload, FolderOpen, Loader2, MessageSquareWarning, RefreshCw, Send } from 'lucide-react';
import { desktop, type EstadoRelatorios } from '../lib/bridge';
import { dateTimeBR } from '../lib/format';
import { estadoRelatorios, registrarErro, relatarProblema } from '../lib/relatorios';
import { Field, Modal, Section, Toggle, cx, toast } from './ui';

/* ------------------------- Tela de erro (React) ------------------------- */

/** Se uma tela quebrar, mostra um aviso no lugar dela (o resto do app continua) e registra o erro. */
export class ErroTela extends Component<{ children: ReactNode; chave: string }, { erro: Error | null; codigo: string | null }> {
  state = { erro: null as Error | null, codigo: null as string | null };

  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    void registrarErro(erro, { pilha: `${erro.stack || ''}\n\nComponentes:${info.componentStack || ''}` }).then((codigo) => this.setState({ codigo }));
  }

  componentDidUpdate(prev: { chave: string }) {
    // trocar de tela limpa o erro
    if (prev.chave !== this.props.chave && this.state.erro) this.setState({ erro: null, codigo: null });
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="card p-8 max-w-xl mx-auto mt-10 text-center" role="alert" data-erro-tela>
        <div className="h-12 w-12 mx-auto rounded-2xl grid place-items-center bg-[#ff9500]/15 text-[#a14300] dark:text-[#ff9f0a]"><AlertTriangle className="h-6 w-6" /></div>
        <h2 className="font-bold text-[18px] mt-4">Algo deu errado nesta tela</h2>
        <p className="text-sm text-muted mt-1.5">
          O problema foi registrado{this.state.codigo ? <> com o código <b className="font-mono text-ink">{this.state.codigo}</b></> : ''} e será enviado ao desenvolvedor para correção. Seus dados estão salvos.
        </p>
        <div className="flex justify-center gap-2 mt-5">
          <button className="btn-primary" onClick={() => this.setState({ erro: null, codigo: null })}><RefreshCw className="h-4 w-4" /> Tentar de novo</button>
          <button className="btn-outline" onClick={() => useRelatar.getState().abrir(`Erro na tela: ${this.state.erro?.message || ''}`.slice(0, 120))}><MessageSquareWarning className="h-4 w-4" /> Contar o que aconteceu</button>
        </div>
      </div>
    );
  }
}

/* ---------------------------- Relatar problema ---------------------------- */

export const useRelatar = create<{ aberto: boolean; titulo: string; abrir: (titulo?: string) => void; fechar: () => void }>((set) => ({
  aberto: false,
  titulo: '',
  abrir: (titulo = '') => set({ aberto: true, titulo }),
  fechar: () => set({ aberto: false }),
}));

/** Janela "Relatar problema" (montada uma vez no App). */
export function RelatarProblemaHost() {
  const { aberto, titulo: inicial, fechar } = useRelatar();
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [passos, setPassos] = useState('');
  const [gravidade, setGravidade] = useState<'baixa' | 'media' | 'alta'>('media');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    if (aberto) {
      setTitulo(inicial);
      setDescricao('');
      setPassos('');
      setGravidade('media');
    }
  }, [aberto, inicial]);

  const enviar = async () => {
    if (!titulo.trim() || !descricao.trim()) return toast.error('Descreva o problema em poucas palavras e o que aconteceu.');
    setEnviando(true);
    try {
      const codigo = await relatarProblema({ titulo: titulo.trim(), descricao: descricao.trim(), passos: passos.trim() || undefined, gravidade });
      toast.success(desktop() ? `Problema registrado${codigo ? ` (${codigo})` : ''}. Obrigado!` : 'Problema registrado neste navegador.');
      fechar();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal open={aberto} onClose={fechar} title="Relatar problema" subtitle="Vai direto para o desenvolvedor corrigir" icon={MessageSquareWarning}
      footer={<><button className="btn-ghost" onClick={fechar}>Cancelar</button><button className="btn-primary" onClick={enviar} disabled={enviando} data-enviar-relato>{enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar</button></>}>
      <div className="space-y-4">
        <Field label="Em poucas palavras"><input className="input" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: botão Imprimir da OS não faz nada" autoFocus data-relato-titulo /></Field>
        <Field label="O que aconteceu?"><textarea className="input min-h-[90px]" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="O que você esperava e o que aconteceu de fato" data-relato-descricao /></Field>
        <Field label="Como repetir (opcional)"><textarea className="input min-h-[64px]" value={passos} onChange={(e) => setPassos(e.target.value)} placeholder="1. Abri a OS…  2. Cliquei em…" /></Field>
        <div>
          <span className="label">Gravidade</span>
          <div className="flex gap-2" role="radiogroup" aria-label="Gravidade">
            {([['baixa', 'Incomoda'], ['media', 'Atrapalha o trabalho'], ['alta', 'Impede de trabalhar']] as const).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={gravidade === v} onClick={() => setGravidade(v)} className={cx('btn border btn-sm', gravidade === v ? 'border-brand bg-brand/5 text-brand-ink' : 'border-line')}>{l}</button>
            ))}
          </div>
        </div>
        <p className="text-[12px] text-muted">Junto vão a versão do app, a tela aberta e as últimas telas visitadas. Nomes, telefones, CPF, e-mails e IMEI são removidos automaticamente.</p>
      </div>
    </Modal>
  );
}

/* ------------------------ Configurações › Relatórios ------------------------ */

export function RelatoriosConfig() {
  const api = desktop();
  const [estado, setEstado] = useState<EstadoRelatorios | null>(null);
  const [enviando, setEnviando] = useState(false);
  const atualizar = useCallback(() => void estadoRelatorios().then(setEstado), []);
  useEffect(atualizar, [atualizar]);

  const enviarAgora = async () => {
    if (!api) return;
    setEnviando(true);
    try {
      const r = await api.relatorios.enviarAgora();
      if (r.ok) toast.success(r.enviados ? `${r.enviados} relatório(s) enviado(s) ao desenvolvedor.` : 'Nada novo para enviar.');
      else toast.error(r.erro || 'Não foi possível enviar agora. O app tenta de novo sozinho.');
    } finally {
      setEnviando(false);
      atualizar();
    }
  };

  return (
    <>
      <Section title="Relatórios de erro" desc="Falhas do programa e problemas relatados vão para o desenvolvedor corrigir" icon={Bug}
        actions={<button className="btn-primary btn-sm" onClick={() => useRelatar.getState().abrir()} data-relatar-problema><MessageSquareWarning className="h-3.5 w-3.5" /> Relatar problema</button>}>
        {!estado ? (
          <p className="text-sm text-muted flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</p>
        ) : (
          <>
            {api ? (
              <div className={cx('rounded-xl p-3.5 text-[13px] flex items-start gap-3', estado.configurado && estado.ativo ? 'bg-emerald-500/10' : 'bg-surface-2')} data-envio-relatorios={estado.configurado ? (estado.ativo ? 'ativo' : 'desligado') : 'local'}>
                {estado.configurado && estado.ativo ? <CloudUpload className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" /> : <FolderOpen className="h-5 w-5 text-muted shrink-0" />}
                <div className="flex-1">
                  {estado.configurado
                    ? estado.ativo
                      ? <><b>Envio automático ativo.</b> Os erros são enviados a cada 15 minutos (iguais são agrupados).</>
                      : <><b>Envio automático desligado.</b> Os erros ficam só neste computador.</>
                    : <><b>Envio automático não configurado neste instalador.</b> Os erros ficam registrados neste computador, na pasta de logs.</>}
                  <div className="text-muted text-[12px] mt-1">
                    {estado.pendentes ? `${estado.pendentes} aguardando envio · ` : ''}
                    {estado.ultimoEnvio ? `último envio ${dateTimeBR(estado.ultimoEnvio)}` : 'nenhum envio ainda'}
                    {estado.ultimaFalha && <span className="block text-amber-800 dark:text-amber-300">Última tentativa falhou: {estado.ultimaFalha.split(' — ')[1]}</span>}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted">Na versão web os erros ficam registrados neste navegador. O envio automático ao desenvolvedor funciona no aplicativo instalado.</p>
            )}
            {api && (
              <div className="flex flex-wrap gap-2 mt-3">
                <button className="btn-outline btn-sm" onClick={enviarAgora} disabled={enviando || !estado.configurado || !estado.ativo} data-enviar-relatorios>
                  {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Enviar agora
                </button>
                <button className="btn-ghost btn-sm" onClick={() => void api.relatorios.abrirPasta()}><FolderOpen className="h-3.5 w-3.5" /> Abrir pasta de logs</button>
              </div>
            )}
            {api && estado.configurado && (
              <div className="mt-4">
                <Toggle checked={estado.ativo} onChange={async (v) => { await api.relatorios.ativo(v); atualizar(); }} label="Enviar relatórios de erro automaticamente" desc="Ajuda a corrigir problemas mais rápido. Nenhum dado de cliente é enviado." />
              </div>
            )}
          </>
        )}
      </Section>

      <Section title="Registrados neste computador" desc="Os mais recentes primeiro" icon={AlertTriangle}
        actions={<button className="btn-ghost btn-sm" onClick={atualizar}><RefreshCw className="h-3.5 w-3.5" /> Atualizar</button>}>
        {!estado?.grupos.length ? (
          <p className="text-sm text-muted flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> Nenhum erro registrado.</p>
        ) : (
          <div className="divide-y divide-line/70" data-lista-relatorios>
            {estado.grupos.map((g, i) => (
              <div key={g.codigo || i} className="py-2.5 flex items-center gap-3 text-[13px]" data-relatorio={g.tipo}>
                <span className={cx('chip shrink-0', g.tipo === 'relato' ? 'bg-brand/10 text-brand-ink' : 'bg-[#ff9500]/12 text-[#a14300] dark:text-[#ff9f0a]')}>{g.tipo === 'relato' ? 'Relato' : 'Erro'}</span>
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium" title={g.titulo}>{g.titulo}</div>
                  <div className="text-[11.5px] text-muted">{dateTimeBR(g.ultima)}{g.tela ? ` · ${g.tela}` : ''}{g.vezes > 1 ? ` · ${g.vezes}×` : ''}{g.codigo ? ` · ${g.codigo}` : ''}</div>
                </div>
                {api && <span className={cx('text-[11.5px] shrink-0', g.enviado ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted')}>{g.enviado ? 'Enviado' : 'Na fila'}</span>}
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
