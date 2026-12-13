import { _electron as electron, test, expect, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { preencherOnboarding, ir, auditarContraste } from '../e2e/helpers';

/**
 * Notas fiscais no aplicativo desktop, de ponta a ponta, contra o emissor SIMULADO (imita a API da Focus NFe):
 * cadastro guiado pelo CNPJ, token no cofre, prontidão, perfis confirmados, nota de teste, emissão pela OS,
 * reimpressão sem nova emissão, bloqueio de duplicidade, pendências explicadas e histórico.
 */

const raiz = path.resolve(__dirname, '..', '..');
const PORTA = 4611;
const base = `http://127.0.0.1:${PORTA}`;
let mock: ChildProcess;

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  // o simulador roda em processo separado (tests/mock/focus-server.mjs)
  mock = spawn(process.execPath, [path.join(raiz, 'tests', 'mock', 'focus-server.mjs')], { env: { ...process.env, FOCUS_MOCK_PORT: String(PORTA) }, stdio: 'ignore' });
  await expect.poll(async () => fetch(`${base}/__requisicoes`).then((r) => r.ok).catch(() => false)).toBe(true);
});
test.afterAll(() => {
  mock?.kill();
});

async function abrir(dir: string): Promise<{ app: ElectronApplication; page: Page; erros: string[] }> {
  const app = await electron.launch({
    args: [raiz, '--no-sandbox'],
    cwd: raiz,
    env: { ...process.env, CELLTECH_USER_DATA: dir, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true', CELLTECH_FOCUS_URL: base, CELLTECH_CONSULTA_URL: base, CELLTECH_FISCAL_ESPERA_MS: '50' },
  });
  const page = await app.firstWindow();
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await page.waitForLoadState('domcontentloaded');
  return { app, page, erros };
}

const posts = async () => ((await fetch(`${base}/__requisicoes`).then((r) => r.json())) as { metodo: string; caminho: string }[]).filter((r) => r.metodo === 'POST' && /^\/v2\/(nfe|nfce|nfse|nfsen)$/.test(r.caminho)).length;

test('notas fiscais: cadastro guiado, teste em homologação, emissão pela OS, reimpressão e duplicidade', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'celltech-fiscal-'));
  const { app, page, erros } = await abrir(dir);
  await preencherOnboarding(page, { nome: 'Cell Teste' });
  // contraste (WCAG AA) das telas fiscais, que só existem no app instalado
  const contraste: string[] = [];
  const auditar = async (nome: string) => {
    await page.waitForTimeout(450);
    for (const p of await auditarContraste(page)) contraste.push(`${nome} → ${p}`);
  };

  // 1. começa pelo CNPJ: os dados públicos são preenchidos sozinhos
  await ir(page, '/configuracoes?aba=fiscal');
  await page.locator('[data-fiscal-cnpj]').fill('11222333000181');
  await page.locator('[data-fiscal-comecar]').click();
  await expect(page.locator('[data-fiscal-painel]')).toBeVisible();
  // "O que falta" lista tudo; "Resolver" abre a parte do cadastro onde o item se resolve
  await expect(page.locator('[data-prontidao="cadastro"]')).toHaveAttribute('data-ok', 'true');
  await expect(page.locator('[data-prontidao="cred-homologacao"]')).toHaveAttribute('data-ok', 'false');
  await auditar('configuração fiscal (início)');
  await page.locator('[data-resolver="im"]').click();
  await expect(page.locator('[data-tab="empresa"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('label:has-text("Razão social") input')).toHaveValue('LOJA DE CELULARES TESTE LTDA');
  await expect(page.locator('[data-fiscal-ie]')).toHaveValue('123456789');
  await expect(page.locator('[data-fiscal-regime]')).toHaveValue('simples');
  await auditar('configuração fiscal (empresa)');

  // 2. inscrição municipal — o que foi digitado continua lá depois de olhar outra subaba (ainda sem salvar)
  await page.locator('[data-fiscal-im]').fill('987654');
  await page.locator('[data-tab="notas"]').click();
  await expect(page.getByRole('switch', { name: 'NF-e (nota de mercadoria)' })).toBeVisible();
  await page.locator('[data-tab="empresa"]').click();
  await expect(page.locator('[data-fiscal-im]')).toHaveValue('987654');
  await page.locator('[data-fiscal-salvar-empresa]').click();
  await expect(page.locator('[data-prontidao="im"]')).toHaveAttribute('data-ok', 'true');

  // 3. token errado é recusado com mensagem clara; o certo fica guardado no cofre e é conferido
  await page.locator('[data-tab="emissor"]').click();
  const tok = page.locator('[data-token="homologacao"]');
  await tok.locator('input').fill('tokenerradoxxxxxxxxxxxxx');
  await tok.getByRole('button', { name: 'Guardar' }).click();
  await page.locator('[data-testar-acesso="homologacao"]').click();
  await expect(page.locator('[data-toast="error"]').filter({ hasText: 'recusou o token' })).toBeVisible();
  await tok.locator('input').fill('tokenhomologacaoempresaA01');
  await tok.getByRole('button', { name: 'Guardar' }).click();
  await page.locator('[data-testar-acesso="homologacao"]').click();
  await expect(page.locator('[data-prontidao="cred-homologacao"]')).toHaveAttribute('data-ok', 'true');
  // o token não aparece em lugar nenhum: nem no banco fiscal, nem no banco da loja, nem na tela
  expect(fs.readFileSync(path.join(dir, 'dados', 'fiscal.json'), 'utf8')).not.toContain('tokenhomologacaoempresaA01');
  await page.waitForTimeout(700);
  expect(fs.readFileSync(path.join(dir, 'dados', 'celltech-db.json'), 'utf8')).not.toContain('tokenhomologacaoempresaA01');
  expect(await page.content()).not.toContain('tokenhomologacaoempresaA01');
  expect(await page.evaluate(() => (window as unknown as { celltech: { secrets: { get: (k: string) => Promise<string> } } }).celltech.secrets.get('token-homologacao'))).toBe('');

  // 4. certificado e CSC
  await page.locator('[data-certificado-enviado]').click();
  await expect(page.locator('[data-certificado="enviado"]')).toBeVisible();
  await page.getByRole('switch', { name: 'O CSC já está cadastrado no emissor' }).click();
  await expect(page.locator('[data-prontidao="csc"]')).toHaveAttribute('data-ok', 'true');

  // 5. tributação do serviço e perfil de venda confirmados pelo contador
  await page.locator('[data-tab="tributacao"]').click();
  await page.locator('[data-servico-item]').fill('14.01');
  await page.locator('[data-servico-codigo]').fill('140101');
  await page.locator('[data-servico-aliquota]').fill('5');
  await page.getByRole('switch', { name: 'O contador confirmou estes dados' }).click();
  await page.locator('[data-servico-salvar]').click();
  await expect(page.locator('[data-prontidao="servico"]')).toHaveAttribute('data-ok', 'true');
  await page.locator('[data-novo-perfil]').click();
  const ed = page.locator('[data-editor-perfil]');
  await ed.locator('[data-perfil-natureza]').fill('Venda de mercadoria');
  await ed.locator('[data-perfil-cfop]').fill('5102');
  await ed.locator('[data-perfil-icms]').fill('102');
  await ed.locator('[data-perfil-pis]').fill('49');
  await ed.locator('[data-perfil-cofins]').fill('49');
  await ed.locator('[data-perfil-confirmado]').check();
  await ed.getByLabel('Nome do contador').fill('Contadora Ana');
  await ed.locator('[data-perfil-salvar]').click();
  await expect(page.locator('[data-perfil="venda"]')).toContainText('confirmado por Contadora Ana');
  await expect(page.locator('[data-prontidao="perfis"]')).toHaveAttribute('data-ok', 'true');

  // 6. nota de teste de serviço (NFS-e) autorizada em homologação
  await page.locator('[data-tab="teste"]').click();
  await page.locator('[data-modelo-teste="nfse"]').click();
  await page.locator('[data-emitir-teste-botao]').click();
  await expect(page.locator('[data-resultado-teste]')).toContainText('Autorizada');
  await auditar('configuração fiscal (pronta para teste)');

  // 7. produção ainda bloqueada (falta token de produção e teste de NFC-e)
  await expect(page.locator('[data-prontidao="producao"]')).toHaveAttribute('data-ok', 'false');
  await expect(page.locator('[data-liberar-producao]')).toHaveCount(0);
  // a nota autorizada confirma o certificado
  await page.locator('[data-tab="emissor"]').click();
  await expect(page.locator('[data-certificado="confirmado"]')).toBeVisible();

  // 8. OS do dia a dia: NFS-e só da mão de obra; peças sem NCM geram pendência explicada
  const banco = JSON.parse(fs.readFileSync(path.join(dir, 'dados', 'celltech-db.json'), 'utf8'));
  const osComServico = banco.ordens.find((o: { itens: { tipo: string }[]; status: string }) => o.itens.some((i) => i.tipo === 'servico') && o.status !== 'cancelada');
  expect(osComServico).toBeTruthy();
  await ir(page, `/os/${osComServico.id}`);
  await page.locator('[data-secao="nota"]').click();
  const card = page.locator('[data-card-nota-os]');
  await expect(card).toBeVisible();
  const antes = await posts();
  await card.locator('[data-nota-emitir="nfse"]').click();
  await expect(card.locator('[data-nota-doc="autorizado"][data-nota-modelo="nfse"]')).toBeVisible();
  expect(await posts()).toBe(antes + 1);
  await auditar('OS com nota');
  // a mão de obra já está em nota: o botão some (não dá para cobrar duas vezes)
  await expect(card.locator('[data-nota-emitir="nfse"]')).toHaveCount(0);
  // reimprimir não emite de novo
  await card.locator('[data-nota-imprimir]').first().click();
  await card.locator('[data-nota-imprimir]').first().click();
  await page.waitForTimeout(400);
  expect(await posts()).toBe(antes + 1);
  // peças sem NCM: a tela explica o que falta (e quem resolve)
  const btnPecas = card.locator('[data-nota-emitir="pecas-nfce"]');
  if (await btnPecas.count()) {
    await btnPecas.click();
    await expect(page.locator('[data-pendencias]')).toContainText('NCM');
    await page.getByRole('button', { name: 'Entendi' }).click();
    expect(await posts()).toBe(antes + 1);
  }

  // 9. histórico na tela de notas, com eventos de impressão
  await ir(page, '/notas-fiscais');
  await expect(page.locator('[data-tabela-notas] tbody tr')).toHaveCount(2);
  await auditar('tela notas fiscais');
  await page.locator('[data-tabela-notas] tbody tr').first().click();
  await expect(page.getByRole('dialog')).toContainText('Impressão/visualização');
  await auditar('detalhe da nota');
  await expect(page.getByRole('dialog')).toContainText('Autorizada');

  // 10. arquivos guardados no computador (XML/PDF) e banco fiscal separado
  const fiscal = JSON.parse(fs.readFileSync(path.join(dir, 'dados', 'fiscal.json'), 'utf8'));
  expect(fiscal.documentos).toHaveLength(2);
  const docOS = fiscal.documentos.find((d: { origem: { id: string } }) => d.origem.id === osComServico.id);
  expect(fs.existsSync(docOS.arquivos.xml)).toBe(true);
  expect(docOS.ref).toMatch(/^[A-Za-z0-9]+$/);
  expect(fs.existsSync(path.join(dir, 'backups', 'fiscal'))).toBe(true);
  await page.keyboard.press('Escape');

  // 11. venda com NFC-e: produto sem NCM → pendência para o contador; corrige no cadastro → autorizada
  type ProdutoBanco = { id: string; sku: string; nome: string; categoria: string };
  const venda = banco.vendas
    .filter((v: { status: string; itens: { produtoId?: string }[] }) => v.status === 'concluida' && v.itens.every((i) => i.produtoId && banco.produtos.find((p: ProdutoBanco) => p.id === i.produtoId && p.categoria !== 'servico')))
    .sort((a: { itens: unknown[] }, b: { itens: unknown[] }) => a.itens.length - b.itens.length)[0];
  expect(venda).toBeTruthy();
  const prods: ProdutoBanco[] = [...new Set<string>(venda.itens.map((i: { produtoId: string }) => i.produtoId))].map((id) => banco.produtos.find((p: ProdutoBanco) => p.id === id));
  const abrirVenda = async () => {
    await ir(page, '/vendas?s=todas');
    await page.locator(`tr:has(td:text-is("${String(venda.numero).padStart(6, '0')}")) button[title="Detalhes"]`).click();
    return page.getByRole('dialog', { name: `Venda nº ${String(venda.numero).padStart(6, '0')}` });
  };
  let modal = await abrirVenda();
  const antesVenda = await posts();
  await modal.locator('[data-nota-emitir="nfce"]').click();
  await expect(page.locator('[data-pendencias]')).toContainText('NCM');
  await expect(page.locator('[data-pendencias]')).toContainText('contador');
  await auditar('pendências da nota');
  await page.getByRole('button', { name: 'Entendi' }).click();
  await page.keyboard.press('Escape');
  expect(await posts()).toBe(antesVenda);
  for (const prod of prods) {
    await ir(page, '/estoque');
    await page.getByPlaceholder(/Nome, SKU, código de barras/).fill(prod.sku);
    await page.locator('tbody tr').filter({ hasText: prod.sku }).getByTitle('Editar').click();
    const pm = page.getByRole('dialog', { name: 'Editar produto' });
    await pm.locator('[data-secao="fiscal"]').click();
    await pm.locator('[data-produto-ncm]').fill(prod.categoria === 'aparelho' ? '85171300' : '39269090');
    await pm.locator('[data-produto-origem]').selectOption('0');
    await pm.getByRole('button', { name: 'Salvar produto' }).click();
    await expect(pm).toHaveCount(0);
  }
  modal = await abrirVenda();
  await modal.locator('[data-nota-emitir="nfce"]').click();
  await expect(modal.locator('[data-nota-doc="autorizado"][data-nota-modelo="nfce"]')).toBeVisible();
  expect(await posts()).toBe(antesVenda + 1);
  await expect(modal.locator('[data-nota-emitir="nfce"]')).toHaveCount(0);
  // cancelamento dentro dos 30 minutos, com justificativa
  await modal.locator('[data-nota-cancelar]').click();
  await page.locator('[data-texto-motivo]').fill('Cliente desistiu da compra no balcão');
  await page.locator('[data-texto-confirmar]').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar nota' }).click();
  await expect(modal.locator('[data-nota-doc="cancelado"]')).toBeVisible();
  await auditar('venda com nota cancelada');
  // cancelada não conta: a venda pode ter nova nota se precisar
  await expect(modal.locator('[data-nota-emitir="nfce"]')).toBeVisible();
  await page.keyboard.press('Escape');

  // 12. compra de usado de pessoa física: termo + estoque uma vez + NF-e de entrada bloqueada sem NF-e ligada
  await ir(page, '/estoque');
  const estoqueAntes = JSON.parse(fs.readFileSync(path.join(dir, 'dados', 'celltech-db.json'), 'utf8')).produtos.length;
  await page.locator('[data-comprar-usado]').click();
  const cm = page.locator('[data-compra-usado]');
  await auditar('compra de usado');
  await cm.locator('[data-compra-nome]').fill('Maria Vendedora');
  await cm.locator('[data-compra-cpf]').fill('52998224725');
  await cm.locator('[data-compra-modelo]').fill('iPhone 12');
  await page.getByRole('button', { name: /Registrar compra/ }).click();
  await expect(page.locator('[data-toast="error"]').filter({ hasText: 'valor pago' })).toBeVisible();
  await cm.locator('label:has-text("Valor pago") input').fill('1500');
  await cm.locator('[data-compra-declara]').check();
  await page.getByRole('button', { name: /Registrar compra/ }).click();
  await expect(page.getByRole('dialog', { name: /Compra nº .* registrada/ })).toBeVisible();
  await page.waitForTimeout(800);
  const depois = JSON.parse(fs.readFileSync(path.join(dir, 'dados', 'celltech-db.json'), 'utf8'));
  expect(depois.produtos.length).toBe(estoqueAntes + 1);
  expect(depois.compras).toHaveLength(1);
  expect(depois.lancamentos.some((l: { categoria: string; valor: number }) => l.categoria === 'Compra de aparelhos' && l.valor === 1500)).toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  expect(contraste).toEqual([]);
  expect(erros).toEqual([]);
  await app.close();
});
