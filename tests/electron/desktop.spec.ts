import { _electron as electron, test, expect, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { preencherOnboarding, configurarIA, configurarTranscricao, falar, ir, login, MOCK } from '../e2e/helpers';

/**
 * Testes do aplicativo desktop (Electron): banco em arquivo, backup automático,
 * gravação ao fechar, cofre de chaves, proxy de IA, impressão em PDF,
 * biblioteca de firmwares e integração com o sistema.
 *
 * No Linux sem tela, rode com: xvfb-run -a npx playwright test --project=desktop
 */

const raiz = path.resolve(__dirname, '..', '..');

async function abrir(dir: string, envExtra: Record<string, string> = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: [raiz, '--no-sandbox'],
    cwd: raiz,
    env: { ...process.env, CELLTECH_USER_DATA: dir, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true', ...envExtra },
  });
  const page = await app.firstWindow();
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  (page as Page & { __erros?: string[] }).__erros = erros;
  await page.waitForLoadState('domcontentloaded');
  return { app, page };
}

const novaPasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'celltech-desktop-'));
const lerBanco = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'dados', 'celltech-db.json'), 'utf8'));

test.describe.configure({ mode: 'serial' });

test('banco em arquivo, backup diário e gravação imediata ao fechar a janela', async () => {
  const dir = novaPasta();
  let { app, page } = await abrir(dir);
  expect(await page.evaluate(() => !!(window as unknown as { celltech?: { isDesktop: boolean } }).celltech?.isDesktop)).toBe(true);
  await preencherOnboarding(page, { nome: 'Loja Desktop' });
  await expect.poll(() => fs.existsSync(path.join(dir, 'dados', 'celltech-db.json'))).toBe(true);
  await expect.poll(() => lerBanco(dir).settings?.loja?.nome).toBe('Loja Desktop');
  expect(lerBanco(dir).clientes.length).toBeGreaterThan(5);
  // backup automático do dia
  const hoje = new Date().toISOString().slice(0, 10);
  expect(fs.existsSync(path.join(dir, 'backups', `backup-${hoje}.json`))).toBe(true);
  // cadastra e fecha imediatamente (antes do salvamento automático): a gravação síncrona garante os dados
  await ir(page, '/clientes');
  await page.getByRole('button', { name: 'Novo cliente' }).click();
  const m = page.getByRole('dialog', { name: 'Novo cliente' });
  await m.locator('label:has-text("Nome completo") input').fill('Cliente Desktop Fechamento');
  await m.getByRole('button', { name: 'Salvar cliente' }).click();
  await app.close();
  expect(lerBanco(dir).clientes.some((c: { nome: string }) => c.nome === 'Cliente Desktop Fechamento')).toBe(true);
  // reabre: vai direto para o login, com os dados preservados
  ({ app, page } = await abrir(dir));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await login(page);
  await ir(page, '/clientes');
  await page.getByPlaceholder(/Buscar por nome, telefone/).fill('Desktop Fechamento');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  expect((page as Page & { __erros?: string[] }).__erros).toEqual([]);
  await app.close();
});

test('IA pelo proxy do processo principal e chave guardada no cofre (fora do banco)', async () => {
  const dir = novaPasta();
  const { app, page } = await abrir(dir);
  await preencherOnboarding(page);
  await configurarIA(page, { protocolo: 'anthropic' }); // chave aceita pelo servidor simulado: "chave-teste"
  await page.getByTestId('testar-ia').click();
  await expect(page.getByTestId('resultado-teste')).toHaveAttribute('data-ok', 'true');
  // conversa com ferramenta passando pelo proxy com streaming
  await ir(page, '/os');
  await page.keyboard.press('Control+j');
  const input = page.getByTestId('assistente-input');
  await input.fill('Quais ordens estão atrasadas? (desktop)');
  await input.press('Enter');
  const painel = page.getByTestId('painel-assistente');
  await expect(painel.locator('[data-ferramenta="buscar_ordens_servico"]')).toHaveAttribute('data-status', 'ok');
  await expect(painel.locator('[data-msg="assistente"]').last()).toContainText('ordens de serviço');
  const reqs = (await (await fetch(`${MOCK}/requests`)).json()) as { path: string; headers?: Record<string, string>; body: { messages?: unknown } }[];
  expect(reqs.some((r) => r.path.endsWith('/v1/messages') && JSON.stringify(r.body?.messages || '').includes('(desktop)'))).toBe(true);
  // a chave fica no cofre, nunca no banco nem nos backups
  await page.waitForTimeout(800);
  const cofre = fs.readFileSync(path.join(dir, 'dados', 'segredos.json'), 'utf8');
  expect(cofre).not.toContain('chave-teste');
  expect(await page.evaluate(() => (window as unknown as { celltech: { secrets: { get: (k: string) => Promise<string> } } }).celltech.secrets.get('ia:custom'))).toBe('chave-teste');
  expect(fs.readFileSync(path.join(dir, 'dados', 'celltech-db.json'), 'utf8')).not.toContain('chave-teste');
  for (const f of fs.readdirSync(path.join(dir, 'backups'))) expect(fs.readFileSync(path.join(dir, 'backups', f), 'utf8')).not.toContain('chave-teste');
  // o proxy só aceita http(s)
  const r = await page.evaluate(() => (window as unknown as { celltech: { ai: { fetch: (q: unknown) => Promise<{ error?: string }> } } }).celltech.ai.fetch({ id: 'x', url: 'file:///etc/passwd' }));
  expect(r.error).toBe('Protocolo não permitido');
  await app.close();
});

test('impressão: lista impressoras do sistema e salva PDF com a logo da loja', async () => {
  const dir = novaPasta();
  const { app, page } = await abrir(dir);
  await preencherOnboarding(page, { nome: 'Loja PDF' });
  const lista = await page.evaluate(() => (window as unknown as { celltech: { printers: { list: () => Promise<unknown[]> } } }).celltech.printers.list());
  expect(Array.isArray(lista)).toBe(true);
  const destino = path.join(dir, 'os-teste.pdf');
  // simula a janela "Salvar como" e não abre o leitor de PDF
  await app.evaluate(({ dialog, shell }, arquivo) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: arquivo })) as typeof dialog.showSaveDialog;
    shell.openPath = (async () => '') as typeof shell.openPath;
  }, destino);
  await ir(page, '/os');
  await page.locator('tbody tr').first().getByTitle('Imprimir OS').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar PDF' }).click();
  await expect.poll(() => fs.existsSync(destino), { timeout: 20_000 }).toBe(true);
  const pdf = fs.readFileSync(destino);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(5000);
  await app.close();
});

test('firmwares: biblioteca local e exclusão restrita à pasta', async () => {
  const dir = novaPasta();
  const { app, page } = await abrir(dir);
  await preencherOnboarding(page);
  const pasta = path.join(dir, 'firmwares');
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'iPhone14,5_18.0_22A3354_Restore.ipsw'), 'x'.repeat(2048));
  // pasta vizinha com o mesmo prefixo e o banco de dados não podem ser apagados
  fs.mkdirSync(path.join(dir, 'firmwares-old'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'firmwares-old', 'a.ipsw'), 'x');
  type FW = { firmware: { local: () => Promise<{ nome: string; identifier?: string; version?: string }[]>; remove: (f: string) => Promise<void> } };
  const local = await page.evaluate(() => (window as unknown as { celltech: FW }).celltech.firmware.local());
  expect(local).toEqual([expect.objectContaining({ nome: 'iPhone14,5_18.0_22A3354_Restore.ipsw', identifier: 'iPhone14,5', version: '18.0' })]);
  for (const alvo of [path.join(dir, 'dados', 'celltech-db.json'), path.join(pasta, '..', 'dados', 'celltech-db.json'), path.join(dir, 'firmwares-old', 'a.ipsw')]) {
    const erro = await page.evaluate((f) => (window as unknown as { celltech: FW }).celltech.firmware.remove(f).then(() => '', (e: Error) => e.message), alvo);
    expect(erro, alvo).toContain('fora da biblioteca');
  }
  expect(fs.existsSync(path.join(dir, 'dados', 'celltech-db.json'))).toBe(true);
  expect(fs.existsSync(path.join(dir, 'firmwares-old', 'a.ipsw'))).toBe(true);
  // a tela lista o arquivo e permite excluir
  await ir(page, '/aparelhos?aba=firmwares');
  await expect(page.getByText('iOS 18.0 (22A3354)')).toBeVisible();
  await expect(page.getByText('iPhone 13', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Excluir iPhone14,5_18.0_22A3354_Restore.ipsw' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click();
  await expect(page.getByText('Nenhum firmware baixado.')).toBeVisible();
  expect(fs.readdirSync(pasta)).toEqual([]);
  await app.close();
});

test('aparelhos e integrações: ferramentas, links externos e dados do app', async () => {
  const dir = novaPasta();
  const { app, page } = await abrir(dir);
  await preencherOnboarding(page);
  type API = { celltech: { devices: { toolsStatus: () => Promise<Record<string, unknown>>; list: () => Promise<unknown[]> }; app: { info: () => Promise<{ userData: string; version: string }> } } };
  const status = await page.evaluate(() => (window as unknown as API).celltech.devices.toolsStatus());
  expect(Object.keys(status).sort()).toEqual(['adb', 'fastboot', 'idevice', 'irecovery', 'restore']);
  expect(Array.isArray(await page.evaluate(() => (window as unknown as API).celltech.devices.list()))).toBe(true);
  const info = await page.evaluate(() => (window as unknown as API).celltech.app.info());
  expect(path.resolve(info.userData)).toBe(path.resolve(dir));
  expect(info.version).toMatch(/^\d+\.\d+\.\d+/);
  // no desktop a tela de aparelhos não mostra o aviso do modo web
  await ir(page, '/aparelhos');
  await expect(page.getByText('Recurso do aplicativo desktop.')).toHaveCount(0);
  // links do WhatsApp vão para o navegador do sistema (e não abrem janelas dentro do app)
  await app.evaluate(({ shell }) => {
    (globalThis as unknown as { __links: string[] }).__links = [];
    shell.openExternal = (async (u: string) => {
      (globalThis as unknown as { __links: string[] }).__links.push(u);
    }) as typeof shell.openExternal;
  });
  await ir(page, '/os');
  await page.locator('tbody tr').first().getByTitle('WhatsApp').click();
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { __links: string[] }).__links.length)).toBeGreaterThan(0);
  const links = await app.evaluate(() => (globalThis as unknown as { __links: string[] }).__links);
  expect(links[0]).toMatch(/^https:\/\/wa\.me\//);
  expect(app.windows()).toHaveLength(1);
  await app.close();
});

test('dispositivos: aviso ao conectar impressora sem driver, iPhone em DFU e nova impressora do sistema', async () => {
  const dir = novaPasta();
  const usb = path.join(dir, 'usb.json');
  const imps = path.join(dir, 'impressoras.json');
  fs.writeFileSync(usb, '[]');
  fs.writeFileSync(imps, JSON.stringify(['Microsoft Print to PDF']));
  const { app, page } = await abrir(dir, { CELLTECH_DISPOSITIVOS_SIMULADOS: usb, CELLTECH_IMPRESSORAS_SIMULADAS: imps });
  await preencherOnboarding(page, { nome: 'Loja USB' });
  // primeira leitura: o que já estava conectado não gera aviso
  await page.evaluate(() => (window as unknown as { celltech: { dispositivos: { iniciar: () => Promise<unknown> } } }).celltech.dispositivos.iniciar());
  await expect(page.locator('[data-aviso-dispositivo]')).toHaveCount(0);

  // impressora térmica sem driver
  fs.writeFileSync(usb, JSON.stringify([{ id: 'USB\\VID_04B8&PID_0202\\1', vid: '04b8', pid: '0202', nome: 'EPSON TM-T20', classe: 'Printer', driverOk: false }]));
  const avisoImp = page.locator('[data-aviso-dispositivo="impressora"]');
  await expect(avisoImp).toBeVisible({ timeout: 10_000 });
  await expect(avisoImp).toContainText('Driver não instalado');
  await expect(avisoImp.getByRole('button', { name: /Baixar driver oficial Epson TM-T20/ })).toBeVisible();
  await expect(avisoImp).toContainText('cupom / OS'); // modelo reconhecido: para que serve
  await avisoImp.getByRole('button', { name: 'Procurar no Windows' }).click();
  await expect(page.getByText('O Windows procurou e instalou os drivers disponíveis.')).toBeVisible();

  // driver instalado: o aviso passa a mostrar "Driver instalado"
  fs.writeFileSync(usb, JSON.stringify([{ id: 'USB\\VID_04B8&PID_0202\\1', vid: '04b8', pid: '0202', nome: 'EPSON TM-T20', classe: 'Printer', driverOk: true }]));
  await expect(avisoImp).toContainText('Driver instalado', { timeout: 10_000 });
  await avisoImp.getByRole('button', { name: 'Fechar aviso' }).click();
  await expect(avisoImp).toHaveCount(0);

  // nova impressora no sistema → usar para etiquetas
  fs.writeFileSync(imps, JSON.stringify(['Microsoft Print to PDF', 'ZDesigner GC420t']));
  const avisoSis = page.locator('[data-aviso-dispositivo="impressora-sistema"]');
  await expect(avisoSis).toContainText('ZDesigner GC420t', { timeout: 10_000 });
  // a etiqueta ainda não tinha impressora: ligada sozinha (dá para trocar pelos botões)
  await expect(avisoSis.locator('[data-configurada-auto]')).toContainText('Etiquetas');
  await avisoSis.getByRole('button', { name: 'Etiqueta' }).click();
  await expect(avisoSis).toHaveCount(0);
  await expect
    .poll(() => {
      try {
        return (lerBanco(dir).impressoras as { deviceName?: string; documentos: string[]; ativa: boolean }[]).some((i) => i.ativa && i.documentos.includes('etiqueta') && i.deviceName === 'ZDesigner GC420t');
      } catch {
        return false;
      }
    }, { timeout: 10_000 })
    .toBe(true);

  // iPhone em modo DFU → atalho para restaurar
  fs.writeFileSync(usb, JSON.stringify([{ id: 'USB\\VID_05AC&PID_1227\\2', vid: '05ac', pid: '1227', nome: 'Apple Mobile Device (DFU Mode)', driverOk: true }]));
  const avisoIphone = page.locator('[data-aviso-dispositivo="iphone"]');
  await expect(avisoIphone).toContainText('iPhone em modo DFU', { timeout: 10_000 });
  await avisoIphone.getByRole('button', { name: 'Restaurar' }).click();
  await expect(page).toHaveURL(/aparelhos\?aba=restaurar/);

  // Configurações › Dispositivos e drivers lista o que está conectado
  await ir(page, '/configuracoes?aba=dispositivos');
  await expect(page.locator('[data-lista-dispositivos] [data-dispositivo="iphone"]')).toContainText('iPhone em modo DFU');
  await expect(page.getByText('Nenhum driver incluído neste instalador')).toBeVisible();
  expect((page as Page & { __erros?: string[] }).__erros).toEqual([]);
  await app.close();
});

/** GitHub simulado: busca, criação, leitura, reabertura e comentários de issues. */
async function githubSimulado() {
  const issues: { number: number; title: string; body: string; labels: string[]; state: string; comments: string[] }[] = [];
  const arquivos = new Map<string, { sha: string; conteudo: string }>();
  const auth: string[] = [];
  const server = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => (corpo += c));
    req.on('end', () => {
      auth.push(String(req.headers.authorization));
      const url = new URL(req.url || '/', 'http://x');
      const json = (st: number, d: unknown) => {
        res.writeHead(st, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(d));
      };
      const b = corpo ? JSON.parse(corpo) : {};
      if (req.method === 'GET' && url.pathname === '/search/issues') {
        const codigo = /"(CT-[0-9a-f]{8})"/.exec(url.searchParams.get('q') || '')?.[1] || '###';
        return json(200, { items: issues.filter((i) => i.title.includes(codigo)).map((i) => ({ number: i.number, state: i.state })) });
      }
      const c = /^\/repos\/dono\/repo\/contents\/(.+)$/.exec(url.pathname);
      if (c) {
        const caminho = decodeURIComponent(c[1]);
        const atual = arquivos.get(caminho);
        if (req.method === 'GET') return atual ? json(200, { sha: atual.sha }) : json(404, { message: 'Not Found' });
        if (atual && b.sha !== atual.sha) return json(422, { message: '"sha" wasn\'t supplied.' });
        const sha = `sha${arquivos.size}-${Date.now()}`;
        arquivos.set(caminho, { sha, conteudo: Buffer.from(b.content, 'base64').toString('utf8') });
        return json(atual ? 200 : 201, { content: { sha } });
      }
      const m = /^\/repos\/dono\/repo\/issues(?:\/(\d+))?(\/comments)?$/.exec(url.pathname);
      if (!m) return json(404, { message: 'Not Found' });
      const issue = m[1] ? issues.find((i) => i.number === Number(m[1])) : undefined;
      if (req.method === 'POST' && !m[1]) {
        const nova = { number: issues.length + 1, title: b.title, body: b.body, labels: b.labels || [], state: 'open', comments: [] };
        issues.push(nova);
        return json(201, { number: nova.number });
      }
      if (!issue) return json(404, { message: 'Not Found' });
      if (req.method === 'POST' && m[2]) {
        issue.comments.push(b.body);
        return json(201, { id: issue.comments.length });
      }
      if (req.method === 'PATCH') {
        issue.state = b.state || issue.state;
        return json(200, issue);
      }
      return json(200, issue);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const porta = (server.address() as { port: number }).port;
  return { issues, arquivos, auth, api: `http://127.0.0.1:${porta}`, fechar: () => server.close() };
}

test('relatórios de erro: captura, limpa dados pessoais, agrupa entre computadores e envia ao GitHub', async () => {
  const gh = await githubSimulado();
  const env = { CELLTECH_RELATORIOS_TOKEN: 'tok-teste', CELLTECH_RELATORIOS_REPO: 'dono/repo', CELLTECH_RELATORIOS_API: gh.api };
  const disparar = (page: Page, n: number) =>
    page.evaluate((n) => setTimeout(() => { throw new Error(`Falha de teste ao salvar OS ${n} do cliente ana.souza@gmail.com`); }), n);

  // computador 1: erro na tela → fila → "Enviar agora" cria a issue
  const dir1 = novaPasta();
  const a = await abrir(dir1, env);
  await preencherOnboarding(a.page, { nome: 'Loja A' });
  await disparar(a.page, 101);
  await ir(a.page, '/configuracoes?aba=relatorios');
  await expect(a.page.locator('[data-envio-relatorios="ativo"]')).toBeVisible();
  const item = a.page.locator('[data-lista-relatorios] [data-relatorio="erro"]').first();
  await expect(item).toContainText('Falha de teste ao salvar OS');
  await expect(item).toContainText('Na fila');
  await a.page.locator('[data-enviar-relatorios]').click();
  await expect(a.page.getByText('1 relatório(s) enviado(s) ao desenvolvedor.')).toBeVisible();
  await expect(item).toContainText('Enviado');
  expect(gh.issues).toHaveLength(1);
  const issue = gh.issues[0];
  expect(issue.title).toMatch(/^\[Erro automático\] Falha de teste ao salvar OS 101 do cliente <email> \(CT-[0-9a-f]{8}\)$/);
  expect(issue.labels).toEqual(['erro-automatico']);
  expect(issue.body).toContain('Interface (tela do app)');
  expect(issue.body).toContain('| Tela | `/` |');
  expect(issue.body).not.toContain('ana.souza');
  expect(gh.auth.every((h) => h === 'Bearer tok-teste')).toBe(true);
  // log local também sem dados pessoais
  const logs = fs.readdirSync(path.join(dir1, 'logs'));
  expect(logs.some((n) => /^erros-\d{4}-\d{2}\.log$/.test(n))).toBe(true);
  expect(fs.readFileSync(path.join(dir1, 'logs', logs[0]), 'utf8')).not.toContain('ana.souza');
  // o token nunca vai para o banco
  expect(fs.readFileSync(path.join(dir1, 'dados', 'celltech-db.json'), 'utf8')).not.toContain('tok-teste');

  // relato pelo botão "Relatar problema" é enviado na hora
  await ir(a.page, '/ajuda');
  await a.page.locator('[data-relatar-problema]').click();
  await a.page.locator('[data-relato-titulo]').fill('Botão de imprimir etiqueta não responde');
  await a.page.locator('[data-relato-descricao]').fill('Cliquei e nada aconteceu. Cliente 11 98888-7777 esperando.');
  await a.page.getByRole('radio', { name: 'Impede de trabalhar' }).click();
  await a.page.locator('[data-enviar-relato]').click();
  await expect(a.page.getByText(/Problema registrado \(CT-[0-9a-f]{8}\)/)).toBeVisible();
  await expect.poll(() => gh.issues.length, { timeout: 10_000 }).toBe(2);
  const relato = gh.issues[1];
  expect(relato.title).toMatch(/^\[Relato\] Botão de imprimir etiqueta não responde \(CT-/);
  expect(relato.labels).toEqual(['relato']);
  expect(relato.body).toContain('| Gravidade | alta |');
  expect(relato.body).toContain('<telefone>');
  expect(relato.body).not.toContain('98888');
  await a.app.close();

  // computador 2: o mesmo erro (outro número de OS) entra como comentário na mesma issue
  gh.issues[0].state = 'closed'; // já tinha sido corrigida → reabre
  const b = await abrir(novaPasta(), env);
  await preencherOnboarding(b.page, { nome: 'Loja B' });
  await disparar(b.page, 202);
  await ir(b.page, '/configuracoes?aba=relatorios');
  await b.page.locator('[data-enviar-relatorios]').click();
  await expect(b.page.getByText('1 relatório(s) enviado(s) ao desenvolvedor.')).toBeVisible();
  expect(gh.issues).toHaveLength(2);
  expect(gh.issues[0].state).toBe('open');
  expect(gh.issues[0].comments).toHaveLength(1);
  expect(gh.issues[0].comments[0]).toContain('Voltou a ocorrer');
  expect((b.page as Page & { __erros?: string[] }).__erros?.filter((e) => !e.includes('Falha de teste'))).toEqual([]);
  await b.app.close();
  gh.fechar();
});

test('diagnóstico automático: envia ambiente, configuração e atividade sem dados de clientes; detecta fechamento inesperado', async () => {
  const gh = await githubSimulado();
  const env = { CELLTECH_RELATORIOS_TOKEN: 'tok-teste', CELLTECH_RELATORIOS_REPO: 'dono/repo', CELLTECH_RELATORIOS_API: gh.api, CELLTECH_DIAGNOSTICO_ATRASO_MS: '600000' };
  const dir = novaPasta();
  const a = await abrir(dir, env);
  await preencherOnboarding(a.page, { nome: 'Loja Diagnóstico' });
  await ir(a.page, '/os');
  await ir(a.page, '/configuracoes?aba=atualizacoes');
  const instalacao = (await a.page.locator('[data-diagnostico] b').first().textContent())!.trim();
  expect(instalacao).toMatch(/^[0-9a-f]{8}$/);
  await a.page.locator('[data-enviar-diagnostico]').click();
  await expect(a.page.getByText(/Diagnóstico enviado \(2 arquivo\(s\)\)/)).toBeVisible();

  const sobre = JSON.parse(gh.arquivos.get(`instalacoes/${instalacao}/sobre.json`)!.conteudo);
  expect(sobre.app.versao).toMatch(/^\d+\.\d+\.\d+$/);
  expect(sobre.sistema.nucleos).toBeGreaterThan(0);
  expect(sobre.sistema.memoriaTotalMB).toBeGreaterThan(0);
  expect(sobre.appConfig.loja.nome).toBe('Loja Diagnóstico');
  expect(sobre.appConfig.registros.clientes).toBeGreaterThan(0);
  expect(sobre.appConfig.impressoras.map((i: { tipo: string }) => i.tipo)).toEqual(expect.arrayContaining(['etiqueta', 'termica80', 'a4']));
  const tudo = [...gh.arquivos.values()].map((x) => x.conteudo).join('\n');
  // nenhum dado de cliente (a demonstração tem "Ana Beatriz Lima") nem o token
  expect(tudo).not.toContain('Ana Beatriz');
  expect(tudo).not.toContain('tok-teste');
  const atividade = [...gh.arquivos.entries()].find(([k]) => k.endsWith('-atividade.jsonl'))!;
  expect(atividade[0]).toMatch(new RegExp(`^instalacoes/${instalacao}/\\d{4}-\\d{2}-\\d{2}/\\d{6}-atividade\\.jsonl$`));
  const linhas = atividade[1].conteudo.trim().split('\n').map((l) => JSON.parse(l));
  expect(linhas.some((l) => l.cat === 'app' && l.msg === 'App iniciado')).toBe(true);
  expect(linhas.some((l) => l.cat === 'tela:navegacao' && l.msg === '/os')).toBe(true);

  // segundo envio: sobre.json atualizado no lugar (com sha) e só as linhas novas da atividade
  await ir(a.page, '/estoque');
  await ir(a.page, '/configuracoes?aba=atualizacoes');
  await a.page.locator('[data-enviar-diagnostico]').click();
  await expect(a.page.getByText(/Diagnóstico enviado/).last()).toBeVisible();
  await expect.poll(() => [...gh.arquivos.keys()].filter((k) => k.endsWith('-atividade.jsonl')).length).toBeGreaterThanOrEqual(1);
  const lotes = [...gh.arquivos.entries()].filter(([k]) => k.endsWith('-atividade.jsonl')).map(([, v]) => v.conteudo);
  const todasLinhas = lotes.join('').trim().split('\n');
  expect(new Set(todasLinhas).size).toBe(todasLinhas.length); // nada repetido entre os lotes

  // fechamento inesperado (processo morto) → na próxima abertura vira relatório
  a.app.process().kill('SIGKILL');
  await new Promise((r) => setTimeout(r, 800));
  const b = await abrir(dir, env);
  await expect(b.page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await login(b.page);
  await ir(b.page, '/configuracoes?aba=relatorios');
  await expect(b.page.locator('[data-lista-relatorios]')).toContainText('O app fechou de forma inesperada');
  await b.app.close();
  gh.fechar();
});

test('atualização: aviso de nova versão, baixar e instalar com um clique (ciclo simulado)', async () => {
  const dir = novaPasta();
  const { app, page } = await abrir(dir, { CELLTECH_ATUALIZACAO_SIMULADA: '9.9.9', CELLTECH_ATUALIZACAO_ATRASO_MS: '300' });
  await preencherOnboarding(page, { nome: 'Loja Atualização' });
  const botao = page.locator('[data-atualizacao]');
  await expect(botao).toHaveAttribute('data-atualizacao', 'disponivel', { timeout: 10_000 });
  await botao.click();
  const janela = page.locator('[data-janela-atualizacao]');
  await expect(page.getByRole('dialog')).toContainText('CellTech Pro 9.9.9');
  await expect(janela).toContainText('Correções de erros relatados pelas lojas');
  await page.locator('[data-baixar-instalar]').click();
  await expect(janela).toHaveAttribute('data-janela-atualizacao', 'instalando', { timeout: 10_000 });
  await expect.poll(() => fs.existsSync(path.join(dir, 'atualizacao-simulada.txt'))).toBe(true);
  expect(fs.readFileSync(path.join(dir, 'atualizacao-simulada.txt'), 'utf8')).toBe('instalaria 9.9.9');
  await app.close();
});

test('atualização: o electron-updater encontra a versão publicada no servidor de atualizações', async () => {
  let versao = '9.9.9';
  const server = http.createServer((req, res) => {
    if (/latest(-linux)?\.yml$/.test(new URL(req.url || '/', 'http://x').pathname)) {
      res.writeHead(200, { 'Content-Type': 'text/yaml' });
      res.end(`version: ${versao}\nfiles:\n  - url: CellTech-Pro-${versao}.AppImage\n    sha512: ${'a'.repeat(86)}==\n    size: 1000\npath: CellTech-Pro-${versao}.AppImage\nsha512: ${'a'.repeat(86)}==\nreleaseDate: '2026-10-16T12:00:00.000Z'\nreleaseNotes: '<ul><li>Corrige impressão da etiqueta</li></ul>'\n`);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const dir = novaPasta();
  const env = { CELLTECH_ATUALIZACAO_URL: url, CELLTECH_ATUALIZACAO_ATRASO_MS: '300', APPIMAGE: path.join(dir, 'CellTech-Pro.AppImage') };
  const { app, page } = await abrir(dir, env);
  await preencherOnboarding(page, { nome: 'Loja Updater' });
  await expect(page.locator('[data-atualizacao="disponivel"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-atualizacao]').click();
  await expect(page.getByRole('dialog')).toContainText('CellTech Pro 9.9.9');
  await expect(page.locator('[data-janela-atualizacao]')).toContainText('• Corrige impressão da etiqueta');
  await page.keyboard.press('Escape');

  await ir(page, '/configuracoes?aba=atualizacoes');
  await expect(page.locator('[data-estado-atualizacao="disponivel"]')).toContainText('Nova versão 9.9.9 disponível');
  await app.close();

  // sem versão nova: "Você está na versão mais recente"
  versao = '0.0.1';
  const b = await abrir(dir, env);
  await expect(b.page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await login(b.page);
  await ir(b.page, '/configuracoes?aba=atualizacoes');
  await expect(b.page.locator('[data-estado-atualizacao="atualizado"]')).toContainText('Você está na versão mais recente', { timeout: 15_000 });
  await expect(b.page.locator('[data-atualizacao]')).toHaveCount(0);
  await b.app.close();
  server.close();
});

test('impressoras: na primeira abertura liga etiqueta, OS e garantia às impressoras do computador', async () => {
  const dir = novaPasta();
  const imps = path.join(dir, 'imps.json');
  fs.writeFileSync(imps, JSON.stringify(['Microsoft Print to PDF', 'EPSON L3250 Series', 'ELGIN L42 PRO FULL', 'ELGIN i9(USB)']));
  const { app, page } = await abrir(dir, { CELLTECH_IMPRESSORAS_SIMULADAS: imps });
  await preencherOnboarding(page, { nome: 'Loja Impressoras' });
  await expect(page.getByText(/Impressoras configuradas:/)).toBeVisible({ timeout: 10_000 });
  await expect
    .poll(() => {
      try {
        const d = lerBanco(dir);
        const por = (doc: string) => d.impressoras.find((i: { documentos: string[] }) => i.documentos.includes(doc))?.deviceName;
        return [por('etiqueta'), por('os'), por('garantia'), d.settings.impressorasAutoConfiguradas];
      } catch {
        return null;
      }
    }, { timeout: 10_000 })
    .toEqual(['ELGIN L42 PRO FULL', 'ELGIN i9(USB)', 'EPSON L3250 Series', true]);
  await ir(page, '/impressoras');
  const elgin = page.locator('[data-impressora-sistema="ELGIN L42 PRO FULL"]');
  await expect(elgin).toContainText('Parece: Etiquetas');
  await expect(elgin).toContainText('usada em: Etiquetas — adesivo do aparelho');
  await expect(page.locator('[data-impressora-sistema="Microsoft Print to PDF"]')).toContainText('Impressora virtual');
  await app.close();
});

test('mensagem de voz no app desktop: microfone, áudio pelo processo principal e transcrição', async () => {
  const dir = novaPasta();
  const { app, page } = await abrir(dir, { CELLTECH_TESTE_MIDIA: '1' });
  await preencherOnboarding(page, { nome: 'Loja Voz' });
  await configurarIA(page, { protocolo: 'anthropic' });
  await configurarTranscricao(page);
  await page.keyboard.press('Control+j');
  await falar(page);
  await expect(page.getByTestId('assistente-input')).toHaveValue('Quais ordens estão atrasadas?', { timeout: 15_000 });
  const reqs = (await (await fetch(`${MOCK}/requests`)).json()) as { path: string; body: { multipart: boolean; bytes: number; language: string } }[];
  const t = reqs.filter((r) => r.path.endsWith('/audio/transcriptions')).pop()!;
  expect(t.body).toMatchObject({ multipart: true, language: 'pt' });
  expect(t.body.bytes).toBeGreaterThan(1000);
  // a chave da transcrição fica no cofre do sistema, fora do banco
  expect(fs.readFileSync(path.join(dir, 'dados', 'celltech-db.json'), 'utf8')).not.toContain('chave-teste');
  const log = () => fs.readdirSync(path.join(dir, 'logs')).map((f) => fs.readFileSync(path.join(dir, 'logs', f), 'utf8')).join('');
  await expect.poll(log, { timeout: 10_000 }).toContain('Mensagem de voz transcrita');
  await app.close();
});
