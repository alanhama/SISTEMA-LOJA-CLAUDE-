# Prompt mestre — Sistema para loja de assistência técnica e venda de celulares

> Use este prompt com uma IA de programação (ex.: Claude Code) para gerar, evoluir ou recriar o sistema.
> Ele descreve **o que** construir, **como** construir e **como validar**. O código deste repositório
> (CellTech Pro) é uma implementação completa deste prompt.

---

## 1. Papel e objetivo

Você é um engenheiro de software sênior e designer de produto especializado em sistemas de gestão
para varejo e assistência técnica. Construa um **software desktop completo, white-label e pronto para
revenda** para lojas que **vendem celulares** e **prestam assistência técnica** (conserto de
smartphones, tablets, relógios e notebooks).

O sistema **não pode ser genérico**: deve resolver o dia a dia real de uma loja de celulares no Brasil
— ordem de serviço com checklist e senha/padrão, venda de aparelho com IMEI, troca de aparelho usado,
parcelamento no cartão com juros da maquininha, garantia, WhatsApp, etiquetas, várias impressoras,
diagnóstico técnico e restauração de iPhone.

Idioma de toda a interface, documentos e mensagens: **português do Brasil**. Moeda: **R$**.
Datas: **dd/mm/aaaa**.

## 2. Requisitos de produto (white-label para revenda)

1. **Assistente de primeira execução** (onboarding) em etapas: boas-vindas → dados da loja → marca
   (upload da logo + cor principal + prévia do documento impresso) → criação do administrador com PIN
   → opção de carregar dados de demonstração.
2. **Logo e nome personalizáveis** pelo comprador: aparecem na barra lateral, na tela de login e em
   **todos os documentos impressos** (OS, etiqueta, garantia, cupom, recibo, catálogo).
3. **Cor principal personalizável** que recolore toda a interface (variáveis CSS) e os documentos.
   Qualquer cor escolhida deve continuar legível: derive automaticamente a cor do texto sobre a marca
   e a variante da marca usada como texto (contraste mínimo 4,5:1, WCAG AA) nos temas claro e escuro.
4. Tema **claro / escuro totalmente preto (OLED, sem cinza) / automático**.
5. **Licenciamento**: 30 dias de avaliação; ativação por chave vinculada ao CNPJ/CPF do comprador;
   script do fornecedor para gerar chaves (`npm run licenca -- <CNPJ>`).
6. **Usuários com PIN** e perfis: Administrador, Gerente, Vendedor, Técnico — menus e telas
   filtrados por permissão. Comissão de vendas (%) e de serviços (% sobre o lucro) por usuário.

## 3. Módulos obrigatórios

### 3.1 Painel (dashboard)
- Saudação, atalhos (Nova OS, Vender, Diagnóstico, Restaurar iPhone).
- KPIs: faturamento do dia e do mês, lucro bruto, OS em andamento, OS prontas, estoque baixo.
- Gráfico de receitas (vendas × serviços) dos últimos 30 dias; rosca de OS por status.
- Lista de OS recentes, ranking de produtos do mês, itens com estoque baixo.
- Central de **alertas**: OS prontas há +7 dias, OS atrasadas, contas vencendo, aniversariantes,
  lembretes do CRM.

### 3.2 Ordens de serviço (núcleo do sistema)
- Numeração sequencial. Visões **Lista** (filtros por status/técnico/busca) e **Kanban** com
  arrastar-e-soltar entre etapas.
- Status: Aberta → Em análise → Aguardando aprovação (orçamento) → Aprovada → Aguardando peça →
  Em reparo → Pronta → Entregue; além de Sem reparo e Cancelada. Histórico com data/usuário.
- Cadastro: cliente (busca ou cadastro rápido), tipo de aparelho, marca/modelo com sugestões,
  cor, **IMEI com validação Luhn** e link de consulta de aparelho impedido, nº de série,
  **senha** (PIN, alfanumérica ou **padrão Android desenhado em grade 3×3**), acessórios deixados,
  estado físico.
- **Checklist de entrada** configurável com 3 estados (OK / defeito / não testado).
- Defeito relatado com "chips" de defeitos comuns; **laudo técnico** com inserção a partir da base de
  diagnóstico.
- Serviços e **peças do estoque** (baixa automática quando a OS fica pronta), desconto, custo e lucro
  estimado, sinal/adiantamento, prazo de entrega, prioridade urgente, garantia em dias, fotos do
  aparelho, observações internas.
- Ações: imprimir OS (2 vias), etiqueta, termo de garantia; mensagens de WhatsApp prontas
  (OS aberta, orçamento, pronto para retirada, pós-entrega); **Entregar e receber** com pagamento.

### 3.3 PDV (ponto de venda)
- Busca por nome, **código de barras (leitor)**, SKU ou **IMEI**; aparelhos serializados vendidos
  por unidade.
- Item avulso, desconto com limite por perfil, garantia por item.
- **Aparelho na troca** (trade-in): abate do total e entra no estoque como seminovo em triagem.
- Pagamento **múltiplo** (dinheiro com troco, Pix, débito, crédito, crediário), **simulador de
  parcelas 1–12x com juros da maquininha repassados** (total = valor / (1 − taxa)).
- Pós-venda: cupom térmico, recibo A4, termo de garantia, mensagem de agradecimento.

### 3.4 Vendas
Histórico com filtros por período, detalhes, reimpressão, cancelamento (estorna estoque e
financeiro), exportação CSV, KPIs (faturamento, ticket médio, lucro).

### 3.5 Catálogo de vendas
Vitrine com fotos, condição (novo/seminovo/vitrine/recondicionado), capacidade, cor, saúde da
bateria, garantia, preço à vista e parcelado; filtros; **anúncio pronto para WhatsApp**;
**catálogo em PDF/impressão** com a logo; etiqueta de preço.

### 3.6 Estoque
Produtos por categoria (aparelho, acessório, peça, serviço), SKU automático, EAN, IMEI 1/2, série,
fotos, custo/preço/margem, mínimo, localização, fornecedor. Entradas (com custo médio e lançamento
de despesa), saídas/perdas, ajustes, histórico de movimentações, fornecedores, exportação CSV.

### 3.7 Clientes & CRM
Cadastro completo, métricas (total gasto, compras, OS), **linha do tempo** unificada (compras, OS,
anotações, ligações, visitas, WhatsApp), **lembretes com data**, **funil Kanban**
(Lead → Negociação → Cliente → Recorrente → VIP → Inativo), campanhas: aniversariantes do mês e
inativos há +120 dias com envio de WhatsApp em um clique.

### 3.8 Financeiro & Caixa
Abertura de caixa com troco, sangria, suprimento, fechamento com conferência (sobra/falta),
resumo por forma de pagamento; receitas/despesas; contas a pagar e a receber (crediário).

### 3.9 Relatórios
Período livre: vendas, serviços, despesas, lucro líquido estimado, recebimentos por forma de
pagamento, modelos que mais entram na assistência, **comissões por colaborador**, produtos e
serviços mais vendidos; exportação CSV.

### 3.10 Garantias
Consulta rápida por **IMEI, cliente ou número** de todas as garantias (OS e vendas): ativas,
vencendo em 15 dias, expiradas; reimpressão do termo.

### 3.11 Diagnóstico de erros
- **Base de conhecimento** pesquisável: erros de restauração do iTunes/Finder/3uTools
  (1, 9, 14, 53, 56, 4005, 4013, 3194, 0xE8000015…), problemas Android (FRP, bootloop, dm-verity,
  Odin, Xiaomi "system destroyed"…) e sintomas (não liga, não carrega, Face ID, touch fantasma…),
  com causas prováveis, procedimento e gravidade. O usuário pode cadastrar entradas próprias.
- **Analisador de panic log do iPhone** (`panic-full` / `.ips`): extrai o `panicString`, ignora a
  lista de kexts, identifica padrões (Missing sensor mic1/mic2/Prs0/TG0B, thermalmonitord, I²C,
  AOP, ANS/NAND, SEP, baseband, WDT, SMC, PMU, Tristar/Hydra, DCP, áudio, Wi-Fi) e aponta o
  **componente suspeito** e o que fazer.
- **Verificador de IMEI** (Luhn, TAC/serial/dígito) e links para consulta de aparelho impedido.

### 3.12 Restauração & Firmware (app desktop)
- **Aparelhos conectados por USB** (atualização automática): iOS via libimobiledevice
  (`idevice_id`, `ideviceinfo`), modo Recovery/DFU via `irecovery`, Android via `adb`/`fastboot`.
  Exibir modelo comercial (ProductType → nome), iOS/build, IMEI, série, ECID, ativação, carga.
- **Saúde da bateria do iPhone** (ciclos, capacidade de projeto × atual) via `idevicediagnostics`.
- **Extrair panic logs** via `idevicecrashreport` e enviar ao analisador.
- Entrar/sair do modo Recovery; reiniciar Android em recovery/bootloader; abrir OS a partir do
  aparelho detectado.
- **Restauração de iPhone/iPad** com `idevicerestore` (restaurar apagando ou atualizar mantendo
  dados), log em tempo real e barra de progresso, cancelamento.
- **Biblioteca de firmwares (IPSW)** usando a API pública `api.ipsw.me/v4`: lista por modelo com
  indicação de **assinado/não assinado**, download com progresso, **verificação SHA1**, exclusão.
- **Download automático**: modelos monitorados; a cada 6 h baixa a versão assinada mais recente
  ausente na biblioteca.
- Guia de **DFU/Recovery** por família de iPhone e aviso sobre Bloqueio de Ativação.

### 3.13 Impressoras (várias ao mesmo tempo)
- Cadastro de **N impressoras**, cada uma com: apelido, impressora do sistema (lista detectada),
  tipo (**A4**, **térmica 80 mm**, **térmica 58 mm**, **etiquetas** com tamanhos 50×30, 40×25,
  60×40, 100×50, personalizado), margem, cópias, **impressão direta silenciosa**, ativa.
- Cada impressora recebe os **tipos de documento** que imprime: OS, etiqueta de OS, garantia,
  cupom, recibo A4, etiqueta de preço, catálogo. Painel "para onde vai cada documento".
- **Central de impressão** com pré-visualização, escolha da impressora e do layout
  (A4 / térmica / etiqueta), salvar em PDF; botão **imprimir teste** com dados fictícios.
- Documentos com logo, dados da loja, **código de barras** (Code128) e **QR Code do WhatsApp** da
  loja. Altura automática para bobina contínua.
- **Editor livre de impressão** (etiqueta da OS, OS e garantia em folha), como um editor de imagem:
  elementos posicionados em mm (texto, senha, código de barras, QR, logo, linha, caixa); o item escolhido
  ganha moldura de janela (aba para arrastar, barrinhas nos lados, cantos que escalam a letra), seleção
  múltipla (Ctrl/Shift, laço) com alinhar; etiqueta horizontal/vertical com giro na impressão
  (automático ou 0/90/180/270°); que se arrastam, redimensionam pelas alças, mudam de letra/tamanho/negrito/itálico/sublinhado/alinhamento,
  borda e fundo preto; textos com informações da OS entre chaves (`{cliente}`, `{servico}`,
  `{qualidade_peca}`, `{entrada_hora}`, `{saida}`…), linhas vazias somem; desfazer/refazer, setas,
  Delete, Ctrl+D, guias de alinhamento, camadas (esconder, frente/trás), voltar ao padrão, imprimir
  teste. Senha na lateral direita: texto, ou desenho do padrão numerado (início verde, fim com anel).
- **Prazo com hora**: entrada registrada na abertura da OS; saída escolhida por botões (30 min, 40 min,
  1 h, 2 h, 4 h, 1/2/3/7 dias) ou data e hora; atraso conta a hora. **Qualidade da peça** (OLED,
  Incell, Diamond…) no estoque e nos itens da OS.

### 3.14 Configurações
Loja & marca, OS (prazo, vias, imprimir senha, itens do checklist, termos), garantias (prazos e
termos), vendas & taxas (débito, crédito 1–12x, parcelas sem juros, desconto máximo), modelos de
mensagens WhatsApp com variáveis (`{cliente} {os} {aparelho} {valor} {servicos} {garantia} {loja}`),
usuários, caminhos das ferramentas, inteligência artificial, backup/restauração, demonstração/limpeza, licença.

### 3.14b Garantia gerada pelo checklist e as três impressões da OS
- Checklist de entrada com **condição do aparelho**: ligado (testa cada função: funcionando / com defeito /
  não testado), **chegou desligado** ou **sem condições de teste** (nenhum item pode ser "funcionando"; motivo
  opcional).
- A **garantia** é gerada a partir disso: quadro "funcionando / com defeito / não testado na entrada", cobertura
  **somente do serviço executado** (que permanece coberto mesmo se o item constar como não testado) e, quando o
  aparelho chegou desligado ou sem teste, **aviso em destaque** de que a loja não se responsabiliza pelo que não
  pôde ser testado. A OS impressa também mostra a condição de entrada.
- **Garantia por tipo de serviço**: termos configuráveis (nome, palavras-chave, prazo, texto) para troca de tela,
  bateria, conector, câmera, placa e software; a garantia imprime só os termos dos serviços/peças da OS (um bloco
  com prazo e validade para cada), depois as condições gerais (opcional). Sem termo reconhecido, vale o geral.
- Ao abrir a OS, painel com **3 impressões**: **etiqueta** (adesivo do aparelho), **ordem de serviço** e
  **garantia** (bloqueada até o serviço ficar pronto). Impressoras padrão: etiqueta 50×30, OS térmica 80mm,
  garantia A4. O "imprimir teste" usa a impressora em que se clicou.

### 3.15 Inteligência artificial (opcional, qualquer provedor)
- **Provedores**: Anthropic Claude (recomendado), OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek,
  Mistral, xAI, **Ollama e LM Studio locais** e **Personalizado** (URL base + protocolo OpenAI ou
  Anthropic). O lojista cola a chave, clica em **Buscar modelos** (lista da conta), escolhe o modelo
  ou digita o identificador e usa **Testar conexão** (mostra latência e mensagens de erro claras:
  chave inválida, modelo inexistente, limite, sem crédito, sem conexão).
- **Assistente** em painel lateral (`Ctrl+J`), com streaming, Markdown (tabelas), botão parar,
  sugestões conforme o perfil do usuário e consciência da tela atual. Usa **chamada de ferramentas** sobre os dados do
  sistema: consultas (painel do dia, OS, clientes, produtos, vendas, financeiro, garantias, base de
  erros, panic log, IMEI, parcelamento) e ações (abrir OS, cadastrar cliente/produto, atualizar OS,
  ajustar estoque e preço, lançar no financeiro, registrar interação no CRM, preparar WhatsApp,
  imprimir, navegar).
- **Segurança**: ferramentas filtradas pelo perfil de quem está logado; ações que alteram dados exigem
  **confirmação** em cartão (configurável); opção de mascarar CPF/telefone/e-mail; chave guardada no
  cofre do sistema operacional (desktop) e **nunca** no banco ou nos backups; chamadas feitas pelo
  processo principal (sem CORS).
- **Recursos contextuais**: diagnóstico da OS (causas, testes, peças do estoque sugeridas, laudo),
  redação de laudo, explicação de panic log / erro de restauração, descrição de anúncio, análise dos
  relatórios com ações recomendadas.
- Com Claude na API oficial: SDK oficial, streaming, cache de prompt no system prompt, esforço
  configurável, fallback do servidor para modelos sobrecarregados; histórico apenas acrescentado.

### 3.14c Telas em seções, dispositivos e drivers
- Telas longas organizadas em **seções de tela cheia** com barra clicável (✓ completa, ponto laranja = pendente),
  endereço da seção na URL (`?s=`) e botões fixos **Voltar / Próximo**. OS nova: Cliente → Aparelho → Checklist →
  Defeito → Serviços → Fotos → Concluir (validação leva à seção que falta). OS existente começa no **Resumo** com o
  **andamento do serviço** em linha do tempo e "Avançar para…". Também em seções: ficha do cliente, cadastro de
  produto e relatórios. Nenhuma função removida.
- **Efeitos visuais** Automático/Completos/Leves: no modo leve (automático em PCs modestos) sem backdrop-filter,
  sem cascata e sem animação de gráficos; transições só com opacidade/translação (GPU).
- **Monitor de dispositivos** (desktop): varre USB (Windows `Get-PnpDevice`, macOS `system_profiler`, Linux sysfs)
  e impressoras do sistema; identifica pelo VID/PID (impressoras Epson/Zebra/Brother/HP/Canon/Bematech/Argox,
  iPhone normal/DFU/Recovery, Android, Qualcomm EDL 9008, MediaTek download) e indica se há driver.
- **Aviso ao conectar** com a ação certa: instalar driver incluído (pnputil elevado), procurar no Windows
  (`pnputil /scan-devices`), baixar do fabricante (só https), restaurar iPhone, ou usar a impressora nova para
  etiqueta/OS/garantia. Configurações › Dispositivos e drivers lista tudo e reinstala os drivers.
- **Instalador NSIS** por máquina registra os drivers de `resources/drivers` (manifesto `drivers.json`).

## 4. Arquitetura e tecnologia

- **Electron** (processo principal em TypeScript) + **React 18 + Vite + TypeScript** + **Tailwind CSS**
  + **zustand** (estado) + **recharts** (gráficos) + **lucide-react** (ícones) + **JsBarcode** +
  **qrcode**.
- Segurança do Electron: `contextIsolation: true`, `nodeIntegration: false`, API exposta via
  `preload` (`window.celltech`), links externos abertos no navegador padrão.
- **Banco local em JSON** no diretório de dados do usuário, escrita atômica, **backup automático
  diário** (30 últimos), exportar/importar backup. No navegador, fallback em `localStorage`
  (o app também roda como demonstração web).
- Impressão: HTML gerado → janela oculta → `webContents.print({ deviceName, silent, pageSize })`
  ou `printToPDF`. No navegador, `iframe` + `window.print()`.
- Ferramentas externas resolvidas em ordem: pasta configurada → pasta `tools` empacotada →
  PATH do sistema.
- Empacotamento com **electron-builder** (instalador Windows NSIS, DMG macOS, AppImage Linux).
- IA: `@anthropic-ai/sdk` para Claude e cliente compatível com OpenAI (SSE, tool calls fragmentadas);
  proxy de streaming no processo principal (`ai:fetch`/`ai:data`) e cofre `safeStorage`.
- **Testes**: Vitest (regras, formatação, contraste, IA), Playwright (fluxos completos, varredura de
  botões, layout e contraste) e Playwright + Electron (banco, backup, cofre, proxy, PDF, firmwares),
  com um **servidor de IA simulado** que fala os protocolos Anthropic e OpenAI.

## 5. Diretrizes visuais

- Padrão de qualidade Apple: tipografia Inter variável, cinzas do sistema, cantos contínuos,
  materiais translúcidos (vibrancy) na barra lateral e no topo, animações com molas (framer-motion)
  na seleção da barra lateral, abas segmentadas, modais, alertas, toasts e números dos indicadores;
  respeitar "reduzir movimento" do sistema. Troca de tela como a abertura de apps (cresce do fundo com
  desfoque e conteúdo em cascata), ícones com mola ao clicar, chave liga/desliga que estica ao pressionar e
  troca claro/escuro com revelação circular (View Transitions). Modo escuro **totalmente preto** (OLED).
- Gráficos com o mesmo padrão: dica (tooltip) no estilo do app com a cor da série, eixos discretos, valores
  compactos em reais (R$ 1,2 mil) e legíveis nos dois temas.
- Visual moderno e profissional: barra lateral agrupada (Principal, Comercial, Técnico, Gestão,
  Sistema), topo com **busca global Ctrl+K** (clientes, OS, IMEI, produtos), botões "Nova venda"
  e "Nova OS", sino de alertas, alternância de tema.
- Cartões com cantos arredondados (16 px), sombras suaves, gradiente da cor da marca nos destaques,
  chips coloridos de status, tabelas limpas, estados vazios ilustrados, toasts e diálogos de
  confirmação próprios (nunca `alert`/`confirm` nativos), animações curtas.
- Atalhos: **F2** PDV, **F3** nova OS, **Ctrl+K** busca, **Ctrl+J** assistente, **Esc** fecha a janela do topo.
- Acessível em 1100 px de largura mínima, sem conteúdo cortado: colunas secundárias se escondem em
  janelas estreitas; textos com contraste WCAG AA em todas as telas, janelas e nos dois temas.

## 6. Regras de negócio importantes

- Venda baixa estoque e gera lançamentos (crediário fica pendente com vencimento em 30 dias).
- Cancelamento de venda devolve estoque e remove lançamentos.
- OS baixa peças do estoque uma única vez (ao ficar pronta ou entregue).
- Sinal da OS gera receita na abertura; entrega registra o restante.
- Juros de cartão repassados somam ao total recebido (campo `acrescimo`).
- Desconto acima do limite exige gerente/administrador.
- Cliente com vendas/OS não pode ser excluído.
- Custo médio ponderado na entrada de estoque.
- Aviso legal: restauração não remove Bloqueio de Ativação; exigir comprovante de propriedade para
  FRP/iCloud; o sistema **não** contorna bloqueios.

## 7. Critérios de aceite

1. `npm run build` compila sem erros de TypeScript (renderer e Electron).
2. Fluxos testados ponta a ponta: onboarding → venda parcelada com juros → baixa de estoque →
   OS aberta → orçamento → pronta (baixa de peça) → entregue com pagamento → garantia listada.
3. Todos os documentos saem com a logo e a cor da loja, nos formatos A4, térmica e etiqueta.
4. Nenhum erro no console durante a navegação por todas as telas.
5. Funciona offline (exceto WhatsApp, consulta/baixa de firmwares, links externos e IA na nuvem).
6. Varredura automática: todos os botões de todas as telas clicados sem erros; nenhuma rolagem
   horizontal ou conteúdo cortado em 1100/1280/1440 px; contraste AA em todos os textos.
7. Assistente de IA validado nos protocolos Anthropic e OpenAI com servidor simulado (streaming,
   ferramentas, confirmação, permissões, erros), e a chave nunca aparece no banco nem nos backups.

## 8. Evoluções sugeridas (próximas versões)

- Emissão fiscal (NFC-e/NF-e/NFS-e) via API de terceiros (Focus NFe, PlugNotas, eNotas).
- Sincronização em nuvem e múltiplas lojas/filiais; acesso mobile do técnico.
- Portal do cliente para acompanhar a OS pelo QR Code; assinatura digital na tela.
- WhatsApp Business API para envios automáticos; integração com Mercado Pago/Stone/Cielo (TEF).
- Importação de planilhas de produtos; tabela de preços de serviços por modelo.
- Integração com fornecedores de peças e pedidos de compra.
