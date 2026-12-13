# Memória do projeto — CellTech Pro

> **Claude: leia este arquivo inteiro antes de qualquer coisa.** Ele é a memória do projeto: o que o
> programa faz, como funciona por dentro, o que já foi feito, o que falta e como o dono gosta de trabalhar.
> Foi escrito para que uma conversa nova continue exatamente de onde a anterior parou, mesmo sem o histórico
> do chat (o dono vai formatar o computador). Mantenha-o atualizado ao final de cada etapa importante.

Última atualização: **23/10/2026** — escrita pelo Claude, que construiu e testou todo o código atual.

---

## 1. Quem é o dono e como trabalhar com ele

- **Dono do projeto:** criador original (GitHub `alanhama`). O projeto é **código aberto (licença MIT)**: qualquer
  pessoa pode usar, modificar e vender. É white-label e mantém o sistema de licença por CNPJ/CPF (opcional).
- **Não é programador.** Responda sempre em **português do Brasil**, linguagem simples, sem jargão; explique o
  que mudou "na tela" e o que ele precisa fazer. Use tabelas e listas curtas.
- Ele dita mensagens por voz: os textos chegam longos e com repetições — extraia os pedidos com cuidado.
- **Regras dele (não quebrar):**
  - Não remover funções existentes: melhorar, simplificar, organizar.
  - O código precisa estar **sempre no GitHub** (ramo `main` igual ao ramo de trabalho).
  - Testar tudo antes de enviar; dizer com honestidade o que não deu para testar (impressora real, Windows real).
  - Ele quer que **todo o código seja do Claude** (não do Codex). O histórico foi reiniciado num único commit
    em 16/10/2026 e de novo em 13/12/2026, quando o projeto foi aberto ao público (cópias completas guardadas
    pelo dono).
- **Impressoras de referência (testadas):** etiqueta **Elgin L42 Pro Full** (papel **40×60**, etiqueta impressa **na
  horizontal**), OS na térmica **Epson TM-T20X** (80 mm), garantia na **Epson L3250** (A4).

## 2. O que é o programa

**CellTech Pro** — sistema completo para loja de celulares: PDV, ordens de serviço (OS) com checklist e garantia,
estoque com IMEI, CRM com WhatsApp, financeiro/caixa, relatórios, base de diagnóstico de erros, restauração de
iPhone/Android, impressão white-label (etiqueta, OS, garantia, cupom, recibo, catálogo), assistente de IA que
opera o sistema, diagnóstico automático com envio de logs ao GitHub, atualização automática e **notas fiscais**
(NFC-e, NF-e e NFS-e por um emissor autorizado — ver `NOTAS-FISCAIS.md`).
- **Código aberto (MIT, 13/12/2026):** livre para usar, modificar e comercializar. Cada loja cadastra os próprios
  dados (CNPJ, certificado, tokens do emissor) e emite com a própria empresa.

- **Tecnologia:** Electron 33 + React 18 + Vite + TypeScript + Tailwind + zustand + framer-motion.
- **Roda como:** app de computador (Windows principal; também macOS/Linux) e, para testes, no navegador.
- **White-label:** nome, logo, cor, dados da loja e todos os documentos impressos saem com a marca da loja.
- **Visual:** inspirado no padrão Apple (claro/escuro, cor da marca, animações leves, modo "efeitos leves"
  automático em PC fraco). Todas as telas passam por auditoria de contraste WCAG AA nos testes.

## 3. Estado atual (25/10/2026)

- Versão no `package.json`: **1.0.0** (nenhuma versão publicada ainda).
- Repositório: `alanhama/SISTEMA-LOJA-CLAUDE-` (privado), ramos `main` e
  `claude/mobile-shop-management-system-5p1nu4` — sempre iguais.
- **Testes:** 124 unitários (Vitest, 11 arquivos — 32 do módulo fiscal) + 96 de ponta a ponta (Playwright: 82 no
  navegador e 14 no app Electron, incluindo `tests/electron/fiscal.spec.ts`, `fiscal-correcoes.spec.ts` e anexos
  de foto/PDF na IA). Todos passando em 26/10/2026.
- **Teste geral de 25/10/2026** (app de verdade, loja grande simulada: 1.500 produtos, 2.000 clientes, anos de
  OS/vendas, 500 notas): CNPJ, notas, IA, impressão, segurança e fluidez. Fluidez depois das correções: abrir até
  o login 0,8 s; login até o painel 0,25 s; telas assentam em ~0,33–0,43 s (inclui a transição de 0,26 s);
  digitação responde em ~35 ms; Catálogo deixou de travar ~1,7 s; memória da tela 123 → 57 MB.
- **Abas laterais (25/10/2026), mesma loja grande:** telas assentam em 0,34–0,41 s; **trocar de aba leva
  50–100 ms** (pior caso ~180 ms); Clientes caiu de 610 ms para ~90 ms (o Funil mostra 12 por etapa). Em PC 4×
  mais lento: telas 0,5–1,4 s e abas 0,15–0,5 s. Quase todas as telas cabem numa altura (≤ 1,1 tela em
  1366×768); um pouco maiores: OS nova (checklist/concluir ~1,3), Resumo da OS ~1,4, editor de impressão ~1,4,
  Notas fiscais › Empresa ~1,5 (formulário).
- **Notas fiscais:** prontas e testadas contra um **emissor simulado** (`tests/mock/focus-server.mjs`); **nenhuma
  emissão real feita ainda** (o computador do Claude bloqueia os sites da Focus/SEFAZ, e falta a conta da loja,
  certificado A1, IE/IM, CSC e o contador). Próximo passo real: homologação com os dados da loja do dono.
- **Não testado em hardware real:** impressão física (L42, TM-T20X, L3250), instalação real no Windows,
  microfone real, leitura do código de barras por leitor físico. O giro da etiqueta 40×60 precisa ser conferido
  na impressora (Impressoras › Etiqueta da OS › "Girar na impressão").

### Pendências que dependem do dono (GitHub) — ver `CONFIGURAR-GITHUB.md`
1. **GitHub Actions bloqueado** (todas as execuções falham em 2 s, sem máquina — provável cobrança/conta).
   Ele precisa abrir a execução, ler a anotação e resolver em github.com/settings/billing.
2. Criar os repositórios `celltech-pro-diagnosticos` (privado) e `celltech-pro-atualizacoes` (público).
   O Claude **não consegue** criá-los (403).
3. Criar os tokens e os segredos `CELLTECH_RELATORIOS_TOKEN` e `CELLTECH_PUBLICAR_TOKEN`.
4. Dar ao app Claude acesso ao repositório de diagnósticos.
5. Depois: "publique a versão" → gerar o primeiro instalador.

Enquanto isso não for feito, o envio de logs e a atualização automática estão prontos no código, mas inativos.

## 4. Telas e funções (o que o usuário vê)

Perfis: **Administrador, Gerente, Vendedor, Técnico** (menu e ferramentas da IA respeitam o perfil). Login por PIN.
Primeira abertura: assistente de configuração (loja, marca/logo/cor, administrador). Licença: 30 dias de teste;
chave derivada do CNPJ/CPF (`npm run licenca -- <CNPJ>`; **trocar `SEGREDO` em `src/lib/licenca.ts` e
`tools/gerar-licenca.mjs` antes de vender**).

**Organização das telas (25/10/2026):** todas as telas usam **abas laterais** (`AbasLaterais` em `ui.tsx`): a
lista de abas fica fixa à esquerda (com quantidades, cores de alerta e grupos) e o conteúdo da aba aparece à
direita com um deslize curto — o dono não quer páginas compridas de rolar ("como página da web"). Partes longas
dentro de uma aba usam **subabas** no topo (`SubAbas`, `?sub=` na URL). Listas grandes rolam dentro do próprio
quadro (cabeçalho da tabela fixo). Em janelas com menos de 1280 px as abas viram uma faixa no topo. Telas novas
devem seguir este padrão.

| Tela (rota) | O que faz |
|---|---|
| **Painel** (`/`) | Saudação e atalhos; abas: Visão geral (faturamento dia/mês, OS em andamento, prontas, receitas 30 dias), Ordens de serviço (recentes + por status), OS por situação (gráfico, administrador/gerente), Atenção (alertas), Mais vendidos, Estoque baixo; resumo com IA |
| **Vender / PDV** (`/pdv`, F2) | Busca/leitor de código de barras e IMEI, carrinho, desconto, garantia por item, aparelho na troca, pagamento misto (dinheiro, Pix, débito, crédito 1–12x com juros da maquininha, crediário), cupom |
| **Ordens de serviço** (`/os`, F3) | Abas: Em andamento, Atrasadas, Quadro (Kanban, arrastar), Todas e uma aba por situação (com quantidade; `?status=`); filtro por técnico, atraso pela hora, ações rápidas (imprimir, etiqueta, WhatsApp) |
| **OS** (`/os/:id`, `/os/nova`) | Abas laterais (numeradas na OS nova): Resumo (andamento, valores, entregar, WhatsApp, dados), Cliente, Aparelho (IMEI validado, senha PIN/texto ou **padrão Android desenhado**), Checklist de entrada (ligado / chegou desligado / sem condições de teste), Defeito (+ base de diagnóstico), Serviços e peças (do estoque, com **qualidade da peça** OLED/Incell/Diamond…), Fotos, Concluir (técnico, **saída prevista com botões +30 min…+7 dias**, garantia, urgente). Status: aberta → em análise → aguardando aprovação → aprovada → aguardando peça → em reparo → pronta → entregue (ou sem reparo/cancelada). Ao abrir: painel "Impressões da OS" (etiqueta, OS, garantia — a garantia só libera com a OS pronta). Entrega com pagamento. Na OS existente também: **Prazo e garantia**, **Nota fiscal** (NFS-e da mão de obra e NFC-e/NF-e das peças, separadas) e **Histórico** |
| **Vendas** (`/vendas`) | Abas: Hoje, Este mês, Mês passado, Escolher período, Todas, Canceladas, Resumo do período (formas de pagamento e vendedores). Histórico, reimpressão de cupom/recibo/garantia, cancelamento (avisa se há nota autorizada), CSV; painel **Nota fiscal** na venda (NFC-e/NF-e, imprimir, XML, consultar, cancelar, carta de correção, devolução) |
| **Clientes & CRM** (`/clientes`) | Abas: Todos, Leads em aberto, Aniversariantes, Inativos, Funil, Campanhas. Lista, ficha (histórico de compras/OS, interações), funil (lead → VIP/inativo), campanhas (aniversário, pós-venda) por WhatsApp |
| **Estoque** (`/estoque`) | Abas: **Peças** e **Acessórios** (filtro por tipo: telas, baterias, conectores, câmeras, flex, películas, capinhas, carregadores, cabos, fones…; qualidade OLED/Incell/Diamond; modelo em que serve), Aparelhos, Serviços, Todos; **Lista de pedidos**; Estoque baixo, Sem estoque; Movimentações, Fornecedores, Resumo. Peça da OS sai do estoque quando a OS fica pronta/entregue e volta se for cancelada/sem reparo ou tirada da OS. **Lista de pedidos**: peça de OS em aberto que falta no estoque (ou nem está cadastrada — botão "Peça que não tenho" na OS) entra sozinha como "Falta pedir" (estoque reservado para a OS mais antiga); a loja marca "Pedido feito", envia/copia a lista para o fornecedor (WhatsApp) e, quando chega, "Chegou" dá entrada (cadastra a peça nova) e liga a peça à OS. Também dá para pôr à mão (botão da cesta no produto). Comprar usado de pessoa física (termo, NF-e de entrada) |
| **Garantias** (`/garantias`) | Consulta por IMEI/cliente/número; abas Ativas, Vencendo, Expiradas, Todas, De serviços, De vendas; reimpressão |
| **Relatórios** (`/relatorios`) | Gráficos, comissões, mais vendidos, análise com IA |
| **Impressoras** (`/impressoras`) | Abas: Visão geral (para onde vai cada documento + testar), **uma aba para cada impressora**, e os modelos **Etiqueta da OS**, **Ordem de serviço**, **Garantia** (OS e garantia com subabas Editor livre / Blocos — ver seção 5) |
| **Notas fiscais** (`/notas-fiscais`, admin/gerente) | Abas por situação (todas, autorizadas, aguardando, com problema, canceladas), por tipo (NFC-e, NF-e, NFS-e) e Compras de usados; reimpressão, XML, histórico de cada nota, consultar pendentes |
| **Configurações** (`/configuracoes`, só admin) | Abas em grupos (Loja, Atendimento, Sistema) e subabas nas partes longas. Loja & marca (logo e cor, tema, dados), **Notas fiscais** (subabas O que falta — com "Resolver" —, Empresa, Quais notas, Emissor e certificado, Tributação, Teste e produção, Avançado; cadastro guiado pelo CNPJ, lista "O que falta", tokens no cofre, certificado, CSC, tributação do contador, nota de teste, liberar produção, revenda), IA, OS (termos, checklist, prazo, vias, imprimir senha), Garantias (prazos, termos por serviço), Vendas & taxas, Mensagens WhatsApp, Usuários, Ferramentas técnicas, Dispositivos e drivers, Relatórios de erro, Atualizações, Backup & dados, Licença |

Recursos globais: busca global (Ctrl+K), central de alertas (sino), tema claro/escuro, menu recolhível,
listas grandes com **"Mostrar mais"** (100 por vez — OS, vendas, clientes, estoque, garantias).

**Ajustar a tela (só administrador)** — botão de controles na barra de cima. Clicar em qualquer texto muda
tamanho/negrito de **todos os itens iguais** (ou "só este"); arrastar a borda direita das colunas; renomear menu,
abas e títulos; tamanho geral do programa (zoom da janela) e largura do menu. Salvo em `settings.interface`.

**Garantia por serviço:** termos próprios por tipo (troca de tela, bateria, conector…, editáveis); só os dos
serviços feitos vão para a garantia, com prazo próprio. A garantia também vem do **checklist de entrada**: cobre
só o serviço feito e ressalva itens com defeito/não testados (aparelho que chegou desligado gera aviso).

## 5. Impressão (parte que o dono mais usa e ajusta)

- Formatos: **A4**, **térmica 80/58 mm** (altura automática) e **etiqueta** (tamanho da impressora).
- Impressoras padrão (`defaultPrinters`): "Etiquetas — adesivo do aparelho" (**40×60**, etiqueta e etiqueta de
  preço), "Ordem de serviço — térmica 80mm", "Garantia — A4 alta qualidade". Cada documento vai para a sua
  impressora; impressão direta (silenciosa) opcional; central de impressão com prévia e PDF.
- **Reconhecimento automático** pelo nome do Windows (`src/lib/impressorasAuto.ts`): etiquetas (L42, Zebra,
  Argox…), térmica (TM-T, Elgin i9, Bematech…), A4 (resto; ignora PDF/XPS/OneNote). Na primeira abertura e
  sempre que uma impressora nova aparece no Windows, liga sozinha à etiqueta/OS/garantia que estiver sem
  impressora (aviso "Configurada sozinha para…").
- **Drivers:** `electron/dispositivos-catalogo.ts` identifica USB (VID/PID) e modelos conhecidos (TM-T20X,
  L3250, L42 Pro…) com link do driver oficial; "Procurar no Windows"; drivers `.inf` em `resources/drivers`
  são instalados pelo instalador (`build/installer.nsh`, pnputil). Nenhum driver de fabricante está incluído
  (licenças) — o dono pode baixar e incluir.
- **Editor livre** (`src/components/Designer.tsx` + `src/print/modelo.ts`), como editor de imagem:
  elementos em mm (texto, senha, código de barras, QR do WhatsApp, logo, linha, caixa); clicar escolhe e
  mostra **moldura de janela** (aba com nome e medida para arrastar, barrinhas nos lados = só a caixa, cantos =
  caixa e letra juntas); vários itens (Ctrl/Shift, laço, Ctrl+A) com alinhar; letra, tamanho, B/I/U,
  alinhamento, fundo preto, borda, cantos; "diminuir a letra sozinho"; camadas (esconder, frente/trás);
  desfazer/refazer; setas 0,5 mm (Shift 5 mm); guias de alinhamento; área segura da impressora; "Padrão";
  "Imprimir teste". Textos com informações entre chaves: `{cliente}`, `{telefone}`, `{aparelho}`,
  `{servico}`, `{qualidade_peca}`, `{valor}`, `{entrada_hora}`, `{saida}`, `{garantia_ate}`, `{termos_servico}`,
  `{via}`… (lista em `VARIAVEIS`). **Linha com informação vazia some** na impressão.
  - **Etiqueta:** sempre pelo editor livre. Começa **horizontal**; "Sentido" (horizontal/vertical) e
    "Girar na impressão" (automático = gira 90° se o papel estiver no outro sentido; ou 0/90/180/270°), com
    miniatura de como sai no papel. **Senha na lateral direita**: escrita (PIN/texto) ou **desenho do padrão
    numerado** (verde = início, anel duplo = fim). Código de barras estica na largura (bom em 203 dpi).
  - **OS e garantia em folha (A4):** usam o modelo livre quando "Usar este modelo" está ligado — liga sozinho
    na primeira edição. Térmica sempre usa o **modelo em blocos** (`src/print/blocos.ts`, editor
    `EditorImpressao.tsx`: arrastar blocos, títulos, tamanho, negrito, largura, ocultar).
- Documentos em `src/print/templates.ts` (OS, etiqueta, garantia de OS e de venda, cupom, recibo, etiqueta de
  produto, catálogo); `helpers.ts` (CSS base, código de barras, QR, desenho do padrão).

## 6. Assistente de IA (`src/ai/`)

- **Provedores** (`providers.ts`): Anthropic Claude (recomendado; padrão `claude-opus-5-5`), OpenAI, Google Gemini,
  OpenRouter, Groq, DeepSeek, Mistral, xAI, OpenCode Zen, Together, Cerebras, Fireworks, Moonshot, Ollama (local),
  LM Studio (local), Personalizado (OpenAI ou Anthropic).
- **Contas e limites** (`ContasIA.tsx`, `contas.ts`): várias contas conectadas ao mesmo tempo; modelos de cada uma em
  `settings.ia.catalogo` (atualizados ao abrir e a cada 6 h por `useAtualizacaoDasContas` no `App.tsx`); troca sozinha
  para a versão nova do mesmo modelo (`versoes.ts`, `settings.ia.atualizarModelo`); limites lidos dos cabeçalhos
  de rate limit em toda resposta (`limites.ts`, guardados só no `localStorage`); login do OpenRouter por OAuth PKCE
  (`electron/oauth.ts`). Login com assinatura de consumidor (ChatGPT Plus, Claude Pro, Gemini) **não** é feito:
  proibido pelos termos desses provedores.
- **Chaves** ficam no cofre do sistema operacional (Electron `safeStorage`, `electron/ai.ts`) — nunca no banco
  nem nos backups. No desktop as chamadas passam por um proxy do processo principal (`ai:fetch`).
- **Agente** (`agent.ts`, `llm.ts`): conversa com ferramentas, streaming, cache do prompt de sistema, resumo
  rápido, contexto da tela atual, tempo de resposta mostrado. Painel: `AssistantPanel.tsx` (Ctrl+J).
- **27 ferramentas** (`tools.ts`), respeitando o perfil do usuário; as de **escrita pedem confirmação**:
  painel_do_dia, buscar/detalhar OS, buscar/detalhar clientes, buscar_produtos, resumo_vendas, resumo_financeiro,
  relatorio_servicos, erros_recentes, relatar_problema, consultar_garantia, base_diagnostico, analisar_panic_log,
  validar_imei, simular_parcelamento, abrir_tela, imprimir_documento, criar_cliente, criar_ordem_servico,
  atualizar_ordem_servico, registrar_interacao_cliente, cadastrar_produto, ajustar_estoque,
  atualizar_preco_produto, lancar_financeiro, preparar_whatsapp. Opção de anonimizar dados enviados à IA.
- **+8 ferramentas fiscais** (`toolsFiscal.ts`) e a "skill" fiscal no prompt (`SKILL_FISCAL`): fiscal_situacao,
  fiscal_buscar_cnpj, fiscal_preencher_cadastro, fiscal_rascunho_perfil, fiscal_dados_produto,
  fiscal_endereco_cliente, fiscal_consultar_nota, fiscal_emitir_nota. A IA nunca vê tokens/certificado, nunca
  marca "contador confirmou" nem libera produção. Quando uma nota é rejeitada e a IA está ligada, o assistente
  abre sozinho, analisa e propõe a correção.
- **Anexos:** clipe 📎 (ou arrastar/colar) para mandar **foto ou PDF** (ex.: cartão CNPJ) ao assistente —
  Anthropic (blocos image/document) e compatíveis com OpenAI (image_url/file).
- O agente e a biblioteca do provedor só carregam na primeira mensagem (programa abre mais leve).
- **Recursos de IA nas telas** (`recursos.tsx`): diagnóstico da OS, textos (WhatsApp, descrições), insights.
- **Mensagem de voz** (`transcricao.ts`, `Microfone.tsx`): grava no microfone e transcreve por Whisper
  (padrão gratuito: Groq `whisper-large-v3-turbo`); envio automático opcional.
- Testes usam um servidor de IA simulado (`tests/mock/ia-server.mjs`, chave `chave-teste`).

## 7. App de computador (Electron, `electron/`)

- **Banco local:** JSON em `%APPDATA%\CellTech Pro\dados\celltech-db.json` (gravação atômica), **backup diário
  automático** (30 últimos em `backups/`), exportar/importar backup. Atualizar/reinstalar **não apaga** dados.
  No navegador o banco fica no `localStorage` (`celltech-db-v1`).
- **Registro de atividade** (`registro.ts`): `logs/app-AAAA-MM-DD.log` (30 dias) — início/fechamento, erros,
  lentidão, impressões, dispositivos, IA (tempo/status, nunca conteúdo), banco.
- **Relatórios de erro** (`relatorios.ts`, `relatorios-nucleo.ts`): erros viram issues `[Erro automático] … (CT-xxxxxxxx)`
  agrupadas por impressão digital; **não alterar o agrupamento** (muda os códigos CT-). Relatos do usuário
  (`[Relato]`) saem na hora. Dados pessoais e chaves removidos.
- **Diagnóstico automático** (`diagnostico.ts`): 2 min após abrir e a cada 6 h envia ao repositório privado
  `celltech-pro-diagnosticos`: `instalacoes/<id>/sobre.json` + atividade + travamentos (crash dumps).
  Token só tem acesso a esse repositório (ofuscado em `resources/relatorios/relatorios.json`, gerado no build
  por `tools/preparar-relatorios.mjs`, **ignorado pelo git**).
- **Atualização automática** (`atualizacoes.ts`, electron-updater): procura ao abrir e a cada 4 h em
  `celltech-pro-atualizacoes`; botão "Atualização disponível", notas de `build/notas-da-versao.md`, um clique
  baixa e instala. Workflow `.github/workflows/publicar-versao.yml` gera o instalador NSIS ao enviar a tag `vX.Y.Z`.
- **Dispositivos** (`dispositivos.ts`): monitora USB (Windows `Get-PnpDevice`, Linux sysfs, macOS) e impressoras
  do sistema; avisos de impressora sem driver, iPhone em DFU/Recovery, Android/EDL/MediaTek.
- **Restauração** (`devices.ts`, `firmware.ts`): libimobiledevice/idevicerestore/adb/fastboot; IPSW.
- **Notas fiscais** (`electron/fiscal/`): banco próprio `dados/fiscal.json` (+ `backups/fiscal/`), cofre de tokens
  `dados/fiscal-cofre.json` (DPAPI, separado do cofre da IA), emissor Focus NFe, preparação das notas a partir de
  venda/OS/compra, prevenção de duplicidade (referência idempotente, trava, consulta antes de reenviar), XML/PDF
  em `fiscal/<CNPJ>/<AAAA-MM>/`. Detalhes e limitações em `NOTAS-FISCAIS.md`.
- Variáveis para testes: `CELLTECH_USER_DATA`, `CELLTECH_DISPOSITIVOS_SIMULADOS`, `CELLTECH_IMPRESSORAS_SIMULADAS`,
  `CELLTECH_ATUALIZACAO_SIMULADA`, `CELLTECH_TESTE_MIDIA`, `CELLTECH_FOCUS_URL`/`CELLTECH_CONSULTA_URL` (só
  localhost), `CELLTECH_FISCAL_ESPERA_MS`, `CELLTECH_FISCAL_TIMEOUT_MS`, `CELLTECH_FISCAL_VARREDURA_MS`.

## 8. Mapa do código

- `src/App.tsx` (rotas, hosts globais) · `src/components/Layout.tsx` (menu, barra de cima)
- `src/pages/` uma tela por arquivo · `src/components/ui.tsx` (Modal, **AbasLaterais**/SubAbas/useSecoes, BarraSecoes
  (só no cadastro de produto), Tabs, Toggle, PageHeader, useLimite/MaisItens…)
- `src/lib/`: `types.ts` (modelo de dados: DB, Settings, OS, Venda…), `store.ts` (zustand, gravação automática),
  `defaults.ts`, `seed.ts` (dados de exemplo), `prazo.ts` (saída com hora "AAAA-MM-DDTHH:mm"; só data = fim do
  dia), `pecas.ts` (tipos de peça/acessório, baixa de peças da OS e cálculo da lista de pedidos — refeito sozinho a cada mudança
  em OS/produtos por um `subscribe` no fim de `store.ts`), `checklist.ts`, `garantiaServicos.ts`, `impressorasAuto.ts`, `interfaceAjuste.ts`, `alertas.ts`,
  `pdv.ts`, `licenca.ts`, `kb.ts`, `relatorios.ts` (captura de erros da interface), `bridge.ts` (API do desktop),
  `fiscal.ts` (notas: conversões venda/OS/compra → pedido, hooks de estado)
- `src/components/fiscal/`: `ConfigFiscal.tsx`, `NotaFiscalPainel.tsx`, `CompraUsado.tsx`, `EmitirTeste.tsx`,
  `EnderecoForm.tsx` · `src/pages/NotasFiscais.tsx` · `electron/fiscal/` (seção 7)
- `src/print/`: `templates.ts`, `modelo.ts`, `blocos.ts`, `helpers.ts`, `engine.tsx` (central), `acoes.ts`
- `src/ai/` (seção 6) · `electron/` (seção 7) · `tests/unit`, `tests/e2e`, `tests/electron`, `tests/mock`
- `CLAUDE.md` (instruções curtas e rotina de logs), `README.md`, `PROMPT.md` (especificação completa),
  `CONFIGURAR-GITHUB.md` (passo a passo do dono), `NOTAS-FISCAIS.md` (guia fiscal), `build/notas-da-versao.md`.

## 9. Como testar e publicar

```bash
npm install
npm run typecheck
npx vitest run
npm run build && npx playwright test --project=web
xvfb-run -a npx playwright test --project=desktop
```

- Rode **tudo** antes de enviar. `tests/e2e/varredura.spec.ts` audita contraste e cortes em todas as telas.
- **Datas:** vendas, OS e caixas guardam o instante em UTC (`nowISO()`); lançamentos guardam o dia local
  (`todayISO()`). Para saber o dia de uma venda/OS use `diaLocal()` (`format.ts`) — com `slice(0, 10)` o que
  acontece depois das 21h cai no dia seguinte. Os testes do navegador rodam em `America/Sao_Paulo`.
- **Abas:** conteúdo de aba é montado de novo a cada troca (estado local se perde; `autoFocus` só com
  `usePrimeiroDesenho`). Formulário com botão Salvar dividido em subabas usa `SubAbas manter` (como o fiscal).
  Linha extra dentro de célula de tabela: use `<p>` (três `<div>` irmãos viram "itens iguais" no Ajustar a tela).
- Sessão "manual" (exploratória) no app desktop com capturas: escreva um spec temporário em `tests/electron/`
  com `electron.launch` + `CELLTECH_USER_DATA` temporário, percorra as telas, tire fotos e apague o spec.
- Qualidade de impressão: gere PDF pela central (desktop, "Salvar PDF") e rasterize com `pdftoppm -r 203`.
- Publicar versão: ver `CLAUDE.md` (notas → `npm version patch` → push de `main`, ramo e tag).
- Instalador de teste do Windows gerado no Linux (sem o GitHub Actions): `apt-get install wine wine32:i386`
  (com `dpkg --add-architecture i386`), `wineboot --init`, `npm run build` e
  `xvfb-run -a npx electron-builder --win --x64 --publish never` → `release/CellTech Pro Setup X.Y.Z.exe`
  (sem assinatura digital: o Windows mostra o SmartScreen). Para conferir o modo instalado, empacote também
  `--linux dir` e abra com o Playwright (`executablePath`).
- Commits: terminar com `Co-Authored-By: Claude …` e `Claude-Session: …`; nunca colocar identificador de modelo
  no código; nunca subir tokens.

## 10. Linha do tempo do que foi feito (todas pelo Claude)

| Data | Etapa |
|---|---|
| 10/10 | Base (Electron, banco local, impressão white-label, OS, painel); sistema completo (PDV, catálogo, estoque, CRM, financeiro, diagnóstico, restauração iOS, impressoras); visual Apple, IA multi-provedor, suíte de testes; varredura de contraste |
| 15–16/10 | OS em seções de tela cheia, efeitos leves; detecção de USB e drivers; gráficos; IA mais rápida; relatórios de erro; diagnóstico automático e atualização automática; garantia por tipo de serviço; etiqueta configurável e impressoras automáticas; mensagens de voz |
| 16/10 | Editor de impressão (blocos arrastáveis) → **editor livre** (como editor de imagem) para etiqueta, OS e garantia; hora de entrada/saída e qualidade da peça; moldura de janela, vários itens, etiqueta horizontal com giro; revisão geral com correções (fontes com aspas na impressão, previsão da IA, alertas por minuto…) |
| 16/10 | **Ajustar a tela** (administrador), impressoras L3250/TM-T20X/L42 prontas, listas rápidas, código de barras mais largo; testes de fluidez (telas abrem em 60–210 ms mesmo com CPU 4× mais lenta) e de qualidade de impressão |
| 16/10 | Histórico do GitHub reenviado num único commit do Claude, a pedido do dono; este arquivo criado |
| 17–23/10 | **Módulo de notas fiscais** (Focus NFe): NFC-e, NF-e, NFS-e (nacional/municipal), compra de usado com NF-e de entrada, devolução, cancelamento, carta de correção, histórico, cofre de tokens, prontidão e liberação de produção, modo revenda; IA lê foto/PDF e preenche o cadastro, ferramentas fiscais; CPFs válidos na demonstração; IA carrega sob demanda |
| 25/10 | **Abas laterais em todas as telas** (pedido do dono: nada de página comprida): `AbasLaterais` + `SubAbas` com animação, uma aba por impressora, OS/Vendas/Estoque/Clientes/Garantias/Financeiro/Diagnóstico/Configurações/IA/Notas fiscais reorganizados; listas rolam dentro do quadro; desempenho (contagens memorizadas, Kanban e Funil 12 por coluna, listas crescem aos poucos); testes atualizados e varredura com as abas/subabas. Duas revisões independentes (com verificação) e correções: subaba seguia endereço velho, rascunho fiscal perdido ao trocar de subaba/empresa, gráfico "Ordens por status" sumido para o gestor, categoria + situação no Estoque, colunas escondidas repetidas na linha, foco do teclado, **vendas/receitas depois das 21h no dia errado** (Vendas, Caixa, Relatórios, IA, crediário) |
| 25/10 | **Teste geral no app** (CNPJ, notas, IA, impressão, segurança, fluidez) e correções: pagamento misto confirmava só com "Adicionar forma"; nota direto na janela "Venda concluída" do PDV; devolução aparecia fora da venda; botão de emitir repetido depois de rejeição; nota sem resposta agora é consultada sozinha ao abrir o app/venda; motivo real quando a Receita não acha o CNPJ; "O que falta" primeiro; dados da loja preenchidos pela empresa fiscal; confirmação do contador desfeita ao mudar o ISS; números da tela em teste marcados "(teste)"; arquivo fiscal danificado com "Restaurar a cópia automática" (a cópia do dia acompanha a última gravação); backup da loja leva as notas; token só vai ao endereço do emissor; venda vazia barrada; DANFE com imagens; Catálogo e listas mais leves; mensagens longas da IA não vazam da tela |
| 27/10 | **Instalador de teste 1.0.0 para Windows** gerado aqui (Linux + wine), conferido empacotado (abre, configura a loja e percorre as telas sem erros) e entregue ao dono para instalar no PC dele, com `COMO-INSTALAR.txt`. Sem envio de erros e sem atualização automática ativos (dependem do GitHub) |
| 30/10 | **Programa simplificado** (pedido do dono, foco em loja e parte fiscal; a assistência terá um programa próprio depois): saíram Painel (abre em Ordens de serviço), Guia rápido, Financeiro & Caixa, Restauração & Firmware, Diagnóstico de erros e Catálogo (telas, links, alertas de contas, ferramentas da IA de caixa/lançamento/panic, aba Ferramentas técnicas, documento de catálogo). Garantias ficam (dono confirma depois). **Estoque de peças** com tipos e **Lista de pedidos** automática pela OS; baixa/devolução de peças corrigida. Demonstração no navegador entra direto (`VITE_DEMO_DIRETO=1`) |
| 14/11 | **Contas de IA** (pedido do dono, inspirado na tela "Provedores" do app My Bot): aba Contas e limites em Configurações › IA (`src/ai/ContasIA.tsx`, `contas.ts`, `limites.ts`, `versoes.ts`). Contas conectadas em cartões com modelos (lista atualizada sozinha ao abrir e a cada 6 h, selo "novo") e limite (cabeçalhos de rate limit lidos no `aiFetch`; crédito do OpenRouter e saldo do DeepSeek); troca automática para a versão nova do mesmo modelo (`settings.ia.atualizarModelo`); **Entrar com a conta do OpenRouter** por OAuth PKCE oficial (`electron/oauth.ts`, retorno em http://localhost:3000/callback, chave direto no cofre); "Colar chave copiada" reconhece o provedor. Novos provedores: OpenCode Zen, Together, Cerebras, Fireworks, Moonshot. **Não** foi feito login com o plano pessoal do ChatGPT/Claude/Gemini (assinatura de consumidor): as regras desses provedores proíbem uso em programas de terceiros e podem bloquear a conta — explicado ao dono |

## 11. Ideias e próximos passos possíveis

- **Notas fiscais — homologação real:** com a loja do dono: conta Focus NFe, certificado A1, IE/IM, CSC da
  SEFAZ-BA, contador preenchendo os perfis; emitir NFC-e, NFS-e (e NF-e) de teste e corrigir o que a SEFAZ/
  prefeitura apontar. Depois: contingência offline da NFC-e, inutilização, IBS/CBS quando exigido.

- Conferir com o dono a impressão real (giro da etiqueta, margens da L42, corte da TM-T20X) e ajustar.
- Assim que o GitHub estiver configurado: publicar a v1.0.1, acompanhar o Actions, instalar na loja e ler os
  primeiros logs/issues no repositório de diagnósticos (rotina em `CLAUDE.md`).
- Antes de vender: trocar o `SEGREDO` da licença; considerar certificado de assinatura de código (aviso do
  Windows "Editor desconhecido").
- Drivers de fabricante no instalador, se o dono baixar e as licenças permitirem.
