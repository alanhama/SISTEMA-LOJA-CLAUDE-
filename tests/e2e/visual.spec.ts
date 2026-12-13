import { test, expect, onboarding, ir } from './helpers';

/** Capturas de todas as telas (claro e escuro) anexadas ao relatório para revisão visual. */
const ROTAS = ['/', '/pdv', '/os', '/os/nova', '/vendas', '/catalogo', '/clientes', '/estoque', '/garantias', '/diagnostico', '/aparelhos', '/financeiro', '/relatorios', '/impressoras', '/configuracoes', '/configuracoes?aba=ia', '/ajuda'];

for (const tema of ['claro', 'escuro'] as const) {
  test(`capturas de tela — tema ${tema}`, async ({ page }, info) => {
    await onboarding(page);
    if (tema === 'escuro') await page.getByRole('button', { name: 'Alternar tema' }).click();
    for (const r of ROTAS) {
      await ir(page, r);
      await expect(page.locator('h1').first()).toBeVisible();
      await page.waitForTimeout(500);
      const nome = `${tema}${r.replace(/[/?=]/g, '_') || '_painel'}.png`;
      await page.screenshot({ path: info.outputPath(nome) });
      await info.attach(nome, { path: info.outputPath(nome), contentType: 'image/png' });
    }
  });
}
