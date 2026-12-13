# CellTech Pro

> 📌 **Memória completa do projeto (para continuar o trabalho): [`MEMORIA-DO-PROJETO.md`](MEMORIA-DO-PROJETO.md)**

**Sistema completo para lojas de assistência técnica e venda de celulares — white-label, pronto para revenda.**

O comprador coloca **a logo, o nome e a cor da própria loja** no primeiro acesso e, a partir daí, tudo que é
impresso (ordens de serviço, etiquetas, garantias, cupons, recibos e catálogo) já sai com a marca dele.

> O prompt completo usado para especificar o sistema está em [`PROMPT.md`](PROMPT.md).

## Funcionalidades

| Módulo | Destaques |
| --- | --- |
| **Ordens de serviço** | Lista e Kanban (arrastar), **checklist de entrada com a condição do aparelho (ligado / chegou desligado / sem condições de teste)**, **garantia gerada pelo checklist**, painel com as 3 impressões (etiqueta, OS e garantia), senha/PIN e **padrão Android desenhado**, IMEI com validação, **hora de entrada automática e saída prevista com botões de prazo (30 min, 40 min, 1 h, 2 h, 4 h, 1/2/3/7 dias)** e atraso contado pela hora, **qualidade da peça** (Original, OLED, Incell, Diamond…), fotos, laudo com base técnica, peças do estoque, orçamento, histórico, WhatsApp em 1 clique, entrega com pagamento |
| **PDV** | Leitor de código de barras e IMEI, aparelho serializado, **troca de aparelho usado**, pagamento misto, **parcelamento 1–12x com juros da maquininha**, troco, cupom/recibo/garantia |
| **Catálogo** | Vitrine com fotos, condição, bateria, garantia, parcelado; anúncio pronto para WhatsApp; catálogo em PDF |
| **Estoque** | Aparelhos (IMEI 1/2, série, bateria), acessórios, peças, serviços; entradas com custo médio, saídas, movimentações, fornecedores, etiquetas de preço |
| **Clientes & CRM** | Linha do tempo, anotações, lembretes, funil Kanban, campanhas (aniversariantes, inativos) |
| **Financeiro** | Caixa (abertura, sangria, suprimento, fechamento conferido), receitas, despesas, contas a pagar/receber |
| **Relatórios** | Lucro, formas de pagamento, modelos que mais entram, **comissões**, mais vendidos, CSV |
| **Garantias** | Consulta por IMEI/cliente/nº, ativas/vencendo/expiradas, reimpressão do termo |
| **Diagnóstico** | Base de erros (iTunes/Finder 9, 14, 4013, 53…, Android, sintomas), **analisador de panic log do iPhone**, verificador de IMEI |
| **Restauração & Firmware** | Detecção USB de iPhone/Android, saúde da bateria, extração de panic logs, Recovery/DFU, **restauração com idevicerestore**, **biblioteca de IPSW com download automático** e SHA1 |
| **Dispositivos e drivers** | O app desktop **percebe o que é conectado** (impressoras, iPhone em uso/DFU/Recovery, Android, modo EDL/MediaTek) e mostra um aviso com a ação certa: instalar o driver incluído, procurar no Windows, baixar do fabricante, restaurar o iPhone ou usar a impressora nova para etiqueta/OS/garantia. O **instalador já registra os drivers** incluídos |
| **Relatórios de erro** | Falhas do programa e problemas relatados (botão **Relatar problema** ou pelo assistente de IA) vão para um log local e, se o instalador tiver o token, viram **issues no repositório privado de diagnósticos** — erros iguais de qualquer computador caem na mesma issue, sem dados pessoais. Veja [`resources/relatorios/LEIA-ME.md`](resources/relatorios/LEIA-ME.md) |
| **Diagnóstico automático** | Sem ninguém precisar relatar: registro de atividade (erros, avisos, telas lentas, impressões, dispositivos, tempo da IA), ambiente do computador, travamentos nativos e fechamentos inesperados vão para o repositório privado de diagnósticos a cada 6 horas — sem dados de clientes |
| **Atualização automática** | O app procura versões novas ao abrir e a cada 4 horas; aparece **Atualização disponível** no topo e um clique baixa e instala (os dados são salvos antes). Versões publicadas pelo GitHub Actions |
| **Editor de impressão** | Em **Impressoras**, abas *Etiqueta da OS*, *Ordem de serviço* e *Garantia*: **editor livre, como um editor de imagem** — clique em qualquer linha da folha e ela ganha uma **moldura como uma janela do Windows** (aba com o nome e a medida para arrastar, barrinhas nos lados para mudar a caixa e cantos que aumentam caixa e letra juntas); escolha **vários itens** (Ctrl/Shift+clique ou laço) para mover e alinhar juntos; mude **letra, tamanho, negrito, itálico, sublinhado, alinhamento**, fundo preto, borda e o **texto** (com informações automáticas da OS entre chaves: cliente, telefone, aparelho, serviço, **qualidade da peça**, valor, **hora de entrada e de saída**, garantia…). Adicione textos, código de barras, QR, logo, senha, linhas e caixas; esconda itens; desfaça/refaça (Ctrl+Z / Ctrl+Y), setas movem 0,5 mm, Delete apaga, Ctrl+D duplica; guias de alinhamento ao arrastar. Linhas sem informação na OS somem na impressão. A etiqueta pode ser **horizontal (deitada) ou vertical (em pé)** e **gira sozinha na impressão** quando o papel está no outro sentido (ou escolha 90°/180°/270°), com miniatura de como sai no papel. A **senha fica na lateral direita**: escrita quando é número/letra e **desenhada quando é padrão**, com a ordem numerada (verde = início, anel duplo = fim). A garantia/OS em folha usa o modelo livre assim que a loja mexe nele (chave "Usar este modelo"); a térmica continua com o modelo em blocos (arrastar blocos, títulos, tamanho, largura) |
| **Mensagens de voz** | Microfone no assistente de IA: fale e o áudio vira texto (Whisper via Groq grátis, OpenAI ou servidor próprio) |
| **Ajustar a tela** | Só para o **administrador** (botão na barra de cima): clique em qualquer texto, título, aba ou coluna e aumente/diminua a letra ou ponha negrito — vale para **todos os itens iguais** (ex.: todos os nomes de clientes) ou "só este"; arraste a borda direita das colunas para alargar/estreitar; renomeie itens do menu, abas e títulos; mude o **tamanho geral** do programa e a **largura do menu**. Tudo fica salvo no banco do computador e continua depois de atualizar ou reinstalar; "Tudo ao padrão" desfaz |
| **Impressoras** | **Várias impressoras** (A4, térmica 80/58mm, etiquetas 50×30, 40×25…), cada documento na sua impressora, impressão direta sem diálogo, teste. Padrão: **etiqueta** (adesivo do aparelho, Elgin L42 Pro Full 40×60), **ordem de serviço** (térmica 80mm, Epson TM-T20X) e **garantia** (A4, Epson L3250) — reconhecidas pelo nome do Windows e ligadas sozinhas, inclusive quando o driver é instalado depois |
| **White-label** | Onboarding, logo, cor (contraste ajustado automaticamente para qualquer cor), tema claro/escuro/automático, dados da loja, termos, mensagens, usuários com PIN e permissões, licença por CNPJ |
| **Notas fiscais** | **NFC-e, NF-e e NFS-e** por emissor autorizado (Focus NFe): cadastro guiado pelo CNPJ (dados da Receita automáticos), lista "O que falta", tokens no cofre do Windows, tributação confirmada pelo contador, nota de teste em homologação e liberação de produção; nota na venda e na OS (serviço e peças separados), compra de usado com termo e NF-e de entrada, reimpressão sem nova emissão, cancelamento, carta de correção, devolução e histórico que nunca é apagado. Várias empresas no mesmo app. Guia: [`NOTAS-FISCAIS.md`](NOTAS-FISCAIS.md) |
| **Inteligência artificial** | Assistente que consulta e opera o sistema (inclusive o **cadastro fiscal a partir de foto/PDF** do cartão CNPJ), diagnóstico da OS com laudo, explicação de panic log e erros de restauração, textos de anúncio/WhatsApp, análise dos relatórios — com **qualquer provedor** (Claude, OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama/LM Studio locais ou URL personalizada) |

### Fluxo da OS: etiqueta → ordem de serviço → garantia

1. Ao abrir a OS aparece o painel **Impressões da OS** com três opções: **Etiqueta** (adesivo para o fundo do
   aparelho), **Ordem de serviço** (entregue ao cliente) e **Garantia** — esta fica bloqueada até o serviço estar
   **Pronto** ou **Entregue**. O botão **Imprimir** da OS reabre o painel a qualquer momento.
2. No checklist, informe **como o aparelho chegou**:
   - **Ligado:** marque cada função como funcionando, com defeito ou não testada.
   - **Chegou desligado / sem condições de teste:** nada pode ser marcado como funcionando e o motivo pode ser
     anotado.
3. **Garantia por tipo de serviço:** a garantia impressa traz só os termos dos serviços feitos — troca de tela,
   bateria, conector, câmera, reparo em placa, software (ou os que a loja cadastrar). Tela e bateria na mesma OS
   saem em dois blocos, cada um com seu prazo e seu texto. O serviço é reconhecido pelas palavras das peças e
   serviços lançados (ex.: "Tela iPhone 11", "Troca de bateria"). Textos, prazos e palavras são editados em
   **Configurações › Garantias**, com um campo para experimentar qual termo será aplicado.
4. A **garantia impressa** mostra o estado do aparelho na entrada (funcionando, com defeito e não testado) e diz
   que a garantia **cobre exclusivamente o serviço executado**. Itens com defeito ou não testados na entrada ficam
   fora da cobertura. Se o aparelho chegou desligado, um aviso em destaque informa que as funções não puderam ser
   testadas e que a loja não se responsabiliza por elas.

### Telas em seções

As telas longas são divididas em **seções de tela cheia** com uma barra clicável no topo (✓ = seção completa,
ponto laranja = falta algo). A **OS** segue a ordem do atendimento: **Cliente → Aparelho → Checklist → Defeito →
Serviços → Fotos → Concluir**; uma OS já aberta começa no **Resumo**, que mostra o **andamento do serviço** como uma
linha do tempo (Recebido → Em análise → … → Entregue) com o botão "Avançar para" a próxima etapa. Na parte de baixo
ficam sempre **Voltar** e **Próximo**. Também estão em seções: ficha do cliente (histórico, compras, ordens, dados),
cadastro de produto (identificação, preço e estoque, catálogo e fotos), relatórios e configurações.

**Visual:** tema claro, **escuro totalmente preto** (ideal para telas OLED) ou automático. As telas abrem com
animação no estilo da Apple, os ícones reagem ao clique e a troca claro/escuro é feita com uma revelação circular
a partir do botão. A opção "reduzir movimento" do sistema é respeitada. Em **Configurações › Loja & marca ›
Efeitos visuais** escolha **Automático** (padrão: fica leve sozinho em computadores com até 4 núcleos/4 GB),
**Completos** ou **Leves** (sem transparências, cascata nem animação de gráficos — fluido em qualquer PC).

**Atalhos:** `Ctrl+K` busca global · `Ctrl+J` assistente de IA · `F2` PDV · `F3` nova OS · `Esc` fecha janelas.

## Inteligência artificial

> **Velocidade:** o painel desenha a resposta uma vez por quadro (sem travar em respostas longas), a conversa usa
> cache do provedor (Claude) e cada pergunta já leva um resumo da loja — perguntas comuns saem sem consulta extra.
> O rodapé mostra o tempo até a primeira palavra e o total. Para respostas ainda mais rápidas escolha um modelo
> menor (ex.: Claude Haiku, Groq).


A IA é opcional e fica em **Configurações › Inteligência artificial**:

1. Escolha o provedor (ou **Personalizado** para qualquer servidor compatível com a API da OpenAI ou da Anthropic — proxy,
   Azure, vLLM, etc.). Os provedores locais (**Ollama**, **LM Studio**) não enviam dados para a nuvem.
2. Cole a chave de API e clique em **Salvar chave**.
3. Clique em **Buscar modelos** para listar os modelos disponíveis na sua conta (ou digite o identificador).
   Para Claude, o recomendado é `claude-opus-5-5`.
4. **Testar conexão** confirma chave, modelo e tempo de resposta. Depois é só ativar a chave geral.

O que ela faz e onde aparece:

| Onde | O que faz |
| --- | --- |
| **Assistente** (`Ctrl+J` ou botão *Assistente*) | Conversa em linguagem natural com acesso a ~25 ferramentas do sistema: busca OS, clientes, produtos, garantias, vendas, financeiro, base de erros, panic logs, IMEI, parcelamento; **abre OS, cadastra clientes e produtos, ajusta estoque e preço, lança no financeiro, prepara WhatsApp, imprime e navega** entre telas. Sabe em qual tela você está. |
| **Ordem de serviço** | *Diagnóstico com IA*: causas prováveis, testes, peças do estoque sugeridas (adiciona com 1 clique) e laudo técnico pronto. *Redigir laudo* a partir das anotações. |
| **Diagnóstico** | Explica panic logs e códigos de erro de restauração em linguagem simples, com passo a passo de bancada. |
| **Produtos / catálogo** | Gera descrição de anúncio. |
| **Relatórios** | Análise do período: o que está vendendo, margens, gargalos e ações recomendadas. |

Segurança e controle:

- O assistente **herda as permissões de quem está logado** (um vendedor não vê o financeiro, por exemplo).
- Toda ação que altera dados mostra um **cartão de confirmação** antes de executar (pode ser desligado).
- Opção de **mascarar CPF, telefone e e-mail** antes de enviar ao provedor.
- No desktop, a chave fica **criptografada com o chaveiro do sistema operacional** (`dados/segredos.json`) e as
  chamadas saem do processo principal (sem CORS, com streaming). A chave **nunca entra no banco nem nos backups**.
  Na versão web ela fica apenas no navegador.
- Com Claude na API oficial são usados cache de prompt e fallback automático do servidor quando o modelo está sobrecarregado.

## Como rodar

Requisitos: Node.js 20+.

```bash
npm install
npm run dev            # versão web (demonstração) em http://localhost:5173
npm run dev:desktop    # aplicativo desktop (Electron) com recarregamento
npm run build          # compila interface + processo Electron
npm start              # abre o app desktop compilado
```

### Gerar o instalador

```bash
npm run dist:win     # Windows (.exe instalador)
npm run dist:mac     # macOS (.dmg)
npm run dist:linux   # Linux (.AppImage)
```

Os instaladores ficam em `release/`.

**Configuração única do GitHub** (diagnósticos, publicação de versões e atualização automática):
siga [`CONFIGURAR-GITHUB.md`](CONFIGURAR-GITHUB.md). Depois disso, uma versão nova é publicada com
`npm version patch` + envio da tag — o GitHub Actions gera o instalador no Windows e as lojas recebem a atualização.

**Relatórios de erro no GitHub:** gere com o token na variável `CELLTECH_RELATORIOS_TOKEN` (token *fine-grained*
só deste repositório, permissão *Issues: Read and write*) — passo a passo em
[`resources/relatorios/LEIA-ME.md`](resources/relatorios/LEIA-ME.md). Sem o token o instalador funciona igual e os
erros ficam só no computador da loja (`logs/`).

**Drivers no instalador (Windows):** coloque os pacotes `.inf` dos fabricantes em `resources/drivers/` e registre-os
em `resources/drivers/drivers.json` (veja o [LEIA-ME](resources/drivers/LEIA-ME.md)). O instalador pede permissão de
administrador e executa `pnputil /add-driver ... /install`; o app também oferece **Instalar driver** quando o
dispositivo correspondente é conectado e, para os demais, **Procurar no Windows** (Windows Update) e o link oficial.

## Testes

```bash
npm run test:unit        # testes unitários (regras, contraste, IA, persistência, identificação de dispositivos USB)
npm run test:e2e         # compila e roda os testes ponta a ponta (web + desktop)
npm run test:web         # só a interface web (Playwright)
npm run test:desktop     # aplicativo Electron (no Linux sem tela: xvfb-run -a npm run test:desktop)
npm run ia:mock          # servidor de IA simulado (protocolos Anthropic e OpenAI) na porta 4599
```

A suíte cobre os fluxos completos (OS do início à entrega, PDV com troca e parcelamento, caixa, CRM, garantias,
impressão de todos os documentos, licença, backup), o assistente de IA nos dois protocolos (streaming, ferramentas,
confirmações, permissões, erros) usando o servidor simulado — sem gastar créditos — e uma **varredura automática** que:

- clica em todos os botões de ~30 telas e falha em qualquer erro de execução;
- verifica que nenhuma tela tem rolagem horizontal ou conteúdo cortado em 1100, 1280 e 1440 px;
- audita o **contraste WCAG AA de todos os textos** (telas, janelas, menus, avisos, login e assistente) nos temas
  claro e escuro, inclusive com cores de marca difíceis (amarelo, verde).

No desktop são testados: banco em arquivo, backup diário, gravação ao fechar a janela, cofre de chaves, proxy de IA,
PDF da impressão, biblioteca de firmwares (exclusão restrita à pasta), integração com o sistema e os **avisos de
dispositivos** (impressora sem driver, iPhone em DFU, impressora nova atribuída à etiqueta) usando dispositivos
simulados (`CELLTECH_DISPOSITIVOS_SIMULADOS` e `CELLTECH_IMPRESSORAS_SIMULADAS` apontam para arquivos JSON).

## Ferramentas para iPhone/Android

A comunicação USB usa ferramentas de código aberto. Veja [`resources/tools/LEIA-ME.md`](resources/tools/LEIA-ME.md)
para colocá-las dentro do instalador (Windows) ou instalar pelo gerenciador de pacotes (macOS/Linux).
Sem elas o sistema funciona normalmente — apenas a aba **Aparelhos conectados/Restaurar** fica indisponível.

## Código aberto — licença MIT

Este projeto é **livre**: qualquer pessoa pode baixar, usar, modificar, redistribuir e **vender** (inclusive com
outra marca), desde que mantenha o aviso de licença do arquivo [`LICENSE`](LICENSE). Não há garantia de nenhum tipo.

Para usar sem pagar nada, gere a sua própria chave de licença: `npm run licenca -- <seu CNPJ ou CPF>`.

Se for distribuir a sua versão, troque também, em `package.json › build.publish` e em `electron/relatorios.ts`
(`REPO_DIAGNOSTICOS`), os repositórios de atualização e de diagnóstico pelos seus.

## Vendendo o software

1. **Troque o segredo da licença** em `src/lib/licenca.ts` **e** em `tools/gerar-licenca.mjs` (devem ser iguais).
2. Gere o instalador (`npm run dist:win`).
3. Para cada comprador, gere a chave pelo CNPJ/CPF dele:
   ```bash
   npm run licenca -- 12.345.678/0001-90
   ```
4. O comprador instala, configura a loja (logo, nome, cor) e ativa em **Configurações › Licença**.
   Sem chave o sistema funciona por 30 dias de avaliação.

> A proteção da licença é básica (o segredo fica dentro do aplicativo). Para venda em escala, considere
> validação online.

## Dados e backup

- Desktop: os dados ficam em `%APPDATA%/CellTech Pro/dados` (Windows) com **backup automático diário**
  em `backups/` (30 últimos). Em **Configurações › Backup** há exportação e restauração manual.
  Para uma instalação portátil, defina a variável `CELLTECH_USER_DATA` com a pasta desejada.
- Web: os dados ficam no navegador (localStorage). Use a exportação de backup regularmente.

## Estrutura

```
electron/            processo principal (banco, impressão, USB, firmwares, proxy de IA e cofre de chaves)
src/ai/              provedores, cliente Anthropic/OpenAI, ferramentas do assistente, painel e recursos de IA
src/lib/             tipos, store (zustand), regras, base de diagnóstico, licença
src/print/           motor de impressão e modelos de documentos (white-label)
src/components/      UI compartilhada (modais, cliente, pagamento, produto...)
src/pages/           telas do sistema
tests/               unitários (Vitest), ponta a ponta (Playwright), desktop (Electron) e servidor de IA simulado
tools/               gerador de licenças e preparação do token de relatórios
CLAUDE.md            instruções para o Claude Code (inclui verificar e corrigir as issues de erro)
resources/tools/     binários opcionais (libimobiledevice, adb) empacotados no instalador
resources/drivers/   drivers (.inf) instalados pelo instalador do Windows + drivers.json
build/installer.nsh  passo extra do instalador NSIS (registro dos drivers)
.claude/             hooks do Claude Code (rtk: economia de tokens nas sessões de desenvolvimento)
```

## Limitações conhecidas

- Notas fiscais: testadas contra um emissor simulado; a primeira emissão real em homologação depende da conta da
  loja no Focus NFe, do certificado A1, da IE/IM, do CSC da SEFAZ e do contador (ver [`NOTAS-FISCAIS.md`](NOTAS-FISCAIS.md)).
  O cupom e o recibo continuam sendo comprovantes não fiscais.
- A restauração e a leitura de aparelhos dependem das ferramentas externas citadas acima e dos drivers
  da Apple (Windows). A restauração **não** remove o Bloqueio de Ativação (iCloud).
- A instalação de drivers é automática no **Windows** (pnputil, com permissão de administrador). Só são
  instalados os pacotes incluídos pela loja em `resources/drivers` ou os que o Windows Update oferecer; no macOS e
  no Linux o app identifica o dispositivo e indica o driver do fabricante.
- A lista de firmwares vem da API pública do ipsw.me; os arquivos são baixados dos servidores da Apple.
- Os recursos de IA dependem de uma chave do provedor escolhido (cobrança direta do provedor) ou de um modelo local.
  As respostas da IA são sugestões: confira laudos e valores antes de entregar ao cliente.
