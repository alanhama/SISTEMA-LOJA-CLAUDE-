import { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { useStore, useUsuario } from '../../lib/store';
import { fiscalApi, produtoIn, usuarioAcao, NOME_MODELO, type EmpresaFiscal, type ModeloDoc } from '../../lib/fiscal';
import { Field, cx, toast } from '../ui';

/**
 * Nota de teste em homologação (sem valor fiscal): usa um produto real do estoque (com NCM) por R$ 1,00, ou um
 * serviço de R$ 1,00 para a NFS-e. Prova certificado, CSC, tributação e acesso antes de liberar a produção.
 */
export function EmitirTeste({ empresa, onFeito }: { empresa: EmpresaFiscal; onFeito: () => void }) {
  const produtos = useStore((s) => s.produtos);
  const u = usuarioAcao(useUsuario());
  const modelos = (['nfce', 'nfe', 'nfse'] as ModeloDoc[]).filter((m) => empresa[m].habilitado);
  const [escolhido, setModelo] = useState<ModeloDoc>(modelos.find((m) => !empresa.homologacaoOk[m]) || modelos[0]);
  // o tipo de nota pode ter sido desligado em "Quais notas" com esta parte aberta: usa sempre um tipo ligado
  const modelo = modelos.includes(escolhido) ? escolhido : modelos.find((m) => !empresa.homologacaoOk[m]) || modelos[0];
  const comNcm = useMemo(() => produtos.filter((p) => p.ativo && p.categoria !== 'servico' && /^\d{8}$/.test(p.fiscal?.ncm || '')), [produtos]);
  const [produtoId, setProdutoId] = useState(comNcm[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [resultado, setResultado] = useState('');

  if (empresa.ambiente !== 'homologacao') return <p className="text-sm text-muted">A loja está emitindo em produção. Para testar, desligue "Emitir em produção" abaixo.</p>;

  const emitir = async () => {
    const api = fiscalApi()!;
    setBusy(true);
    setResultado('');
    const id = `teste-${Date.now().toString(36)}`;
    const p = produtos.find((x) => x.id === produtoId);
    const pedido =
      modelo === 'nfse'
        ? { tipo: 'os_servico' as const, usuario: u, os: { id, numero: 0, itens: [{ id: 's1', tipo: 'servico', descricao: 'Serviço de teste de homologação', qtd: 1, preco: 1 }], desconto: 0, aparelho: { marca: 'Teste', modelo: 'Homologação' }, pagamentos: [] } }
        : {
            tipo: 'venda' as const,
            modelo,
            usuario: u,
            venda: { id, numero: 0, data: new Date().toISOString(), itens: [{ produtoId: p?.id, descricao: p?.nome || 'Teste', qtd: 1, preco: 1 }], subtotal: 1, desconto: 0, pagamentos: [{ forma: 'dinheiro', valor: 1 }] },
            produtos: p ? { [p.id]: produtoIn(p) } : {},
            // NF-e de teste: a própria loja como destinatária
            cliente: modelo === 'nfe' ? { nome: empresa.razaoSocial, documento: empresa.cnpj, inscricaoEstadual: empresa.inscricaoEstadual, endereco: empresa.endereco } : undefined,
          };
    const r = await api.emitir(pedido);
    setBusy(false);
    if (!r.ok) {
      setResultado(r.erro);
      return toast.error(r.erro);
    }
    const d = r.dados;
    setResultado(d.status === 'autorizado' ? `Autorizada! ${NOME_MODELO[d.modelo]} nº ${d.numero || ''} (homologação, sem valor fiscal).` : `${d.mensagem || d.status}`);
    d.status === 'autorizado' ? toast.success('Nota de teste autorizada.') : toast.error(d.mensagem || 'A nota de teste não foi autorizada.');
    onFeito();
  };

  return (
    <div className="space-y-3" data-emitir-teste>
      <div className="flex flex-wrap gap-2">
        {modelos.map((m) => (
          <button key={m} className={cx('chip cursor-pointer', modelo === m && 'bg-brand text-brand-fg')} onClick={() => setModelo(m)} data-modelo-teste={m}>
            {empresa.homologacaoOk[m] && <CheckCircle2 className="h-3.5 w-3.5" />} {NOME_MODELO[m]}
          </button>
        ))}
      </div>
      {modelo !== 'nfse' && (
        <Field label="Produto do estoque (com NCM)" hint={comNcm.length ? 'Sai por R$ 1,00, sem valor fiscal e sem baixar estoque.' : 'Cadastre o NCM de pelo menos um produto (Estoque › editar › Nota fiscal).'}>
          <select className="input max-w-md" value={produtoId} onChange={(e) => setProdutoId(e.target.value)} disabled={!comNcm.length}>
            {comNcm.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </Field>
      )}
      <button className="btn-primary" disabled={busy || (modelo !== 'nfse' && !produtoId)} onClick={emitir} data-emitir-teste-botao>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Emitir {NOME_MODELO[modelo]} de teste
      </button>
      {resultado && <p className="text-sm" data-resultado-teste>{resultado}</p>}
    </div>
  );
}
