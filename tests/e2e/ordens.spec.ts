import { test, expect, onboarding, ir, db, abertos, telaAssentada } from './helpers';

test.describe('ordens de serviço', () => {
  test('ciclo completo: abertura com cliente novo, padrão, checklist, peças, orçamento, pronta, entrega e garantia', async ({ page }) => {
    await onboarding(page);
    const antes = await db(page);
    const tela = antes.produtos.find((p: any) => p.nome.startsWith('Tela iPhone 11'));
    await ir(page, '/os/nova');
    // validação
    await page.getByRole('button', { name: 'Abrir OS e imprimir' }).click();
    await expect(page.locator('[data-toast="error"]')).toContainText('cliente');
    await expect(page.locator('[data-secao="cliente"]')).toHaveAttribute('aria-selected', 'true');
    // cliente novo pelo modal (pré-preenche o nome digitado)
    await page.getByPlaceholder('Buscar cliente por nome, telefone ou CPF').fill('Joana Teste');
    await page.getByText('Cadastrar "Joana Teste"').click();
    const modal = page.getByRole('dialog', { name: 'Novo cliente' });
    await expect(modal.locator('label:has-text("Nome completo") input')).toHaveValue('Joana Teste');
    await modal.locator('label:has-text("Celular") input').fill('11955554444');
    await modal.getByRole('button', { name: 'Salvar cliente' }).click();
    await expect(page.getByText('Joana Teste').first()).toBeVisible();
    // seções: cliente fica marcado como completo e o rodapé leva à próxima
    await expect(page.locator('[data-secao="cliente"]')).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Próximo: Aparelho' }).click();
    await expect(page.locator('[data-secao="aparelho"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-secao="cliente"] svg')).toHaveCount(1); // ✓ de concluída
    await expect(page).toHaveURL(/s=aparelho/);
    // aparelho
    await page.getByPlaceholder('Ex.: iPhone 13 Pro').fill('iPhone 11');
    await page.locator('label:has-text("Cor") input').first().fill('Preto');
    await page.locator('label:has-text("IMEI") input').fill('356789123456781');
    await expect(page.getByText('IMEI inválido')).toBeVisible();
    await page.locator('label:has-text("IMEI") input').fill('356789123456780');
    await expect(page.getByText('IMEI válido')).toBeVisible();
    // padrão de desbloqueio desenhado
    await page.getByRole('tab', { name: 'Padrão' }).click();
    const svg = page.locator('svg.cursor-crosshair');
    const box = (await svg.boundingBox())!;
    const pt = (n: number) => ({ x: box.x + (((n - 1) % 3) + 0.5) * (box.width / 3), y: box.y + (Math.floor((n - 1) / 3) + 0.5) * (box.height / 3) });
    await page.mouse.move(pt(1).x, pt(1).y);
    await page.mouse.down();
    for (const n of [2, 3, 5, 7]) await page.mouse.move(pt(n).x, pt(n).y, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByText('1-2-3-5-7')).toBeVisible();
    // checklist e defeito
    await page.locator('[data-secao="checklist"]').click();
    await page.getByRole('button', { name: 'Tudo OK' }).click();
    await page.locator('div:has(> span:text-is("Tela / Display")) button[title="Com defeito"]').click();
    await page.locator('[data-secao="defeito"]').click();
    await page.getByRole('button', { name: '+ Tela quebrada' }).click();
    await expect(page.locator('label:has-text("Defeito relatado") textarea')).toHaveValue('Tela quebrada');
    // base de diagnóstico insere no laudo
    await page.getByRole('button', { name: 'Base de diagnóstico' }).click();
    await page.getByPlaceholder('Ex.: 4013, não carrega, Face ID, bootloop...').fill('não liga');
    await page.getByRole('dialog').getByRole('button').filter({ hasText: 'Não liga' }).first().click();
    await expect(page.locator('textarea[placeholder^="Descreva o diagnóstico"]')).toHaveValue(/Não liga\. Causas prováveis/);
    // peça do estoque + mão de obra + desconto
    await page.locator('[data-secao="servicos"]').click();
    const busca = page.getByPlaceholder('Adicionar peça do estoque (nome, SKU ou código)...');
    await busca.fill('Tela iPhone 11');
    await busca.press('Enter');
    await page.getByRole('button', { name: 'Serviço / mão de obra' }).click();
    const precos = page.locator('table input[inputmode="decimal"]');
    await precos.nth(2).fill('80'); // preço da mão de obra (2ª linha; colunas: preço, custo)
    await page.locator('label:has-text("Sinal") input, div:has(> span:text-is("Sinal / adiantamento")) input').first().fill('50').catch(() => {});
    // qualidade da peça e prazo de saída com hora (botões de prazo a partir de agora)
    await page.locator('[data-qualidade-item]').first().fill('OLED');
    await page.locator('[data-secao="concluir"]').click();
    await page.locator('[data-prazo="40"]').click();
    await expect(page.locator('[data-resumo-prazo]')).toContainText(/Saída \d{2}\/\d{2}\/\d{4} \d{2}:\d{2} \(em (3[5-9]|4[0-5]) min\)/);
    const previsao = await page.locator('[data-previsao-input]').inputValue();
    expect(previsao).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    // ao abrir a OS aparecem as três impressões: etiqueta, ordem de serviço e garantia (bloqueada até o serviço ficar pronto)
    await page.getByRole('button', { name: 'Abrir OS e imprimir' }).click();
    const painel = page.getByRole('dialog', { name: /Impressões da OS/ });
    await expect(painel).toBeVisible();
    await expect(painel.locator('[data-imprimir="garantia"]')).toBeDisabled();
    await expect(painel.locator('[data-imprimir="garantia"]')).toContainText('Liberada quando o serviço estiver pronto');
    // 1º etiqueta (adesivo do aparelho)
    await painel.locator('[data-imprimir="etiqueta"]').click();
    await expect(page.getByRole('dialog', { name: /Imprimir — Etiqueta OS/ })).toBeVisible();
    await expect(page.getByText('40mm × 60mm')).toBeVisible();
    await expect(page.frameLocator('iframe[title="preview"]').locator('[data-etiqueta-os]')).toContainText('Joana Teste');
    await expect(page.frameLocator('iframe[title="preview"]').locator('[data-etiqueta-os]')).toContainText('Peça: OLED');
    await expect(page.frameLocator('iframe[title="preview"]').locator('[data-etiqueta-os]')).toContainText(`Saída ${previsao.slice(8, 10)}/${previsao.slice(5, 7)}/${previsao.slice(0, 4)} ${previsao.slice(11)}`);
    await page.keyboard.press('Escape');
    await expect(painel.locator('[data-imprimir="etiqueta"]')).toContainText('Enviado');
    // 2º ordem de serviço para o cliente (térmica 80mm, 2 vias)
    await painel.locator('[data-imprimir="os"]').click();
    await expect(page.getByRole('dialog', { name: /Imprimir — OS/ })).toBeVisible();
    await expect(page.getByText('80mm × contínuo')).toBeVisible();
    const preview = page.frameLocator('iframe[title="preview"]');
    await expect(preview.locator('.t-title').first()).toContainText('Ordem de Serviço');
    await expect(preview.locator('text=Joana Teste').first()).toBeVisible();
    await expect(preview.locator('body')).toContainText('VIA DA LOJA');
    await expect(preview.locator('body')).toContainText('Com defeito: Tela / Display');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(painel).toHaveCount(0);
    await expect(page).toHaveURL(/#\/os\/[a-z0-9]+$/);
    // a prévia da garantia acompanha o checklist (aba "Prazo e garantia")
    await page.locator('[data-secao="prazo"]').click();
    await expect(page.locator('[data-contagem="Com defeito"]')).toContainText('1');
    await page.locator('[data-secao="resumo"]').click();
    let d = await db(page);
    const os = d.ordens.find((o: any) => o.aparelho.imei === '356789123456780');
    expect(os).toMatchObject({ status: 'aberta', aparelho: { senhaTipo: 'padrao', padrao: [1, 2, 3, 5, 7] } });
    expect(os.checklist['Tela / Display']).toBe('defeito');
    expect(os.itens).toHaveLength(2);
    // orçamento → confirmação do WhatsApp (abre link com a mensagem)
    await page.getByTitle('Aguardando aprovação').click();
    await expect(page.getByRole('alertdialog')).toContainText('Enviar orçamento');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Enviar no WhatsApp' }).click();
    await expect.poll(async () => (await abertos(page)).some((u) => u.includes('wa.me/5511955554444') && decodeURIComponent(u).includes('orçamento'))).toBe(true);
    // pronta → baixa a peça do estoque
    await page.getByTitle('Pronta', { exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click();
    d = await db(page);
    expect(d.produtos.find((p: any) => p.id === tela.id).estoque).toBe(tela.estoque - 1);
    // entrega com pagamento em dinheiro + troco
    await page.getByRole('button', { name: 'Entregar e receber' }).click();
    const pg = page.getByRole('dialog', { name: /Receber OS/ });
    await pg.getByRole('button', { name: 'Dinheiro' }).click();
    await pg.locator('input[inputmode="decimal"]').fill('1000');
    await expect(pg.getByText('Troco')).toBeVisible();
    await pg.getByRole('button', { name: 'Confirmar recebimento' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Imprimir termo de garantia');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Imprimir garantia' }).click();
    const garantia = page.frameLocator('iframe[title="preview"]');
    // garantia por tipo de serviço: só o termo da tela (a peça é uma tela), sem o da bateria
    await expect(garantia.locator('[data-termo-servico]')).toHaveCount(1);
    await expect(garantia.locator('[data-termo-servico="tela"] .selo')).toContainText('TROCA DE TELA — 90 DIAS');
    await expect(garantia.locator('[data-termo-servico="tela"]')).toContainText('Referente a: Tela iPhone 11 (Incell)');
    await expect(garantia.locator('body')).not.toContainText('bateria substituída');
    // garantia gerada pelo checklist: defeito de entrada listado e fora da cobertura
    await expect(garantia.locator('.e-no')).toContainText('Tela / Display');
    await expect(garantia.locator('.cobertura')).toContainText('A garantia cobre exclusivamente');
    await expect(garantia.locator('.cobertura')).toContainText('já apresentavam defeito na entrada: Tela / Display');
    await expect(garantia.locator('.aviso')).toHaveCount(0); // chegou ligado: sem ressalva de "não testado"
    await expect(page.getByText('210mm × 297mm')).toBeVisible(); // impressora de garantia (A4)
    await page.keyboard.press('Escape');
    d = await db(page);
    const fim = d.ordens.find((o: any) => o.id === os.id);
    expect(fim.status).toBe('entregue');
    expect(fim.historico.map((h: any) => h.status)).toEqual(['aberta', 'orcamento', 'pronta', 'entregue']);
    expect(d.lancamentos.some((l: any) => l.ref === os.id && l.forma === 'dinheiro')).toBe(true);
    // aparece em Garantias pela busca por IMEI
    await ir(page, '/garantias');
    await page.getByPlaceholder('Digite o IMEI, nome do cliente, nº da OS ou venda').fill('356789123456780');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody tr')).toContainText('Ativa');
  });

  test('garantia por tipo de serviço: tela e bateria juntas, só bateria e termo editado nas configurações', async ({ page }) => {
    await onboarding(page);
    // edita o termo da bateria (a loja troca o texto depois)
    await ir(page, '/configuracoes?aba=garantia&sub=servicos');
    const bat = page.locator('[data-termo="bateria"]');
    await bat.locator('[data-termo-dias]').fill('180');
    await bat.locator('[data-termo-texto]').fill('Garantia da bateria conforme texto da loja.\nNão cobre bateria estufada por carregador paralelo.');
    await page.locator('[data-testar-termos]').fill('Troca de tela + troca de bateria');
    await expect(page.locator('[data-resultado-termos]')).toContainText('Troca de tela');
    await expect(page.locator('[data-resultado-termos]')).toContainText('Troca de bateria');

    const novaOS = async (servicos: string[]) => {
      await ir(page, '/os/nova');
      await page.getByPlaceholder('Buscar cliente por nome, telefone ou CPF').fill('Ana Beatriz');
      await page.getByRole('button', { name: /Ana Beatriz Lima/ }).first().click();
      await page.locator('[data-secao="aparelho"]').click();
      await page.getByPlaceholder('Ex.: iPhone 13 Pro').fill('iPhone 12');
      await page.locator('[data-secao="defeito"]').click();
      await page.locator('label:has-text("Defeito relatado") textarea').fill('Tela quebrada e bateria viciada');
      await page.locator('[data-secao="servicos"]').click();
      for (const [i, sv] of servicos.entries()) {
        await page.getByRole('button', { name: 'Serviço / mão de obra' }).click();
        await page.locator('tbody tr').nth(i).locator('input').first().fill(sv);
      }
      await page.getByRole('button', { name: 'Abrir OS e imprimir' }).click();
      // espera o painel de impressões abrir antes de fechá-lo (senão ele abre por cima dos botões)
      const impressoes = page.getByRole('dialog', { name: /Impressões da OS/ });
      await expect(impressoes).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(impressoes).toHaveCount(0);
      await expect(page).toHaveURL(/#\/os\/[a-z0-9]+$/);
      await page.getByTitle('Pronta', { exact: true }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click().catch(() => undefined);
    };

    // tela + bateria: um bloco para cada, com prazo e texto próprios
    await novaOS(['Troca de tela', 'Troca de bateria']);
    await page.locator('[data-secao="prazo"]').click();
    await expect(page.locator('[data-termo-aplicado="tela"]')).toContainText('Troca de tela · 90 dias');
    await expect(page.locator('[data-termo-aplicado="bateria"]')).toContainText('Troca de bateria · 180 dias');
    await page.getByRole('button', { name: 'Imprimir garantia' }).click();
    let g = page.frameLocator('iframe[title="preview"]');
    await expect(g.locator('[data-termo-servico]')).toHaveCount(2);
    await expect(g.locator('[data-termo-servico="tela"]')).toContainText('TROCA DE TELA — 90 DIAS');
    await expect(g.locator('[data-termo-servico="tela"]')).toContainText('falhas no toque (touch)');
    await expect(g.locator('[data-termo-servico="bateria"]')).toContainText('TROCA DE BATERIA — 180 DIAS');
    await expect(g.locator('[data-termo-servico="bateria"]')).toContainText('Garantia da bateria conforme texto da loja.');
    await expect(g.locator('[data-termo-servico="bateria"]')).toContainText('Não cobre bateria estufada por carregador paralelo.');
    await expect(g.locator('.termos')).toContainText('Condições gerais');
    // na térmica também
    await page.getByRole('button', { name: 'Térmica', exact: true }).click();
    g = page.frameLocator('iframe[title="preview"]');
    await expect(g.locator('[data-termo-servico="bateria"]')).toContainText('TROCA DE BATERIA — 180 DIAS');
    await page.keyboard.press('Escape');

    // só bateria: nada do termo da tela
    await novaOS(['Troca de bateria']);
    await page.locator('[data-secao="resumo"]').click();
    await page.getByRole('button', { name: 'Imprimir garantia' }).click();
    g = page.frameLocator('iframe[title="preview"]');
    await expect(g.locator('[data-termo-servico]')).toHaveCount(1);
    await expect(g.locator('[data-termo-servico="bateria"]')).toBeVisible();
    await expect(g.locator('body')).not.toContainText('TROCA DE TELA');
    await page.keyboard.press('Escape');
  });

  test('aparelho que chegou desligado: checklist travado e garantia com ressalva', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/os/nova');
    await page.getByPlaceholder('Buscar cliente por nome, telefone ou CPF').fill('Ana Beatriz');
    await page.getByRole('button', { name: /Ana Beatriz Lima/ }).first().click();
    await page.locator('[data-secao="aparelho"]').click();
    await page.getByPlaceholder('Ex.: iPhone 13 Pro').fill('iPhone 14');
    await page.locator('[data-secao="defeito"]').click();
    await page.locator('label:has-text("Defeito relatado") textarea').fill('Não liga após queda');
    await page.locator('[data-secao="checklist"]').click();
    await page.locator('[data-entrada="desligado"]').click();
    await expect(page.locator('[data-entrada="desligado"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-aviso-entrada]')).toContainText('A garantia sairá com ressalva');
    await page.getByLabel('Motivo de não ter sido testado').fill('sem imagem');
    // sem teste possível nada pode ser marcado como funcionando; "Liga" fica com defeito
    await expect(page.locator('div:has(> span:text-is("Tela / Display")) button[title^="Não é possível"]')).toBeDisabled();
    await expect(page.locator('div:has(> span:text-is("Liga")) button[title="Com defeito"]').locator('span.absolute')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Tudo OK' })).toBeDisabled();
    await expect(page.locator('[data-contagem="Funcionando"]')).toContainText('0');
    await page.locator('[data-secao="servicos"]').click();
    await page.getByRole('button', { name: 'Serviço / mão de obra' }).click();
    await page.locator('table input').first().fill('Troca do conector de carga');
    await page.getByRole('button', { name: 'Abrir OS e imprimir' }).click();
    const painel = page.getByRole('dialog', { name: /Impressões da OS/ });
    await painel.locator('[data-imprimir="os"]').click();
    await expect(page.frameLocator('iframe[title="preview"]').locator('body')).toContainText('Recebido desligado');
    await expect(page.frameLocator('iframe[title="preview"]').locator('.t-aviso').first()).toContainText('não se responsabiliza');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    let d = await db(page);
    const os = d.ordens.find((o: any) => o.aparelho.modelo === 'iPhone 14');
    expect(os).toMatchObject({ entrada: 'desligado', entradaObs: 'sem imagem' });
    expect(Object.values(os.checklist)).not.toContain('ok');
    // serviço pronto → garantia liberada com a ressalva de aparelho desligado
    await page.getByTitle('Pronta', { exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click();
    await page.getByRole('button', { name: 'Imprimir', exact: true }).click();
    await page.getByRole('dialog', { name: /Impressões da OS/ }).locator('[data-imprimir="garantia"]').click();
    const g = page.frameLocator('iframe[title="preview"]');
    await expect(g.locator('.aviso')).toContainText('Aparelho recebido DESLIGADO');
    await expect(g.locator('.aviso')).toContainText('(sem imagem)');
    await expect(g.locator('.aviso')).toContainText('não se responsabiliza por componentes e periféricos que não puderam ser testados');
    await expect(g.locator('.cobertura')).toContainText('A garantia cobre exclusivamente: Troca do conector de carga');
    await expect(g.locator('.cobertura')).toContainText('não puderam ser testados na entrada');
    await expect(g.locator('.e-ok')).toContainText('Não testado');
    d = await db(page);
    expect(d.ordens.find((o: any) => o.id === os.id).status).toBe('pronta');
  });

  test('kanban: arrastar muda o status e lista filtra por status', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/os');
    await page.getByRole('tab', { name: 'Kanban' }).click();
    await telaAssentada(page); // o quadro entra animado
    const card = page.locator('[draggable="true"]', { hasText: 'Moto G54' });
    const destino = page.locator('[data-coluna="em_reparo"]');
    await card.dragTo(destino);
    await expect(destino.locator('[draggable="true"]', { hasText: 'Moto G54' })).toBeVisible();
    const d = await db(page);
    expect(d.ordens.find((o: any) => o.aparelho.modelo === 'Moto G54').status).toBe('em_reparo');
    await page.locator('[data-secao="pronta"]').click();
    await expect(page).toHaveURL(/status=pronta/);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await page.getByPlaceholder(/Buscar por nº/).fill('iPhone 12');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await page.getByPlaceholder(/Buscar por nº/).fill('nada-encontrado-xyz');
    await expect(page.getByText('Nenhuma ordem encontrada')).toBeVisible();
  });

  test('ações rápidas da lista: imprimir, etiqueta e WhatsApp; sem reparo e cancelamento', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/os');
    const linha = page.locator('tbody tr').first();
    await linha.getByTitle('Etiqueta').click();
    const etq = page.frameLocator('iframe[title="preview"]');
    await expect(etq.locator('[data-etiqueta-os]')).toContainText('OS 0010');
    await expect(page.getByText('40mm × 60mm')).toBeVisible();
    await page.keyboard.press('Escape');
    await linha.getByTitle('WhatsApp').click();
    await expect.poll(async () => (await abertos(page)).length).toBeGreaterThan(0);
    await linha.click();
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar OS' }).click();
    await expect(page.locator('h1 + span, .chip').filter({ hasText: 'Cancelada' }).first()).toBeVisible();
    await expect(page.getByText('Avançar para')).toHaveCount(0);
  });

  test('dados não salvos são sinalizados e salvos', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/os');
    await page.locator('tbody tr').first().click();
    const salvar = page.getByRole('button', { name: 'Salvar', exact: true });
    await expect(salvar).toBeDisabled();
    await page.locator('[data-secao="defeito"]').click();
    await page.locator('textarea[placeholder^="Descreva o diagnóstico"]').fill('Laudo novo do técnico');
    await expect(page.getByText('Alterações não salvas')).toBeVisible();
    await salvar.click();
    await expect(page.getByText('Alterações não salvas')).toHaveCount(0);
    expect((await db(page)).ordens.some((o: any) => o.laudo === 'Laudo novo do técnico')).toBe(true);
  });
});
