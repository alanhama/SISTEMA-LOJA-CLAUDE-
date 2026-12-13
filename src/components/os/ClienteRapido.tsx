import { useMemo, useState } from 'react';
import { Search, UserCheck, X } from 'lucide-react';
import { useStore } from '../../lib/store';
import { maskPhone, onlyDigits } from '../../lib/format';
import { ClientePicker } from '../ClientePicker';
import { Avatar, Field } from '../ui';

export interface ClienteNovo {
  nome: string;
  telefone: string;
}

/**
 * Cliente da OS nova sem cadastro completo: só nome e telefone (o cliente é criado ao abrir a OS e já entra no CRM).
 * Se o telefone já for de um cliente, oferece usar o cadastro existente; também dá para buscar um cliente da lista.
 */
export function ClienteRapido({ clienteId, novo, onNovo, onEscolher }: {
  clienteId: string;
  novo: ClienteNovo;
  onNovo: (n: ClienteNovo) => void;
  onEscolher: (id: string) => void;
}) {
  const clientes = useStore((s) => s.clientes);
  const [buscar, setBuscar] = useState(false);
  const sel = clientes.find((c) => c.id === clienteId);
  const tel = onlyDigits(novo.telefone);
  // mesmo número (os 8 últimos dígitos bastam: com ou sem DDD/9)
  const existente = useMemo(() => (tel.length >= 8 ? clientes.find((c) => onlyDigits(c.telefone).slice(-8) === tel.slice(-8)) : undefined), [tel, clientes]);

  if (sel)
    return (
      <div className="flex items-center gap-3 p-3 rounded-xl border border-line bg-surface-2 max-w-xl" data-cliente-escolhido>
        <Avatar name={sel.nome} className="h-11 w-11" />
        <div className="flex-1 min-w-0">
          <div className="font-semibold truncate">{sel.nome}</div>
          <div className="text-xs text-muted">{sel.telefone ? maskPhone(sel.telefone) : 'sem telefone'}</div>
        </div>
        <button type="button" className="btn-ghost btn-sm" onClick={() => onEscolher('')}><X className="h-3.5 w-3.5" /> Trocar</button>
      </div>
    );

  if (buscar)
    return (
      <div className="max-w-3xl space-y-2">
        <ClientePicker value={undefined} onChange={(v) => v && onEscolher(v)} />
        <button type="button" className="btn-ghost btn-sm" onClick={() => setBuscar(false)}>Voltar: só nome e telefone</button>
      </div>
    );

  return (
    <div className="max-w-xl space-y-3" data-cliente-rapido>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Telefone / WhatsApp"><input className="input" inputMode="tel" autoFocus value={maskPhone(novo.telefone)} onChange={(e) => onNovo({ ...novo, telefone: onlyDigits(e.target.value).slice(0, 11) })} placeholder="(00) 00000-0000" data-cliente-telefone /></Field>
        <Field label="Nome do cliente *"><input className="input" value={novo.nome} onChange={(e) => onNovo({ ...novo, nome: e.target.value })} placeholder="Ex.: Maria Souza" data-cliente-nome /></Field>
      </div>
      {existente && (
        <button type="button" onClick={() => onEscolher(existente.id)} className="w-full flex items-center gap-3 rounded-xl border border-brand/40 bg-brand/[0.05] px-3 py-2 text-left" data-cliente-existente>
          <UserCheck className="h-4 w-4 text-brand-ink shrink-0" />
          <span className="flex-1 text-[13px]">Este número já é de <b>{existente.nome}</b> — usar o cadastro dele</span>
        </button>
      )}
      <p className="text-xs text-muted">O cliente é cadastrado sozinho ao abrir a OS (e aparece em Clientes & CRM). O resto do cadastro dá para completar depois.</p>
      <button type="button" className="btn-ghost btn-sm" onClick={() => setBuscar(true)} data-buscar-cliente><Search className="h-3.5 w-3.5" /> Buscar cliente já cadastrado</button>
    </div>
  );
}
