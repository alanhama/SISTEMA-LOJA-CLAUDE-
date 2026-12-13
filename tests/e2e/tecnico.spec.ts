import { test, expect, onboarding, ir, db, abertos } from './helpers';

test.describe('diagnóstico', () => {
  test('base de erros: busca por código, filtro, entrada personalizada', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/diagnostico');
    await page.getByPlaceholder(/Digite o código do erro/).fill('4013');
    await page.getByText('Erro 4013 / 4014').click();
    await expect(page.getByText('Causas prováveis').first()).toBeVisible();
    await expect(page.getByText('Procedimento sugerido').first()).toBeVisible();
    await page.getByPlaceholder(/Digite o código do erro/).fill('');
    await page.getByRole('tab', { name: 'Android' }).click();
    await expect(page.getByText('Bloqueio FRP (conta Google)')).toBeVisible();
    await expect(page.getByText('Erro 4013 / 4014')).toHaveCount(0);
    await page.getByRole('button', { name: 'Nova entrada' }).click();
    const m = page.getByRole('dialog');
    await m.locator('label:has-text("Código") input').fill('XYZ');
    await m.locator('label:has-text("Título") input').fill('Defeito da casa');
    await m.locator('label:has-text("Causas") textarea').fill('Causa A\nCausa B');
    await m.locator('label:has-text("Solução") textarea').fill('Passo 1');
    await m.getByRole('button', { name: 'Salvar' }).click();
    await page.getByRole('tab', { name: /Todos/ }).click();
    await page.getByPlaceholder(/Digite o código do erro/).fill('Defeito da casa');
    await page.locator('[data-lista-erros] button', { hasText: 'Defeito da casa' }).click();
    await expect(page.getByText('Personalizado')).toBeVisible();
    expect((await db(page)).kbCustom[0]).toMatchObject({ codigo: 'XYZ', causas: ['Causa A', 'Causa B'], custom: true });
    await page.getByRole('button', { name: 'Excluir' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click();
    await expect(page.getByText('Nada encontrado')).toBeVisible();
  });

  test('analisador de panic: exemplo e arquivo .ips', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/diagnostico?aba=panic');
    await page.getByRole('button', { name: 'Exemplo' }).click();
    await expect(page.getByText('Causa mais provável')).toBeVisible();
    await expect(page.getByText('Sensor ausente: mic1')).toBeVisible();
    await expect(page.getByText('iPhone XR (iPhone11,8)')).toBeVisible();
    const ips = JSON.stringify({ product: 'iPhone14,5', panicString: 'panic(cpu 4): ANS2 Recoverable Panic - assert failed\nloaded kexts:\ncom.apple.driver.AppleSMC' });
    await page.setInputFiles('input[type=file]', { name: 'panic-full.ips', mimeType: 'application/json', buffer: Buffer.from(ips) });
    await expect(page.getByText('Falha de armazenamento (ANS/NVMe)')).toBeVisible();
    await expect(page.getByText('SMC Panic')).toHaveCount(0);
    await expect(page.getByText('iPhone 13 (iPhone14,5)')).toBeVisible();
  });

  test('verificador de IMEI e consultas externas', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/diagnostico?aba=imei');
    const campo = page.getByPlaceholder('000000000000000');
    await campo.fill('35678912345678');
    await expect(page.getByText('dígito verificador esperado: 0')).toBeVisible();
    await campo.fill('356789123456789');
    await expect(page.getByText(/IMEI inválido — dígito verificador deveria ser 0/)).toBeVisible();
    await campo.fill('356789123456780');
    await expect(page.getByText('IMEI com formato válido')).toBeVisible();
    await expect(page.getByText('35678912', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Celular impedido/ }).click();
    await expect.poll(async () => (await abertos(page)).some((u) => u.includes('consultaaparelhoimpedido'))).toBe(true);
  });
});

test.describe('restauração e firmware (modo web)', () => {
  test('mostra aviso do desktop, guia DFU e lista modelos offline', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/aparelhos');
    await expect(page.getByText('Recurso do aplicativo desktop.')).toBeVisible();
    await expect(page.getByText('Conecte pelo aplicativo desktop')).toBeVisible();
    await page.getByRole('tab', { name: 'Restaurar iOS' }).click();
    await expect(page.getByText('Disponível no aplicativo desktop')).toBeVisible();
    await page.getByRole('tab', { name: /Guia DFU/ }).click();
    await expect(page.getByText('Modo DFU').first()).toBeVisible();
    await expect(page.getByText(/não remove/)).toBeVisible();
    await page.getByRole('tab', { name: /Firmwares/ }).click();
    const sel = page.locator('label:has-text("Modelo do aparelho") select');
    await expect.poll(() => sel.locator('option').count()).toBeGreaterThan(40); // lista embutida, funciona sem internet
    await expect(sel.locator('option', { hasText: 'iPhone 17 Pro Max (iPhone18,2)' })).toHaveCount(1);
    await expect(page.getByText('O download automático funciona no aplicativo desktop.')).toBeVisible();
  });
});

test.describe('impressoras', () => {
  test('etiqueta da OS no editor livre: papel 40×60, senha na lateral direita (texto ou desenho), arrastar, redimensionar e teclado', async ({ page }) => {
    await onboarding(page);
    const d0 = await db(page);
    const os = [...d0.ordens].sort((a: any, b: any) => b.criadaEm.localeCompare(a.criadaEm))[0];
    const cli = d0.clientes.find((c: any) => c.id === os.clienteId);
    await ir(page, '/impressoras');
    await page.getByRole('tab', { name: /Etiquetas — adesivo/ }).click();
    const cartao = page.locator('[data-impressora]', { has: page.locator('input[value="Etiquetas — adesivo do aparelho"]') });
    await cartao.getByRole('button', { name: '40×60mm' }).click();
    await page.locator('[data-secao="etiqueta"]').click();
    const ed = page.locator('[data-designer="etiqueta"]');
    await expect(ed).toContainText('40×60 mm');
    // etiqueta deitada (horizontal) e girada 90° para sair no papel em pé
    await expect(ed.locator('[data-sentido="horizontal"]')).toHaveAttribute('aria-checked', 'true');
    await expect(ed.locator('[data-rotacao] option:checked')).toHaveText('Automático (90°)');
    await expect(ed.frameLocator('[data-previa-papel]').locator('[data-giro="90"]')).toHaveCount(1);
    // virar para em pé e voltar
    await ed.locator('[data-sentido="vertical"]').click();
    await expect.poll(async () => { const m = (await db(page)).settings.modelos.etiqueta; return [m.larguraMm, m.alturaMm]; }).toEqual([40, 60]);
    await expect(ed.locator('[data-rotacao] option:checked')).toHaveText('Automático (sem girar)');
    await ed.locator('[data-sentido="horizontal"]').click();
    await expect.poll(async () => { const m = (await db(page)).settings.modelos.etiqueta; return [m.larguraMm, m.alturaMm]; }).toEqual([60, 40]);
    const item = (nome: string) => ed.locator(`[data-folha] [data-nome="${nome}"]`);
    await expect(item('Nome do cliente')).toHaveText(cli.nome);
    await expect(item('Título da senha')).toHaveText('SENHA');
    // senha à direita do nome; padrão sai desenhado com os números da ordem
    const bNome = (await item('Nome do cliente').boundingBox())!;
    const bSenha = (await item('Senha do aparelho').boundingBox())!;
    expect(bSenha.x).toBeGreaterThan(bNome.x + bNome.width - 1);
    await ed.locator('[data-exemplo-senha="numero"]').click();
    await expect(item('Senha do aparelho')).toHaveText('1234');
    await ed.locator('[data-exemplo-senha="padrao"]').click();
    await expect(item('Senha do aparelho').locator('svg [data-inicio]')).toHaveCount(1);
    await expect(item('Senha do aparelho').locator('svg [data-fim]')).toHaveCount(1);
    await expect.poll(async () => (await item('Senha do aparelho').locator('svg text').allTextContents()).map(Number).sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);

    // clicar escolhe; letra maior, negrito e itálico
    await item('Nome do cliente').click();
    const props = ed.locator('[data-propriedades]');
    await expect(props.locator('[data-prop="texto"]')).toHaveValue('{cliente}');
    const tam0 = Number(await props.locator('[data-prop="tamanho"]').inputValue());
    await props.locator('[data-letra-maior]').click();
    await props.locator('[data-estilo="italico"]').click();
    const salvo = async () => (await db(page)).settings.modelos.etiqueta.elementos.find((e: any) => e.nome === 'Nome do cliente');
    await expect.poll(async () => (await salvo())?.tamanho).toBe(tam0 + 0.5);
    expect(await salvo()).toMatchObject({ italico: true, negrito: true });
    await expect(item('Nome do cliente')).toHaveCSS('font-style', 'italic');

    // arrastar para o lado (move em mm, com grade de 0,5 mm) e redimensionar pela alça
    const antes = await salvo();
    const b = (await item('Nome do cliente').boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 10, b.y + b.height / 2 + 30, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await salvo()).y).toBeGreaterThan(antes.y + 2);
    const depois = await salvo();
    const alca = (await ed.locator('[data-redimensionar="e"]').boundingBox())!;
    await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
    await page.mouse.down();
    await page.mouse.move(alca.x - 30, alca.y + alca.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await salvo()).w).toBeLessThan(depois.w - 2);
    // a aba da moldura (como a barra de uma janela) também arrasta
    const y1 = (await salvo()).y;
    const aba = (await ed.locator('[data-aba]').boundingBox())!;
    await expect(ed.locator('[data-aba] [data-medida]')).toContainText('mm');
    await page.mouse.move(aba.x + 10, aba.y + aba.height / 2);
    await page.mouse.down();
    await page.mouse.move(aba.x + 10, aba.y + aba.height / 2 - 25, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await salvo()).y).toBeLessThan(y1 - 1);
    // puxar o canto aumenta a caixa e a letra juntas
    const t1 = (await salvo()).tamanho;
    const canto = (await ed.locator('[data-redimensionar="se"]').boundingBox())!;
    await page.mouse.move(canto.x + canto.width / 2, canto.y + canto.height / 2);
    await page.mouse.down();
    await page.mouse.move(canto.x + 20, canto.y + 25, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await salvo()).tamanho).toBeGreaterThan(t1);
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await salvo()).tamanho).toBe(t1);
    // teclado: seta move 0,5 mm; Ctrl+Z desfaz; Delete apaga; Ctrl+Z traz de volta
    const x0 = (await salvo()).x;
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await salvo()).x).toBe(+(x0 + 0.5).toFixed(1));
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await salvo()).x).toBe(x0);
    await page.keyboard.press('Delete');
    await expect.poll(async () => await salvo()).toBeUndefined();
    await expect(item('Nome do cliente')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(item('Nome do cliente')).toHaveText(cli.nome);

    // vários de uma vez: Ctrl+clique e alinhar pela esquerda
    await item('Telefone').click();
    await item('Aparelho').click({ modifiers: ['Control'] });
    await expect(ed.locator('[data-varios="2"]')).toBeVisible();
    await ed.locator('[data-alinhar-item="esq"]').click();
    const xs = async () => (await db(page)).settings.modelos.etiqueta.elementos.filter((e: any) => ['Telefone', 'Aparelho'].includes(e.nome)).map((e: any) => e.x);
    await expect.poll(async () => new Set(await xs()).size).toBe(1);
    // laço: arrastar no vazio pega vários
    const folha = (await ed.locator('[data-folha]').boundingBox())!;
    await page.mouse.move(folha.x - 20, folha.y - 20);
    await page.mouse.down();
    await page.mouse.move(folha.x + folha.width * 0.5, folha.y + folha.height * 0.45, { steps: 8 });
    await page.mouse.up();
    await expect(ed.locator('[data-varios]')).toBeVisible();
    expect(Number(await ed.locator('[data-varios]').getAttribute('data-varios'))).toBeGreaterThan(2);
    await page.keyboard.press('Escape');
    await expect(ed.locator('[data-sem-selecao]')).toBeVisible();
    // giro escolhido à mão
    await ed.locator('[data-rotacao]').selectOption('270');
    await expect.poll(async () => (await db(page)).settings.modelos.etiqueta.rotacao).toBe(270);

    // a impressão sai como no editor (senha real da OS na lateral), girada como escolhido
    await ir(page, '/os');
    await page.locator('tbody tr').first().getByTitle('Etiqueta').click();
    const etq = page.frameLocator('iframe[title="preview"]').locator('[data-etiqueta-os]');
    await expect(etq).toContainText('SENHA');
    await expect(etq).toHaveAttribute('data-giro', '270');
    await expect(etq.locator('[data-elemento]').first()).toBeVisible();
    expect((await db(page)).impressoras.find((i: any) => i.documentos.includes('etiqueta'))).toMatchObject({ larguraMm: 40, alturaMm: 60 });
  });

  test('editor livre: adicionar informação, mudar texto, letra e alinhamento, esconder item e voltar ao padrão', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/impressoras?s=etiqueta');
    const ed = page.locator('[data-designer="etiqueta"]');
    const n0 = (await ed.locator('[data-camada]').count());
    // nova linha com a qualidade da peça
    await ed.locator('[data-adicionar-info]').selectOption('qualidade_peca');
    await expect(ed.locator('[data-camada]')).toHaveCount(n0 + 1);
    const props = ed.locator('[data-propriedades]');
    await expect(props.locator('[data-prop="nome"]')).toHaveValue(/Qualidade da peça/);
    await props.locator('[data-prop="texto"]').fill('Qualidade: ');
    await props.locator('[data-inserir-info]').selectOption('qualidade_peca');
    await expect(props.locator('[data-prop="texto"]')).toHaveValue('Qualidade: {qualidade_peca}');
    await props.locator('[data-prop="fonte"]').selectOption({ label: 'Arial Black' });
    await props.getByRole('radio', { name: 'Centralizado' }).click();
    await props.locator('[data-prop="x"]').fill('2');
    await props.locator('[data-prop="w"]').fill('20');
    await expect.poll(async () => (await db(page)).settings.modelos.etiqueta.elementos.at(-1)).toMatchObject({ texto: 'Qualidade: {qualidade_peca}', alinhamento: 'centro', x: 2, w: 20, fonte: expect.stringContaining('Arial Black') });
    // texto livre e caixa
    await ed.locator('[data-adicionar="texto"]').click();
    await props.locator('[data-prop="texto"]').fill('Obrigado pela preferência!');
    await expect(ed.locator('[data-folha]')).toContainText('Obrigado pela preferência!');
    await ed.locator('[data-adicionar="caixa"]').click();
    await expect(ed.locator('[data-camada]')).toHaveCount(n0 + 3);
    // esconder o código de barras
    await ed.locator('[data-camada]', { hasText: 'Código de barras' }).getByRole('button', { name: /Esconder/ }).click();
    await expect.poll(async () => (await db(page)).settings.modelos.etiqueta.elementos.find((e: any) => e.tipo === 'codigoBarras').oculto).toBe(true);
    // ver nomes dos campos
    await ed.locator('[data-ver-campos]').click();
    await expect(ed.locator('[data-folha] [data-nome="Nome do cliente"]')).toHaveText('{cliente}');
    // voltar ao padrão
    await ed.locator('[data-modelo-padrao]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Voltar ao padrão' }).click();
    await expect(ed.locator('[data-camada]')).toHaveCount(n0);
    await page.keyboard.press('Control+z');
  });

  test('garantia em folha pelo editor livre: ao editar passa a valer na impressão, com entrada e saída', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/impressoras?s=garantia');
    const ed = page.locator('[data-designer="garantia"]');
    await expect(ed.locator('[data-usar-modelo] [role="switch"]')).toHaveAttribute('aria-checked', 'false');
    await ed.locator('[data-camada]', { hasText: 'Prazo' }).click();
    await ed.locator('[data-propriedades] [data-prop="texto"]').fill('GARANTIA TOTAL DE {garantia_dias} DIAS ATÉ {garantia_ate}');
    await expect(ed.locator('[data-usar-modelo] [role="switch"]')).toHaveAttribute('aria-checked', 'true');
    await expect(ed.locator('[data-editor-layout]')).toHaveCount(0);
    await page.locator('[data-tab="blocos"]').click();
    await expect(page.locator('[data-editor-layout="garantia"]')).toBeVisible(); // blocos continuam para a térmica
    // imprime a garantia de uma OS pronta em folha A4
    const d = await db(page);
    const pronta = d.ordens.find((o: any) => o.status === 'pronta' || o.status === 'entregue');
    await ir(page, `/os/${pronta.id}`);
    await page.getByRole('button', { name: 'Imprimir garantia' }).first().click();
    await expect(page.getByRole('dialog', { name: /Imprimir — Garantia/ })).toBeVisible();
    const folha = page.frameLocator('iframe[title="preview"]').locator('[data-folha-livre]');
    await expect(folha).toContainText('GARANTIA TOTAL DE');
    await expect(folha).toContainText(/Entrada: \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
  });

  test('editor da OS e da garantia: blocos arrastáveis, título, tamanho, negrito, largura e ocultar valem na impressão', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/impressoras?s=os&sub=blocos');
    const ed = page.locator('[data-editor-layout="os"]');
    const previa = page.frameLocator('[data-previa-layout="os"]');
    await expect(previa.locator('[data-bloco="cliente"]').first()).toBeVisible();
    // arrasta "Defeito relatado" para o topo (antes do cabeçalho)
    await ed.getByRole('button', { name: 'Arrastar Defeito relatado' }).dragTo(ed.locator('[data-item-arrastavel="cabecalho"]'));
    await expect.poll(async () => (await db(page)).settings.layouts.os[0].id).toBe('defeito');
    // título, tamanho, negrito, largura inteira e ocultar os termos
    const cli = ed.locator('[data-bloco-editor="cliente"]');
    await cli.locator('[data-titulo-bloco]').fill('Dados do cliente');
    await cli.getByRole('button', { name: 'Aumentar Cliente' }).click();
    await cli.getByRole('button', { name: 'Aumentar Cliente' }).click();
    await cli.getByRole('button', { name: 'Negrito em Cliente' }).click();
    await cli.locator('[data-largura]').click();
    await ed.locator('[data-bloco-editor="termos"] input[type="checkbox"]').uncheck();
    await expect(previa.locator('[data-bloco="cliente"] h4').first()).toHaveText('Dados do cliente');
    await expect(previa.locator('[data-bloco="cliente"]').first()).toHaveAttribute('style', 'zoom:1.2');
    await expect(previa.locator('[data-bloco="cliente"]').first()).toHaveClass(/b-negrito/);
    await expect(previa.locator('[data-bloco="cliente"]').first()).not.toHaveClass(/metade/);
    await expect(previa.locator('[data-bloco="termos"]')).toHaveCount(0);
    // a impressão de verdade sai igual (já salvo)
    await ir(page, '/os');
    await page.locator('tbody tr').first().getByTitle('Imprimir OS').click();
    const imp = page.frameLocator('iframe[title="preview"]');
    // a OS sai na térmica: o título próprio aparece lá também
    await expect(imp.locator('[data-bloco="cliente"]').first()).toContainText('Dados do cliente');
    await expect(imp.locator('[data-bloco="termos"]')).toHaveCount(0);
    const blocos = await imp.locator('.page').first().locator('[data-bloco]').evaluateAll((els) => els.map((el) => el.getAttribute('data-bloco')));
    expect(blocos[0]).toBe('defeito');
    await page.keyboard.press('Escape');
    // garantia: renomeia a cobertura e esconde o estado de entrada
    await ir(page, '/impressoras?s=garantia&sub=blocos');
    const eg = page.locator('[data-editor-layout="garantia"]');
    await eg.locator('[data-bloco-editor="cobertura"] [data-titulo-bloco]').fill('O que a garantia cobre');
    await eg.locator('[data-bloco-editor="entrada"] input[type="checkbox"]').uncheck();
    const pg = page.frameLocator('[data-previa-layout="garantia"]');
    await expect(pg.locator('[data-bloco="cobertura"] h4')).toHaveText('O que a garantia cobre');
    await expect(pg.locator('[data-bloco="entrada"]')).toHaveCount(0);
    // térmica também respeita a ordem/visibilidade
    await eg.locator('[data-formato-previa="termica"]').click();
    await expect(pg.locator('[data-bloco="entrada"]')).toHaveCount(0);
    await expect(pg.locator('[data-bloco="cobertura"]')).toBeVisible();
    // padrão restaura tudo
    await page.locator('[data-layout-padrao]').click();
    await expect.poll(async () => (await db(page)).settings.layouts.garantia.every((b: any) => b.ativo && !b.titulo)).toBe(true);
  });

  test('várias impressoras: criar, tipos, tamanhos de etiqueta, documentos, duplicar e remover', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/impressoras');
    // cada impressora tem a sua aba à esquerda
    const abas = page.locator('[data-secao^="imp-"]');
    await expect(abas).toHaveCount(3);
    await page.getByRole('button', { name: 'Adicionar impressora' }).click();
    await expect(abas).toHaveCount(4);
    const nova = page.locator('[data-impressora]');
    await expect(nova.locator('input.font-bold')).toHaveValue('Nova impressora');
    await nova.locator('input.font-bold').fill('Zebra balcão');
    await nova.getByRole('button', { name: /Etiquetas/ }).click();
    await nova.getByRole('button', { name: '40×25mm' }).click();
    await expect(nova.locator('label:has-text("Largura (mm)") input')).toHaveValue('40');
    await expect(nova.locator('label:has-text("Altura (mm)") input')).toHaveValue('25');
    await nova.locator('[data-doc="etiqueta"]').click(); // desliga
    await expect(nova.locator('[data-doc="etiqueta"]')).toHaveAttribute('aria-pressed', 'false');
    await nova.getByRole('switch', { name: /Impressão direta/ }).click();
    let d = await db(page);
    const z = d.impressoras.find((i: any) => i.apelido === 'Zebra balcão');
    expect(z).toMatchObject({ tipo: 'etiqueta', larguraMm: 40, alturaMm: 25, documentos: ['etiquetaProduto'], silenciosa: true });
    // teste de impressão usa o tamanho configurado
    await nova.locator('[data-teste="etiquetaProduto"]').click();
    await expect(page.getByRole('dialog')).toContainText('40mm × 25mm');
    await page.keyboard.press('Escape');
    await expect(abas.filter({ hasText: 'Zebra balcão' })).toHaveCount(1);
    await nova.getByTitle('Duplicar').click();
    await expect(abas).toHaveCount(5);
    await expect(nova.locator('input.font-bold')).toHaveValue('Zebra balcão (cópia)'); // a cópia abre na hora
    await nova.getByTitle('Remover').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remover' }).click();
    await expect(abas).toHaveCount(4);
    d = await db(page);
    expect(d.impressoras).toHaveLength(4);
  });

  test('teste de impressão de todos os documentos com a logo da loja', async ({ page }) => {
    await onboarding(page, { nome: 'Loja Impressão' });
    await ir(page, '/impressoras');
    // todos os tipos de documento estão cobertos por alguma impressora do exemplo
    const tipos = () => page.locator('[data-teste]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-teste')!))].sort());
    await expect.poll(tipos).toEqual(['catalogo', 'cupom', 'etiqueta', 'etiquetaProduto', 'garantia', 'os', 'recibo'].sort());
    const docs = await tipos();
    for (const doc of docs) {
      await page.locator(`[data-teste="${doc}"]`).first().click();
      const dlg = page.getByRole('dialog');
      await expect(dlg).toBeVisible();
      // a etiqueta do aparelho é pequena: leva os dados da OS e a senha (o nome da loja pode ser adicionado no editor)
      await expect(page.frameLocator('iframe[title="preview"]').locator('body')).toContainText(doc === 'etiqueta' ? 'SENHA' : 'Loja Impressão');
      await page.keyboard.press('Escape');
      await expect(dlg).toHaveCount(0);
    }
  });

  test('central de impressão troca impressora e layout', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/os');
    await page.locator('tbody tr').first().getByTitle('Imprimir OS').click();
    const dlg = page.getByRole('dialog');
    // a OS vai para a impressora de ordem de serviço (térmica); dá para trocar para a A4 na hora
    await expect(dlg.getByText('80mm × contínuo')).toBeVisible();
    await expect(page.frameLocator('iframe[title="preview"]').locator('.t-title').first()).toContainText('Ordem de Serviço');
    await dlg.getByRole('button', { name: /Garantia — A4/ }).click();
    await expect(dlg.getByText('210mm × 297mm')).toBeVisible();
    await expect(page.frameLocator('iframe[title="preview"]').locator('.doc-title').first()).toBeVisible();
    await dlg.getByRole('button', { name: 'Configurar impressoras' }).click();
    await expect(page).toHaveURL(/#\/impressoras/);
  });
});
