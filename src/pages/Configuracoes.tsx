import { type ReactNode, useState } from 'react';
import {
  CalendarClock, CheckSquare, ClipboardList, CreditCard, FileText, ShoppingBag, Sparkles, Database, Download, FolderOpen, KeyRound, MessageSquareText, Palette, Plus, Settings, ShieldCheck, Trash2, Upload, Users, Wrench, X, RotateCcw, Moon, Sun, Monitor, Usb, Bug, RefreshCw,
} from 'lucide-react';
import { useStore, useUsuario } from '../lib/store';
import type { MensagemTipo, Role, Settings as S, Usuario } from '../lib/types';
import { ROLES, defaultSettings } from '../lib/defaults';
import { maskCPFCNPJ, money, uid } from '../lib/format';
import { desktop, isDesktop } from '../lib/bridge';
import { gerarDemo } from '../lib/seed';
import { statusLicenca, validarChave, DIAS_TESTE } from '../lib/licenca';
import { emptyDB } from '../lib/defaults';
import { parcelamento } from '../lib/pdv';
import { ConfigIA } from '../ai/ConfigIA';
import { ColorPicker, DadosLojaForm, LogoUpload, PreviewImpressao } from '../components/Branding';
import { AbasLaterais, Avatar, Field, Modal, PageHeader, Section, SubAbas, Toggle, confirmDialog, cx, toast, useSecoes, type AbaLateral } from '../components/ui';
import { DispositivosConfig } from '../components/Dispositivos';
import { RelatoriosConfig } from '../components/RelatoriosErro';
import { AtualizacoesConfig } from '../components/Atualizacoes';
import { GarantiaPorServicoConfig } from '../components/GarantiaServicos';
import { ConfigFiscal } from '../components/fiscal/ConfigFiscal';

type Aba = 'marca' | 'fiscal' | 'ia' | 'os' | 'garantia' | 'pdv' | 'mensagens' | 'usuarios' | 'ferramentas' | 'dispositivos' | 'relatorios' | 'atualizacoes' | 'dados' | 'licenca';

const ABAS: AbaLateral<Aba>[] = [
  { id: 'marca', label: 'Loja & marca', icon: Palette, grupo: 'Loja' },
  { id: 'fiscal', label: 'Notas fiscais', icon: FileText },
  { id: 'usuarios', label: 'Usuários & permissões', icon: Users },
  { id: 'licenca', label: 'Licença', icon: KeyRound },
  { id: 'os', label: 'Ordem de serviço', icon: ClipboardList, grupo: 'Atendimento' },
  { id: 'garantia', label: 'Garantias', icon: ShieldCheck },
  { id: 'pdv', label: 'Vendas & taxas', icon: CreditCard },
  { id: 'mensagens', label: 'Mensagens WhatsApp', icon: MessageSquareText },
  { id: 'ia', label: 'Inteligência artificial', icon: Sparkles, grupo: 'Sistema' },
  { id: 'dispositivos', label: 'Dispositivos e drivers', icon: Usb },
  { id: 'relatorios', label: 'Relatórios de erro', icon: Bug },
  { id: 'atualizacoes', label: 'Atualizações', icon: RefreshCw },
  { id: 'dados', label: 'Backup & dados', icon: Database },
];

/** Subabas de uma configuração com várias partes (cada parte cabe na tela). */
function Partes<T extends string>({ partes, children }: { partes: { id: T; label: string; icon?: typeof Settings }[]; children: (atual: T) => ReactNode }) {
  const sub = useSecoes<T>(partes.map((p) => p.id), partes[0].id, { param: 'sub' });
  return <SubAbas abas={partes} atual={sub.atual} onChange={sub.ir} direcao={sub.direcao}>{children(sub.atual)}</SubAbas>;
}

export default function Configuracoes() {
  const sec = useSecoes<Aba>(ABAS.map((a) => a.id), 'marca', { param: 'aba', limpar: ['sub'] });
  const aba = sec.atual;
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const up = (fn: (s: S) => S) => setSettings(fn);

  return (
    <div>
      <PageHeader title="Configurações" subtitle="Personalize o sistema com a identidade da sua loja" icon={Settings} />
      <AbasLaterais titulo="Configurações" abas={ABAS} atual={aba} onChange={sec.ir} direcao={sec.direcao} atributo="aba">
          {aba === 'marca' && (
            <Partes partes={[{ id: 'visual', label: 'Logo e cor', icon: Palette }, { id: 'tema', label: 'Tema e efeitos', icon: Moon }, { id: 'dadosLoja', label: 'Dados da loja', icon: Settings }]}>{(p) => (<>
              {p === 'visual' && (
                <Section title="Identidade visual" desc="A logo e a cor são usadas na interface e em todos os documentos impressos" icon={Palette}>
                  <div className="grid 2xl:grid-cols-2 gap-x-8 gap-y-6">
                    <div className="space-y-6">
                      <LogoUpload value={settings.logo} onChange={(logo) => up((s) => ({ ...s, logo }))} />
                      <div><span className="label">Cor principal</span><ColorPicker value={settings.corPrimaria} onChange={(corPrimaria) => up((s) => ({ ...s, corPrimaria }))} /></div>
                    </div>
                    <div className="max-w-xl"><span className="label">Prévia do cabeçalho impresso</span><PreviewImpressao loja={settings.loja} logo={settings.logo} cor={settings.corPrimaria} /></div>
                  </div>
                </Section>
              )}
              {p === 'tema' && (
                <Section title="Tema e efeitos" desc="Aparência da tela neste computador" icon={Moon}>
                  <span className="label">Tema da interface</span>
                  <div className="flex gap-2">
                    {([['light', 'Claro', Sun], ['dark', 'Escuro', Moon], ['system', 'Automático', Monitor]] as const).map(([v, l, I]) => (
                      <button key={v} onClick={() => up((s) => ({ ...s, tema: v }))} className={cx('btn border', settings.tema === v ? 'border-brand bg-brand/5 text-brand-ink' : 'border-line')}><I className="h-4 w-4" /> {l}</button>
                    ))}
                  </div>
                  <div className="mt-6">
                    <span className="label">Efeitos visuais</span>
                    <div className="flex gap-2 flex-wrap" role="radiogroup" aria-label="Efeitos visuais">
                      {([['auto', 'Automático', 'Leve em computadores modestos'], ['completo', 'Completos', 'Transparências e cascata'], ['leve', 'Leves', 'Máxima fluidez em qualquer PC']] as const).map(([v, l, d]) => {
                        const ativo = (settings.efeitos || 'auto') === v;
                        return (
                          <button key={v} role="radio" aria-checked={ativo} data-efeitos={v} onClick={() => up((s) => ({ ...s, efeitos: v }))} className={cx('btn border h-auto py-2 flex-col items-start gap-0', ativo ? 'border-brand bg-brand/5 text-brand-ink' : 'border-line')}>
                            <span>{l}</span><span className="text-[11.5px] font-normal text-muted">{d}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </Section>
              )}
              {p === 'dadosLoja' && (
                <Section title="Dados da loja" desc="Aparecem no cabeçalho das OS, garantias, recibos e notas" icon={Settings}>
                  <DadosLojaForm loja={settings.loja} onChange={(loja) => up((s) => ({ ...s, loja }))} />
                </Section>
              )}
            </>)}</Partes>
          )}

          {aba === 'fiscal' && <ConfigFiscal />}

          {aba === 'ia' && <ConfigIA />}

          {aba === 'os' && (
            <Partes partes={[{ id: 'padroes', label: 'Padrões', icon: ClipboardList }, { id: 'checklist', label: 'Checklist de entrada', icon: CheckSquare }, { id: 'termos', label: 'Termos de entrada', icon: FileText }]}>{(p) => (<>
              {p === 'padroes' && <Section title="Padrões da ordem de serviço" icon={ClipboardList}>
                <div className="grid md:grid-cols-3 gap-4">
                  <Field label="Prazo padrão (dias)"><input className="input" type="number" min={0} value={settings.os.prazoPadraoDias} onChange={(e) => up((s) => ({ ...s, os: { ...s.os, prazoPadraoDias: Number(e.target.value) } }))} /></Field>
                  <Field label="Vias impressas"><select className="input" value={settings.os.vias} onChange={(e) => up((s) => ({ ...s, os: { ...s.os, vias: Number(e.target.value) } }))}><option value={1}>1 via (cliente)</option><option value={2}>2 vias (cliente + loja)</option></select></Field>
                  <div className="pt-6"><Toggle checked={settings.os.imprimirSenha} onChange={(v) => up((s) => ({ ...s, os: { ...s.os, imprimirSenha: v } }))} label="Imprimir senha/padrão na OS" /></div>
                </div>
              </Section>}
              {p === 'checklist' && <Section title="Itens do checklist de entrada" icon={ClipboardList}>
                <ListaEditavel itens={settings.os.checklist} onChange={(checklist) => up((s) => ({ ...s, os: { ...s.os, checklist } }))} placeholder="Novo item (ex.: Leitor de digital)" />
              </Section>}
              {p === 'termos' && <Section title="Termos de entrada (impressos na OS)" desc="Um parágrafo por linha" icon={ClipboardList}>
                <textarea className="input" rows={12} value={settings.os.termosEntrada} onChange={(e) => up((s) => ({ ...s, os: { ...s.os, termosEntrada: e.target.value } }))} />
              </Section>}
            </>)}</Partes>
          )}

          {aba === 'garantia' && (
            <Partes partes={[{ id: 'prazos', label: 'Prazos', icon: CalendarClock }, { id: 'servicos', label: 'Por tipo de serviço', icon: Wrench }, { id: 'termosServico', label: 'Termos de serviços', icon: FileText }, { id: 'termosVenda', label: 'Termos de vendas', icon: ShoppingBag }]}>{(p) => (<>
              {p === 'prazos' && <Section title="Prazos padrão de garantia (dias)" icon={ShieldCheck}>
                <div className="grid md:grid-cols-4 gap-4">
                  {([['diasServico', 'Serviços / reparos'], ['diasAparelhoNovo', 'Aparelho novo'], ['diasSeminovo', 'Aparelho seminovo'], ['diasAcessorio', 'Acessórios']] as const).map(([k, l]) => (
                    <Field key={k} label={l}><input className="input" type="number" min={0} value={settings.garantia[k]} onChange={(e) => up((s) => ({ ...s, garantia: { ...s.garantia, [k]: Number(e.target.value) } }))} /></Field>
                  ))}
                </div>
              </Section>}
              {p === 'servicos' && <GarantiaPorServicoConfig />}
              {p === 'termosServico' && <Section title="Termos de garantia de serviços (condições gerais)" desc="Um parágrafo por linha. Usado quando nenhum tipo de serviço é reconhecido e, se marcado em “Por tipo de serviço”, junto com os termos específicos" icon={ShieldCheck}>
                <textarea className="input" rows={12} value={settings.garantia.termosServico} onChange={(e) => up((s) => ({ ...s, garantia: { ...s.garantia, termosServico: e.target.value } }))} />
              </Section>}
              {p === 'termosVenda' && <Section title="Termos de garantia de vendas" desc="Um parágrafo por linha" icon={ShieldCheck}>
                <textarea className="input" rows={12} value={settings.garantia.termosVenda} onChange={(e) => up((s) => ({ ...s, garantia: { ...s.garantia, termosVenda: e.target.value } }))} />
              </Section>}
            </>)}</Partes>
          )}

          {aba === 'pdv' && <PDVConfig />}

          {aba === 'mensagens' && (
            <Partes partes={[{ id: 'msgOs', label: 'Ordem de serviço', icon: ClipboardList }, { id: 'msgClientes', label: 'Vendas e clientes', icon: Users }]}>{(p) => (
              <Section title="Modelos de mensagem do WhatsApp" desc="Variáveis: {cliente} {os} {aparelho} {valor} {servicos} {garantia} {loja} {produto} {detalhes} {preco} {parcelado}" icon={MessageSquareText}
                actions={<button className="btn-ghost btn-sm" onClick={() => up((s) => ({ ...s, mensagens: defaultSettings().mensagens }))}><RotateCcw className="h-3.5 w-3.5" /> Restaurar padrões</button>}>
                <div className="grid xl:grid-cols-2 gap-4">
                  {((p === 'msgOs' ? [['osAberta', 'OS aberta'], ['osOrcamento', 'Orçamento'], ['osPronta', 'Aparelho pronto'], ['osEntregue', 'Pós-entrega']] : [['posVenda', 'Pós-venda'], ['aniversario', 'Aniversário'], ['catalogo', 'Divulgação de produto']]) as [MensagemTipo, string][]).map(([k, l]) => (
                    <Field key={k} label={l}><textarea className="input" rows={3} value={settings.mensagens[k]} onChange={(e) => up((s) => ({ ...s, mensagens: { ...s.mensagens, [k]: e.target.value } }))} /></Field>
                  ))}
                </div>
              </Section>
            )}</Partes>
          )}

          {aba === 'usuarios' && <UsuariosConfig />}

          {aba === 'dispositivos' && <DispositivosConfig />}
          {aba === 'relatorios' && <RelatoriosConfig />}
          {aba === 'atualizacoes' && <AtualizacoesConfig />}

          {aba === 'dados' && <DadosConfig />}
          {aba === 'licenca' && <LicencaConfig />}
      </AbasLaterais>
    </div>
  );
}

function ListaEditavel({ itens, onChange, placeholder }: { itens: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [novo, setNovo] = useState('');
  const add = () => {
    if (novo.trim() && !itens.includes(novo.trim())) onChange([...itens, novo.trim()]);
    setNovo('');
  };
  return (
    <>
      <div className="flex flex-wrap gap-2 mb-3">
        {itens.map((i) => <span key={i} className="chip bg-surface-2 border border-line !text-xs !py-1.5">{i}<button onClick={() => onChange(itens.filter((x) => x !== i))} className="text-muted hover:text-rose-600"><X className="h-3 w-3" /></button></span>)}
      </div>
      <div className="flex gap-2 max-w-md"><input className="input" value={novo} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={placeholder} /><button className="btn-outline" onClick={add}><Plus className="h-4 w-4" /></button></div>
    </>
  );
}

function PDVConfig() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const p = settings.pdv;
  const set = (patch: Partial<S['pdv']>) => setSettings((s) => ({ ...s, pdv: { ...s.pdv, ...patch } }));
  const exemplo = parcelamento(settings, 1000);
  return (
    <Partes partes={[{ id: 'taxas', label: 'Taxas da maquininha', icon: CreditCard }, { id: 'regrasVenda', label: 'Regras de venda', icon: ShieldCheck }]}>{(parte) => parte === 'taxas' ? (
      <Section title="Taxas da maquininha" desc="Usadas para calcular o parcelamento com juros repassados ao cliente" icon={CreditCard}>
        <div className="grid md:grid-cols-3 gap-4 mb-5">
          <Field label="Taxa débito (%)"><input className="input" type="number" step="0.01" value={p.taxaDebito} onChange={(e) => set({ taxaDebito: Number(e.target.value) })} /></Field>
          <Field label="Parcelas sem juros (até)"><input className="input" type="number" min={1} max={12} value={p.parcelasSemJuros} onChange={(e) => set({ parcelasSemJuros: Number(e.target.value) })} /></Field>
          <Field label="Máximo de parcelas"><input className="input" type="number" min={1} max={12} value={p.parcelasMax} onChange={(e) => set({ parcelasMax: Number(e.target.value) })} /></Field>
        </div>
        <span className="label">Taxa do crédito por número de parcelas (%)</span>
        <div className="grid grid-cols-4 md:grid-cols-6 gap-2">
          {p.taxasCredito.map((t, i) => (
            <label key={i} className="block"><span className="text-[11px] text-muted font-semibold">{i + 1}x</span><input className="input !h-9" type="number" step="0.01" value={t} onChange={(e) => set({ taxasCredito: p.taxasCredito.map((x, j) => (j === i ? Number(e.target.value) : x)) })} /></label>
          ))}
        </div>
        <div className="mt-5"><Toggle checked={p.repassarJuros} onChange={(v) => set({ repassarJuros: v })} label="Repassar juros ao cliente" desc="O valor parcelado é ajustado para que a loja receba o valor integral." /></div>
        <div className="mt-5 rounded-xl bg-surface-2 border border-line p-4">
          <span className="label">Simulação para {money(1000)}</span>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2 text-xs">{exemplo.map((x) => <div key={x.n}><b>{x.n}x</b> {money(x.parcela)}<div className="text-muted">{money(x.total)}</div></div>)}</div>
        </div>
      </Section>
    ) : (
      <Section title="Regras de venda" icon={CreditCard}>
        <Field label="Desconto máximo para vendedores (%)" className="max-w-xs"><input className="input" type="number" min={0} max={100} value={p.descontoMaxPct} onChange={(e) => set({ descontoMaxPct: Number(e.target.value) })} /></Field>
      </Section>
    )}</Partes>
  );
}

function UsuariosConfig() {
  const { usuarios, upsert } = useStore();
  const eu = useUsuario()!;
  const [edit, setEdit] = useState<Usuario | null>(null);
  return (
    <Section title="Usuários" desc="Cada colaborador entra com seu PIN. As permissões dependem do perfil." icon={Users}
      actions={<button className="btn-primary btn-sm" onClick={() => setEdit({ id: uid(), nome: '', pin: '', role: 'vendedor', comissaoVenda: 0, comissaoServico: 0, ativo: true })}><Plus className="h-3.5 w-3.5" /> Novo usuário</button>}>
      <div className="divide-y divide-line/70">
        {usuarios.map((u) => (
          <div key={u.id} data-usuario={u.id === eu.id ? 'eu' : u.id} className={cx('flex items-center gap-3 py-3', !u.ativo && 'opacity-50')}>
            <Avatar name={u.nome} />
            <div className="flex-1"><div className="font-semibold">{u.nome} {u.id === eu.id && <span className="chip bg-brand/10 text-brand-ink ml-1">você</span>}</div><div className="text-xs text-muted">{ROLES[u.role]} • comissão vendas {u.comissaoVenda}% • serviços {u.comissaoServico}%</div></div>
            <button className="btn-outline btn-sm" aria-label={`Editar ${u.nome}`} onClick={() => setEdit(u)}>Editar</button>
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-xl bg-surface-2 border border-line p-4 text-xs text-muted grid md:grid-cols-4 gap-3">
        <div><b className="text-ink">Administrador</b><br />Acesso total, configurações e licença.</div>
        <div><b className="text-ink">Gerente</b><br />Tudo, exceto configurações do sistema.</div>
        <div><b className="text-ink">Vendedor</b><br />PDV, vendas, clientes e OS.</div>
        <div><b className="text-ink">Técnico</b><br />OS, garantias e estoque (consulta).</div>
      </div>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={usuarios.some((x) => x.id === edit.id) ? 'Editar usuário' : 'Novo usuário'} icon={Users}
          footer={<><button className="btn-ghost" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" onClick={() => {
            if (!edit.nome.trim()) return toast.error('Informe o nome.');
            if (!/^\d{4,6}$/.test(edit.pin)) return toast.error('PIN deve ter 4 a 6 números.');
            if (usuarios.some((x) => x.id !== edit.id && x.pin === edit.pin)) return toast.error('Este PIN já está em uso.');
            if (edit.id === eu.id && (edit.role !== 'admin' || !edit.ativo)) return toast.error('Você não pode remover seu próprio acesso de administrador.');
            upsert('usuarios', edit);
            setEdit(null);
            toast.success('Usuário salvo.');
          }}>Salvar</button></>}>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Nome" className="col-span-2"><input className="input" autoFocus value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} /></Field>
            <Field label="PIN de acesso (4 a 6 números)"><input className="input tracking-[.4em]" inputMode="numeric" maxLength={6} value={edit.pin} onChange={(e) => setEdit({ ...edit, pin: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Perfil"><select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>{(Object.keys(ROLES) as Role[]).map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}</select></Field>
            <Field label="Comissão sobre vendas (%)"><input className="input" type="number" step="0.1" value={edit.comissaoVenda} onChange={(e) => setEdit({ ...edit, comissaoVenda: Number(e.target.value) })} /></Field>
            <Field label="Comissão sobre lucro de serviços (%)"><input className="input" type="number" step="0.1" value={edit.comissaoServico} onChange={(e) => setEdit({ ...edit, comissaoServico: Number(e.target.value) })} /></Field>
            <div className="col-span-2"><Toggle checked={edit.ativo} onChange={(v) => setEdit({ ...edit, ativo: v })} label="Usuário ativo" /></div>
          </div>
        </Modal>
      )}
    </Section>
  );
}

function DadosConfig() {
  const st = useStore();
  const eu = useUsuario()!;
  const exportar = async () => {
    const json = st.exportJSON();
    const d = desktop();
    if (d) {
      const p = await d.db.exportBackup(json);
      if (p) toast.success('Backup salvo em ' + p);
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      a.download = `celltech-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    }
  };
  const importar = async () => {
    let raw: string | null = null;
    const d = desktop();
    if (d) raw = await d.db.importBackup();
    else
      raw = await new Promise<string | null>((resolve) => {
        const i = document.createElement('input');
        i.type = 'file';
        i.accept = '.json';
        i.onchange = async () => resolve(i.files?.[0] ? await i.files[0].text() : null);
        i.click();
      });
    if (!raw) return;
    try {
      const data = JSON.parse(raw);
      if (!data.settings) throw new Error('arquivo inválido');
      if (!(await confirmDialog({ title: 'Restaurar este backup?', text: 'Todos os dados atuais serão substituídos pelos do arquivo.', confirm: 'Restaurar', danger: true }))) return;
      st.replaceAll(data);
      toast.success('Backup restaurado.');
    } catch (e) {
      toast.error('Não foi possível ler o backup: ' + (e as Error).message);
    }
  };
  return (
    <>
      <Section title="Backup" desc={isDesktop() ? 'O aplicativo também faz backup automático diário (últimos 30 dias).' : 'No navegador os dados ficam salvos neste computador. Faça backups regularmente.'} icon={Database}>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={exportar}><Download className="h-4 w-4" /> Exportar backup</button>
          <button className="btn-outline" onClick={importar}><Upload className="h-4 w-4" /> Restaurar backup</button>
          {isDesktop() && <button className="btn-outline" onClick={() => desktop()!.app.openPath('backups')}><FolderOpen className="h-4 w-4" /> Pasta de backups automáticos</button>}
          {isDesktop() && <button className="btn-outline" onClick={() => desktop()!.app.openPath('dados')}><FolderOpen className="h-4 w-4" /> Pasta de dados</button>}
        </div>
      </Section>
      <Section title="Demonstração e limpeza" icon={Trash2}>
        <div className="flex flex-wrap gap-2">
          <button className="btn-outline" onClick={async () => {
            if (!(await confirmDialog({ title: 'Carregar dados de demonstração?', text: 'Clientes, produtos, vendas e OS atuais serão substituídos por dados de exemplo. Configurações e usuários atuais são mantidos.', confirm: 'Carregar demo', danger: true }))) return;
            const s = useStore.getState();
            const demo = gerarDemo(s, eu);
            s.replaceAll({ ...JSON.parse(s.exportJSON()), ...demo, usuarios: [...s.usuarios, ...demo.usuarios!.filter((u) => u.id !== eu.id)], settings: s.settings });
            toast.success('Dados de demonstração carregados.');
          }}>Carregar demonstração</button>
          <button className="btn-danger" onClick={async () => {
            if (!(await confirmDialog({ title: 'Apagar todos os registros?', text: 'Clientes, produtos, vendas, OS, lista de pedidos e estoque serão apagados. Configurações, impressoras e usuários são mantidos. Esta ação não pode ser desfeita — faça um backup antes.', confirm: 'Apagar tudo', danger: true }))) return;
            const s = useStore.getState();
            const base = emptyDB();
            s.replaceAll({ ...base, settings: s.settings, usuarios: s.usuarios, impressoras: s.impressoras, kbCustom: s.kbCustom, seq: s.seq });
            toast.success('Registros apagados.');
          }}><Trash2 className="h-4 w-4" /> Zerar registros</button>
        </div>
      </Section>
    </>
  );
}

function LicencaConfig() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const [doc, setDoc] = useState(settings.loja.cnpj);
  const [chave, setChave] = useState(settings.licenca.chave);
  const lic = statusLicenca(settings.loja.cnpj, settings.licenca.chave, settings.licenca.instaladoEm);
  return (
    <Section title="Licença do software" icon={KeyRound}>
      <div className={cx('rounded-2xl p-5 mb-5', lic.ativa ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'bg-amber-500/10 text-amber-800 dark:text-amber-300')}>
        <b className="text-lg">{lic.ativa ? '✔ Licença ativa' : `Versão de avaliação — ${lic.diasRestantes} de ${DIAS_TESTE} dias restantes`}</b>
        <p className="text-sm mt-1">{lic.ativa ? `Licenciado para ${settings.loja.nome} (${settings.loja.cnpj}).` : 'Ative com a chave recebida na compra. A chave é vinculada ao CNPJ/CPF da loja.'}</p>
      </div>
      <div className="grid md:grid-cols-2 gap-4 max-w-2xl">
        <Field label="CNPJ / CPF da loja"><input className="input" value={doc} onChange={(e) => setDoc(maskCPFCNPJ(e.target.value))} /></Field>
        <Field label="Chave de ativação"><input className="input font-mono uppercase" value={chave} onChange={(e) => setChave(e.target.value)} placeholder="CTP-XXXXX-XXXXX-XXXXX-XXXXX" /></Field>
      </div>
      <button className="btn-primary mt-4" onClick={() => {
        if (!validarChave(doc, chave)) return toast.error('Chave inválida para este CNPJ/CPF.');
        setSettings((s) => ({ ...s, loja: { ...s.loja, cnpj: doc }, licenca: { ...s.licenca, chave: chave.trim().toUpperCase() } }));
        toast.success('Licença ativada!');
      }}><KeyRound className="h-4 w-4" /> Ativar</button>
    </Section>
  );
}
