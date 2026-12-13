import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { preencherOnboarding, ir, login } from '../e2e/helpers';
import { abrir, abrirVenda, banco, fiscalJson, novaPasta, novoProduto, prepararEmpresa, requisicoes, subirEmissor, venderPDV } from './ajuda-fiscal';

/**
 * Notas fiscais no app: o que o teste geral encontrou e foi corrigido — nota direto na janela de venda concluída
 * do PDV, pagamento misto sem "Adicionar forma" no fim, devolução visível na venda, só "Corrigir e reenviar" para
 * nota rejeitada, nota que ficou sem resposta (app fechado no meio do envio) consultada sozinha ao abrir, números
 * da tela em modo de teste, confirmação do contador desfeita quando a tributação muda, motivo real quando a
 * Receita não acha o CNPJ e arquivo das notas danificado com restauração da cópia automática.
 */

const PORTA = 4612;
let mock: ChildProcess;
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  mock = await subirEmissor(PORTA);
});
test.afterAll(() => mock?.kill());

type Doc = { status: string; origem: { tipo: string; numero: number } };
const docDaVenda = (dir: string, numero: number) => (fiscalJson(dir).documentos as Doc[]).find((d) => d.origem.tipo === 'venda' && d.origem.numero === numero);

test('correções do teste geral: PDV, devolução, rejeição, nota sem resposta e arquivo danificado', async () => {
  test.setTimeout(300_000);
  const dir = novaPasta('correcoes');
  let { app, page, erros } = await abrir(dir, PORTA, { CELLTECH_FISCAL_TIMEOUT_MS: '600', CELLTECH_FISCAL_VARREDURA_MS: '1500' });
  await preencherOnboarding(page, { nome: 'Cell Correções' });
  await prepararEmpresa(page, { nfe: true });
  // dados legais da loja preenchidos a partir da empresa fiscal (saem nos documentos impressos)
  await expect.poll(async () => (await banco(page, dir)).settings.loja.cnpj).toMatch(/11\.?222\.?333\/?0001-?81/);

  // mudar a alíquota do ISS desfaz a confirmação do contador; o que falta aparece no topo
  const confirmou = page.getByRole('switch', { name: 'O contador confirmou estes dados' });
  await page.locator('[data-servico-aliquota]').fill('3');
  await expect(confirmou).toHaveAttribute('aria-checked', 'false');
  await page.locator('[data-servico-salvar]').click();
  await expect(page.locator('[data-prontidao="servico"]')).toHaveAttribute('data-ok', 'false');
  await page.locator('[data-tab="situacao"]').click();
  await expect(page.locator('details [data-prontidao="servico"]')).toHaveCount(0); // pendente: no topo de "O que falta"
  await page.locator('[data-resolver="servico"]').click(); // leva de volta à tributação
  await confirmou.click();
  await page.locator('[data-servico-salvar]').click();
  await expect(page.locator('[data-prontidao="servico"]')).toHaveAttribute('data-ok', 'true');
  await page.locator('[data-tab="situacao"]').click();
  await expect(page.locator('details [data-prontidao="servico"]')).toHaveCount(1); // pronto: vai para a lista recolhida

  // outra empresa: a busca na Receita roda sozinha e mostra o motivo real quando não acha o CNPJ
  await page.getByRole('button', { name: 'Outra empresa' }).click();
  await page.getByPlaceholder('CNPJ da outra empresa').fill('45723174000110');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.locator('[data-toast]').filter({ hasText: 'CNPJ não encontrado na base pública' })).toBeVisible();
  const empresas = page.getByLabel('Empresa');
  await expect(empresas.locator('option')).toHaveCount(2);
  await expect(empresas.locator('option').nth(1)).toHaveText('45.723.174/0001-10');
  await empresas.selectOption({ index: 0 });
  await page.locator('[data-tab="empresa"]').click();
  await expect(page.locator('[data-fiscal-ie]')).toHaveValue('123456789');

  await novoProduto(page, { nome: 'Capa Fiscal', sku: 'CAPAF', ncm: '39269090', preco: 50, estoque: 20 });
  await novoProduto(page, { nome: 'Cabo Ruim', sku: 'RUIMF', ncm: '00000000', preco: 30, estoque: 10 });
  await novoProduto(page, { nome: 'Fone Demorado', sku: 'DEMORA', ncm: '85183000', preco: 100, estoque: 10 });

  // PDV: Pix + dinheiro confirmados direto (sem "Adicionar forma" na última) e NFC-e na janela de venda concluída
  const v1 = await venderPDV(page, ['CAPAF', 'CAPAF'], { misto: 30 });
  await v1.ok.locator('[data-nota-emitir="nfce"]').click();
  await expect(v1.ok.locator('[data-nota-doc="autorizado"]')).toBeVisible({ timeout: 20000 });
  const nfce = (await requisicoes(PORTA)).filter((r) => r.caminho === '/v2/nfce' && r.metodo === 'POST').pop()!.corpo;
  expect(nfce.formas_pagamento.map((p: { forma_pagamento: string; valor_pagamento: number }) => [p.forma_pagamento, p.valor_pagamento])).toEqual([['17', 30], ['01', 70]]);
  await page.keyboard.press('Escape');

  // rejeitada: fica só o caminho "Corrigir e reenviar" (sem um segundo botão de emitir a mesma nota)
  const v2 = await venderPDV(page, ['RUIMF']);
  await page.keyboard.press('Escape');
  let m = await abrirVenda(page, v2.numero);
  await m.locator('[data-nota-emitir="nfce"]').click();
  await expect(m.locator('[data-nota-doc="rejeitado"]')).toBeVisible({ timeout: 20000 });
  await expect(m.locator('[data-nota-reenviar]')).toBeVisible();
  await expect(m.locator('[data-nota-emitir="nfce"]')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // NF-e para empresa e devolução parcial: a nota de devolução aparece junto da venda
  await ir(page, '/clientes');
  await page.getByRole('button', { name: 'Novo cliente' }).click();
  const cm = page.getByRole('dialog', { name: 'Novo cliente' });
  await cm.locator('label:has-text("Nome completo") input').fill('Empresa Cliente Ltda');
  await cm.locator('label:has-text("CPF / CNPJ") input').fill('45723174000110');
  await cm.locator('label:has-text("Celular") input').fill('71999998888');
  await cm.locator('[data-cliente-fiscal] summary').click();
  await cm.locator('[data-endereco-cep]').fill('40060001');
  await cm.getByRole('button', { name: 'Buscar CEP' }).click();
  await expect(cm.locator('[data-endereco-cidade]')).not.toHaveValue('');
  await cm.locator('[data-endereco-numero]').fill('200');
  await cm.getByRole('button', { name: 'Salvar cliente' }).click();
  await expect(cm).toHaveCount(0);
  const v3 = await venderPDV(page, ['CAPAF', 'CAPAF', 'CAPAF'], { cliente: 'Empresa Cliente Ltda' });
  await page.keyboard.press('Escape');
  m = await abrirVenda(page, v3.numero);
  await m.locator('[data-nota-emitir="nfe"]').click();
  await expect(m.locator('[data-nota-doc="autorizado"]')).toBeVisible({ timeout: 20000 });
  await m.locator('[data-nota-devolucao]').click();
  const dv = page.getByRole('dialog', { name: /Devolução/ });
  await dv.locator('input[type="number"]').first().fill('1');
  await dv.locator('[data-devolucao-emitir]').click();
  await expect(m.locator('[data-nota-doc]')).toHaveCount(2, { timeout: 20000 });
  await expect(m).toContainText('Nota de devolução.');
  await page.keyboard.press('Escape');

  // tela Notas fiscais em modo de teste: os números dizem que são de teste
  await ir(page, '/notas-fiscais');
  await expect(page.locator('[data-stat="Autorizadas no mês (teste)"]')).toHaveText('3');
  await expect(page.locator('[data-stat="Com problema"]')).toHaveText('1');

  // app fechado no meio do envio: ao abrir de novo, a nota é consultada sozinha (sem segundo envio)
  await fetch(`http://127.0.0.1:${PORTA}/__atraso?ms=4000`);
  const v4 = await venderPDV(page, ['DEMORA']);
  await v4.ok.locator('[data-nota-emitir="nfce"]').click();
  const enviosDemora = async () => (await requisicoes(PORTA)).filter((r) => r.metodo === 'POST' && (r.corpo?.items || []).some((i: { codigo_produto: string }) => i.codigo_produto === 'DEMORA'));
  await expect.poll(async () => (await enviosDemora()).length).toBe(1); // o emissor recebeu; a resposta ainda não voltou
  await app.close();
  await fetch(`http://127.0.0.1:${PORTA}/__atraso?ms=0`);
  expect(['processando', 'verificando']).toContain(docDaVenda(dir, v4.numero)!.status);
  ({ app, page, erros } = await abrir(dir, PORTA, { CELLTECH_FISCAL_VARREDURA_MS: '1500' }));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await login(page);
  await expect.poll(() => docDaVenda(dir, v4.numero)!.status, { timeout: 20000 }).toBe('autorizado');
  expect(await enviosDemora()).toHaveLength(1);
  expect(erros).toEqual([]);
  await app.close();

  // arquivo das notas danificado: a tela explica e restaura a cópia automática do dia
  fs.writeFileSync(path.join(dir, 'dados', 'fiscal.json'), '{ danificado');
  ({ app, page, erros } = await abrir(dir, PORTA));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await login(page);
  await ir(page, '/notas-fiscais');
  await expect(page.locator('[data-fiscal-erro]')).toBeVisible();
  await page.locator('[data-restaurar-copia]').click();
  await expect(page.locator('[data-tabela-notas] tbody tr').first()).toBeVisible({ timeout: 15000 });
  expect(fs.readdirSync(path.join(dir, 'dados')).some((f) => f.includes('corromp') || f.includes('danific'))).toBe(true);
  expect(erros).toEqual([]);
  await app.close();
});
