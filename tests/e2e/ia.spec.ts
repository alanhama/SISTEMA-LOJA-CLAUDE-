import type { Page } from '@playwright/test';
import { test, expect, onboarding, ir, db, configurarIA, configurarTranscricao, falar, MOCK, login } from './helpers';

const painel = (page: Page) => page.getByTestId('painel-assistente');
async function perguntar(page: Page, texto: string) {
  // como um usuário real, espera a resposta anterior terminar (Enter é ignorado enquanto o assistente responde)
  await expect(page.getByRole('button', { name: 'Parar resposta' })).toHaveCount(0);
  const input = page.getByTestId('assistente-input');
  await input.fill(texto);
  await input.press('Enter');
}
const requisicoes = async (page: Page) => (await (await page.request.get(`${MOCK}/requests`)).json()) as { path: string; body: any }[];

test.describe('configuração da IA', () => {
  test('provedor, chave, busca de modelos e teste de conexão (Anthropic e OpenAI)', async ({ page }) => {
    await onboarding(page);
    // sem configuração o painel orienta a configurar
    await page.getByTestId('abrir-assistente').click();
    await expect(painel(page)).toContainText('Configure a inteligência artificial');
    await painel(page).getByRole('button', { name: 'Configurar agora' }).click();
    await expect(page.getByTestId('config-ia')).toBeVisible();
    await page.keyboard.press('Escape');

    for (const protocolo of ['anthropic', 'openai'] as const) {
      await configurarIA(page, { protocolo });
      await page.getByRole('button', { name: 'Buscar modelos' }).click();
      await expect(page.locator('[data-toast="success"]').last()).toContainText('2 modelo(s)');
      const opcoes = await page.getByTestId('select-modelo').locator('option').allInnerTexts();
      expect(opcoes).toEqual(expect.arrayContaining(protocolo === 'anthropic' ? ['claude-teste-1', 'claude-teste-2'] : ['gpt-teste', 'gpt-teste-mini']));
      await page.getByTestId('testar-ia').click();
      await expect(page.getByTestId('resultado-teste')).toHaveAttribute('data-ok', 'true');
      await expect(page.getByTestId('resultado-teste')).toContainText('resposta: “OK”');
    }
    // chave errada → mensagem clara
    await configurarIA(page, { protocolo: 'anthropic', chave: 'errada' });
    await page.getByTestId('testar-ia').click();
    await expect(page.getByTestId('resultado-teste')).toHaveAttribute('data-ok', 'false');
    await expect(page.getByTestId('resultado-teste')).toContainText('Chave de API inválida');
    // a chave nunca vai para o banco/backup
    const d = await db(page);
    expect(JSON.stringify(d)).not.toContain('chave-teste');
    expect(JSON.stringify(d)).not.toContain('errada');
    // remover chave
    await page.locator('[data-tab="chave"]').click();
    await page.getByRole('button', { name: 'Remover' }).click();
    await expect(page.getByTestId('status-chave')).toContainText('Nenhuma chave');
  });

  test('provedores pré-configurados preenchem URL e modelo recomendado', async ({ page }) => {
    await onboarding(page);
    await ir(page, '/configuracoes?aba=ia');
    await page.locator('[data-provedor="ollama"]').click();
    await expect(page.locator('label:has-text("URL base da API") input')).toHaveValue('http://localhost:11434/v1');
    await page.locator('[data-tab="chave"]').click();
    await expect(page.getByTestId('status-chave')).toContainText('Nenhuma chave');
    await page.locator('[data-tab="provedor"]').click();
    await page.locator('[data-provedor="gemini"]').click();
    await expect(page.locator('label:has-text("URL base da API") input')).toHaveValue(/generativelanguage\.googleapis\.com/);
    await page.locator('[data-provedor="anthropic"]').click();
    await expect(page.locator('label:has-text("Protocolo") select')).toBeDisabled();
    await page.locator('[data-tab="modelo"]').click();
    await expect(page.getByTestId('select-modelo')).toHaveValue('claude-opus-5-5');
    const d = await db(page);
    expect(d.settings.ia).toMatchObject({ provedor: 'anthropic', baseUrl: 'https://api.anthropic.com', modelo: 'claude-opus-5-5' });
  });
});

for (const protocolo of ['anthropic', 'openai'] as const) {
  test.describe(`assistente — protocolo ${protocolo}`, () => {
    test('consulta com ferramenta, streaming, tabela em Markdown e contexto da tela', async ({ page }) => {
      await onboarding(page);
      await configurarIA(page, { protocolo });
      await ir(page, '/os');
      await page.keyboard.press('Control+j');
      await perguntar(page, 'Quais ordens estão atrasadas?');
      await expect(painel(page).locator('[data-ferramenta="buscar_ordens_servico"]')).toHaveAttribute('data-status', 'ok');
      const resposta = painel(page).locator('[data-msg="assistente"]').last();
      await expect(resposta).toContainText('ordens de serviço');
      await expect(resposta.locator('table td').first()).toHaveText('Em andamento');
      if (protocolo === 'anthropic') await expect(painel(page)).toContainText('tokens');
      // o servidor simulado é compartilhado entre testes paralelos: localiza a requisição desta conversa
      const reqs = await requisicoes(page);
      const primeira = reqs.find((r) => r.path.endsWith(protocolo === 'anthropic' ? '/v1/messages' : '/chat/completions') && JSON.stringify(r.body?.messages || '').includes('Quais ordens estão atrasadas?'))!.body;
      const tools = protocolo === 'anthropic' ? primeira.tools.map((t: any) => t.name) : primeira.tools.map((t: any) => t.function.name);
      expect(tools).toEqual(expect.arrayContaining(['buscar_ordens_servico', 'criar_ordem_servico', 'resumo_financeiro']));
      const texto = JSON.stringify(primeira.messages);
      expect(texto).toContain('Tela aberta: /os');
      expect(texto).toContain('Admin Teste');
      // resumo rápido da loja vai junto (responde perguntas comuns sem rodada extra de ferramentas)
      expect(texto).toContain('Resumo rápido');
      expect(texto).toMatch(/prontas para retirada \d+/);
      // tempo até a primeira palavra e total ficam visíveis no rodapé
      await expect(painel(page).locator('[data-tempo-ia]')).toHaveText(/\d+(,\d)? s · \d+(,\d)? s/);
      if (protocolo === 'anthropic') {
        // a última mensagem de cada rodada marca o cache da conversa
        const ultima = primeira.messages[primeira.messages.length - 1];
        expect(ultima.content[ultima.content.length - 1].cache_control).toEqual({ type: 'ephemeral' });
        const depois = reqs.filter((r) => r.path.endsWith('/v1/messages') && JSON.stringify(r.body?.messages || '').includes('Quais ordens estão atrasadas?'));
        for (const r of depois) expect(JSON.stringify(r.body.messages).match(/cache_control/g)?.length).toBe(1);
      }
    });

    test('ação de escrita pede aprovação: aprovar cria o cliente; recusar não altera nada', async ({ page }) => {
      await onboarding(page);
      await configurarIA(page, { protocolo });
      await page.keyboard.press('Control+j');
      await perguntar(page, 'Cadastre o cliente novo, por favor');
      const card = painel(page).locator('[data-confirmacao="criar_cliente"]');
      await expect(card).toContainText('Cadastrar o cliente "Cliente IA Teste"');
      await card.getByRole('button', { name: 'Recusar' }).click();
      await expect(card).toHaveAttribute('data-status', 'recusada');
      await expect(painel(page).locator('[data-msg="assistente"]').last()).toContainText('não cadastrei');
      expect((await db(page)).clientes.some((c: any) => c.nome === 'Cliente IA Teste')).toBe(false);

      await perguntar(page, 'Cadastre de novo');
      const card2 = painel(page).locator('[data-confirmacao="criar_cliente"][data-status="pendente"]');
      await card2.getByRole('button', { name: 'Aprovar' }).click();
      await expect(painel(page).locator('[data-msg="assistente"]').last()).toContainText('cadastrado com sucesso');
      expect((await db(page)).clientes.find((c: any) => c.nome === 'Cliente IA Teste')).toMatchObject({ telefone: '11911112222', origem: 'Assistente IA' });
    });

    test('navegação pelo assistente, recusa do modelo, ferramenta inválida e nova conversa', async ({ page }) => {
      await onboarding(page);
      await configurarIA(page, { protocolo });
      await page.getByTestId('abrir-assistente').click();
      await perguntar(page, 'Abra a tela de estoque');
      await expect(page).toHaveURL(/#\/estoque/);
      await perguntar(page, 'Use uma ferramenta inexistente');
      await expect(painel(page).locator('[data-ferramenta="ferramenta_que_nao_existe"]')).toHaveAttribute('data-status', 'erro');
      await perguntar(page, 'Teste de entrada inválida');
      await expect(painel(page).locator('[data-ferramenta="criar_cliente"][data-status="erro"]')).toContainText('nome');
      await perguntar(page, 'Por favor recuse isto');
      await expect(painel(page)).toContainText('O modelo recusou esta solicitação.');
      await painel(page).getByRole('button', { name: 'Nova conversa' }).click();
      await expect(painel(page)).toContainText('Como posso ajudar?');
      await page.keyboard.press('Escape');
      await expect(painel(page)).toHaveCount(0);
    });

    test('parar uma resposta longa', async ({ page }) => {
      await onboarding(page);
      await configurarIA(page, { protocolo });
      await page.keyboard.press('Control+j');
      await perguntar(page, 'Responda algo lento');
      await expect(painel(page).locator('[data-msg="assistente"]')).toBeVisible();
      await painel(page).getByRole('button', { name: 'Parar resposta' }).click();
      await expect(painel(page)).toContainText('Resposta interrompida.');
      await expect(page.getByTestId('assistente-input')).toBeEnabled();
    });

    test('foto e PDF anexados chegam ao modelo (cartão CNPJ)', async ({ page }) => {
      await onboarding(page);
      await configurarIA(page, { protocolo });
      await page.keyboard.press('Control+j');
      // PNG 1x1 e um PDF mínimo
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
      const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
      await page.getByTestId('assistente-anexo').setInputFiles([
        { name: 'cartao-cnpj.png', mimeType: 'image/png', buffer: png },
        { name: 'cartao-cnpj.pdf', mimeType: 'application/pdf', buffer: pdf },
      ]);
      await expect(painel(page).locator('[data-anexos]')).toContainText('cartao-cnpj.pdf');
      await perguntar(page, 'Cadastre minha empresa com estes documentos');
      await expect(painel(page).locator('[data-anexo-enviado]')).toHaveCount(2);
      await expect(painel(page).locator('[data-msg="assistente"]').last()).toContainText('Recebi 2 anexo(s)');
      await expect(painel(page).locator('[data-msg="assistente"]').last()).toContainText('image:image/jpeg:ok');
      await expect(painel(page).locator('[data-msg="assistente"]').last()).toContainText('document:application/pdf:ok');
      await expect(painel(page).locator('[data-anexos]')).toHaveCount(0);
    });
  });
}

test.describe('recursos de IA nas telas', () => {
  test('assistente relata problema ao desenvolvedor e monta relatório de serviços', async ({ page }) => {
    await onboarding(page);
    await configurarIA(page, { protocolo: 'anthropic' });
    await page.keyboard.press('Control+j');
    await perguntar(page, 'A impressão da etiqueta deu erro');
    await expect(painel(page).locator('[data-ferramenta="erros_recentes"]')).toHaveAttribute('data-status', 'ok');
    const card = painel(page).locator('[data-confirmacao="relatar_problema"]');
    await expect(card).toContainText('Impressão da etiqueta não responde');
    await card.getByRole('button', { name: 'Aprovar' }).click();
    await expect(painel(page).locator('[data-msg="assistente"]').last()).toContainText('Relatei o problema ao desenvolvedor');
    await perguntar(page, 'Monte o relatório de serviços do mês');
    await expect(painel(page).locator('[data-ferramenta="relatorio_servicos"]')).toHaveAttribute('data-status', 'ok');
    await expect(painel(page).locator('[data-msg="assistente"]').last()).toContainText(/foram abertas \d+ OS/);
    await page.keyboard.press('Escape');
    // na versão web o relato fica registrado no navegador
    await ir(page, '/configuracoes?aba=relatorios');
    await expect(page.locator('[data-lista-relatorios] [data-relatorio="relato"]')).toContainText('Impressão da etiqueta não responde');
  });

  test('mensagem de voz: grava no microfone, transcreve (Whisper) e envia', async ({ page }) => {
    await onboarding(page);
    await configurarIA(page, { protocolo: 'anthropic' });
    await configurarTranscricao(page);
    await page.locator('[data-testar-transcricao]').click();
    await expect(page.getByText('Transcrição pronta')).toBeVisible();
    await page.keyboard.press('Control+j');
    // 1) texto fica no campo para conferir
    await falar(page);
    await expect(page.getByTestId('assistente-input')).toHaveValue('Quais ordens estão atrasadas?', { timeout: 15_000 });
    const req = (await requisicoes(page)).filter((r) => r.path.endsWith('/audio/transcriptions')).pop()!.body;
    expect(req).toMatchObject({ multipart: true, model: 'whisper-1', language: 'pt', arquivo: expect.stringMatching(/^mensagem\.(webm|ogg|m4a)$/) });
    expect(req.prompt).toContain('IMEI');
    expect(req.bytes).toBeGreaterThan(1000);
    await page.getByTestId('assistente-input').press('Enter');
    await expect(painel(page).locator('[data-ferramenta="buscar_ordens_servico"]').last()).toHaveAttribute('data-status', 'ok');
    // 2) cancelar não transcreve
    const antes = (await requisicoes(page)).filter((r) => r.path.endsWith('/audio/transcriptions')).length;
    await painel(page).locator('[data-microfone="parado"]').click();
    await expect(painel(page).locator('[data-gravando]')).toBeVisible();
    await painel(page).getByRole('button', { name: 'Cancelar gravação' }).click();
    await expect(painel(page).locator('[data-microfone="parado"]')).toBeVisible();
    expect((await requisicoes(page)).filter((r) => r.path.endsWith('/audio/transcriptions')).length).toBe(antes);
    // 3) envio automático
    await page.keyboard.press('Escape');
    await configurarTranscricao(page, { enviarAutomatico: true });
    await page.keyboard.press('Control+j');
    await page.getByRole('button', { name: 'Nova conversa' }).click();
    await falar(page);
    await expect(painel(page).locator('[data-msg="usuario"]').last()).toHaveText('Quais ordens estão atrasadas?', { timeout: 15_000 });
    await expect(painel(page).locator('[data-ferramenta="buscar_ordens_servico"]').last()).toHaveAttribute('data-status', 'ok');
  });

  test('diagnóstico da OS aplica laudo e adiciona peças/serviços', async ({ page }) => {
    await onboarding(page);
    await configurarIA(page, { protocolo: 'anthropic' });
    await ir(page, '/os');
    await page.locator('tbody tr', { hasText: 'iPhone XR' }).click();
    await page.locator('[data-secao="defeito"]').click();
    await page.getByTestId('diagnosticar-ia').click();
    const res = page.getByTestId('diagnostico-resultado');
    await expect(res).toContainText('Flex de carga danificado');
    await expect(res).toContainText('Medir consumo com fonte');
    await res.getByRole('button', { name: 'Adicionar' }).first().click();
    await res.getByRole('button', { name: 'Adicionar' }).first().click();
    await expect(res.getByRole('button', { name: 'Adicionado' })).toHaveCount(2);
    await page.getByRole('button', { name: 'Usar laudo sugerido' }).click();
    await expect(page.locator('textarea[placeholder^="Descreva o diagnóstico"]')).toHaveValue(/substituição do flex/);
    await page.locator('[data-secao="servicos"]').click();
    await expect(page.locator('table tbody tr')).toHaveCount(2);
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    const os = (await db(page)).ordens.find((o: any) => o.aparelho.modelo === 'iPhone XR');
    expect(os.itens.map((i: any) => i.descricao)).toEqual(['Flex de carga', 'Mão de obra troca de flex']);
  });

  test('laudo, anúncio de produto, insights de relatórios e panic com IA (OpenAI)', async ({ page }) => {
    await onboarding(page);
    await configurarIA(page, { protocolo: 'openai' });
    await ir(page, '/os');
    await page.locator('tbody tr').first().click();
    await page.locator('[data-secao="defeito"]').click();
    await page.getByRole('button', { name: 'Redigir laudo' }).click();
    await expect(page.locator('textarea[placeholder^="Descreva o diagnóstico"]')).toHaveValue(/Realizada a análise técnica/);
    await ir(page, '/estoque');
    await page.locator('tbody tr', { hasText: 'iPhone 13 128GB' }).getByTitle('Editar').click();
    await page.getByRole('dialog').locator('[data-secao="catalogo"]').click();
    await page.getByRole('button', { name: 'Escrever anúncio com IA' }).click();
    await expect(page.getByRole('dialog').locator('textarea')).toHaveValue(/Aparelho impecável/);
    await page.keyboard.press('Escape');
    await ir(page, '/relatorios');
    await page.locator('[data-secao="ia"]').click();
    await page.getByTestId('gerar-ia').click();
    await expect(page.getByTestId('texto-ia').locator('h3')).toHaveText('Resumo');
    await expect(page.getByTestId('texto-ia')).toContainText('Reforçar estoque');
    await ir(page, '/diagnostico?aba=panic');
    await page.getByRole('button', { name: 'Exemplo' }).click();
    await page.getByTestId('gerar-ia').click();
    await expect(page.getByTestId('texto-ia')).toContainText('flex de carga');
  });

  test('recursos desligados somem das telas e vendedor não recebe ferramentas de gestão', async ({ page }) => {
    await onboarding(page);
    await configurarIA(page, { protocolo: 'anthropic' });
    await page.locator('[data-tab="recursos"]').click();
    await page.getByRole('switch', { name: 'Diagnóstico na OS' }).click();
    await ir(page, '/os');
    await page.locator('tbody tr').first().click();
    await expect(page.getByTestId('diagnosticar-ia')).toHaveCount(0);
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('button', { name: /Carla/ }).click();
    await login(page, '1111');
    await page.keyboard.press('Control+j');
    await perguntar(page, 'Olá, aqui é a vendedora Carla');
    await expect(painel(page).locator('[data-msg="assistente"]').last()).toContainText('Você disse');
    const body = (await requisicoes(page)).find((r) => JSON.stringify(r.body?.messages || '').includes('aqui é a vendedora Carla'))!.body;
    const nomes = body.tools.map((t: any) => t.name);
    expect(nomes).not.toContain('resumo_financeiro');
    expect(nomes).not.toContain('lancar_financeiro');
    expect(nomes).toContain('buscar_clientes');
  });
});
