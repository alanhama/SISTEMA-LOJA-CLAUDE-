import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BookOpen, CalendarClock, Check, CheckCheck, ClipboardList, Clock, ExternalLink, FileText, Flag, HandCoins, LayoutDashboard, MessageCircle, Minus, PackageCheck,
  Pencil, Plus, Printer, Save, ShieldCheck, Smartphone, Trash2, User, Wrench, X, XCircle,
} from 'lucide-react';
import { useStore, useUsuario, totalOS, totalItensOS, custoOS, pagoOS } from '../lib/store';
import type { ChecklistValor, CondicaoEntrada, ItemOS, KBEntry, OS, StatusOS } from '../lib/types';
import { MARCAS, MODELOS_SUGERIDOS, STATUS_OS, STATUS_FLUXO } from '../lib/defaults';
import { dateTimeBR, imeiValido, matches, money, nowISO, onlyDigits, padNum, uid } from '../lib/format';
import { KB_BASE } from '../lib/kb';
import { openExternal } from '../lib/bridge';
import { ClientePicker } from '../components/ClientePicker';
import { PatternInput } from '../components/PatternInput';
import { ProdutoSearch } from '../components/ProdutoSearch';
import { PagamentoModal } from '../components/Pagamento';
import { AbasLaterais, Field, Modal, MoneyInput, SPRING, SearchBox, Tabs, Toggle, confirmDialog, cx, toast, useSecoes, type AbaLateral } from '../components/ui';
import { DiagnosticoIA, GerarTextoIA } from '../ai/recursos';
import { entregarEImprimirGarantia, imprimirGarantiaOS } from '../print/acoes';
import { ImpressoesOS, garantiaLiberada } from '../components/ImpressoesOS';
import { CONDICOES_ENTRADA, GAVETA, checklistParaCondicao, resumoEntrada } from '../lib/checklist';
import { diasDoTermo, termosAplicaveis } from '../lib/garantiaServicos';
import { CampoPrevisao, previsaoPadrao } from '../components/CampoPrevisao';
import { QUALIDADES_PECA } from '../lib/prazo';
import { motion } from 'framer-motion';
import { enviarWhatsOS } from '../lib/whatsapp';
import { NotaFiscalPainel } from '../components/fiscal/NotaFiscalPainel';
import { fiscalDisponivel } from '../lib/fiscal';
import { ServicoRapido } from '../components/os/ServicoRapido';
import { ClienteRapido, type ClienteNovo } from '../components/os/ClienteRapido';
import { novoCliente } from '../components/ClientePicker';

// "Veio com" e estado físico viram botões (guardados como texto, separados por vírgula, como antes)
const VEIO_COM = ['Capa', 'Película', 'Chip', 'Cartão de memória', 'Carregador'];
const ESTADO_RAPIDO = ['Arranhado', 'Tela trincada', 'Amassado', 'Tampa quebrada'];
const partes = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean);
const temMarca = (t: string, x: string) => partes(t).some((p) => p.toLowerCase() === x.toLowerCase());
const alternar = (t: string, x: string) => (temMarca(t, x) ? partes(t).filter((p) => p.toLowerCase() !== x.toLowerCase()) : [...partes(t), x]).join(', ');

const DEFEITOS_RAPIDOS = ['Tela quebrada', 'Touch não funciona', 'Não carrega', 'Não liga', 'Bateria viciada', 'Sem sinal', 'Molhou', 'Câmera com defeito', 'Travado / restauração', 'Face ID indisponível', 'Sem áudio', 'Microfone', 'Conector de carga', 'Tampa traseira quebrada', 'Reinicia sozinho', 'Backup / dados'];

const novaOS = (prazo: number, garantia: number, checklist: string[], atendenteId?: string): OS => ({
  id: uid(),
  numero: 0,
  criadaEm: nowISO(),
  atualizadaEm: nowISO(),
  clienteId: '',
  atendenteId,
  aparelho: { tipo: 'celular', marca: 'Apple', modelo: '', cor: '', imei: '', serial: '', senhaTipo: 'nenhuma', senha: '', padrao: [], acessorios: '', estado: '' },
  checklist: Object.fromEntries(checklist.map((c) => [c, 'nt' as ChecklistValor])),
  defeito: '',
  laudo: '',
  observacoes: '',
  itens: [],
  desconto: 0,
  status: 'aberta',
  prioridade: 'normal',
  previsao: previsaoPadrao(prazo),
  garantiaDias: garantia,
  pagamentos: [],
  sinal: 0,
  historico: [],
  fotos: [],
});

export default function OSDetalheRoute() {
  const { id } = useParams();
  return <OSDetalhe key={id} id={id} />;
}

function OSDetalhe({ id }: { id?: string }) {
  const nav = useNavigate();
  const u = useUsuario()!;
  const st = useStore();
  const { settings, usuarios, salvarOS, statusOS, entregarOS } = st;
  const existente = st.ordens.find((o) => o.id === id);
  const isNew = id === 'nova' || !existente;
  const loc = useLocation();
  const [os, setOs] = useState<OS>(() => {
    if (existente) return existente;
    const base = novaOS(settings.os.prazoPadraoDias, settings.garantia.diasServico, settings.os.checklist, u.id);
    // pré-preenchimento vindo de "Aparelhos conectados"
    const pre = (loc.state as { aparelho?: Partial<OS['aparelho']> } | null)?.aparelho;
    return pre ? { ...base, aparelho: { ...base.aparelho, ...pre } } : base;
  });
  const [dirty, setDirty] = useState(false);
  // OS nova: cliente só com nome e telefone (cadastrado ao abrir a OS)
  const [cliNovo, setCliNovo] = useState<ClienteNovo>({ nome: '', telefone: '' });
  const temCliente = !!os.clienteId || !!cliNovo.nome.trim();
  const [kbOpen, setKbOpen] = useState(false);
  const [pagOpen, setPagOpen] = useState(false);
  // logo após abrir a OS, mostra as três impressões (etiqueta, OS e garantia)
  const [impOpen, setImpOpen] = useState(() => !!(loc.state as { imprimir?: boolean } | null)?.imprimir);
  useEffect(() => {
    if ((loc.state as { imprimir?: boolean } | null)?.imprimir) nav(loc.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (existente && !dirty) setOs(existente);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existente]);

  const set = <K extends keyof OS>(k: K, v: OS[K]) => {
    setOs((o) => ({ ...o, [k]: v }));
    setDirty(true);
  };
  const setAp = <K extends keyof OS['aparelho']>(k: K, v: OS['aparelho'][K]) => {
    setOs((o) => ({ ...o, aparelho: { ...o.aparelho, [k]: v } }));
    setDirty(true);
  };

  const resumo = resumoEntrada(os, settings.os.checklist);
  const condicao = resumo.condicao;
  const testavel = resumo.testavel;
  const mudarCondicao = (c: CondicaoEntrada) => {
    setOs((o) => ({ ...o, entrada: c, checklist: checklistParaCondicao(o.checklist, c) }));
    setDirty(true);
  };

  const total = totalOS(os);
  const pago = pagoOS(os);
  const gestor = u.role === 'admin' || u.role === 'gerente';
  const tecnicos = usuarios.filter((x) => x.ativo && (x.role === 'tecnico' || x.role === 'admin' || x.role === 'gerente'));
  const imeiOk = os.aparelho.imei ? imeiValido(os.aparelho.imei) : null;
  const travada = os.status === 'entregue' || os.status === 'cancelada';

  // a OS é dividida em seções de tela cheia (uma de cada vez), navegáveis pelas abas à esquerda
  // OS nova em 4 passos (cliente, aparelho e serviço, checklist, concluir); a OS aberta ganha laudo, peças e prazo
  type SecaoOS = 'resumo' | 'cliente' | 'aparelho' | 'checklist' | 'defeito' | 'servicos' | 'prazo' | 'nota' | 'historico' | 'concluir';
  const checklistFeito = !testavel || Object.values(os.checklist).some((v) => v !== 'nt');
  const comNota = !isNew && !!existente && fiscalDisponivel();
  const secoes: AbaLateral<SecaoOS>[] = [
    ...(isNew ? [] : [{ id: 'resumo' as const, label: 'Resumo', icon: LayoutDashboard, desc: STATUS_OS[os.status].label }]),
    { id: 'cliente', label: 'Cliente', icon: User, ok: temCliente, pendente: !temCliente, grupo: isNew ? undefined : 'Ficha da OS', desc: isNew ? undefined : st.clientes.find((c) => c.id === os.clienteId)?.nome },
    { id: 'aparelho', label: isNew ? 'Aparelho e serviço' : 'Aparelho', icon: Smartphone, ok: !!os.aparelho.modelo.trim(), pendente: !os.aparelho.modelo.trim(), desc: isNew ? undefined : `${os.aparelho.marca} ${os.aparelho.modelo}`.trim() },
    { id: 'checklist', label: 'Checklist', icon: ClipboardList, ok: checklistFeito },
    ...(isNew ? [] : [
      { id: 'defeito' as const, label: 'Defeito e laudo', icon: Wrench, ok: !!os.defeito.trim() || !!os.laudo.trim() },
      { id: 'servicos' as const, label: 'Serviços e peças', icon: PackageCheck, ok: os.itens.length > 0, count: os.itens.length },
    ]),
    ...(isNew
      ? [{ id: 'concluir' as const, label: 'Concluir', icon: Flag }]
      : [
          { id: 'prazo' as const, label: 'Prazo e garantia', icon: CalendarClock, grupo: 'Acompanhamento' },
          ...(comNota ? [{ id: 'nota' as const, label: 'Nota fiscal', icon: FileText }] : []),
          { id: 'historico' as const, label: 'Histórico', icon: Clock, count: os.historico.length },
        ]),
  ];
  const sec = useSecoes<SecaoOS>(secoes.map((x) => x.id), isNew ? 'cliente' : 'resumo');
  const rotulo = (id: SecaoOS | null) => secoes.find((x) => x.id === id)?.label || '';

  const validar = () => {
    if (!temCliente) return toast.error('Informe o nome do cliente.'), sec.ir('cliente'), false;
    if (!os.aparelho.modelo.trim()) return toast.error('Informe o modelo do aparelho.'), sec.ir('aparelho'), false;
    return true;
  };

  const salvar = (silencioso = false) => {
    if (!validar()) return null;
    // sem relato escrito, o defeito é o próprio serviço escolhido (ex.: "Tela iPhone 11")
    const defeito = os.defeito.trim() || os.itens.map((i) => i.descricao).filter(Boolean).join(', ');
    let clienteId = os.clienteId;
    if (!clienteId) {
      const c = novoCliente({ nome: cliNovo.nome.trim(), telefone: cliNovo.telefone, origem: 'Ordem de serviço' });
      st.upsert('clientes', c);
      clienteId = c.id;
    }
    const saved = salvarOS({ ...os, defeito, clienteId });
    setOs(saved);
    setDirty(false);
    if (isNew) {
      toast.success(`OS ${padNum(saved.numero)} aberta com sucesso!`);
      nav(`/os/${saved.id}`, { replace: true, state: { imprimir: true } });
    } else if (!silencioso) toast.success('Ordem de serviço salva.');
    return saved;
  };

  const mudarStatus = async (s: StatusOS) => {
    if (isNew) return set('status', s);
    const saved = dirty ? salvar(true) : os;
    if (!saved) return;
    if (s === 'entregue') return iniciarEntrega();
    statusOS(saved.id, s);
    toast.success(`Status: ${STATUS_OS[s].label}`);
    const atual = useStore.getState().ordens.find((o) => o.id === saved.id)!;
    if (s === 'orcamento' && (await confirmDialog({ title: 'Enviar orçamento ao cliente?', text: `Valor: ${money(totalOS(atual))}. Será aberta uma conversa no WhatsApp com a mensagem pronta.`, confirm: 'Enviar no WhatsApp' })))
      enviarWhatsOS(atual, 'osOrcamento');
    if (s === 'pronta' && (await confirmDialog({ title: 'Avisar o cliente que está pronto?', text: 'Será aberta uma conversa no WhatsApp com a mensagem de retirada.', confirm: 'Avisar no WhatsApp' })))
      enviarWhatsOS(atual, 'osPronta');
  };

  // garantia = fim do atendimento: salva o que foi mexido, marca entregue e pago e imprime direto
  const garantiaFinal = () => {
    const s = dirty ? salvar(true) : os;
    if (s) entregarEImprimirGarantia(s);
    setDirty(false);
  };

  const iniciarEntrega = () => {
    const restante = Math.max(0, total - pago);
    if (restante > 0) setPagOpen(true);
    else concluirEntrega([]);
  };

  const concluirEntrega = async (pags: OS['pagamentos']) => {
    entregarOS(os.id, pags);
    setPagOpen(false);
    setDirty(false);
    toast.success('Aparelho entregue e pagamento registrado.');
    const atual = useStore.getState().ordens.find((o) => o.id === os.id)!;
    if (await confirmDialog({ title: 'Imprimir termo de garantia?', text: `Garantia de ${atual.garantiaDias} dias para o serviço executado.`, confirm: 'Imprimir garantia' })) imprimirGarantiaOS(atual);
  };

  // atualizações funcionais: várias adições seguidas (ex.: sugestões da IA) nunca se sobrescrevem
  const addItem = (it: Partial<ItemOS>) => {
    setOs((o) => ({ ...o, itens: [...o.itens, { id: uid(), tipo: 'servico', descricao: '', qtd: 1, preco: 0, custo: 0, ...it }] }));
    setDirty(true);
  };
  const updItem = (iid: string, patch: Partial<ItemOS>) => {
    setOs((o) => ({ ...o, itens: o.itens.map((i) => (i.id === iid ? { ...i, ...patch } : i)) }));
    setDirty(true);
  };

  const proximos = useMemo(() => {
    const idx = STATUS_FLUXO.indexOf(os.status);
    return STATUS_FLUXO.filter((_s, i) => i !== idx && (i > idx || i === idx - 1));
  }, [os.status]);

  const prazoCampos = (coluna = false) => (
    <div className={cx('grid gap-4', !coluna && 'sm:grid-cols-2')}>
      <Field label="Técnico responsável">
        <select className="input" value={os.tecnicoId || ''} onChange={(e) => set('tecnicoId', e.target.value || undefined)}>
          <option value="">— Não atribuído —</option>
          {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
      </Field>
      <div className={coluna ? '' : 'sm:col-span-2'}><CampoPrevisao valor={os.previsao} entrada={isNew ? undefined : os.criadaEm} status={os.status} onChange={(v) => set('previsao', v)} /></div>
      <Field label="Garantia (dias)"><input className="input" type="number" min={0} value={os.garantiaDias} onChange={(e) => set('garantiaDias', Number(e.target.value))} /></Field>
      <div className={coluna ? '' : 'pt-6'}><Toggle checked={os.prioridade === 'urgente'} onChange={(v) => set('prioridade', v ? 'urgente' : 'normal')} label="Prioridade urgente" desc="Destaque na bancada e no kanban" /></div>
    </div>
  );
  const termosGarantia = termosAplicaveis(st.settings.garantia.porServico, os.itens.map((i) => i.descricao));
  const garantiaCard = (
    <div className="card p-5" data-previa-garantia>
      <div className="flex items-center gap-2 mb-3"><ShieldCheck className="h-4 w-4 text-brand-ink" /><b className="text-[14px] flex-1">Garantia desta OS</b>
        <span className={cx('chip', garantiaLiberada(os) ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-black/[0.05] dark:bg-white/10 text-muted')}>{garantiaLiberada(os) ? 'Liberada' : 'Após o serviço'}</span></div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {([['Funcionando', resumo.ok.length, 'text-emerald-700 dark:text-emerald-400'], ['Com defeito', resumo.defeito.length, 'text-rose-700 dark:text-rose-400'], ['Não testado', resumo.naoTestado.length, 'text-muted']] as const).map(([l, n, c]) => (
          <div key={l} className="rounded-xl bg-surface-2 py-2" data-contagem={l}>
            <div className={cx('text-xl font-bold tabular-nums', c)}>{n}</div>
            <div className="text-[11px] text-muted">{l}</div>
          </div>
        ))}
      </div>
      <div className="mt-3" data-termos-garantia>
        <div className="text-[12px] text-muted mb-1.5">Termos que vão na garantia</div>
        <div className="flex flex-wrap gap-1.5">
          {termosGarantia.length
            ? termosGarantia.map((a) => <span key={a.termo.id} className="chip bg-brand/10 text-brand-ink" title={`Por: ${a.itens.join('; ')}`} data-termo-aplicado={a.termo.id}>{a.termo.nome} · {diasDoTermo(a.termo, os.garantiaDias)} dias</span>)
            : <span className="chip bg-black/[0.05] dark:bg-white/10 text-muted">Termo geral · {os.garantiaDias} dias</span>}
        </div>
      </div>
      <p className="text-[12px] text-muted mt-3 leading-snug">
        {testavel ? 'Itens com defeito ou não testados constarão na garantia e ficarão fora da cobertura.' : `${CONDICOES_ENTRADA[condicao].curto}: a garantia avisará que a loja não responde pelo que não pôde ser testado.`}
      </p>
      {!isNew && os.status !== 'cancelada' && <button className="btn-tinted btn-sm w-full mt-3" onClick={garantiaFinal} title="Marca como entregue e pago e imprime"><ShieldCheck className="h-3.5 w-3.5" /> Imprimir garantia</button>}
    </div>
  );

  const etapaAtual = STATUS_FLUXO.indexOf(os.status);
  const nomeCliente = st.clientes.find((c) => c.id === os.clienteId);

  return (
    <div className="space-y-4 pb-24">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-icon btn-ghost" onClick={() => nav('/os')} aria-label="Voltar para a lista"><ArrowLeft className="h-5 w-5" /></button>
        <div className="flex-1 min-w-[240px]">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-extrabold tracking-tight">{isNew ? 'Nova ordem de serviço' : `OS ${padNum(os.numero)}`}</h1>
            {!isNew && <span className={cx('chip', STATUS_OS[os.status].cor)}><span className={cx('h-1.5 w-1.5 rounded-full', STATUS_OS[os.status].dot)} />{STATUS_OS[os.status].label}</span>}
            {os.prioridade === 'urgente' && <span className="chip bg-rose-500/10 text-rose-700 dark:text-rose-400">Urgente</span>}
            {dirty && !isNew && <span className="chip bg-amber-500/10 text-amber-800 dark:text-amber-300">Alterações não salvas</span>}
          </div>
          <p className="text-sm text-muted">
            {isNew ? 'Preencha as seções na ordem — o ✓ mostra o que já está completo.' : `${nomeCliente?.nome || 'Cliente'} · ${os.aparelho.marca} ${os.aparelho.modelo} · aberta em ${dateTimeBR(os.criadaEm)}`}
          </p>
        </div>
        {!isNew && <button className="btn-outline" onClick={() => setImpOpen(true)}><Printer className="h-4 w-4" /> Imprimir</button>}
        {!isNew && <button className="btn-primary" onClick={() => salvar()} disabled={!dirty}><Save className="h-4 w-4" /> Salvar</button>}
      </div>

      <AbasLaterais titulo="Seções da OS" abas={secoes} atual={sec.atual} onChange={sec.ir} direcao={sec.direcao} numeradas={isNew}>
        {/* ------------------------------ Resumo (OS existente) ------------------------------ */}
        {sec.atual === 'resumo' && (
          <>
            <Card icon={Flag} title="Andamento do serviço" desc="Em que etapa o aparelho está — avance conforme o trabalho na bancada">
              {os.status === 'sem_reparo' || os.status === 'cancelada' ? (
                <div className={cx('rounded-xl p-4 flex items-center gap-3', STATUS_OS[os.status].cor)}><span className={cx('h-3 w-3 rounded-full', STATUS_OS[os.status].dot)} /><b>{STATUS_OS[os.status].label}</b></div>
              ) : (
                <ol className="flex items-start gap-0 overflow-x-auto pb-1" aria-label="Etapas do serviço">
                  {STATUS_FLUXO.map((st2, i) => {
                    const feita = i < etapaAtual;
                    const atual = i === etapaAtual;
                    return (
                      <li key={st2} className="flex-1 min-w-[60px] flex flex-col items-center text-center relative" data-etapa-os={st2} aria-current={atual ? 'step' : undefined}>
                        {i > 0 && <span className={cx('absolute top-[13px] right-1/2 w-full h-[3px] rounded-full', i <= etapaAtual ? 'bg-brand' : 'bg-line')} />}
                        <span className={cx('relative z-[1] h-7 w-7 rounded-full grid place-items-center text-[11px] font-bold border-2',
                          atual ? 'bg-brand border-brand text-brand-fg ring-4 ring-brand/20' : feita ? 'bg-brand border-brand text-brand-fg' : 'bg-surface border-line text-muted')}>
                          {feita ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                        </span>
                        <span className={cx('text-[11.5px] mt-1.5 leading-tight px-1', atual ? 'font-semibold text-ink' : 'text-muted')}>{STATUS_OS[st2].label}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
              {!travada && (
                <>
                  <span className="label mt-4">Avançar para</span>
                  <div className="flex flex-wrap gap-1.5">
                    {proximos.map((s) => (
                      <button key={s} onClick={() => mudarStatus(s)} title={STATUS_OS[s].label} className={cx('btn btn-sm border !px-3', s === 'entregue' ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800' : 'bg-surface border-line hover:bg-surface-2')}>
                        <span className={cx('h-2 w-2 rounded-full shrink-0', STATUS_OS[s].dot)} /> {STATUS_OS[s].label}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2 mt-2">
                    <button className="btn-sm btn-ghost text-rose-700 dark:text-rose-400" onClick={async () => { if (await confirmDialog({ title: 'Marcar como sem reparo?', text: 'O aparelho será devolvido ao cliente sem conserto.', confirm: 'Sem reparo', danger: true })) mudarStatus('sem_reparo'); }}><XCircle className="h-3.5 w-3.5" /> Sem reparo</button>
                    <button className="btn-sm btn-ghost text-muted" onClick={async () => { if (await confirmDialog({ title: 'Cancelar esta OS?', confirm: 'Cancelar OS', danger: true })) mudarStatus('cancelada'); }}><X className="h-3.5 w-3.5" /> Cancelar</button>
                  </div>
                </>
              )}
            </Card>

            <div className="card p-5 space-y-4" data-financeiro-os>
              <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                {([['Total da OS', money(total), ''], ['Pago / sinal', money(pago), 'text-emerald-700 dark:text-emerald-400'], ['Restante', money(Math.max(0, total - pago)), 'text-[17px]']] as const).map(([l, v, c]) => (
                  <div key={l}><div className="text-[11.5px] font-medium text-muted">{l}</div><b className={cx('tabular-nums', c)}>{v}</b></div>
                ))}
                <div className="ml-auto flex flex-wrap gap-2">
                  {os.status !== 'cancelada' && <button className="btn-tinted" onClick={garantiaFinal} title="Marca como entregue e pago e imprime"><ShieldCheck className="h-4 w-4" /> Imprimir garantia</button>}
                  {!travada && <button className="btn-success" onClick={() => mudarStatus('entregue')}><HandCoins className="h-4 w-4" /> Entregar e receber</button>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-line/70">
                <span className="text-[12px] font-medium text-muted mr-1">Avisar no WhatsApp:</span>
                {([['osAberta', 'OS aberta'], ['osOrcamento', 'Orçamento'], ['osPronta', 'Pronto p/ retirar'], ['osEntregue', 'Pós-entrega']] as const).map(([k, l]) => (
                  <button key={k} className="btn-sm btn border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10" onClick={() => enviarWhatsOS(os, k)}><MessageCircle className="h-3.5 w-3.5" /> {l}</button>
                ))}
              </div>
            </div>

            <Card icon={ClipboardList} title="Dados da ordem" desc="Toque em uma informação para abrir a aba correspondente">
              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {([
                  ['cliente', 'Cliente', nomeCliente ? `${nomeCliente.nome}${nomeCliente.telefone ? ' · ' + nomeCliente.telefone : ''}` : '—'],
                  ['aparelho', 'Aparelho', `${os.aparelho.marca} ${os.aparelho.modelo}${os.aparelho.cor ? ' · ' + os.aparelho.cor : ''}${os.aparelho.imei ? ' · IMEI ' + os.aparelho.imei : ''}`],
                  ['checklist', 'Entrada', `${CONDICOES_ENTRADA[condicao].curto} · ${resumo.defeito.length} com defeito · ${resumo.naoTestado.length} não testado(s)`],
                  ['defeito', 'Defeito relatado', os.defeito || '—'],
                  ['defeito', 'Laudo técnico', os.laudo || 'Aguardando análise técnica.'],
                  ['servicos', 'Serviços e peças', os.itens.length ? os.itens.map((i) => i.descricao).join(', ') : 'Nenhum item ainda'],
                ] as [SecaoOS, string, string][]).map(([alvo, rot, val]) => (
                  <button key={rot} type="button" onClick={() => sec.ir(alvo)} className="group text-left rounded-xl border border-line px-3 py-2.5 hover:border-brand/50 hover:bg-brand/[0.03] transition-colors">
                    <div className="flex items-center gap-2 text-[11.5px] font-medium text-muted">{rot}<Pencil className="h-3 w-3 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" /></div>
                    <div className="text-[13px] mt-0.5 line-clamp-1">{val}</div>
                  </button>
                ))}
              </div>
            </Card>
          </>
        )}

        {/* ---------------------------- Prazo e garantia (OS existente) ---------------------------- */}
        {sec.atual === 'prazo' && (
          <div className="grid xl:grid-cols-[minmax(0,1fr)_260px] 2xl:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
            <Card icon={CalendarClock} title="Prazo e responsável" desc="Técnico, previsão de saída, garantia e prioridade">{prazoCampos()}</Card>
            {garantiaCard}
          </div>
        )}

        {/* ------------------------------------- Nota fiscal ------------------------------------- */}
        {sec.atual === 'nota' && existente && (
          <Card icon={FileText} title="Nota fiscal" desc="NFS-e da mão de obra e nota das peças, separadas" grande>
            <div className="max-w-3xl" data-card-nota-os>
              <NotaFiscalPainel tipo="os" os={existente} />
            </div>
          </Card>
        )}

        {/* --------------------------------------- Histórico --------------------------------------- */}
        {sec.atual === 'historico' && (
          <Card icon={Clock} title="Histórico" desc="Tudo o que aconteceu com esta OS, do mais recente ao mais antigo" grande>
            <ol className="relative border-l-2 border-line ml-1.5 space-y-4 max-w-3xl">
              {[...os.historico].reverse().map((h, i) => (
                <li key={i} className="ml-4">
                  <span className={cx('absolute -left-[7px] mt-1 h-3 w-3 rounded-full ring-4 ring-surface', STATUS_OS[h.status].dot)} />
                  <div className="text-sm font-semibold">{h.texto}</div>
                  <div className="text-xs text-muted">{dateTimeBR(h.data)}{h.usuarioId ? ` • ${usuarios.find((x) => x.id === h.usuarioId)?.nome || ''}` : ''}</div>
                </li>
              ))}
            </ol>
          </Card>
        )}

        {/* --------------------------------------- Cliente --------------------------------------- */}
        {sec.atual === 'cliente' && (
          <Card icon={User} title="Cliente" desc={isNew ? "Só o nome e o telefone — o cadastro completo pode ficar para depois" : "Busque pelo nome, telefone ou CPF — ou cadastre um cliente novo"} grande>
            {isNew ? (
              <ClienteRapido clienteId={os.clienteId} novo={cliNovo} onNovo={setCliNovo} onEscolher={(v) => set('clienteId', v)} />
            ) : (
              <div className="max-w-3xl">
                <ClientePicker value={os.clienteId || undefined} onChange={(v) => set('clienteId', v || '')} />
              </div>
            )}
            {nomeCliente && (
              <div className="grid sm:grid-cols-3 gap-3 mt-6 max-w-3xl">
                {[['Telefone', nomeCliente.telefone || '—'], ['CPF', nomeCliente.cpf || '—'], ['Cidade', nomeCliente.cidade || '—']].map(([l, v]) => (
                  <div key={l} className="rounded-xl bg-surface-2 p-3"><div className="text-[11.5px] text-muted">{l}</div><div className="text-[13.5px] font-medium">{v}</div></div>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* --------------------------------------- Aparelho --------------------------------------- */}
        {sec.atual === 'aparelho' && (
          <div className="space-y-4">
          <Card icon={Smartphone} title="Aparelho" desc="Só o modelo é necessário — o resto é opcional">
            <div className="grid grid-cols-6 gap-4">
              <div className="col-span-6 flex flex-wrap items-center gap-3">
                <Tabs value={os.aparelho.tipo} onChange={(v) => setAp('tipo', v)} tabs={[{ id: 'celular', label: 'Celular' }, { id: 'tablet', label: 'Tablet' }]} />
                <div className="flex flex-wrap gap-1.5" data-marcas-rapidas>
                  {['Apple', 'Samsung', 'Motorola', 'Xiaomi'].map((m) => (
                    <button key={m} type="button" onClick={() => setAp('marca', m)} className={cx('chip cursor-pointer !py-1.5 !px-3', os.aparelho.marca === m ? 'bg-brand text-brand-fg' : 'bg-surface border border-line hover:border-brand/50')}>{m}</button>
                  ))}
                </div>
              </div>
              <Field label="Marca" className="col-span-6 md:col-span-2">
                <input className="input" list="marcas" value={os.aparelho.marca} onChange={(e) => setAp('marca', e.target.value)} />
                <datalist id="marcas">{MARCAS.map((m) => <option key={m} value={m} />)}</datalist>
              </Field>
              <Field label="Modelo *" className="col-span-6 md:col-span-2">
                <input className="input" list="modelos" value={os.aparelho.modelo} onChange={(e) => setAp('modelo', e.target.value)} placeholder="Ex.: iPhone 13 Pro" />
                <datalist id="modelos">{(MODELOS_SUGERIDOS[os.aparelho.marca] || []).map((m) => <option key={m} value={m} />)}</datalist>
              </Field>
              <Field label="Cor" className="col-span-6 md:col-span-2"><input className="input" value={os.aparelho.cor} onChange={(e) => setAp('cor', e.target.value)} /></Field>
              <Field label="IMEI (*#06#)" className="col-span-6 md:col-span-2"
                hint={imeiOk === null ? undefined : imeiOk ? <span className="text-emerald-700 dark:text-emerald-400 font-semibold">✔ IMEI válido</span> : <span className="text-rose-700 dark:text-rose-400 font-semibold">✘ IMEI inválido (verifique os 15 dígitos)</span>}>
                <div className="flex gap-2">
                  <input className="input font-mono" value={os.aparelho.imei} onChange={(e) => setAp('imei', onlyDigits(e.target.value).slice(0, 15))} />
                  <button type="button" className="btn-outline !px-3" title="Consultar aparelho impedido (ABR Telecom/Anatel)" onClick={() => openExternal('https://www.consultaaparelhoimpedido.com.br/public-web/welcome')}><ExternalLink className="h-4 w-4" /></button>
                </div>
              </Field>
              <Field label="Nº de série" className="col-span-6 md:col-span-2"><input className="input font-mono uppercase" value={os.aparelho.serial} onChange={(e) => setAp('serial', e.target.value.toUpperCase())} /></Field>
              <div className="col-span-6 md:col-span-2">
                <span className="label">Veio com / estado</span>
                <div className="flex flex-wrap gap-1.5" data-veio-com>
                  {VEIO_COM.map((x) => {
                    const on = temMarca(os.aparelho.acessorios, x);
                    return <button key={x} type="button" onClick={() => setAp('acessorios', alternar(os.aparelho.acessorios, x))} className={cx('chip cursor-pointer', on ? 'bg-brand text-brand-fg' : 'bg-surface border border-line hover:border-brand/50')}>{x}</button>;
                  })}
                  {ESTADO_RAPIDO.map((x) => {
                    const on = temMarca(os.aparelho.estado, x);
                    return <button key={x} type="button" onClick={() => setAp('estado', alternar(os.aparelho.estado, x))} className={cx('chip cursor-pointer', on ? 'bg-[#ff9500] text-white' : 'bg-surface border border-line hover:border-[#ff9500]/60')}>{x}</button>;
                  })}
                </div>
              </div>
              <div className="col-span-6">
                <span className="label">Senha de desbloqueio</span>
                <Tabs className="mb-2" value={os.aparelho.senhaTipo} onChange={(v) => setAp('senhaTipo', v)} tabs={[{ id: 'nenhuma', label: 'Sem senha' }, { id: 'pin', label: 'PIN' }, { id: 'texto', label: 'Alfanumérica' }, { id: 'padrao', label: 'Padrão' }]} />
                {os.aparelho.senhaTipo === 'pin' || os.aparelho.senhaTipo === 'texto' ? (
                  <input className="input font-mono max-w-sm" value={os.aparelho.senha} onChange={(e) => setAp('senha', e.target.value)} placeholder="Senha informada pelo cliente" />
                ) : os.aparelho.senhaTipo === 'padrao' ? (
                  <PatternInput value={os.aparelho.padrao} onChange={(v) => setAp('padrao', v)} />
                ) : null}
              </div>
            </div>
          </Card>
          {isNew && (
            <Card icon={Wrench} title="O que vai ser feito" desc="Clique no serviço: a peça do estoque para este modelo já vem com o preço">
              <ServicoRapido modelo={os.aparelho.modelo} itens={os.itens} onAdd={addItem} onUpd={updItem}
                onRemove={(iid) => { setOs((o) => ({ ...o, itens: o.itens.filter((x) => x.id !== iid) })); setDirty(true); }} />
              <div className="grid md:grid-cols-[minmax(0,1fr)_220px] gap-4 mt-4">
                <Field label="Relato do cliente (opcional)"><input className="input" value={os.defeito} onChange={(e) => set('defeito', e.target.value)} placeholder="Ex.: caiu e a tela trincou, touch falhando" /></Field>
                <div>
                  <span className="label">Já pagou (sinal)</span>
                  <div className="flex gap-2">
                    <MoneyInput value={os.sinal} onChange={(v) => set('sinal', v)} />
                    {total > 0 && <button type="button" className={cx('btn-sm shrink-0', os.sinal >= total ? 'btn-tinted' : 'btn-outline')} onClick={() => set('sinal', os.sinal >= total ? 0 : total)} data-pagou-tudo>{os.sinal >= total ? 'Pago ✓' : 'Pagou tudo'}</button>}
                  </div>
                </div>
              </div>
            </Card>
          )}
          </div>
        )}

        {/* --------------------------------------- Checklist --------------------------------------- */}
        {sec.atual === 'checklist' && (
          <Card icon={ClipboardList} title="Checklist de entrada" desc="Teste as funções na frente do cliente — a garantia é gerada a partir daqui" grande
            actions={<div className="flex gap-1.5">
              <button className="btn-ghost btn-sm" disabled={!testavel} onClick={() => set('checklist', Object.fromEntries(settings.os.checklist.map((c) => [c, 'ok'])))}><CheckCheck className="h-3.5 w-3.5" /> Tudo OK</button>
              <button className="btn-ghost btn-sm" onClick={() => set('checklist', Object.fromEntries(settings.os.checklist.map((c) => [c, 'nt'])))}><Minus className="h-3.5 w-3.5" /> Não testado</button>
            </div>}>
            <span className="label">Como o aparelho chegou</span>
            <div className="grid sm:grid-cols-3 gap-2 mb-3" role="radiogroup" aria-label="Como o aparelho chegou">
              {(Object.keys(CONDICOES_ENTRADA) as CondicaoEntrada[]).map((c) => {
                const ativo = condicao === c;
                return (
                  <button key={c} type="button" role="radio" aria-checked={ativo} data-entrada={c} onClick={() => mudarCondicao(c)}
                    className={cx('relative text-left rounded-xl border px-3 py-2.5 transition-colors', ativo ? 'border-transparent text-brand-fg' : 'border-line hover:bg-surface-2')}>
                    {ativo && <motion.span layoutId={`entrada-${os.id}`} transition={SPRING} className="absolute inset-0 rounded-xl bg-brand" />}
                    <span className="relative block text-[13px] font-semibold">{CONDICOES_ENTRADA[c].label}</span>
                    <span className={cx('relative block text-[11.5px] leading-snug', ativo ? '' : 'text-muted')}>{CONDICOES_ENTRADA[c].desc}</span>
                  </button>
                );
              })}
            </div>
            {!testavel && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 mb-3 text-[12.5px] text-amber-800 dark:text-amber-300" data-aviso-entrada>
                <b>A garantia sairá com ressalva:</b> as funções não testadas ficam fora da cobertura — a loja responde apenas pelo serviço executado.
                <input className="input mt-2 !h-9" value={os.entradaObs || ''} onChange={(e) => set('entradaObs', e.target.value)} placeholder="Motivo (opcional): não liga, sem imagem, molhado, sem senha..." aria-label="Motivo de não ter sido testado" />
              </div>
            )}
            <div className="grid xl:grid-cols-[minmax(0,1fr)_250px] 2xl:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
              <div className="grid sm:grid-cols-2 min-[1600px]:grid-cols-3 gap-2">
                {settings.os.checklist.map((item) => {
                  const v = os.checklist[item] || 'nt';
                  return (
                    <div key={item} className={cx('flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-xl border transition-colors', v === 'ok' ? 'border-emerald-500/30 bg-emerald-500/5' : v === 'defeito' ? 'border-rose-500/30 bg-rose-500/5' : 'border-line')}>
                      <span className="flex-1 text-sm truncate">{item}{item === GAVETA && v === 'defeito' && <span className="text-rose-700 dark:text-rose-400"> — veio sem</span>}</span>
                      {(['ok', 'defeito', 'nt'] as ChecklistValor[]).map((opt) => {
                        const sel = v === opt;
                        // a gaveta de chip dá para conferir mesmo com o aparelho desligado
                        const bloqueado = opt === 'ok' && !testavel && item !== GAVETA;
                        return (
                          <button key={opt} type="button" disabled={bloqueado} onClick={() => set('checklist', { ...os.checklist, [item]: opt })}
                            title={item === GAVETA ? (opt === 'ok' ? 'Veio com a gaveta' : opt === 'defeito' ? 'Veio sem a gaveta' : 'Não conferido') : opt === 'ok' ? (bloqueado ? 'Não é possível marcar como funcionando: o aparelho não pôde ser testado' : 'Funcionando') : opt === 'defeito' ? 'Com defeito' : 'Não testado'}
                            className={cx('relative h-7 w-7 rounded-lg grid place-items-center transition-[background-color,color,transform] duration-150 active:scale-90 disabled:opacity-30', sel ? 'text-white' : 'text-muted hover:bg-surface-2')}>
                            {sel && <span className={cx('absolute inset-0 rounded-lg', opt === 'ok' ? 'bg-emerald-600' : opt === 'defeito' ? 'bg-rose-600' : 'bg-zinc-500')} />}
                            <span className="relative">
                              {opt === 'ok' ? <Check className="h-4 w-4" strokeWidth={sel ? 3 : 2} /> : opt === 'defeito' ? <X className="h-4 w-4" strokeWidth={sel ? 3 : 2} /> : <Minus className="h-4 w-4" strokeWidth={sel ? 3 : 2} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              {garantiaCard}
            </div>
          </Card>
        )}

        {/* ------------------------------------ Defeito e laudo ------------------------------------ */}
        {sec.atual === 'defeito' && (
          <Card icon={Wrench} title="Defeito e laudo técnico" desc="O que o cliente relatou e o diagnóstico da bancada" grande actions={<DiagnosticoIA os={os} onLaudo={(t) => set('laudo', t)} onItem={addItem} />}>
            <Field label="Defeito relatado pelo cliente">
              <textarea className="input" rows={4} value={os.defeito} onChange={(e) => set('defeito', e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {DEFEITOS_RAPIDOS.map((d) => (
                <button key={d} type="button" onClick={() => set('defeito', os.defeito ? `${os.defeito}${/[.\n]$/.test(os.defeito) ? ' ' : '. '}${d}` : d)} className="chip border border-line bg-surface hover:border-brand hover:text-brand-ink">+ {d}</button>
              ))}
            </div>
            <div className="mt-6">
              <div className="flex items-center justify-between mb-1.5">
                <span className="label !mb-0">Laudo técnico / diagnóstico</span>
                <div className="flex items-center gap-1">
                  <GerarTextoIA label="Redigir laudo" onTexto={(t) => set('laudo', t)} montar={() => (os.laudo.trim() || os.defeito.trim() ? {
                    system: 'Você redige laudos técnicos de assistência de celulares: claros, objetivos, profissionais, em português do Brasil, sem inventar testes que não foram feitos. Responda apenas com o texto do laudo, sem títulos.',
                    prompt: `Aparelho: ${os.aparelho.marca} ${os.aparelho.modelo}\nDefeito relatado: ${os.defeito}\nAnotações do técnico: ${os.laudo || '(nenhuma)'}\nServiços/peças: ${os.itens.map((i) => i.descricao).join(', ') || '(nenhum)'}\n\nReescreva como laudo técnico para o cliente (até 6 linhas).`,
                  } : (toast.error('Descreva o defeito ou escreva anotações no laudo primeiro.'), null))} />
                  <button type="button" className="btn-ghost btn-sm text-brand-ink" onClick={() => setKbOpen(true)}><BookOpen className="h-3.5 w-3.5" /> Base de diagnóstico</button>
                </div>
              </div>
              <textarea className="input" rows={6} value={os.laudo} onChange={(e) => set('laudo', e.target.value)} placeholder="Descreva o diagnóstico, causa provável e o serviço necessário" />
            </div>
            <Field label="Observações internas (não aparecem para o cliente)" className="mt-5">
              <textarea className="input" rows={3} value={os.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
            </Field>
          </Card>
        )}

        {/* ----------------------------------- Serviços e peças ----------------------------------- */}
        {sec.atual === 'servicos' && (
          <Card icon={PackageCheck} title="Serviços e peças" desc="As peças saem do estoque quando a OS fica pronta; a que faltar vai sozinha para a lista de pedidos" grande>
            <div className="grid md:grid-cols-[1fr_auto_auto] gap-2 mb-4">
              <ProdutoSearch categorias={['peca', 'acessorio']} placeholder="Adicionar peça do estoque (nome, SKU ou código)..." onPick={(p) => addItem({ tipo: 'peca', produtoId: p.id, descricao: p.nome, preco: p.preco || Math.round(p.custo * 2.5), custo: p.custo, qualidade: p.qualidade })} />
              <button type="button" className="btn-outline !h-12" onClick={() => addItem({ tipo: 'peca', descricao: '' })} title="Peça que não está cadastrada no estoque: entra na lista de pedidos" data-peca-sem-estoque><Plus className="h-4 w-4" /> Peça que não tenho</button>
              <button type="button" className="btn-outline !h-12" onClick={() => addItem({ tipo: 'servico', descricao: 'Mão de obra' })}><Plus className="h-4 w-4" /> Serviço / mão de obra</button>
            </div>
            {os.itens.length > 0 ? (
              <div className="rounded-xl border border-line overflow-x-auto">
                <datalist id="os-qualidades">{QUALIDADES_PECA.map((q) => <option key={q} value={q} />)}</datalist>
                <table className="table">
                  <thead><tr><th>Descrição</th><th className="w-20">Qtd</th><th className="w-36">Valor unit.</th>{gestor && <th className="w-32">Custo</th>}<th className="w-28 text-right">Total</th><th className="w-10" /></tr></thead>
                  <tbody>
                    {os.itens.map((i) => (
                      <tr key={i.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className={cx('chip !px-2', i.tipo === 'peca' ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400' : 'bg-violet-500/10 text-violet-700 dark:text-violet-400')}>{i.tipo === 'peca' ? 'Peça' : 'Serviço'}</span>
                            <input className="input !h-9" value={i.descricao} onChange={(e) => updItem(i.id, { descricao: e.target.value })} aria-label="Descrição do item" placeholder={i.tipo === 'peca' && !i.produtoId ? 'Qual peça? Ex.: Tela Galaxy A32 Incell' : undefined} autoFocus={i.tipo === 'peca' && !i.produtoId && !i.descricao} />
                            {i.tipo === 'peca' && <input className="input !h-9 !w-28 shrink-0" list="os-qualidades" value={i.qualidade || ''} onChange={(e) => updItem(i.id, { qualidade: e.target.value })} placeholder="Qualidade" title="Qualidade da peça (OLED, Incell, Diamond…)" aria-label="Qualidade da peça" data-qualidade-item />}
                          </div>
                          {i.tipo === 'peca' && <SituacaoPeca osId={os.id} item={i} />}
                        </td>
                        <td><input className="input !h-9 text-center min-w-[64px]" type="number" min={1} value={i.qtd} onChange={(e) => updItem(i.id, { qtd: Math.max(1, Number(e.target.value)) })} /></td>
                        <td><MoneyInput className="min-w-[120px]" value={i.preco} onChange={(v) => updItem(i.id, { preco: v })} /></td>
                        {gestor && <td><MoneyInput className="min-w-[110px]" value={i.custo} onChange={(v) => updItem(i.id, { custo: v })} /></td>}
                        <td className="text-right font-semibold tabular-nums">{money(i.qtd * i.preco)}</td>
                        <td><button className="btn-icon btn-ghost !h-8 !w-8 text-rose-500" title="Remover item" onClick={() => { setOs((o) => ({ ...o, itens: o.itens.filter((x) => x.id !== i.id) })); setDirty(true); }}><Trash2 className="h-4 w-4" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted text-center py-10 border-2 border-dashed border-line rounded-xl">Nenhum serviço ou peça adicionado. O orçamento pode ser feito após a análise.</p>
            )}
            <div className="flex flex-wrap justify-end items-end gap-6 mt-5">
              {gestor && os.itens.length > 0 && <div className="text-sm text-muted mr-auto">Lucro estimado: <b className="text-emerald-700 dark:text-emerald-400">{money(total - custoOS(os))}</b></div>}
              {isNew && <div className="w-44"><span className="label">Sinal / adiantamento</span><MoneyInput value={os.sinal} onChange={(v) => set('sinal', v)} /></div>}
              <div className="w-40"><span className="label">Desconto</span><MoneyInput value={os.desconto} onChange={(v) => set('desconto', v)} /></div>
              <div className="text-right">
                <div className="text-xs text-muted">Subtotal {money(totalItensOS(os))}</div>
                <div className="text-3xl font-extrabold tabular-nums">{money(total)}</div>
              </div>
            </div>
          </Card>
        )}

        {/* ------------------------------------ Concluir (nova OS) ------------------------------------ */}
        {sec.atual === 'concluir' && (
          <div className="grid xl:grid-cols-[minmax(0,1fr)_260px] 2xl:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
            <Card icon={Flag} title="Revisar e abrir a OS" desc="Confira os dados, defina o prazo e abra — em seguida você escolhe o que imprimir" grande>
              <div className="grid md:grid-cols-2 gap-3 mb-5">
                {([
                  ['cliente', 'Cliente', nomeCliente?.nome || (cliNovo.nome.trim() ? `${cliNovo.nome.trim()} (novo)` : undefined), temCliente],
                  ['aparelho', 'Aparelho', `${os.aparelho.marca} ${os.aparelho.modelo}`.trim(), !!os.aparelho.modelo.trim()],
                  ['checklist', 'Entrada', `${CONDICOES_ENTRADA[condicao].curto} · ${resumo.defeito.length} com defeito`, true],
                  ['aparelho', 'Serviço', os.itens.map((i) => i.descricao).filter(Boolean).join(', ') || os.defeito || 'Orçamento após análise', true],
                  ['aparelho', 'Valor', os.itens.length ? `${money(total)}${os.sinal ? ` · pago ${money(os.sinal)}` : ''}` : 'A definir', true],
                ] as [SecaoOS, string, string | undefined, boolean][]).map(([alvo, rot, val, ok]) => (
                  <button key={rot} type="button" onClick={() => sec.ir(alvo)} className={cx('text-left rounded-xl border p-3 transition-colors', ok ? 'border-line hover:border-brand/50' : 'border-[#ff9500]/50 bg-[#ff9500]/[0.06]')}>
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                      {ok ? <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={3} /> : <span className="h-2 w-2 rounded-full bg-[#ff9500]" />}{rot}
                    </div>
                    <div className="text-[13.5px] mt-0.5 line-clamp-2">{val || (ok ? '—' : 'Falta preencher')}</div>
                  </button>
                ))}
              </div>
              {prazoCampos()}
            </Card>
            {garantiaCard}
          </div>
        )}
      </AbasLaterais>

      {/* Barra inferior: voltar / próxima seção / abrir OS */}
      <div className="fixed bottom-0 right-0 left-0 z-20 pointer-events-none">
        <div className="max-w-[1600px] mx-auto px-6 lg:px-9 pb-4 flex justify-end">
          <div className="pointer-events-auto glass border border-black/[0.07] dark:border-white/10 shadow-pop rounded-2xl p-2 flex items-center gap-2" data-barra-secoes>
            {sec.anterior && <button className="btn-ghost" onClick={() => sec.ir(sec.anterior!)}><ArrowLeft className="h-4 w-4" /> {rotulo(sec.anterior)}</button>}
            {sec.proxima && <button className={isNew && sec.proxima === 'concluir' ? 'btn-outline' : 'btn-primary'} onClick={() => sec.ir(sec.proxima!)}>Próximo: {rotulo(sec.proxima)} <ArrowRight className="h-4 w-4" /></button>}
            {isNew && <button className={sec.atual === 'concluir' || sec.proxima === 'concluir' ? 'btn-primary' : 'btn-outline'} onClick={() => salvar()}><Save className="h-4 w-4" /> Abrir OS e imprimir</button>}
          </div>
        </div>
      </div>

      {kbOpen && <KBModal onClose={() => setKbOpen(false)} onPick={(e) => { set('laudo', `${os.laudo ? os.laudo + '\n' : ''}${e.titulo}. Causas prováveis: ${e.causas.slice(0, 3).join('; ')}.`); setKbOpen(false); }} />}
      {!isNew && <ImpressoesOS os={os} open={impOpen} onClose={() => setImpOpen(false)} />}
      {pagOpen && <PagamentoModal open onClose={() => setPagOpen(false)} total={Math.max(0, total - pago)} titulo={`Receber OS ${padNum(os.numero)}`} onConfirm={(p) => concluirEntrega(p)} />}
    </div>
  );
}

function Card({ icon: Icon, title, desc, children, actions, grande }: { icon: typeof User; title: string; desc?: string; children: ReactNode; actions?: ReactNode; grande?: boolean }) {
  return (
    <div className={cx('card', grande && 'min-h-[calc(100vh-300px)]')}>
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-line">
        <div className="h-8 w-8 rounded-lg bg-brand/10 text-brand-ink grid place-items-center"><Icon className="h-4 w-4" /></div>
        <div className="flex-1"><h3 className="font-bold text-[15px]">{title}</h3>{desc && <p className="text-xs text-muted">{desc}</p>}</div>
        {actions}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export function KBModal({ onClose, onPick }: { onClose: () => void; onPick: (e: KBEntry) => void }) {
  const custom = useStore((s) => s.kbCustom);
  const [q, setQ] = useState('');
  const all = [...custom, ...KB_BASE];
  const res = all.filter((e) => matches(q, e.codigo, e.titulo, e.descricao, e.causas.join(' '), e.tags.join(' '))).slice(0, 40);
  return (
    <Modal open onClose={onClose} title="Base de diagnóstico" subtitle="Clique para inserir no laudo" icon={BookOpen} size="lg">
      <SearchBox autoFocus value={q} onChange={setQ} placeholder="Ex.: 4013, não carrega, Face ID, bootloop..." />
      <div className="mt-4 space-y-2">
        {res.map((e) => (
          <button key={e.id} onClick={() => onPick(e)} className="w-full text-left p-3 rounded-xl border border-line hover:border-brand hover:bg-brand/5 transition">
            <div className="flex items-center gap-2"><span className="chip bg-brand/10 text-brand-ink">{e.codigo}</span><b className="text-sm">{e.titulo}</b></div>
            <p className="text-xs text-muted mt-1">{e.causas.join(' • ')}</p>
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Onde está a peça desta OS: no estoque, já baixada, na lista de pedidos ou já pedida ao fornecedor. */
function SituacaoPeca({ osId, item }: { osId: string; item: ItemOS }) {
  const nav = useNavigate();
  const produto = useStore((s) => (item.produtoId ? s.produtos.find((p) => p.id === item.produtoId) : undefined));
  const pedido = useStore((s) => s.pedidos.find((p) => p.osId === osId && p.itemId === item.id && p.status !== 'recebido'));
  const salva = useStore((s) => s.ordens.some((o) => o.id === osId && o.itens.some((x) => x.id === item.id)));
  const [txt, cor] = (item.baixado ?? 0) > 0
    ? ['Saiu do estoque', 'text-muted']
    : pedido?.status === 'pedido'
      ? [`Pedido ao fornecedor — chega e entra no estoque`, 'text-sky-700 dark:text-sky-300']
      : pedido
        ? [`Falta ${pedido.qtd} — está na lista de pedidos`, 'text-[#8a3a00] dark:text-[#ff9f0a]']
        : produto
          ? [`No estoque: ${produto.estoque} (sai quando a OS ficar pronta)`, 'text-emerald-700 dark:text-emerald-400']
          : [salva ? 'Peça não cadastrada' : 'Ao salvar, vai para a lista de pedidos', 'text-[#8a3a00] dark:text-[#ff9f0a]'];
  return (
    <div className={cx('text-[11.5px] mt-1 flex items-center gap-2', cor)} data-situacao-peca>
      <span>{txt}</span>
      {pedido && <button type="button" className="underline underline-offset-2" onClick={() => nav('/estoque?s=pedidos')}>ver lista</button>}
    </div>
  );
}
