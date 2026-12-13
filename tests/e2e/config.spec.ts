import crypto from 'node:crypto';
import fs from 'node:fs';
import { test, expect, onboarding, ir, db, login } from './helpers';

const chaveLicenca = (doc: string) => {
  const hex = crypto.createHash('sha256').update(`${doc.replace(/\D/g, '')}|TROQUE-ESTE-SEGREDO-ANTES-DE-VENDER`).digest('hex');
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let o = '';
  for (let i = 0; i < 20; i++) o += A[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % A.length];
  return `CTP-${o.match(/.{5}/g)!.join('-')}`;
};

test.describe('configurações', () => {
  test('marca: cor personalizada, tema automático e dados da loja refletem nas impressões', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/configuracoes');
    await page.locator('button[data-cor="#ffcc00"]').click();
    // amarelo: texto sobre a cor fica escuro automaticamente
    const fg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand-fg').trim());
    expect(fg).toBe('17 17 19');
    await page.locator('[data-tab="tema"]').click();
    await page.getByRole('button', { name: 'Escuro' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByRole('button', { name: 'Automático' }).click();
    await page.locator('[data-tab="dadosLoja"]').click();
    await page.locator('label:has-text("Slogan") input').fill('O melhor da cidade');
    await ir(page, '/os');
    await page.locator('tbody tr').first().getByTitle('Imprimir OS').click();
    await expect(page.frameLocator('iframe[title="preview"]').locator('.slogan').first()).toHaveText('O melhor da cidade');
  });

  test('abas e subabas: a subaba segue o endereço, o nome renomeado não vaza para outra subaba e as setas percorrem as abas', async ({ page }) => {
    await onboarding(page);
    // o roteador conhece ?sub=tema; trocar de aba pela tela e voltar abre a primeira subaba (não a antiga)
    await ir(page, '/configuracoes?aba=marca&sub=tema');
    await expect(page.locator('[data-tab="tema"]')).toHaveAttribute('aria-selected', 'true');
    await page.locator('[data-aba="os"]').click();
    await expect(page.locator('[data-tab="padroes"]')).toHaveAttribute('aria-selected', 'true');
    await page.locator('[data-aba="marca"]').click();
    await expect(page.locator('[data-tab="visual"]')).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-tab="visual"]')).toHaveAttribute('aria-selected', 'true');
    expect(page.url()).not.toContain('sub=');
    // "Regras de venda" e "Comportamento" da IA não dividem mais a mesma chave de nome
    await page.locator('[data-aba="pdv"]').click();
    await expect(page.locator('[data-tab="regrasVenda"]')).toBeVisible();
    // setas do teclado: o campo de busca de Garantias não rouba o foco da lista de abas
    await ir(page, '/garantias');
    await page.locator('[data-secao="ativas"]').focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-secao="vencendo"]')).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(150);
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-secao="expiradas"]')).toHaveAttribute('aria-selected', 'true');
    // a quantidade da aba é lida pelo leitor de tela (descrição da aba)
    const desc = await page.locator('[data-secao="expiradas"]').getAttribute('aria-describedby');
    expect(desc).toBeTruthy();
  });

  test('usuários: cria técnico, impede PIN duplicado e protege o próprio acesso', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/configuracoes?aba=usuarios');
    await page.getByRole('button', { name: 'Novo usuário' }).click();
    const m = page.getByRole('dialog', { name: 'Novo usuário' });
    await m.locator('label:has-text("Nome") input').first().fill('Pedro Técnico');
    await m.locator('label:has-text("PIN de acesso") input').fill('1111'); // já usado pela Carla
    await m.locator('label:has-text("Perfil") select').selectOption('tecnico');
    await m.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('[data-toast="error"]')).toContainText('já está em uso');
    await m.locator('label:has-text("PIN de acesso") input').fill('7777');
    await m.locator('label:has-text("Comissão sobre lucro") input').fill('15');
    await m.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Pedro Técnico')).toBeVisible();
    // o administrador não pode rebaixar a si mesmo
    await page.locator('[data-usuario="eu"]').getByRole('button', { name: /^Editar/ }).click();
    await page.getByRole('dialog').locator('label:has-text("Perfil") select').selectOption('vendedor');
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('[data-toast="error"]').last()).toContainText('próprio acesso');
    await page.keyboard.press('Escape');
    // novo usuário consegue entrar
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('button', { name: /Pedro/ }).click();
    await login(page, '7777');
    await expect(page.locator('[data-nav="/aparelhos"]')).toBeVisible();
  });

  test('taxas da maquininha alteram a simulação e o PDV', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/configuracoes?aba=pdv');
    await page.locator('label:has-text("Parcelas sem juros") input').fill('3');
    await expect(page.locator('div:has(> b:text-is("3x"))').first()).toContainText('R$ 1.000,00');
    await page.getByRole('switch', { name: 'Repassar juros ao cliente' }).click();
    const d = await db(page);
    expect(d.settings.pdv).toMatchObject({ parcelasSemJuros: 3, repassarJuros: false });
    await ir(page, '/pdv');
    await page.getByRole('button', { name: /Fone Bluetooth/ }).click();
    await page.getByRole('button', { name: 'Finalizar venda' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Crédito' }).click();
    await expect(page.getByRole('dialog').getByText('12x').locator('..')).toContainText('sem juros');
  });

  test('OS e garantias: checklist personalizado e termos usados na impressão', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/configuracoes?aba=os');
    await page.locator('[data-tab="checklist"]').click();
    await page.getByPlaceholder(/Novo item/).fill('Leitor de digital');
    await page.getByPlaceholder(/Novo item/).press('Enter');
    await page.locator('span.chip', { hasText: 'Vibração' }).getByRole('button').click();
    await ir(page, '/configuracoes?aba=garantia');
    await page.locator('label:has-text("Serviços / reparos") input').fill('120');
    await ir(page, '/os/nova');
    await page.locator('[data-secao="checklist"]').click();
    await expect(page.getByText('Leitor de digital')).toBeVisible();
    await expect(page.locator('span', { hasText: /^Vibração$/ })).toHaveCount(0);
    await page.locator('[data-secao="concluir"]').click();
    await expect(page.locator('label:has-text("Garantia (dias)") input')).toHaveValue('120');
    await ir(page, '/configuracoes?aba=mensagens');
    await page.locator('label:has-text("Aparelho pronto") textarea').fill('Pronto! {cliente}');
    await page.getByRole('button', { name: 'Restaurar padrões' }).click();
    await expect(page.locator('label:has-text("Aparelho pronto") textarea')).toHaveValue(/Boa notícia/);
  });

  test('backup: exportar, zerar registros e restaurar', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/configuracoes?aba=dados');
    const [down] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar backup' }).click()]);
    const arquivo = await down.path();
    const conteudo = JSON.parse(fs.readFileSync(arquivo!, 'utf8'));
    expect(conteudo.__app).toBe('celltech-pro');
    expect(conteudo.clientes.length).toBeGreaterThan(5);
    await page.getByRole('button', { name: 'Zerar registros' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Apagar tudo' }).click();
    let d = await db(page);
    expect(d.clientes).toHaveLength(0);
    expect(d.usuarios.length).toBe(3); // usuários mantidos
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Restaurar backup' }).click();
    await (await chooser).setFiles(arquivo!);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.locator('[data-toast="success"]').last()).toContainText('Backup restaurado');
    d = await db(page);
    expect(d.clientes.length).toBe(conteudo.clientes.length);
  });

  test('licença: chave inválida recusada e válida ativa', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/configuracoes?aba=licenca');
    await page.locator('label:has-text("CNPJ / CPF da loja") input').fill('12345678000190');
    await page.locator('label:has-text("Chave de ativação") input').fill('CTP-AAAAA-BBBBB-CCCCC-DDDDD');
    await page.getByRole('button', { name: 'Ativar' }).click();
    await expect(page.locator('[data-toast="error"]')).toContainText('Chave inválida');
    await page.locator('label:has-text("Chave de ativação") input').fill(chaveLicenca('12345678000190'));
    await page.getByRole('button', { name: 'Ativar' }).click();
    await expect(page.getByText('✔ Licença ativa')).toBeVisible();
    await expect(page.getByText('Versão de avaliação')).toHaveCount(0);
  });

  test('avaliação expirada bloqueia e a ativação libera o sistema', async ({ page }) => {
    await onboarding(page);
    await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('celltech-db-v1')!);
      d.settings.licenca.instaladoEm = '2020-01-01T00:00:00.000Z';
      localStorage.setItem('celltech-db-v1', JSON.stringify(d));
    });
    await page.reload();
    await expect(page.getByText('Período de avaliação encerrado')).toBeVisible();
    await page.locator('label:has-text("CNPJ / CPF") input').fill('98765432000110');
    await page.locator('label:has-text("Chave de ativação") input').fill(chaveLicenca('98765432000110'));
    await page.getByRole('button', { name: 'Ativar licença' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  });
});
