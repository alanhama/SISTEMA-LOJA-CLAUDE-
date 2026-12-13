import { test as base, expect, Page } from '@playwright/test';

export const MOCK = 'http://localhost:4599';

/** Falha o teste se houver qualquer exceção não tratada ou erro do React no console. */
export const test = base.extend<{ erros: string[] }>({
  erros: [
    async ({ page }, use) => {
      const erros: string[] = [];
      page.on('pageerror', (e) => erros.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const t = m.text();
        // recursos de rede indisponíveis no ambiente de teste (ipsw.me) e respostas 4xx esperadas
        if (/Failed to load resource|net::ERR_|ERR_TUNNEL|ERR_NAME|Failed to fetch/.test(t)) return;
        erros.push(`console: ${t}`);
      });
      // bloqueia aberturas externas (WhatsApp, sites) e registra
      await page.addInitScript(() => {
        (window as unknown as { __abertos: string[] }).__abertos = [];
        window.open = ((url?: string | URL) => {
          (window as unknown as { __abertos: string[] }).__abertos.push(String(url));
          return null;
        }) as typeof window.open;
      });
      await use(erros);
      expect(erros, 'erros de execução na página').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function onboarding(page: Page, o: { demo?: boolean; nome?: string; pin?: string; admin?: string; cor?: string; whatsapp?: string } = {}) {
  await page.goto('/');
  await preencherOnboarding(page, o);
}

/** Percorre o assistente de primeira execução (já aberto na tela de boas-vindas). */
export async function preencherOnboarding(page: Page, o: { demo?: boolean; nome?: string; pin?: string; admin?: string; cor?: string; whatsapp?: string } = {}) {
  const { demo = true, nome = 'Loja Teste', pin = '1234', admin = 'Admin Teste', whatsapp = '11987654321' } = o;
  await expect(page.getByText('Vamos configurar sua loja')).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByPlaceholder('Ex.: iCenter Assistência').fill(nome);
  await page.locator('label:has-text("WhatsApp") input').fill(whatsapp);
  await page.getByRole('button', { name: 'Continuar' }).click();
  if (o.cor) await page.locator(`button[data-cor="${o.cor}"]`).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.locator('label:has-text("Seu nome") input').fill(admin);
  await page.locator('label:has-text("PIN (4 a 6") input').fill(pin);
  await page.locator('label:has-text("Confirme o PIN") input').fill(pin);
  await page.getByRole('button', { name: 'Continuar' }).click();
  const toggle = page.getByRole('switch', { name: 'Carregar dados de demonstração' });
  if ((await toggle.getAttribute('aria-checked')) !== String(demo)) await toggle.click();
  await page.getByRole('button', { name: 'Começar a usar' }).click();
  await expect(page.locator('[data-nav="/"]')).toBeVisible();
  // aguarda o primeiro salvamento automático (no navegador, em localStorage)
  await expect
    .poll(() => page.evaluate(() => !!(window as unknown as { celltech?: unknown }).celltech || !!JSON.parse(localStorage.getItem('celltech-db-v1') || 'null')?.settings?.onboardingDone))
    .toBe(true);
}

export async function db(page: Page) {
  // o salvamento automático acontece ~350ms após cada alteração
  await page.waitForTimeout(600);
  return page.evaluate(() => JSON.parse(localStorage.getItem('celltech-db-v1') || '{}'));
}

export async function ir(page: Page, rota: string) {
  await page.evaluate((r) => (location.hash = '#' + r), rota);
  await page.waitForTimeout(250);
  await telaAssentada(page);
}

/** Aguarda a animação de entrada da tela (transição estilo Apple + cascata) terminar. */
export async function telaAssentada(page: Page) {
  await page
    .waitForFunction(
      () => {
        const tela = document.querySelector('[data-tela]') as HTMLElement | null;
        const parada = !tela || !tela.style.transform || tela.style.transform === 'none';
        return parada && !document.getAnimations().some((a) => a.playState === 'running' && (a as CSSAnimation).animationName === 'subir');
      },
      undefined,
      { timeout: 3000 },
    )
    .catch(() => undefined);
}

export async function abertos(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __abertos: string[] }).__abertos || []);
}

/** Configura a IA pela tela de configurações, apontando para o servidor simulado. */
export async function configurarIA(page: Page, o: { protocolo?: 'anthropic' | 'openai'; chave?: string; modelo?: string } = {}) {
  const protocolo = o.protocolo || 'anthropic';
  await ir(page, '/configuracoes?aba=ia');
  const painel = page.getByTestId('config-ia');
  await expect(painel).toBeVisible();
  const ativo = painel.getByRole('switch').first();
  if ((await ativo.getAttribute('aria-checked')) !== 'true') await ativo.click();
  await page.locator('[data-provedor="custom"]').click();
  await page.locator('label:has-text("URL base da API") input').fill(protocolo === 'anthropic' ? `${MOCK}/anthropic` : `${MOCK}/openai/v1`);
  await page.locator('label:has-text("Protocolo") select').selectOption(protocolo);
  await page.locator('[data-tab="chave"]').click();
  await page.getByLabel('Chave de API').fill(o.chave ?? 'chave-teste');
  await page.getByRole('button', { name: 'Salvar chave' }).first().click();
  await expect(page.getByTestId('status-chave')).toContainText('Chave salva');
  await page.locator('[data-tab="modelo"]').click();
  await page.locator('label:has-text("Ou digite o identificador") input').fill(o.modelo || (protocolo === 'anthropic' ? 'claude-teste-1' : 'gpt-teste'));
}

export async function login(page: Page, pin = '1234') {
  for (const d of pin) await page.keyboard.press(d);
  await expect(page.locator('[data-nav="/"]')).toBeVisible();
}

/** Mensagens de voz apontando para o servidor simulado (compatível com /audio/transcriptions). */
export async function configurarTranscricao(page: Page, o: { enviarAutomatico?: boolean } = {}) {
  await ir(page, '/configuracoes?aba=ia&sub=voz');
  await page.locator('[data-transcricao="custom"]').click();
  await page.locator('[data-url-transcricao]').fill(`${MOCK}/openai/v1`);
  await page.locator('[data-chave-transcricao]').fill('chave-teste');
  await page.locator('[data-chave-transcricao] ~ button', { hasText: 'Salvar chave' }).click();
  await expect(page.getByText('Chave da transcrição salva.').first()).toBeVisible();
  if (o.enviarAutomatico) await page.getByText('Enviar assim que transcrever').click();
}

/** Grava ~1,5 s no microfone simulado e para (o texto vem do servidor de transcrição simulado). */
export async function falar(page: Page) {
  const painel = page.getByTestId('painel-assistente');
  await painel.locator('[data-microfone="parado"]').click();
  await expect(painel.locator('[data-gravando]')).toBeVisible();
  await page.waitForTimeout(1500);
  await painel.locator('[data-parar-gravacao]').click();
}

/** Auditoria de contraste executada dentro da página. */
export async function auditarContraste(page: Page, raiz = 'body') {
  return page.evaluate((raiz) => {
    const parse = (c: string): number[] | null => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    };
    const lum = (r: number, g: number, b: number) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const mixC = (top: number[], bot: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + bot[i] * (1 - top[3]));
    const fundo = (el: Element): number[] | 'imagem' => {
      const camadas: number[][] = [];
      const r = el.getBoundingClientRect();
      const px = r.left + r.width / 2;
      const py = r.top + r.height / 2;
      let filho: Element | null = null;
      percorrer: for (let e: Element | null = el; e; filho = e, e = e.parentElement) {
        // camadas absolutas irmãs desenhadas sob o texto (ex.: "pílula" animada do item selecionado)
        for (const irmao of filho ? Array.from(e.children) : []) {
          if (irmao === filho || irmao.contains(el)) continue;
          const ci = getComputedStyle(irmao);
          if (ci.position !== 'absolute' || ci.visibility === 'hidden' || Number(ci.opacity) === 0) continue;
          const ri = irmao.getBoundingClientRect();
          if (px < ri.left || px > ri.right || py < ri.top || py > ri.bottom) continue;
          if (ci.backgroundImage && ci.backgroundImage !== 'none') return 'imagem';
          const cc = parse(ci.backgroundColor);
          if (cc && cc[3] > 0) {
            camadas.push(cc);
            if (cc[3] >= 1) break percorrer;
          }
        }
        const cs = getComputedStyle(e);
        if (cs.backgroundImage && cs.backgroundImage !== 'none' && !cs.backgroundImage.startsWith('url("data:image/svg')) return 'imagem';
        const c = parse(cs.backgroundColor);
        if (c && c[3] > 0) {
          camadas.push(c);
          if (c[3] >= 1) break;
        }
      }
      let cor = [255, 255, 255];
      for (const c of camadas.reverse()) cor = mixC(c, cor);
      return cor;
    };
    const ruins: string[] = [];
    const vistos = new Set<Element>();
    for (const no of Array.from(document.querySelectorAll(raiz))) {
    const walker = document.createTreeWalker(no, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode as Text;
      if (!t.textContent || !t.textContent.trim()) continue;
      const el = t.parentElement!;
      if (!el || vistos.has(el) || el.closest('svg,iframe,[aria-hidden="true"],option,select,.recharts-wrapper')) continue;
      vistos.add(el);
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.bottom < 0 || r.top > innerHeight) continue;
      let invisivel = false;
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.98 || (e as HTMLButtonElement).disabled) invisivel = true;
      }
      if (invisivel) continue;
      const cs = getComputedStyle(el);
      const bg = fundo(el);
      if (bg === 'imagem') continue;
      const fg = parse(cs.color);
      if (!fg) continue;
      const cor = mixC(fg, bg);
      const l1 = lum(cor[0], cor[1], cor[2]);
      const l2 = lum(bg[0], bg[1], bg[2]);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const px = parseFloat(cs.fontSize);
      const grande = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700);
      const minimo = grande ? 3 : 4.5;
      if (ratio < minimo - 0.05) ruins.push(`${ratio.toFixed(2)} < ${minimo} "${t.textContent.trim().slice(0, 40)}" (${cs.color} sobre rgb(${bg.map(Math.round).join(',')}))`);
    }
    }
    return ruins;
  }, raiz);
}

