import { test, expect, onboarding, ir, db, login } from './helpers';

test.describe('primeiro acesso, marca e login', () => {
  test('onboarding valida campos, aplica a marca e cria o administrador', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Continuar' }).click();
    // nome obrigatório
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('[data-toast="error"]')).toContainText('nome da loja');
    await page.getByPlaceholder('Ex.: iCenter Assistência').fill('iCenter Teste');
    await page.locator('label:has-text("CNPJ") input').fill('12345678000190');
    await expect(page.locator('label:has-text("CNPJ") input')).toHaveValue('12.345.678/0001-90');
    await page.getByRole('button', { name: 'Continuar' }).click();
    // logo e cor
    await page.setInputFiles('input[type=file]', { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
    await expect(page.locator('img[src^="data:image"]').first()).toBeVisible();
    await page.locator('button[data-cor="#d70015"]').click();
    const brand = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim());
    expect(brand).toBe('215 0 21');
    await page.getByRole('button', { name: 'Continuar' }).click();
    // PIN inválido e divergente
    await page.locator('label:has-text("Seu nome") input').fill('Maria Dona');
    await page.locator('label:has-text("PIN (4 a 6") input').fill('12');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('[data-toast="error"]').last()).toContainText('PIN');
    await page.locator('label:has-text("PIN (4 a 6") input').fill('4321');
    await page.locator('label:has-text("Confirme o PIN") input').fill('4322');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('[data-toast="error"]').last()).toContainText('não conferem');
    await page.locator('label:has-text("Confirme o PIN") input').fill('4321');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('switch', { name: 'Carregar dados de demonstração' }).click(); // sem demo
    await page.getByRole('button', { name: 'Começar a usar' }).click();
    await expect(page.getByRole('heading', { name: /Maria/ })).toBeVisible();
    const d = await db(page);
    expect(d.settings).toMatchObject({ onboardingDone: true, corPrimaria: '#d70015', loja: { nome: 'iCenter Teste', cnpj: '12.345.678/0001-90' } });
    expect(d.settings.logo).toMatch(/^data:image/);
    expect(d.usuarios).toHaveLength(1);
    expect(d.clientes).toHaveLength(0);
    // logo aparece na barra lateral
    await expect(page.locator('aside img[alt="iCenter Teste"]')).toBeVisible();
  });

  test('login por PIN: erro, teclado numérico e troca de usuário', async ({ page }) => {
    await onboarding(page, { pin: '2468' });
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    for (const d of '1111') await page.keyboard.press(d);
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await page.waitForTimeout(600);
    // teclado na tela
    for (const d of '2468') await page.locator('button', { hasText: new RegExp(`^${d}$`) }).click();
    await expect(page.locator('[data-nav="/"]')).toBeVisible();
    // outro usuário (vendedor da demonstração) não vê menus de gestão
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('button', { name: /Carla/ }).click();
    await login(page, '1111');
    await expect(page.locator('[data-nav="/financeiro"]')).toHaveCount(0);
    await expect(page.locator('[data-nav="/configuracoes"]')).toHaveCount(0);
    await ir(page, '/financeiro');
    await expect(page.getByText('Acesso restrito')).toBeVisible();
  });

  test('técnico não acessa PDV nem vendas', async ({ page }) => {
    await onboarding(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('button', { name: /Rafael/ }).click();
    await login(page, '2222');
    await expect(page.locator('[data-nav="/pdv"]')).toHaveCount(0);
    await expect(page.locator('[data-nav="/aparelhos"]')).toHaveCount(1);
    await page.keyboard.press('F2');
    await expect(page).not.toHaveURL(/pdv/);
  });
});

test.describe('navegação e recursos globais', () => {
  test('todas as telas abrem pelo menu e a pílula acompanha a seleção', async ({ page }) => {
    await onboarding(page);
    const itens = await page.locator('[data-nav]').evaluateAll((els) => els.map((e) => e.getAttribute('data-nav')!));
    expect(itens.length).toBe(16);
    expect(itens).toContain('/notas-fiscais');
    for (const rota of itens) {
      await page.locator(`[data-nav="${rota}"]`).click();
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page.locator(`[data-nav="${rota}"]`)).toHaveClass(/text-brand-fg/);
    }
  });

  test('reabrir busca e assistente durante a animação de fechamento não os perde', async ({ page }) => {
    await onboarding(page);
    const busca = page.getByLabel('Buscar', { exact: true });
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Control+k');
      await busca.fill('Ana');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+k'); // ainda saindo
      await page.waitForTimeout(900); // a animação de saída anterior terminou
      await expect(busca).toHaveCount(1);
      await expect(busca).toHaveValue('');
      await expect(busca).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(busca).toHaveCount(0);
    }
    const painel = page.getByTestId('painel-assistente');
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Control+j');
      await expect(painel).toBeVisible();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+j'); // ainda saindo
      await page.waitForTimeout(900);
      await expect(painel).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(painel).toHaveCount(0);
    }
  });

  test('busca global (Ctrl+K) encontra OS, cliente e produto e navega', async ({ page }) => {
    await onboarding(page);
    await page.keyboard.press('Control+k');
    const busca = page.getByLabel('Buscar', { exact: true });
    await busca.fill('Patrícia');
    await expect(page.getByRole('dialog', { name: 'Busca global' })).toContainText('Clientes');
    await busca.press('ArrowDown');
    await busca.fill('iPhone 15 Pro Max');
    await expect(page.getByRole('dialog', { name: 'Busca global' })).toContainText('Produtos');
    await busca.fill('1003');
    await busca.press('Enter');
    await expect(page).toHaveURL(/#\/os\/.+/);
    await expect(page.getByRole('heading', { name: 'OS 001003' })).toBeVisible();
    // atalho do assistente na busca
    await page.keyboard.press('Control+k');
    await expect(page.getByLabel('Buscar', { exact: true })).toHaveCount(1);
    await expect(page.getByLabel('Buscar', { exact: true })).toHaveValue(''); // cada abertura começa limpa
    await page.getByLabel('Buscar', { exact: true }).fill('quanto vendi');
    await expect(page.getByText('Perguntar ao assistente: “quanto vendi”')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('atalhos F2/F3, tema escuro, recolher menu e alertas', async ({ page }) => {
    await onboarding(page);
    await page.keyboard.press('F2');
    await expect(page).toHaveURL(/#\/pdv/);
    await page.keyboard.press('F3');
    await expect(page).toHaveURL(/#\/os\/nova/);
    await page.getByRole('button', { name: 'Alternar tema' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    expect((await db(page)).settings.tema).toBe('dark');
    await page.getByRole('button', { name: 'Alternar tema' }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.getByRole('button', { name: 'Alternar menu' }).click();
    await expect.poll(async () => (await page.locator('aside').first().boundingBox())!.width).toBeLessThan(90);
    await page.reload();
    await login(page);
    await expect.poll(async () => (await page.locator('aside').first().boundingBox())!.width).toBeLessThan(90);
    await page.getByRole('button', { name: 'Alternar menu' }).click();
    await page.getByRole('button', { name: 'Alertas' }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toContainText('estoque baixo');
    await menu.getByRole('button').filter({ hasText: 'estoque baixo' }).click();
    await expect(page).toHaveURL(/estoque\?filtro=baixo/);
  });

  test('dados persistem após recarregar e licença de avaliação aparece', async ({ page }) => {
    await onboarding(page, { nome: 'Persistente' });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await expect(page.getByText('Persistente').first()).toBeVisible();
    await login(page);
    await expect(page.getByText('Versão de avaliação')).toBeVisible();
    await page.getByText('Versão de avaliação').click();
    await expect(page.locator('[data-aba="licenca"]')).toHaveClass(/text-brand-fg/);
  });
});
