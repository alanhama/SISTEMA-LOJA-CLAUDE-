/**
 * Ferramentas fiscais do assistente. A IA pode LER a situação, PREENCHER o cadastro (a partir de foto/PDF do
 * cartão CNPJ, alvará, inscrições), corrigir NCM/origem de produtos e endereço de clientes, consultar notas
 * pendentes e emitir notas — sempre com a confirmação da tela. Ela NUNCA marca a confirmação do contador,
 * não vê tokens/certificado e não libera a produção.
 */
import type { Ferramenta } from './tools';
import type { EmpresaFiscal, PerfilFiscal } from '../lib/fiscal';
import { clienteIn, fiscalApi, osIn, produtosIn, usuarioAcao, vendaIn, NOME_MODELO, STATUS_FISCAL } from '../lib/fiscal';
import { useStore } from '../lib/store';
import { onlyDigits } from '../lib/format';
import type { Role } from '../lib/types';

const GESTAO: Role[] = ['admin', 'gerente'];
const COMERCIAL: Role[] = ['admin', 'gerente', 'vendedor'];
const S = () => useStore.getState();
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v)).trim();

function api() {
  const a = fiscalApi();
  if (!a) throw new Error('As notas fiscais só funcionam no aplicativo instalado (não no navegador).');
  return a;
}
async function ok<T>(p: Promise<{ ok: true; dados: T } | { ok: false; erro: string }>) {
  const r = await p;
  if (!r.ok) throw new Error(r.erro);
  return r.dados;
}

export const FERRAMENTAS_FISCAIS: Ferramenta[] = [
  {
    name: 'fiscal_situacao',
    roles: COMERCIAL,
    rotulo: 'Conferindo as notas fiscais',
    description:
      'Situação do módulo fiscal: dados da empresa (sem segredos), o que falta para emitir (lista de prontidão com quem resolve), ambiente (teste/produção), perfis de tributação com problema e as notas com problema (rejeitadas, não enviadas, aguardando). Use antes de qualquer ação fiscal e para diagnosticar rejeições.',
    input_schema: { type: 'object', properties: {} },
    run: async () => {
      const est = await ok(api().estado());
      if (!est.atual) return { configurado: false, orientacao: 'Nenhuma empresa cadastrada. Peça o CNPJ (ou foto/PDF do cartão CNPJ) e use fiscal_preencher_cadastro.' };
      const e = est.atual.empresa;
      const docs = await ok(api().documentos(undefined, { limite: 300 }));
      const problemas = docs
        .filter((d) => ['rejeitado', 'erro', 'verificando', 'processando'].includes(d.status))
        .slice(0, 15)
        .map((d) => ({ id: d.id, nota: `${NOME_MODELO[d.modelo]}${d.numero ? ` nº ${d.numero}` : ''}`, situacao: STATUS_FISCAL[d.status].label, origem: `${d.origem.tipo} ${d.origem.numero}`, mensagem: d.mensagem, itens: d.itens.map((i) => i.descricao) }));
      return {
        empresa: { cnpj: e.cnpj, razao_social: e.razaoSocial, nome_fantasia: e.nomeFantasia, ie: e.inscricaoEstadual, im: e.inscricaoMunicipal, regime: e.regime, endereco: e.endereco, receita: e.consultaCnpj },
        ambiente: e.ambiente === 'producao' ? 'produção (valor fiscal)' : 'homologação (teste, sem valor fiscal)',
        tipos: { nfce: e.nfce.habilitado, nfe: e.nfe.habilitado, nfse: e.nfse.habilitado ? e.nfse.padrao : false },
        servico: e.servico,
        perfis: e.perfis.map((p) => ({ id: p.id, nome: p.nome, operacao: p.operacao, cfop: p.cfopDentroEstado, icms: p.icmsSituacao, confirmado_contador: p.confirmadoContador, problemas: est.atual!.perfisComProblema[p.id] })),
        falta: est.atual.prontidao.filter((i) => !i.ok).map((i) => ({ item: i.titulo, detalhe: i.detalhe, quem_resolve: i.quem })),
        notas_com_problema: problemas,
        empresas_cadastradas: est.empresas.length,
      };
    },
  },
  {
    name: 'fiscal_buscar_cnpj',
    roles: GESTAO,
    rotulo: 'Consultando o CNPJ na Receita',
    description: 'Busca os dados públicos de um CNPJ (Receita Federal + cadastro estadual): razão social, endereço com código IBGE, situação, Simples/MEI e inscrição estadual quando houver.',
    input_schema: { type: 'object', properties: { cnpj: { type: 'string' } }, required: ['cnpj'] },
    run: async (i) => ok(api().consultarCnpj(str(i.cnpj))),
  },
  {
    name: 'fiscal_preencher_cadastro',
    escrita: true,
    roles: GESTAO,
    rotulo: 'Preenchendo o cadastro fiscal',
    description:
      'Cria (pelo CNPJ) ou atualiza o cadastro fiscal da empresa com dados lidos de documentos (cartão CNPJ, comprovante de inscrição estadual/municipal, alvará) ou informados pelo usuário. Também liga os tipos de nota e grava a tributação do serviço INFORMADA pelo contador. Não preencha campo que não esteja no documento ou na fala do usuário. Nunca marca confirmação do contador.',
    input_schema: {
      type: 'object',
      properties: {
        cnpj: { type: 'string', description: 'CNPJ da empresa (obrigatório quando ainda não existe cadastro ou para escolher outra empresa)' },
        razao_social: { type: 'string' }, nome_fantasia: { type: 'string' }, inscricao_estadual: { type: 'string' }, inscricao_municipal: { type: 'string' },
        regime: { type: 'string', enum: ['mei', 'simples', 'simples_excesso', 'normal'] }, cnae: { type: 'string' }, telefone: { type: 'string' }, email: { type: 'string' },
        logradouro: { type: 'string' }, numero: { type: 'string' }, complemento: { type: 'string' }, bairro: { type: 'string' }, municipio: { type: 'string' }, codigo_municipio_ibge: { type: 'string' }, uf: { type: 'string' }, cep: { type: 'string' },
        emitir_nfce: { type: 'boolean' }, emitir_nfe: { type: 'boolean' }, emitir_nfse: { type: 'boolean' }, nfse_padrao: { type: 'string', enum: ['nacional', 'municipal'] },
        servico_item_lista: { type: 'string', description: 'item da LC 116 informado pelo contador (ex.: 14.01)' },
        servico_codigo_nacional: { type: 'string', description: 'código de tributação nacional de 6 dígitos informado pelo contador' },
        servico_aliquota_iss: { type: 'number' },
        buscar_receita: { type: 'boolean', description: 'true = completa os campos vazios com a consulta pública do CNPJ' },
      },
    },
    resumo: (i) => {
      const campos = Object.entries(i).filter(([k, v]) => v !== undefined && v !== '' && k !== 'buscar_receita');
      return `Cadastro fiscal${i.cnpj ? ` do CNPJ ${str(i.cnpj)}` : ''}:\n${campos.map(([k, v]) => `• ${k.replace(/_/g, ' ')}: ${String(v)}`).join('\n')}${i.buscar_receita ? '\n• completar com os dados públicos da Receita' : ''}`;
    },
    run: async (i, ctx) => {
      const a = api();
      const u = usuarioAcao(ctx.usuario);
      let est = await ok(a.estado());
      const cnpj = onlyDigits(str(i.cnpj));
      if (cnpj && (!est.atual || est.atual.empresa.id !== cnpj)) est = est.empresas.some((x) => x.id === cnpj) ? await ok(a.selecionarEmpresa(cnpj)) : await ok(a.criarEmpresa(cnpj, u));
      if (!est.atual) throw new Error('Informe o CNPJ da empresa para começar o cadastro.');
      const e = est.atual.empresa;
      const alt: Partial<EmpresaFiscal> = {};
      if (i.buscar_receita) {
        const d = await a.consultarCnpj(e.cnpj);
        if (d.ok) {
          const ie = d.dados.inscricoesEstaduais.find((x) => x.ativa && x.uf === d.dados.endereco.uf);
          Object.assign(alt, {
            razaoSocial: e.razaoSocial || d.dados.razaoSocial,
            nomeFantasia: e.nomeFantasia || d.dados.nomeFantasia,
            endereco: e.endereco.logradouro ? e.endereco : d.dados.endereco,
            regime: e.regime || d.dados.regimeSugerido,
            inscricaoEstadual: e.inscricaoEstadual || ie?.numero || '',
            cnae: e.cnae || d.dados.cnae,
            consultaCnpj: { em: new Date().toISOString(), fonte: d.dados.fonte, situacao: d.dados.situacao, simples: d.dados.simples, mei: d.dados.mei },
          });
        }
      }
      const t = (k: string) => (i[k] === undefined || i[k] === '' ? undefined : str(i[k]));
      if (t('razao_social')) alt.razaoSocial = t('razao_social');
      if (t('nome_fantasia')) alt.nomeFantasia = t('nome_fantasia');
      if (t('inscricao_estadual')) alt.inscricaoEstadual = t('inscricao_estadual');
      if (t('inscricao_municipal')) alt.inscricaoMunicipal = t('inscricao_municipal');
      if (t('regime')) alt.regime = t('regime') as EmpresaFiscal['regime'];
      if (t('cnae')) alt.cnae = t('cnae');
      if (t('telefone')) alt.telefone = t('telefone');
      if (t('email')) alt.email = t('email');
      const end = { ...(alt.endereco || e.endereco) };
      const mapa: Record<string, keyof typeof end> = { logradouro: 'logradouro', numero: 'numero', complemento: 'complemento', bairro: 'bairro', municipio: 'municipio', codigo_municipio_ibge: 'codigoMunicipio', uf: 'uf', cep: 'cep' };
      let mudouEnd = !!alt.endereco;
      for (const [k, campo] of Object.entries(mapa))
        if (t(k)) {
          (end as Record<string, string>)[campo] = t(k)!;
          mudouEnd = true;
        }
      if (mudouEnd && end.cep && !end.codigoMunicipio) {
        const c = await a.consultarCep(end.cep);
        if (c.ok) end.codigoMunicipio = c.dados.codigoMunicipio;
      }
      if (mudouEnd) alt.endereco = end;
      if (i.emitir_nfce !== undefined) alt.nfce = { ...e.nfce, habilitado: !!i.emitir_nfce };
      if (i.emitir_nfe !== undefined) alt.nfe = { ...e.nfe, habilitado: !!i.emitir_nfe };
      if (i.emitir_nfse !== undefined || i.nfse_padrao) alt.nfse = { ...e.nfse, habilitado: i.emitir_nfse === undefined ? e.nfse.habilitado : !!i.emitir_nfse, padrao: (t('nfse_padrao') as 'nacional' | 'municipal') || e.nfse.padrao };
      if (t('servico_item_lista') || t('servico_codigo_nacional') || i.servico_aliquota_iss !== undefined)
        alt.servico = { ...e.servico, itemListaServico: t('servico_item_lista') || e.servico.itemListaServico, codigoTributacaoNacional: onlyDigits(t('servico_codigo_nacional') || '') || e.servico.codigoTributacaoNacional, aliquotaIss: i.servico_aliquota_iss === undefined ? e.servico.aliquotaIss : Number(i.servico_aliquota_iss), confirmadoContador: false };
      const final = await ok(a.salvarEmpresa(e.id, alt, u));
      return {
        ok: true,
        salvos: Object.keys(alt),
        ainda_falta: final.atual?.prontidao.filter((x) => !x.ok).map((x) => `${x.titulo} (${x.quem})${x.detalhe ? `: ${x.detalhe}` : ''}`),
        lembrete: 'Tokens do emissor, certificado A1 e CSC são colados pelo usuário em Configurações › Notas fiscais. A confirmação da tributação é do contador.',
      };
    },
  },
  {
    name: 'fiscal_rascunho_perfil',
    escrita: true,
    roles: GESTAO,
    rotulo: 'Preparando a tributação para o contador',
    description:
      'Cria ou atualiza um perfil de tributação (CFOP, CSOSN/CST, PIS, COFINS) com códigos INFORMADOS pelo contador (por exemplo, numa mensagem ou PDF dele). Fica como rascunho "aguardando contador": quem confirma é uma pessoa na tela. Nunca invente códigos.',
    input_schema: {
      type: 'object',
      properties: {
        perfil_id: { type: 'string', description: 'id de um perfil existente para atualizar (opcional)' },
        nome: { type: 'string' },
        operacao: { type: 'string', enum: ['venda', 'pecas_os', 'compra_usado_pf', 'devolucao_venda'] },
        categorias: { type: 'array', items: { type: 'string', enum: ['aparelho', 'acessorio', 'peca'] } },
        somente_usados: { type: 'boolean' },
        natureza_operacao: { type: 'string' },
        cfop_dentro_estado: { type: 'string' },
        cfop_fora_estado: { type: 'string' },
        icms_situacao: { type: 'string', description: 'CSOSN (3 dígitos, Simples/MEI) ou CST (2 dígitos, regime normal)' },
        pis_situacao: { type: 'string' },
        cofins_situacao: { type: 'string' },
        informacoes_adicionais: { type: 'string' },
      },
      required: ['operacao', 'natureza_operacao', 'cfop_dentro_estado', 'icms_situacao', 'pis_situacao', 'cofins_situacao'],
    },
    resumo: (i) => `Perfil "${str(i.nome) || str(i.operacao)}" (aguardando confirmação do contador): CFOP ${str(i.cfop_dentro_estado)}${i.cfop_fora_estado ? `/${str(i.cfop_fora_estado)}` : ''}, ICMS ${str(i.icms_situacao)}, PIS ${str(i.pis_situacao)}, COFINS ${str(i.cofins_situacao)}`,
    run: async (i, ctx) => {
      const a = api();
      const est = await ok(a.estado());
      if (!est.atual) throw new Error('Cadastre a empresa primeiro.');
      const e = est.atual.empresa;
      const atual = e.perfis.find((p) => p.id === str(i.perfil_id));
      const p: PerfilFiscal = {
        id: atual?.id || `perfil-${Date.now().toString(36)}`,
        nome: str(i.nome) || atual?.nome || str(i.operacao),
        operacao: str(i.operacao) as PerfilFiscal['operacao'],
        categorias: Array.isArray(i.categorias) ? (i.categorias as string[]) : atual?.categorias || [],
        somenteUsados: !!i.somente_usados,
        naturezaOperacao: str(i.natureza_operacao),
        cfopDentroEstado: onlyDigits(str(i.cfop_dentro_estado)),
        cfopForaEstado: onlyDigits(str(i.cfop_fora_estado)) || undefined,
        icmsSituacao: onlyDigits(str(i.icms_situacao)),
        pisSituacao: onlyDigits(str(i.pis_situacao)),
        cofinsSituacao: onlyDigits(str(i.cofins_situacao)),
        informacoesAdicionais: str(i.informacoes_adicionais) || undefined,
        confirmadoContador: false,
      };
      const lista = atual ? e.perfis.map((x) => (x.id === p.id ? p : x)) : [...e.perfis, p];
      const r = await ok(a.salvarEmpresa(e.id, { perfis: lista }, usuarioAcao(ctx.usuario)));
      return { ok: true, perfil_id: p.id, problemas: r.atual?.perfisComProblema[p.id], proximo_passo: 'Peça ao responsável marcar "O contador conferiu e confirmou" em Configurações › Notas fiscais › Tributação.' };
    },
  },
  {
    name: 'fiscal_dados_produto',
    escrita: true,
    roles: GESTAO,
    rotulo: 'Corrigindo dados fiscais do produto',
    description: 'Grava NCM (8 dígitos), CEST (7), origem da mercadoria (0-8) e unidade de um produto do estoque. Use quando a nota for recusada por falta/erro de NCM ou quando o usuário informar (ex.: nota do fornecedor). Não invente NCM: use o informado ou o que estiver em documento.',
    input_schema: { type: 'object', properties: { produto_id: { type: 'string' }, ncm: { type: 'string' }, cest: { type: 'string' }, origem: { type: 'string' }, unidade: { type: 'string' } }, required: ['produto_id'] },
    resumo: (i) => {
      const p = S().produtos.find((x) => x.id === i.produto_id);
      return `Dados fiscais de "${p?.nome || i.produto_id}": ${['ncm', 'cest', 'origem', 'unidade'].filter((k) => i[k] !== undefined).map((k) => `${k.toUpperCase()} ${str(i[k])}`).join(', ')}`;
    },
    run: (i) => {
      const p = S().produtos.find((x) => x.id === str(i.produto_id));
      if (!p) throw new Error('Produto não encontrado. Use buscar_produtos para achar o id.');
      const ncm = i.ncm !== undefined ? onlyDigits(str(i.ncm)) : p.fiscal?.ncm;
      if (ncm && ncm.length !== 8) throw new Error('O NCM tem 8 números.');
      const cest = i.cest !== undefined ? onlyDigits(str(i.cest)) : p.fiscal?.cest;
      if (cest && cest.length !== 7) throw new Error('O CEST tem 7 números.');
      const origem = i.origem !== undefined ? str(i.origem) : p.fiscal?.origem;
      if (origem && !/^[0-8]$/.test(origem)) throw new Error('A origem é um número de 0 a 8.');
      S().upsert('produtos', { ...p, fiscal: { ...p.fiscal, ncm: ncm || undefined, cest: cest || undefined, origem: origem || undefined, unidade: str(i.unidade).toUpperCase() || p.fiscal?.unidade } });
      return { ok: true };
    },
  },
  {
    name: 'fiscal_endereco_cliente',
    escrita: true,
    roles: COMERCIAL,
    rotulo: 'Completando endereço do cliente',
    description: 'Grava o endereço completo (em campos) e, se for empresa contribuinte, a inscrição estadual de um cliente — exigidos na NF-e. O CEP completa cidade/UF/IBGE.',
    input_schema: {
      type: 'object',
      properties: { cliente_id: { type: 'string' }, cep: { type: 'string' }, logradouro: { type: 'string' }, numero: { type: 'string' }, complemento: { type: 'string' }, bairro: { type: 'string' }, municipio: { type: 'string' }, uf: { type: 'string' }, inscricao_estadual: { type: 'string' } },
      required: ['cliente_id'],
    },
    resumo: (i) => `Endereço fiscal de ${S().clientes.find((c) => c.id === i.cliente_id)?.nome || i.cliente_id}: ${[i.logradouro, i.numero, i.bairro, i.municipio, i.uf, i.cep].filter(Boolean).join(', ')}${i.inscricao_estadual ? ` · IE ${str(i.inscricao_estadual)}` : ''}`,
    run: async (i) => {
      const c = S().clientes.find((x) => x.id === str(i.cliente_id));
      if (!c) throw new Error('Cliente não encontrado. Use buscar_clientes para achar o id.');
      let end = { logradouro: '', numero: '', bairro: '', municipio: '', uf: '', cep: '', ...c.fiscal?.endereco };
      const cep = onlyDigits(str(i.cep));
      if (cep.length === 8) {
        end.cep = cep;
        const r = await fiscalApi()?.consultarCep(cep);
        if (r?.ok) end = { ...end, ...r.dados, numero: end.numero, cep };
      }
      for (const k of ['logradouro', 'numero', 'complemento', 'bairro', 'municipio', 'uf'] as const) if (str(i[k])) (end as Record<string, string>)[k] = k === 'uf' ? str(i[k]).toUpperCase() : str(i[k]);
      S().upsert('clientes', { ...c, fiscal: { ...c.fiscal, endereco: end, inscricaoEstadual: str(i.inscricao_estadual) || c.fiscal?.inscricaoEstadual } });
      return { ok: true, endereco: end };
    },
  },
  {
    name: 'fiscal_consultar_nota',
    roles: COMERCIAL,
    rotulo: 'Consultando a nota no emissor',
    description: 'Consulta no emissor o resultado de uma nota que ficou "aguardando" ou "verificando" (não emite nada).',
    input_schema: { type: 'object', properties: { documento_id: { type: 'string' } }, required: ['documento_id'] },
    run: async (i) => {
      const est = await ok(api().estado());
      const d = await ok(api().consultar(est.atual!.empresa.id, str(i.documento_id)));
      return { situacao: STATUS_FISCAL[d.status].label, numero: d.numero, mensagem: d.mensagem };
    },
  },
  {
    name: 'fiscal_emitir_nota',
    escrita: true,
    roles: GESTAO,
    rotulo: 'Emitindo nota fiscal',
    description:
      'Emite a nota de uma venda (NFC-e ou NF-e) ou de uma OS (NFS-e da mão de obra ou nota das peças). O sistema monta a nota com os cadastros e bloqueia duplicidade. Se faltar algo, devolve a lista de pendências para você resolver com as outras ferramentas.',
    input_schema: {
      type: 'object',
      properties: {
        origem: { type: 'string', enum: ['venda', 'os_servico', 'os_pecas'] },
        numero: { type: 'integer', description: 'número da venda ou da OS' },
        modelo: { type: 'string', enum: ['nfce', 'nfe'], description: 'para venda/peças (vazio = sugestão automática)' },
      },
      required: ['origem', 'numero'],
    },
    resumo: (i) => `Emitir ${i.origem === 'os_servico' ? 'NFS-e da mão de obra da OS' : i.origem === 'os_pecas' ? `${i.modelo === 'nfe' ? 'NF-e' : 'nota'} das peças da OS` : `${i.modelo === 'nfe' ? 'NF-e' : i.modelo === 'nfce' ? 'NFC-e' : 'nota'} da venda`} nº ${str(i.numero)}`,
    run: async (i, ctx) => {
      const s = S();
      const u = usuarioAcao(ctx.usuario);
      const n = Number(i.numero);
      const modelo = (str(i.modelo) || undefined) as 'nfe' | 'nfce' | undefined;
      let pedido;
      if (i.origem === 'venda') {
        const v = s.vendas.find((x) => x.numero === n);
        if (!v) throw new Error(`Venda nº ${n} não encontrada.`);
        if (v.status === 'cancelada') throw new Error('Esta venda foi cancelada.');
        pedido = { tipo: 'venda' as const, modelo, usuario: u, venda: vendaIn(v), produtos: produtosIn(s.produtos, v.itens.map((x) => x.produtoId)), cliente: clienteIn(s.clientes.find((c) => c.id === v.clienteId)) };
      } else {
        const os = s.ordens.find((x) => x.numero === n);
        if (!os) throw new Error(`OS nº ${n} não encontrada.`);
        pedido = { tipo: i.origem as 'os_servico' | 'os_pecas', modelo, usuario: u, os: osIn(os), produtos: produtosIn(s.produtos, os.itens.map((x) => x.produtoId)), cliente: clienteIn(s.clientes.find((c) => c.id === os.clienteId)) };
      }
      const prep = await ok(api().preparar(pedido));
      if (prep.bloqueios.length) return { emitida: false, configuracao_incompleta: prep.bloqueios.map((b) => `${b.titulo}: ${b.detalhe}`) };
      if (!prep.nota) return { emitida: false, pendencias: prep.pendencias.map((p) => `${p.mensagem} (resolve: ${p.quem})`) };
      const d = await ok(api().emitir(pedido));
      return { emitida: d.status === 'autorizado', situacao: STATUS_FISCAL[d.status].label, numero: d.numero, ambiente: d.ambiente, mensagem: d.mensagem, documento_id: d.id };
    },
  },
];

/** Instruções ("skill") do assistente para a parte fiscal — entram no prompt do sistema. */
export const SKILL_FISCAL = [
  '## Notas fiscais (skill)',
  '- O sistema emite NFC-e (venda ao consumidor no estado), NF-e (empresa, outro estado, compra de usado de pessoa física, devolução) e NFS-e (mão de obra do conserto) por um emissor autorizado (Focus NFe). Peças usadas no conserto vão em nota de mercadoria, a mão de obra em NFS-e — nunca as duas coisas na mesma nota.',
  '- Cadastro a partir de documentos: quando o usuário mandar foto/PDF do cartão CNPJ, comprovante de inscrição estadual/municipal ou alvará, leia com atenção e chame fiscal_preencher_cadastro só com o que está escrito (CNPJ, razão social, fantasia, endereço, CNAE, IE, IM, regime). Use buscar_receita=true para completar pela consulta pública. Depois mostre o que ainda falta (fiscal_situacao).',
  '- Tributação (CFOP, CSOSN/CST, PIS, COFINS, NCM, item da lista de serviços, alíquota de ISS) é decisão do contador. Você só grava códigos que o usuário ou o contador informaram (fiscal_rascunho_perfil, fiscal_dados_produto) e sempre como rascunho; quem confirma é uma pessoa na tela. Nunca invente código fiscal nem diga que está "certo" sem o contador.',
  '- Você não vê nem pede tokens, senha do certificado ou CSC: o usuário cola esses dados em Configurações › Notas fiscais. Também não libera a produção.',
  '- Rejeição ou falha: chame fiscal_situacao, leia a mensagem, explique em linguagem simples e corrija o que for cadastro (NCM do produto, endereço/CPF do cliente, dados da empresa). Depois oriente "Corrigir e reenviar" (ou use fiscal_emitir_nota). Se for configuração do emissor/SEFAZ (certificado, CSC, token), explique o passo e onde fazer.',
  '- Nota "verificando"/"aguardando": use fiscal_consultar_nota antes de qualquer reenvio (nunca emita outra nota para a mesma venda/OS).',
  '- Se o problema parecer defeito do programa (erro inesperado, tela quebrada), use relatar_problema.',
].join('\n');
