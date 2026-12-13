import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Ban, FileCode2, FileText, Loader2, Printer, RefreshCw, RotateCcw, Sparkles, Undo2, PenLine } from 'lucide-react';
import { useStore, useUsuario } from '../../lib/store';
import type { OS, Venda } from '../../lib/types';
import { money } from '../../lib/format';
import {
  clienteIn, fiscalApi, osIn, produtosIn, usuarioAcao, vendaIn, NOME_MODELO, STATUS_FISCAL, ATIVOS, useEstadoFiscal, useNotasDaOrigem, type DocLeve, type ModeloDoc, type PedidoNota, type Pendencia, type TipoPedido,
} from '../../lib/fiscal';
import { imprimir } from '../../print/engine';
import { useAssistente } from '../../ai/AssistantPanel';
import { Field, Modal, confirmDialog, cx, toast } from '../ui';

type Origem = ({ tipo: 'venda'; venda: Venda } | { tipo: 'os'; os: OS }) & { /** some quando a loja não usa notas (ex.: fim da venda no PDV) */ ocultarSemConfig?: boolean };

/** Painel "Nota fiscal" da venda e da OS: emitir, acompanhar, imprimir/reimprimir, consultar, cancelar, devolver. */
export function NotaFiscalPainel(props: Origem) {
  const api = fiscalApi();
  const { estado } = useEstadoFiscal();
  const id = props.tipo === 'venda' ? props.venda.id : props.os.id;
  const { docs, recarregar } = useNotasDaOrigem(props.tipo, id);
  // nota sem resposta (internet caiu, app fechado no meio): consulta sozinha ao abrir — nunca reenvia
  const consultadas = useRef(new Set<string>());
  useEffect(() => {
    const api = fiscalApi();
    const pend = docs.filter((d) => (d.status === 'processando' || d.status === 'verificando') && !consultadas.current.has(d.id));
    if (!api || !pend.length) return;
    pend.forEach((d) => consultadas.current.add(d.id));
    Promise.all(pend.map((d) => api.consultar(d.empresaId, d.id))).then(() => recarregar());
  }, [docs, recarregar]);
  const usuario = useUsuario();
  const u = usuarioAcao(usuario);
  const clientes = useStore((s) => s.clientes);
  const produtos = useStore((s) => s.produtos);
  const [ocupado, setOcupado] = useState('');
  const [pendencias, setPendencias] = useState<{ titulo: string; lista: Pendencia[]; avisos: string[] } | null>(null);
  const [devolver, setDevolver] = useState<DocLeve | null>(null);
  const [texto, setTexto] = useState<{ doc: DocLeve; tipo: 'cancelar' | 'cce' } | null>(null);

  if (!api) return null;
  const e = estado?.atual?.empresa;
  const gestor = u.role === 'admin' || u.role === 'gerente';
  if (!e && props.ocultarSemConfig) return null;
  if (!e)
    return (
      <div className="rounded-xl border border-dashed border-line p-3 text-[13px] text-muted flex items-center gap-2" data-nota-painel="sem-config">
        <FileText className="h-4 w-4" /> Notas fiscais ainda não configuradas.
        {u.role === 'admin' && <Link className="text-brand-ink font-medium" to="/configuracoes?aba=fiscal">Configurar</Link>}
      </div>
    );

  const cliente = clientes.find((c) => c.id === (props.tipo === 'venda' ? props.venda.clienteId : props.os.clienteId));
  const teste = e.ambiente === 'homologacao';
  const cancelada = props.tipo === 'venda' ? props.venda.status === 'cancelada' : props.os.status === 'cancelada';

  const pedido = (tipo: TipoPedido, modelo?: 'nfe' | 'nfce'): PedidoNota => {
    if (props.tipo === 'venda') {
      const v = props.venda;
      return { tipo, modelo, usuario: u, venda: vendaIn(v), produtos: produtosIn(produtos, v.itens.map((i) => i.produtoId)), cliente: clienteIn(cliente) };
    }
    const os = props.os;
    return { tipo, modelo, usuario: u, os: osIn(os), produtos: produtosIn(produtos, os.itens.map((i) => i.produtoId)), cliente: clienteIn(cliente) };
  };

  const emitir = async (tipo: TipoPedido, modelo: 'nfe' | 'nfce' | undefined, rotulo: string) => {
    setOcupado(rotulo);
    try {
      const p = pedido(tipo, modelo);
      const prep = await api.preparar(p);
      if (!prep.ok) return toast.error(prep.erro);
      if (prep.dados.bloqueios.length) return toast.error(`A configuração fiscal ainda não está completa: ${prep.dados.bloqueios.map((b) => b.titulo).join('; ')}.`);
      if (!prep.dados.nota) return setPendencias({ titulo: rotulo, lista: prep.dados.pendencias, avisos: prep.dados.avisos });
      const r = await api.emitir(p);
      if (!r.ok) {
        if (r.codigo === 'pendencias' && Array.isArray(r.detalhe)) return setPendencias({ titulo: rotulo, lista: r.detalhe as Pendencia[], avisos: [] });
        return toast.error(r.erro);
      }
      const d = r.dados;
      if (d.status === 'autorizado') toast.success(`${NOME_MODELO[d.modelo]} nº ${d.numero || ''} autorizada${teste ? ' (teste, sem valor fiscal)' : ''}.`);
      else if (d.status === 'rejeitado') {
        toast.error(`Rejeitada: ${d.mensagem}`);
        // com o assistente ligado, ele já analisa e propõe a correção sozinho
        const ia = useStore.getState().settings.ia;
        if (ia.ativo && ia.recursos.assistente)
          useAssistente.getState().perguntar(`A ${NOME_MODELO[d.modelo]} da ${props.tipo === 'venda' ? `venda nº ${props.venda.numero}` : `OS nº ${props.os.numero}`} acabou de ser rejeitada: "${d.mensagem}". Analise com fiscal_situacao e corrija o cadastro que causou a rejeição; depois me diga se posso reenviar.`);
      }
      else toast.info?.(d.mensagem || STATUS_FISCAL[d.status].label);
      prep.dados.avisos.forEach((a) => toast.info(a));
    } finally {
      setOcupado('');
      recarregar();
    }
  };

  const acao = async (rotulo: string, fn: () => Promise<{ ok: boolean; erro?: string } & Record<string, unknown>>, ok?: string) => {
    setOcupado(rotulo);
    try {
      const r = await fn();
      if (!r.ok) toast.error(r.erro || 'Falhou.');
      else if (ok) toast.success(ok);
      return r;
    } finally {
      setOcupado('');
      recarregar();
    }
  };

  const imprimirDoc = async (d: DocLeve) => {
    const r = await api.arquivo(e.id, d.id, 'pdf', 'html', u);
    if (!r.ok) return toast.error(r.erro);
    if (r.dados.html) {
      const html = r.dados.html;
      imprimir('cupom', `${NOME_MODELO[d.modelo]} nº ${d.numero || ''}`, async () => html, ['termica']);
    } else await api.arquivo(e.id, d.id, 'pdf', 'abrir', u);
    recarregar();
  };

  const ativos = docs.filter((d) => ATIVOS.includes(d.status));
  const faturados = new Set(ativos.flatMap((d) => d.origemItens));
  const itensOrigem = props.tipo === 'venda' ? props.venda.itens.map((_, i) => `item${i}`) : props.os.itens.map((i) => i.id);
  const tudoFaturado = itensOrigem.length > 0 && itensOrigem.every((i) => faturados.has(i));
  // nota rejeitada/não enviada: o caminho é "Corrigir e reenviar" (mesma referência), sem um segundo botão de emitir
  const comFalha = docs.filter((d) => d.status === 'rejeitado' || d.status === 'erro');
  const falhou = (modelo: ModeloDoc, operacao: string) => comFalha.some((d) => d.modelo === modelo && d.operacao === operacao);
  const modelosVenda = (['nfce', 'nfe'] as const).filter((m) => e[m].habilitado);
  const temServico = props.tipo === 'os' && props.os.itens.some((i) => i.tipo === 'servico' && !faturados.has(i.id));
  const temPeca = props.tipo === 'os' && props.os.itens.some((i) => i.tipo === 'peca' && !faturados.has(i.id));

  return (
    <div className="space-y-2" data-nota-painel={props.tipo}>
      {docs.map((d) => (
        <div key={d.id} className="rounded-xl border border-line p-3" data-nota-doc={d.status} data-nota-modelo={d.modelo}>
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-[13.5px]">{NOME_MODELO[d.modelo]}{d.numero ? ` nº ${d.numero}` : ''}</b>
            <span className={cx('chip text-[11px]', STATUS_FISCAL[d.status].cor)}>{STATUS_FISCAL[d.status].label}</span>
            {d.ambiente === 'homologacao' && <span className="chip text-[11px]">teste</span>}
            <span className="ml-auto tabular-nums text-[13px] font-medium">{money(d.valorTotal)}</span>
          </div>
          {d.mensagem && d.status !== 'autorizado' && <p className="text-[12.5px] text-muted mt-1" data-nota-mensagem>{d.mensagem}</p>}
          {d.operacao === 'devolucao_venda' && <p className="text-[12px] text-muted mt-1">Nota de devolução.</p>}
          <div className="flex flex-wrap gap-1.5 mt-2">
            {(d.status === 'autorizado' || d.status === 'cancelado') && (
              <>
                <button className="btn-outline btn-sm" onClick={() => imprimirDoc(d)} data-nota-imprimir><Printer className="h-3.5 w-3.5" /> {d.modelo === 'nfce' ? 'Imprimir DANFE' : 'Ver / imprimir'}</button>
                <button className="btn-ghost btn-sm" onClick={() => acao('xml', () => api.arquivo(e.id, d.id, d.status === 'cancelado' ? 'xmlCancelamento' : 'xml', 'salvar', u))}><FileCode2 className="h-3.5 w-3.5" /> XML</button>
              </>
            )}
            {(d.status === 'processando' || d.status === 'verificando') && (
              <button className="btn-primary btn-sm" disabled={!!ocupado} onClick={() => acao('consultar', () => api.consultar(e.id, d.id))} data-nota-consultar>{ocupado === 'consultar' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Consultar</button>
            )}
            {(d.status === 'rejeitado' || d.status === 'erro') && (
              <>
                <button className="btn-primary btn-sm" disabled={!!ocupado} data-nota-reenviar onClick={() => emitir(d.operacao === 'servico_os' ? 'os_servico' : d.operacao === 'pecas_os' ? 'os_pecas' : 'venda', d.modelo === 'nfse' ? undefined : d.modelo, 'reenviar')}>
                  <RotateCcw className="h-3.5 w-3.5" /> {d.status === 'rejeitado' ? 'Corrigir e reenviar' : 'Enviar de novo'}
                </button>
                <button className="btn-ghost btn-sm" onClick={() => useAssistente.getState().perguntar(`A ${NOME_MODELO[d.modelo]} da ${props.tipo === 'venda' ? `venda nº ${props.venda.numero}` : `OS nº ${props.os.numero}`} foi ${d.status === 'rejeitado' ? 'rejeitada' : 'recusada'} com a mensagem: "${d.mensagem}". Use a ferramenta de diagnóstico fiscal, explique o que significa e corrija o cadastro (produto, cliente ou configuração) se puder.`)}>
                  <Sparkles className="h-3.5 w-3.5" /> Pedir ajuda à IA
                </button>
              </>
            )}
            {d.status === 'autorizado' && gestor && (
              <>
                <button className="btn-ghost btn-sm text-rose-700 dark:text-rose-400" onClick={() => setTexto({ doc: d, tipo: 'cancelar' })} data-nota-cancelar><Ban className="h-3.5 w-3.5" /> Cancelar nota</button>
                {d.modelo === 'nfe' && d.operacao !== 'devolucao_venda' && <button className="btn-ghost btn-sm" onClick={() => setTexto({ doc: d, tipo: 'cce' })}><PenLine className="h-3.5 w-3.5" /> Carta de correção</button>}
                {d.modelo !== 'nfse' && d.operacao !== 'devolucao_venda' && e.nfe.habilitado && <button className="btn-ghost btn-sm" onClick={() => setDevolver(d)} data-nota-devolucao><Undo2 className="h-3.5 w-3.5" /> Devolução</button>}
              </>
            )}
          </div>
        </div>
      ))}

      {!cancelada && !tudoFaturado && (
        <div className="flex flex-wrap gap-2">
          {props.tipo === 'venda' &&
            modelosVenda.filter((m) => !falhou(m, 'venda')).map((m) => (
              <button key={m} className={m === 'nfce' || modelosVenda.length === 1 ? 'btn-primary btn-sm' : 'btn-outline btn-sm'} disabled={!!ocupado} onClick={() => emitir('venda', m, m)} data-nota-emitir={m}>
                {ocupado === m ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} Emitir {NOME_MODELO[m]}{teste ? ' (teste)' : ''}
              </button>
            ))}
          {props.tipo === 'os' && temServico && e.nfse.habilitado && !falhou('nfse', 'servico_os') && (
            <button className="btn-primary btn-sm" disabled={!!ocupado} onClick={() => emitir('os_servico', undefined, 'servico')} data-nota-emitir="nfse">
              {ocupado === 'servico' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} NFS-e da mão de obra{teste ? ' (teste)' : ''}
            </button>
          )}
          {props.tipo === 'os' && temPeca && modelosVenda.filter((m) => !falhou(m, 'pecas_os')).map((m) => (
            <button key={m} className="btn-outline btn-sm" disabled={!!ocupado} onClick={() => emitir('os_pecas', m, `pecas-${m}`)} data-nota-emitir={`pecas-${m}`}>
              {ocupado === `pecas-${m}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} {NOME_MODELO[m]} das peças
            </button>
          ))}
        </div>
      )}
      {tudoFaturado && !docs.some((d) => d.status === 'processando' || d.status === 'verificando') && <p className="text-[12.5px] text-muted">Tudo desta {props.tipo === 'venda' ? 'venda' : 'OS'} já está em nota. Para outra via, use "Imprimir".</p>}

      {pendencias && (
        <Modal open onClose={() => setPendencias(null)} title="Falta pouco para emitir" subtitle="Resolva os itens abaixo e tente de novo" icon={AlertTriangle} size="md"
          footer={<button className="btn-primary" onClick={() => setPendencias(null)}>Entendi</button>}>
          <ul className="space-y-2" data-pendencias>
            {pendencias.lista.map((p, i) => (
              <li key={i} className="rounded-xl border border-line p-3 text-[13.5px]">
                {p.mensagem}
                <div className="text-[12px] text-muted mt-0.5">Quem resolve: {p.quem === 'contador' ? 'o contador' : p.quem === 'loja' ? 'a loja (cadastro)' : 'quem está atendendo'}</div>
              </li>
            ))}
          </ul>
          {pendencias.avisos.map((a, i) => <p key={i} className="text-[12.5px] text-muted mt-2">{a}</p>)}
          <button className="btn-ghost btn-sm mt-3" onClick={() => { useAssistente.getState().perguntar(`Para emitir a nota da ${props.tipo === 'venda' ? `venda nº ${props.venda.numero}` : `OS nº ${props.os.numero}`} faltam: ${pendencias.lista.map((p) => p.mensagem).join(' | ')}. Me ajude a resolver o que for possível pelo sistema.`); setPendencias(null); }}>
            <Sparkles className="h-3.5 w-3.5" /> Pedir ajuda à IA
          </button>
        </Modal>
      )}

      {texto && (
        <TextoModal
          tipo={texto.tipo}
          doc={texto.doc}
          onClose={() => setTexto(null)}
          onOk={async (t) => {
            const r = await acao(texto.tipo, () => (texto.tipo === 'cancelar' ? api.cancelar(e.id, texto.doc.id, t, u) : api.cartaCorrecao(e.id, texto.doc.id, t, u)), texto.tipo === 'cancelar' ? 'Nota cancelada.' : 'Carta de correção registrada.');
            if (r.ok) setTexto(null);
          }}
        />
      )}
      {devolver && (
        <DevolucaoModal
          doc={devolver}
          onClose={() => setDevolver(null)}
          onOk={async (itens) => {
            const p: PedidoNota = { tipo: 'devolucao', usuario: u, devolucao: { docId: devolver.id, itens }, cliente: clienteIn(cliente) };
            const prep = await api.preparar(p);
            if (!prep.ok) return toast.error(prep.erro);
            if (!prep.dados.nota) return setPendencias({ titulo: 'Devolução', lista: prep.dados.pendencias, avisos: [] });
            const r = await acao('devolucao', () => api.emitir(p));
            if (r.ok) {
              const d = (r as unknown as { dados: DocLeve }).dados;
              d.status === 'autorizado' ? toast.success(`NF-e de devolução nº ${d.numero} autorizada.`) : toast.error(d.mensagem || 'Devolução não autorizada.');
              setDevolver(null);
            }
          }}
        />
      )}
    </div>
  );
}

function TextoModal({ tipo, doc, onClose, onOk }: { tipo: 'cancelar' | 'cce'; doc: DocLeve; onClose: () => void; onOk: (t: string) => void }) {
  const [t, setT] = useState('');
  const min = 15;
  const max = tipo === 'cancelar' ? 255 : 1000;
  return (
    <Modal open onClose={onClose} title={tipo === 'cancelar' ? `Cancelar ${NOME_MODELO[doc.modelo]} nº ${doc.numero}` : `Carta de correção — NF-e nº ${doc.numero}`} icon={tipo === 'cancelar' ? Ban : PenLine} size="md"
      footer={<><button className="btn-ghost" onClick={onClose}>Voltar</button><button className={tipo === 'cancelar' ? 'btn-danger' : 'btn-primary'} disabled={t.trim().length < min || t.length > max} onClick={async () => {
        if (tipo === 'cancelar' && !(await confirmDialog({ title: 'Cancelar a nota na SEFAZ?', text: 'O cancelamento não pode ser desfeito.', confirm: 'Cancelar nota', danger: true }))) return;
        onOk(t.trim());
      }} data-texto-confirmar>{tipo === 'cancelar' ? 'Cancelar nota' : 'Registrar correção'}</button></>}>
      <p className="text-[13px] text-muted mb-3">
        {tipo === 'cancelar'
          ? doc.modelo === 'nfce' ? 'A NFC-e só pode ser cancelada em até 30 minutos depois de autorizada. Depois disso, registre a devolução.' : doc.modelo === 'nfe' ? 'A NF-e pode ser cancelada em até 24 horas. Depois, use a devolução ou a carta de correção.' : 'O prazo depende da prefeitura.'
          : 'A carta de correção não pode mudar valores, impostos, quantidades, quem vende/compra nem a data. Serve para endereço, transporte, descrições e observações.'}
      </p>
      <Field label={tipo === 'cancelar' ? 'Motivo do cancelamento' : 'O que corrigir'} hint={`${t.trim().length}/${max} — mínimo ${min} caracteres`}>
        <textarea className="input" rows={3} value={t} onChange={(ev) => setT(ev.target.value.slice(0, max))} data-texto-motivo />
      </Field>
    </Modal>
  );
}

function DevolucaoModal({ doc, onClose, onOk }: { doc: DocLeve; onClose: () => void; onOk: (itens: { origemItem: string; quantidade: number }[]) => void }) {
  const [qtd, setQtd] = useState<Record<string, number>>({});
  const itens = doc.itens.filter((i) => i.origemItem);
  const escolhidos = Object.entries(qtd).filter(([, q]) => q > 0).map(([origemItem, quantidade]) => ({ origemItem, quantidade }));
  return (
    <Modal open onClose={onClose} title={`Devolução da ${NOME_MODELO[doc.modelo as ModeloDoc]} nº ${doc.numero}`} subtitle="Gera uma NF-e de entrada referenciando a nota de venda" icon={Undo2} size="md"
      footer={<><button className="btn-ghost" onClick={onClose}>Voltar</button><button className="btn-primary" disabled={!escolhidos.length} onClick={() => onOk(escolhidos)} data-devolucao-emitir>Emitir NF-e de devolução</button></>}>
      <p className="text-[13px] text-muted mb-3">Escolha o que o cliente devolveu. O estoque e o dinheiro são tratados na venda (cancelamento ou troca), como já é feito hoje.</p>
      <ul className="space-y-2">
        {itens.map((i) => (
          <li key={i.origemItem} className="flex items-center gap-3 rounded-xl border border-line p-2.5">
            <span className="flex-1 text-[13.5px]">{i.descricao}</span>
            <input className="input w-20" type="number" min={0} max={i.quantidade} value={qtd[i.origemItem!] ?? 0} onChange={(ev) => setQtd({ ...qtd, [i.origemItem!]: Math.min(Number(ev.target.value), i.quantidade || 1) })} aria-label={`Quantidade devolvida de ${i.descricao}`} />
            <span className="text-[12px] text-muted">de {i.quantidade}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
