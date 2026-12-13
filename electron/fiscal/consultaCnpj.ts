/**
 * Consulta de dados PÚBLICOS da empresa e de CEP, para preencher o cadastro fiscal sem digitar tudo:
 *  - CNPJ: BrasilAPI (dados abertos da Receita Federal) — razão social, endereço, código IBGE, CNAE, situação,
 *    Simples/MEI. A inscrição estadual não está na Receita: tenta a consulta aberta do CNPJá (cadastro das SEFAZ).
 *  - CEP: ViaCEP (logradouro, bairro, cidade, UF e código IBGE).
 * Nada aqui é secreto; tudo é conferido pela loja antes de salvar. Sem internet, a loja preenche à mão.
 */
import { soDigitos, cnpjValido } from './validacao';
import type { EnderecoFiscal, RegimeTributario } from './tipos';

export interface DadosCnpj {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  situacao: string;
  endereco: EnderecoFiscal;
  telefone?: string;
  email?: string;
  cnae?: string;
  cnaeDescricao?: string;
  simples: boolean | null;
  mei: boolean | null;
  regimeSugerido: RegimeTributario | '';
  inscricoesEstaduais: { uf: string; numero: string; ativa: boolean }[];
  fonte: string;
}

/** Só os testes automáticos podem trocar o endereço, e só por um servidor local. */
const local = (v?: string) => (v && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(v.replace(/\/$/, '')) ? v.replace(/\/$/, '') : '');
const URLS = () => {
  const t = local(process.env.CELLTECH_CONSULTA_URL);
  return {
    brasilapi: t ? `${t}/brasilapi` : 'https://brasilapi.com.br',
    cnpja: t ? `${t}/cnpja` : 'https://open.cnpja.com',
    viacep: t ? `${t}/viacep` : 'https://viacep.com.br',
  };
};

async function obter(url: string, ms = 15000): Promise<{ status: number; json: any }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    const texto = await r.text();
    let json: any = null;
    try {
      json = JSON.parse(texto);
    } catch {
      json = null;
    }
    return { status: r.status, json };
  } catch (e) {
    throw new Error((e as Error)?.name === 'AbortError' ? 'A consulta demorou demais. Tente de novo ou preencha à mão.' : 'Sem internet para consultar. Preencha à mão ou tente de novo.');
  } finally {
    clearTimeout(t);
  }
}

const titulo = (s: string) => String(s || '').trim();

export async function consultarCnpj(cnpjDigitado: string): Promise<DadosCnpj> {
  const cnpj = soDigitos(cnpjDigitado);
  if (!cnpjValido(cnpj)) throw new Error('CNPJ inválido. Confira os 14 números.');
  const u = URLS();
  const r = await obter(`${u.brasilapi}/api/cnpj/v1/${cnpj}`);
  if (r.status === 404) throw new Error('CNPJ não encontrado na base pública da Receita Federal.');
  if (r.status === 429) throw new Error('Muitas consultas seguidas. Espere um minuto e tente de novo.');
  if (r.status !== 200 || !r.json) throw new Error('O serviço de consulta de CNPJ não respondeu agora. Tente de novo ou preencha à mão.');
  const j = r.json;
  const ddd = soDigitos(j.ddd_telefone_1);
  const simples = typeof j.opcao_pelo_simples === 'boolean' ? j.opcao_pelo_simples : null;
  const mei = typeof j.opcao_pelo_mei === 'boolean' ? j.opcao_pelo_mei : null;
  const dados: DadosCnpj = {
    cnpj,
    razaoSocial: titulo(j.razao_social),
    nomeFantasia: titulo(j.nome_fantasia),
    situacao: titulo(j.descricao_situacao_cadastral) || 'desconhecida',
    endereco: {
      logradouro: [titulo(j.descricao_tipo_de_logradouro), titulo(j.logradouro)].filter(Boolean).join(' ').trim() || titulo(j.logradouro),
      numero: titulo(j.numero) || 'S/N',
      complemento: titulo(j.complemento) || undefined,
      bairro: titulo(j.bairro),
      municipio: titulo(j.municipio),
      codigoMunicipio: j.codigo_municipio_ibge ? String(j.codigo_municipio_ibge) : undefined,
      uf: titulo(j.uf).toUpperCase(),
      cep: soDigitos(j.cep),
    },
    telefone: ddd || undefined,
    email: j.email ? String(j.email).toLowerCase() : undefined,
    cnae: j.cnae_fiscal ? String(j.cnae_fiscal) : undefined,
    cnaeDescricao: j.cnae_fiscal_descricao || undefined,
    simples,
    mei,
    regimeSugerido: mei ? 'mei' : simples ? 'simples' : simples === false ? 'normal' : '',
    inscricoesEstaduais: [],
    fonte: 'Receita Federal (BrasilAPI)',
  };
  // inscrição estadual: consulta aberta do CNPJá (limite baixo de consultas; falha não impede o resto)
  try {
    const c = await obter(`${u.cnpja}/office/${cnpj}`, 10000);
    if (c.status === 200 && Array.isArray(c.json?.registrations))
      dados.inscricoesEstaduais = c.json.registrations.map((x: any) => ({ uf: String(x.state || ''), numero: soDigitos(x.number), ativa: !!x.enabled })).filter((x: { numero: string }) => x.numero);
    if (dados.inscricoesEstaduais.length) dados.fonte += ' + cadastro estadual (CNPJá)';
  } catch {
    /* segue sem IE */
  }
  if (!dados.endereco.codigoMunicipio && dados.endereco.cep) {
    const cep = await consultarCep(dados.endereco.cep).catch(() => null);
    if (cep?.codigoMunicipio) dados.endereco.codigoMunicipio = cep.codigoMunicipio;
  }
  return dados;
}

export async function consultarCep(cepDigitado: string): Promise<EnderecoFiscal> {
  const cep = soDigitos(cepDigitado);
  if (cep.length !== 8) throw new Error('CEP inválido (8 números).');
  const r = await obter(`${URLS().viacep}/ws/${cep}/json/`);
  if (r.status !== 200 || !r.json || r.json.erro) throw new Error('CEP não encontrado.');
  const j = r.json;
  return { logradouro: titulo(j.logradouro), numero: '', complemento: titulo(j.complemento) || undefined, bairro: titulo(j.bairro), municipio: titulo(j.localidade), codigoMunicipio: j.ibge ? String(j.ibge) : undefined, uf: titulo(j.uf).toUpperCase(), cep };
}
