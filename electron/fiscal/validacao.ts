/**
 * Validações fiscais puras (sem Electron): documentos, códigos e prontidão da empresa.
 * Usadas pelo processo principal antes de qualquer envio — a interface também mostra o resultado.
 */
import type { Ambiente, EmpresaFiscal, ItemProntidao, ModeloDoc, Operacao, PerfilFiscal } from './tipos';

export const soDigitos = (s: string | undefined | null) => String(s || '').replace(/\D/g, '');

export function cpfValido(v: string) {
  const c = soDigitos(v);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export function cnpjValido(v: string) {
  const c = soDigitos(v);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((t, p, i) => t + p * Number(c[i]), 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}

/** NCM: 8 dígitos (a existência na tabela oficial é conferida pela SEFAZ/provedor). */
export const ncmValido = (v: string) => /^\d{8}$/.test(soDigitos(v)) && soDigitos(v) === String(v).replace(/\./g, '');
export const cestValido = (v: string) => /^\d{7}$/.test(soDigitos(v));
export const cepValido = (v: string) => /^\d{8}$/.test(soDigitos(v));
export const ibgeValido = (v: string | undefined) => /^\d{7}$/.test(soDigitos(v));
export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];

/**
 * CFOP: 4 dígitos; o primeiro indica o sentido — 1/2/3 entradas (estado / outro estado / exterior),
 * 5/6/7 saídas. Conferimos só a coerência com a operação; o código em si é escolhido pelo contador.
 */
export function cfopCoerente(cfop: string, entrada: boolean, interestadual: boolean): string | null {
  const c = soDigitos(cfop);
  if (!/^\d{4}$/.test(c)) return 'O CFOP tem 4 números.';
  const d = c[0];
  if (entrada && !['1', '2', '3'].includes(d)) return `O CFOP ${c} é de saída, mas esta nota é de entrada (precisa começar com 1 ou 2).`;
  if (!entrada && !['5', '6', '7'].includes(d)) return `O CFOP ${c} é de entrada, mas esta nota é de saída (precisa começar com 5 ou 6).`;
  if (interestadual && (d === '1' || d === '5')) return `O CFOP ${c} é de operação dentro do estado, mas o destinatário é de outro estado.`;
  if (!interestadual && (d === '2' || d === '6')) return `O CFOP ${c} é de operação com outro estado, mas o destinatário é do mesmo estado.`;
  return null;
}

/** Situação do ICMS coerente com o regime: Simples/MEI usam CSOSN (3 dígitos); regime normal usa CST (2 dígitos). */
export function icmsCoerente(situacao: string, regime: EmpresaFiscal['regime']): string | null {
  const s = soDigitos(situacao);
  if (!s) return 'Falta a situação tributária do ICMS (CSOSN ou CST) — informada pelo contador.';
  if ((regime === 'simples' || regime === 'mei' || regime === 'simples_excesso') && s.length !== 3) return `Empresa do Simples Nacional/MEI usa CSOSN (3 números); "${situacao}" não é um CSOSN.`;
  if (regime === 'normal' && s.length !== 2) return `Empresa do regime normal usa CST do ICMS (2 números); "${situacao}" não é um CST.`;
  return null;
}

export const NOME_OPERACAO: Record<Operacao, string> = {
  venda: 'Venda de mercadoria',
  pecas_os: 'Peças empregadas no conserto',
  servico_os: 'Serviço de conserto (mão de obra)',
  compra_usado_pf: 'Compra de aparelho usado de pessoa física',
  devolucao_venda: 'Devolução de venda',
};

/** Problemas de um perfil fiscal (vazio = completo e coerente). */
export function problemasPerfil(p: PerfilFiscal, regime: EmpresaFiscal['regime']): string[] {
  const out: string[] = [];
  if (!p.naturezaOperacao.trim()) out.push('natureza da operação');
  const entrada = p.operacao === 'compra_usado_pf' || p.operacao === 'devolucao_venda';
  const e1 = cfopCoerente(p.cfopDentroEstado, entrada, false);
  if (e1) out.push(`CFOP dentro do estado: ${e1}`);
  if (p.cfopForaEstado) {
    const e2 = cfopCoerente(p.cfopForaEstado, entrada, true);
    if (e2) out.push(`CFOP fora do estado: ${e2}`);
  }
  const e3 = icmsCoerente(p.icmsSituacao, regime);
  if (e3) out.push(e3);
  if (!/^\d{2}$/.test(soDigitos(p.pisSituacao))) out.push('CST do PIS (2 números)');
  if (!/^\d{2}$/.test(soDigitos(p.cofinsSituacao))) out.push('CST da COFINS (2 números)');
  if (!p.confirmadoContador) out.push('confirmação do contador');
  return out;
}

export const certificadoVencido = (e: EmpresaFiscal) => !!e.certificado.validoAte && Date.parse(e.certificado.validoAte) < Date.now();

const okEndereco = (e?: EmpresaFiscal['endereco']) => !!e && !!e.logradouro && !!e.numero && !!e.bairro && !!e.municipio && ibgeValido(e.codigoMunicipio) && UFS.includes(e.uf) && cepValido(e.cep);

/**
 * Lista de prontidão: o que está pronto e o que falta para emitir em homologação (teste, sem valor fiscal) e em
 * produção. Nunca marca "pronto" só porque o CNPJ foi digitado.
 */
export function prontidao(e: EmpresaFiscal): ItemProntidao[] {
  const itens: ItemProntidao[] = [];
  const add = (i: ItemProntidao) => itens.push(i);
  const modelos = (['nfe', 'nfce', 'nfse'] as ModeloDoc[]).filter((m) => e[m].habilitado);

  add({ id: 'cnpj', titulo: 'CNPJ válido', ok: cnpjValido(e.cnpj), detalhe: cnpjValido(e.cnpj) ? '' : 'Digite o CNPJ da loja (14 números).', quem: 'loja', bloqueia: ['homologacao', 'producao'] });
  const situacao = e.consultaCnpj?.situacao || '';
  add({
    id: 'cadastro',
    titulo: 'Cadastro na Receita Federal conferido',
    ok: !!e.consultaCnpj && /ativa/i.test(situacao),
    detalhe: !e.consultaCnpj ? 'Clique em "Buscar dados do CNPJ" para conferir o cadastro público.' : /ativa/i.test(situacao) ? '' : `A Receita informa situação "${situacao}". Só CNPJ ativo pode emitir notas.`,
    quem: 'loja',
    bloqueia: ['producao'],
  });
  const faltaEmpresa = [!e.razaoSocial && 'razão social', !okEndereco(e.endereco) && 'endereço completo com código IBGE do município', !e.regime && 'regime tributário'].filter(Boolean);
  add({ id: 'empresa', titulo: 'Dados da empresa completos', ok: !faltaEmpresa.length, detalhe: faltaEmpresa.length ? `Falta: ${faltaEmpresa.join(', ')}.` : '', quem: 'loja', bloqueia: ['homologacao', 'producao'] });
  const precisaIE = e.nfe.habilitado || e.nfce.habilitado;
  add({
    id: 'ie',
    titulo: 'Inscrição estadual (para notas de mercadoria)',
    ok: !precisaIE || !!soDigitos(e.inscricaoEstadual),
    detalhe: precisaIE && !soDigitos(e.inscricaoEstadual) ? 'Informe a inscrição estadual (consta no cadastro da SEFAZ-BA ou com o contador). Sem ela não há NF-e/NFC-e.' : '',
    quem: 'contador',
    bloqueia: ['homologacao', 'producao'],
  });
  add({
    id: 'im',
    titulo: 'Inscrição municipal (para notas de serviço)',
    ok: !e.nfse.habilitado || !!soDigitos(e.inscricaoMunicipal),
    detalhe: e.nfse.habilitado && !soDigitos(e.inscricaoMunicipal) ? 'Informe a inscrição municipal (cadastro na prefeitura). Sem ela não há NFS-e.' : '',
    quem: 'contador',
    bloqueia: ['homologacao', 'producao'],
  });
  add({ id: 'modelos', titulo: 'Tipos de nota escolhidos', ok: modelos.length > 0, detalhe: modelos.length ? '' : 'Escolha quais notas a loja vai emitir (NFC-e, NF-e, NFS-e).', quem: 'loja', bloqueia: ['homologacao', 'producao'] });
  for (const amb of ['homologacao', 'producao'] as Ambiente[]) {
    const nome = amb === 'homologacao' ? 'teste (homologação)' : 'produção';
    add({
      id: `cred-${amb}`,
      titulo: `Acesso ao emissor de notas — ${nome}`,
      ok: e.credenciais[amb] && !!e.credencialValidada[amb],
      detalhe: !e.credenciais[amb] ? `Cole o token de ${nome} da conta da loja no emissor (Focus NFe).` : !e.credencialValidada[amb] ? 'Token guardado, mas ainda não conferido. Clique em "Testar acesso".' : '',
      quem: 'provedor',
      bloqueia: [amb],
    });
  }
  add({
    id: 'certificado',
    titulo: 'Certificado digital A1 da empresa',
    ok: e.certificado.situacao !== 'pendente' && !certificadoVencido(e),
    detalhe: certificadoVencido(e)
      ? `O certificado venceu em ${e.certificado.validoAte!.slice(0, 10)}. Renove o A1 e envie de novo ao emissor.`
      : e.certificado.situacao === 'confirmado'
        ? e.certificado.validoAte
          ? `Válido até ${e.certificado.validoAte.slice(0, 10)}.`
          : 'Confirmado pela primeira nota autorizada.'
        : e.certificado.situacao === 'enviado'
          ? 'Enviado ao emissor; fica confirmado quando a primeira nota de teste for autorizada.'
          : 'Envie o certificado A1 (.pfx) da empresa ao emissor. Ele assina as notas em nome da loja.',
    quem: 'loja',
    bloqueia: ['homologacao', 'producao'],
  });
  if (e.nfce.habilitado)
    add({
      id: 'csc',
      titulo: 'Código de segurança da NFC-e (CSC)',
      ok: e.nfce.cscInformado,
      detalhe: e.nfce.cscInformado ? '' : 'Gere o CSC e o ID do token no portal da SEFAZ-BA e cadastre no emissor. Sem ele a NFC-e não sai.',
      quem: 'portal',
      bloqueia: ['homologacao', 'producao'],
    });
  if (e.nfse.habilitado) {
    const s = e.servico;
    const falta = [!s.itemListaServico && 'item da lista de serviços', s.aliquotaIss === undefined && 'alíquota do ISS', !s.confirmadoContador && 'confirmação do contador'].filter(Boolean);
    add({ id: 'servico', titulo: 'Tributação do serviço de conserto', ok: !falta.length, detalhe: falta.length ? `Falta: ${falta.join(', ')}.` : '', quem: 'contador', bloqueia: ['homologacao', 'producao'] });
  }
  const precisaPerfil: Operacao[] = [];
  if (e.nfe.habilitado || e.nfce.habilitado) precisaPerfil.push('venda');
  const semPerfil = precisaPerfil.filter((op) => !e.perfis.some((p) => p.operacao === op && !problemasPerfil(p, e.regime).length));
  const comProblema = e.perfis.filter((p) => problemasPerfil(p, e.regime).length);
  add({
    id: 'perfis',
    titulo: 'Tributação das mercadorias (perfis fiscais)',
    ok: !semPerfil.length && !comProblema.length,
    detalhe: semPerfil.length
      ? `Cadastre e confirme com o contador o perfil de: ${semPerfil.map((o) => NOME_OPERACAO[o].toLowerCase()).join(', ')}.`
      : comProblema.length
        ? `Revise: ${comProblema.map((p) => `${p.nome} (${problemasPerfil(p, e.regime).join('; ')})`).join(' · ')}`
        : '',
    quem: 'contador',
    bloqueia: ['homologacao', 'producao'],
  });
  const faltaTeste = modelos.filter((m) => !e.homologacaoOk[m]);
  add({
    id: 'teste',
    titulo: 'Nota de teste autorizada em homologação',
    ok: modelos.length > 0 && !faltaTeste.length,
    detalhe: faltaTeste.length ? `Emita uma nota de teste (sem valor fiscal) de: ${faltaTeste.map((m) => NOME_MODELO[m]).join(', ')}.` : '',
    quem: 'loja',
    bloqueia: ['producao'],
  });
  add({
    id: 'producao',
    titulo: 'Produção liberada',
    ok: !!e.producaoLiberada,
    detalhe: e.producaoLiberada ? `Liberada em ${e.producaoLiberada.em.slice(0, 10)} por ${e.producaoLiberada.por}.` : 'Depois de tudo acima, o administrador libera a emissão com valor fiscal.',
    quem: 'loja',
    bloqueia: ['producao'],
  });
  return itens;
}

export const NOME_MODELO: Record<ModeloDoc, string> = { nfe: 'NF-e (modelo 55)', nfce: 'NFC-e (modelo 65)', nfse: 'NFS-e (serviço)' };

/** Pode emitir no ambiente? Devolve os itens que bloqueiam. */
export function bloqueiosEmissao(e: EmpresaFiscal, amb: Ambiente) {
  return prontidao(e).filter((i) => !i.ok && i.bloqueia.includes(amb));
}

/** Pode liberar produção? (tudo pronto menos o próprio item "produção liberada"). */
export const podeLiberarProducao = (e: EmpresaFiscal) => prontidao(e).filter((i) => !i.ok && i.bloqueia.includes('producao') && i.id !== 'producao');
