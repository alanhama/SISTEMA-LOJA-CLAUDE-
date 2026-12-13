import type { Page } from '@playwright/test';
import { test, expect, onboarding, ir, auditarContraste } from './helpers';

/**
 * Varredura automática de toda a interface:
 *  1. clica em cada botão distinto de cada tela e garante que nada quebra;
 *  2. verifica que nenhuma tela tem rolagem horizontal em 3 larguras de janela;
 *  3. audita o contraste de todos os textos visíveis (WCAG AA) nos temas claro e escuro.
 */

const ROTAS = ['/', '/pdv', '/os', '/os/nova', '/vendas', '/catalogo', '/clientes', '/estoque', '/garantias', '/diagnostico', '/diagnostico?aba=panic', '/diagnostico?aba=imei',
  '/aparelhos', '/aparelhos?aba=restaurar', '/aparelhos?aba=firmwares', '/aparelhos?aba=guia', '/financeiro', '/relatorios', '/impressoras',
  '/configuracoes', '/configuracoes?aba=ia', '/configuracoes?aba=os', '/configuracoes?aba=garantia', '/configuracoes?aba=pdv', '/configuracoes?aba=mensagens',
  '/configuracoes?aba=usuarios', '/configuracoes?aba=ferramentas', '/configuracoes?aba=dados', '/configuracoes?aba=licenca', '/configuracoes?aba=fiscal', '/notas-fiscais', '/ajuda',
  // abas laterais e subabas com conteúdo próprio
  '/vendas?s=resumo', '/vendas?s=periodo', '/estoque?s=movimentos', '/estoque?s=resumo', '/financeiro?s=lancamentos', '/financeiro?s=resumo', '/clientes?s=aniversariantes',
  '/garantias?s=todas', '/os?status=atrasadas', '/impressoras?s=imp-imp-etiqueta', '/impressoras?s=imp-imp-os', '/impressoras?s=os&sub=blocos', '/configuracoes?aba=ia&sub=modelo',
  '/configuracoes?aba=ia&sub=regras', '/configuracoes?aba=garantia&sub=servicos', '/configuracoes?aba=marca&sub=tema', '/configuracoes?aba=marca&sub=dadosLoja', '/ajuda?s=ferramentas', '/?s=atencao', '/?s=ordens', '/?s=situacao', '/configuracoes?aba=pdv&sub=regrasVenda'];

async function limpar(page: Page) {
  for (let i = 0; i < 4; i++) {
    const alerta = page.getByRole('alertdialog');
    if (await alerta.count()) await alerta.getByRole('button', { name: 'Cancelar' }).click().catch(() => {});
    if ((await page.getByRole('dialog').count()) === 0 && (await page.getByRole('menu').count()) === 0) break;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
}

test.describe('varredura de botões', () => {
  test.describe.configure({ mode: 'parallel' });
  const grupos = Array.from({ length: Math.ceil(ROTAS.length / 9) }, (_, i) => ROTAS.slice(i * 9, i * 9 + 9));
  grupos.forEach((rotas, g) => {
    test(`todos os botões respondem sem erros — grupo ${g + 1}`, async ({ page }) => {
      test.setTimeout(420_000);
      await onboarding(page);
      let clicados = 0;
      for (const rota of rotas) {
        await ir(page, rota);
        await page.waitForTimeout(300);
        const rotulos: string[] = await page.locator('main button:visible:not([disabled])').evaluateAll((els) => {
          const vistos = new Set<string>();
          const out: string[] = [];
          for (const el of els) {
            const r = (el.getAttribute('aria-label') || el.getAttribute('title') || (el as HTMLElement).innerText || '').trim().replace(/\s+/g, ' ').slice(0, 60);
            if (!r || vistos.has(r)) continue;
            vistos.add(r);
            out.push(r);
          }
          return out.slice(0, 45);
        });
        for (const rotulo of rotulos) {
          if (!page.url().includes(`#${rota}`)) await ir(page, rota);
          const alvo = page.locator('main button:visible:not([disabled])').filter({ hasText: rotulo }).first();
          const porTitulo = page.locator(`main button:visible:not([disabled])[title="${rotulo.replace(/"/g, '\\"')}"], main button:visible:not([disabled])[aria-label="${rotulo.replace(/"/g, '\\"')}"]`).first();
          const botao = (await porTitulo.count()) ? porTitulo : alvo;
          if (!(await botao.count())) continue;
          await botao.click({ timeout: 2500 }).catch(() => {});
          clicados++;
          await page.waitForTimeout(120);
          await limpar(page);
        }
      }
      expect(clicados).toBeGreaterThan(20);
    });
  });
});

test.describe('layout', () => {
  for (const largura of [1100, 1280, 1440]) {
    test(`nenhuma tela com rolagem horizontal em ${largura}px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 860 });
      await onboarding(page);
      const problemas: string[] = [];
      for (const rota of ROTAS) {
        await ir(page, rota);
        await page.waitForTimeout(350);
        const r = await page.evaluate((largura) => {
          const main = document.querySelector('main')!;
          const cortes: string[] = [];
          for (const c of Array.from(main.querySelectorAll('*'))) {
            const cs = getComputedStyle(c);
            if (c.scrollWidth - c.clientWidth <= 2 || c.clientWidth < 120) continue;
            const nome = `${c.tagName.toLowerCase()}.${String(c.className).split(' ').slice(0, 3).join('.')}`;
            // tabelas e listas com rolagem lateral só são aceitas abaixo de 1280px (kanban e funil rolam por natureza)
            if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && largura >= 1280 && c.querySelector('table')) cortes.push(`rolagem lateral em ${nome} (${c.scrollWidth}/${c.clientWidth})`);
            // conteúdo cortado por overflow-hidden (ignora reticências e decorações posicionadas)
            if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && cs.textOverflow !== 'ellipsis') {
              const limite = c.getBoundingClientRect().right + 1;
              const cortado = Array.from(c.querySelectorAll('*')).find((d) => {
                if (d.closest('svg') && d.tagName.toLowerCase() !== 'svg') return false;
                for (let e: Element | null = d; e && e !== c; e = e.parentElement) {
                  const p = getComputedStyle(e).position;
                  if (p === 'absolute' || p === 'fixed') return false;
                  const ox = getComputedStyle(e).overflowX;
                  if (e !== d && (ox === 'auto' || ox === 'scroll' || ox === 'hidden')) return false;
                }
                const rr = d.getBoundingClientRect();
                return rr.width > 0 && rr.right > limite;
              });
              if (cortado) cortes.push(`conteúdo cortado em ${nome}: ${cortado.tagName.toLowerCase()} "${(cortado.textContent || '').trim().slice(0, 30)}"`);
            }
          }
          return { doc: document.documentElement.scrollWidth - window.innerWidth, main: main.scrollWidth - main.clientWidth, cortes };
        }, largura);
        if (r.doc > 1 || r.main > 1) problemas.push(`${rota}: excede ${Math.max(r.doc, r.main)}px`);
        for (const c of r.cortes) problemas.push(`${rota}: ${c}`);
      }
      expect(problemas).toEqual([]);
    });
  }
});

for (const tema of ['claro', 'escuro'] as const) {
  test(`contraste de todos os textos (WCAG AA) — tema ${tema}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await onboarding(page);
    if (tema === 'escuro') await page.getByRole('button', { name: 'Alternar tema' }).click();
    const problemas: string[] = [];
    for (const rota of ROTAS) {
      await ir(page, rota);
      await page.waitForTimeout(700);
      for (const p of await auditarContraste(page)) problemas.push(`${rota} → ${p}`);
    }
    // telas de detalhe (ficha do cliente com linha do tempo e OS completa)
    await ir(page, '/clientes');
    await page.locator('tbody tr', { hasText: 'Ana Beatriz Lima' }).click();
    await page.waitForTimeout(700);
    for (const p of await auditarContraste(page)) problemas.push(`ficha do cliente → ${p}`);
    // cada seção da ficha do cliente
    for (const secao of await page.locator('[data-secao]').evaluateAll((els) => els.map((e) => e.getAttribute('data-secao')!))) {
      await page.locator(`[data-secao="${secao}"]`).click();
      await page.waitForTimeout(400);
      for (const p of await auditarContraste(page)) problemas.push(`ficha do cliente/${secao} → ${p}`);
    }
    // cada seção da OS (existente e nova)
    for (const linha of [0, 2, -1]) {
      if (linha < 0) await ir(page, '/os/nova');
      else {
        await ir(page, '/os');
        await page.locator('tbody tr').nth(linha).click();
      }
      await page.waitForTimeout(700);
      for (const secao of await page.locator('[data-secao]').evaluateAll((els) => els.map((e) => e.getAttribute('data-secao')!))) {
        await page.locator(`[data-secao="${secao}"]`).click();
        await page.waitForTimeout(400);
        for (const p of await auditarContraste(page)) problemas.push(`OS ${linha < 0 ? 'nova' : linha}/${secao} → ${p}`);
      }
    }
    // seções dos relatórios e configurações de dispositivos
    await ir(page, '/relatorios');
    for (const secao of ['graficos', 'comissoes', 'ranking', 'ia']) {
      await page.locator(`[data-secao="${secao}"]`).click();
      await page.waitForTimeout(400);
      for (const p of await auditarContraste(page)) problemas.push(`relatórios/${secao} → ${p}`);
    }
    await ir(page, '/configuracoes?aba=dispositivos');
    await page.waitForTimeout(400);
    for (const p of await auditarContraste(page)) problemas.push(`config dispositivos → ${p}`);
    for (const aba of ['etiqueta', 'os', 'garantia']) {
      await ir(page, `/impressoras?s=${aba}`);
      await page.waitForTimeout(500);
      for (const p of await auditarContraste(page)) problemas.push(`impressoras/${aba} → ${p}`);
    }
    await ir(page, '/configuracoes?aba=atualizacoes');
    await page.waitForTimeout(400);
    for (const p of await auditarContraste(page)) problemas.push(`config atualizações → ${p}`);
    await ir(page, '/configuracoes?aba=relatorios');
    await page.waitForTimeout(400);
    for (const p of await auditarContraste(page)) problemas.push(`config relatórios → ${p}`);
    await page.locator('[data-relatar-problema]').first().click();
    await page.waitForTimeout(500);
    for (const p of await auditarContraste(page)) problemas.push(`relatar problema → ${p}`);
    await page.keyboard.press('Escape');
    // visões alternativas: kanban de OS, funil e campanhas do CRM, PDV com carrinho, detalhes do catálogo
    const visoes: [string, () => Promise<void>][] = [
      ['kanban', async () => { await ir(page, '/os'); await page.getByRole('tab', { name: 'Kanban' }).click(); }],
      ['funil', async () => { await ir(page, '/clientes'); await page.getByRole('tab', { name: 'Funil' }).click(); }],
      ['campanhas', async () => { await ir(page, '/clientes'); await page.getByRole('tab', { name: 'Campanhas' }).click(); }],
      ['pdv com itens', async () => { await ir(page, '/pdv'); await page.getByRole('button', { name: /Fone Bluetooth/ }).click(); }],
      ['contas a pagar', async () => { await ir(page, '/financeiro'); await page.getByRole('tab', { name: /Contas a pagar/ }).click(); }],
    ];
    for (const [nome, abrir] of visoes) {
      await abrir();
      await page.waitForTimeout(700);
      for (const p of await auditarContraste(page)) problemas.push(`${nome} → ${p}`);
    }
    expect([...new Set(problemas)]).toEqual([]);
  });
}

test('contraste com marca amarela e verde (cores difíceis) nos dois temas', async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await onboarding(page);
  const problemas: string[] = [];
  for (const cor of ['#ffcc00', '#34c759']) {
    for (const tema of ['light', 'dark']) {
      await page.evaluate(([c, t]) => {
        const d = JSON.parse(localStorage.getItem('celltech-db-v1')!);
        d.settings.corPrimaria = c;
        d.settings.tema = t;
        localStorage.setItem('celltech-db-v1', JSON.stringify(d));
      }, [cor, tema]);
      await page.reload();
      for (const k of '1234') await page.keyboard.press(k);
      for (const rota of ['/', '/os', '/configuracoes', '/pdv']) {
        await ir(page, rota);
        await page.waitForTimeout(700);
        for (const p of await auditarContraste(page)) problemas.push(`${cor}/${tema} ${rota} → ${p}`);
      }
    }
  }
  expect([...new Set(problemas)]).toEqual([]);
});

for (const tema of ['claro', 'escuro'] as const) {
  test(`contraste de janelas, menus, avisos, login e assistente — tema ${tema}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: tema === 'escuro' ? 'dark' : 'light' });
    const problemas: string[] = [];
    const auditar = async (nome: string, raiz = 'body') => {
      await page.waitForTimeout(400);
      for (const p of await auditarContraste(page, raiz)) problemas.push(`${nome} → ${p}`);
    };
    // primeira execução (assistente de configuração segue o tema do sistema)
    await page.goto('/');
    await expect(page.getByText('Vamos configurar sua loja')).toBeVisible();
    await auditar('boas-vindas');
    await onboarding(page);
    if (tema === 'escuro') await page.getByRole('button', { name: 'Alternar tema' }).click();
    // busca global com resultados
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog', { name: 'Busca global' }).getByLabel('Buscar').fill('an');
    await auditar('busca global', '[role="dialog"]');
    await page.keyboard.press('Escape');
    // central de alertas
    await page.getByRole('button', { name: 'Alertas' }).click();
    await auditar('alertas', '[role="menu"]');
    await page.keyboard.press('Escape');
    // modal + aviso de erro
    await ir(page, '/clientes');
    await page.getByRole('button', { name: 'Novo cliente' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar cliente' }).click();
    await auditar('novo cliente', '[role="dialog"]');
    await auditar('aviso', '[data-toast]');
    await page.keyboard.press('Escape');
    // pagamento no PDV
    await ir(page, '/pdv');
    await page.getByRole('button', { name: /Fone Bluetooth/ }).click();
    await page.getByRole('button', { name: 'Finalizar venda' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Crédito' }).click();
    await auditar('pagamento', '[role="dialog"]');
    await page.keyboard.press('Escape');
    // painel "Ajustar a tela" (administrador), com um item escolhido
    await ir(page, '/clientes');
    await page.locator('[data-ajustar-tela]').click();
    await auditar('ajustar a tela', '[data-ui-painel]');
    await page.locator('h1').click();
    await auditar('ajustar a tela (item)', '[data-ui-painel]');
    await page.locator('[data-ajuste-concluir]').click();
    // central de impressão
    await ir(page, '/os');
    await page.locator('tbody tr').first().getByTitle('Imprimir OS').click();
    await auditar('impressão', '[role="dialog"]');
    await page.keyboard.press('Escape');
    // confirmação destrutiva
    await ir(page, '/configuracoes?aba=dados');
    await page.getByRole('button', { name: 'Zerar registros' }).click();
    await auditar('confirmação', '[role="alertdialog"]');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click();
    // assistente de IA (ainda sem chave)
    await page.keyboard.press('Control+j');
    await expect(page.getByTestId('painel-assistente')).toBeVisible();
    await auditar('assistente', '[data-testid="painel-assistente"]');
    await page.keyboard.press('Escape');
    // tela de login
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await auditar('login');
    expect([...new Set(problemas)]).toEqual([]);
  });
}
