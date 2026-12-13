/**
 * Ajudantes dos testes fiscais no app desktop: sobe o emissor simulado, abre o app, prepara a empresa pela tela
 * (como o dono faria), cadastra produto, vende no PDV e abre a venda.
 */
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { ir } from '../e2e/helpers';

export const raiz = path.resolve(__dirname, '..', '..');

export async function subirEmissor(porta: number): Promise<ChildProcess> {
  const p = spawn(process.execPath, [path.join(raiz, 'tests', 'mock', 'focus-server.mjs')], { env: { ...process.env, FOCUS_MOCK_PORT: String(porta) }, stdio: 'ignore' });
  await expect.poll(async () => fetch(`http://127.0.0.1:${porta}/__requisicoes`).then((r) => r.ok).catch(() => false)).toBe(true);
  return p;
}

export type App = { app: ElectronApplication; page: Page; erros: string[]; dir: string };

export async function abrir(dir: string, porta: number, extra: Record<string, string> = {}): Promise<App> {
  const base = `http://127.0.0.1:${porta}`;
  const app = await electron.launch({
    args: [raiz, '--no-sandbox'],
    cwd: raiz,
    env: { ...process.env, CELLTECH_USER_DATA: dir, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true', CELLTECH_FOCUS_URL: base, CELLTECH_CONSULTA_URL: base, CELLTECH_FISCAL_ESPERA_MS: '50', ...extra },
  });
  const page = await app.firstWindow();
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) erros.push('console: ' + m.text());
  });
  await page.waitForLoadState('domcontentloaded');
  return { app, page, erros, dir };
}

export const novaPasta = (nome: string) => fs.mkdtempSync(path.join(os.tmpdir(), `celltech-${nome}-`));

export const requisicoes = async (porta: number) => (await fetch(`http://127.0.0.1:${porta}/__requisicoes`).then((r) => r.json())) as { metodo: string; caminho: string; ref: string | null; corpo: any }[];

/** Deixa a empresa A pronta em homologação pela tela (como o dono faria). */
export async function prepararEmpresa(page: Page, o: { nfe?: boolean } = {}) {
  await ir(page, '/configuracoes?aba=fiscal');
  await page.waitForTimeout(500);
  if (!(await page.locator('[data-fiscal-painel]').count())) {
    await page.locator('[data-fiscal-cnpj]').fill('11222333000181');
    await page.locator('[data-fiscal-comecar]').click();
  }
  await expect(page.locator('[data-fiscal-painel]')).toBeVisible();
  await page.locator('[data-tab="empresa"]').click();
  await expect(page.locator('[data-fiscal-ie]')).toHaveValue('123456789');
  await page.locator('[data-fiscal-im]').fill('987654');
  if (await page.locator('[data-fiscal-salvar-empresa]').isEnabled()) await page.locator('[data-fiscal-salvar-empresa]').click();
  await expect(page.locator('[data-prontidao="im"]')).toHaveAttribute('data-ok', 'true');
  if (o.nfe) {
    await page.locator('[data-tab="notas"]').click();
    await page.getByRole('switch', { name: 'NF-e (nota de mercadoria)' }).click();
    await expect(page.getByRole('switch', { name: 'NF-e (nota de mercadoria)' })).toHaveAttribute('aria-checked', 'true');
  }
  await page.locator('[data-tab="emissor"]').click();
  const tok = page.locator('[data-token="homologacao"]');
  await tok.locator('input').fill('tokenhomologacaoempresaA01');
  await tok.getByRole('button', { name: 'Guardar' }).click();
  await page.locator('[data-testar-acesso="homologacao"]').click();
  await expect(page.locator('[data-prontidao="cred-homologacao"]')).toHaveAttribute('data-ok', 'true');
  await page.locator('[data-certificado-enviado]').click();
  await page.getByRole('switch', { name: 'O CSC já está cadastrado no emissor' }).click();
  await expect(page.locator('[data-prontidao="csc"]')).toHaveAttribute('data-ok', 'true');
  await page.locator('[data-tab="tributacao"]').click();
  await page.locator('[data-servico-item]').fill('14.01');
  await page.locator('[data-servico-codigo]').fill('140101');
  await page.locator('[data-servico-aliquota]').fill('5');
  await page.getByRole('switch', { name: 'O contador confirmou estes dados' }).click();
  await page.locator('[data-servico-salvar]').click();
  await expect(page.locator('[data-prontidao="servico"]')).toHaveAttribute('data-ok', 'true');
  const perfis: [string, string, string, string][] = (await page.locator('[data-perfil="venda"]').count()) ? [] : [['venda', 'Venda de mercadoria', '5102', '102']];
  if (o.nfe) perfis.push(['compra_usado_pf', 'Compra de mercadoria usada', '1102', '900'], ['devolucao_venda', 'Devolução de venda', '1202', '900']);
  for (const [op, nat, cfop, icms] of perfis) {
    await page.getByLabel('Tipo de perfil').selectOption(op);
    await page.locator('[data-novo-perfil]').click();
    const ed = page.locator('[data-editor-perfil]');
    await ed.locator('[data-perfil-natureza]').fill(nat);
    await ed.locator('[data-perfil-cfop]').fill(cfop);
    await ed.locator('label:has-text("CFOP para outro estado") input').fill(cfop.replace(/^1/, '2').replace(/^5/, '6'));
    await ed.locator('[data-perfil-icms]').fill(icms);
    await ed.locator('[data-perfil-pis]').fill('49');
    await ed.locator('[data-perfil-cofins]').fill('49');
    await ed.locator('[data-perfil-confirmado]').check();
    await ed.getByLabel('Nome do contador').fill('Contadora Ana');
    await ed.locator('[data-perfil-salvar]').click();
    await expect(page.locator(`[data-perfil="${op}"]`)).toContainText('confirmado');
  }
  if (perfis.length) await expect(page.locator('[data-prontidao="perfis"]')).toHaveAttribute('data-ok', 'true');
}

/** Banco da loja gravado em disco (espera o salvamento automático). */
export async function banco(page: Page, dir: string) {
  await page.waitForTimeout(800);
  return JSON.parse(fs.readFileSync(path.join(dir, 'dados', 'celltech-db.json'), 'utf8'));
}
export const fiscalJson = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'dados', 'fiscal.json'), 'utf8'));

export async function novoProduto(page: Page, o: { nome: string; sku: string; ncm: string; preco: number; estoque: number }) {
  await ir(page, '/estoque');
  await page.getByRole('button', { name: 'Novo produto' }).click();
  const m = page.getByRole('dialog', { name: 'Novo produto' });
  await m.locator('label:has-text("Nome / descrição curta") input').fill(o.nome);
  await m.locator('label:has-text("SKU") input').fill(o.sku);
  await m.locator('[data-secao="preco"]').click();
  await m.locator('label:has-text("Preço de venda") input').fill(String(o.preco));
  await m.locator('label:has-text("Estoque") input').first().fill(String(o.estoque));
  await m.locator('[data-secao="fiscal"]').click();
  await m.locator('[data-produto-ncm]').fill(o.ncm);
  await m.locator('[data-produto-origem]').selectOption('0');
  await m.getByRole('button', { name: 'Salvar produto' }).click();
  await expect(m).toHaveCount(0);
}

export async function venderPDV(page: Page, skus: string[], o: { cliente?: string; desconto?: number; misto?: number } = {}) {
  await ir(page, '/pdv');
  const busca = page.getByPlaceholder('Buscar produto, código de barras, SKU ou IMEI...');
  for (const s of skus) {
    await busca.fill(s);
    await busca.press('Enter');
  }
  if (o.cliente) {
    await page.getByPlaceholder(/Consumidor final/).fill(o.cliente);
    await page.locator('button').filter({ hasText: o.cliente }).first().click();
  }
  if (o.desconto) await page.locator('div:has(> span:text-matches("^Desconto")) input').fill(String(o.desconto));
  await page.getByRole('button', { name: 'Finalizar venda' }).click();
  const pg = page.getByRole('dialog', { name: 'Pagamento da venda' });
  if (o.misto) {
    await pg.getByRole('button', { name: 'Pix' }).click();
    await pg.locator('input[inputmode="decimal"]').fill(String(o.misto));
    await pg.getByRole('button', { name: 'Adicionar forma' }).click();
    await pg.getByRole('button', { name: 'Dinheiro' }).click();
  } else await pg.getByRole('button', { name: 'Pix' }).click();
  await pg.getByRole('button', { name: 'Confirmar recebimento' }).click();
  await page.waitForTimeout(300);
  const ok = page.getByRole('dialog', { name: /Venda nº .* concluída/ });
  await expect(ok).toBeVisible();
  const titulo = await ok.getAttribute('aria-label');
  const numero = Number(/nº (\d+)/.exec(titulo || '')![1]);
  return { ok, numero };
}

export async function abrirVenda(page: Page, numero: number) {
  await ir(page, '/vendas?s=todas');
  const n = String(numero).padStart(6, '0');
  await page.locator(`tr:has(td:text-is("${n}")) button[title="Detalhes"]`).click();
  return page.getByRole('dialog', { name: `Venda nº ${n}` });
}

