import { useMemo, useState } from 'react';
import { MessageCircle, Phone, UserPlus, X } from 'lucide-react';
import { useStore } from '../lib/store';
import type { Cliente } from '../lib/types';
import { maskCPFCNPJ, maskPhone, matches, nowISO, uid, whatsappLink, fillTemplate } from '../lib/format';
import { openExternal } from '../lib/bridge';
import { Avatar, Field, Modal, SearchBox, toast } from './ui';
import { EnderecoForm, enderecoCompleto } from './fiscal/EnderecoForm';

export const novoCliente = (p: Partial<Cliente> = {}): Cliente => ({
  id: uid(), nome: '', cpf: '', telefone: '', email: '', nascimento: '', endereco: '', cidade: '', observacoes: '', tags: [], origem: '', etapa: 'cliente', criadoEm: nowISO(), interacoes: [], ...p,
});

export function ClienteForm({ value, onChange }: { value: Cliente; onChange: (c: Cliente) => void }) {
  const set = <K extends keyof Cliente>(k: K, v: Cliente[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid grid-cols-6 gap-4">
      <Field label="Nome completo *" className="col-span-6 md:col-span-4"><input className="input" autoFocus value={value.nome} onChange={(e) => set('nome', e.target.value)} /></Field>
      <Field label="CPF / CNPJ" className="col-span-6 md:col-span-2"><input className="input" value={maskCPFCNPJ(value.cpf)} onChange={(e) => set('cpf', e.target.value.replace(/\D/g, ''))} /></Field>
      <Field label="Celular / WhatsApp *" className="col-span-3 md:col-span-2"><input className="input" value={maskPhone(value.telefone)} onChange={(e) => set('telefone', e.target.value.replace(/\D/g, ''))} /></Field>
      <Field label="E-mail" className="col-span-3 md:col-span-2"><input className="input" value={value.email} onChange={(e) => set('email', e.target.value)} /></Field>
      <Field label="Nascimento" className="col-span-3 md:col-span-2"><input className="input" type="date" value={value.nascimento} onChange={(e) => set('nascimento', e.target.value)} /></Field>
      <Field label="Endereço" className="col-span-6 md:col-span-4"><input className="input" value={value.endereco} onChange={(e) => set('endereco', e.target.value)} /></Field>
      <Field label="Cidade" className="col-span-3 md:col-span-2"><input className="input" value={value.cidade} onChange={(e) => set('cidade', e.target.value)} /></Field>
      <Field label="Como conheceu a loja" className="col-span-3 md:col-span-3">
        <select className="input" value={value.origem} onChange={(e) => set('origem', e.target.value)}>
          <option value="">—</option>
          {['Instagram', 'Facebook', 'Google', 'Indicação', 'Passou na loja', 'WhatsApp', 'TikTok', 'Outro'].map((o) => <option key={o}>{o}</option>)}
        </select>
      </Field>
      <Field label="Tags (separe por vírgula)" className="col-span-6 md:col-span-3"><input className="input" value={value.tags.join(', ')} onChange={(e) => set('tags', e.target.value.split(',').map((t) => t.trim()).filter(Boolean))} placeholder="iPhone, revendedor, VIP" /></Field>
      <Field label="Observações" className="col-span-6"><textarea className="input" rows={2} value={value.observacoes} onChange={(e) => set('observacoes', e.target.value)} /></Field>
      <details className="col-span-6 rounded-xl border border-line px-4 py-3" open={!!value.fiscal?.endereco?.logradouro} data-cliente-fiscal>
        <summary className="cursor-pointer text-[13.5px] font-medium">
          Endereço para nota fiscal {enderecoCompleto(value.fiscal?.endereco) ? <span className="text-muted font-normal">— completo</span> : <span className="text-muted font-normal">— necessário para NF-e (empresa, outro estado, compra de usado)</span>}
        </summary>
        <div className="mt-3">
          <EnderecoForm value={value.fiscal?.endereco} onChange={(endereco) => onChange({ ...value, fiscal: { ...value.fiscal, endereco }, cidade: value.cidade || endereco.municipio, endereco: value.endereco || [endereco.logradouro, endereco.numero, endereco.bairro].filter(Boolean).join(', ') })} />
          {value.cpf.replace(/\D/g, '').length === 14 && (
            <Field label="Inscrição estadual (só empresa contribuinte)" className="mt-3 max-w-xs" hint="Com IE, a venda sai em NF-e, não em NFC-e.">
              <input className="input" value={value.fiscal?.inscricaoEstadual || ''} onChange={(e) => onChange({ ...value, fiscal: { ...value.fiscal, inscricaoEstadual: e.target.value.replace(/[^\dA-Za-z]/g, '') } })} />
            </Field>
          )}
        </div>
      </details>
    </div>
  );
}

export function ClienteModal({ open, onClose, initial, preset, onSaved }: { open: boolean; onClose: () => void; initial?: Cliente; preset?: Partial<Cliente>; onSaved?: (c: Cliente) => void }) {
  const upsert = useStore((s) => s.upsert);
  const [c, setC] = useState<Cliente>(initial || novoCliente(preset));
  const salvar = () => {
    if (!c.nome.trim()) return toast.error('Informe o nome do cliente.');
    upsert('clientes', { ...c, nome: c.nome.trim() });
    toast.success('Cliente salvo.');
    onSaved?.(c);
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Editar cliente' : 'Novo cliente'} icon={UserPlus} size="lg"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={salvar}>Salvar cliente</button></>}>
      <ClienteForm value={c} onChange={setC} />
    </Modal>
  );
}

export function ClientePicker({ value, onChange, allowEmpty }: { value?: string; onChange: (id: string | undefined) => void; allowEmpty?: boolean }) {
  const clientes = useStore((s) => s.clientes);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [novo, setNovo] = useState(false);
  const sel = clientes.find((c) => c.id === value);
  const res = useMemo(() => (q ? clientes.filter((c) => matches(q, c.nome, c.telefone, c.cpf)).slice(0, 8) : clientes.slice(0, 8)), [q, clientes]);

  if (sel)
    return (
      <div className="flex items-center gap-3 p-3 rounded-xl border border-line bg-surface-2">
        <Avatar name={sel.nome} className="h-11 w-11" />
        <div className="flex-1 min-w-0">
          <div className="font-semibold truncate">{sel.nome}</div>
          <div className="text-xs text-muted flex gap-3"><span className="flex items-center gap-1"><Phone className="h-3 w-3" />{maskPhone(sel.telefone) || '—'}</span>{sel.cpf && <span>{maskCPFCNPJ(sel.cpf)}</span>}</div>
        </div>
        {sel.telefone && <button type="button" className="btn-icon btn-ghost text-emerald-700 dark:text-emerald-400" title="WhatsApp" onClick={() => openExternal(whatsappLink(sel.telefone, fillTemplate('Olá {nome}!', { nome: sel.nome.split(' ')[0] })))}><MessageCircle className="h-4 w-4" /></button>}
        <button type="button" className="btn-icon btn-ghost" onClick={() => onChange(undefined)} title="Trocar cliente"><X className="h-4 w-4" /></button>
      </div>
    );

  return (
    <div className="relative">
      <div className="flex gap-2">
        <SearchBox className="flex-1" value={q} onChange={(v) => { setQ(v); setOpen(true); }} placeholder={allowEmpty ? 'Consumidor final — buscar cliente (nome, telefone, CPF)' : 'Buscar cliente por nome, telefone ou CPF'} />
        <button type="button" className="btn-outline" onClick={() => setNovo(true)}><UserPlus className="h-4 w-4" /> Novo</button>
      </div>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute z-20 left-0 right-0 top-12 card shadow-pop p-1.5 max-h-72 overflow-y-auto animate-scale-in">
            {res.map((c) => (
              <button type="button" key={c.id} onClick={() => { onChange(c.id); setOpen(false); setQ(''); }} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-surface-2 text-left">
                <Avatar name={c.nome} className="h-8 w-8" />
                <span className="flex-1 min-w-0"><span className="block text-sm font-semibold truncate">{c.nome}</span><span className="block text-xs text-muted">{maskPhone(c.telefone)}</span></span>
              </button>
            ))}
            {!res.length && (
              <button type="button" onClick={() => setNovo(true)} className="w-full px-3 py-4 text-sm text-muted hover:bg-surface-2 rounded-lg">Nenhum cliente encontrado. <b className="text-brand-ink">Cadastrar "{q}"</b></button>
            )}
          </div>
        </>
      )}
      {novo && <ClienteModal open onClose={() => setNovo(false)} preset={/^\d[\d\s()-]*$/.test(q.trim()) ? { telefone: q.replace(/\D/g, '') } : { nome: q }} onSaved={(c) => { onChange(c.id); setOpen(false); setQ(''); }} key={q} />}
    </div>
  );
}
