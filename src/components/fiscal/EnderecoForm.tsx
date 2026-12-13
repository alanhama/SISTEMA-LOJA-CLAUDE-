import { useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import type { EnderecoCompleto } from '../../lib/types';
import { fiscalApi } from '../../lib/fiscal';
import { Field, toast } from '../ui';

export const enderecoVazio = (): EnderecoCompleto => ({ logradouro: '', numero: '', bairro: '', municipio: '', uf: '', cep: '' });
export const enderecoCompleto = (e?: EnderecoCompleto) => !!e && !!e.logradouro.trim() && !!e.numero.trim() && !!e.bairro.trim() && !!e.municipio.trim() && e.uf.length === 2 && e.cep.replace(/\D/g, '').length === 8;

/** Endereço em campos separados (exigido em NF-e e na nota de entrada de usado). O CEP preenche o resto. */
export function EnderecoForm({ value, onChange }: { value?: EnderecoCompleto; onChange: (e: EnderecoCompleto) => void }) {
  const e = value || enderecoVazio();
  const [buscando, setBuscando] = useState(false);
  const emBusca = useRef('');
  const set = (k: keyof EnderecoCompleto, v: string) => onChange({ ...e, [k]: v });
  const buscar = async (cep = e.cep) => {
    const d = cep.replace(/\D/g, '');
    if (d.length !== 8 || emBusca.current === d) return; // blur + clique na lupa: busca uma vez só
    emBusca.current = d;
    const api = fiscalApi();
    setBuscando(true);
    try {
      if (api) {
        const r = await api.consultarCep(d);
        if (!r.ok) return toast.error(r.erro);
        onChange({ ...e, ...r.dados, cep: d, numero: e.numero, complemento: e.complemento || r.dados.complemento });
      } else {
        const r = await fetch(`https://viacep.com.br/ws/${d}/json/`).then((x) => x.json()).catch(() => null);
        if (!r || r.erro) return toast.error('CEP não encontrado.');
        onChange({ ...e, cep: d, logradouro: r.logradouro || e.logradouro, bairro: r.bairro || e.bairro, municipio: r.localidade || e.municipio, uf: r.uf || e.uf, codigoMunicipio: r.ibge || e.codigoMunicipio });
      }
    } finally {
      emBusca.current = '';
      setBuscando(false);
    }
  };
  return (
    <div className="grid grid-cols-6 gap-3" data-endereco-form>
      <Field label="CEP" className="col-span-3 md:col-span-2">
        <div className="flex gap-1.5">
          <input className="input" inputMode="numeric" value={e.cep} onChange={(ev) => set('cep', ev.target.value.replace(/\D/g, '').slice(0, 8))} onBlur={() => !e.logradouro && buscar()} data-endereco-cep />
          <button type="button" className="btn-ghost btn-icon shrink-0" aria-label="Buscar CEP" onClick={() => buscar()}>{buscando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}</button>
        </div>
      </Field>
      <Field label="Rua / avenida" className="col-span-6 md:col-span-4"><input className="input" value={e.logradouro} onChange={(ev) => set('logradouro', ev.target.value)} data-endereco-rua /></Field>
      <Field label="Número" className="col-span-2 md:col-span-1"><input className="input" value={e.numero} onChange={(ev) => set('numero', ev.target.value)} data-endereco-numero /></Field>
      <Field label="Complemento" className="col-span-4 md:col-span-2"><input className="input" value={e.complemento || ''} onChange={(ev) => set('complemento', ev.target.value)} /></Field>
      <Field label="Bairro" className="col-span-6 md:col-span-3"><input className="input" value={e.bairro} onChange={(ev) => set('bairro', ev.target.value)} data-endereco-bairro /></Field>
      <Field label="Cidade" className="col-span-4 md:col-span-4"><input className="input" value={e.municipio} onChange={(ev) => set('municipio', ev.target.value)} data-endereco-cidade /></Field>
      <Field label="UF" className="col-span-2 md:col-span-2"><input className="input uppercase" maxLength={2} value={e.uf} onChange={(ev) => set('uf', ev.target.value.toUpperCase())} data-endereco-uf /></Field>
    </div>
  );
}
