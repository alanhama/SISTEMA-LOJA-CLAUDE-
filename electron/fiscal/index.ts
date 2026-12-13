/**
 * Canais (IPC) do módulo fiscal. A interface pede ações; quem guarda credenciais, monta a nota, envia ao emissor,
 * consulta e grava o histórico é só este processo. Nenhum canal devolve token, senha ou certificado.
 */
import { raizDados } from '../pastas';
import { app, dialog, ipcMain, shell, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import * as armazem from './armazem';
import * as cofre from './cofre';
import * as servico from './servico';
import { focusNFe, cadastrarEmpresaNoEmissor } from './focusnfe';
import { consultarCep, consultarCnpj } from './consultaCnpj';
import { prepararCompraUsado, prepararDevolucao, prepararOS, prepararVenda, modeloSugerido, type ClienteIn, type CompraIn, type OSIn, type Preparo, type ProdutoIn, type VendaIn } from './preparacao';
import { bloqueiosEmissao, cnpjValido, podeLiberarProducao, prontidao, soDigitos, problemasPerfil, UFS } from './validacao';
import { ErroProvedor } from './provedor';
import type { Ambiente, DocumentoFiscal, EmpresaFiscal, ModeloDoc, NotaMercadoria, NotaPreparada, Origem, PerfilFiscal, UsuarioAcao } from './tipos';
import { log } from '../registro';

export interface PedidoNota {
  empresaId?: string;
  tipo: 'venda' | 'os_servico' | 'os_pecas' | 'compra' | 'devolucao';
  modelo?: 'nfe' | 'nfce';
  venda?: VendaIn;
  os?: OSIn;
  compra?: CompraIn;
  devolucao?: { docId: string; itens: { origemItem: string; quantidade: number }[] };
  produtos?: Record<string, ProdutoIn>;
  cliente?: ClienteIn;
  usuario: UsuarioAcao;
}

const REVENDA = '_revenda';
const NOME_AMB: Record<Ambiente, string> = { homologacao: 'teste (homologação)', producao: 'produção' };

/** Resposta padrão: { ok, ... } ou { ok:false, erro, codigo } — a interface nunca recebe exceção crua. */
async function seguro<T>(acao: string, fn: () => Promise<T> | T): Promise<{ ok: true; dados: T } | { ok: false; erro: string; codigo: string; detalhe?: unknown }> {
  try {
    return { ok: true, dados: await fn() };
  } catch (e) {
    const err = e as Error & { codigo?: string; detalhe?: unknown };
    const codigo = e instanceof servico.ErroFiscal ? e.codigo : e instanceof ErroProvedor ? e.tipo : e instanceof armazem.ErroArquivoDanificado ? e.codigo : 'erro';
    if (!(e instanceof servico.ErroFiscal)) log.erro('fiscal', `${acao}: ${err?.message || e}`);
    return { ok: false, erro: err?.message || String(e), codigo, detalhe: e instanceof servico.ErroFiscal ? e.detalhe : undefined };
  }
}

const empresaAtiva = (id?: string) => {
  const b = armazem.ler();
  const eid = id || b.empresaAtiva || Object.keys(b.empresas)[0];
  return servico.empresaOuErro(eid || '');
};

/** Visão para a tela: a empresa + prontidão + quais segredos existem (nunca os valores). */
/** A empresa com as credenciais conferidas no cofre deste computador (o que está no banco pode estar desatualizado). */
function comCofre(e: EmpresaFiscal): EmpresaFiscal {
  const tem = (a: Ambiente) => cofre.tem(e.id, cofre.nomeToken(a)) && !!cofre.ler(e.id, cofre.nomeToken(a));
  const credenciais = { homologacao: tem('homologacao'), producao: tem('producao') };
  const credencialValidada = Object.fromEntries(Object.entries(e.credencialValidada).filter(([a]) => credenciais[a as Ambiente]));
  return { ...e, credenciais, credencialValidada };
}

function visao(e0: EmpresaFiscal) {
  const e = comCofre(e0);
  return {
    empresa: e,
    prontidao: prontidao(e),
    faltaParaProducao: podeLiberarProducao(e),
    perfisComProblema: Object.fromEntries(e.perfis.map((p) => [p.id, problemasPerfil(p, e.regime)])),
  };
}

function estado() {
  const b = armazem.ler();
  const ativa = b.empresaAtiva && b.empresas[b.empresaAtiva] ? b.empresaAtiva : Object.keys(b.empresas)[0];
  return {
    empresas: Object.values(b.empresas).map((e) => ({ id: e.id, nome: e.nomeFantasia || e.razaoSocial || e.cnpj, ambiente: e.ambiente })),
    empresaAtiva: ativa,
    atual: ativa ? visao(b.empresas[ativa]) : null,
    revenda: cofre.tem(REVENDA, 'token-master'),
  };
}

/** Campos que a tela pode alterar. Credenciais, homologação e liberação de produção só mudam pelos fluxos próprios. */
function aplicarAlteracoes(e: EmpresaFiscal, p: Partial<EmpresaFiscal>, usuario: UsuarioAcao): EmpresaFiscal {
  const n: EmpresaFiscal = { ...e };
  const texto = (v: unknown, max = 120) => String(v ?? '').slice(0, max);
  if (p.razaoSocial !== undefined) n.razaoSocial = texto(p.razaoSocial, 115);
  if (p.nomeFantasia !== undefined) n.nomeFantasia = texto(p.nomeFantasia, 60);
  if (p.inscricaoEstadual !== undefined) n.inscricaoEstadual = soDigitos(p.inscricaoEstadual) || (/^isento$/i.test(String(p.inscricaoEstadual)) ? 'ISENTO' : '');
  if (p.inscricaoMunicipal !== undefined) n.inscricaoMunicipal = soDigitos(p.inscricaoMunicipal);
  if (p.cnae !== undefined) n.cnae = soDigitos(p.cnae);
  if (p.telefone !== undefined) n.telefone = texto(p.telefone, 20);
  if (p.email !== undefined) n.email = texto(p.email, 80);
  if (p.regime !== undefined && ['', 'mei', 'simples', 'simples_excesso', 'normal'].includes(p.regime)) n.regime = p.regime;
  if (p.endereco) {
    const en = { ...n.endereco, ...p.endereco };
    n.endereco = { ...en, uf: UFS.includes(String(en.uf).toUpperCase()) ? String(en.uf).toUpperCase() : '', cep: soDigitos(en.cep), codigoMunicipio: soDigitos(en.codigoMunicipio) || undefined };
  }
  if (p.consultaCnpj) n.consultaCnpj = p.consultaCnpj;
  if (p.nfe) n.nfe = { ...n.nfe, habilitado: !!p.nfe.habilitado, serie: soDigitos(p.nfe.serie) || '1' };
  if (p.nfce) n.nfce = { ...n.nfce, habilitado: !!p.nfce.habilitado, serie: soDigitos(p.nfce.serie) || '1', cscInformado: !!p.nfce.cscInformado };
  if (p.nfse) {
    const prox = p.nfse.proximoNumero;
    n.nfse = {
      ...n.nfse,
      habilitado: !!p.nfse.habilitado,
      serie: soDigitos(p.nfse.serie) || '1',
      padrao: p.nfse.padrao === 'municipal' ? 'municipal' : 'nacional',
      proximoNumero: prox ? { ...n.nfse.proximoNumero, ...Object.fromEntries(Object.entries(prox).filter(([, v]) => Number(v) >= 1).map(([k, v]) => [k, Math.floor(Number(v))])) } : n.nfse.proximoNumero,
    };
  }
  if (p.servico) {
    const s = { ...n.servico, ...p.servico };
    const mudouConteudo = ['itemListaServico', 'codigoTributacaoNacional', 'codigoTributarioMunicipio', 'aliquotaIss', 'issRetido'].some((k) => (p.servico as unknown as Record<string, unknown>)[k] !== undefined && (p.servico as unknown as Record<string, unknown>)[k] !== (e.servico as unknown as Record<string, unknown>)[k]);
    n.servico = {
      itemListaServico: texto(s.itemListaServico, 10),
      codigoTributacaoNacional: soDigitos(s.codigoTributacaoNacional) || undefined,
      codigoTributarioMunicipio: texto(s.codigoTributarioMunicipio, 20) || undefined,
      aliquotaIss: s.aliquotaIss === undefined || s.aliquotaIss === null || String(s.aliquotaIss) === '' ? undefined : Number(s.aliquotaIss),
      issRetido: !!s.issRetido,
      // alterar a tributação desfaz a confirmação: só vale se o contador confirmou de novo (nova data de confirmação)
      confirmadoContador: mudouConteudo ? !!p.servico.confirmadoContador && !!p.servico.confirmadoEm && p.servico.confirmadoEm !== e.servico.confirmadoEm : !!s.confirmadoContador,
      confirmadoEm: undefined,
    };
    if (n.servico.confirmadoContador) n.servico.confirmadoEm = s.confirmadoEm || new Date().toISOString();
  }
  if (p.perfis) {
    n.perfis = p.perfis.map((x: PerfilFiscal) => {
      const antigo = e.perfis.find((a) => a.id === x.id);
      const campos: (keyof PerfilFiscal)[] = ['operacao', 'categorias', 'somenteUsados', 'naturezaOperacao', 'cfopDentroEstado', 'cfopForaEstado', 'icmsSituacao', 'icmsAliquota', 'pisSituacao', 'cofinsSituacao'];
      const mudou = !antigo || campos.some((k) => JSON.stringify(antigo[k]) !== JSON.stringify(x[k]));
      const confirmado = !!x.confirmadoContador && !(mudou && antigo?.confirmadoContador && x.confirmadoEm === antigo.confirmadoEm);
      return {
        id: texto(x.id || `perfil-${Date.now().toString(36)}`, 40),
        nome: texto(x.nome, 60),
        operacao: x.operacao,
        categorias: Array.isArray(x.categorias) ? x.categorias.filter((c) => ['aparelho', 'acessorio', 'peca'].includes(c)) : [],
        somenteUsados: !!x.somenteUsados,
        naturezaOperacao: texto(x.naturezaOperacao, 60),
        cfopDentroEstado: soDigitos(x.cfopDentroEstado),
        cfopForaEstado: soDigitos(x.cfopForaEstado) || undefined,
        icmsSituacao: soDigitos(x.icmsSituacao),
        icmsAliquota: x.icmsAliquota === undefined || x.icmsAliquota === null || String(x.icmsAliquota) === '' ? undefined : Number(x.icmsAliquota),
        pisSituacao: soDigitos(x.pisSituacao),
        cofinsSituacao: soDigitos(x.cofinsSituacao),
        informacoesAdicionais: texto(x.informacoesAdicionais, 500) || undefined,
        confirmadoContador: confirmado,
        confirmadoEm: confirmado ? x.confirmadoEm || new Date().toISOString() : undefined,
        confirmadoPor: confirmado ? texto(x.confirmadoPor || usuario.nome, 60) : undefined,
      };
    });
  }
  return n;
}

function preparar(p: PedidoNota): Preparo<NotaPreparada> & { modelo: ModeloDoc; origem: Origem; destinatario?: { nome: string; documento?: string } } {
  const e = empresaAtiva(p.empresaId);
  const produtos = p.produtos || {};
  const dest = p.cliente ? { nome: p.cliente.nome, documento: soDigitos(p.cliente.documento) || undefined } : undefined;
  if (p.tipo === 'venda') {
    if (!p.venda) throw new servico.ErroFiscal('Venda não informada.', 'pedido');
    const modelo = p.modelo || (modeloSugerido(e, p.cliente) as 'nfe' | 'nfce');
    const origem: Origem = { tipo: 'venda', id: p.venda.id, numero: p.venda.numero };
    const ja = new Set(servico.itensJaFaturados(e.id, origem).keys());
    return { ...prepararVenda(e, modelo, p.venda, produtos, p.cliente, ja), modelo, origem, destinatario: dest };
  }
  if (p.tipo === 'os_servico' || p.tipo === 'os_pecas') {
    if (!p.os) throw new servico.ErroFiscal('OS não informada.', 'pedido');
    const origem: Origem = { tipo: 'os', id: p.os.id, numero: p.os.numero };
    const ja = new Set(servico.itensJaFaturados(e.id, origem).keys());
    const modeloPecas = p.modelo || (modeloSugerido(e, p.cliente) as 'nfe' | 'nfce');
    const r = prepararOS(e, p.tipo === 'os_servico' ? 'servico' : 'pecas', modeloPecas, p.os, produtos, p.cliente, ja);
    return { ...r, modelo: p.tipo === 'os_servico' ? 'nfse' : modeloPecas, origem, destinatario: dest };
  }
  if (p.tipo === 'compra') {
    if (!p.compra) throw new servico.ErroFiscal('Compra não informada.', 'pedido');
    const origem: Origem = { tipo: 'compra', id: p.compra.id, numero: p.compra.numero };
    return { ...prepararCompraUsado(e, p.compra), modelo: 'nfe', origem, destinatario: { nome: p.compra.vendedor.nome, documento: soDigitos(p.compra.vendedor.documento) } };
  }
  if (p.tipo === 'devolucao') {
    if (!p.devolucao) throw new servico.ErroFiscal('Devolução não informada.', 'pedido');
    const orig = armazem.documento(e.id, p.devolucao.docId);
    if (orig.status !== 'autorizado' || orig.modelo === 'nfse') throw new servico.ErroFiscal('Só dá para devolver mercadoria de uma NF-e/NFC-e autorizada.', 'devolucao');
    const origem: Origem = { tipo: 'devolucao', id: orig.id, numero: orig.origem.numero };
    const r = prepararDevolucao(e, { chave: orig.chave, nota: orig.nota as NotaMercadoria, numero: orig.numero }, p.devolucao.itens, p.cliente);
    return { ...r, modelo: 'nfe', origem, destinatario: orig.destinatario };
  }
  throw new servico.ErroFiscal('Tipo de nota desconhecido.', 'pedido');
}

const leve = (d: DocumentoFiscal) => {
  const { nota, ...resto } = d;
  return { ...resto, itens: nota.modelo === 'nfse' ? [{ descricao: nota.discriminacao, valor: nota.valorServicos }] : nota.itens.map((i) => ({ origemItem: i.origemItem, descricao: i.descricao, quantidade: i.quantidade, valor: i.valorBruto - i.desconto })) };
};

/** Consulta no emissor as notas sem resposta (nunca reenvia: só pergunta o resultado pela referência). */
export async function consultarPendentes() {
  let b;
  try {
    b = armazem.ler();
  } catch {
    return 0;
  }
  const pendentes = b.documentos.filter((d) => (d.status === 'processando' || d.status === 'verificando') && !servico.emEnvio(d));
  let resolvidos = 0;
  for (const d of pendentes) {
    try {
      const r = await servico.atualizar(d.empresaId, d.id);
      if (r.status !== 'processando' && r.status !== 'verificando') resolvidos++;
    } catch {
      /* sem internet ou sem token: tenta de novo na próxima abertura ou pelo botão Consultar */
    }
  }
  if (pendentes.length) log.info('fiscal', 'Notas pendentes consultadas ao abrir', { pendentes: pendentes.length, resolvidos });
  return resolvidos;
}

export function registrarFiscal(getWin: () => BrowserWindow | null) {
  // notas fiscais ficam junto dos dados da loja (Documentos\CellTech Pro)
  const raiz = raizDados();
  armazem.configurarRaiz(raiz);
  cofre.configurarRaizCofre(raiz);
  servico.registrarProvedor(focusNFe);

  ipcMain.handle('fiscal:estado', () => seguro('estado', estado));

  // notas que ficaram "aguardando"/"verificando" (app fechado no meio do envio, queda de internet): consulta sozinho
  setTimeout(() => void consultarPendentes(), Number(process.env.CELLTECH_FISCAL_VARREDURA_MS ?? 8000));

  ipcMain.handle('fiscal:restaurarCopia', (_e, usuario: UsuarioAcao) =>
    seguro('restaurar cópia fiscal', () => {
      servico.exigirGestor(usuario, 'restaurar a cópia das notas fiscais');
      const data = armazem.restaurarUltimaCopia();
      armazem.auditar({ empresaId: armazem.ler().empresaAtiva || '-', usuario: usuario.nome, acao: `restaurou a cópia automática de ${data}` });
      return { data, estado: estado() };
    }),
  );

  ipcMain.handle('fiscal:criarEmpresa', (_e, cnpj: string, usuario: UsuarioAcao) =>
    seguro('criar empresa', () => {
      servico.exigirGestor(usuario, 'configurar as notas fiscais');
      const c = soDigitos(cnpj);
      if (!cnpjValido(c)) throw new servico.ErroFiscal('CNPJ inválido. Confira os 14 números.', 'cnpj');
      const b = armazem.ler();
      if (!b.empresas[c]) armazem.salvarEmpresa(armazem.empresaNova(c));
      armazem.ler().empresaAtiva = c;
      armazem.gravar();
      armazem.auditar({ empresaId: c, usuario: usuario.nome, acao: 'cadastrar empresa' });
      return estado();
    }),
  );

  ipcMain.handle('fiscal:selecionarEmpresa', (_e, id: string) =>
    seguro('selecionar empresa', () => {
      servico.empresaOuErro(id);
      armazem.ler().empresaAtiva = id;
      armazem.gravar();
      return estado();
    }),
  );

  ipcMain.handle('fiscal:salvarEmpresa', (_e, id: string, alteracoes: Partial<EmpresaFiscal>, usuario: UsuarioAcao) =>
    seguro('salvar empresa', () => {
      servico.exigirGestor(usuario, 'configurar as notas fiscais');
      const e = servico.empresaOuErro(id);
      const n = aplicarAlteracoes(e, alteracoes, usuario);
      armazem.salvarEmpresa(n);
      armazem.auditar({ empresaId: id, usuario: usuario.nome, acao: 'alterar configuração fiscal', detalhe: Object.keys(alteracoes).join(', ') });
      return estado();
    }),
  );

  ipcMain.handle('fiscal:consultarCnpj', (_e, cnpj: string) => seguro('consultar CNPJ', () => consultarCnpj(cnpj)));
  ipcMain.handle('fiscal:consultarCep', (_e, cep: string) => seguro('consultar CEP', () => consultarCep(cep)));

  ipcMain.handle('fiscal:guardarToken', (_e, id: string, ambiente: Ambiente, token: string, usuario: UsuarioAcao) =>
    seguro('guardar token', () => {
      servico.exigirGestor(usuario, 'guardar credenciais');
      const e = servico.empresaOuErro(id);
      const t = String(token || '').trim();
      if (t && !/^[A-Za-z0-9_-]{16,128}$/.test(t)) throw new servico.ErroFiscal('Este texto não parece um token do emissor (só letras e números, sem espaços).', 'token');
      cofre.guardar(e.id, cofre.nomeToken(ambiente), t);
      const n = { ...e, credenciais: { ...e.credenciais, [ambiente]: !!t }, credencialValidada: { ...e.credencialValidada, [ambiente]: undefined } };
      armazem.salvarEmpresa(n);
      armazem.auditar({ empresaId: e.id, usuario: usuario.nome, acao: t ? `guardar token de ${NOME_AMB[ambiente]}` : `apagar token de ${NOME_AMB[ambiente]}` });
      return estado();
    }),
  );

  ipcMain.handle('fiscal:testarAcesso', (_e, id: string, ambiente: Ambiente, usuario: UsuarioAcao) =>
    seguro('testar acesso', async () => {
      const e = servico.empresaOuErro(id);
      const r = await focusNFe.testarAcesso(servico.contexto(e, ambiente));
      const atual = armazem.empresa(e.id)!;
      armazem.salvarEmpresa({ ...atual, credencialValidada: { ...atual.credencialValidada, [ambiente]: r.ok ? new Date().toISOString() : undefined } });
      armazem.auditar({ empresaId: e.id, usuario: usuario.nome, acao: `testar acesso — ${NOME_AMB[ambiente]}`, detalhe: r.ok ? 'acesso confirmado' : r.mensagem });
      return { ...r, estado: estado() };
    }),
  );

  ipcMain.handle('fiscal:certificado', (_e, id: string, situacao: 'pendente' | 'enviado', usuario: UsuarioAcao, validoAte?: string) =>
    seguro('certificado', () => {
      servico.exigirGestor(usuario, 'configurar o certificado');
      const e = servico.empresaOuErro(id);
      const v = validoAte && /^\d{4}-\d{2}-\d{2}/.test(validoAte) ? validoAte.slice(0, 10) : e.certificado.validoAte;
      armazem.salvarEmpresa({ ...e, certificado: situacao === 'pendente' ? { situacao: 'pendente' } : { ...e.certificado, situacao: e.certificado.situacao === 'confirmado' ? 'confirmado' : 'enviado', validoAte: v } });
      armazem.auditar({ empresaId: e.id, usuario: usuario.nome, acao: situacao === 'pendente' ? 'certificado marcado como pendente' : 'certificado enviado ao emissor' });
      return estado();
    }),
  );

  ipcMain.handle('fiscal:ambiente', (_e, id: string, ambiente: Ambiente, usuario: UsuarioAcao) =>
    seguro('ambiente', () => {
      servico.exigirGestor(usuario, 'trocar o ambiente de emissão');
      const e = servico.empresaOuErro(id);
      if (ambiente === 'producao' && !e.producaoLiberada) throw new servico.ErroFiscal('A produção ainda não foi liberada. Complete a lista e faça a nota de teste antes.', 'producao');
      armazem.salvarEmpresa({ ...e, ambiente });
      armazem.auditar({ empresaId: e.id, usuario: usuario.nome, acao: `passou a emitir em ${NOME_AMB[ambiente]}` });
      return estado();
    }),
  );

  ipcMain.handle('fiscal:liberarProducao', (_e, id: string, usuario: UsuarioAcao) =>
    seguro('liberar produção', () => {
      if (usuario.role !== 'admin') throw new servico.ErroFiscal('Só o administrador pode liberar a emissão com valor fiscal.', 'permissao');
      const e = servico.empresaOuErro(id);
      const falta = podeLiberarProducao(e);
      if (falta.length) throw new servico.ErroFiscal(`Ainda falta: ${falta.map((f) => f.titulo).join('; ')}.`, 'nao_pronta', falta);
      armazem.salvarEmpresa({ ...e, producaoLiberada: { em: new Date().toISOString(), por: usuario.nome }, ambiente: 'producao' });
      armazem.auditar({ empresaId: e.id, usuario: usuario.nome, acao: 'liberar produção' });
      return estado();
    }),
  );

  ipcMain.handle('fiscal:preparar', (_e, p: PedidoNota) =>
    seguro('preparar nota', () => {
      const r = preparar(p);
      const e = empresaAtiva(p.empresaId);
      return { ...r, ambiente: e.ambiente, bloqueios: bloqueiosEmissao(comCofre(e), e.ambiente) };
    }),
  );

  ipcMain.handle('fiscal:emitir', (_e, p: PedidoNota) =>
    seguro('emitir nota', async () => {
      const e = empresaAtiva(p.empresaId);
      // a nota é montada AQUI a partir da venda/OS — a interface não envia a nota pronta
      const r = preparar(p);
      if (!r.nota) throw new servico.ErroFiscal(`Falta resolver antes de emitir: ${r.pendencias.map((x) => x.mensagem).join(' ')}`, 'pendencias', r.pendencias);
      const doc = await servico.emitir({ empresaId: e.id, origem: r.origem, nota: r.nota, origemItens: r.origemItens, usuario: p.usuario, destinatario: r.destinatario });
      return leve(doc);
    }),
  );

  ipcMain.handle('fiscal:consultar', (_e, id: string, docId: string) => seguro('consultar nota', async () => leve(await servico.atualizar(id, docId))));

  ipcMain.handle('fiscal:documentos', (_e, id: string | undefined, filtro?: { origemTipo?: string; origemId?: string; limite?: number }) =>
    seguro('listar notas', () => {
      const e = empresaAtiva(id);
      const todos = armazem.documentosDa(e.id);
      let docs = filtro?.origemTipo ? todos.filter((d) => d.origem.tipo === filtro.origemTipo) : todos;
      if (filtro?.origemId) {
        docs = docs.filter((d) => d.origem.id === filtro.origemId);
        // notas de devolução apontam para a nota da venda: aparecem junto com ela
        const ids = new Set(docs.map((d) => d.id));
        docs = [...docs, ...todos.filter((d) => d.origem.tipo === 'devolucao' && ids.has(d.origem.id))];
      }
      return docs
        .slice()
        .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
        .slice(0, filtro?.limite || 500)
        .map(leve);
    }),
  );

  ipcMain.handle('fiscal:documento', (_e, id: string, docId: string) => seguro('documento', () => armazem.documento(empresaAtiva(id).id, docId)));

  ipcMain.handle('fiscal:arquivo', (_e, id: string, docId: string, tipo: 'pdf' | 'xml' | 'xmlCancelamento', acao: 'abrir' | 'salvar' | 'html', usuario: UsuarioAcao) =>
    seguro('arquivo da nota', async () => {
      const e = empresaAtiva(id);
      const caminho = await servico.arquivo(e.id, docId, tipo, usuario);
      if (acao === 'html') return { caminho, html: caminho.endsWith('.html') ? fs.readFileSync(caminho, 'utf8') : undefined };
      if (acao === 'salvar') {
        const r = await dialog.showSaveDialog(getWin() || undefined!, { defaultPath: path.join(app.getPath('documents'), path.basename(caminho)) });
        if (r.canceled || !r.filePath) return { caminho, salvo: false };
        fs.copyFileSync(caminho, r.filePath);
        return { caminho, salvo: true };
      }
      if (!process.env.CELLTECH_USER_DATA) await shell.openPath(caminho);
      return { caminho };
    }),
  );

  ipcMain.handle('fiscal:cancelar', (_e, id: string, docId: string, justificativa: string, usuario: UsuarioAcao) => seguro('cancelar nota', async () => leve(await servico.cancelar(empresaAtiva(id).id, docId, justificativa, usuario))));
  ipcMain.handle('fiscal:cartaCorrecao', (_e, id: string, docId: string, texto: string, usuario: UsuarioAcao) => seguro('carta de correção', async () => leve(await servico.cartaCorrecao(empresaAtiva(id).id, docId, texto, usuario))));
  ipcMain.handle('fiscal:pastaArquivos', (_e, id?: string) =>
    seguro('pasta', async () => {
      const d = armazem.pastaArquivos(empresaAtiva(id).id);
      if (!process.env.CELLTECH_USER_DATA) await shell.openPath(path.dirname(d));
      return d;
    }),
  );
  ipcMain.handle('fiscal:auditoria', (_e, id?: string) =>
    seguro('auditoria', () => {
      const e = empresaAtiva(id);
      return armazem
        .ler()
        .auditoria.filter((a) => a.empresaId === e.id)
        .slice(-300)
        .reverse();
    }),
  );

  // ------------------------------------------------ modo revenda (só no computador do dono do sistema)
  const idRevenda = REVENDA;
  ipcMain.handle('fiscal:revendaToken', (_e, token: string, usuario: UsuarioAcao) =>
    seguro('token da revenda', () => {
      if (usuario.role !== 'admin') throw new servico.ErroFiscal('Só o administrador.', 'permissao');
      cofre.guardar(idRevenda, 'token-master', String(token || '').trim());
      armazem.auditar({ empresaId: '-', usuario: usuario.nome, acao: token ? 'guardar token master da revenda' : 'apagar token master da revenda' });
      return estado();
    }),
  );
  ipcMain.handle('fiscal:revendaCadastrar', (_e, id: string, o: { senhaCertificado?: string; enviarCertificado: boolean; csc?: { homologacao?: { id: string; codigo: string }; producao?: { id: string; codigo: string } } }, usuario: UsuarioAcao) =>
    seguro('cadastrar no emissor', async () => {
      if (usuario.role !== 'admin') throw new servico.ErroFiscal('Só o administrador.', 'permissao');
      const master = cofre.ler(idRevenda, 'token-master');
      if (!master) throw new servico.ErroFiscal('Guarde primeiro o Token Master da conta de revenda.', 'credencial');
      const e = servico.empresaOuErro(id);
      let certificadoBase64: string | undefined;
      if (o.enviarCertificado) {
        const r = await dialog.showOpenDialog(getWin() || undefined!, { title: 'Certificado digital A1 da empresa (.pfx)', filters: [{ name: 'Certificado A1', extensions: ['pfx', 'p12'] }], properties: ['openFile'] });
        if (r.canceled || !r.filePaths[0]) throw new servico.ErroFiscal('Nenhum certificado escolhido.', 'cancelado');
        certificadoBase64 = fs.readFileSync(r.filePaths[0]).toString('base64');
        if (!o.senhaCertificado) throw new servico.ErroFiscal('Informe a senha do certificado.', 'senha');
      }
      const r = await cadastrarEmpresaNoEmissor(master, e, { certificadoBase64, senhaCertificado: o.senhaCertificado, csc: o.csc });
      if (r.certificadoCnpj && r.certificadoCnpj.slice(0, 8) !== e.cnpj.slice(0, 8)) throw new servico.ErroFiscal('O certificado enviado é de outro CNPJ. Envie o certificado A1 desta empresa.', 'certificado');
      if (r.tokenHomologacao) cofre.guardar(e.id, cofre.nomeToken('homologacao'), r.tokenHomologacao);
      if (r.tokenProducao) cofre.guardar(e.id, cofre.nomeToken('producao'), r.tokenProducao);
      const atual = armazem.empresa(e.id)!;
      armazem.salvarEmpresa({
        ...atual,
        credenciais: { homologacao: !!r.tokenHomologacao || atual.credenciais.homologacao, producao: !!r.tokenProducao || atual.credenciais.producao },
        certificado: r.certificadoValidoAte ? { situacao: 'confirmado', validoAte: r.certificadoValidoAte, confirmadoEm: new Date().toISOString(), observacao: 'Confirmado pelo cadastro no emissor.' } : certificadoBase64 ? { ...atual.certificado, situacao: 'enviado' } : atual.certificado,
        nfce: { ...atual.nfce, cscInformado: atual.nfce.cscInformado || !!o.csc?.producao || !!o.csc?.homologacao },
      });
      armazem.auditar({ empresaId: e.id, usuario: usuario.nome, acao: 'cadastrar empresa no emissor (revenda)', detalhe: `id ${r.id}` });
      return estado();
    }),
  );
}
