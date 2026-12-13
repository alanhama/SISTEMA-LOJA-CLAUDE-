# Notas fiscais no CellTech Pro

Guia do módulo fiscal: o que ele faz, o que cada loja precisa providenciar e como funciona por dentro.

> **Situação honesta (23/10/2026):** o módulo está pronto e testado contra um **emissor simulado** que segue a
> documentação pública da Focus NFe. **Ainda não foi feita nenhuma emissão real** em homologação nem em produção:
> isso depende da conta da loja no emissor, do certificado digital A1, da inscrição estadual/municipal, do CSC
> da SEFAZ-BA e da confirmação do contador. Nada aqui garante autorização da SEFAZ ou da prefeitura antes desse
> teste real.

---

## 1. Para o dono da loja (passo a passo)

Tudo fica em **Configurações › Notas fiscais**, dividido em subabas: **O que falta** (a lista do que ainda precisa,
com o botão **Resolver** que abre a parte certa), **Empresa** (dados, IE/IM e regime), **Quais notas** (NFC-e,
NF-e, NFS-e e séries), **Emissor e certificado** (tokens, testar acesso, certificado, CSC), **Tributação** (serviço da NFS-e e perfis do contador),
**Teste e produção** (nota de teste e liberar produção) e **Avançado** (revenda e auditoria). Cada parte mostra no
topo a situação dos seus itens. A emissão só é liberada quando tudo que é obrigatório estiver certo.

| Passo | Quem faz | Onde |
|---|---|---|
| 1. Digitar o CNPJ e clicar **Começar** (o app busca razão social, endereço, código IBGE, Simples/MEI e a IE) | Loja | No app |
| 2. Conferir/completar inscrição estadual (IE) e municipal (IM) e o regime | Loja + contador | No app |
| 3. Escolher as notas: **NFC-e** (balcão), **NF-e** (empresa/outro estado/compra de usado/devolução), **NFS-e** (mão de obra) | Loja | No app |
| 4. Criar a conta no emissor **Focus NFe** e cadastrar a empresa lá | Loja (ou revendedor) | focusnfe.com.br |
| 5. Comprar o **certificado digital e-CNPJ A1** (.pfx) e enviar ao emissor | Loja | Certificadora + painel do emissor |
| 6. Gerar o **CSC** da NFC-e no portal da SEFAZ e cadastrar no emissor | Loja/contador | Portal da SEFAZ do estado |
| 7. Colar o **token de homologação** no app e clicar **Testar acesso** | Loja | No app |
| 8. Contador informa a tributação: perfis (CFOP, CSOSN/CST, PIS, COFINS), NCM dos produtos, item da lista de serviço e alíquota do ISS — e alguém marca "o contador confirmou" | Contador | No app |
| 9. Emitir a **nota de teste** (sem valor fiscal) de cada tipo ligado | Loja | No app |
| 10. Colar o **token de produção**, testar e clicar **Liberar produção** (só administrador) | Loja | No app |

**O assistente de IA ajuda:** mande no assistente uma **foto ou PDF do cartão CNPJ** (clipe 📎 ou arrastar) e peça
"cadastre minha empresa" — ele lê o documento, preenche o cadastro (com sua confirmação) e mostra o que ainda
falta. Quando uma nota é rejeitada, ele analisa sozinho, explica e corrige o que for cadastro (NCM do produto,
endereço do cliente…). Ele **não** vê tokens nem certificado, **não** inventa código fiscal e **não** marca a
confirmação do contador.

### No dia a dia

- **Venda**: a nota sai direto na janela **Venda concluída** do PDV, ou depois em Vendas › abrir a venda ›
  "Nota fiscal": **Emitir NFC-e** ou **Emitir NF-e**. Se faltar algo (NCM do produto, CPF inválido, endereço do
  cliente para NF-e), aparece "Falta pouco para emitir" com o que fazer. Nota recusada mostra só **Corrigir e
  reenviar** (mesma referência); a nota de devolução aparece junto da venda.
- **Nota sem resposta** (internet caiu ou o app fechou no meio do envio): ao abrir o app e ao abrir a venda/OS, o
  app **consulta sozinho** o emissor — nunca envia de novo sem consultar.
- **OS** (abrir a OS › Resumo › "Nota fiscal"): **NFS-e da mão de obra** e **NFC-e/NF-e das peças** — separadas,
  porque conserto é serviço (ISS) e peça é mercadoria (ICMS). Cada parte só sai uma vez.
- **Compra de aparelho usado** (Estoque › **Comprar usado**): registra quem vendeu (CPF e endereço), imprime o
  **termo de procedência**, põe o aparelho no estoque uma única vez (seminovo, em triagem), lança a despesa e, se a
  NF-e estiver ligada, emite a **NF-e de entrada**.
- **Reimprimir** nunca emite outra nota: usa o arquivo guardado (DANFE NFC-e na térmica, DANFE/DANFSE em PDF).
- **Cancelar** (administrador/gerente, com motivo de 15+ letras): NFC-e até **30 min**, NF-e até **24 h**. Depois
  disso: **Devolução** (NF-e de entrada referenciando a nota) ou **Carta de correção** (só NF-e, só dados que não
  mudam valor/partes/data).
- **Notas fiscais** (menu Gestão): todas as notas, filtros, reimpressão, XML, histórico de cada nota e as compras
  de usados.

### O que a loja precisa ter para produção (checklist)

- CNPJ **ativo** na Receita; **inscrição estadual** (NFC-e/NF-e) e **inscrição municipal** (NFS-e).
- Conta no **Focus NFe** com a empresa cadastrada e habilitada para os tipos usados; **tokens** de homologação e
  produção dessa empresa.
- **Certificado e-CNPJ A1** válido enviado ao emissor (o A3 não serve para emissor na nuvem).
- **CSC e ID do token da NFC-e** (homologação e produção) gerados na SEFAZ e cadastrados no emissor.
- **NFS-e:** saber com o contador se a loja usa o padrão **nacional** (MEI desde 2023; ME/EPP do Simples
  obrigatoriamente a partir de **01/11/2026**) ou o sistema da prefeitura, o **item da lista (LC 116)**, o
  **código de tributação nacional** (6 dígitos) e a **alíquota do ISS**.
- **Perfis de tributação confirmados pelo contador** (no mínimo "Venda de mercadoria"); **NCM e origem** de
  cada produto vendido com nota.
- Uma **nota de teste autorizada** em homologação para cada tipo ligado.

## 2. Para quem vende o sistema (assinatura)

Cada cliente (loja) usa **o próprio CNPJ, o próprio certificado e os próprios tokens**. Há dois jeitos:

1. **A loja contrata o Focus NFe** e cola os tokens no app (mais simples, cada loja paga o seu plano).
2. **Revenda (parceiro Focus NFe):** no computador **do revendedor** (nunca no da loja), em Configurações › Notas
   fiscais › "Cadastro automático no emissor", guarde o **Token Master** da conta de revenda. O app cria a empresa
   no emissor, envia o certificado .pfx e o CSC e recebe os tokens sozinho. O Token Master **não vai no
   instalador**: ele dá acesso a todas as empresas da conta.

Preços públicos da Focus NFe (out/2026, conferir): Solo R$ 89,90/mês (1 CNPJ, 100 notas), Start R$ 113,90
(3 CNPJs), Growth R$ 548 (CNPJs ilimitados, 4.000 notas); plano de parceiro para revenda negociado com a Focus.

## 3. Como funciona por dentro (para manutenção)

```
interface (src/)                         processo principal (electron/fiscal/)            emissor
──────────────────────────────────────   ──────────────────────────────────────────────   ─────────
ConfigFiscal / NotaFiscalPainel   ──IPC──▶ index.ts (canais fiscal:*)                     Focus NFe
NotasFiscais / CompraUsado               ├ preparacao.ts  venda/OS/compra → nota neutra   (homologação
lib/fiscal.ts (conversões, hooks)        ├ validacao.ts   prontidão, CFOP×CSOSN, CPF…      ou produção)
ai/toolsFiscal.ts (ferramentas da IA)    ├ servico.ts     emitir/consultar/cancelar/CC-e
                                         ├ focusnfe.ts    contrato da API v2 ───────────────▶
                                         ├ armazem.ts     dados/fiscal.json (+ backup diário)
                                         ├ cofre.ts       tokens criptografados (DPAPI)
                                         ├ consultaCnpj.ts BrasilAPI + CNPJá + ViaCEP
                                         └ mensagens.ts   rejeições → português + próximo passo
```

- **Banco fiscal separado:** `%APPDATA%\CellTech Pro\dados\fiscal.json` (empresas, documentos com histórico de
  eventos, auditoria) — gravação atômica, cópia diária em `backups/fiscal/` (60 dias; a do dia acompanha a última
  gravação). Nada é apagado: cancelamento, correção e reimpressão viram eventos. XML/PDF em
  `fiscal/<CNPJ>/<AAAA-MM>/` (guardar 5 anos).
- **Arquivo danificado:** o app guarda o arquivo estragado à parte (`fiscal.json.corrompido-…`), não grava por
  cima e mostra **Restaurar a cópia automática** (administrador/gerente) nas telas fiscais.
- **Backup da loja** (Configurações › Backup): a exportação leva também as notas (`__fiscal`, sem tokens); a
  importação **junta** empresas e notas que faltam e nunca troca as que já existem.
- **Ao abrir o app:** depois de alguns segundos, as notas "processando"/"verificando" são consultadas no emissor
  (`consultarPendentes` em `index.ts`; pula as que este computador está enviando naquele momento).
- **Credenciais:** `dados/fiscal-cofre.json`, criptografado com o chaveiro do Windows (safeStorage/DPAPI), por
  empresa. Nenhum canal devolve token à interface; o cofre da IA (`secret:get`) é outro arquivo. Não entram no
  backup da loja, nos logs nem no diagnóstico. Ao formatar o PC, basta colar os tokens de novo.
- **Isolamento por empresa:** `empresaId = CNPJ`; cada documento pertence a uma empresa, o armazém recusa ler ou
  gravar documento de outro CNPJ e cada empresa usa só o próprio token.
- **Contra nota em duplicidade:** (1) trava por origem (venda/OS) enquanto envia; (2) um item da origem só pode
  estar em **uma** nota ativa; (3) o documento é gravado **antes** do envio e a **referência** (só letras e
  números, ex.: `11222333venda45nfcevendat1abc123`) é a chave de idempotência no emissor; (4) queda de rede ou
  tempo esgotado → status **verificando** e o app **consulta** pela referência antes de qualquer reenvio;
  (5) rejeitada → corrigir e reenviar **com a mesma referência** (o conteúdo anterior fica no histórico);
  (6) reimprimir/baixar nunca chama a emissão.
- **Tributação nunca adivinhada:** CFOP, CSOSN/CST, PIS/COFINS vêm de **perfis** confirmados pelo contador
  (por operação: venda, peças da OS, compra de usado, devolução; por categoria e "só usados"); NCM/CEST/origem vêm
  do produto. Sem eles a nota não é montada e a tela diz o que falta e quem resolve.
- **Regras aplicadas:** NFC-e só consumidor final, dentro do estado, sem IE e abaixo de R$ 200 mil (rejeições
  707/789); em homologação o nome do destinatário e o 1º item da NFC-e usam o texto obrigatório "SEM VALOR
  FISCAL"; desconto rateado entre os itens; juros do cartão fora do valor da nota; aparelho na troca vira forma
  de pagamento "99 – outros"; NFS-e Nacional exige série/número da DPS (sequência por empresa e ambiente).
- **Produção bloqueada** até: cadastro completo, CNPJ ativo, IE/IM, token de produção conferido, certificado,
  CSC, perfis confirmados, nota de teste autorizada de cada tipo e liberação pelo administrador.
- **Provedor trocável:** tudo passa pela interface `ProvedorFiscal` (`provedor.ts`); outro emissor = outra
  implementação, sem mexer nas telas.

### Testes

- `tests/unit/fiscal.test.ts` (32 testes) contra `tests/mock/focus-server.mjs` (emissor simulado, também
  consultas de CNPJ/CEP e API de empresas): prontidão, configuração inválida, preparo de NF-e/NFC-e/NFS-e e
  entrada de usado, autorização (síncrona e assíncrona), rejeição e reenvio com a mesma referência, queda de
  rede depois do envio, emissor fora do ar, clique duplo/duplicidade, reimpressão sem POST, cancelamento e prazo,
  carta de correção e devolução, isolamento entre empresas e de credenciais, migração do banco, consulta de
  CNPJ/CEP e cadastro automático de revenda.
- `tests/electron/fiscal.spec.ts` (app real): cadastro pelo CNPJ, token errado/certo, certificado, CSC, serviço,
  perfil, nota de teste, NFS-e pela OS, reimpressão sem nova emissão, NFC-e na venda com pendência de NCM
  corrigida no produto, cancelamento, compra de usado e histórico.
- `tests/electron/fiscal-correcoes.spec.ts` (app real, correções do teste geral de 25/10/2026): NFC-e na janela
  de venda concluída com pagamento misto, só "Corrigir e reenviar" depois da rejeição, devolução na venda, números
  "(teste)", confirmação do contador desfeita ao mudar o ISS, CNPJ não encontrado com o motivo real, app fechado
  no meio do envio (consulta sozinha ao abrir, sem segundo envio) e arquivo danificado com restauração.
  Ajudantes em `tests/electron/ajuda-fiscal.ts`.
- Variáveis só para testes: `CELLTECH_FOCUS_URL` e `CELLTECH_CONSULTA_URL` (aceitam apenas
  `http://127.0.0.1`/`localhost`), `CELLTECH_FISCAL_ESPERA_MS`, `CELLTECH_FISCAL_TIMEOUT_MS`,
  `CELLTECH_FISCAL_VARREDURA_MS` (espera da consulta ao abrir; padrão 8000).

### Limitações conhecidas

- Sem emissão real ainda (ver topo). O formato numérico aceito em alguns campos da NFS-e Nacional e a numeração
  da DPS (o app envia série/número) só se confirmam na homologação real.
- Regime normal (Lucro Presumido/Real): o app envia CST e alíquota de ICMS informados; ICMS-ST, DIFAL e
  PIS/COFINS tributados com base/alíquota não são calculados (precisam de ajuste com o contador).
- NFS-e municipal (sistema próprio da prefeitura): payload genérico da Focus; em Salvador o cancelamento só é
  feito no portal da prefeitura. Como o emissor não envia webhooks para o computador da loja, o app consulta.
- Contingência offline da NFC-e (emissão sem internet) não está implementada: sem internet a nota fica
  "verificando" e o app consulta depois.
- Inutilização de numeração e manifestação de notas recebidas não estão na tela (o contador faz pelo painel do
  emissor).
- IBS/CBS (reforma tributária): não exigidos do Simples em 2026; campos ainda não enviados.
