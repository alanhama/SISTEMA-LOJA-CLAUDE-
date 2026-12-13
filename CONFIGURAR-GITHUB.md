# Configuração única no GitHub (≈ 10 minutos)

Depois disto, tudo fica automático:

- **cada loja** envia sozinha erros, lentidão, travamentos e informações do computador para o repositório
  privado `celltech-pro-diagnosticos`;
- **o desenvolvedor (Claude Code)** lê esses dados, corrige o código e publica uma versão nova;
- **o GitHub** gera o instalador sozinho e o coloca em `celltech-pro-atualizacoes`;
- **o app de cada loja** mostra o botão **Atualização disponível** → um clique baixa e instala.

> Por que repositórios separados? O token que vai dentro do instalador só tem acesso ao repositório de
> diagnósticos. Assim, mesmo que alguém o extraia do instalador, **não consegue ver nem alterar o código**
> nem publicar uma atualização falsa.

## 0. Conferir se o GitHub Actions está liberado

O GitHub Actions é o computador do GitHub que gera o instalador. Abra
<https://github.com/alanhama/SISTEMA-LOJA-CLAUDE-/actions>: se aparecer aviso de **cobrança** ("billing",
"spending limit", conta bloqueada), resolva em <https://github.com/settings/billing>. O plano gratuito
inclui 2.000 minutos/mês para repositórios privados (cada versão do Windows gasta ~20).

## 1. Criar os dois repositórios

Em <https://github.com/new>:

| Nome | Visibilidade | Para quê |
| --- | --- | --- |
| `celltech-pro-diagnosticos` | **Private** | logs, diagnósticos e erros enviados pelas lojas |
| `celltech-pro-atualizacoes` | **Public** | só os instaladores das versões (sem código-fonte), para o app baixar as atualizações |

Marque **"Add a README file"** nos dois.

## 2. Criar os dois tokens

Em <https://github.com/settings/personal-access-tokens/new> (*Fine-grained token*):

**Token A — diagnósticos** (vai dentro do instalador)
- Nome: `celltech-diagnosticos` · Expiration: 1 ano
- Repository access: *Only select repositories* → `celltech-pro-diagnosticos`
- Permissions › Repository: **Contents: Read and write** e **Issues: Read and write**

**Token B — publicar versões** (fica só no GitHub, nunca no instalador)
- Nome: `celltech-publicar` · Expiration: 1 ano
- Repository access: *Only select repositories* → `celltech-pro-atualizacoes`
- Permissions › Repository: **Contents: Read and write**

Copie cada token (aparece uma vez só).

## 3. Guardar os tokens como segredos do projeto

Em <https://github.com/alanhama/SISTEMA-LOJA-CLAUDE-/settings/secrets/actions> → **New repository secret**:

| Name | Secret |
| --- | --- |
| `CELLTECH_RELATORIOS_TOKEN` | token A |
| `CELLTECH_PUBLICAR_TOKEN` | token B |

## 4. Liberar acesso para o Claude Code ler os diagnósticos

Em <https://github.com/apps/claude/installations/select_target> (ou em claude.ai › Configurações › GitHub),
inclua o repositório `celltech-pro-diagnosticos` na lista de repositórios permitidos.

## 5. Publicar a primeira versão

Peça ao Claude Code: **"publique a versão"**. Ele atualiza o número da versão, as notas e envia a tag;
o GitHub gera o instalador (aba **Actions** do repositório) e o publica em `celltech-pro-atualizacoes`.

O instalador para a primeira instalação nas lojas fica em
<https://github.com/alanhama/celltech-pro-atualizacoes/releases/latest> (arquivo `.exe`).
Das próximas vezes, as lojas recebem a atualização pelo próprio app.

## Renovação

Os tokens vencem em 1 ano. Antes disso, gere novos (passo 2), atualize os segredos (passo 3) e publique uma
versão — as lojas recebem o token novo junto com a atualização.

## Observação: aviso do Windows

Sem um **certificado de assinatura de código** (comprado de uma autoridade como Certum, Sectigo ou DigiCert),
o Windows mostra "Editor desconhecido" na primeira instalação (clique em *Mais informações › Executar assim
mesmo*). As atualizações seguintes funcionam normalmente. Com o certificado, basta configurar
`CSC_LINK`/`CSC_KEY_PASSWORD` como segredos e o aviso some.
