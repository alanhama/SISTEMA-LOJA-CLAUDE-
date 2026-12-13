import { test, expect, onboarding, ir, db, abertos, login } from './helpers';

test.describe('PDV e vendas', () => {
  test('venda com código de barras, IMEI, troca, desconto e pagamento misto com troco', async ({ page }) => {
    await onboarding(page);
    const d0 = await db(page);
    const pelicula = d0.produtos.find((p: any) => p.codigoBarras === '7891234567895');
    await ir(page, '/pdv');
    const busca = page.getByPlaceholder('Buscar produto, código de barras, SKU ou IMEI...');
    await busca.fill('7891234567895'); // leitor de código de barras + Enter
    await busca.press('Enter');
    await busca.fill('356789123456780');
    await busca.press('Enter');
    await busca.fill('356789123456780'); // mesmo aparelho de novo
    await busca.press('Enter');
    await expect(page.locator('[data-toast="warning"]')).toContainText('já está no carrinho');
    await expect(page.locator('[data-item-carrinho]')).toHaveCount(2);
    await page.locator('[data-item-carrinho]').first().getByRole('button', { name: 'Aumentar quantidade' }).click(); // película
    await expect(page.locator('[data-item-carrinho]').first().locator('[data-qtd]')).toHaveText('2');
    // troca
    await page.getByRole('button', { name: 'Receber aparelho na troca' }).click();
    const troca = page.getByRole('dialog', { name: 'Aparelho na troca' });
    await troca.getByPlaceholder('Ex.: iPhone 12 128GB Preto').fill('iPhone 11 64GB usado');
    await troca.locator('input[inputmode="decimal"]').fill('1000');
    await troca.getByRole('button', { name: 'Aplicar troca' }).click();
    // desconto
    await page.locator('div:has(> span:text-matches("^Desconto")) input').fill('100');
    const totalTxt = await page.locator('.text-3xl').innerText();
    expect(totalTxt.replace(/\s/g, ' ')).toBe('R$ 5.278,80'); // 6299 + 2×39,90 − 100 − 1000
    await page.getByRole('button', { name: 'Finalizar venda' }).click();
    const pg = page.getByRole('dialog', { name: 'Pagamento da venda' });
    await expect(pg.getByRole('button', { name: 'Crediário' })).toHaveCount(0); // sem cliente não há crediário
    await pg.getByRole('button', { name: 'Pix' }).click();
    await pg.locator('input[inputmode="decimal"]').fill('5000');
    await pg.getByRole('button', { name: 'Adicionar forma' }).click();
    await pg.getByRole('button', { name: 'Dinheiro' }).click();
    await pg.locator('input[inputmode="decimal"]').fill('300');
    await pg.getByRole('button', { name: 'Adicionar forma' }).click();
    await expect(pg.getByText('Troco a devolver')).toBeVisible();
    await pg.getByRole('button', { name: 'Confirmar recebimento' }).click();
    const ok = page.getByRole('dialog', { name: /Venda nº .* concluída/ });
    await expect(ok).toContainText('Troco: R$');
    // documentos
    await ok.getByRole('button', { name: 'Cupom' }).click();
    await expect(page.frameLocator('iframe[title="preview"]').locator('text=NÃO É DOCUMENTO FISCAL')).toBeVisible();
    await page.keyboard.press('Escape');
    await ok.getByRole('button', { name: 'Termo de garantia' }).click();
    await expect(page.frameLocator('iframe[title="preview"]').locator('text=356789123456780').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await ok.getByRole('button', { name: 'Nova venda' }).click();
    const d = await db(page);
    const v = d.vendas[0];
    expect(v).toMatchObject({ desconto: 100, total: 5278.8, troca: { valor: 1000 } });
    expect(v.pagamentos.map((p: any) => p.forma)).toEqual(['pix', 'dinheiro', 'troca']);
    expect(d.produtos.find((p: any) => p.id === pelicula.id).estoque).toBe(pelicula.estoque - 2);
    expect(d.produtos.find((p: any) => p.imei === '356789123456780').estoque).toBe(0);
    expect(d.produtos.some((p: any) => p.nome === 'iPhone 11 64GB usado' && p.estoque === 1)).toBe(true);
    // cancelamento pela tela de vendas estorna
    await ir(page, '/vendas');
    await page.locator('tbody tr').first().getByTitle('Detalhes').click();
    await page.getByRole('button', { name: 'Cancelar venda' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar venda' }).click();
    await expect(page.locator('tbody tr').first()).toContainText('Cancelada');
    const d2 = await db(page);
    expect(d2.produtos.find((p: any) => p.id === pelicula.id).estoque).toBe(pelicula.estoque);
    expect(d2.lancamentos.some((l: any) => l.ref === v.id)).toBe(false);
  });

  test('parcelado com juros, crediário com cliente e item avulso', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/pdv');
    await page.getByRole('button', { name: 'Item avulso' }).click();
    const av = page.getByRole('dialog', { name: 'Item avulso' });
    await av.getByRole('button', { name: 'Adicionar' }).click();
    await expect(page.locator('[data-toast="error"]')).toContainText('descrição e valor');
    await av.getByPlaceholder('Ex.: Aplicação de película').fill('Aplicação de película');
    await av.locator('input[inputmode="decimal"]').fill('20');
    await av.getByRole('button', { name: 'Adicionar' }).click();
    await page.getByPlaceholder(/Consumidor final/).fill('Bruno');
    await page.getByRole('button', { name: /Bruno Carvalho/ }).click();
    await page.getByRole('button', { name: 'Finalizar venda' }).click();
    const pg = page.getByRole('dialog', { name: 'Pagamento da venda' });
    await pg.getByRole('button', { name: 'Crediário' }).click();
    await pg.getByRole('button', { name: 'Confirmar recebimento' }).click();
    await page.getByRole('dialog', { name: /concluída/ }).getByRole('button', { name: 'Enviar agradecimento no WhatsApp' }).click();
    await expect.poll(async () => (await abertos(page)).some((u) => u.includes('wa.me/5511976543210'))).toBe(true);
    const d = await db(page);
    expect(d.lancamentos.find((l: any) => l.ref === d.vendas[0].id)).toMatchObject({ pago: false, forma: 'crediario' });
  });

  test('vendedor não pode dar desconto acima do limite', async ({ page }) => {
    await onboarding(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('button', { name: /Carla/ }).click();
    await login(page, '1111');
    await ir(page, '/pdv');
    await page.getByRole('button', { name: /Fone Bluetooth/ }).click();
    await page.locator('div:has(> span:text-matches("^Desconto")) input').fill('50');
    await expect(page.getByText(/exige gerente/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finalizar venda' })).toBeDisabled();
  });

  test('vendas: filtro por período, busca e exportação CSV', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/vendas');
    await page.locator('[data-secao="periodo"]').click();
    await page.locator('input[type="date"]').first().fill('2000-01-01');
    await expect.poll(() => page.locator('tbody tr').count()).toBeGreaterThan(10);
    const total = await page.locator('tbody tr').count();
    await page.getByPlaceholder('Buscar por nº, cliente, produto ou IMEI').fill('Película');
    expect(await page.locator('tbody tr').count()).toBeLessThan(total);
    const [down] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()]);
    expect(down.suggestedFilename()).toMatch(/^vendas_.*\.csv$/);
    // o Resumo segue a mesma busca, e ela fica à vista para poder limpar
    await page.locator('[data-secao="resumo"]').click();
    const filtro = page.getByPlaceholder('Filtrar o resumo por cliente, produto ou IMEI');
    await expect(filtro).toHaveValue('Película');
    await filtro.fill('');
    await expect(filtro).toHaveValue('');
  });
});

test.describe('catálogo', () => {
  test('vitrine filtra, divulga no WhatsApp e gera catálogo e etiqueta', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/catalogo');
    await expect(page.getByText('iPhone 15 Pro Max 256GB Titânio Natural')).toBeVisible();
    await page.getByRole('tab', { name: 'Novos', exact: true }).click();
    await expect(page.getByText('iPhone 15 Pro Max 256GB Titânio Natural')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Todos', exact: true }).click();
    await page.locator('select').nth(1).selectOption('menor');
    await page.getByRole('button', { name: 'Divulgar' }).first().click();
    await expect.poll(async () => (await abertos(page)).some((u) => u.startsWith('https://wa.me/?text=') && decodeURIComponent(u).includes('À vista'))).toBe(true);
    await page.getByText('iPhone 14 128GB Meia-noite').click();
    await expect(page.getByRole('dialog')).toContainText('Parcelamento no cartão');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Catálogo PDF / impressão' }).click();
    const cat = page.frameLocator('iframe[title="preview"]');
    await expect(cat.locator('.cat-item').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByTitle('Etiqueta de preço').first().click();
    await expect(page.frameLocator('iframe[title="preview"]').locator('.lbl-preco')).toBeVisible();
  });
});

test.describe('estoque', () => {
  test('cadastro de aparelho com IMEI, entrada com custo médio, saída e movimentações', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/estoque');
    await page.getByRole('button', { name: 'Novo produto' }).click();
    const m = page.getByRole('dialog', { name: 'Novo produto' });
    await m.getByRole('button', { name: 'Salvar produto' }).click();
    await expect(page.locator('[data-toast="error"]')).toContainText('nome');
    await m.getByRole('button', { name: 'Aparelho' }).click();
    await m.locator('label:has-text("Marca") input').fill('Apple');
    await m.locator('label:has-text("Modelo") input').first().fill('iPhone 13 mini');
    await m.locator('label:has-text("Armazenamento") input').fill('128GB');
    await m.locator('label:has-text("Cor") input').fill('Verde');
    await m.locator('label:has-text("Cor") input').blur();
    await expect(m.locator('label:has-text("Nome / descrição curta") input')).toHaveValue(/iPhone 13 mini 128GB Verde/);
    await m.locator('label:has-text("IMEI 1") input').fill('352345678901235');
    await expect(m.getByText('✔ válido')).toBeVisible();
    await m.locator('[data-secao="preco"]').click();
    await m.locator('label:has-text("Custo") input').fill('1500');
    await m.locator('label:has-text("Preço de venda") input').fill('2200');
    await expect(m.getByText(/Margem 31\.8%/)).toBeVisible();
    await m.locator('label:has-text("Estoque inicial") input').fill('1');
    await m.locator('[data-secao="catalogo"]').click();
    await m.getByRole('switch', { name: 'Exibir no catálogo' }).click();
    await m.getByRole('button', { name: 'Salvar produto' }).click();
    let d = await db(page);
    const ap = d.produtos.find((p: any) => p.imei === '352345678901235');
    expect(ap).toMatchObject({ categoria: 'aparelho', estoque: 1, noCatalogo: true, sku: expect.stringMatching(/^AP\d{5}$/) });
    // entrada com custo diferente → custo médio e despesa
    await page.getByPlaceholder(/Nome, SKU, código de barras/).fill('Carregador USB-C');
    const linha = page.locator('tbody tr').first();
    await linha.getByTitle('Entrada').click();
    const ent = page.getByRole('dialog', { name: 'Entrada de estoque' });
    await ent.locator('input[type="number"]').fill('5');
    await ent.locator('input[inputmode="decimal"]').fill('30');
    await ent.getByRole('button', { name: 'Confirmar' }).click();
    d = await db(page);
    const car = d.produtos.find((p: any) => p.nome === 'Carregador USB-C 20W');
    expect(car.estoque).toBe(8);
    expect(car.custo).toBeCloseTo((3 * 22 + 5 * 30) / 8, 1);
    expect(d.lancamentos[0]).toMatchObject({ tipo: 'despesa', valor: 150, categoria: 'Compras de estoque' });
    // saída maior que o estoque é bloqueada
    await linha.getByTitle('Saída / perda').click();
    const sai = page.getByRole('dialog', { name: 'Saída / perda' });
    await sai.locator('input[type="number"]').fill('99');
    await sai.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.locator('[data-toast="error"]').last()).toContainText('maior que o estoque');
    await sai.locator('input[type="number"]').fill('1');
    await sai.getByRole('button', { name: 'Confirmar' }).click();
    await page.getByRole('tab', { name: 'Movimentações' }).click();
    await expect(page.locator('tbody tr').first()).toContainText('Saída');
  });

  test('filtros, fornecedores e exportação', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/estoque?filtro=baixo');
    await expect(page.locator('tbody tr').first()).toBeVisible(); // a tela carrega sob demanda
    const baixos = await page.locator('tbody tr').count();
    expect(baixos).toBeGreaterThan(0);
    await page.getByRole('tab', { name: 'Peças' }).click();
    await expect(page.locator('tbody tr').first()).toContainText(/peça/i);
    // categoria + situação do estoque (ex.: peças sem estoque): com + sem estoque = todas as peças
    const pecas = Number(await page.locator('[data-secao="peca"] [id$="-n-peca"]').innerText());
    const situacao = page.locator('[data-situacao-estoque]');
    await situacao.selectOption('com');
    await page.waitForTimeout(400);
    const com = await page.locator('tbody tr').count();
    await situacao.selectOption('zerado');
    await page.waitForTimeout(400);
    const sem = await page.locator('tbody tr').count();
    expect(com + sem).toBe(pecas);
    expect(com).toBeGreaterThan(0);
    await situacao.selectOption('');
    const [down] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
    expect(down.suggestedFilename()).toBe('estoque.csv');
    await page.getByRole('tab', { name: 'Fornecedores' }).click();
    await page.getByRole('button', { name: 'Fornecedor' }).click();
    const f = page.getByRole('dialog', { name: 'Novo fornecedor' });
    await f.locator('label:has-text("Nome / razão social") input').fill('Peças Turbo');
    await f.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Peças Turbo')).toBeVisible();
    await page.locator('.card', { hasText: 'Peças Turbo' }).getByRole('button').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click();
    await expect(page.getByText('Peças Turbo')).toHaveCount(0);
  });
});
