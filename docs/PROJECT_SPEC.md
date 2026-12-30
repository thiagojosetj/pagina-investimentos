# Especificação do projeto

## 1. Visão do produto

O Planejador de Carteira é uma aplicação web pessoal e educacional para acompanhar uma carteira por categorias e ativos, registrar movimentações, visualizar indicadores e planejar novos aportes. O simulador de alocação é um dos módulos da plataforma, não o produto inteiro. O diferencial do portfólio combina regras financeiras pequenas, explicáveis e rigorosamente testadas com uma aplicação full stack bem documentada.

O produto não pretende substituir corretora, consolidador oficial, sistema contábil ou orientação profissional.

## 2. Objetivos

- Demonstrar domínio prático de Java/Spring e React/TypeScript.
- Evoluir em fatias verticais úteis, compatíveis com sessões de uma a três horas.
- Manter precisão monetária, isolamento entre usuários e rastreabilidade como requisitos arquiteturais.
- Produzir uma experiência clara com dados manuais e sintéticos antes de integrar provedores externos.

## 2.1. Visão funcional em evolução

A experiência principal desejada é um dashboard capaz de consolidar, com origem e data de referência explícitas:

- patrimônio e eventual saldo em caixa;
- posições separadas por categoria e por ativo;
- quantidade, preço médio, custo, cotação e valor de mercado de cada posição;
- resultado realizado e não realizado segundo metodologia educacional documentada;
- proventos recebidos e indicadores de dividendos com período e fórmula identificados;
- alocação atual, meta e desvio por classe e por ativo;
- gráficos de composição e evolução;
- acesso ao simulador de novos aportes por preenchimento manual ou por uma fotografia da carteira persistida do próprio usuário.

Rentabilidade, saldo, dividend yield e resultado possuem mais de uma definição válida. As fórmulas e o tratamento de compras, vendas, custos, proventos e períodos precisam ser aprovados antes da implementação. Alertas de desvio e simulações podem explicar a distância até as metas do usuário, mas não selecionar ativos nem se apresentar como recomendação financeira.

No ambiente privado, “Usar minha carteira” carrega as posições, as avaliações e as metas salvas no simulador. O aporte é distribuído entre classes. A distribuição entre ativos depende de metas ou de outra regra explícita definida pelo usuário para cada ativo.

Caixa aparece na demonstração apenas como hipótese de interface. O modelo persistido de conta e movimentações de caixa ainda não foi aprovado; enquanto ele não existir, telas conectadas deverão usar o termo “valor de mercado das posições” e não inferir saldo de caixa.

## 3. Escopo do MVP

### Entregue no primeiro corte vertical

- Simulação sem persistência com classes editáveis, valores atuais, metas e valor de aporte.
- Comparação visual da alocação atual e projetada.
- Estratégia proporcional ao déficit monetário, sem vendas por padrão.
- Opção explícita de equalização por classe com compras e vendas simuladas, sem execução de ordens.
- API versionada, validação, erros uniformes, OpenAPI e testes automatizados.

### Incremento demonstrativo subsequente

- Visão geral sem persistência, com valores sintéticos por categoria e item.
- Total do cenário sintético separado entre posições e uma hipótese visual de caixa.
- Filtro por Ações, FIIs, ETFs, Renda fixa e Caixa.
- Navegação entre a visão geral, a exploração de ativos demonstrativos e o simulador, preservando os rascunhos enquanto a página permanece aberta.
- Aba Ativos com busca por código/nome/tipo/categoria, filtros e ordenação alfabética, usando os mesmos sete ativos sintéticos da visão geral. A hipótese de caixa não entra na lista de ativos.
- Detalhes de cada exemplo com valor e participação fixos, fonte sintética e data de referência. A participação usa o cenário completo de R$ 60.000,00, inclusive a hipótese visual de caixa. Os filtros mantêm esse denominador.
- **Ver detalhes** leva o foco ao título do painel mesmo se o ativo já estiver aberto. **Fechar detalhes** devolve o foco ao botão do ativo.
- Não há cadastro, edição ou consulta externa nessa aba. Quantidade, preço de compra, rentabilidade e proventos não são inventados para preencher a demonstração.
- Ação explícita “Simular esta demonstração” que pré-preenche o simulador com as cinco categorias sintéticas, inclusive Caixa como hipótese visual. O rascunho pode ser editado antes do envio à API; navegar normalmente entre as abas não substitui entradas manuais, enquanto repetir a ação demonstrativa reinicia o rascunho e limpa o resultado anterior.
- Modos claro e escuro com preferência local e respeito à configuração inicial do sistema.

### Carteira privada no MVP

- **Cadastro e autenticação** — O servidor cria ou localiza a conta interna a partir da identidade autenticada. O perfil `local-wallet` usa uma identidade fictícia.
- **Carteiras e metas** — Cada usuário pode manter uma ou mais carteiras, cada uma com suas classes de ativos e metas. O servidor restringe o acesso ao titular e os testes verificam o isolamento entre usuários.
- **Ativos e movimentações** — O usuário cadastra manualmente os ativos, as compras, as vendas e as cotações. Cada cotação inclui data e hora de referência e origem `MANUAL`. O servidor reconstrói a quantidade, o custo e o preço médio a partir das movimentações. O histórico por ativo mostra o resultado realizado educacional de cada venda.
- **Alocação e simulação** — O [painel de alocação](#painel-de-alocação-da-carteira-privada) mostra o valor de mercado das posições, a participação de cada classe e o desvio em relação à meta salva. O simulador permite usar a mesma fotografia da carteira ou preencher os valores manualmente.

A validação do login Google real, a publicação de um ambiente privado e os demais indicadores da visão consolidada continuam pendentes. A aba Visão geral usa dados sintéticos.

### Primeira carteira utilizável

A aba Carteira permite criar e listar carteiras em BRL e salvar de 1 a 20 classes com metas de até quatro casas decimais que somam exatamente 100%. A criação começa com um modelo editável 40/25/15/20. O servidor identifica o titular e controla a versão das metas.

Ao remover uma classe salva do rascunho, o usuário pode restaurá-la antes de salvar ou após uma recusa por vínculo com um ativo. A ação **Restaurar classe** recupera o identificador da classe, o nome e a meta salvos na mesma carteira. Mantém as outras edições e leva o foco ao nome restaurado, sem gravar. Se outra linha usar o mesmo nome, é preciso renomeá-la ou removê-la. Com 20 classes, é necessário liberar uma linha.

Se a interface detectar uma versão mais recente ou o servidor informar conflito de versão, o rascunho permanece visível para revisão. Salvar e restaurar ficam bloqueados até que **Descartar rascunho e recarregar** recupere as metas atuais.

`local-wallet` oferece uma identidade fictícia em loopback para testar PostgreSQL, sessão, recarregamento e logout. `wallet` usa Google OIDC, sem fallback de identidade, e exige origem HTTPS/configuração externa. Sessões JDBC compartilham o PostgreSQL e usam cookie protegido, CSRF e expiração. O ambiente público `demo` mantém somente as consultas sintéticas e o simulador; a aba Carteira explica que persistência não está habilitada.

Cada compra ou venda manual aceita quantidade positiva de até 1 bilhão de unidades, com até 10 casas decimais. A venda também respeita a quantidade disponível. O servidor reconstrói as posições a partir das movimentações salvas.

Cadastrar um ativo só o pré-seleciona na compra se não houver ativo, data, quantidade, preço, taxa, chave de reenvio ou confirmação pendente. Uma taxa digitada como `0` já conta como preenchimento. O cadastro preserva vendas, inclusive em branco, seleções anteriores e cotações em edição. A movimentação exige envio separado.

### Cotação manual e valor estimado

A cotação é um registro imutável associado ao ativo da carteira. O backend multiplica a quantidade derivada pelo preço unitário em `BigDecimal` e arredonda uma única vez para duas casas com `HALF_UP`. Sem uma cotação, o valor fica indisponível. Uma posição zerada com cotação vale `0.00`. A interface mostra a cotação usada, a fonte manual e a data de referência em UTC, com aviso de possível defasagem.

No formulário de cotação, a primeira escolha de ativo preserva o preço e a referência já digitados. Reabrir o mesmo ativo também mantém esses campos. Trocar um ativo já escolhido por outro limpa o preço e a referência. Se ainda houver uma cotação sem confirmação, o usuário precisa confirmá-la antes da troca.

- `POST /api/v1/portfolios/{portfolioId}/assets/{assetId}/quotes` exige sessão, CSRF e o cabeçalho `Idempotency-Key` de até 64 caracteres. Aceita `unitPrice` como string decimal com ponto, valor maior que zero até R$ 1 bilhão e até oito casas decimais. `quotedAt` deve ser uma string ISO 8601 com data, hora, minutos e deslocamento explícito ou `Z`. Segundos e frações de até nove casas são opcionais. O ano em UTC deve ficar entre `0000` e `9999`. A referência deve ser igual ou anterior ao recebimento.
- A resposta contém `id`, `assetId`, `unitPrice`, `quotedAt`, `receivedAt`, `source` (`MANUAL`) e `currency` (`BRL`). Os instantes são normalizados para UTC. Uma criação retorna `201`. Uma repetição equivalente no mesmo ativo e com a mesma chave retorna `200` e a cotação original, inclusive com outro deslocamento para o mesmo instante ou zeros decimais adicionais. Reutilizar a chave da mesma carteira para outra cotação retorna `409`. Carteira ou ativo indisponível para o titular retorna `404`.
- `GET /api/v1/portfolios/{portfolioId}/positions` inclui `latestQuote` e `marketValue` em cada posição. A seleção usa, em ordem decrescente, instante de referência, instante de recebimento e sequência interna do registro. `marketValue` é uma string com duas casas, sem o teto unitário da cotação. Ambos os campos são `null` quando inexiste cotação.
- A mesma leitura privada inclui `unrealizedResult`: para posição positiva cotada, `marketValue` já arredondado em centavos menos custo remanescente em centavos, sem outro arredondamento. A string assinada tem duas casas. Posição zerada devolve `0.00` mesmo sem cotação; posição positiva sem cotação devolve `null`. O custo de compra inclui taxa; vendas retiram custo proporcional pela regra de reconstrução, mas a receita e a taxa de vendas passadas não entram nesta estimativa. Cotação manual antiga mantém o cálculo e o aviso de possível defasagem. Não é rentabilidade, resultado realizado ou apuração fiscal; exclui proventos, impostos, caixa e custos de venda futuros.
- Se a resposta se perder, o formulário preserva a chave e os dados para reenvio enquanto a página estiver aberta. Ao recarregar, a Carteira recupera a última cotação aplicável. Uma cotação retroativa pode ficar fora dessa leitura.
- A Carteira privada mostra os totais e o desvio por classe na fotografia abaixo. A rentabilidade continua no roadmap.

### Fotografia para simular aportes por classe

`GET /api/v1/portfolios/{portfolioId}/simulation-snapshot` requer sessão de carteira e lê metas, posições e últimas cotações do titular em uma transação PostgreSQL `REPEATABLE READ`. Retorna carteira, versão, instante da fotografia, classes e posições com fonte e data da cotação. Cada posição avaliada usa o valor BRL já arredondado pelo backend; o valor da classe é a soma desses valores. O total da carteira soma os subtotais completos no backend e vale `null` se qualquer classe estiver incompleta. Classe sem posição vale `0.00`. Posição com quantidade zero e sem cotação também vale zero. Se uma posição positiva não tiver cotação, a classe fica incompleta e não pode alimentar a simulação até o usuário lançar uma cotação. A Carteira privada e o simulador exibem os valores da mesma resposta, sem refazer somas monetárias na interface.

Na mesma fotografia, `unrealizedResult` de cada posição segue a fórmula limitada acima. O resultado não realizado estimado da classe soma esses valores em centavos, sem novo arredondamento; classe vazia vale `0.00`. Se alguma posição positiva não tiver cotação, o resultado da classe é `null`. O campo é informativo na Carteira e não altera os valores enviados ao motor de aportes.

`totalUnrealizedResult` soma os resultados das classes completas na mesma fotografia, também em centavos e sem novo arredondamento. Uma carteira sem posições retorna `0.00`; se qualquer classe estiver incompleta, o total é `null`. O total não inclui caixa, proventos, impostos ou custos de venda futuros e não modifica a simulação.

Quando o total avaliado é positivo, a participação atual de cada classe é `valor da classe × 100 ÷ total`, arredondada a quatro casas decimais com `HALF_EVEN`, como no resultado do simulador. O desvio em pontos percentuais é a participação arredondada menos a meta cadastrada. Com avaliação incompleta ou total zero, participação e desvio da visão por classe ficam indefinidos para todas as classes; o simulador existente serializa `0.0000` para participação quando seu total é zero. Percentuais exibidos podem não somar exatamente 100% após arredondamento independente.

Ao entrar pelo botão **Usar minha carteira** ou pelo atalho **Simular aporte com esta carteira**, o simulador bloqueia temporariamente a edição do rascunho manual, a restauração do exemplo e o envio enquanto consulta o acesso e a lista de carteiras. Se essa consulta falhar, a edição volta a ficar disponível com os mesmos dados. Abrir outra aba da aplicação durante a consulta cancela a espera e impede que uma resposta tardia substitua o rascunho.

Quando o ambiente não oferece carteiras salvas, como no perfil `demo`, **Usar minha carteira** informa a indisponibilidade e orienta a simular manualmente. Se o recurso estiver habilitado, quem ainda não iniciou uma sessão recebe a orientação de entrar pela aba **Carteira**. O rascunho continua editável. Enviar a simulação manual ou escolher **Restaurar exemplo** remove o aviso. Ao sair da aba em modo manual, o simulador também remove o aviso da consulta, preservando as edições e o resultado ou erro do cálculo.

Após confirmar a lista de carteiras, o simulador só exibe as classes e a soma das metas quando recebe uma fotografia com classes. Sem essa fotografia, o envio fica bloqueado e a interface não aponta uma soma inválida de 0%. No seletor **Carteira salva**, a opção **Escolha uma carteira** desfaz a seleção e oculta a fotografia anterior.

O usuário escolhe a carteira e pode atualizar a fotografia. O simulador avisa sobre possível defasagem das cotações manuais. O cálculo por classe não grava o resultado nem altera a carteira. **Voltar ao modo manual** recupera o rascunho anterior. Ao sair do simulador, a fotografia privada deixa de aparecer. Classes históricas com nome acima de 60 caracteres e totais acima do limite monetário da API precisam de correção na Carteira. A interface aponta a classe sem truncar nomes ou valores.

Ao abrir a Carteira pelo atalho de cotação, o usuário só vê os rascunhos em memória após a confirmação da mesma sessão e do acesso à carteira. Se a verificação falhar temporariamente, é possível tentar novamente. A troca de carteira pede confirmação antes de descartar metas em edição. Compras, vendas e cotações sem confirmação preservam os dados e a chave de reenvio enquanto a página estiver aberta.

Ao retornar ao simulador pelo atalho ou pelo seletor, uma nova fotografia autorizada da mesma carteira recupera uma única vez o aporte e a opção **Incluir vendas para equalizar classes**. O simulador aguarda uma leitura válida mesmo após falha temporária. Uma nova edição dessas escolhas prevalece sobre os valores guardados. Outra carteira não herda as escolhas e a perda de acesso cancela a recuperação. O retorno não inicia o cálculo.

O histórico de cotações da Carteira lista fatos manuais imutáveis por ativo, em páginas de 20 (máximo 100), com preço BRL, instante de referência e instante de recebimento. A ordem é a mesma da escolha da cotação vigente: referência, recebimento e sequência persistida, todos decrescentes. Registrar uma cotação ou recarregar posições reinicia a página visível; mudar de carteira remove os dados anteriores da tela.

### Painel de alocação da Carteira privada

Com uma carteira selecionada, o atalho **Alocação** leva aos totais e à comparação por classe, antes dos formulários de cadastro e movimentação. A mesma fotografia informa o valor de mercado, o resultado não realizado estimado e as posições por classe. Os atalhos para lançar ou atualizar cotações continuam disponíveis junto aos ativos.

Se uma carteira existente não tiver classes, o painel orienta a definir as metas. A primeira classe aparece no painel depois de salva.

Na ordem de exibição das classes, a barra indica a participação atual e o traço marca a meta salva na escala de 0% a 100%. A tela também apresenta ambos os percentuais e o desvio em pontos percentuais por escrito. Usa os valores da fotografia, sem ajustar os arredondamentos nem substituir as metas por rascunhos. Com total positivo, uma classe vazia tem participação de 0%. Com total zero ou cotação pendente, a tela mantém as metas e explica por que a comparação está indisponível, sem desenhar barras.

## 4. Fora do MVP

- Integração automática com B3, bancos, corretoras ou Open Finance.
- Scraping ou uso de endpoints internos/não documentados.
- Importação CSV/Excel e exportação.
- Proventos, eventos corporativos complexos e apuração fiscal.
- Resultado realizado com equivalência a regras contábeis ou fiscais oficiais.
- Watchlist, benchmarks, histórico de rentabilidade e execução de rebalanceamento por venda em ativos específicos.
- Seleção de ativos, análise de perfil, previsão de preço ou recomendação.
- Múltiplas moedas, consolidação cambial e cotações em tempo real.
- Aplicativo móvel, microserviços, filas, cache distribuído e Kubernetes.

Esses itens permanecem como candidatos pós-MVP; não são funcionalidades prometidas.

A intenção de lançar para web e celular foi reforçada em 13 de setembro de 2026. Isso não altera automaticamente o MVP: melhorias de responsividade pertencem à interface atual; PWA e aplicativo nativo continuam propostas sujeitas à aprovação. A demonstração pública sem dados persistidos foi publicada e validada em [pagina-investimentos-demo.onrender.com](https://pagina-investimentos-demo.onrender.com) (ADR-013). Ela não constitui lançamento para carteiras reais. A comparação e os requisitos de segurança/operação estão em [`WEB_MOBILE_PLAN.md`](WEB_MOBILE_PLAN.md).

## 5. Regra do simulador de aportes

### Entradas

- moeda `BRL`;
- valor do novo aporte em escala monetária de duas casas;
- opção booleana `includeSales`, desativada por padrão;
- de 1 a 20 classes com identificador, nome, valor atual e percentual-alvo;
- metas entre `0.0000%` e `100.0000%`, cuja soma deve ser exatamente `100.0000%`.

Quando o usuário pressiona Enter ou sai de um campo monetário, o simulador completa os centavos de valores válidos. O formato brasileiro admite grupos de três dígitos separados por ponto antes da vírgula decimal, como em `1.234,56`. Separadores mal posicionados e espaços entre dígitos permanecem visíveis para validação.

Em classes existentes ou novas, Enter no nome ou na meta percentual preserva o texto e o foco no campo. Tab leva o foco do nome ao valor atual. Essas ações de edição não enviam a simulação. O envio ocorre ao clicar em **Simular distribuição** ou pressionar Enter com o foco no botão.

### Representação e contrato

- O domínio Java converte valores monetários para centavos inteiros (`BigInteger`).
- Percentuais usam unidades de `0.0001` ponto percentual, também em `BigInteger`.
- O JSON recebe e devolve decimais como strings com ponto, evitando perda de precisão no transporte.
- Dinheiro de saída usa duas casas; percentuais usam quatro casas.
- Percentuais derivados apenas para exibição usam `HALF_EVEN` em quatro casas.
- O frontend pode converter valores para `number` somente para largura de gráficos e pistas visuais; o resultado financeiro sempre vem do backend.

### Fórmula

Considere:

- `Cᵢ`: valor atual da classe `i` em centavos;
- `pᵢ`: meta da classe `i`;
- `A`: novo aporte em centavos;
- `T = ΣCᵢ + A`: patrimônio projetado.

Primeiro, o total projetado é repartido pelas metas:

```text
Mᵢ = apportion(T, pᵢ)
Dᵢ = max(Mᵢ - Cᵢ, 0)
Sᵢ = apportion(A, Dᵢ)
```

`Mᵢ` é a meta monetária projetada, `Dᵢ` é o déficit monetário e `Sᵢ` é o aporte sugerido. Classes sem déficit recebem zero. No modo padrão, não são simuladas vendas.

`apportion` usa quotas inteiras pelo método dos maiores restos:

1. calcula a parte inteira de cada quota;
2. soma as partes inteiras;
3. entrega os centavos restantes aos maiores restos;
4. em empate exato, usa `classId` em ordem lexicográfica.

Assim, `ΣSᵢ = A` para toda entrada válida e o resultado não depende da ordem de iteração de mapas.

### Exemplos

Com patrimônio atual de R$ 10.000,00, metas `40/25/15/20` e posições `48/18/14/20`:

- aporte de R$ 2.000,00: Ações R$ 0,00; FIIs R$ 1.200,00; ETFs R$ 400,00; Renda fixa R$ 400,00;
- aporte de R$ 500,00: Ações R$ 0,00; FIIs R$ 375,00; ETFs R$ 79,55; Renda fixa R$ 45,45.

O segundo caso não corrige todos os desvios; distribui todo o valor proporcionalmente aos déficits calculados sobre o total projetado.

### Modalidade opcional com vendas simuladas

Com `includeSales = true`, a compra simulada da classe é `max(Mᵢ - Cᵢ, 0)` e a venda simulada é `max(Cᵢ - Mᵢ, 0)`. A projeção passa a ser exatamente `Mᵢ` em centavos. Compras menos vendas somam o aporte externo, inclusive quando ele é zero. `suggestedContribution` preserva a distribuição do aporte externo; `suggestedPurchase` e `suggestedSale` informam as movimentações hipotéticas completas.

Essa opção foi aprovada pelo autor e não inclui impostos, taxas, liquidez ou quantidades de ativos. Fórmula, exemplo, compatibilidade e limites estão em [`class-rebalancing.md`](class-rebalancing.md).

## 6. Modelo de dados inicial e evolução proposta

A migration `V1__create_identity_and_portfolio_tables.sql` implementa a fundação aprovada abaixo. A primeira fatia autenticada expõe operações de carteira e metas apenas nos perfis privados habilitados. A V2 acrescenta tabelas operacionais `spring_session` e `spring_session_attributes`, sem criar dados de ativos ou movimentações.

### Primeira etapa de persistência implementada

- `app_user`: UUID interno, nome de exibição, versão otimista e timestamps; nenhuma senha local foi criada antecipadamente.
- `external_identity`: vínculo com usuário, `provider`, `subject`, e-mail recebido do provedor, estado de verificação, versão e timestamps. O par `provider + subject` é único; e-mail não identifica a conta e pode se repetir.
- `portfolio`: UUID, nome, moeda-base `BRL`, proprietário, versão e timestamps. O nome é único por proprietário sem diferenciar maiúsculas e minúsculas.
- `allocation_class`: classe configurada dentro da carteira, nome, ordem visual, percentual-alvo vigente, versão e timestamps. Nome e ordem são únicos dentro da carteira; o percentual usa `NUMERIC(7,4)` entre `0.0000` e `100.0000`.

Os UUIDs são gerados pela aplicação, sem extensão específica no banco. Timestamps usam `TIMESTAMPTZ` e o backend opera em UTC. As chaves estrangeiras restringem a exclusão de registros vinculados. A API não oferece exclusão de contas ou carteiras enquanto as regras de retenção e auditoria aguardam definição. A camada de persistência mantém `updated_at` explicitamente.

A soma de metas e o limite de uma a vinte classes são invariantes entre várias linhas. O serviço interno substitui o conjunto completo em uma transação, valida a soma exata `100.0000` com escala de quatro casas e exige ownership em todas as operações. A escrita usa compare-and-set sobre a versão da carteira para rejeitar edição concorrente; um `CHECK` isolado não consegue garantir essas regras.

Na substituição de metas, renomear, reordenar ou alterar o percentual de uma classe preserva seu UUID e a data de criação. Um item sem ID cria uma classe. O serviço rejeita IDs que não pertençam à carteira.

Omitir o ID de uma classe só a remove se ela não tiver ativos cadastrados. Se houver um ativo vinculado, mesmo com posição zerada, a API responde `409` com o código `allocation-class-in-use`. A operação inteira é cancelada e a carteira mantém as metas e a versão anteriores.

A leitura interna obtém carteira e classes em uma única consulta escalar ordenada, sempre filtrada pelo proprietário. Cabeçalho, versão e metas pertencem ao mesmo snapshot da instrução SQL; a projeção não reaproveita entidades antigas no contexto JPA. Isso não bloqueia uma edição posterior e não substitui o compare-and-set ao gravar.

Novos nomes de classes e alterações aceitam até 60 unidades UTF-16 após remover espaços externos, como no contrato atual do simulador. O schema existente continua com `VARCHAR(80)` para preservar registros históricos: nomes maiores ainda são lidos integralmente, mas devem ser renomeados explicitamente antes de um novo envio de metas. Não há truncamento, migration destrutiva nem mudança no contrato público.

Relacionamentos:

```text
app_user 1 ── N external_identity
app_user 1 ── N portfolio 1 ── N allocation_class
```

### Catálogo, ativos da carteira e movimentações

Este modelo descreve a evolução proposta. As tabelas já usadas pela Carteira estão na seção [Persistido versus derivado](#persistido-versus-derivado).

- `instrument`: identidade pública e opcional de um ativo listado selecionado em provedor aprovado; usa símbolo mais MIC/bolsa, nome, moeda, tipo normalizado e referência externa. Não será criado antes da integração real.
- `portfolio_asset`: vínculo privado e obrigatório entre carteira, classe e item acompanhado. Pode referenciar um `instrument` listado ou representar renda fixa cadastrada manualmente.
- `fixed_income_terms`: detalhes 1:1 adicionados somente na fatia de renda fixa, como tipo, emissor, vencimento, indexador, taxa e modo unitário ou nocional.
- `position_movement`: fato imutável de aquisição ou alienação com data/hora, valor bruto, custos, quantidade e preço quando aplicáveis, origem e chave idempotente.
- `manual_valuation`: avaliação privada com tipo `UNIT_PRICE` ou `TOTAL_VALUE`, fonte e instante de referência.
- `income_event`: provento privado introduzido em incremento próprio; não altera quantidade nem custo médio.

Relacionamentos esperados:

```text
instrument 0..1 ── N portfolio_asset N ── 1 portfolio
allocation_class 1 ── N portfolio_asset
portfolio_asset 1 ── N position_movement
portfolio_asset 1 ── N manual_valuation
portfolio_asset 1 ── N income_event
portfolio_asset 1 ── 0..1 fixed_income_terms
```

Ticker isolado não será chave global, pois pode colidir entre bolsas. Resultados externos serão identificados ao menos por símbolo e MIC; a classificação escolhida pelo usuário permanece no `portfolio_asset`, não no catálogo do provedor.

Renda fixa nacional deverá admitir inicialmente `TREASURY`, `CDB`, `LCI`, `LCA`, `CRI`, `CRA`, `DEBENTURE` e `OTHER`. Aplicações do mesmo produto com taxas ou vencimentos diferentes serão itens separados. Esses termos começam descritivos: rentabilidade contratada, accrual, dias úteis, cupons, impostos e marcação a mercado exigem regras próprias antes de qualquer cálculo automático.

Caixa não fará parte da primeira migration. Quando entrar, será modelado por `cash_account` e fatos em `cash_movement`; o saldo será derivado. Até lá, o dashboard conectado mostrará somente o valor das posições, conforme aprovado pelo usuário.

### Persistido versus derivado

Além de identidades, carteiras, classes e metas, o banco guarda os ativos da carteira (`portfolio_asset`), as compras e vendas (`portfolio_movement`) e as cotações manuais (`portfolio_quote`). O servidor calcula as posições, os valores de mercado, os resultados, os totais por classe, os desvios e as sugestões de aporte.

Nos próximos incrementos, o banco deverá guardar apenas os fatos de entrada aprovados. O servidor calculará o principal da renda fixa e o saldo de caixa a partir desses registros quando cada recurso entrar no escopo.

O servidor reconstrói a quantidade, o custo e o preço médio na ordem das movimentações do histórico, sem gravar uma tabela de posições. A venda não pode exceder a quantidade disponível. Eventuais correções deverão preservar a auditoria e provocar nova reconstrução. Armazenar resultados intermediários depende de medições que justifiquem essa mudança.

O histórico privado por ativo mostra os fatos persistidos e o resultado realizado educacional derivado de cada venda, em páginas de 20 registros por padrão (máximo 100), ordenados por data da operação, instante de criação e sequência persistida. O valor bruto da compra inclui taxa e o da venda representa receita bruta antes da taxa. Para cada venda em BRL, `realizedResult = grossAmount - saleFee - removedCost`, como string decimal assinada com duas casas; valor negativo indica prejuízo. A compra não tem resultado realizado (`null`). A venda parcial retira `custo anterior × quantidade vendida ÷ quantidade anterior`, arredondado em centavos por `HALF_UP`; a venda total retira todos os centavos residuais. O backend reconstrói o histórico completo antes de paginar, portanto uma compra retroativa recalcula os resultados das vendas posteriores. A navegação por páginas deve ser reiniciada após nova movimentação. Este valor não representa rentabilidade nem apuração de tributos e não inclui caixa ou proventos.

### Precisão proposta no PostgreSQL

- dinheiro consolidado: `NUMERIC(19,2)`;
- preço unitário: `NUMERIC(19,8)`;
- quantidade: `NUMERIC(28,10)`;
- taxa contratada: `NUMERIC(13,8)` com unidade explícita;
- percentual: `NUMERIC(7,4)` com `CHECK` entre 0 e 100;
- moeda: código ISO 4217, inicialmente limitado a `BRL`.

O mapeamento Java das metas usa `BigDecimal` com escala validada nas bordas; os futuros valores monetários continuarão exigindo tipos de valor no domínio. Nenhuma coluna monetária usará `REAL` ou `DOUBLE PRECISION`.

### Auditoria e idempotência

- `created_at`, `updated_at`, `version` e identificadores imutáveis nas entidades mutáveis da primeira migration.
- Registros de movimentação devem preservar autoria e momento de criação.
- Quando importação entrar no escopo, criar `import_batch` com hash do arquivo normalizado e restrição única por carteira; cada linha terá número e chave idempotente.
- Não criar tabelas de importação antes desse incremento.

### Limites conhecidos

- O modelo inicial não cobre desdobramentos, grupamentos, amortizações, subscrições, transferências de custódia ou tributação.
- Instrumento global, renda fixa, movimentações, caixa, avaliações e proventos não pertencem à primeira migration; o desenho apenas reserva um caminho de evolução.
- A edição de metas exige sessão privada e mantém as classes com ativos vinculados. O perfil público `demo` não oferece essa operação.
- A metodologia de preço médio será uma simplificação educacional documentada, não uma apuração fiscal oficial.
- A estratégia de correção/remoção de movimentações precisa ser aprovada antes da migration correspondente.

## 7. Requisitos não funcionais

- Responsividade a partir de 320 px e navegação por teclado nos fluxos críticos.
- Nos históricos de movimentações e cotações, **Próxima**, **Anterior** e **Tentar novamente** levam o foco imediatamente ao botão **Ocultar movimentações** ou **Ocultar cotações** do mesmo ativo e o mantêm visível. A resposta não desloca o foco se o usuário já saiu do painel.
- API sem stack trace ou detalhes internos em respostas.
- Segredos somente em ambiente local/CI; exemplos sempre fictícios.
- Verificações reproduzíveis por wrappers e lockfiles.
- Migrations Flyway versionadas e imutáveis; estrutura e mapeamentos JPA devem ser validados pelo Hibernate em PostgreSQL real antes de concluir o INC-008.
- `main` estável e publicação somente após aprovação do estado exato.
