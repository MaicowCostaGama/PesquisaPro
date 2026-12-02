# Relatório financeiro por recrutador — PesquisaPro

## Implementação

A área **Recrutamento** recebeu a seção **Relatório financeiro por recrutador**, com prévia na tela e botão para baixar uma planilha `.xlsx`. O arquivo contém as abas **Por recrutador** e **Resumo**, inclui todos os perfis de recrutador e apresenta totalizadores.

Por recrutador, são exibidos:

- quantidade de captações registradas;
- quantidade e valor de captações aprovadas;
- quantidade de cadastros ainda aguardando aprovação e seu valor potencial, mantidos separados do saldo;
- quantidade de captações com saldo, pagamentos parciais, quitadas integralmente e canceladas;
- valor quitado, obtido da soma dos recibos registrados;
- saldo a pagar.

O relatório pode ser atualizado/baixado novamente a qualquer momento. Na tela, a tabela tem rolagem horizontal em telas menores. Nomes iniciados por caracteres que poderiam ser interpretados como fórmulas são gravados como texto na planilha.

## Regra de cálculo

Cada captação aprovada é apurada pelo valor registrado em `recruiter_captures.capture_value` — o valor histórico daquela captação — e pelos lançamentos de `recruiter_payment_receipts` associados à captação. O saldo por captação é:

> `máximo de zero entre valor da captação aprovada − soma dos recibos vinculados`

Captações **pendentes** são apresentadas em separado e não entram no valor aprovado, quitado ou a pagar. Captações **canceladas** não entram no saldo nem nos valores aprovados. O número quitado integralmente conta apenas captações aprovadas cujo saldo chegou a zero; pagamentos parciais aparecem em uma contagem própria e continuam no total a pagar quando restar saldo.

A consulta usa paginação de 500 linhas para não depender do limite padrão de linhas de uma única resposta do Supabase. A exportação é somente de leitura: não aprova cadastros, não registra pagamentos, não modifica recibos ou comprovantes e não envia os dados a serviços externos.

## Banco de dados

Não foi criada uma migration SQL nova. A funcionalidade lê as tabelas financeiras já referenciadas pelo aplicativo. Se o banco não disponibilizar a tabela de recibos, o botão de geração fica indisponível ou informa que não foi possível confirmar os pagamentos, em vez de afirmar que o valor quitado é zero.

## Correção adicional

O cartão de ranking convertia a coleção de captações aprovadas em texto, causando o valor literal `[object Object]` mostrado na captura de tela. A ordem de composição dos totais foi corrigida para manter a quantidade numérica de cadastros aprovados.

## Validações executadas

- `node --check recruitment.js`
- `node --check recruitment-finance-report-smoke-test.js`
- `node recruitment-finance-report-smoke-test.js`
- `node recruitment-smoke-test.js`
- `node pwa-smoke-test.js`
- `node collection-team-funnel-smoke-test.js`
- `node users-layout-smoke-test.js`
- `git diff --check`

Os testes simulam vários recrutadores, repasses parciais e integrais, cadastros pendentes, cancelamentos, soma geral, tabela e proteção contra fórmula de planilha.

## Publicação

A implementação está na branch local `feature/relatorio-financeiro-recrutador-20261202`, baseada no release PWA `fc0db7e`. Não foi feito commit nem publicação em GitHub/Vercel. Para disponibilizar a funcionalidade em produção, é necessário autorizar e publicar esta alteração.
