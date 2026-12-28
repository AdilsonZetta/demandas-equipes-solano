# Demandas Equipes Solano

Interface visual adapted with unslop by Damir Sokolovsky (@heydamir), CC BY 4.0.

PWA em português para o Solano controlar as demandas dos colaboradores da empresa, separadas por **equipe**. É uma cópia do sistema de demandas do Grupo Zetta, sem Financeiro e sem Campanhas/Marketing.

- Site publicado: https://adilsonzetta.github.io/demandas-equipes-solano/
- Banco de dados: planilha Google **Demandas Equipes Solano** (https://docs.google.com/spreadsheets/d/1Sv4mUWemIaooCxCWAssrKl8nqnnZCRV4m-PcA_LmFeQ/edit)
- Backend: Apps Script em `apps-script/Code.gs` (veja `apps-script/README.md`)

## Como funciona

1. Cada pessoa entra com um **PIN de 4 números** (aba **Usuários**: Nome, PIN, Papel, Equipe, Ativo).
2. O **colaborador** abre *Demandas → Pedidos → Nova solicitação*, descreve a demanda, a prioridade e o prazo desejado. O pedido vai para a aba **Solicitações** como *Aguardando aprovação* e o Solano recebe o aviso.
3. O **aprovador** (Solano) aprova ou recusa. Aprovado, o pedido vira o próximo `P-xx` no painel (**Acompanhamento**) da equipe, com situação *A fazer*.
4. O aprovador também pode **criar direto no painel** (pula a aprovação) marcando a opção no formulário.
5. A equipe conclui (*Foi feita* → aba **Realizadas**) ou marca *Não foi feita* (→ aba **Não realizadas**).

Papéis: `aprovador` vê todas as equipes e gerencia equipes e usuários; `colaborador` vê e conclui as demandas da própria equipe e envia pedidos; `leitura` só acompanha a própria equipe.

## Telas

- **Demandas**: Ativas, Pedidos (aprovação) e Feitas, com filtro por mês e por equipe.
- **Calendário**: demandas por data.
- **Gestão**: **Equipes** (criar, renomear, responsável, ativar/desativar) e **Usuários** (nome, papel, equipe, PIN, ativo). Só o aprovador edita.
- **Mais**: Atividade (aba Log) e Resumo.

## Dados

O app não lê a planilha diretamente: tudo passa pelo Apps Script (ação `data`), que devolve só o que o papel da pessoa pode ver. A planilha **não** precisa ser pública. A última leitura fica salva no aparelho para uso sem conexão.

## Configuração (`config.js`)

- `approvalWebAppUrl`: cole o URL `/exec` do Apps Script. Enquanto estiver vazio, o app não lê nem grava.
- `aiApiUrl`: assistente Zé (função `demandas-ai` existente).
- `pushApiUrl`, `vapidPublicKey`, `uploadApiUrl`: vazios por enquanto. Avisos push e anexos ficam desligados até serem configurados.

## Desenvolvimento

```bash
node tests/logic.test.cjs
node tests/scope-url.test.cjs
npx eslint@9 -c eslint.config.cjs *.js   # usando a configuração do projeto
```

O deploy do GitHub Pages roda sozinho a cada push na `main` (`.github/workflows/pages.yml`).
