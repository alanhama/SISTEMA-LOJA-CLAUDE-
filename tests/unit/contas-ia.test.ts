import { beforeEach, describe, expect, it, vi } from 'vitest';
import { modeloLeve, modelosNovos, versaoMaisNova, versaoModelo } from '../../src/ai/versoes';
import { janelasDosCabecalhos, provedorDaUrl, quandoRenova, registrarCabecalhos, useLimites } from '../../src/ai/limites';
import { provedorDaChave } from '../../src/ai/providers';

vi.mock('../../src/ai/llm', () => ({
  listarModelos: vi.fn(async () => ['gpt-5.1', 'gpt-5.2', 'gpt-5.2-mini', 'gpt-6-preview', 'o4']),
  gerarTexto: vi.fn(),
}));

describe('versão nova do modelo', () => {
  it('reconhece a mesma linha e ignora testes/preview', () => {
    expect(versaoModelo('claude-opus-5-5')).toEqual({ familia: 'claude-opus-#', versao: [5, 5] });
    expect(versaoMaisNova('claude-opus-5-5', ['claude-opus-5-5', 'claude-opus-5-6', 'claude-opus-4-8', 'claude-sonnet-6'])).toBe('claude-opus-5-6');
    expect(versaoMaisNova('gpt-5.1', ['gpt-5.1', 'gpt-5.2', 'gpt-5.2-mini', 'gpt-6-preview'])).toBe('gpt-5.2');
    expect(versaoMaisNova('gpt-5.1-mini', ['gpt-5.2', 'gpt-5.2-mini'])).toBe('gpt-5.2-mini');
    expect(versaoMaisNova('models/gemini-2.5-flash', ['models/gemini-3-flash', 'models/gemini-3-flash-lite', 'models/gemini-3-pro'])).toBe('models/gemini-3-flash');
    expect(versaoMaisNova('openai/gpt-5.1', ['openai/gpt-5.10', 'anthropic/claude-opus-5-5'])).toBe('openai/gpt-5.10');
    expect(versaoMaisNova('gemini-2.5-flash', ['gemini-2.6-flash-preview-0915', 'gemini-2.5-flash-exp'])).toBeNull();
    expect(versaoMaisNova('claude-opus-5-5', ['claude-opus-5-4', 'claude-opus-4-8'])).toBeNull();
    expect(versaoModelo('gpt-4o-2024-08-06')).toBeNull();
    expect(versaoModelo('o3')).toBeNull();
  });
  it('lista os modelos que apareceram (nada na primeira busca) e escolhe um leve para medir', () => {
    expect(modelosNovos(undefined, ['a'])).toEqual([]);
    expect(modelosNovos(['a'], ['a', 'b'])).toEqual(['b']);
    expect(modeloLeve(['claude-opus-5-5', 'claude-haiku-5-5'])).toBe('claude-haiku-5-5');
  });
});

describe('limite da conta', () => {
  const agora = Date.parse('2026-11-14T12:00:00Z');
  it('lê os cabeçalhos da Anthropic, OpenAI/Groq e OpenRouter', () => {
    const a = janelasDosCabecalhos({
      'anthropic-ratelimit-requests-limit': '50', 'anthropic-ratelimit-requests-remaining': '49', 'anthropic-ratelimit-requests-reset': '2026-11-14T12:01:00Z',
      'anthropic-ratelimit-tokens-limit': '40000', 'anthropic-ratelimit-tokens-remaining': '39000',
    }, agora);
    expect(a).toEqual([
      { id: 'requests', nome: 'Pedidos', limite: 50, restante: 49, renova: '2026-11-14T12:01:00.000Z' },
      { id: 'tokens', nome: 'Tokens', limite: 40000, restante: 39000, renova: undefined },
    ]);
    const o = janelasDosCabecalhos({ 'X-RateLimit-Limit-Requests': '500', 'x-ratelimit-remaining-requests': '499', 'x-ratelimit-reset-requests': '6m0s' }, agora);
    expect(o[0]).toMatchObject({ limite: 500, restante: 499, renova: '2026-11-14T12:06:00.000Z' });
    const r = janelasDosCabecalhos({ 'x-ratelimit-limit': '20', 'x-ratelimit-remaining': '19', 'x-ratelimit-reset': String(agora + 60_000) }, agora);
    expect(r[0]).toMatchObject({ nome: 'Pedidos', limite: 20, restante: 19, renova: '2026-11-14T12:01:00.000Z' });
    expect(quandoRenova('1.5s', agora)).toBe('2026-11-14T12:00:01.500Z');
    expect(quandoRenova('', agora)).toBeUndefined();
  });
  it('guarda o limite pelo endereço do provedor (e ignora outros endereços)', () => {
    useLimites.getState().limpar('openai');
    expect(provedorDaUrl('https://api.anthropic.com/v1/messages')).toBe('anthropic');
    expect(provedorDaUrl('http://localhost:11434/v1/chat/completions')).toBeUndefined();
    registrarCabecalhos('https://api.openai.com/v1/chat/completions', { 'x-ratelimit-limit-tokens': '30000', 'x-ratelimit-remaining-tokens': '29000' });
    expect(useLimites.getState().porProvedor.openai?.janelas[0]).toMatchObject({ nome: 'Tokens', restante: 29000 });
    registrarCabecalhos('https://exemplo.com/x', { 'x-ratelimit-limit': '1', 'x-ratelimit-remaining': '0' });
    expect(Object.keys(useLimites.getState().porProvedor)).toEqual(['openai']);
  });
});

describe('chave copiada', () => {
  it('reconhece de qual provedor é a chave', () => {
    expect(provedorDaChave('sk-ant-api03-' + 'a'.repeat(40))).toBe('anthropic');
    expect(provedorDaChave('sk-or-v1-' + 'b'.repeat(40))).toBe('openrouter');
    expect(provedorDaChave('sk-proj-' + 'c'.repeat(40))).toBe('openai');
    expect(provedorDaChave('AIza' + 'd'.repeat(35))).toBe('gemini');
    expect(provedorDaChave('gsk_' + 'e'.repeat(40))).toBe('groq');
    expect(provedorDaChave('qualquer coisa')).toBeUndefined();
  });
});

describe('troca automática para o modelo novo', () => {
  beforeEach(async () => {
    const { useStore } = await import('../../src/lib/store');
    useStore.getState().setSettings((s) => ({ ...s, ia: { ...s.ia, provedor: 'openai', modelo: 'gpt-5.1', atualizarModelo: true, catalogo: { openai: { modelos: ['gpt-5.1'], atualizadoEm: '' } } } }));
  });
  it('ao atualizar a lista, passa a usar a versão nova e marca os novos', async () => {
    const { useStore } = await import('../../src/lib/store');
    const { atualizarCatalogo } = await import('../../src/ai/contas');
    await atualizarCatalogo('openai', { avisar: true });
    const ia = useStore.getState().settings.ia;
    expect(ia.modelo).toBe('gpt-5.2');
    expect(ia.catalogo?.openai?.novos).toEqual(['gpt-5.2', 'gpt-5.2-mini', 'gpt-6-preview', 'o4']);
  });
  it('com a troca desligada, mantém o modelo', async () => {
    const { useStore } = await import('../../src/lib/store');
    const { atualizarCatalogo } = await import('../../src/ai/contas');
    useStore.getState().setSettings((s) => ({ ...s, ia: { ...s.ia, atualizarModelo: false } }));
    await atualizarCatalogo('openai');
    expect(useStore.getState().settings.ia.modelo).toBe('gpt-5.1');
  });
});
