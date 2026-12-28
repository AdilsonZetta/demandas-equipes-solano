# Apps Script — Demandas Equipes Solano

O app (GitHub Pages) lê e grava a planilha **Demandas Equipes Solano** só por este script
(planilha `1Sv4mUWemIaooCxCWAssrKl8nqnnZCRV4m-PcA_LmFeQ`). A planilha não precisa ser pública.
Cada chamada leva o nome e o PIN da pessoa, conferidos na aba **Usuários**.

Versão: `2026-12-28-equipes-v1`.

## Ações

| Ação | Quem pode | O que faz |
|---|---|---|
| `health` | qualquer um | devolve `ok`, `ready`, `actions` e `version` |
| `login` / `verify` | qualquer um com PIN | confere o PIN e devolve nome, papel e equipe |
| `data` | todos | devolve Acompanhamento, Solicitações, Realizadas, Não realizadas, Equipes, Log e Usuários (sem PIN). Colaborador/leitura recebem só a própria equipe |
| `request` | aprovador, colaborador | cria o pedido `S-xx` em Solicitações (*Aguardando aprovação*). Aprovador com `direct=true` já cria o `P-xx` no painel |
| `approve` / `reject` | aprovador | aprova (cria o `P-xx` em Acompanhamento) ou recusa o pedido |
| `complete` | aprovador, colaborador da equipe | conclui (`done=true` → Realizadas) ou marca não realizada (`done=false` → Não realizadas) |
| `team_save` | aprovador | cria/edita equipe (`teamId`, `teamName`, `teamLead`, `teamDetail`, `teamActive`). Renomear atualiza todas as abas |
| `user_save` | aprovador | cria/edita usuário (`userOriginal`, `userName`, `userPin`, `userRole`, `userTeam`, `userActive`). PIN vazio em usuário novo gera um PIN único |

## Instalar (uma vez)

1. Abra a planilha: https://docs.google.com/spreadsheets/d/1Sv4mUWemIaooCxCWAssrKl8nqnnZCRV4m-PcA_LmFeQ/edit
2. **Extensões → Apps Script**.
3. Apague o conteúdo de `Código.gs` e cole todo o arquivo `Code.gs` deste diretório. Salve (Ctrl+S).
4. (Opcional) **Configurações do projeto → Mostrar arquivo "appsscript.json"** e cole o `appsscript.json` daqui (fuso `America/Sao_Paulo`).
5. No topo do editor, escolha a função **`setup`** e clique em **Executar**. Autorize o acesso à planilha.
   Ela cria/repara as abas e cabeçalhos, cria a equipe de exemplo **Diretoria** e o usuário **Solano** (aprovador) com um PIN aleatório. Veja o PIN na aba **Usuários**.
6. **Implantar → Nova implantação → Tipo: App da Web**.
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
7. Clique em **Implantar** e copie o URL que termina em **`/exec`**.
8. Cole esse URL em `config.js` → `approvalWebAppUrl` e publique (push na `main`).

"Qualquer pessoa" deixa o celular chamar o script sem login do Google. O PIN é o que protege os dados.

## Avisos (opcional, depois)

`configurarAvisos` liga os avisos push e o gatilho diário de prazos. Só rode depois que o serviço de push
(`pushApiUrl` em `config.js`) estiver configurado.

## Atualizar o código depois

**Implantar → Gerenciar implantações → Editar (lápis) → Versão: Nova versão → Implantar**. O URL `/exec` continua o mesmo.
