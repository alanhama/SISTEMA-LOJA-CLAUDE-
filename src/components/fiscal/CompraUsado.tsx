import { useState } from 'react';
import { HandCoins, Loader2, Printer, Smartphone, User } from 'lucide-react';
import { useStore, useUsuario } from '../../lib/store';
import type { CompraUsado, EnderecoCompleto, FormaPagamento } from '../../lib/types';
import { cpfValido } from '../../../electron/fiscal/validacao';
import { imeiValido, maskCPFCNPJ, maskPhone, money } from '../../lib/format';
import { FORMAS_PAGAMENTO, MARCAS } from '../../lib/defaults';
import { compraIn, fiscalApi, usuarioAcao, useEstadoFiscal, type Pendencia } from '../../lib/fiscal';
import { imprimirTermoCompra } from '../../print/acoes';
import { EnderecoForm, enderecoCompleto } from './EnderecoForm';
import { Field, Modal, MoneyInput, cx, toast } from '../ui';

/**
 * Compra de aparelho usado de pessoa física: registra a compra (entra no estoque UMA vez, como seminovo em
 * triagem, e lança a despesa), imprime o termo de procedência e, se a loja emite NF-e, a nota de ENTRADA.
 */
export function CompraUsadoModal({ onClose }: { onClose: () => void }) {
  const st = useStore();
  const u = usuarioAcao(useUsuario());
  const fiscal = useEstadoFiscal().estado?.atual?.empresa;
  const [clienteId, setClienteId] = useState('');
  const [vend, setVend] = useState({ nome: '', cpf: '', rg: '', telefone: '', endereco: undefined as EnderecoCompleto | undefined });
  const [ap, setAp] = useState({ marca: 'Apple', modelo: '', armazenamento: '', cor: '', imei: '', bateria: 0, ncm: '85171300' });
  const [valor, setValor] = useState(0);
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const [obs, setObs] = useState('');
  const [declara, setDeclara] = useState(false);
  const [feita, setFeita] = useState<CompraUsado | null>(null);
  const [emitindo, setEmitindo] = useState(false);
  const [pend, setPend] = useState<Pendencia[]>([]);

  const usarCliente = (id: string) => {
    setClienteId(id);
    const c = st.clientes.find((x) => x.id === id);
    if (c) setVend({ nome: c.nome, cpf: c.cpf, rg: '', telefone: c.telefone, endereco: c.fiscal?.endereco });
  };
  const descricao = [ap.marca, ap.modelo, ap.armazenamento, ap.cor].filter(Boolean).join(' ') + ' (usado)';
  const cpfOk = cpfValido(vend.cpf);

  const registrar = () => {
    if (!vend.nome.trim()) return toast.error('Informe o nome de quem está vendendo.');
    if (!cpfOk) return toast.error('CPF do vendedor inválido.');
    if (!ap.modelo.trim()) return toast.error('Informe o modelo do aparelho.');
    if (ap.imei && !imeiValido(ap.imei)) return toast.error('O IMEI não confere (dígito verificador). Confira no *#06#.');
    if (!(valor > 0)) return toast.error('Informe o valor pago.');
    if (!declara) return toast.error('Confirme a declaração de procedência com o vendedor.');
    // guarda o vendedor como cliente (com endereço para a nota), sem duplicar quem já existe
    const existente = st.clientes.find((c) => c.id === clienteId) || st.clientes.find((c) => c.cpf && c.cpf.replace(/\D/g, '') === vend.cpf.replace(/\D/g, ''));
    if (existente) st.upsert('clientes', { ...existente, fiscal: { ...existente.fiscal, endereco: vend.endereco || existente.fiscal?.endereco } });
    const c = st.registrarCompraUsado({
      clienteId: existente?.id,
      vendedor: { nome: vend.nome.trim(), cpf: vend.cpf.replace(/\D/g, ''), rg: vend.rg || undefined, telefone: vend.telefone || undefined, endereco: vend.endereco },
      descricao,
      imei: ap.imei || undefined,
      valor,
      forma,
      obs: obs || undefined,
      produto: { nome: descricao.replace(' (usado)', ''), marca: ap.marca, modelo: ap.modelo, armazenamento: ap.armazenamento || undefined, cor: ap.cor || undefined, bateria: ap.bateria || undefined, imei: ap.imei || undefined, fiscal: { ncm: ap.ncm || undefined, origem: '0' } },
    });
    setFeita(c);
    toast.success(`Compra nº ${c.numero} registrada; aparelho no estoque (triagem).`);
    imprimirTermoCompra(c);
  };

  const emitirEntrada = async () => {
    const api = fiscalApi();
    if (!api || !feita) return;
    const p = useStore.getState().produtos.find((x) => x.id === feita.produtoId)!;
    setEmitindo(true);
    try {
      const pedido = { tipo: 'compra' as const, usuario: u, compra: compraIn(feita, p) };
      const prep = await api.preparar(pedido);
      if (!prep.ok) return toast.error(prep.erro);
      if (!prep.dados.nota) return setPend(prep.dados.pendencias);
      const r = await api.emitir(pedido);
      if (!r.ok) return toast.error(r.erro);
      r.dados.status === 'autorizado' ? toast.success(`NF-e de entrada nº ${r.dados.numero} autorizada.`) : toast.error(r.dados.mensagem || 'A nota não foi autorizada.');
      if (r.dados.status === 'autorizado') onClose();
    } finally {
      setEmitindo(false);
    }
  };

  if (feita)
    return (
      <Modal open onClose={onClose} title={`Compra nº ${feita.numero} registrada`} subtitle={`${feita.descricao} — ${money(feita.valor)}`} icon={HandCoins} size="md"
        footer={<><button className="btn-ghost" onClick={onClose}>Fechar</button><button className="btn-outline" onClick={() => imprimirTermoCompra(feita)}><Printer className="h-4 w-4" /> Termo</button>
          {fiscal?.nfe.habilitado && <button className="btn-primary" disabled={emitindo} onClick={emitirEntrada} data-compra-nota>{emitindo ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Emitir NF-e de entrada{fiscal.ambiente === 'homologacao' ? ' (teste)' : ''}</button>}</>}>
        <p className="text-sm">O aparelho entrou no estoque como <b>seminovo em triagem</b> (custo {money(feita.valor)}) e a despesa foi lançada no financeiro. Revise, fotografe e defina o preço antes de vender.</p>
        {!fiscal?.nfe.habilitado && <p className="text-[13px] text-muted mt-3">A NF-e de entrada fica disponível quando a NF-e estiver ligada em Configurações › Notas fiscais (pergunte ao contador se a loja deve emitir).</p>}
        {!!pend.length && (
          <ul className="mt-3 space-y-2" data-pendencias>
            {pend.map((p, i) => <li key={i} className="rounded-xl border border-line p-2.5 text-[13px]">{p.mensagem}</li>)}
          </ul>
        )}
      </Modal>
    );

  return (
    <Modal open onClose={onClose} title="Comprar aparelho usado" subtitle="De pessoa física — gera termo de procedência e, se a loja emite, nota de entrada" icon={HandCoins} size="lg"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" onClick={registrar} data-compra-registrar>Registrar compra de {money(valor)}</button></>}>
      <div className="space-y-5" data-compra-usado>
        <section>
          <h4 className="font-semibold text-[14px] flex items-center gap-2 mb-3"><User className="h-4 w-4 text-brand-ink" /> Quem está vendendo</h4>
          <div className="grid grid-cols-6 gap-3">
            <Field label="Cliente já cadastrado (opcional)" className="col-span-6 md:col-span-3">
              <select className="input" value={clienteId} onChange={(e) => usarCliente(e.target.value)}>
                <option value="">—</option>
                {st.clientes.filter((c) => c.cpf.replace(/\D/g, '').length === 11).slice(0, 300).map((c) => <option key={c.id} value={c.id}>{c.nome} — {maskCPFCNPJ(c.cpf)}</option>)}
              </select>
            </Field>
            <Field label="Nome completo *" className="col-span-6 md:col-span-3"><input className="input" value={vend.nome} onChange={(e) => setVend({ ...vend, nome: e.target.value })} data-compra-nome /></Field>
            <Field label="CPF *" className="col-span-3 md:col-span-2" hint={vend.cpf && !cpfOk ? 'CPF inválido' : undefined}><input className={cx('input', vend.cpf && !cpfOk && 'border-rose-500')} value={maskCPFCNPJ(vend.cpf)} onChange={(e) => setVend({ ...vend, cpf: e.target.value.replace(/\D/g, '').slice(0, 11) })} data-compra-cpf /></Field>
            <Field label="RG" className="col-span-3 md:col-span-2"><input className="input" value={vend.rg} onChange={(e) => setVend({ ...vend, rg: e.target.value })} /></Field>
            <Field label="Telefone" className="col-span-6 md:col-span-2"><input className="input" value={maskPhone(vend.telefone)} onChange={(e) => setVend({ ...vend, telefone: e.target.value.replace(/\D/g, '') })} /></Field>
          </div>
          <div className="mt-3 rounded-xl border border-line p-3">
            <div className="text-[12.5px] text-muted mb-2">Endereço {enderecoCompleto(vend.endereco) ? '— completo' : '— obrigatório para a nota de entrada'}</div>
            <EnderecoForm value={vend.endereco} onChange={(endereco) => setVend({ ...vend, endereco })} />
          </div>
        </section>
        <section>
          <h4 className="font-semibold text-[14px] flex items-center gap-2 mb-3"><Smartphone className="h-4 w-4 text-brand-ink" /> Aparelho</h4>
          <div className="grid grid-cols-6 gap-3">
            <Field label="Marca" className="col-span-3 md:col-span-2"><select className="input" value={ap.marca} onChange={(e) => setAp({ ...ap, marca: e.target.value })}>{MARCAS.map((m) => <option key={m}>{m}</option>)}</select></Field>
            <Field label="Modelo *" className="col-span-3 md:col-span-2"><input className="input" value={ap.modelo} onChange={(e) => setAp({ ...ap, modelo: e.target.value })} placeholder="iPhone 12" data-compra-modelo /></Field>
            <Field label="Armazenamento" className="col-span-3 md:col-span-1"><input className="input" value={ap.armazenamento} onChange={(e) => setAp({ ...ap, armazenamento: e.target.value })} placeholder="128GB" /></Field>
            <Field label="Cor" className="col-span-3 md:col-span-1"><input className="input" value={ap.cor} onChange={(e) => setAp({ ...ap, cor: e.target.value })} /></Field>
            <Field label="IMEI" className="col-span-4 md:col-span-3" hint="Consulte se o IMEI tem restrição (roubo/furto) em celularseguro ou Anatel antes de comprar."><input className="input font-mono" value={ap.imei} onChange={(e) => setAp({ ...ap, imei: e.target.value.replace(/\D/g, '').slice(0, 15) })} data-compra-imei /></Field>
            <Field label="Bateria (%)" className="col-span-2 md:col-span-1"><input className="input" type="number" min={0} max={100} value={ap.bateria || ''} onChange={(e) => setAp({ ...ap, bateria: Number(e.target.value) })} /></Field>
            <Field label="Valor pago *" className="col-span-3 md:col-span-1"><MoneyInput value={valor} onChange={setValor} /></Field>
            <Field label="Pago em" className="col-span-3 md:col-span-1"><select className="input" value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>{(['pix', 'dinheiro'] as const).map((f) => <option key={f} value={f}>{FORMAS_PAGAMENTO[f]}</option>)}</select></Field>
            <Field label="NCM" className="col-span-3 md:col-span-2" hint="8517.13.00 = smartphone. Tablet, relógio etc. têm outro — confirme com o contador."><input className="input" inputMode="numeric" value={ap.ncm} onChange={(e) => setAp({ ...ap, ncm: e.target.value.replace(/\D/g, '').slice(0, 8) })} /></Field>
            <Field label="Observações (estado, acessórios)" className="col-span-6 md:col-span-4"><input className="input" value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
          </div>
        </section>
        <label className="flex items-start gap-2.5 text-[13px] rounded-xl bg-black/[0.03] dark:bg-white/[0.05] p-3">
          <input type="checkbox" className="mt-0.5" checked={declara} onChange={(e) => setDeclara(e.target.checked)} data-compra-declara />
          <span>O vendedor apresentou documento com foto, declara ser o dono do aparelho, que ele não tem origem ilícita nem bloqueio, e vai assinar o termo impresso.</span>
        </label>
      </div>
    </Modal>
  );
}
