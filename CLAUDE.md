# CellTech Pro — instruções para o Claude Code

Sistema white-label (Electron + React + Vite + TypeScript) para lojas de assistência técnica e venda de
celulares. Responda ao dono do projeto **em português do Brasil**, em linguagem simples (ele não é
programador). Não remova funções existentes: melhore, simplifique, organize.

## Primeiro: leia `MEMORIA-DO-PROJETO.md`

Ele tem a memória completa do projeto (o que o programa faz, como funciona por dentro, o que já foi feito, o
que falta, as impressoras do dono e como ele gosta de trabalhar). Leia-o inteiro no início de toda conversa
nova e atualize-o ao fim de cada etapa importante.

## Antes de qualquer outra coisa: diagnósticos e erros das lojas

Cada instalação envia tudo, sozinha, para o repositório **privado `alanhama/celltech-pro-diagnosticos`**
(nunca para este). Se ele não estiver na sessão, adicione com `add_repo` (owner `alanhama`, repo
`celltech-pro-diagnosticos`). Se o acesso for negado, peça ao dono para incluí-lo nas permissões do app Claude
no GitHub (veja `CONFIGURAR-GITHUB.md`).

O que existe lá:

- `instalacoes/<id>/sobre.json` — versão, sistema, CPU/memória/disco/telas, configuração do app (sem dados de
  clientes), impressoras, IA (provedor/modelo) e últimos eventos.
- `instalacoes/<id>/<AAAA-MM-DD>/<HHMMSS>-atividade.jsonl` — registro de atividade: início/fechamento, erros,
  avisos do console, telas que engasgaram (`cat: lentidao`), impressões, dispositivos e drivers, tempo e erros
  da IA (`cat: ia`), atualizações, banco. Uma linha JSON por evento.
- `instalacoes/<id>/<AAAA-MM-DD>/travamento-*.dmp` — travamentos nativos (crash dumps do Electron).
- **Issues**, uma por problema (agrupadas entre lojas):

- `[Erro automático] … (CT-xxxxxxxx)` — rótulo `erro-automatico`: falha capturada no app. O corpo traz
  versão, sistema, tela, pilha e "o que aconteceu antes"; comentários indicam repetições em outros computadores.
- `[Relato] … (CT-xxxxxxxx)` — rótulo `relato`: descrito por um usuário (botão **Relatar problema**) ou
  pelo assistente de IA do app.

No início de cada sessão (ou quando o dono pedir "verifique os logs"), liste as issues **abertas** do
repositório de diagnósticos e olhe os logs recentes das instalações (procure `"nivel":"erro"`, `aviso`,
`lentidao`, `ia` com status ≠ 200). Priorize por gravidade/repetições e, para cada problema que der para resolver:

1. reproduza (de preferência com um teste que falha);
2. corrija na causa e mantenha o teste;
3. rode as verificações abaixo;
4. faça commit citando a issue (`Corrige #N: …`) e envie;
5. comente na issue o que foi corrigido e em qual versão, e feche-a;
6. publique a versão (abaixo) para as lojas receberem a correção.

Se o mesmo `CT-` voltar depois de fechado, o app reabre a issue automaticamente.
Não altere o código do agrupamento (`electron/relatorios-nucleo.ts`, `impressaoDigital`) sem necessidade:
isso muda os códigos `CT-` e duplica issues.

## Publicar uma versão (atualização automática nas lojas)

1. Escreva as novidades em linguagem simples em `build/notas-da-versao.md` (é o que aparece na janela
   "Atualização disponível").
2. `npm version patch -m "Versão %s"` (ou `minor` para novidades grandes) — cria o commit e a tag `vX.Y.Z`.
3. `git push origin HEAD:main && git push -u origin <ramo> && git push origin vX.Y.Z`.
4. O workflow **Publicar versão** (`.github/workflows/publicar-versao.yml`) gera o instalador no Windows e
   publica em `alanhama/celltech-pro-atualizacoes`. Acompanhe pela aba Actions (`mcp__github__actions_*`).
5. Os apps das lojas encontram a versão em até 4 horas (ou na hora, em Configurações › Atualizações).

Só publique com todos os testes passando. Se o workflow falhar por falta de segredos, oriente o dono a
seguir `CONFIGURAR-GITHUB.md`.

## Comandos

```bash
npm install
npm run typecheck                                  # tsc da interface e do Electron
npm run test:unit                                  # Vitest
npm run build && npx playwright test --project=web # ponta a ponta (navegador)
xvfb-run -a npx playwright test --project=desktop  # app Electron (Linux sem tela)
```

Rode tudo antes de enviar. A varredura (`tests/e2e/varredura.spec.ts`) audita contraste WCAG AA e
conteúdo cortado em todas as telas: telas novas entram nela.

## Git

- Ramos: `main` (o que o dono vê no GitHub) e `claude/mobile-shop-management-system-5p1nu4` — mantenha
  os dois iguais (`git push origin HEAD:main` quando for avanço rápido).
- Nunca coloque identificadores de modelo em commits ou código; nunca suba tokens (o de relatórios fica em
  `resources/relatorios/relatorios.json`, que é ignorado pelo git).

## Mapa rápido

- `src/pages/` telas · `src/components/` UI compartilhada (`ui.tsx`: Modal, AbasLaterais/SubAbas/useSecoes, Toggle…).
  Toda tela usa abas laterais (nada de páginas compridas de rolar); partes longas viram subabas.
- `src/lib/` tipos, store (zustand), regras, `relatorios.ts` (captura de erros da interface)
- `src/ai/` assistente de IA (provedores, ferramentas em `tools.ts`, agente, painel)
- `src/print/` impressão (modelos white-label); `modelo.ts` = editor livre (elementos em mm, `{variaveis}`),
  editado em `src/components/Designer.tsx`; `src/lib/prazo.ts` = previsão de saída com hora
- `src/components/AjusteInterface.tsx` + `src/lib/interfaceAjuste.ts`: "Ajustar a tela" do administrador
  (seletores dos itens iguais → `settings.interface`); listas grandes usam `useLimite`/`MaisItens` (ui.tsx)
- `electron/` processo principal: banco, impressão, USB, firmwares, proxy de IA, `dispositivos.ts`
  (detecção e drivers), `relatorios.ts` (fila e envio das issues), `diagnostico.ts` (envio de logs/ambiente/
  travamentos), `registro.ts` (registro de atividade), `atualizacoes.ts` (electron-updater)
- `resources/drivers/` drivers do instalador · `build/installer.nsh` passo extra do NSIS
- Estoque de peças e lista de pedidos: `src/lib/pecas.ts` (tipos, baixa/devolução de peças da OS, `recalcularPedidos`) e
  `src/components/ListaPedidos.tsx`. Telas removidas a pedido do dono (30/10): Painel, Guia rápido, Financeiro & Caixa, Restauração &
  Firmware, Diagnóstico de erros e Catálogo — não recriar sem ele pedir.
- Notas fiscais: `electron/fiscal/` (emissor Focus NFe, cofre de tokens, banco `fiscal.json`, prevenção de
  duplicidade), `src/lib/fiscal.ts`, `src/components/fiscal/`, `src/pages/NotasFiscais.tsx`, IA em
  `src/ai/toolsFiscal.ts`; simulador `tests/mock/focus-server.mjs`. Guia e limitações: `NOTAS-FISCAIS.md`.
  Nunca inventar tributação, nunca pôr token/Token Master no código ou no instalador.
