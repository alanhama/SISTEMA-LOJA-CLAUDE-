// @vitest-environment node
/**
 * Módulo fiscal — cenários exigidos: prontidão, configuração inválida, preparo de NF-e/NFC-e/NFS-e e da entrada de
 * usado, autorização, rejeição e correção, queda de rede, prevenção de duplicidade, reimpressão sem nova emissão,
 * cancelamento/eventos, isolamento entre empresas e de credenciais, migração. O emissor é o simulador
 * tests/mock/focus-server.mjs (imita a API v2 da Focus NFe); a SEFAZ real não é chamada.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

vi.mock('electron', () => ({ safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() } }));

// @ts-expect-error módulo .mjs sem tipos
import { criarFocusMock } from '../mock/focus-server.mjs';
import * as armazem from '../../electron/fiscal/armazem';
import * as cofre from '../../electron/fiscal/cofre';
import * as servico from '../../electron/fiscal/servico';
import { comBase } from '../../electron/fiscal/servico';
import { focusNFe, payloadMercadoria, cadastrarEmpresaNoEmissor } from '../../electron/fiscal/focusnfe';
import { consultarCnpj, consultarCep } from '../../electron/fiscal/consultaCnpj';
import { prepararCompraUsado, prepararOS, prepararVenda, prepararDevolucao, modeloSugerido, type ProdutoIn } from '../../electron/fiscal/preparacao';
import { bloqueiosEmissao, cfopCoerente, icmsCoerente, problemasPerfil, prontidao, podeLiberarProducao, cnpjValido, cpfValido } from '../../electron/fiscal/validacao';
import { traduzirMensagem } from '../../electron/fiscal/mensagens';
import type { EmpresaFiscal, NotaMercadoria, PerfilFiscal, UsuarioAcao } from '../../electron/fiscal/tipos';

const A = '11222333000181';
const B = '45723174000110';
const admin: UsuarioAcao = { id: 'u1', nome: 'Administrador', role: 'admin' };
const vendedor: UsuarioAcao = { id: 'u2', nome: 'Vendedor', role: 'vendedor' };

let mock: ReturnType<typeof criarFocusMock>;
let base = '';
let raiz = '';

const perfil = (o: Partial<PerfilFiscal>): PerfilFiscal => ({
  id: o.id || `p-${Math.random().toString(36).slice(2, 7)}`,
  nome: 'Venda',
  operacao: 'venda',
  categorias: [],
  naturezaOperacao: 'Venda de mercadoria',
  cfopDentroEstado: '5102',
  cfopForaEstado: '6102',
  icmsSituacao: '102',
  pisSituacao: '49',
  cofinsSituacao: '49',
  confirmadoContador: true,
  confirmadoEm: '2026-10-01T10:00:00Z',
  confirmadoPor: 'Contador Teste',
  ...o,
});

function empresaPronta(cnpj: string): EmpresaFiscal {
  const e = armazem.empresaNova(cnpj);
  return {
    ...e,
    razaoSocial: cnpj === A ? 'LOJA DE CELULARES TESTE LTDA' : 'OUTRA LOJA LTDA',
    nomeFantasia: cnpj === A ? 'CELL TESTE' : 'OUTRA',
    inscricaoEstadual: '123456789',
    inscricaoMunicipal: '987654',
    regime: 'simples',
    endereco: { logradouro: 'Avenida Sete de Setembro', numero: '100', bairro: 'Centro', municipio: 'Salvador', codigoMunicipio: '2927408', uf: 'BA', cep: '40060001' },
    consultaCnpj: { em: '2026-10-01', fonte: 'teste', situacao: 'ATIVA', simples: true, mei: false },
    credenciais: { homologacao: true, producao: false },
    credencialValidada: { homologacao: '2026-10-01' },
    certificado: { situacao: 'enviado' },
    nfe: { habilitado: true, serie: '1' },
    nfce: { habilitado: true, serie: '1', cscInformado: true },
    nfse: { habilitado: true, serie: '1', padrao: 'nacional' },
    servico: { itemListaServico: '14.01', codigoTributacaoNacional: '140101', aliquotaIss: 5, issRetido: false, confirmadoContador: true, confirmadoEm: '2026-10-01' },
    perfis: [
      perfil({ id: 'venda', nome: 'Venda de mercadoria' }),
      perfil({ id: 'pecas', nome: 'Peças no conserto', operacao: 'pecas_os', categorias: ['peca'] }),
      perfil({ id: 'usado', nome: 'Compra de usado PF', operacao: 'compra_usado_pf', naturezaOperacao: 'Compra de mercadoria usada', cfopDentroEstado: '1102', cfopForaEstado: '2102', icmsSituacao: '900' }),
      perfil({ id: 'dev', nome: 'Devolução de venda', operacao: 'devolucao_venda', naturezaOperacao: 'Devolução de venda', cfopDentroEstado: '1202', cfopForaEstado: '2202', icmsSituacao: '900' }),
    ],
  };
}

const produtos: Record<string, ProdutoIn> = {
  cap: { id: 'cap', nome: 'Capinha iPhone 13', sku: 'CAP13', categoria: 'acessorio', fiscal: { ncm: '39269090', origem: '0' } },
  pel: { id: 'pel', nome: 'Película 3D', sku: 'PEL3D', categoria: 'acessorio', fiscal: { ncm: '39199090', origem: '0' } },
  tela: { id: 'tela', nome: 'Tela iPhone 11', sku: 'TELA11', categoria: 'peca', fiscal: { ncm: '85177900', origem: '2' } },
  semncm: { id: 'semncm', nome: 'Cabo genérico', sku: 'CABO', categoria: 'acessorio' },
  ruim: { id: 'ruim', nome: 'Item NCM inexistente', sku: 'RUIM', categoria: 'acessorio', fiscal: { ncm: '00000000', origem: '0' } },
  demora: { id: 'demora', nome: 'Fone bluetooth', sku: 'DEMORA', categoria: 'acessorio', fiscal: { ncm: '85183000', origem: '0' } },
  fora: { id: 'fora', nome: 'Carregador', sku: 'FORA', categoria: 'acessorio', fiscal: { ncm: '85044010', origem: '0' } },
  iphone: { id: 'iphone', nome: 'iPhone 12 seminovo', sku: 'IP12', categoria: 'aparelho', condicao: 'seminovo', fiscal: { ncm: '85171300', origem: '0' } },
};

let seq = 0;
const venda = (itens: { produtoId: string; qtd?: number; preco: number }[], extra: Partial<{ desconto: number; pagamentos: { forma: string; valor: number }[] }> = {}) => {
  seq++;
  const subtotal = itens.reduce((t, i) => t + i.preco * (i.qtd || 1), 0);
  const desconto = extra.desconto || 0;
  return {
    id: `venda-${seq}-abc`,
    numero: 1000 + seq,
    data: new Date().toISOString(),
    itens: itens.map((i) => ({ produtoId: i.produtoId, descricao: produtos[i.produtoId].nome, qtd: i.qtd || 1, preco: i.preco })),
    subtotal,
    desconto,
    pagamentos: extra.pagamentos || [{ forma: 'pix', valor: subtotal - desconto }],
  };
};

async function emitirVenda(v: ReturnType<typeof venda>, modelo: 'nfe' | 'nfce' = 'nfce', cliente?: Parameters<typeof prepararVenda>[4], empresaId = A) {
  const e = armazem.empresa(empresaId)!;
  const origem = { tipo: 'venda' as const, id: v.id, numero: v.numero };
  const prep = prepararVenda(e, modelo, v, produtos, cliente, new Set(servico.itensJaFaturados(e.id, origem).keys()));
  if (!prep.nota) throw new Error(prep.pendencias.map((p) => p.mensagem).join(' | '));
  return servico.emitir({ empresaId, origem, nota: prep.nota, origemItens: prep.origemItens, usuario: admin });
}

const postsDaRef = (ref: string) => mock.requisicoes.filter((r: { metodo: string; ref: string | null }) => r.metodo === 'POST' && r.ref === ref).length;

beforeAll(async () => {
  mock = criarFocusMock();
  base = await mock.iniciar();
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'celltech-fiscal-'));
  process.env.CELLTECH_USER_DATA = raiz;
  process.env.CELLTECH_FOCUS_URL = base;
  process.env.CELLTECH_CONSULTA_URL = base;
  process.env.CELLTECH_FISCAL_ESPERA_MS = '5';
  process.env.CELLTECH_FISCAL_TIMEOUT_MS = '400';
  armazem.configurarRaiz(raiz);
  cofre.configurarRaizCofre(raiz);
  servico.limparProvedores();
  servico.registrarProvedor(focusNFe);
});

afterAll(async () => {
  await mock.parar();
  fs.rmSync(raiz, { recursive: true, force: true });
});

beforeEach(() => {
  armazem.recarregar();
  fs.rmSync(path.join(raiz, 'dados'), { recursive: true, force: true });
  armazem.recarregar();
  armazem.salvarEmpresa(empresaPronta(A));
  armazem.salvarEmpresa(empresaPronta(B));
  cofre.guardar(A, cofre.nomeToken('homologacao'), 'tokenhomologacaoempresaA01');
  cofre.guardar(B, cofre.nomeToken('homologacao'), 'tokenhomologacaoempresaB01');
});

describe('fiscal: validações básicas', () => {
  it('CPF/CNPJ, CFOP x sentido da operação e CSOSN x regime', () => {
    expect(cnpjValido(A)).toBe(true);
    expect(cnpjValido('11222333000182')).toBe(false);
    expect(cpfValido('52998224725')).toBe(true);
    expect(cpfValido('11111111111')).toBe(false);
    expect(cfopCoerente('5102', false, false)).toBeNull();
    expect(cfopCoerente('5102', true, false)).toMatch(/saída/);
    expect(cfopCoerente('5102', false, true)).toMatch(/outro estado/);
    expect(icmsCoerente('102', 'simples')).toBeNull();
    expect(icmsCoerente('00', 'simples')).toMatch(/CSOSN/);
    expect(icmsCoerente('102', 'normal')).toMatch(/CST/);
  });

  it('traduz rejeições da SEFAZ para português com o próximo passo', () => {
    expect(traduzirMensagem('778 - Rejeição: Informado NCM inexistente')).toMatch(/NCM informado não existe/);
    expect(traduzirMensagem('HTTP Basic: Access denied.')).toMatch(/token/);
    expect(traduzirMensagem('fetch failed')).toMatch(/consulta antes de tentar de novo/);
  });
});

describe('fiscal: 1. prontidão e 2. configuração inválida', () => {
  it('empresa só com CNPJ não está pronta e diz o que falta (sem marcar nada como pronto)', () => {
    const e = armazem.empresaNova(A);
    const p = prontidao(e);
    expect(p.find((i) => i.id === 'cnpj')!.ok).toBe(true);
    for (const id of ['empresa', 'ie', 'im', 'cred-homologacao', 'certificado', 'csc', 'servico', 'perfis', 'teste', 'producao']) expect(p.find((i) => i.id === id)!.ok, id).toBe(false);
    expect(bloqueiosEmissao(e, 'homologacao').length).toBeGreaterThan(0);
  });

  it('empresa configurada pode testar em homologação, mas não produção antes da nota de teste', () => {
    const e = armazem.empresa(A)!;
    expect(bloqueiosEmissao(e, 'homologacao')).toEqual([]);
    expect(podeLiberarProducao(e).map((i) => i.id)).toEqual(expect.arrayContaining(['cred-producao', 'teste']));
  });

  it('perfil incoerente ou sem confirmação do contador bloqueia a emissão', () => {
    const ruim = perfil({ operacao: 'compra_usado_pf', cfopDentroEstado: '5102', icmsSituacao: '00', confirmadoContador: false });
    const probs = problemasPerfil(ruim, 'simples');
    expect(probs.join(' ')).toMatch(/saída/);
    expect(probs.join(' ')).toMatch(/CSOSN/);
    expect(probs).toContain('confirmação do contador');
    const e = { ...armazem.empresa(A)!, perfis: [perfil({ confirmadoContador: false })] };
    expect(bloqueiosEmissao(e, 'homologacao').map((b) => b.id)).toContain('perfis');
  });

  it('certificado vencido bloqueia', () => {
    const e = { ...armazem.empresa(A)!, certificado: { situacao: 'confirmado' as const, validoAte: '2020-01-01' } };
    expect(bloqueiosEmissao(e, 'homologacao').map((b) => b.id)).toContain('certificado');
  });
});

describe('fiscal: 3-6. preparo das notas a partir do que já existe', () => {
  it('NFC-e: rateia desconto, mapeia pagamentos e não inventa tributação', () => {
    const e = armazem.empresa(A)!;
    const v = venda([{ produtoId: 'cap', preco: 60 }, { produtoId: 'pel', preco: 40 }], { desconto: 10, pagamentos: [{ forma: 'dinheiro', valor: 50 }, { forma: 'credito', valor: 40 }] });
    const r = prepararVenda(e, 'nfce', v, produtos);
    expect(r.pendencias).toEqual([]);
    const n = r.nota!;
    expect(n.itens.map((i) => i.desconto)).toEqual([6, 4]);
    expect(n.valorTotal).toBe(90);
    expect(n.pagamentos).toEqual([{ forma: '01', valor: 50, descricao: undefined }, { forma: '03', valor: 40, descricao: undefined }]);
    expect(n.itens[0]).toMatchObject({ cfop: '5102', ncm: '39269090', icmsSituacao: '102' });
    const j = payloadMercadoria(e, n, 'homologacao');
    expect(j.items[0].descricao).toBe('NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL');
    expect(j.formas_pagamento[1]).toMatchObject({ forma_pagamento: '03', tipo_integracao: 2 });
  });

  it('produto sem NCM ou sem perfil gera pendência para o contador, sem nota', () => {
    const e = { ...armazem.empresa(A)!, perfis: [] };
    const r = prepararVenda(e, 'nfce', venda([{ produtoId: 'semncm', preco: 30 }]), produtos);
    expect(r.nota).toBeUndefined();
    expect(r.pendencias.map((p) => p.quem)).toContain('contador');
    expect(r.pendencias.map((p) => p.mensagem).join(' ')).toMatch(/NCM/);
  });

  it('NF-e para cliente de outro estado: CFOP interestadual; NFC-e recusada para esse cliente', () => {
    const e = armazem.empresa(A)!;
    const cliente = { nome: 'Empresa Cliente SP', documento: B, inscricaoEstadual: '110042490114', endereco: { logradouro: 'Rua A', numero: '1', bairro: 'Centro', municipio: 'São Paulo', codigoMunicipio: '3550308', uf: 'SP', cep: '01001000' } };
    expect(modeloSugerido(e, cliente)).toBe('nfe');
    const v = venda([{ produtoId: 'cap', preco: 100 }]);
    const nfe = prepararVenda(e, 'nfe', v, produtos, cliente);
    expect(nfe.pendencias).toEqual([]);
    expect(nfe.nota!.itens[0].cfop).toBe('6102');
    expect(nfe.nota!.localDestino).toBe(2);
    expect(nfe.nota!.consumidorFinal).toBe(false);
    const nfce = prepararVenda(e, 'nfce', v, produtos, cliente);
    expect(nfce.nota).toBeUndefined();
    expect(nfce.pendencias.map((p) => p.mensagem).join(' ')).toMatch(/dentro do estado|inscrição estadual/);
  });

  it('OS: mão de obra vai para NFS-e e peças para nota de mercadoria, sem cobrar duas vezes', () => {
    const e = armazem.empresa(A)!;
    const os_ = { id: 'os-77', numero: 77, desconto: 20, aparelho: { marca: 'Apple', modelo: 'iPhone 11', imei: '356789012345678' }, pagamentos: [{ forma: 'pix', valor: 380 }], itens: [{ id: 'i1', tipo: 'servico' as const, descricao: 'Troca de tela', qtd: 1, preco: 150 }, { id: 'i2', tipo: 'peca' as const, produtoId: 'tela', descricao: 'Tela iPhone 11', qtd: 1, preco: 250 }] };
    const s = prepararOS(e, 'servico', 'nfce', os_, produtos);
    expect(s.pendencias).toEqual([]);
    expect(s.nota).toMatchObject({ modelo: 'nfse', valorServicos: 150, desconto: 7.5, itemListaServico: '14.01', codigoTributacaoNacional: '140101' });
    expect(s.origemItens).toEqual(['i1']);
    const p = prepararOS(e, 'pecas', 'nfce', os_, produtos);
    expect(p.pendencias).toEqual([]);
    const pn = p.nota as NotaMercadoria;
    expect(pn.operacao).toBe('pecas_os');
    expect(pn.itens.map((i) => i.descricao)).toEqual(['Tela iPhone 11']);
    expect(pn.valorTotal).toBe(237.5);
    expect(pn.pagamentos.reduce((t, x) => t + x.valor, 0)).toBeCloseTo(237.5, 2);
    // já faturada a mão de obra: nada mais de serviço para faturar
    expect(prepararOS(e, 'servico', 'nfce', os_, produtos, undefined, new Set(['i1'])).nota).toBeUndefined();
  });

  it('compra de usado de pessoa física: NF-e de entrada exige CPF, endereço e perfil confirmado', () => {
    const e = armazem.empresa(A)!;
    const compra = { id: 'cmp-1', numero: 1, data: '2026-10-20', produto: produtos.iphone, descricao: 'iPhone 12 128GB usado', imei: '356789012345678', valor: 1500, formaPagamento: 'pix', vendedor: { nome: 'Maria Vendedora', documento: '529.982.247-25' } };
    const semEndereco = prepararCompraUsado(e, compra);
    expect(semEndereco.nota).toBeUndefined();
    expect(semEndereco.pendencias.map((p) => p.mensagem).join(' ')).toMatch(/endereço/);
    const ok = prepararCompraUsado(e, { ...compra, vendedor: { ...compra.vendedor, endereco: { logradouro: 'Rua B', numero: '2', bairro: 'Barra', municipio: 'Salvador', codigoMunicipio: '2927408', uf: 'BA', cep: '40140000' } } });
    expect(ok.pendencias).toEqual([]);
    expect(ok.nota).toMatchObject({ modelo: 'nfe', tipoDocumento: 0, operacao: 'compra_usado_pf' });
    expect(ok.nota!.itens[0]).toMatchObject({ cfop: '1102', icmsSituacao: '900', informacoesAdicionais: expect.stringContaining('IMEI 356789012345678') });
  });
});

describe('fiscal: 7-12. emissão contra o emissor simulado', () => {
  it('referência só com letras e números, estável e única', () => {
    const r = servico.referencia(A, { tipo: 'venda', id: 'venda-1-abc', numero: 12 }, 'nfce', 'venda', 1);
    expect(r).toMatch(/^[A-Za-z0-9]+$/);
    expect(r).toBe(servico.referencia(A, { tipo: 'venda', id: 'venda-1-abc', numero: 12 }, 'nfce', 'venda', 1));
    expect(r).not.toBe(servico.referencia(A, { tipo: 'venda', id: 'venda-1-abc', numero: 12 }, 'nfce', 'venda', 2));
  });

  it('7. NFC-e autorizada: guarda chave, XML e DANFE e marca o teste de homologação e o certificado', async () => {
    const d = await emitirVenda(venda([{ produtoId: 'cap', preco: 59.9 }]));
    expect(d.status).toBe('autorizado');
    expect(d.chave).toMatch(/^\d{44}$/);
    expect(d.numero).toBeTruthy();
    expect(fs.existsSync(d.arquivos.xml!)).toBe(true);
    expect(fs.readFileSync(d.arquivos.html!, 'utf8')).toContain('DANFE NFC-e');
    const e = armazem.empresa(A)!;
    expect(e.homologacaoOk.nfce).toBeTruthy();
    expect(e.certificado.situacao).toBe('confirmado');
    expect(d.eventos.map((x) => x.tipo)).toEqual(expect.arrayContaining(['envio', 'autorizacao']));
  });

  it('7b. NF-e assíncrona: processando → consulta → autorizada, com PDF', async () => {
    const cliente = { nome: 'Cliente PJ', documento: B, endereco: { logradouro: 'Rua C', numero: '3', bairro: 'Pituba', municipio: 'Salvador', codigoMunicipio: '2927408', uf: 'BA', cep: '41810000' } };
    const d = await emitirVenda(venda([{ produtoId: 'cap', preco: 80 }]), 'nfe', cliente);
    expect(d.status).toBe('autorizado');
    expect(fs.readFileSync(d.arquivos.pdf!).subarray(0, 4).toString()).toBe('%PDF');
    // em homologação o nome do destinatário é o texto obrigatório
    const post = mock.requisicoes.find((r: { metodo: string; ref: string }) => r.metodo === 'POST' && r.ref === d.ref);
    expect(post.corpo.nome_destinatario).toBe('NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL');
  });

  it('7c. NFS-e Nacional da mão de obra com série/número da DPS em sequência', async () => {
    const e = armazem.empresa(A)!;
    const os_ = { id: 'os-90', numero: 90, desconto: 0, aparelho: { marca: 'Samsung', modelo: 'A54' }, pagamentos: [], itens: [{ id: 's1', tipo: 'servico' as const, descricao: 'Troca de conector', qtd: 1, preco: 120 }] };
    const prep = prepararOS(e, 'servico', 'nfce', os_, produtos);
    const d = await servico.emitir({ empresaId: A, origem: { tipo: 'os', id: os_.id, numero: os_.numero }, nota: prep.nota!, origemItens: prep.origemItens, usuario: admin });
    expect(d.status).toBe('autorizado');
    expect(d.dps).toEqual({ serie: '1', numero: 1 });
    expect(d.codigoVerificacao).toBe('AB12CD34');
    expect(armazem.empresa(A)!.nfse.proximoNumero?.homologacao).toBe(2);
    const post = mock.requisicoes.find((r: { metodo: string; ref: string }) => r.metodo === 'POST' && r.ref === d.ref);
    expect(post.caminho).toBe('/v2/nfsen');
    expect(post.corpo).toMatchObject({ codigo_tributacao_nacional_iss: '140101', codigo_opcao_simples_nacional: 3, valor_servico: 120, numero_dps: 1 });
  });

  it('8. rejeição → corrigir → reenviar com a MESMA referência, guardando o histórico', async () => {
    const v = venda([{ produtoId: 'ruim', preco: 30 }]);
    const d1 = await emitirVenda(v);
    expect(d1.status).toBe('rejeitado');
    expect(d1.mensagem).toMatch(/NCM informado não existe/);
    // o produto é corrigido no cadastro e a nota é enviada de novo
    produtos.ruim.fiscal!.ncm = '39269090';
    const d2 = await emitirVenda(v);
    produtos.ruim.fiscal!.ncm = '00000000';
    expect(d2.id).toBe(d1.id);
    expect(d2.ref).toBe(d1.ref);
    expect(d2.tentativa).toBe(2);
    expect(d2.status).toBe('autorizado');
    expect(d2.eventos.some((x) => x.tipo === 'rejeicao')).toBe(true);
    expect(JSON.stringify(d2.eventos)).toContain('notaAnterior');
    expect(armazem.documentosDa(A).filter((x) => x.origem.id === v.id)).toHaveLength(1);
  });

  it('9. queda de rede após o envio: fica "verificando", a consulta encontra a nota autorizada e NÃO reenvia', async () => {
    const v = venda([{ produtoId: 'demora', preco: 199 }]);
    const d = await emitirVenda(v);
    expect(d.status).toBe('autorizado'); // descoberto pela consulta, não por um segundo envio
    expect(d.eventos.some((x) => x.tipo === 'verificacao')).toBe(true);
    expect(postsDaRef(d.ref)).toBe(1);
  });

  it('9b. emissor fora do ar: consulta confirma que nada foi emitido e o reenvio é seguro', async () => {
    const v = venda([{ produtoId: 'fora', preco: 79 }]);
    const d = await emitirVenda(v);
    expect(d.status).toBe('erro');
    expect(d.mensagem).toMatch(/não recebeu esta nota/);
    expect(servico.itensJaFaturados(A, { tipo: 'venda', id: v.id }).size).toBe(0);
  });

  it('10. duplicidade: a mesma venda não vira duas notas (nem com clique duplo)', async () => {
    const v = venda([{ produtoId: 'pel', preco: 35 }]);
    const e = armazem.empresa(A)!;
    const origem = { tipo: 'venda' as const, id: v.id, numero: v.numero };
    const prep = prepararVenda(e, 'nfce', v, produtos);
    const pedido = { empresaId: A, origem, nota: prep.nota!, origemItens: prep.origemItens, usuario: admin };
    // dois envios ao mesmo tempo: a trava da origem barra o segundo
    const [a, b] = await Promise.allSettled([servico.emitir(pedido), servico.emitir(pedido)]);
    expect([a, b].filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(([a, b].find((x) => x.status === 'rejected') as PromiseRejectedResult).reason.codigo).toBe('em_andamento');
    // depois de autorizada: o mesmo item não entra em outra nota, e a mensagem manda reimprimir
    await expect(servico.emitir(pedido)).rejects.toMatchObject({ codigo: 'duplicidade' });
    await expect(servico.emitir(pedido)).rejects.toThrow(/Reimprimir/);
    // a preparação também já não oferece os itens faturados
    await expect(emitirVenda(v)).rejects.toThrow(/já estão em nota fiscal/);
    expect(armazem.documentosDa(A).filter((x) => x.origem.id === v.id)).toHaveLength(1);
    expect(mock.requisicoes.filter((r: { metodo: string; ref: string }) => r.metodo === 'POST' && r.ref === armazem.documentosDa(A).find((x) => x.origem.id === v.id)!.ref)).toHaveLength(1);
  });

  it('11. reimprimir/baixar usa o arquivo guardado e nunca emite de novo', async () => {
    const d = await emitirVenda(venda([{ produtoId: 'cap', preco: 45 }]));
    const posts = mock.requisicoes.filter((r: { metodo: string }) => r.metodo === 'POST').length;
    const c1 = await servico.arquivo(A, d.id, 'pdf', vendedor);
    const c2 = await servico.arquivo(A, d.id, 'pdf', vendedor);
    const x = await servico.arquivo(A, d.id, 'xml', vendedor);
    expect(c1).toBe(c2);
    expect(fs.existsSync(x)).toBe(true);
    expect(mock.requisicoes.filter((r: { metodo: string }) => r.metodo === 'POST').length).toBe(posts);
    expect(armazem.documento(A, d.id).eventos.filter((e) => e.tipo === 'impressao')).toHaveLength(2);
  });

  it('12. cancelamento só por gestor, com justificativa, dentro do prazo; carta de correção só NF-e', async () => {
    const d = await emitirVenda(venda([{ produtoId: 'cap', preco: 50 }]));
    await expect(servico.cancelar(A, d.id, 'Cliente desistiu da compra', vendedor)).rejects.toMatchObject({ codigo: 'permissao' });
    await expect(servico.cancelar(A, d.id, 'curta', admin)).rejects.toMatchObject({ codigo: 'justificativa' });
    await expect(servico.cartaCorrecao(A, d.id, 'Correção do endereço do cliente', admin)).rejects.toMatchObject({ codigo: 'nao_suportado' });
    const c = await servico.cancelar(A, d.id, 'Cliente desistiu da compra no balcão', admin);
    expect(c.status).toBe('cancelado');
    expect(fs.existsSync(c.arquivos.xmlCancelamento!)).toBe(true);
    // a venda volta a poder ter nota (a cancelada não conta como ativa) e o histórico continua lá
    expect(servico.itensJaFaturados(A, d.origem).size).toBe(0);
    expect(armazem.documento(A, d.id).eventos.map((e) => e.tipo)).toEqual(expect.arrayContaining(['autorizacao', 'cancelamento']));
    // NFC-e fora do prazo de 30 minutos
    const d2 = await emitirVenda(venda([{ produtoId: 'cap', preco: 51 }]));
    const doc = armazem.documento(A, d2.id);
    doc.autorizadoEm = new Date(Date.now() - 31 * 60_000).toISOString();
    armazem.salvarDocumento(doc);
    await expect(servico.cancelar(A, d2.id, 'Cliente desistiu da compra no balcão', admin)).rejects.toThrow(/devolução/);
  });

  it('12b. NF-e: carta de correção e devolução referenciando a chave', async () => {
    const cliente = { nome: 'Cliente PJ', documento: B, endereco: { logradouro: 'Rua C', numero: '3', bairro: 'Pituba', municipio: 'Salvador', codigoMunicipio: '2927408', uf: 'BA', cep: '41810000' } };
    const d = await emitirVenda(venda([{ produtoId: 'cap', qtd: 2, preco: 40 }]), 'nfe', cliente);
    const c = await servico.cartaCorrecao(A, d.id, 'Complemento do endereço: sala 201', admin);
    expect(c.eventos.some((e) => e.tipo === 'carta_correcao')).toBe(true);
    const full = armazem.documento(A, d.id);
    const dev = prepararDevolucao(armazem.empresa(A)!, { chave: full.chave, nota: full.nota as NotaMercadoria, numero: full.numero }, [{ origemItem: 'item0', quantidade: 1 }]);
    expect(dev.pendencias).toEqual([]);
    expect(dev.nota).toMatchObject({ finalidade: 4, tipoDocumento: 0, chavesReferenciadas: [full.chave] });
    expect(dev.nota!.itens[0]).toMatchObject({ cfop: '1202', quantidade: 1, valorBruto: 40 });
    const dd = await servico.emitir({ empresaId: A, origem: { tipo: 'devolucao', id: d.id, numero: d.origem.numero }, nota: dev.nota!, origemItens: dev.origemItens, usuario: admin });
    expect(dd.status).toBe('autorizado');
    const post = mock.requisicoes.find((r: { metodo: string; ref: string }) => r.metodo === 'POST' && r.ref === dd.ref);
    expect(post.corpo.notas_referenciadas).toEqual([{ chave_nfe: full.chave }]);
    expect(post.corpo.finalidade_emissao).toBe(4);
  });
});

describe('fiscal: 13-15. isolamento, credenciais e migração', () => {
  it('13. documentos de uma empresa não aparecem nem podem ser alterados pela outra', async () => {
    const d = await emitirVenda(venda([{ produtoId: 'cap', preco: 33 }]));
    expect(armazem.documentosDa(B).some((x) => x.id === d.id)).toBe(false);
    expect(() => armazem.documento(B, d.id)).toThrow(/não encontrado/);
    await expect(servico.arquivo(B, d.id, 'pdf', admin)).rejects.toThrow();
    expect(() => armazem.salvarDocumento({ ...armazem.documento(A, d.id), empresaId: B })).toThrow(/outra empresa/);
    // o token da empresa B não enxerga a referência da A no emissor
    const ctxB = servico.contexto(armazem.empresa(B)!, 'homologacao');
    expect(await focusNFe.consultar(ctxB, armazem.documento(A, d.id))).toBeNull();
  });

  it('14. tokens ficam só no cofre: nunca no banco fiscal, e o token errado é recusado com mensagem clara', async () => {
    const banco = fs.readFileSync(path.join(raiz, 'dados', 'fiscal.json'), 'utf8');
    expect(banco).not.toContain('tokenhomologacaoempresaA01');
    expect(fs.readFileSync(path.join(raiz, 'dados', 'fiscal-cofre.json'), 'utf8')).not.toContain('tokenhomologacaoempresaA01'); // codificado
    const ok = await focusNFe.testarAcesso(servico.contexto(armazem.empresa(A)!, 'homologacao'));
    expect(ok.ok).toBe(true);
    const ruim = await focusNFe.testarAcesso({ empresa: armazem.empresa(A)!, ambiente: 'homologacao', token: 'tokenerrado000000000000' });
    expect(ruim).toMatchObject({ ok: false, mensagem: expect.stringMatching(/recusou o token/) });
    expect(() => servico.contexto(armazem.empresa(A)!, 'producao')).toThrow(/token de produção/);
    // o envio de arquivos públicos (fora do emissor) vai sem o token
    expect(mock.requisicoes.filter((r: { caminho: string; temAuth: boolean }) => r.caminho.startsWith('/arquivos/') && !r.temAuth).length).toBe(0);
  });

  it('15. migração: banco antigo/incompleto ganha os campos novos sem perder nada', () => {
    const b = armazem.migrar({ versao: 0, empresas: { [A]: { id: A, cnpj: A, razaoSocial: 'Antiga', perfis: [perfil({})] } as unknown as EmpresaFiscal }, documentos: [{ id: 'x' } as never] });
    expect(b.versao).toBe(armazem.VERSAO_BANCO_FISCAL);
    expect(b.empresas[A].razaoSocial).toBe('Antiga');
    expect(b.empresas[A].nfse.padrao).toBe('nacional');
    expect(b.empresas[A].perfis).toHaveLength(1);
    expect(b.documentos).toHaveLength(1);
    expect(b.auditoria).toEqual([]);
  });
});

describe('fiscal: consultas públicas e cadastro automático', () => {
  it('busca CNPJ (Receita) com IE (cadastro estadual) e CEP com código IBGE', async () => {
    const d = await consultarCnpj('11.222.333/0001-81');
    expect(d).toMatchObject({ razaoSocial: 'LOJA DE CELULARES TESTE LTDA', situacao: 'ATIVA', regimeSugerido: 'simples', endereco: { codigoMunicipio: '2927408', uf: 'BA', cep: '40060001' } });
    expect(d.inscricoesEstaduais).toEqual([{ uf: 'BA', numero: '123456789', ativa: true }]);
    await expect(consultarCnpj('11222333000182')).rejects.toThrow(/inválido/);
    expect((await consultarCep('40060-001')).codigoMunicipio).toBe('2927408');
  });

  it('modo revenda: cadastra a empresa no emissor com o Token Master e recebe os tokens', async () => {
    const r = await cadastrarEmpresaNoEmissor('tokenmasterrevenda000000001', armazem.empresa(A)!, { certificadoBase64: Buffer.from('pfx').toString('base64'), senhaCertificado: '1234' });
    expect(r.tokenHomologacao).toMatch(/^tokenhomologacao/);
    expect(r.certificadoValidoAte).toMatch(/^2027/);
    const post = mock.requisicoes.find((x: { caminho: string; metodo: string }) => x.caminho === '/v2/empresas' && x.metodo === 'POST');
    expect(post.corpo).toMatchObject({ cnpj: A, regime_tributario: 1, habilita_nfce: true, habilita_nfsen_homologacao: true });
    await expect(cadastrarEmpresaNoEmissor('tokenerrado', armazem.empresa(A)!, {})).rejects.toThrow(/Token Master/);
  });
});

describe('fiscal: correções do teste geral', () => {
  it('venda sem itens ou com quantidade/preço inválido não vira nota e explica o motivo', () => {
    const e = armazem.empresa(A)!;
    const vazia = prepararVenda(e, 'nfce', { id: 'v-vazia', numero: 1, data: '', itens: [], subtotal: 0, desconto: 0, pagamentos: [] }, produtos);
    expect(vazia.nota).toBeUndefined();
    expect(vazia.pendencias[0].mensagem).toBe('Esta venda não tem itens.');
    const neg = prepararVenda(e, 'nfce', { id: 'v-neg', numero: 2, data: '', itens: [{ produtoId: 'cap', descricao: 'Capa', qtd: -1, preco: 10 }], subtotal: -10, desconto: 0, pagamentos: [] }, produtos);
    expect(neg.nota).toBeUndefined();
    expect(neg.pendencias.map((p) => p.mensagem).join(' ')).toMatch(/quantidade ou preço inválido/);
  });

  it('DANFE em HTML guardado no computador ganha <base> para imagens e estilos relativos', () => {
    expect(comBase('<html><head><title>x</title></head><body><img src="/qr.png"></body></html>', 'https://api.focusnfe.com.br/notas_fiscais_consumidor/NFCe1.html')).toContain('<head><base href="https://api.focusnfe.com.br/notas_fiscais_consumidor/">');
    expect(comBase('<p>sem head</p>', 'https://h/x/y.html')).toMatch(/^<base href="https:\/\/h\/x\/">/);
    expect(comBase('<head><base href="https://outro/"></head>', 'https://h/a.html')).toBe('<head><base href="https://outro/"></head>');
    expect(comBase('<p>x</p>')).toBe('<p>x</p>');
  });

  it('o token só vai para o próprio emissor (mesma origem), nunca para um endereço parecido', async () => {
    const vistos: { url: string; auth?: string }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      vistos.push({ url, auth: (init?.headers as Record<string, string>)?.Authorization });
      return new Response(Buffer.from('%PDF'), { status: 200 });
    }) as typeof fetch;
    try {
      const ctx = { empresa: armazem.empresa(A)!, ambiente: 'homologacao' as const, token: 'segredo123' };
      await focusNFe.baixar(ctx, `${base}/arquivos/a.pdf`);
      await focusNFe.baixar(ctx, 'https://homologacao.focusnfe.com.br.site-falso.com/a.pdf');
      await expect(focusNFe.baixar(ctx, 'http://site-falso.com/a.pdf')).rejects.toThrow(/inseguro/);
    } finally {
      globalThis.fetch = original;
    }
    expect(vistos[0].auth).toMatch(/^Basic /);
    expect(vistos[1].auth).toBeUndefined();
    expect(vistos).toHaveLength(2);
  });

  it('arquivo fiscal danificado: avisa uma vez, guarda a cópia e restaura a última cópia diária boa', () => {
    const f = path.join(raiz, 'dados', 'fiscal.json');
    armazem.salvarEmpresa({ ...armazem.empresa(A)!, nomeFantasia: 'PRIMEIRA GRAVAÇÃO' }); // grava a cópia diária
    armazem.salvarEmpresa({ ...armazem.empresa(A)!, nomeFantasia: 'ANTES DO DEFEITO' }); // e ela acompanha a última
    fs.writeFileSync(f, '{ quebrado');
    armazem.recarregar();
    expect(() => armazem.ler()).toThrow(/danificado.*cópia automática/);
    expect(() => armazem.ler()).toThrow(armazem.ErroArquivoDanificado);
    expect(fs.readdirSync(path.join(raiz, 'dados')).filter((x) => x.includes('.corrompido-'))).toHaveLength(1);
    const data = armazem.restaurarUltimaCopia();
    expect(data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(armazem.empresa(A)?.cnpj).toBe(A);
    expect(armazem.empresa(A)?.nomeFantasia).toBe('ANTES DO DEFEITO');
  });

  it('backup: junta empresas e notas de outro computador sem apagar nem trocar as daqui', async () => {
    const d = await emitirVenda(venda([{ produtoId: 'cap', preco: 20 }]));
    const backup = JSON.parse(JSON.stringify(armazem.ler()));
    const nova = { ...backup.documentos[0], id: 'doc-de-outro-pc', ref: 'refoutropc' };
    backup.documentos.push(nova);
    backup.empresas['11444777000161'] = { ...backup.empresas[A], id: '11444777000161', cnpj: '11444777000161', credenciais: { homologacao: true, producao: true } };
    const alterada = { ...backup.documentos.find((x: { id: string }) => x.id === d.id), status: 'cancelado' };
    backup.documentos = backup.documentos.map((x: { id: string }) => (x.id === d.id ? alterada : x));
    const r = armazem.mesclar(backup);
    expect(r).toEqual({ empresas: 1, documentos: 1 });
    expect(armazem.documento(A, d.id).status).toBe('autorizado'); // o que já existia não muda
    expect(armazem.empresa('11444777000161')!.credenciais).toEqual({ homologacao: false, producao: false });
    expect(armazem.mesclar(backup)).toEqual({ empresas: 0, documentos: 0 });
  });
});
