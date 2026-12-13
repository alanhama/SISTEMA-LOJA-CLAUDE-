import { useEffect } from 'react';
import { useStore } from '../lib/store';
import { desktop } from '../lib/bridge';
import { nowISO } from '../lib/format';
import type { IAConfig, ProvedorIA } from '../lib/types';
import { PROVEDORES, provedor } from './providers';
import { aiFetch, lerChave, salvarChave } from './transport';
import { gerarTexto, listarModelos } from './llm';
import { useLimites } from './limites';
import { modeloLeve, modelosNovos, versaoMaisNova } from './versoes';
import { toast } from '../components/ui';

/**
 * Contas dos provedores de IA: conectar (login ou chave), buscar os modelos de cada conta (sozinho, de tempos em
 * tempos), trocar para a versão nova do modelo quando ela sai e mostrar o limite de uso.
 */

/** Configuração para falar com um provedor que não é necessariamente o que está em uso. */
export function cfgDoProvedor(ia: IAConfig, prov: ProvedorIA, modelo?: string): IAConfig {
  if (prov === ia.provedor) return modelo ? { ...ia, modelo } : ia;
  const p = provedor(prov);
  return { ...ia, provedor: prov, baseUrl: p.baseUrl, protocolo: p.protocolo, modelo: modelo || p.modeloPadrao };
}

export async function contaConectada(prov: ProvedorIA): Promise<boolean> {
  const p = provedor(prov);
  if (!p.precisaChave) return useStore.getState().settings.ia.provedor === prov;
  return !!(await lerChave(prov));
}

const setIA = (f: (ia: IAConfig) => IAConfig) => useStore.getState().setSettings((s) => ({ ...s, ia: f(s.ia) }));

/**
 * Busca os modelos da conta e guarda a lista. Se for o provedor em uso e a troca automática estiver ligada,
 * passa a usar a versão nova do modelo quando ela aparece.
 */
export async function atualizarCatalogo(prov: ProvedorIA, o: { avisar?: boolean } = {}): Promise<string[]> {
  const ia = useStore.getState().settings.ia;
  const modelos = await listarModelos(cfgDoProvedor(ia, prov));
  const antes = ia.catalogo?.[prov]?.modelos;
  const novos = modelosNovos(antes, modelos);
  const info = provedor(prov);
  let troca: { de: string; para: string } | null = null;
  setIA((atual) => {
    const prox: IAConfig = {
      ...atual,
      catalogo: { ...atual.catalogo, [prov]: { modelos, atualizadoEm: nowISO(), novos: novos.length ? novos : atual.catalogo?.[prov]?.novos?.filter((m) => modelos.includes(m)) } },
    };
    if (atual.provedor === prov && atual.atualizarModelo !== false && atual.modelo) {
      const nova = versaoMaisNova(atual.modelo, modelos);
      if (nova) {
        troca = { de: atual.modelo, para: nova };
        prox.modelo = nova;
      }
    }
    return prox;
  });
  if (troca) {
    const t = troca as { de: string; para: string };
    toast.success(`IA atualizada: saiu a versão nova do modelo (${t.de} → ${t.para}). O assistente já usa a nova.`);
  } else if (o.avisar && novos.length) {
    toast.info(`${info.nome}: ${novos.length} modelo(s) novo(s) disponível(is) — ${novos.slice(0, 3).join(', ')}${novos.length > 3 ? '…' : ''}.`);
  }
  return modelos;
}

/** Atualiza a lista de modelos de todas as contas conectadas (ao abrir o programa e a cada 6 horas). */
export async function atualizarTodasAsContas(o: { avisar?: boolean } = {}) {
  const r: { prov: ProvedorIA; ok: boolean; erro?: string }[] = [];
  for (const p of PROVEDORES) {
    if (p.id === 'custom' || !(await contaConectada(p.id))) continue;
    try {
      await atualizarCatalogo(p.id, o);
      await consultarConta(p.id).catch(() => undefined);
      r.push({ prov: p.id, ok: true });
    } catch (e) {
      r.push({ prov: p.id, ok: false, erro: (e as Error).message });
    }
  }
  return r;
}

/** Crédito/saldo informados pela própria conta (OpenRouter e DeepSeek têm endereço para isso). */
export async function consultarConta(prov: ProvedorIA) {
  const chave = await lerChave(prov);
  if (!chave) return;
  const auth = { Authorization: `Bearer ${chave}` };
  if (prov === 'openrouter') {
    const r = await aiFetch('https://openrouter.ai/api/v1/key', { headers: auth });
    if (!r.ok) throw new Error(`OpenRouter respondeu ${r.status}`);
    const d = (await r.json())?.data || {};
    useLimites.getState().atualizar(prov, {
      credito: { usado: Number(d.usage) || 0, limite: d.limit === null || d.limit === undefined ? null : Number(d.limit), gratis: !!d.is_free_tier, rotulo: d.label },
    });
  } else if (prov === 'deepseek') {
    const r = await aiFetch('https://api.deepseek.com/user/balance', { headers: auth });
    if (!r.ok) throw new Error(`DeepSeek respondeu ${r.status}`);
    const b = (await r.json())?.balance_infos?.[0];
    if (b) useLimites.getState().atualizar(prov, { saldo: { valor: Number(b.total_balance) || 0, moeda: b.currency || 'USD' } });
  }
}

/**
 * Faz uma pergunta curtinha ao provedor só para ler o limite que vem na resposta
 * (o custo é de poucos tokens). O OpenRouter e o DeepSeek informam sem precisar perguntar.
 */
export async function medirLimite(prov: ProvedorIA) {
  if (prov === 'openrouter' || prov === 'deepseek') return consultarConta(prov);
  const ia = useStore.getState().settings.ia;
  const lista = ia.catalogo?.[prov]?.modelos || [];
  const modelo = prov === ia.provedor && ia.modelo ? ia.modelo : modeloLeve(lista);
  if (!modelo) throw new Error('Atualize a lista de modelos desta conta primeiro.');
  await gerarTexto({ ...cfgDoProvedor(ia, prov, modelo), esforco: 'low' }, { system: 'Responda só OK.', prompt: 'OK?', maxTokens: 64 }).catch((e) => {
    // o limite chega mesmo quando a resposta é cortada; só repassa erro de conta/conexão
    if (!/max|token|length/i.test((e as Error).message)) throw e;
  });
}

/** Passa a usar esta conta no assistente (mantém o modelo se ele existir nela, senão escolhe o recomendado). */
export function usarConta(prov: ProvedorIA, modelo?: string) {
  const info = provedor(prov);
  setIA((ia) => {
    const lista = ia.catalogo?.[prov]?.modelos || [];
    const escolhido = modelo || (ia.provedor === prov && ia.modelo) || (info.modeloPadrao && (lista.includes(info.modeloPadrao) || !lista.length) ? info.modeloPadrao : '') || lista[0] || '';
    return { ...ia, provedor: prov, baseUrl: ia.provedor === prov ? ia.baseUrl : info.baseUrl, protocolo: info.protocolo, modelo: escolhido };
  });
}

export async function desconectarConta(prov: ProvedorIA) {
  await salvarChave(prov, '');
  useLimites.getState().limpar(prov);
  setIA((ia) => {
    const catalogo = { ...ia.catalogo };
    delete catalogo[prov];
    return { ...ia, catalogo };
  });
}

/* ------------------------------ Entrar com a conta ------------------------------ */

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const VERIF_LS = 'ct-openrouter-verificador';

/**
 * Login no OpenRouter (OAuth oficial com PKCE): abre o site, a pessoa entra com Google/e-mail e autoriza,
 * e a chave volta sozinha para o cofre. No aplicativo desktop o retorno chega por um endereço local
 * temporário; no navegador, por uma janela de login.
 */
export async function entrarOpenRouter(): Promise<void> {
  const d = desktop();
  if (d?.oauth) {
    const r = await d.oauth.openrouter();
    if (!r.ok) throw new Error(r.erro || 'Login não concluído.');
    return;
  }
  const verificador = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const desafio = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador))));
  localStorage.setItem(VERIF_LS, verificador);
  const volta = `${location.origin}${location.pathname}?openrouter=1`;
  const janela = window.open(`https://openrouter.ai/auth?callback_url=${encodeURIComponent(volta)}&code_challenge=${desafio}&code_challenge_method=S256`, 'openrouter-login', 'width=520,height=720');
  if (!janela) throw new Error('O navegador bloqueou a janela de login. Libere janelas pop-up e tente de novo.');
  // a janela de login grava a chave no mesmo armazenamento; espera até 5 minutos
  for (let i = 0; i < 300; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (await lerChave('openrouter')) return;
    if (janela.closed && i > 2 && !(await lerChave('openrouter'))) throw new Error('A janela de login foi fechada antes de concluir.');
  }
  throw new Error('O login não foi concluído em 5 minutos.');
}

/** Na janela de login (navegador): troca o código pela chave e fecha. Chamado ao abrir o programa. */
export async function concluirLoginNavegador() {
  const q = new URLSearchParams(location.search);
  const code = q.get('code');
  const verificador = localStorage.getItem(VERIF_LS);
  if (q.get('openrouter') !== '1' || !code || !verificador) return;
  localStorage.removeItem(VERIF_LS);
  try {
    const r = await fetch('https://openrouter.ai/api/v1/auth/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verificador, code_challenge_method: 'S256' }),
    });
    const j = await r.json();
    if (!r.ok || !j.key) throw new Error(j?.error?.message || `OpenRouter respondeu ${r.status}`);
    await salvarChave('openrouter', j.key);
  } catch (e) {
    toast.error(`Login no OpenRouter não concluído: ${(e as Error).message}`);
  }
  history.replaceState(null, '', `${location.pathname}${location.hash}`);
  if (window.opener) window.close();
}

/* --------------------------- Atualização automática --------------------------- */

const SEIS_HORAS = 6 * 3600_000;

/** Ao abrir o programa (com a IA ligada) e a cada 6 horas: atualiza modelos e limites das contas conectadas. */
export function useAtualizacaoDasContas(ativo: boolean) {
  useEffect(() => {
    void concluirLoginNavegador();
  }, []);
  useEffect(() => {
    if (!ativo) return;
    const rodar = () => void atualizarTodasAsContas({ avisar: true }).catch(() => undefined);
    const ultima = Math.max(0, ...Object.values(useStore.getState().settings.ia.catalogo || {}).map((c) => Date.parse(c?.atualizadoEm || '') || 0));
    const espera = Math.max(5_000, Math.min(SEIS_HORAS, ultima + SEIS_HORAS - Date.now()));
    const primeira = setTimeout(rodar, espera);
    const t = setInterval(rodar, SEIS_HORAS);
    return () => {
      clearTimeout(primeira);
      clearInterval(t);
    };
  }, [ativo]);
}
