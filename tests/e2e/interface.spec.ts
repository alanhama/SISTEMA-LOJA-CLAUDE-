import { test, expect, onboarding, ir, db, login } from './helpers';

/** Modo "Ajustar a tela": o administrador muda letras, colunas, nomes e o tamanho geral; fica salvo. */
test.describe('ajustar a tela (administrador)', () => {
  test('diminuir o nome do cliente muda todos, coluna arrasta, menu e aba renomeados; continua após recarregar', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/clientes');
    const nomes = page.locator('tbody tr td:first-child > div > div > div.font-semibold');
    const tam = () => nomes.evaluateAll((els) => els.map((e) => getComputedStyle(e).fontSize));
    const antes = await tam();
    expect(antes.length).toBeGreaterThan(3);
    await page.locator('[data-ajustar-tela]').click();
    await expect(page.locator('[data-ui-painel]')).toBeVisible();
    // enquanto ajusta, clicar não abre a ficha do cliente
    await nomes.first().click();
    await expect(page).toHaveURL(/#\/clientes$/);
    await expect(page.locator('[data-ui-painel]')).toContainText(`${antes.length} itens iguais`);
    await page.locator('[data-ajuste-menor]').click();
    await page.locator('[data-ajuste-menor]').click();
    const depois = await tam();
    const px = (v: string) => parseFloat(v);
    expect(new Set(depois).size).toBe(1); // todos iguais
    expect(px(depois[0])).toBe(px(antes[0]) - 2);
    await page.locator('[data-ajuste-negrito]').click();
    await expect(nomes.nth(2)).toHaveCSS('font-weight', /^(400|700)$/);
    // "só este": muda só um
    await page.locator('[data-ajuste-todos="nao"]').click();
    await expect(page.locator('[data-ui-painel]')).toContainText('1 item');
    await page.locator('[data-ajuste-todos="sim"]').click();

    // largura da coluna: arrastar a borda direita do cabeçalho
    const th = page.locator('thead th').first();
    const b = (await th.boundingBox())!;
    await page.mouse.move(b.x + b.width - 3, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width - 63, b.y + b.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => Math.round((await th.boundingBox())!.width)).toBeLessThan(Math.round(b.width) - 40);
    await page.locator('[data-ajuste-coluna-maior]').click();

    // renomear item do menu, aba e título
    await page.locator('[data-nav="/clientes"] [data-ui-nome]').click();
    await page.locator('[data-ajuste-nome]').fill('Meus clientes');
    await expect(page.locator('[data-nav="/clientes"]')).toContainText('Meus clientes');
    await page.locator('h1').click();
    await page.locator('[data-ajuste-nome]').fill('Clientes');
    await expect(page.locator('h1')).toHaveText('Clientes');

    // tamanho geral e largura do menu
    await page.locator('[data-ui-painel] [aria-label="Escolher outro"]').click();
    await page.locator('[data-ajuste-escala-menor]').click();
    await expect(page.locator('[data-ajuste-escala]')).toHaveText('95%');
    await page.locator('[data-ajuste-menu-menor]').click();
    await page.locator('[data-ajuste-concluir]').click();
    await expect(page.locator('[data-ui-painel]')).toHaveCount(0);

    // salvo no banco: continua depois de recarregar
    const cfg = (await db(page)).settings.interface;
    expect(cfg).toMatchObject({ escala: 0.95, menuLargura: 242, nomes: { 'menu:/clientes': 'Meus clientes', 'titulo:/clientes': 'Clientes' } });
    expect(Object.values(cfg.ajustes).some((a: any) => a.largura)).toBe(true);
    await page.reload();
    await login(page);
    await ir(page, '/clientes');
    await expect(page.locator('[data-nav="/clientes"]')).toContainText('Meus clientes');
    expect(px((await tam())[0])).toBe(px(antes[0]) - 2);

    // tudo ao padrão
    await page.locator('[data-ajustar-tela]').click();
    await page.locator('[data-ajuste-padrao-tudo]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Voltar ao padrão' }).click();
    await expect(page.locator('[data-nav="/clientes"]')).toContainText('Clientes & CRM');
    expect((await tam())[0]).toBe(antes[0]);
  });

  test('só o administrador vê o botão de ajustar; ajustes valem para todos', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/clientes');
    await page.locator('[data-ajustar-tela]').click();
    await page.locator('[data-nav="/clientes"] [data-ui-nome]').click();
    await page.locator('[data-ajuste-nome]').fill('Clientela');
    await page.locator('[data-ajuste-concluir]').click();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('button', { name: /Rafael/ }).click();
    await login(page, '2222');
    await expect(page.locator('[data-nav="/clientes"]')).toContainText('Clientela');
    await expect(page.locator('[data-ajustar-tela]')).toHaveCount(0);
  });
});

test('listas grandes aparecem 100 por vez, com "Mostrar mais"; a busca procura em todos', async ({ page }) => {
  await onboarding(page);
  await db(page);
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('celltech-db-v1')!);
    const base = d.clientes[0];
    for (let i = 0; i < 250; i++) d.clientes.push({ ...base, id: `extra-${i}`, nome: `Cliente Extra ${String(i).padStart(3, '0')}`, telefone: `1199${String(i).padStart(7, '0')}` });
    localStorage.setItem('celltech-db-v1', JSON.stringify(d));
  });
  await page.reload();
  await login(page);
  await ir(page, '/clientes');
  const linhas = page.locator('tbody tr');
  await expect(linhas).toHaveCount(100);
  await expect(page.locator('[data-mais-itens]')).toContainText('faltam 160');
  await page.locator('[data-mais-itens]').click();
  await expect(linhas).toHaveCount(200);
  await page.getByPlaceholder(/Buscar por nome/).fill('Extra 249');
  await expect(linhas).toHaveCount(1);
  await expect(page.locator('[data-mais-itens]')).toHaveCount(0);
  // funil: cada etapa mostra 12 clientes por vez (com milhares de clientes a aba abria travada)
  const etapa = await page.evaluate(() => JSON.parse(localStorage.getItem('celltech-db-v1')!).clientes[0].etapa);
  await page.locator('[data-secao="funil"]').click();
  const coluna = page.locator(`[data-etapa="${etapa}"]`);
  const total = Number(await coluna.locator('.chip').first().innerText());
  expect(total).toBeGreaterThan(250);
  await expect(coluna.locator('[draggable="true"]')).toHaveCount(12);
  await expect(coluna.locator('[data-mais-funil]')).toContainText(`faltam ${total - 12}`);
  await coluna.locator('[data-mais-funil]').click();
  await expect(coluna.locator('[draggable="true"]')).toHaveCount(36);
});
