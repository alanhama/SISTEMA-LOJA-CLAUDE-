import { test, expect, onboarding, ir, db, abertos, telaAssentada } from './helpers';

test.describe('clientes e CRM', () => {
  test('cadastro, ficha, anotações, lembrete gera alerta e funil', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/clientes');
    await page.getByRole('button', { name: 'Novo cliente' }).click();
    const m = page.getByRole('dialog', { name: 'Novo cliente' });
    await m.getByRole('button', { name: 'Salvar cliente' }).click();
    await expect(page.locator('[data-toast="error"]')).toContainText('nome');
    await m.locator('label:has-text("Nome completo") input').fill('Cliente CRM');
    await m.locator('label:has-text("CPF") input').fill('12345678909');
    await expect(m.locator('label:has-text("CPF") input')).toHaveValue('123.456.789-09');
    await m.locator('label:has-text("Celular") input').fill('11977776666');
    await m.locator('label:has-text("Tags") input').fill('VIP, iPhone');
    await m.getByRole('button', { name: 'Salvar cliente' }).click();
    await page.getByPlaceholder(/Buscar por nome, telefone/).fill('Cliente CRM');
    await page.locator('tbody tr').first().click();
    await expect(page.getByRole('heading', { name: 'Cliente CRM' })).toBeVisible();
    // anotação e lembrete para hoje
    await page.getByPlaceholder('Registrar interação com o cliente...').fill('Pediu orçamento de tela');
    await page.getByRole('button', { name: 'Registrar' }).click();
    await page.getByRole('tab', { name: 'Lembrete' }).click();
    await page.getByPlaceholder(/oferecer iPhone 15/).fill('Retornar ligação');
    await page.getByRole('button', { name: 'Registrar' }).click();
    await expect(page.getByText('Retornar ligação')).toBeVisible();
    await page.getByRole('button', { name: 'Alertas' }).click();
    await expect(page.getByRole('menu')).toContainText('Lembrete: Cliente');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.getByRole('button', { name: 'Concluir' }).click();
    // etapa do funil
    await page.locator('select').first().selectOption('vip');
    const d = await db(page);
    const c = d.clientes.find((x: any) => x.nome === 'Cliente CRM');
    expect(c).toMatchObject({ etapa: 'vip', tags: ['VIP', 'iPhone'] });
    expect(c.interacoes.find((i: any) => i.tipo === 'lembrete').concluido).toBe(true);
    // WhatsApp da ficha
    await page.getByRole('button', { name: 'WhatsApp' }).click();
    await expect.poll(async () => (await abertos(page)).some((u) => u.includes('5511977776666'))).toBe(true);
    // exclusão permitida (sem vendas/OS)
    await page.getByTitle('Excluir').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click();
    await expect(page).toHaveURL(/#\/clientes$/);
  });

  test('cliente com histórico não pode ser excluído; funil por arrastar; campanhas', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/clientes');
    await page.locator('tbody tr', { hasText: 'Ana Beatriz Lima' }).click();
    await expect(page.getByText(/Compra nº|OS 0010/).first()).toBeVisible();
    await page.getByTitle('Excluir').click();
    await expect(page.locator('[data-toast="error"]')).toContainText('não pode ser excluído');
    await ir(page, '/clientes');
    await page.getByRole('tab', { name: 'Funil' }).click();
    await telaAssentada(page); // o funil entra animado
    // lead → em negociação (colunas vizinhas, visíveis)
    await page.locator('[draggable="true"]', { hasText: 'Thiago Alves' }).dragTo(page.locator('[data-etapa="negociacao"]'));
    await expect(page.locator('[data-etapa="negociacao"]')).toContainText('Thiago Alves');
    // rola o funil até o fim e promove um cliente recorrente a VIP
    await page.locator('[data-etapa="vip"]').evaluate((el) => { el.parentElement!.scrollLeft = 9999; });
    await page.locator('[draggable="true"]', { hasText: 'Bruno Carvalho' }).dragTo(page.locator('[data-etapa="vip"]'));
    await expect(page.locator('[data-etapa="vip"]')).toContainText('Bruno Carvalho');
    const cs = (await db(page)).clientes;
    expect(cs.find((c: any) => c.nome === 'Thiago Alves').etapa).toBe('negociacao');
    expect(cs.find((c: any) => c.nome === 'Bruno Carvalho').etapa).toBe('vip');
    await page.getByRole('tab', { name: 'Campanhas' }).click();
    const envios = page.getByRole('button', { name: 'Enviar' });
    if (await envios.count()) {
      await envios.first().click();
      await expect(page.getByRole('button', { name: 'Enviado' }).first()).toBeVisible();
    }
    const [down] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
    expect(down.suggestedFilename()).toBe('clientes.csv');
  });
});

test.describe('financeiro e caixa', () => {
  test('abre caixa, suprimento, sangria, receita em dinheiro e fecha com conferência', async ({ page }) => {
    // 22h30 em São Paulo (01h30 do dia seguinte em UTC): o caixa aberto à noite conta as receitas do dia da loja
    await page.clock.setFixedTime(new Date('2026-10-26T01:30:00Z'));
    await onboarding(page);
    await ir(page, '/financeiro');
    await page.locator('input[inputmode="decimal"]').first().fill('200');
    await page.getByRole('button', { name: 'Abrir caixa' }).click();
    await expect(page.getByText('Caixa aberto', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '+ Suprimento' }).click();
    await page.getByRole('dialog').locator('input[inputmode="decimal"]').fill('50');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
    await page.getByRole('button', { name: '− Sangria' }).click();
    await page.getByRole('dialog').locator('input[inputmode="decimal"]').fill('30');
    await page.getByRole('dialog').locator('label:has-text("Motivo") input').fill('Depósito');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
    await page.getByRole('button', { name: 'Receita' }).click();
    const r = page.getByRole('dialog', { name: 'Nova receita' });
    await r.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('[data-toast="error"]')).toContainText('descrição e valor');
    await r.locator('label:has-text("Descrição") input').fill('Conserto avulso');
    await r.locator('input[inputmode="decimal"]').fill('80');
    await r.getByRole('button', { name: 'Salvar' }).click();
    // esperado = 200 + 80 + 50 − 30 = 300
    await expect(page.locator('.text-3xl')).toHaveText(/R\$\s300,00/);
    await page.getByRole('button', { name: 'Fechar caixa' }).click();
    const f = page.getByRole('dialog', { name: 'Fechar caixa' });
    await f.locator('input[inputmode="decimal"]').fill('290');
    await expect(f.getByText('Falta')).toBeVisible();
    await f.getByRole('button', { name: 'Fechar caixa' }).click();
    await expect(page.getByRole('heading', { name: 'Caixa fechado' })).toBeVisible();
    await expect(page.getByText('Últimos fechamentos')).toBeVisible();
    const d = await db(page);
    expect(d.caixas[0]).toMatchObject({ valorAbertura: 200, valorFechamento: 290 });
    expect(d.caixas[0].movimentos).toHaveLength(2);
  });

  test('despesa agendada aparece em contas a pagar e pode ser paga', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/financeiro');
    await page.getByRole('button', { name: 'Despesa' }).click();
    const m = page.getByRole('dialog', { name: 'Nova despesa' });
    await m.locator('label:has-text("Descrição") input').fill('Internet fibra');
    await m.locator('input[inputmode="decimal"]').fill('150');
    await m.locator('label:has-text("Situação") select').selectOption('pendente');
    await m.locator('label:has-text("Vencimento") input').fill('2030-05-10');
    await m.getByRole('button', { name: 'Salvar' }).click();
    await page.getByRole('tab', { name: /Contas a pagar/ }).click();
    const linha = page.locator('div.flex', { hasText: 'Internet fibra' }).last();
    await expect(linha).toContainText('10/05/2030');
    await linha.getByRole('button', { name: 'Pagar' }).click();
    await expect(page.getByText('Internet fibra')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Lançamentos' }).click();
    await expect(page.locator('tbody')).toContainText('Internet fibra');
  });
});

test.describe('relatórios e garantias', () => {
  test('relatórios calculam comissões e exportam', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/relatorios');
    await page.locator('input[type="date"]').first().fill('2000-01-01');
    await page.locator('[data-secao="comissoes"]').click();
    await expect(page.getByText('Comissões por colaborador')).toBeVisible();
    await expect(page.locator('tbody tr', { hasText: 'Carla Mendes' })).toBeVisible();
    await expect(page.locator('[data-stat="Vendas"]')).not.toHaveText('R$ 0,00');
    const [down] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar' }).click()]);
    expect(down.suggestedFilename()).toMatch(/^relatorio_/);
  });

  test('garantias: filtros e reimpressão', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/garantias');
    await page.getByRole('tab', { name: 'Todas' }).click();
    await expect.poll(() => page.locator('tbody tr').count()).toBeGreaterThan(5);
    await page.getByRole('tab', { name: 'Expiradas' }).click();
    await page.getByRole('tab', { name: 'Ativas' }).click();
    await page.locator('tbody tr').first().getByTitle('Reimprimir termo').click();
    await expect(page.frameLocator('iframe[title="preview"]').locator('.doc-title, .t-title').first()).toContainText(/garantia/i);
  });
});
