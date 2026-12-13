# Relatórios de erro e diagnóstico automáticos (GitHub)

> Passo a passo completo (repositórios, tokens e publicação de versões): [`CONFIGURAR-GITHUB.md`](../../CONFIGURAR-GITHUB.md).

Cada computador onde o CellTech Pro estiver instalado envia ao repositório **privado**
`alanhama/celltech-pro-diagnosticos`: as falhas do programa e os problemas relatados (botão **Relatar
problema** ou assistente de IA) como **issues**, e o registro de atividade, o ambiente e os travamentos como
arquivos em `instalacoes/<id>/`. Erros iguais vindos de computadores diferentes caem na **mesma issue** (código
`CT-xxxxxxxx` no título); repetições viram comentários (no máximo 1 por dia por computador).

Antes de sair do computador são removidos: nomes de pastas do usuário, e-mails, telefones, CPF/CNPJ,
IMEI, números longos e chaves de API.

## Como ativar (uma vez)

1. No GitHub: **Settings › Developer settings › Personal access tokens › Fine-grained tokens › Generate new token**.
2. **Repository access:** *Only select repositories* → `celltech-pro-diagnosticos`.
3. **Permissions › Repository permissions:** *Contents: Read and write* e *Issues: Read and write*. Não marque mais nada.
4. **Expiration:** até 1 ano (anote a data para renovar e gerar um novo instalador).
5. Gere o instalador com o token na variável de ambiente:

   ```powershell
   $env:CELLTECH_RELATORIOS_TOKEN="github_pat_..."
   npm run dist:win
   ```

O script `tools/preparar-relatorios.mjs` grava o token ofuscado em `resources/relatorios/relatorios.json`
(ignorado pelo git) e o instalador o leva junto.

## Segurança

O token fica dentro do instalador. Com as permissões acima, quem conseguir extraí-lo só alcança o
repositório de diagnósticos: **não acessa nem altera o código** e não publica atualizações. Se suspeitar de abuso,
revogue o token no GitHub e gere um instalador novo.

Na loja, o envio pode ser desligado em **Configurações › Relatórios de erro**. Os logs ficam em
`%APPDATA%/CellTech Pro/logs` (um arquivo por mês, guardados por 6 meses).
