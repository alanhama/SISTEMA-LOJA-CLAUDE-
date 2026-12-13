import { useRef } from 'react';
import { ImagePlus, Trash2, Check } from 'lucide-react';
import type { DadosLoja } from '../lib/types';
import { fileToDataURL, maskCEP, maskCPFCNPJ, maskPhone } from '../lib/format';
import { PALETA_SUGERIDA, brandTokens, contrastOn } from '../lib/theme';
import { Field, toast } from './ui';

export function LogoUpload({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Selecione uma imagem (PNG, JPG, SVG ou WEBP).');
    onChange(await fileToDataURL(f, 600, 0.92));
  };
  return (
    <div className="flex items-center gap-5">
      <div
        onClick={() => ref.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pick(e.dataTransfer.files[0]);
        }}
        className="h-32 w-56 rounded-2xl border-2 border-dashed border-line hover:border-brand bg-surface-2 grid place-items-center cursor-pointer transition overflow-hidden bg-grid">
        {value ? (
          <img src={value} className="max-h-28 max-w-[13rem] object-contain" />
        ) : (
          <div className="text-center text-muted">
            <ImagePlus className="h-8 w-8 mx-auto mb-1" />
            <span className="text-xs font-semibold">Clique ou arraste sua logo</span>
          </div>
        )}
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Logo da loja</p>
        <p className="text-xs text-muted max-w-xs">PNG com fundo transparente fica melhor. Ela aparece no sistema e em todas as impressões: OS, etiquetas, garantias e cupons.</p>
        <div className="flex gap-2">
          <button type="button" className="btn-outline btn-sm" onClick={() => ref.current?.click()}><ImagePlus className="h-3.5 w-3.5" /> Escolher arquivo</button>
          {value && <button type="button" className="btn-ghost btn-sm text-rose-700 dark:text-rose-400" onClick={() => onChange('')}><Trash2 className="h-3.5 w-3.5" /> Remover</button>}
        </div>
      </div>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PALETA_SUGERIDA.map((c) => (
        <button key={c} type="button" data-cor={c} aria-label={`Cor ${c}`} aria-pressed={value.toLowerCase() === c} onClick={() => onChange(c)} className="h-9 w-9 rounded-xl grid place-items-center shadow-sm ring-offset-2 ring-offset-surface transition hover:scale-110" style={{ background: c, boxShadow: value === c ? `0 0 0 2px ${c}` : undefined }}>
          {value.toLowerCase() === c && <Check className="h-4 w-4" style={{ color: contrastOn(c) }} />}
        </button>
      ))}
      <label className="h-9 px-3 rounded-xl border border-line flex items-center gap-2 text-xs font-semibold cursor-pointer hover:bg-surface-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-5 w-5 rounded border-0 p-0 bg-transparent cursor-pointer" />
        Personalizada
      </label>
    </div>
  );
}

export function DadosLojaForm({ loja, onChange }: { loja: DadosLoja; onChange: (l: DadosLoja) => void }) {
  const set = (k: keyof DadosLoja, v: string) => onChange({ ...loja, [k]: v });
  return (
    <div className="grid grid-cols-6 gap-4">
      <Field label="Nome da loja (aparece nas impressões) *" className="col-span-6 md:col-span-4">
        <input className="input" value={loja.nome} onChange={(e) => set('nome', e.target.value)} placeholder="Ex.: iCenter Assistência" />
      </Field>
      <Field label="CNPJ / CPF" className="col-span-6 md:col-span-2">
        <input className="input" value={loja.cnpj} onChange={(e) => set('cnpj', maskCPFCNPJ(e.target.value))} />
      </Field>
      <Field label="Slogan / subtítulo" className="col-span-6 md:col-span-3">
        <input className="input" value={loja.slogan} onChange={(e) => set('slogan', e.target.value)} />
      </Field>
      <Field label="Razão social" className="col-span-6 md:col-span-3">
        <input className="input" value={loja.razaoSocial} onChange={(e) => set('razaoSocial', e.target.value)} />
      </Field>
      <Field label="Telefone" className="col-span-3 md:col-span-2">
        <input className="input" value={maskPhone(loja.telefone)} onChange={(e) => set('telefone', e.target.value.replace(/\D/g, ''))} />
      </Field>
      <Field label="WhatsApp (gera QR Code nas impressões)" className="col-span-3 md:col-span-2">
        <input className="input" value={maskPhone(loja.whatsapp)} onChange={(e) => set('whatsapp', e.target.value.replace(/\D/g, ''))} />
      </Field>
      <Field label="Instagram" className="col-span-6 md:col-span-2">
        <input className="input" value={loja.instagram} onChange={(e) => set('instagram', e.target.value)} placeholder="@sualoja" />
      </Field>
      <Field label="Endereço" className="col-span-6 md:col-span-3">
        <input className="input" value={loja.endereco} onChange={(e) => set('endereco', e.target.value)} placeholder="Rua, número, bairro" />
      </Field>
      <Field label="Cidade" className="col-span-3 md:col-span-1">
        <input className="input" value={loja.cidade} onChange={(e) => set('cidade', e.target.value)} />
      </Field>
      <Field label="UF" className="col-span-1 md:col-span-1">
        <input className="input uppercase" maxLength={2} value={loja.uf} onChange={(e) => set('uf', e.target.value.toUpperCase())} />
      </Field>
      <Field label="CEP" className="col-span-2 md:col-span-1">
        <input className="input" value={loja.cep} onChange={(e) => set('cep', maskCEP(e.target.value))} />
      </Field>
      <Field label="E-mail" className="col-span-6 md:col-span-3">
        <input className="input" value={loja.email} onChange={(e) => set('email', e.target.value)} />
      </Field>
      <Field label="Site" className="col-span-6 md:col-span-3">
        <input className="input" value={loja.site} onChange={(e) => set('site', e.target.value)} />
      </Field>
    </div>
  );
}

/** Miniatura de como o cabeçalho sai impresso. */
export function PreviewImpressao({ loja, logo, cor: corBase }: { loja: DadosLoja; logo: string; cor: string }) {
  const t = brandTokens(corBase, false);
  const cor = `rgb(${t.ink.join(',')})`;
  const fill = `rgb(${t.brand.join(',')})`;
  return (
    <div className="rounded-2xl border border-line bg-white text-[#111] p-5 shadow-card">
      <div className="flex items-center justify-between gap-4 pb-3" style={{ borderBottom: `3px solid ${fill}` }}>
        <div className="flex items-center gap-3 min-w-0">
          {logo ? <img src={logo} className="max-h-14 max-w-[120px] object-contain" /> : <div className="h-12 w-12 rounded-lg" style={{ background: fill }} />}
          <div className="min-w-0">
            <div className="font-extrabold text-lg truncate" style={{ color: cor }}>{loja.nome || 'Nome da loja'}</div>
            <div className="text-[11px] text-gray-500 truncate">{loja.slogan}</div>
            <div className="text-[10px] text-gray-500 truncate">{[loja.cnpj && `CNPJ ${loja.cnpj}`, loja.whatsapp && `WhatsApp ${maskPhone(loja.whatsapp)}`].filter(Boolean).join(' • ')}</div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-xs font-extrabold uppercase">Ordem de serviço</div>
          <div className="text-xl font-extrabold" style={{ color: cor }}>Nº 001024</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-3">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-lg border border-gray-200 p-2">
            <div className="text-[9px] font-bold uppercase" style={{ color: cor }}>{i ? 'Aparelho' : 'Cliente'}</div>
            <div className="h-2 bg-gray-200 rounded mt-1.5 w-3/4" />
            <div className="h-2 bg-gray-100 rounded mt-1 w-1/2" />
          </div>
        ))}
      </div>
      <div className="mt-2 h-6 rounded" style={{ background: fill }} />
    </div>
  );
}
