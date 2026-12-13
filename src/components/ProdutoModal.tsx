import { QUALIDADES_PECA } from '../lib/prazo';
import { precoPorMargem, tiposDa } from '../lib/pecas';
import { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, ImagePlus, Package, Smartphone, Tag, Trash2, Wrench, Headphones, Wallet } from 'lucide-react';
import { useEstadoFiscal } from '../lib/fiscal';
import { useStore } from '../lib/store';
import type { Categoria, Produto } from '../lib/types';
import { MARCAS } from '../lib/defaults';
import { fileToDataURL, imeiValido, money, nowISO, onlyDigits, uid } from '../lib/format';
import { GerarTextoIA } from '../ai/recursos';
import { BarraSecoes, Field, Modal, MoneyInput, PainelSecao, Toggle, confirmDialog, cx, toast, useSecoes } from './ui';

export const novoProduto = (p: Partial<Produto> = {}): Produto => ({
  id: uid(), sku: '', codigoBarras: '', nome: '', categoria: 'acessorio', marca: '', modelo: '', custo: 0, preco: 0, estoque: 0, estoqueMin: 0,
  localizacao: '', fotos: [], descricao: '', noCatalogo: false, destaque: false, ativo: true, criadoEm: nowISO(), ...p,
});

const CATS: { id: Categoria; label: string; icon: typeof Package }[] = [
  { id: 'aparelho', label: 'Aparelho', icon: Smartphone },
  { id: 'acessorio', label: 'Acessório', icon: Headphones },
  { id: 'peca', label: 'Peça p/ reparo', icon: Wrench },
  { id: 'servico', label: 'Serviço', icon: Package },
];

export function ProdutoModal({ initial, onClose }: { initial?: Produto; onClose: () => void }) {
  const st = useStore();
  const [p, setP] = useState<Produto>(initial || novoProduto());
  // cadastro em seções: identificação, preço e estoque, nota fiscal, fotos
  const sec = useSecoes<'ident' | 'preco' | 'fiscal' | 'fotos'>(['ident', 'preco', 'fiscal', 'fotos'], 'ident', { url: false });
  const perfis = useEstadoFiscal().estado?.atual?.empresa.perfis || [];
  const fiscal = p.fiscal || {};
  const setFiscal = (k: keyof NonNullable<Produto['fiscal']>, v: string) => setP((x) => ({ ...x, fiscal: { ...x.fiscal, [k]: v || undefined } }));
  const ncmOk = !fiscal.ncm || /^\d{8}$/.test(fiscal.ncm);
  const fotoRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Produto>(k: K, v: Produto[K]) => setP((x) => ({ ...x, [k]: v }));
  const margem = p.preco && p.custo ? ((p.preco - p.custo) / p.preco) * 100 : 0;
  const margemLoja = st.settings.estoque?.margemPadraoPct ?? 100;
  const isNew = !initial;

  const gerarNome = () => {
    if (p.categoria !== 'aparelho') return;
    const nome = [p.modelo || p.marca, p.armazenamento, p.cor, p.condicao === 'novo' ? '(novo)' : p.condicao === 'seminovo' ? '(seminovo)' : ''].filter(Boolean).join(' ');
    if (nome) set('nome', nome);
  };

  const salvar = async () => {
    if (!p.nome.trim()) return toast.error('Informe o nome do produto.'), sec.ir('ident');
    if (!ncmOk) return toast.error('O NCM precisa ter 8 números (ou deixe em branco).'), sec.ir('fiscal');
    if (p.imei && !imeiValido(p.imei) && !(await confirmDialog({ title: 'IMEI parece inválido', text: 'O dígito verificador não confere. Salvar mesmo assim?', confirm: 'Salvar mesmo assim' }))) return;
    let prod = { ...p, nome: p.nome.trim() };
    if (!prod.sku) prod.sku = (prod.categoria === 'aparelho' ? 'AP' : prod.categoria === 'peca' ? 'PC' : prod.categoria === 'servico' ? 'SV' : 'AC') + String(st.nextSeq('sku')).padStart(5, '0');
    if (prod.categoria === 'aparelho' && prod.imei && isNew) prod = { ...prod, estoque: Math.min(prod.estoque || 1, 1) };
    if (isNew) {
      const qtd = prod.estoque;
      st.upsert('produtos', { ...prod, estoque: 0 });
      if (qtd) st.movimentar(prod.id, qtd, 'entrada', { custoUnit: prod.custo, obs: 'Cadastro inicial' });
    } else {
      const diff = prod.estoque - initial!.estoque;
      st.upsert('produtos', { ...prod, estoque: initial!.estoque });
      if (diff) st.movimentar(prod.id, diff, 'ajuste', { obs: 'Ajuste no cadastro' });
    }
    toast.success('Produto salvo.');
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={isNew ? 'Novo produto' : 'Editar produto'} icon={Package} size="lg"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={salvar}>Salvar produto</button></>}>
      <div className="grid grid-cols-4 gap-2 mb-5">
        {CATS.map((c) => (
          <button key={c.id} type="button" onClick={() => setP((x) => ({ ...x, categoria: c.id, tipoPeca: x.categoria === c.id ? x.tipoPeca : undefined }))} className={cx('flex items-center justify-center gap-2 p-3 rounded-xl border text-sm font-semibold transition', p.categoria === c.id ? 'border-brand bg-brand/5 text-brand-ink ring-4 ring-brand/10' : 'border-line hover:bg-surface-2')}>
            <c.icon className="h-4 w-4" /> {c.label}
          </button>
        ))}
      </div>
      <BarraSecoes className="mb-4 !shadow-none" secoes={[
        { id: 'ident', label: 'Identificação', icon: Tag, ok: !!p.nome.trim(), pendente: !p.nome.trim() },
        { id: 'preco', label: 'Preço e estoque', icon: Wallet, ok: p.preco > 0 || p.categoria === 'peca' },
        ...(p.categoria !== 'servico' ? [{ id: 'fiscal' as const, label: 'Nota fiscal', icon: FileText, ok: /^\d{8}$/.test(fiscal.ncm || ''), pendente: !ncmOk }] : []),
        { id: 'fotos', label: 'Fotos e descrição', icon: ImageIcon, ok: p.fotos.length > 0 || !!p.descricao.trim() },
      ]} atual={sec.atual} onChange={sec.ir} />
      <PainelSecao chave={sec.atual} direcao={sec.direcao} className="min-h-[330px]">
        {sec.atual === 'ident' && <div className="grid grid-cols-6 gap-4">
        {p.categoria === 'aparelho' && (
          <>
            <Field label="Marca" className="col-span-2">
              <input className="input" list="pm-marcas" value={p.marca} onChange={(e) => set('marca', e.target.value)} onBlur={gerarNome} />
              <datalist id="pm-marcas">{MARCAS.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
            <Field label="Modelo" className="col-span-2"><input className="input" value={p.modelo} onChange={(e) => set('modelo', e.target.value)} onBlur={gerarNome} /></Field>
            <Field label="Condição" className="col-span-2">
              <select className="input" value={p.condicao || 'seminovo'} onChange={(e) => { set('condicao', e.target.value as Produto['condicao']); }} onBlur={gerarNome}>
                <option value="novo">Novo (lacrado)</option><option value="seminovo">Seminovo</option><option value="vitrine">Vitrine / mostruário</option><option value="recondicionado">Recondicionado</option>
              </select>
            </Field>
            <Field label="Armazenamento" className="col-span-2"><input className="input" list="pm-gb" value={p.armazenamento || ''} onChange={(e) => set('armazenamento', e.target.value)} onBlur={gerarNome} /><datalist id="pm-gb">{['64GB', '128GB', '256GB', '512GB', '1TB'].map((g) => <option key={g} value={g} />)}</datalist></Field>
            <Field label="Cor" className="col-span-2"><input className="input" value={p.cor || ''} onChange={(e) => set('cor', e.target.value)} onBlur={gerarNome} /></Field>
            <Field label="Saúde da bateria (%)" className="col-span-2"><input className="input" type="number" min={0} max={100} value={p.bateria ?? ''} onChange={(e) => set('bateria', e.target.value ? Number(e.target.value) : undefined)} /></Field>
            <Field label="IMEI 1" className="col-span-2" hint={p.imei ? (imeiValido(p.imei) ? '✔ válido' : '✘ inválido') : undefined}><input className="input font-mono" value={p.imei || ''} onChange={(e) => set('imei', onlyDigits(e.target.value).slice(0, 15))} /></Field>
            <Field label="IMEI 2" className="col-span-2"><input className="input font-mono" value={p.imei2 || ''} onChange={(e) => set('imei2', onlyDigits(e.target.value).slice(0, 15))} /></Field>
            <Field label="Nº de série" className="col-span-2"><input className="input font-mono uppercase" value={p.serial || ''} onChange={(e) => set('serial', e.target.value.toUpperCase())} /></Field>
          </>
        )}
        {(p.categoria === 'peca' || p.categoria === 'acessorio') && (
          <Field label={p.categoria === 'peca' ? 'Tipo de peça' : 'Tipo de acessório'} className="col-span-3 md:col-span-2">
            <select className="input" value={p.tipoPeca || ''} onChange={(e) => set('tipoPeca', e.target.value || undefined)} data-tipo-peca>
              <option value="">Escolha…</option>
              {tiposDa(p.categoria).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </Field>
        )}
        {(p.categoria === 'peca' || p.categoria === 'acessorio') && (
          <Field label="Serve no aparelho (modelo)" className="col-span-3 md:col-span-2" hint="Ex.: iPhone 11, Galaxy A32">
            <input className="input" value={p.modelo} onChange={(e) => set('modelo', e.target.value)} data-modelo-compativel />
          </Field>
        )}
        <Field label="Nome / descrição curta *" className="col-span-6 md:col-span-4"><input className="input" value={p.nome} onChange={(e) => set('nome', e.target.value)} /></Field>
        {p.categoria === 'peca' && (
          <Field label="Qualidade da peça" className="col-span-3 md:col-span-2" hint="Sai na etiqueta, na OS e na garantia">
            <input className="input" list="pm-qualidades" value={p.qualidade || ''} onChange={(e) => set('qualidade', e.target.value)} placeholder="Ex.: OLED, Incell, Diamond" data-qualidade-peca />
            <datalist id="pm-qualidades">{QUALIDADES_PECA.map((q) => <option key={q} value={q} />)}</datalist>
          </Field>
        )}
        {p.categoria !== 'aparelho' && <Field label="Marca" className="col-span-3 md:col-span-2"><input className="input" value={p.marca} onChange={(e) => set('marca', e.target.value)} /></Field>}
        <Field label="Código de barras (EAN)" className="col-span-3 md:col-span-2"><input className="input font-mono" value={p.codigoBarras} onChange={(e) => set('codigoBarras', e.target.value)} placeholder="Bipe o leitor aqui" /></Field>
        <Field label="SKU (automático se vazio)" className="col-span-3 md:col-span-2"><input className="input font-mono uppercase" value={p.sku} onChange={(e) => set('sku', e.target.value.toUpperCase())} /></Field>
        <Field label="Localização" className="col-span-3 md:col-span-2"><input className="input" value={p.localizacao} onChange={(e) => set('localizacao', e.target.value)} placeholder="Vitrine, gaveta A1..." /></Field>
        </div>}
        {sec.atual === 'preco' && <div className="grid grid-cols-6 gap-4">
        {/* preço pela margem da loja: preenchido sozinho quando ainda não há preço */}
        <Field label="Custo" className="col-span-3 md:col-span-2"><MoneyInput value={p.custo} onChange={(v) => setP((x) => ({ ...x, custo: v, preco: x.preco ? x.preco : precoPorMargem(v, margemLoja) }))} /></Field>
        <Field label="Preço de venda" className="col-span-3 md:col-span-2"
          hint={<>{margem ? `Margem ${margem.toFixed(1)}% • lucro ${money(p.preco - p.custo)}` : ''}{p.custo > 0 && p.preco !== precoPorMargem(p.custo, margemLoja) && <button type="button" className="ml-1 underline underline-offset-2 text-brand-ink" onClick={() => set('preco', precoPorMargem(p.custo, margemLoja))} data-usar-margem>usar margem {margemLoja}% ({money(precoPorMargem(p.custo, margemLoja))})</button>}</>}>
          <MoneyInput value={p.preco} onChange={(v) => set('preco', v)} />
        </Field>
        {p.categoria !== 'servico' && (
          <>
            <Field label={isNew ? 'Estoque inicial' : 'Estoque atual'} className="col-span-3 md:col-span-1"><input className="input" type="number" value={p.estoque} onChange={(e) => set('estoque', Number(e.target.value))} /></Field>
            <Field label="Estoque mínimo" className="col-span-3 md:col-span-1"><input className="input" type="number" min={0} value={p.estoqueMin} onChange={(e) => set('estoqueMin', Number(e.target.value))} /></Field>
          </>
        )}
        <Field label="Garantia (dias) — vazio usa o padrão" className="col-span-3 md:col-span-2"><input className="input" type="number" min={0} value={p.garantiaDias ?? ''} onChange={(e) => set('garantiaDias', e.target.value === '' ? undefined : Number(e.target.value))} /></Field>
        <Field label="Fornecedor" className="col-span-3 md:col-span-2">
          <select className="input" value={p.fornecedorId || ''} onChange={(e) => set('fornecedorId', e.target.value || undefined)}>
            <option value="">—</option>
            {st.fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </Field>
        </div>}
        {sec.atual === 'fiscal' && <div className="grid grid-cols-6 gap-4" data-produto-fiscal>
        <p className="col-span-6 text-[13px] text-muted">Dados que saem na nota fiscal. O <b>NCM</b> é a classificação do produto (8 números) — peça ao contador ou veja na nota de compra do fornecedor. Sem NCM o produto não entra em nota.</p>
        <Field label="NCM" className="col-span-3 md:col-span-2" hint={!ncmOk ? 'O NCM tem 8 números.' : 'ex.: 8517.13.00 celular · 8504.40.10 carregador'}>
          <input className={cx('input', !ncmOk && 'border-rose-500')} data-produto-ncm inputMode="numeric" value={fiscal.ncm || ''} onChange={(e) => setFiscal('ncm', onlyDigits(e.target.value).slice(0, 8))} placeholder="00000000" />
        </Field>
        <Field label="CEST (se houver)" className="col-span-3 md:col-span-2" hint="7 números — só quando há substituição tributária."><input className="input" inputMode="numeric" value={fiscal.cest || ''} onChange={(e) => setFiscal('cest', onlyDigits(e.target.value).slice(0, 7))} /></Field>
        <Field label="Unidade" className="col-span-2 md:col-span-2"><select className="input" value={fiscal.unidade || 'UN'} onChange={(e) => setFiscal('unidade', e.target.value)}>{['UN', 'PC', 'KIT', 'CX', 'PAR'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Origem da mercadoria" className="col-span-6 md:col-span-3" hint="Está na nota de compra (1º número do CST do fornecedor).">
          <select className="input" data-produto-origem value={fiscal.origem ?? ''} onChange={(e) => setFiscal('origem', e.target.value)}>
            <option value="">Escolha…</option>
            <option value="0">0 — Nacional</option>
            <option value="1">1 — Estrangeira, importação direta</option>
            <option value="2">2 — Estrangeira, comprada no mercado interno</option>
            <option value="3">3 — Nacional com mais de 40% de conteúdo importado</option>
            <option value="5">5 — Nacional com até 40% de conteúdo importado</option>
            <option value="8">8 — Nacional com mais de 70% de conteúdo importado</option>
          </select>
        </Field>
        <Field label="Tributação" className="col-span-6 md:col-span-3" hint="Automático = perfil confirmado pelo contador para a categoria.">
          <select className="input" value={fiscal.perfilId || ''} onChange={(e) => setFiscal('perfilId', e.target.value)}>
            <option value="">Automático pela categoria</option>
            {perfis.filter((x) => x.operacao === 'venda' || x.operacao === 'pecas_os').map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </Field>
        </div>}
        {sec.atual === 'fotos' && <div className="grid grid-cols-6 gap-4">
        <div className="col-span-6">
          <div className="flex items-center justify-between mb-1.5">
            <span className="label !mb-0">Descrição</span>
            <GerarTextoIA label="Escrever anúncio com IA" onTexto={(t) => set('descricao', t)} montar={() => (p.nome.trim() ? {
              system: 'Você escreve descrições curtas e vendedoras para anúncios de celulares e acessórios de uma loja brasileira. Seja honesto: não invente características que não foram informadas. Responda só com o texto (até 3 frases, sem emojis em excesso, sem preço).',
              prompt: `Produto: ${p.nome}\nCategoria: ${p.categoria}\nCondição: ${p.condicao || '-'}\nArmazenamento: ${p.armazenamento || '-'}\nCor: ${p.cor || '-'}\nSaúde da bateria: ${p.bateria ? p.bateria + '%' : '-'}\nGarantia: ${p.garantiaDias ?? 'padrão da loja'} dias\nObservações do vendedor: ${p.descricao || '-'}`,
            } : (toast.error('Informe o nome do produto primeiro.'), null))} />
          </div>
          <textarea className="input" rows={3} value={p.descricao} onChange={(e) => set('descricao', e.target.value)} placeholder="Estado, acessórios inclusos, diferenciais..." />
        </div>
        <div className="col-span-6">
          <span className="label">Fotos</span>
          <div className="flex gap-3 flex-wrap">
            {p.fotos.map((f, i) => (
              <div key={i} className="relative group h-24 w-24 rounded-xl overflow-hidden border border-line">
                <img src={f} className="h-full w-full object-cover" />
                {i === 0 && <span className="absolute bottom-1 left-1 chip bg-brand text-brand-fg !py-0 !px-1.5 text-[9px]">Capa</span>}
                <button type="button" onClick={() => set('fotos', p.fotos.filter((_, j) => j !== i))} className="absolute top-1 right-1 h-6 w-6 rounded-md bg-black/60 text-white opacity-0 group-hover:opacity-100 grid place-items-center"><Trash2 className="h-3 w-3" /></button>
              </div>
            ))}
            <button type="button" onClick={() => fotoRef.current?.click()} className="h-24 w-24 rounded-xl border-2 border-dashed border-line hover:border-brand text-muted hover:text-brand-ink grid place-items-center"><ImagePlus className="h-6 w-6" /></button>
            <input ref={fotoRef} type="file" accept="image/*" multiple hidden onChange={async (e) => {
              const urls = await Promise.all(Array.from(e.target.files || []).map((f) => fileToDataURL(f, 900, 0.82)));
              set('fotos', [...p.fotos, ...urls]);
              e.target.value = '';
            }} />
          </div>
        </div>
        <div className="col-span-6 pt-2">
          <Toggle checked={p.ativo} onChange={(v) => set('ativo', v)} label="Ativo" desc="Inativos não aparecem nas buscas" />
        </div>
        </div>}
      </PainelSecao>
    </Modal>
  );
}
