import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BadgeCheck, Building2, CheckCircle2, ChevronDown, Circle, FileCheck2, FileText, FolderOpen, KeyRound, Landmark, Loader2, Plus, Rocket, Search, ShieldCheck, Sparkles, Store, Trash2, Wrench,
} from 'lucide-react';
import { useStore, useUsuario } from '../../lib/store';
import { maskCPFCNPJ } from '../../lib/format';
import { fiscalApi, usuarioAcao, type Ambiente, type DadosCnpj, type EmpresaFiscal, type EstadoFiscal, type PerfilFiscal, useEstadoFiscal } from '../../lib/fiscal';
import { Field, Section, SubAbas, Toggle, confirmDialog, cx, toast, useSecoes } from '../ui';
import { EmitirTeste } from './EmitirTeste';

const QUEM: Record<string, string> = { loja: 'Você, aqui no app', contador: 'Seu contador', portal: 'Portal oficial (SEFAZ/prefeitura)', provedor: 'Painel do emissor (Focus NFe)' };
const REGIMES: [EmpresaFiscal['regime'], string][] = [['', 'Escolha…'], ['mei', 'MEI'], ['simples', 'Simples Nacional'], ['simples_excesso', 'Simples Nacional — excesso de sublimite'], ['normal', 'Regime normal (Lucro Presumido/Real)']];
const OPERACOES: [PerfilFiscal['operacao'], string, string][] = [
  ['venda', 'Venda de mercadoria', 'Aparelhos, acessórios e peças vendidos no balcão'],
  ['pecas_os', 'Peças usadas no conserto', 'Peças que saem na nota junto com o serviço (se diferente da venda)'],
  ['compra_usado_pf', 'Compra de usado de pessoa física', 'Nota de entrada do aparelho comprado de cliente'],
  ['devolucao_venda', 'Devolução de venda', 'Cliente devolveu mercadoria de uma venda com nota'],
];

/** Aba "Notas fiscais" das Configurações: cadastro guiado, lista do que falta, teste e liberação. */
export function ConfigFiscal() {
  const api = fiscalApi();
  const usuario = useUsuario();
  const u = usuarioAcao(usuario);
  const { estado, setEstado, carregando, erro, recarregar } = useEstadoFiscal();

  if (!api)
    return (
      <Section title="Notas fiscais" icon={FileText} desc="Emissão de NFC-e, NF-e e NFS-e">
        <p className="text-sm" data-fiscal-indisponivel>
          A emissão de notas fiscais funciona no <b>aplicativo instalado</b> no computador da loja (ele guarda as credenciais com segurança e conversa com o emissor). Nesta versão no navegador
          a configuração fica indisponível.
        </p>
      </Section>
    );
  if (erro) return <AvisoArquivoFiscal erro={erro} onRestaurado={recarregar} />;
  if (carregando || !estado) return <div className="card p-8 grid place-items-center"><Loader2 className="h-5 w-5 animate-spin text-muted" /></div>;
  if (!estado.atual) return <PrimeiraEmpresa u={u} onPronto={setEstado} />;
  return <Painel estado={estado} setEstado={setEstado} u={u} />;
}

type U = ReturnType<typeof usuarioAcao>;

/** O banco das notas não abriu (arquivo danificado, disco cheio…): explica e oferece voltar para a cópia automática. */
export function AvisoArquivoFiscal({ erro, onRestaurado }: { erro: { mensagem: string; codigo: string }; onRestaurado: () => void }) {
  const u = usuarioAcao(useUsuario());
  const [busy, setBusy] = useState(false);
  return (
    <div className="card p-6 border border-[#ff9500]/40" role="alert" data-fiscal-erro>
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-xl grid place-items-center bg-[#ff9500]/15 text-[#8a3a00] dark:text-[#ff9f0a] shrink-0"><FileText className="h-5 w-5" /></div>
        <div className="flex-1">
          <b className="text-[15px]">Não foi possível abrir as notas fiscais</b>
          <p className="text-[13.5px] text-muted mt-1">{erro.mensagem}</p>
          {erro.codigo === 'arquivo_danificado' && (u.role === 'admin' || u.role === 'gerente') && (
            <button className="btn-primary mt-3" disabled={busy} data-restaurar-copia onClick={async () => {
              setBusy(true);
              const r = await fiscalApi()!.restaurarCopia(u);
              setBusy(false);
              if (!r.ok) return toast.error(r.erro);
              toast.success(`Notas fiscais restauradas da cópia de ${r.dados.data.split('-').reverse().join('/')}. Consulte as notas emitidas depois dessa data.`);
              onRestaurado();
            }}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Restaurar a cópia automática</button>
          )}
        </div>
      </div>
    </div>
  );
}

async function chamar<T>(p: Promise<{ ok: true; dados: T } | { ok: false; erro: string }>, ok?: string): Promise<T | null> {
  const r = await p;
  if (!r.ok) {
    toast.error(r.erro);
    return null;
  }
  if (ok) toast.success(ok);
  return r.dados;
}

/* ------------------------------------------------------------ primeiro acesso */

/** Cria a empresa pelo CNPJ e já preenche com os dados públicos (Receita Federal). */
async function criarEPreencher(cnpj: string, u: U): Promise<EstadoFiscal | null> {
  const api = fiscalApi()!;
  const est = await chamar(api.criarEmpresa(cnpj, u));
  if (!est?.atual) return est;
  const d = await api.consultarCnpj(cnpj);
  if (!d.ok) {
    // mostra o motivo real (CNPJ não encontrado, sem internet…) e deixa preencher à mão
    toast.info(`${d.erro} Você pode preencher os dados à mão.`);
    return est;
  }
  const r = await api.salvarEmpresa(est.atual.empresa.id, alteracoesDaConsulta(d.dados), u);
  toast.success(r.ok ? `Dados da Receita preenchidos (situação: ${d.dados.situacao}). Confira e complete.` : 'Empresa criada.');
  return r.ok ? r.dados : est;
}

function PrimeiraEmpresa({ u, onPronto }: { u: U; onPronto: (e: EstadoFiscal) => void }) {
  const [cnpj, setCnpj] = useState('');
  const [busy, setBusy] = useState(false);
  const comecar = async () => {
    setBusy(true);
    const est = await criarEPreencher(cnpj, u);
    if (est) onPronto(est);
    setBusy(false);
  };
  return (
    <div className="space-y-5">
      <Section title="Vamos configurar as notas fiscais" icon={Rocket} desc="Leva poucos minutos — o app explica cada passo">
        <div className="grid md:grid-cols-[1fr_auto] gap-3 items-end max-w-xl">
          <Field label="CNPJ da loja" hint="Os dados públicos (razão social, endereço, regime) vêm da Receita Federal automaticamente.">
            <input className="input" data-fiscal-cnpj inputMode="numeric" value={cnpj} onChange={(e) => setCnpj(maskCPFCNPJ(e.target.value))} placeholder="00.000.000/0000-00" onKeyDown={(e) => e.key === 'Enter' && comecar()} />
          </Field>
          <button className="btn-primary" disabled={busy || cnpj.replace(/\D/g, '').length !== 14} onClick={comecar} data-fiscal-comecar>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Começar
          </button>
        </div>
        <ComoFunciona />
      </Section>
    </div>
  );
}

function ComoFunciona() {
  return (
    <div className="mt-5 grid md:grid-cols-3 gap-3 text-[13px]">
      {[
        [Building2, '1. Dados da empresa', 'CNPJ, inscrições e endereço. O assistente de IA também preenche a partir de foto ou PDF do cartão CNPJ.'],
        [KeyRound, '2. Emissor e certificado', 'Conta no emissor (Focus NFe), certificado digital A1 e, para NFC-e, o código CSC da SEFAZ.'],
        [ShieldCheck, '3. Contador e teste', 'O contador confirma a tributação; você emite uma nota de teste sem valor fiscal e libera.'],
      ].map(([I, t, d]) => {
        const Icone = I as typeof Building2;
        return (
          <div key={t as string} className="rounded-xl border border-line p-3">
            <Icone className="h-4 w-4 text-brand-ink" />
            <b className="block mt-1.5">{t as string}</b>
            <span className="text-muted">{d as string}</span>
          </div>
        );
      })}
    </div>
  );
}

export function alteracoesDaConsulta(d: DadosCnpj): Partial<EmpresaFiscal> {
  const ie = d.inscricoesEstaduais.find((x) => x.ativa && x.uf === d.endereco.uf) || d.inscricoesEstaduais[0];
  return {
    razaoSocial: d.razaoSocial,
    nomeFantasia: d.nomeFantasia,
    endereco: d.endereco,
    telefone: d.telefone,
    email: d.email,
    cnae: d.cnae,
    ...(d.regimeSugerido ? { regime: d.regimeSugerido } : {}),
    ...(ie ? { inscricaoEstadual: ie.numero } : {}),
    consultaCnpj: { em: new Date().toISOString(), fonte: d.fonte, situacao: d.situacao, simples: d.simples, mei: d.mei },
  };
}

/**
 * Os documentos impressos (OS, recibo, termo de compra) usam os dados da loja: quando a razão social, o CNPJ,
 * a IE ou o endereço da loja estão vazios, preenche com os do cadastro fiscal (nunca sobrescreve o que a loja digitou).
 */
function sincronizarLoja(e: EmpresaFiscal) {
  const { settings, setSettings } = useStore.getState();
  const l = settings.loja;
  const end = e.endereco;
  const novo = {
    razaoSocial: l.razaoSocial || e.razaoSocial,
    cnpj: l.cnpj || (e.cnpj ? maskCPFCNPJ(e.cnpj) : ''),
    ie: l.ie || (/^\d+$/.test(e.inscricaoEstadual) ? e.inscricaoEstadual : ''),
    endereco: l.endereco || [end.logradouro, end.numero, end.complemento, end.bairro].filter(Boolean).join(', '),
    cidade: l.cidade || end.municipio,
    uf: l.uf || end.uf,
    cep: l.cep || end.cep,
  };
  if (Object.entries(novo).some(([k, v]) => v !== (l as unknown as Record<string, string>)[k])) setSettings((s) => ({ ...s, loja: { ...s.loja, ...novo } }));
}

/* ------------------------------------------------------------ painel completo */

function Painel({ estado, setEstado, u }: { estado: EstadoFiscal; setEstado: (e: EstadoFiscal) => void; u: U }) {
  const api = fiscalApi()!;
  const atual = estado.atual!;
  const e = atual.empresa;
  const salvar = async (alt: Partial<EmpresaFiscal>, msg = 'Salvo.') => {
    const r = await chamar(api.salvarEmpresa(e.id, alt, u), msg);
    if (r) setEstado(r);
    return !!r;
  };
  const pendentesHomolog = atual.prontidao.filter((i) => !i.ok && i.bloqueia.includes('homologacao'));
  const prontoProducao = !!e.producaoLiberada;
  useEffect(() => sincronizarLoja(e), [e]);

  // o cadastro fiscal é dividido em partes (subabas); cada item de "O que falta" leva à parte onde se resolve
  const sub = useSecoes<ParteFiscal>(PARTES.map((p) => p.id), 'situacao', { param: 'sub' });
  const itensDa = (parte: ParteFiscal) => atual.prontidao.filter((i) => parteDo(i.id) === parte);
  const faltam = (parte: ParteFiscal) => itensDa(parte).filter((i) => !i.ok).length;

  return (
    <div className="space-y-5" data-fiscal-painel>
      <Resumo estado={estado} setEstado={setEstado} u={u} pendentes={pendentesHomolog.length} />
      {/* as partes ficam montadas (só a aberta aparece): o que foi digitado e ainda não salvo não se perde ao
          olhar outra subaba; trocar de empresa (key) monta tudo de novo */}
      <SubAbas key={e.id} atual={sub.atual} onChange={sub.ir} direcao={sub.direcao} manter
        abas={PARTES.map((p) => ({ id: p.id, label: p.label, icon: p.icon, count: p.id === 'situacao' || p.id === 'avancado' ? undefined : faltam(p.id) || undefined }))}>
        {sub.atual === 'situacao' && <Prontidao itens={atual.prontidao} onResolver={(id) => sub.ir(parteDo(id))} />}
        <div hidden={sub.atual !== 'empresa'} className="space-y-5">
          {sub.atual === 'empresa' && <ProntidaoDaParte itens={itensDa('empresa')} />}
          <DadosEmpresa e={e} salvar={salvar} />
        </div>
        <div hidden={sub.atual !== 'notas'} className="space-y-5">
          {sub.atual === 'notas' && <ProntidaoDaParte itens={itensDa('notas')} />}
          <TiposNota e={e} salvar={salvar} />
        </div>
        <div hidden={sub.atual !== 'emissor'} className="space-y-5">
          {sub.atual === 'emissor' && <ProntidaoDaParte itens={itensDa('emissor')} />}
          <AcessoEmissor e={e} u={u} setEstado={setEstado} />
          <Certificado e={e} u={u} setEstado={setEstado} />
        </div>
        <div hidden={sub.atual !== 'tributacao'} className="space-y-5">
          {sub.atual === 'tributacao' && <ProntidaoDaParte itens={itensDa('tributacao')} />}
          {e.nfse.habilitado && <ServicoNFSe e={e} salvar={salvar} />}
          <Perfis e={e} problemas={atual.perfisComProblema} salvar={salvar} />
        </div>
        <div hidden={sub.atual !== 'teste'} className="space-y-5">
          {sub.atual === 'teste' && <ProntidaoDaParte itens={itensDa('teste')} />}
          <Section title="Nota de teste (homologação)" icon={FileCheck2} desc="Sem valor fiscal — prova que tudo está certo antes de emitir de verdade">
            {pendentesHomolog.length ? (
              <p className="text-sm text-muted">Complete antes os itens marcados para o teste ({pendentesHomolog.map((p) => p.titulo).join('; ')}).</p>
            ) : (
              <EmitirTeste empresa={e} onFeito={async () => { const r = await api.estado(); if (r.ok) setEstado(r.dados); }} />
            )}
          </Section>
          <Producao e={e} falta={atual.faltaParaProducao} u={u} setEstado={setEstado} pronto={prontoProducao} />
        </div>
        {sub.atual === 'avancado' && (
          <>
            <Revenda e={e} temToken={estado.revenda} u={u} setEstado={setEstado} />
            <Auditoria empresaId={e.id} />
          </>
        )}
      </SubAbas>
    </div>
  );
}

type ParteFiscal = 'situacao' | 'empresa' | 'notas' | 'emissor' | 'tributacao' | 'teste' | 'avancado';
const PARTES: { id: ParteFiscal; label: string; icon: typeof Building2 }[] = [
  { id: 'situacao', label: 'O que falta', icon: CheckCircle2 },
  { id: 'empresa', label: 'Empresa', icon: Building2 },
  { id: 'notas', label: 'Quais notas', icon: FileText },
  { id: 'emissor', label: 'Emissor e certificado', icon: KeyRound },
  { id: 'tributacao', label: 'Tributação', icon: Landmark },
  { id: 'teste', label: 'Teste e produção', icon: Rocket },
  { id: 'avancado', label: 'Avançado', icon: Wrench },
];
/** Em que parte do cadastro cada item de "O que falta" se resolve. */
const parteDo = (id: string): ParteFiscal =>
  ['cnpj', 'cadastro', 'empresa', 'ie', 'im'].includes(id) ? 'empresa' : id === 'modelos' ? 'notas' : id.startsWith('cred-') || id === 'certificado' || id === 'csc' ? 'emissor' : id === 'servico' || id === 'perfis' ? 'tributacao' : 'teste';

/** Situação dos itens desta parte do cadastro (o que já está certo e o que falta). */
function ProntidaoDaParte({ itens }: { itens: { id: string; titulo: string; ok: boolean; detalhe?: string }[] }) {
  if (!itens.length) return null;
  return (
    <div className="card px-4 py-3 flex flex-wrap items-center gap-2" data-prontidao-parte>
      {itens.map((i) => (
        <span key={i.id} className={cx('chip !py-1', i.ok ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-[#ff9500]/15 text-[#8a3a00] dark:text-[#ff9f0a]')} data-prontidao={i.id} data-ok={i.ok} title={i.detalhe || undefined}>
          {i.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}{i.titulo}
        </span>
      ))}
    </div>
  );
}

function Resumo({ estado, setEstado, u, pendentes }: { estado: EstadoFiscal; setEstado: (e: EstadoFiscal) => void; u: U; pendentes: number }) {
  const api = fiscalApi()!;
  const e = estado.atual!.empresa;
  const [nova, setNova] = useState('');
  const [adicionando, setAdicionando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const producao = e.ambiente === 'producao';
  return (
    <div className="card p-5 flex flex-wrap items-center gap-4">
      <div className={cx('h-12 w-12 rounded-2xl grid place-items-center', producao ? 'bg-[#34c759]/15 text-[#1f7a37] dark:text-[#30d158]' : 'bg-[#ff9500]/15 text-[#a14300] dark:text-[#ff9f0a]')}>
        {producao ? <BadgeCheck className="h-6 w-6" /> : <FileCheck2 className="h-6 w-6" />}
      </div>
      <div className="flex-1 min-w-[220px]">
        <div className="font-semibold text-[16px]">{e.nomeFantasia || e.razaoSocial || maskCPFCNPJ(e.cnpj)}</div>
        <div className="text-[13px] text-muted" data-fiscal-ambiente={e.ambiente}>
          {producao ? 'Emitindo notas com valor fiscal (produção).' : pendentes ? `Modo de teste (homologação) — faltam ${pendentes} passo(s) para testar.` : 'Modo de teste (homologação): notas sem valor fiscal.'}
        </div>
      </div>
      {estado.empresas.length > 1 && (
        <select className="input w-auto" aria-label="Empresa" value={estado.empresaAtiva} onChange={async (ev) => { const r = await chamar(api.selecionarEmpresa(ev.target.value)); if (r) setEstado(r); }}>
          {estado.empresas.map((x) => <option key={x.id} value={x.id}>{/^\d{14}$/.test(x.nome) ? maskCPFCNPJ(x.nome) : x.nome}</option>)}
        </select>
      )}
      {adicionando ? (
        <div className="flex gap-2">
          <input className="input w-[200px]" placeholder="CNPJ da outra empresa" value={nova} onChange={(ev) => setNova(maskCPFCNPJ(ev.target.value))} />
          <button className="btn-primary btn-sm" disabled={ocupado} onClick={async () => { setOcupado(true); const r = await criarEPreencher(nova, u); setOcupado(false); if (r) { setEstado(r); setAdicionando(false); setNova(''); } }}>{ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Adicionar</button>
        </div>
      ) : (
        <button className="btn-outline btn-sm" onClick={() => setAdicionando(true)}><Plus className="h-3.5 w-3.5" /> Outra empresa</button>
      )}
      <button className="btn-ghost btn-sm" onClick={() => api.pastaArquivos(e.id)}><FolderOpen className="h-3.5 w-3.5" /> XML e PDFs</button>
    </div>
  );
}

function Prontidao({ itens, onResolver }: { itens: EstadoFiscal['atual'] extends infer A ? (A extends { prontidao: infer P } ? P : never) : never; onResolver?: (id: string) => void }) {
  const feitos = itens.filter((i) => i.ok);
  const faltam = itens.filter((i) => !i.ok);
  const linha = (i: (typeof itens)[number]) => (
    <li key={i.id} className="flex items-start gap-3 py-2" data-prontidao={i.id} data-ok={i.ok}>
      {i.ok ? <CheckCircle2 className="h-[18px] w-[18px] mt-0.5 text-[#248a3d] dark:text-[#30d158] shrink-0" /> : <Circle className="h-[18px] w-[18px] mt-0.5 text-muted shrink-0" />}
      <div className="flex-1 min-w-0">
        <div className={cx('text-[13.5px] font-medium', i.ok && 'text-muted')}>{i.titulo}</div>
        {i.detalhe && <div className="text-[12.5px] text-muted">{i.detalhe}</div>}
      </div>
      {!i.ok && <span className="chip text-[11px] shrink-0">{QUEM[i.quem]}</span>}
      {!i.ok && onResolver && <button type="button" className="btn-ghost btn-sm shrink-0 text-brand-ink" onClick={() => onResolver(i.id)} data-resolver={i.id}>Resolver</button>}
    </li>
  );
  return (
    <Section title={faltam.length ? 'O que falta' : 'Tudo pronto'} icon={CheckCircle2} desc={`${feitos.length} de ${itens.length} prontos — a emissão só libera quando tudo que é obrigatório estiver certo`}>
      <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/10 overflow-hidden mb-4">
        <div className="h-full bg-[#34c759] rounded-full transition-[width] duration-500" style={{ width: `${(feitos.length / itens.length) * 100}%` }} />
      </div>
      {/* o que falta primeiro; o que já está pronto fica recolhido (a lista rola dentro do quadro) */}
      <div className="max-h-[max(260px,calc(100vh-27rem))] overflow-y-auto -mx-1 px-1">
      <ul className="divide-y divide-line/70">{faltam.map(linha)}</ul>
      {!!feitos.length && (
        <details className="mt-1 group" open={!faltam.length}>
          <summary className="cursor-pointer text-[13px] text-muted py-2 list-none flex items-center gap-1.5">
            <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" /> {feitos.length} {feitos.length === 1 ? 'item pronto' : 'itens prontos'}
          </summary>
          <ul className="divide-y divide-line/70">{feitos.map(linha)}</ul>
        </details>
      )}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------ dados da empresa */

function DadosEmpresa({ e, salvar }: { e: EmpresaFiscal; salvar: (a: Partial<EmpresaFiscal>, m?: string) => Promise<boolean> }) {
  const api = fiscalApi()!;
  const [f, setF] = useState(e);
  const [buscando, setBuscando] = useState(false);
  const [ies, setIes] = useState<DadosCnpj['inscricoesEstaduais']>([]);
  const dados = (x: EmpresaFiscal) => JSON.stringify([x.razaoSocial, x.nomeFantasia, x.inscricaoEstadual, x.inscricaoMunicipal, x.regime, x.endereco, x.telefone, x.email]);
  const salvos = dados(e);
  // recarrega o formulário só quando ESTES dados mudam (salvar outra parte, como os tipos de nota, não apaga o que
  // foi digitado aqui)
  // (e depois de salvar esta parte: mostra o que foi gravado, já normalizado — ex.: IE sem pontos)
  const [gravou, setGravou] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setF(e), [salvos, e.id, gravou]);
  const end = f.endereco;
  const setEnd = (k: keyof typeof end, v: string) => setF({ ...f, endereco: { ...end, [k]: v } });
  const mudou = dados(f) !== salvos;

  const buscar = async () => {
    setBuscando(true);
    const d = await chamar(api.consultarCnpj(e.cnpj));
    setBuscando(false);
    if (!d) return;
    setIes(d.inscricoesEstaduais);
    await salvar(alteracoesDaConsulta(d), `Dados da Receita atualizados (situação: ${d.situacao}).`);
  };
  const cepEmBusca = useRef('');
  const buscarCep = async () => {
    // o campo perde o foco ao clicar na lupa: evita buscar (e avisar) duas vezes o mesmo CEP
    if (cepEmBusca.current === end.cep) return;
    cepEmBusca.current = end.cep;
    const r = await chamar(api.consultarCep(end.cep));
    cepEmBusca.current = '';
    if (r) setF({ ...f, endereco: { ...end, ...r, numero: end.numero, complemento: end.complemento || r.complemento } });
  };

  return (
    <Section title="Dados da empresa" icon={Building2} desc="Saem em todas as notas — confira com o cartão CNPJ" actions={<button className="btn-outline btn-sm" onClick={buscar} disabled={buscando} data-fiscal-buscar-cnpj>{buscando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />} Buscar dados do CNPJ</button>}>
      {e.consultaCnpj && (
        <p className="text-[12.5px] text-muted mb-3">
          Receita Federal: situação <b className="text-ink">{e.consultaCnpj.situacao}</b>
          {e.consultaCnpj.mei ? ' · MEI' : e.consultaCnpj.simples ? ' · optante do Simples Nacional' : e.consultaCnpj.simples === false ? ' · fora do Simples' : ''} · conferido em {new Date(e.consultaCnpj.em).toLocaleDateString('pt-BR')}
        </p>
      )}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        <Field label="CNPJ"><input className="input" value={maskCPFCNPJ(e.cnpj)} readOnly /></Field>
        <Field label="Regime tributário" hint="O contador confirma. Define CSOSN (Simples/MEI) ou CST (normal).">
          <select className="input" data-fiscal-regime value={f.regime} onChange={(ev) => setF({ ...f, regime: ev.target.value as EmpresaFiscal['regime'] })}>
            {REGIMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="Razão social"><input className="input" value={f.razaoSocial} onChange={(ev) => setF({ ...f, razaoSocial: ev.target.value })} /></Field>
        <Field label="Nome fantasia"><input className="input" value={f.nomeFantasia} onChange={(ev) => setF({ ...f, nomeFantasia: ev.target.value })} /></Field>
        <Field label="Inscrição estadual (IE)" hint={ies.length ? `Encontrada no cadastro estadual: ${ies.map((x) => `${x.uf} ${x.numero}${x.ativa ? '' : ' (inativa)'}`).join(', ')}` : 'Necessária para NFC-e e NF-e (SEFAZ do seu estado).'}>
          <input className="input" data-fiscal-ie value={f.inscricaoEstadual} onChange={(ev) => setF({ ...f, inscricaoEstadual: ev.target.value })} />
        </Field>
        <Field label="Inscrição municipal (IM)" hint="Necessária para NFS-e (cadastro na prefeitura).">
          <input className="input" data-fiscal-im value={f.inscricaoMunicipal} onChange={(ev) => setF({ ...f, inscricaoMunicipal: ev.target.value })} />
        </Field>
      </div>
      <div className="grid md:grid-cols-6 xl:grid-cols-12 gap-4 mt-4">
        <Field label="CEP" className="md:col-span-2">
          <div className="flex gap-2"><input className="input" value={end.cep} onChange={(ev) => setEnd('cep', ev.target.value)} onBlur={() => end.cep.replace(/\D/g, '').length === 8 && !end.codigoMunicipio && buscarCep()} /><button className="btn-ghost btn-icon" aria-label="Buscar CEP" onClick={buscarCep}><Search className="h-4 w-4" /></button></div>
        </Field>
        <Field label="Rua / avenida" className="md:col-span-4 xl:col-span-5"><input className="input" value={end.logradouro} onChange={(ev) => setEnd('logradouro', ev.target.value)} /></Field>
        <Field label="Número" className="xl:col-span-2"><input className="input" value={end.numero} onChange={(ev) => setEnd('numero', ev.target.value)} /></Field>
        <Field label="Complemento" className="md:col-span-2 xl:col-span-3"><input className="input" value={end.complemento || ''} onChange={(ev) => setEnd('complemento', ev.target.value)} /></Field>
        <Field label="Bairro" className="md:col-span-3 xl:col-span-4"><input className="input" value={end.bairro} onChange={(ev) => setEnd('bairro', ev.target.value)} /></Field>
        <Field label="Cidade" className="md:col-span-3"><input className="input" value={end.municipio} onChange={(ev) => setEnd('municipio', ev.target.value)} /></Field>
        <Field label="UF" className="xl:col-span-2"><input className="input uppercase" maxLength={2} value={end.uf} onChange={(ev) => setEnd('uf', ev.target.value.toUpperCase())} /></Field>
        <Field label="Código IBGE" className="md:col-span-2 xl:col-span-3" hint="Vem da busca do CEP."><input className="input" value={end.codigoMunicipio || ''} onChange={(ev) => setEnd('codigoMunicipio', ev.target.value)} /></Field>
        <Field label="Telefone" className="md:col-span-3 xl:col-span-5"><input className="input" value={f.telefone || ''} onChange={(ev) => setF({ ...f, telefone: ev.target.value })} /></Field>
        <Field label="E-mail" className="md:col-span-3 xl:col-span-7"><input className="input" value={f.email || ''} onChange={(ev) => setF({ ...f, email: ev.target.value })} /></Field>
      </div>
      <div className="flex justify-end mt-4">
        <button className="btn-primary" disabled={!mudou} data-fiscal-salvar-empresa onClick={async () => { if (await salvar({ razaoSocial: f.razaoSocial, nomeFantasia: f.nomeFantasia, inscricaoEstadual: f.inscricaoEstadual, inscricaoMunicipal: f.inscricaoMunicipal, regime: f.regime, endereco: f.endereco, telefone: f.telefone, email: f.email }, 'Dados da empresa salvos.')) setGravou((n) => n + 1); }}>
          Salvar dados
        </button>
      </div>
    </Section>
  );
}

function TiposNota({ e, salvar }: { e: EmpresaFiscal; salvar: (a: Partial<EmpresaFiscal>, m?: string) => Promise<boolean> }) {
  return (
    <Section title="Quais notas a loja emite" icon={FileText} desc="Ligue só o que a loja usa — dá para mudar depois">
      <div className="grid md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-line p-4">
          <Toggle checked={e.nfce.habilitado} onChange={(v) => salvar({ nfce: { ...e.nfce, habilitado: v } })} label="NFC-e (cupom fiscal)" desc="Venda no balcão para consumidor final, dentro do estado." />
        </div>
        <div className="rounded-xl border border-line p-4">
          <Toggle checked={e.nfe.habilitado} onChange={(v) => salvar({ nfe: { ...e.nfe, habilitado: v } })} label="NF-e (nota de mercadoria)" desc="Venda para empresa, para outro estado, compra de usado e devolução." />
        </div>
        <div className="rounded-xl border border-line p-4">
          <Toggle checked={e.nfse.habilitado} onChange={(v) => salvar({ nfse: { ...e.nfse, habilitado: v } })} label="NFS-e (nota de serviço)" desc="Mão de obra do conserto. Peças vão na NFC-e/NF-e." />
          {e.nfse.habilitado && (
            <div className="mt-3 space-y-2">
              <select className="input" aria-label="Padrão da NFS-e" value={e.nfse.padrao} onChange={(ev) => salvar({ nfse: { ...e.nfse, padrao: ev.target.value as 'nacional' | 'municipal' } })}>
                <option value="nacional">Padrão nacional (gov.br/nfse)</option>
                <option value="municipal">Sistema da prefeitura</option>
              </select>
              <p className="text-[11.5px] text-muted">MEI usa o nacional desde 2023; ME/EPP do Simples passam a usar o nacional a partir de 01/11/2026. Na dúvida, pergunte ao contador.</p>
            </div>
          )}
        </div>
      </div>
      <div className="grid md:grid-cols-4 gap-4 mt-4">
        <Field label="Série NFC-e"><input className="input" defaultValue={e.nfce.serie} onBlur={(ev) => ev.target.value !== e.nfce.serie && salvar({ nfce: { ...e.nfce, serie: ev.target.value } })} /></Field>
        <Field label="Série NF-e"><input className="input" defaultValue={e.nfe.serie} onBlur={(ev) => ev.target.value !== e.nfe.serie && salvar({ nfe: { ...e.nfe, serie: ev.target.value } })} /></Field>
        {e.nfse.habilitado && e.nfse.padrao === 'nacional' && (
          <Field label="Próximo nº da DPS (produção)" hint="Só mude se a loja já emitiu NFS-e nacional por outro sistema.">
            <input className="input" type="number" min={1} defaultValue={e.nfse.proximoNumero?.producao || 1} onBlur={(ev) => Number(ev.target.value) !== (e.nfse.proximoNumero?.producao || 1) && salvar({ nfse: { ...e.nfse, proximoNumero: { ...e.nfse.proximoNumero, producao: Number(ev.target.value) } } })} />
          </Field>
        )}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------ emissor e certificado */

function AcessoEmissor({ e, u, setEstado }: { e: EmpresaFiscal; u: U; setEstado: (s: EstadoFiscal) => void }) {
  const api = fiscalApi()!;
  return (
    <Section title="Acesso ao emissor de notas (Focus NFe)" icon={KeyRound} desc="O emissor assina e envia as notas à SEFAZ e à prefeitura em nome da loja">
      <ol className="text-[13px] space-y-1 mb-4 list-decimal pl-5">
        <li>Crie a conta da loja em <b>focusnfe.com.br</b> (plano conforme o volume de notas) e cadastre esta empresa no painel.</li>
        <li>No painel, copie o <b>token de homologação</b> (teste) e, depois, o <b>token de produção</b>.</li>
        <li>Cole aqui e clique em <b>Testar acesso</b>. O token fica guardado criptografado neste computador e nunca aparece de novo na tela.</li>
      </ol>
      <div className="grid md:grid-cols-2 gap-4">
        {(['homologacao', 'producao'] as Ambiente[]).map((amb) => (
          <TokenCampo key={amb} e={e} amb={amb} u={u} onEstado={setEstado} api={api} />
        ))}
      </div>
    </Section>
  );
}

function TokenCampo({ e, amb, u, onEstado, api }: { e: EmpresaFiscal; amb: Ambiente; u: U; onEstado: (s: EstadoFiscal) => void; api: NonNullable<ReturnType<typeof fiscalApi>> }) {
  const [token, setToken] = useState('');
  const [testando, setTestando] = useState(false);
  const tem = e.credenciais[amb];
  const valido = e.credencialValidada[amb];
  const nome = amb === 'homologacao' ? 'Token de homologação (teste)' : 'Token de produção';
  const testar = async () => {
    setTestando(true);
    const r = await chamar(api.testarAcesso(e.id, amb, u));
    setTestando(false);
    if (r) {
      onEstado(r.estado);
      r.ok ? toast.success(r.mensagem) : toast.error(r.mensagem);
    }
  };
  return (
    <div className="rounded-xl border border-line p-4" data-token={amb}>
      <div className="flex items-center gap-2 text-[13.5px] font-medium">
        {nome}
        {tem && <span className={cx('chip text-[11px]', valido ? 'bg-[#34c759]/15 text-[#1f7a37] dark:text-[#30d158]' : '')}>{valido ? 'conferido' : 'guardado'}</span>}
      </div>
      <div className="flex gap-2 mt-2">
        <input className="input" type="password" autoComplete="off" placeholder={tem ? '•••••••• (guardado — cole para trocar)' : 'Cole o token aqui'} value={token} onChange={(ev) => setToken(ev.target.value.trim())} aria-label={nome} />
        <button className="btn-primary btn-sm" disabled={!token} onClick={async () => { const r = await chamar(api.guardarToken(e.id, amb, token, u), 'Token guardado com segurança.'); if (r) { onEstado(r); setToken(''); } }}>Guardar</button>
      </div>
      <div className="flex gap-2 mt-2">
        <button className="btn-outline btn-sm" disabled={!tem || testando} onClick={testar} data-testar-acesso={amb}>{testando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />} Testar acesso</button>
        {tem && <button className="btn-ghost btn-sm" onClick={async () => { if (await confirmDialog({ title: 'Apagar o token?', text: 'A emissão neste ambiente para até você colar outro.', confirm: 'Apagar', danger: true })) { const r = await chamar(api.guardarToken(e.id, amb, '', u)); if (r) onEstado(r); } }}><Trash2 className="h-3.5 w-3.5" /> Apagar</button>}
      </div>
    </div>
  );
}

function Certificado({ e, u, setEstado }: { e: EmpresaFiscal; u: U; setEstado: (s: EstadoFiscal) => void }) {
  const api = fiscalApi()!;
  const [validade, setValidade] = useState(e.certificado.validoAte?.slice(0, 10) || '');
  const c = e.certificado;
  return (
    <Section title="Certificado digital A1" icon={ShieldCheck} desc="É a assinatura eletrônica da empresa nas notas (arquivo .pfx com senha, válido por 1 ano)">
      <ol className="text-[13px] space-y-1 mb-4 list-decimal pl-5">
        <li>Compre o certificado <b>e-CNPJ A1</b> numa certificadora (Serasa, Certisign, Valid, Soluti…). O A3 (cartão/token) não serve para emissor na nuvem.</li>
        <li>No painel do emissor, abra a empresa e envie o arquivo <b>.pfx</b> com a senha. O arquivo e a senha não ficam neste app.</li>
        <li>Marque abaixo. Ele é confirmado sozinho quando a primeira nota de teste for autorizada.</li>
      </ol>
      <div className="flex flex-wrap items-end gap-3">
        <span className={cx('chip', c.situacao === 'confirmado' && 'bg-[#34c759]/15 text-[#1f7a37] dark:text-[#30d158]')} data-certificado={c.situacao}>
          {c.situacao === 'confirmado' ? 'Confirmado' : c.situacao === 'enviado' ? 'Enviado ao emissor' : 'Pendente'}
        </span>
        <Field label="Válido até (opcional)"><input className="input" type="date" value={validade} onChange={(ev) => setValidade(ev.target.value)} /></Field>
        {c.situacao === 'pendente' ? (
          <button className="btn-primary btn-sm" data-certificado-enviado onClick={async () => { const r = await chamar(api.certificado(e.id, 'enviado', u, validade || undefined), 'Certificado marcado como enviado.'); if (r) setEstado(r); }}>Já enviei o certificado ao emissor</button>
        ) : (
          <button className="btn-ghost btn-sm" onClick={async () => { const r = await chamar(api.certificado(e.id, 'enviado', u, validade || undefined), 'Validade atualizada.'); if (r) setEstado(r); }}>Atualizar validade</button>
        )}
      </div>
      {e.nfce.habilitado && (
        <div className="mt-5 pt-4 border-t border-line/70">
          <b className="text-[13.5px]">Código de segurança da NFC-e (CSC)</b>
          <p className="text-[12.5px] text-muted mt-1">
            Gerado no portal da SEFAZ do seu estado (na Bahia: sefaz.ba.gov.br › Inspetoria Eletrônica › NFC-e › Código de Segurança do Contribuinte), um para homologação e outro para produção. Cadastre o CSC e o ID do token no painel do emissor.
          </p>
          <div className="mt-2"><Toggle checked={e.nfce.cscInformado} onChange={async (v) => { const r = await chamar(api.salvarEmpresa(e.id, { nfce: { ...e.nfce, cscInformado: v } }, u)); if (r) setEstado(r); }} label="O CSC já está cadastrado no emissor" /></div>
        </div>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------ tributação (contador) */

function ServicoNFSe({ e, salvar }: { e: EmpresaFiscal; salvar: (a: Partial<EmpresaFiscal>, m?: string) => Promise<boolean> }) {
  const [s, setS0] = useState(e.servico);
  // qualquer mudança nos códigos ou na alíquota pede nova confirmação do contador
  const setS = (n: typeof s) => setS0(n.confirmadoContador === s.confirmadoContador && s.confirmadoContador ? { ...n, confirmadoContador: false, confirmadoEm: undefined } : n);
  useEffect(() => setS0(e.servico), [e.servico]);
  return (
    <Section title="Tributação do serviço de conserto (NFS-e)" icon={Wrench} desc="Preenchido e confirmado pelo contador — o app não adivinha imposto">
      <div className="grid md:grid-cols-4 gap-4">
        <Field label="Item da lista de serviços" hint="LC 116 — conserto de celular costuma ser 14.01; confirme."><input className="input" data-servico-item value={s.itemListaServico} onChange={(ev) => setS({ ...s, itemListaServico: ev.target.value })} placeholder="ex.: 14.01" /></Field>
        <Field label="Código de tributação nacional" hint="6 números (NFS-e nacional)."><input className="input" data-servico-codigo value={s.codigoTributacaoNacional || ''} onChange={(ev) => setS({ ...s, codigoTributacaoNacional: ev.target.value })} placeholder="ex.: 140101" /></Field>
        <Field label="Código do município (se houver)"><input className="input" value={s.codigoTributarioMunicipio || ''} onChange={(ev) => setS({ ...s, codigoTributarioMunicipio: ev.target.value })} /></Field>
        <Field label="Alíquota do ISS (%)"><input className="input" data-servico-aliquota type="number" step="0.01" value={s.aliquotaIss ?? ''} onChange={(ev) => setS({ ...s, aliquotaIss: ev.target.value === '' ? undefined : Number(ev.target.value) })} /></Field>
      </div>
      <div className="flex flex-wrap gap-6 mt-4 items-center">
        <Toggle checked={s.issRetido} onChange={(v) => setS({ ...s, issRetido: v })} label="ISS retido pelo cliente" desc="Raro em conserto para pessoa física." />
        <Toggle checked={s.confirmadoContador} onChange={(v) => setS({ ...s, confirmadoContador: v, confirmadoEm: v ? new Date().toISOString() : undefined })} label="O contador confirmou estes dados" />
        <div className="flex-1" />
        <button className="btn-primary" data-servico-salvar onClick={() => salvar({ servico: s }, 'Tributação do serviço salva.')}>Salvar</button>
      </div>
    </Section>
  );
}

const perfilVazio = (op: PerfilFiscal['operacao']): PerfilFiscal => ({
  id: `perfil-${Date.now().toString(36)}`,
  nome: OPERACOES.find((o) => o[0] === op)![1],
  operacao: op,
  categorias: [],
  naturezaOperacao: '',
  cfopDentroEstado: '',
  cfopForaEstado: '',
  icmsSituacao: '',
  pisSituacao: '',
  cofinsSituacao: '',
  confirmadoContador: false,
});

function Perfis({ e, problemas, salvar }: { e: EmpresaFiscal; problemas: Record<string, string[]>; salvar: (a: Partial<EmpresaFiscal>, m?: string) => Promise<boolean> }) {
  const [editando, setEditando] = useState<PerfilFiscal | null>(null);
  const [novoOp, setNovoOp] = useState<PerfilFiscal['operacao']>('venda');
  const simples = e.regime !== 'normal';
  const gravar = async (p: PerfilFiscal) => {
    const lista = e.perfis.some((x) => x.id === p.id) ? e.perfis.map((x) => (x.id === p.id ? p : x)) : [...e.perfis, p];
    if (await salvar({ perfis: lista }, 'Perfil fiscal salvo.')) setEditando(null);
  };
  return (
    <Section title="Tributação das mercadorias" icon={Landmark} desc="CFOP, CSOSN/CST, PIS e COFINS por tipo de operação — leve esta tela ao contador">
      {!e.perfis.length && <p className="text-sm text-muted mb-3">Nenhum perfil ainda. Para vender com nota, é preciso pelo menos o de <b>venda de mercadoria</b>.</p>}
      <div className="space-y-2">
        {e.perfis.map((p) => (
          <div key={p.id} className="rounded-xl border border-line p-3 flex flex-wrap items-center gap-3" data-perfil={p.operacao}>
            <div className="flex-1 min-w-[200px]">
              <div className="font-medium text-[13.5px]">{p.nome}{p.categorias.length ? ` · ${p.categorias.join(', ')}` : ''}{p.somenteUsados ? ' · só usados' : ''}</div>
              <div className="text-[12px] text-muted">CFOP {p.cfopDentroEstado || '—'}{p.cfopForaEstado ? ` / ${p.cfopForaEstado}` : ''} · {simples ? 'CSOSN' : 'CST'} {p.icmsSituacao || '—'} · PIS {p.pisSituacao || '—'} · COFINS {p.cofinsSituacao || '—'}</div>
              {!!problemas[p.id]?.length && <div className="text-[12px] text-[#b25000] dark:text-[#ff9f0a]">Falta: {problemas[p.id].join('; ')}</div>}
            </div>
            {problemas[p.id]?.some((x) => x !== 'confirmação do contador') ? (
              <span className="chip text-[11px] bg-[#ff9500]/15 text-[#8a3a00] dark:text-[#ff9f0a]">precisa de correção</span>
            ) : p.confirmadoContador ? (
              <span className="chip text-[11px] bg-[#34c759]/15 text-[#1f7a37] dark:text-[#30d158]">confirmado{p.confirmadoPor ? ` por ${p.confirmadoPor}` : ''}</span>
            ) : (
              <span className="chip text-[11px]">aguardando contador</span>
            )}
            <button className="btn-outline btn-sm" onClick={() => setEditando(p)}>Editar</button>
            <button className="btn-ghost btn-icon" aria-label="Remover perfil" onClick={async () => { if (await confirmDialog({ title: 'Remover este perfil?', text: p.nome, confirm: 'Remover', danger: true })) salvar({ perfis: e.perfis.filter((x) => x.id !== p.id) }, 'Perfil removido.'); }}><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        <select className="input w-auto" aria-label="Tipo de perfil" value={novoOp} onChange={(ev) => setNovoOp(ev.target.value as PerfilFiscal['operacao'])}>
          {OPERACOES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn-primary btn-sm" data-novo-perfil onClick={() => setEditando(perfilVazio(novoOp))}><Plus className="h-3.5 w-3.5" /> Adicionar perfil</button>
      </div>
      {editando && <EditorPerfil p={editando} simples={simples} onCancel={() => setEditando(null)} onSave={gravar} />}
    </Section>
  );
}

function EditorPerfil({ p: inicial, simples, onCancel, onSave }: { p: PerfilFiscal; simples: boolean; onCancel: () => void; onSave: (p: PerfilFiscal) => void }) {
  const [p, setP] = useState(inicial);
  const [contador, setContador] = useState(inicial.confirmadoPor || '');
  const op = OPERACOES.find((o) => o[0] === p.operacao)!;
  const entrada = p.operacao === 'compra_usado_pf' || p.operacao === 'devolucao_venda';
  const set = (k: keyof PerfilFiscal, v: unknown) => setP({ ...p, [k]: v, ...(k !== 'confirmadoContador' && k !== 'nome' ? { confirmadoContador: false } : {}) });
  const cats: [string, string][] = [['aparelho', 'Aparelhos'], ['acessorio', 'Acessórios'], ['peca', 'Peças']];
  return (
    <div className="mt-4 rounded-2xl border border-brand/40 p-4 bg-brand/[0.03]" data-editor-perfil>
      <div className="font-semibold text-[14px]">{op[1]}</div>
      <div className="text-[12.5px] text-muted mb-3">{op[2]}. {entrada ? 'Nota de ENTRADA: o CFOP começa com 1 (mesmo estado) ou 2 (outro estado).' : 'Nota de SAÍDA: o CFOP começa com 5 (mesmo estado) ou 6 (outro estado).'}</div>
      <div className="grid md:grid-cols-3 gap-3">
        <Field label="Nome do perfil"><input className="input" value={p.nome} onChange={(ev) => set('nome', ev.target.value)} /></Field>
        <Field label="Natureza da operação" hint={entrada ? 'ex.: Compra de mercadoria usada' : 'ex.: Venda de mercadoria'}><input className="input" data-perfil-natureza value={p.naturezaOperacao} onChange={(ev) => set('naturezaOperacao', ev.target.value)} /></Field>
        <div>
          <span className="label">Vale para</span>
          <div className="flex flex-wrap gap-2">
            {cats.map(([v, l]) => (
              <button key={v} type="button" className={cx('chip cursor-pointer', p.categorias.includes(v) && 'bg-brand text-brand-fg')} onClick={() => set('categorias', p.categorias.includes(v) ? p.categorias.filter((c) => c !== v) : [...p.categorias, v])}>{l}</button>
            ))}
            {!p.categorias.length && <span className="text-[12px] text-muted self-center">todas</span>}
          </div>
          <label className="flex items-center gap-2 mt-2 text-[12.5px]"><input type="checkbox" checked={!!p.somenteUsados} onChange={(ev) => set('somenteUsados', ev.target.checked)} /> Só aparelhos usados/seminovos</label>
        </div>
        <Field label="CFOP dentro do estado" hint={entrada ? 'Começa com 1' : 'Começa com 5'}><input className="input" data-perfil-cfop value={p.cfopDentroEstado} onChange={(ev) => set('cfopDentroEstado', ev.target.value)} placeholder={entrada ? '1___' : '5___'} /></Field>
        <Field label="CFOP para outro estado" hint="Deixe vazio se não usa"><input className="input" value={p.cfopForaEstado || ''} onChange={(ev) => set('cfopForaEstado', ev.target.value)} placeholder={entrada ? '2___' : '6___'} /></Field>
        <Field label={simples ? 'CSOSN (ICMS do Simples)' : 'CST do ICMS'} hint={simples ? '3 números' : '2 números'}><input className="input" data-perfil-icms value={p.icmsSituacao} onChange={(ev) => set('icmsSituacao', ev.target.value)} /></Field>
        {!simples && <Field label="Alíquota do ICMS (%)"><input className="input" type="number" step="0.01" value={p.icmsAliquota ?? ''} onChange={(ev) => set('icmsAliquota', ev.target.value === '' ? undefined : Number(ev.target.value))} /></Field>}
        <Field label="CST do PIS" hint="2 números"><input className="input" data-perfil-pis value={p.pisSituacao} onChange={(ev) => set('pisSituacao', ev.target.value)} /></Field>
        <Field label="CST da COFINS" hint="2 números"><input className="input" data-perfil-cofins value={p.cofinsSituacao} onChange={(ev) => set('cofinsSituacao', ev.target.value)} /></Field>
        <Field label="Informações adicionais (opcional)" className="md:col-span-3"><input className="input" value={p.informacoesAdicionais || ''} onChange={(ev) => set('informacoesAdicionais', ev.target.value)} placeholder="Texto que sai na nota (ex.: documento emitido por ME ou EPP optante pelo Simples Nacional)" /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 mt-4">
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" data-perfil-confirmado checked={p.confirmadoContador} onChange={(ev) => setP({ ...p, confirmadoContador: ev.target.checked, confirmadoEm: ev.target.checked ? new Date().toISOString() : undefined })} />
          O contador conferiu e confirmou estes códigos
        </label>
        {p.confirmadoContador && <input className="input w-[220px]" placeholder="Nome do contador" value={contador} onChange={(ev) => setContador(ev.target.value)} aria-label="Nome do contador" />}
        <div className="flex-1" />
        <button className="btn-ghost" onClick={onCancel}>Cancelar</button>
        <button className="btn-primary" data-perfil-salvar onClick={() => onSave({ ...p, confirmadoPor: p.confirmadoContador ? contador || undefined : undefined })}>Salvar perfil</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ produção, revenda, histórico */

function Producao({ e, falta, u, setEstado, pronto }: { e: EmpresaFiscal; falta: { titulo: string }[]; u: U; setEstado: (s: EstadoFiscal) => void; pronto: boolean }) {
  const api = fiscalApi()!;
  return (
    <Section title="Emitir com valor fiscal (produção)" icon={BadgeCheck} desc="Depois do teste aprovado, o administrador libera as notas de verdade">
      {pronto ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">Produção liberada em {new Date(e.producaoLiberada!.em).toLocaleDateString('pt-BR')} por {e.producaoLiberada!.por}.</span>
          <div className="flex-1" />
          <Toggle checked={e.ambiente === 'producao'} onChange={async (v) => { const r = await chamar(api.ambiente(e.id, v ? 'producao' : 'homologacao', u), v ? 'Emitindo em produção.' : 'Voltou para o modo de teste.'); if (r) setEstado(r); }} label="Emitir em produção" desc="Desligue para fazer testes sem valor fiscal." />
        </div>
      ) : falta.length ? (
        <p className="text-sm text-muted">Ainda falta: {falta.map((f) => f.titulo).join('; ')}.</p>
      ) : (
        <button className="btn-success" data-liberar-producao disabled={u.role !== 'admin'} onClick={async () => {
          if (!(await confirmDialog({ title: 'Liberar a emissão com valor fiscal?', text: 'A partir de agora as notas valem de verdade (impostos, SEFAZ e prefeitura). Só confirme se o contador aprovou a configuração e a nota de teste saiu certa.', confirm: 'Liberar produção' }))) return;
          const r = await chamar(api.liberarProducao(e.id, u), 'Produção liberada.');
          if (r) setEstado(r);
        }}>
          <Rocket className="h-4 w-4" /> Liberar produção
        </button>
      )}
    </Section>
  );
}

function Revenda({ e, temToken, u, setEstado }: { e: EmpresaFiscal; temToken: boolean; u: U; setEstado: (s: EstadoFiscal) => void }) {
  const api = fiscalApi()!;
  const [aberto, setAberto] = useState(false);
  const [token, setToken] = useState('');
  const [senha, setSenha] = useState('');
  const [csc, setCsc] = useState({ id: '', codigo: '' });
  const [busy, setBusy] = useState(false);
  if (u.role !== 'admin') return null;
  return (
    <div className="card">
      <button className="w-full flex items-center gap-3 px-5 py-4 text-left" onClick={() => setAberto(!aberto)} aria-expanded={aberto}>
        <Store className="h-[18px] w-[18px] text-brand-ink" />
        <div className="flex-1"><b className="text-[15px]">Cadastro automático no emissor (revenda)</b><div className="text-[12px] text-muted">Só para o dono do sistema que revende com conta de parceiro da Focus NFe</div></div>
        <ChevronDown className={cx('h-4 w-4 transition-transform', aberto && 'rotate-180')} />
      </button>
      {aberto && (
        <div className="px-5 pb-5 space-y-4">
          <p className="text-[12.5px] text-muted">O Token Master dá acesso a <b>todas</b> as empresas da conta: guarde-o só no computador do revendedor, nunca no da loja. Com ele o app cria a empresa no emissor, envia o certificado e o CSC e recebe os tokens sozinho.</p>
          <div className="flex gap-2 max-w-xl">
            <input className="input" type="password" autoComplete="off" placeholder={temToken ? '•••••••• (guardado)' : 'Token Master da revenda'} value={token} onChange={(ev) => setToken(ev.target.value.trim())} aria-label="Token Master" />
            <button className="btn-primary btn-sm" disabled={!token} onClick={async () => { const r = await chamar(api.revendaToken(token, u), 'Token Master guardado.'); if (r) { setEstado(r); setToken(''); } }}>Guardar</button>
          </div>
          {temToken && (
            <div className="grid md:grid-cols-3 gap-3 items-end">
              <Field label="Senha do certificado A1"><input className="input" type="password" autoComplete="off" value={senha} onChange={(ev) => setSenha(ev.target.value)} /></Field>
              <Field label="ID do CSC (produção)"><input className="input" value={csc.id} onChange={(ev) => setCsc({ ...csc, id: ev.target.value })} /></Field>
              <Field label="CSC (produção)"><input className="input" type="password" autoComplete="off" value={csc.codigo} onChange={(ev) => setCsc({ ...csc, codigo: ev.target.value })} /></Field>
              <button className="btn-primary md:col-span-3 justify-self-start" disabled={busy} onClick={async () => {
                setBusy(true);
                const r = await chamar(api.revendaCadastrar(e.id, { enviarCertificado: !!senha, senhaCertificado: senha || undefined, csc: csc.id && csc.codigo ? { producao: csc } : undefined }, u), 'Empresa cadastrada no emissor; tokens guardados.');
                setBusy(false);
                if (r) { setEstado(r); setSenha(''); setCsc({ id: '', codigo: '' }); }
              }}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Cadastrar {e.nomeFantasia || 'empresa'} no emissor{senha ? ' (escolher o .pfx)' : ''}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Auditoria({ empresaId }: { empresaId: string }) {
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<{ em: string; usuario: string; acao: string; detalhe?: string }[]>([]);
  useEffect(() => {
    if (aberto) fiscalApi()!.auditoria(empresaId).then((r) => r.ok && setItens(r.dados));
  }, [aberto, empresaId]);
  const lista = useMemo(() => itens.slice(0, 100), [itens]);
  return (
    <div className="card">
      <button className="w-full flex items-center gap-3 px-5 py-4 text-left" onClick={() => setAberto(!aberto)} aria-expanded={aberto}>
        <FileText className="h-[18px] w-[18px] text-brand-ink" />
        <div className="flex-1"><b className="text-[15px]">Histórico de alterações</b><div className="text-[12px] text-muted">Quem configurou, emitiu, imprimiu e cancelou — nunca é apagado</div></div>
        <ChevronDown className={cx('h-4 w-4 transition-transform', aberto && 'rotate-180')} />
      </button>
      {aberto && (
        <ul className="px-5 pb-5 text-[12.5px] divide-y divide-line/70">
          {lista.map((a, i) => (
            <li key={i} className="py-1.5 flex gap-3"><span className="text-muted tabular-nums shrink-0">{new Date(a.em).toLocaleString('pt-BR')}</span><span className="font-medium shrink-0">{a.usuario}</span><span className="min-w-0">{a.acao}{a.detalhe ? ` — ${a.detalhe}` : ''}</span></li>
          ))}
          {!lista.length && <li className="py-2 text-muted">Nada registrado ainda.</li>}
        </ul>
      )}
    </div>
  );
}

export function Dica({ children }: { children: ReactNode }) {
  return <p className="text-[12.5px] text-muted flex gap-2"><Sparkles className="h-3.5 w-3.5 mt-0.5 text-brand-ink shrink-0" />{children}</p>;
}
