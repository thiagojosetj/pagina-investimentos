# Roadmap

O roadmap usa fatias verticais de aproximadamente uma a três horas. Itens futuros são propostas; decisões materiais continuam sujeitas à aprovação do autor.

## Entrada de dados e navegação

Os ajustes abaixo entraram na `main` nos PRs #61, #62 e #63 sem alterar as fórmulas ou os contratos da API. O [roteiro de verificação](PROJECT_STATUS.md#entrada-de-dados-e-navegação) também cobre a identificação de ativos, os rascunhos e o foco ao lançar cotações no piloto local.

- **Simulador e Ativos** — Preservar números malformados para correção, aceitar a notação brasileira e manter o foco ao editar metas ou reabrir detalhes.
- **Carteira** — Manter os vínculos ao restaurar classes, proteger rascunhos durante cadastros e trocas de ativo, explicar o limite de quantidade e manter o foco ao navegar pelos históricos.
- **Simulação com carteira salva** — Proteger o rascunho manual durante a consulta e recuperar uma vez o aporte e a opção de vendas ao voltar da cotação para a mesma carteira.

## Acompanhamento dos incrementos — 1 de outubro de 2026

As tarefas abaixo não substituem as dependências das fases seguintes. Cada sessão entrega um resultado pequeno, não autenticação, deploy ou aplicativo completo em três horas. Contexto web/celular em [`WEB_MOBILE_PLAN.md`](WEB_MOBILE_PLAN.md).

| ID / prioridade | Objetivo e dependências | Aceite e verificações | Definition of Done / status |
| --- | --- | --- | --- |
| HARD-001 / alta | Fechar bypass do limite JSON sem `Content-Length`; depende da proteção HTTP existente | Limite de bytes reais, leitura limitada, mesmo 413, corpo válido preservado; testes de fronteira, UTF-8 e controller | Concluído no PR #6; CI da `main` com o merge aprovada |
| WEB-001 / alta | Corrigir cortes em 320 px e foco ao adicionar/remover classes; depende INC-004 | Controles dentro do painel, labels legíveis, foco previsível; testes de componente e inspeção geométrica em navegador | Concluído no PR #6; CI da `main` com o merge aprovada |
| WEB-002 / média | Pré-preencher o simulador com o cenário sintético da visão geral; depende INC-004 e da visão demonstrativa | Ação explícita, cinco categorias inclusive Caixa hipotético, sem requisição antes do envio; navegação simples preserva rascunho, repetição da ação reinicia rascunho/resultado; testes de componente | Concluído no PR #8; CI da `main` aprovou Backend, Frontend e Public demo image |
| WEB-003 / média | Refinar navegação, tema, alocação e resultado sem mudar regras financeiras; depende WEB-001 e WEB-002 | Rascunho preservado, loading acessível, barras e resultado com movimento breve, preferência por menos movimento respeitada; testes de componente e `npm run check` | Concluído localmente em 22/09: 52 testes backend sem Docker e 24 frontend; sem dependência visual nova |
| WEB-004 / baixa | Corrigir o foco de controles compostos e completar centavos no frontend após WEB-001 | Contorno único para `R$` e `%`. Completar os centavos de valores monetários válidos ao pressionar Enter ou sair do campo, sem enviar a simulação | Concluído localmente em 24/09 com 25 testes frontend, format-check, lint, typecheck e build. Sem mudança financeira ou de API |
| SIM-001 / média | Equalizar classes com vendas hipotéticas opcionais; depende INC-002/003/004 e ADR-014 | Padrão sem vendas, conservação do dinheiro, aporte zero e contrato compatível; testes de domínio, API e interface | Implementado; detalhes abaixo e em `class-rebalancing.md` |
| WEB-005 / média | Melhorar anúncios assistivos e controle da espera; depende SIM-001 | Região de estado persistente, metas exatas em texto, cancelamento e timeout de 120s; testes de componente e API cliente | Concluído; CI do PR #10 com 41 testes frontend, lint, typecheck e build |
| WEB-006 / baixa | Apresentar vendas opcionais como switch deslizante; depende SIM-001 | Off claro/esquerda, on verde/direita; clique, Tab/Espaço, foco, temas e movimento reduzido sem mudar cálculo | Concluído no PR #11; CI completa aprovada |
| WEB-007 / média | Abrir uma aba dedicada à consulta dos ativos sintéticos; depende da visão geral demonstrativa | Busca, filtros, ordenação, detalhes acessíveis, estado vazio e três opções de navegação; sem cadastro, API externa ou cálculo financeiro novo | Concluído no PR #11; CI completa aprovada |
| WEB-008 / baixa | Ligar o filtro da visão geral à aba Ativos; depende WEB-007 | Atalho para todos ou categoria de investimento; Caixa sem atalho; navegação comum preserva o estado e ação explícita reinicia a consulta; testes de componente e integração | Concluído no PR #11; CI completa aprovada |
| WEB-009 / média | Corrigir seletor, destaque do ativo e posição da navegação; depende WEB-007 | Temas sem seta nativa branca, seleção destacada também no hover, troca de aba volta ao topo sem cortar cabeçalho | Implementado; testes de regressão e navegador em 320/390/1280 px nos dois temas aprovados |
| HARD-002 / alta | Proteger e reduzir custo da demonstração; depende RELEASE-001 | Headers inclusive 413, CSP só demo, cache/gzip, limites Tomcat e defaults na imagem; testes Java e smoke da CI | Concluído; CI do PR #10 com 88 testes backend (20 PostgreSQL) e smoke da imagem aprovados |
| DEV-001 / alta | Permitir testar o simulador sem o Docker local; depende da API pura existente | Perfil opt-in sem banco, POST real com cinco classes pelo proxy Vite, erro 502 claro; testes de contexto/HTTP e frontend | Concluído; CI de `main` aprovou a cobertura PostgreSQL e a imagem pública |
| DEV-002 / média | Permitir validação local parcial sem Docker; depende dos testes existentes | `check.ps1 -SkipDocker` não chama Docker, exclui apenas a tag `postgres` e preserva todas as verificações web | Concluído; última execução local com 78 testes backend e 60 frontend; modo completo/CI continuam obrigatórios |
| INC-008A / alta | Preservar IDs das classes; depende INC-008 | Renomeação, reordenação, criação e remoção sem perder a identidade das classes mantidas; ownership e concorrência | Implementado e validado no PR #7 |
| INC-008B / alta | Garantir snapshot consistente de carteira/metas; depende INC-008 | Uma consulta escalar; teste concorrente e snapshot com contexto JPA antigo; nomes novos até 60, históricos preservados | Concluído no PR #11; regressões PostgreSQL aprovadas na CI |
| INC-010A / alta | Concluir threat model web; depende ADR-009 | Fluxo OIDC, sessão, CSRF, redirects, logout, expiração e ownership revistos; testes previstos e decisões explicitadas | Direção delegada e implementada em 01/10; Google real e hospedagem privada continuam pendentes |
| RELEASE-001 / alta | Publicar uma demonstração sem banco no Render Free; depende do perfil `demo`, empacotamento único e CI | Site e API na mesma origem HTTPS, health `UP`, simulação real, sem carteiras salvas; CI da imagem e teste do URL | Concluído em [pagina-investimentos-demo.onrender.com](https://pagina-investimentos-demo.onrender.com): commit `270fa663`, HTTP 200, health `UP` e resposta sintética `40.00/60.00` |
| RELEASE-002 / futura | Planejar hospedagem de contas e carteiras persistidas; depende de autenticação e revisão de privacidade | Custos, banco durável, backups/restauração, segurança e observabilidade revisados com fontes oficiais | Proposta separada; a vitrine gratuita não guarda dados |
| PWA-001 / futura | Validar instalação online-first; depende aprovação específica e ambiente HTTPS | Manifest, ícones e instalação nos dispositivos escolhidos; sem cache privado ou promessa offline | Proposto: prova real e limitações documentadas |
| MOBILE-001 / futura | Avaliar uma tela nativa autenticada; depende necessidade nativa/lojas confirmada | Comparar login, UX, testes, distribuição e custo com Expo ou Capacitor | Proposto: ADR aprovado; nenhum segundo cliente antecipado |

### WEB-002 — Transferência explícita da demonstração para o simulador

- **Status:** concluído no PR #8; CI aprovou Backend, Frontend e Public demo image.
- **Prioridade:** média.
- **Objetivo:** permitir testar o cálculo a partir do mesmo cenário sintético mostrado na visão geral, sem redigitar as classes.
- **Dependências:** INC-004 e visão geral demonstrativa existente.
- **Critérios de aceite:** “Simular esta demonstração” carrega as cinco categorias, seus valores e metas — Caixa é apenas hipótese visual — e um aporte inicial editável; nenhuma requisição é enviada até confirmar a simulação; a navegação comum preserva o rascunho manual; nova transferência explícita substitui o rascunho e limpa o resultado anterior. Não há leitura de carteira salva, login ou novo modelo de caixa.
- **Verificações:** testes da transformação do cenário e de componentes para pré-preenchimento, ausência de requisição antecipada, preservação na navegação e reinício explícito; format-check, lint, typecheck e build frontend.
- **Definition of Done:** o cenário demonstrativo pode ser transferido, editado e enviado à API real sem duplicar a regra financeira no navegador, com testes pertinentes aprovados e limitações descritas.

### SIM-001 — Equalização opcional com vendas simuladas

- **Status:** concluído e validado na CI do PR #10 em 27/09/2026; deploy no Render deve ser conferido separadamente.
- **Prioridade:** média.
- **Objetivo:** oferecer “Incluir vendas para equalizar classes” mantendo novos aportes como padrão.
- **Dependências:** INC-002, INC-003, INC-004 e ADR-014.
- **Critérios de aceite:** opção desmarcada inicialmente; compras/vendas hipotéticas por classe; compras menos vendas igual ao aporte; projeção igual às metas monetárias; aporte zero; contrato anterior compatível; troca de modo invalida resultado pendente.
- **Verificações:** domínio em centavos, empates e permutação, carteira vazia, metas zero, valores grandes, API e interface; format-check, lint, typecheck e build.
- **Definition of Done:** fluxo integrado verificado com API real e exemplo sintético, regra documentada, commits revisáveis e três jobs da CI aprovados. Ordens e seleção de ativos permanecem fora desse incremento.

## Fase 0 — Fundação e primeira fatia

### WEB-007 — Exploração demonstrativa de ativos

- **Objetivo:** oferecer uma consulta mais detalhada por ativo, além da visão geral e do simulador.
- **Prioridade:** média; fatia de interface independente de autenticação.
- **Dependências:** fixture sintética e navegação existentes; cadastro conectado continua dependente de INC-011/012/013.
- **Critérios de aceite:** sete ativos em quatro categorias, caixa fora da lista, busca insensível a acentos/maiúsculas, combinação com categoria e ordem alfabética, detalhes com fonte/data e participação do cenário completo, filtros preservados na navegação e nenhum rascunho financeiro substituído sem ação explícita.
- **Verificações:** Vitest de busca/filtros/detalhes/navegação, formatação, lint, typecheck, build e inspeção claro/escuro em 320 px e desktop. Nenhum indicador financeiro calculado ou dado salvo no navegador.
- **Definition of Done:** consultas funcionam com os exemplos existentes, estados sem resultado e foco são úteis, limitações ficam visíveis e regressões do simulador permanecem aprovadas. CI e integração na `main` concluídas no PR #11; o deploy tem verificação separada.

### WEB-008 — Atalho contextual para consulta de ativos

- **Objetivo:** abrir a aba Ativos já filtrada pela categoria escolhida na visão geral demonstrativa.
- **Prioridade:** baixa; melhoria de navegação sem regra financeira nova.
- **Dependências:** WEB-007 e fixture sintética compartilhada.
- **Critérios de aceite:** Todos abre os sete investimentos; cada categoria de investimento abre apenas seus itens; Caixa informa que não é ativo; busca, ordenação e detalhe anteriores são reiniciados apenas pela ação explícita. A navegação comum continua preservando o estado das abas e o simulador.
- **Verificações:** testes de componente e integração para categorias, Caixa e preservação/reinício; format-check, lint, typecheck, build e inspeção responsiva em temas claro/escuro.
- **Definition of Done:** fluxo no navegador e suíte frontend aprovados, sem cadastro, cotação, persistência ou modificação no cálculo da API. Integrado no PR #11 com validação PostgreSQL aprovada.

### INC-001 — Estrutura e documentação inicial

- **Status:** concluído.
- **Objetivo:** criar uma raiz reproduzível, documentar produto, decisões e ambiente.
- **Dependências:** stack e escopo inicial aprovados.
- **Critérios de aceite:** arquivos obrigatórios presentes; exemplos sintéticos; comandos sem caminhos absolutos.
- **Verificações:** revisão de links, busca de secrets e validação dos XMLs/YAML.
- **Definition of Done:** documentação reflete somente o que existe e a raiz abre no IntelliJ.

### INC-002 — Regra pura de alocação

- **Status:** concluído.
- **Objetivo:** distribuir um aporte proporcionalmente aos déficits monetários projetados.
- **Dependências:** ADR-003 e ADR-004.
- **Critérios de aceite:** sem ponto flutuante; sem vendas; soma das sugestões igual ao aporte; desempate determinístico.
- **Verificações:** casos de R$ 2.000, R$ 500, carteira vazia, aporte zero, um centavo, entradas inválidas e invariantes.
- **Definition of Done:** domínio independente de HTTP com testes verdes e regra documentada.

### INC-003 — API do simulador

- **Status:** concluído.
- **Objetivo:** expor a regra por um contrato HTTP versionado.
- **Dependências:** INC-002.
- **Critérios de aceite:** DTOs explícitos, strings decimais, validação, Problem Details e OpenAPI.
- **Verificações:** MockMvc para sucesso, soma inválida, decimal inválido, item nulo, percentual fora do limite e JSON malformado.
- **Definition of Done:** endpoint empacotado pelo Maven e contrato navegável no Swagger UI.

### INC-004 — Interface funcional do simulador

- **Status:** concluído.
- **Objetivo:** entregar uma tela responsiva que consuma a API real.
- **Dependências:** INC-003.
- **Critérios de aceite:** editar/adicionar/remover classes, normalizar vírgula, mostrar loading/empty/error/success e comparar alocação atual/projetada.
- **Verificações:** Prettier, Oxlint, TypeScript, Vitest, Testing Library e build Vite.
- **Definition of Done:** fluxo crítico testado e nenhuma regra financeira duplicada no navegador.

### INC-005 — CI e primeira publicação

- **Status:** concluído.
- **Objetivo:** publicar o repositório e validar os dois módulos no GitHub Actions.
- **Dependências:** INC-001 a INC-004 e aprovação do estado exato do push.
- **Critérios de aceite:** repositório público vazio criado, `origin` correto, push normal de `main`, jobs backend/frontend verdes.
- **Verificações:** comparar `HEAD` local/remoto, inspecionar execução real e confirmar árvore limpa.
- **Definition of Done:** URL clonável e primeira CI concluída com sucesso; não basta o YAML existir.

## Fase 1 — Persistência de carteiras e metas

### INC-006 — Ratificar o primeiro modelo persistido

- **Status:** concluído.
- **Objetivo:** revisar usuários, carteiras, classes e metas antes da migration.
- **Dependências:** modelo proposto em `PROJECT_SPEC.md` e aprovação do usuário.
- **Critérios de aceite:** entidades, ownership, escalas, constraints, auditoria e dados derivados definidos.
- **Verificações:** revisão de ownership, exclusão restrita, concorrência otimista, escalas, índices e evolução do schema.
- **Definition of Done:** decisão registrada sem criar tabela antecipadamente.

### INC-007 — PostgreSQL, Flyway e teste de integração

- **Status:** concluído.
- **Objetivo:** conectar a API ao banco e aplicar a primeira migration versionada.
- **Dependências:** INC-006.
- **Critérios de aceite:** configuração por ambiente, migration imutável, healthcheck e isolamento do Compose.
- **Verificações:** Testcontainers com PostgreSQL 18.6 real, startup do contexto, aplicação da V1, constraints principais e `docker compose config`.
- **Definition of Done:** clone limpo cria o schema pelo Flyway, sem `db push`, DDL do Hibernate ou alteração manual.

### INC-008 — Carteira, classes e metas na camada de aplicação

- **Status:** concluído; ainda sem endpoint público por decisão de escopo.
- **Objetivo:** persistir e consultar uma carteira fictícia com suas metas na camada de aplicação, ainda sem expor operações anônimas.
- **Dependências:** INC-007.
- **Critérios de aceite:** validação de uma a vinte classes e soma exata `100.0000`, transação integral, compare-and-set pela versão da carteira e ownership obrigatório em toda operação; nenhum usuário fixo, controller ou endpoint provisório.
- **Verificações:** cinco testes puros da validação das metas e oito testes de serviço/repository com PostgreSQL real aprovados; suíte backend completa com 37 testes e zero falhas.
- **Definition of Done:** atendida — os dados são relidos em nova transação, ownership/concorrência/rollback foram validados e a camada de aplicação não expõe entidades JPA.
- **Limite conhecido:** o fluxo interno anterior recriava UUIDs; o INC-008A preserva os IDs das classes mantidas. A política de remoção de classes vinculadas a ativos foi definida no INC-012A e aplicada no INC-013.

### INC-008A — IDs estáveis das classes de alocação

- **Status:** implementado e validado na CI do PR #7; o estado da integração pode ser conferido no próprio PR.
- **Objetivo:** preservar a identidade de classes mantidas ao substituir as metas de uma carteira.
- **Prioridade:** alta.
- **Dependências:** INC-008 e aprovação do incremento seguinte pelo usuário.
- **Critérios de aceite** — Editar ou reordenar uma classe preserva o ID. Um ID nulo cria uma classe. Omitir um ID só remove a classe se ela não tiver ativos vinculados. O serviço rejeita IDs repetidos, desconhecidos ou de outra carteira. A troca de nomes ou de ordem respeita os índices únicos e cada substituição bem-sucedida avança a versão da carteira uma vez.
- **Verificações:** 24 testes backend locais sem Docker; 44 testes backend na CI, incluindo 13 testes de integração PostgreSQL do serviço, todos sem falhas; Frontend CI aprovado.
- **Definition of Done:** atendida — testes reais aprovados, documentação atualizada, diff revisado e PR publicado.

### INC-009 — Persistência na interface

O INC-008B foi validado na CI do PR #11; a direção de autenticação foi delegada pelo autor em 01/10. Decisões e tarefas de operação do login estão em [`AUTH_SECURITY_PLAN.md`](AUTH_SECURITY_PLAN.md).

- **Status:** primeira fatia implementada: criação/listagem e edição de metas, restrita ao ambiente autenticado habilitado; validação do cliente Google real e publicação privada pendentes.
- **Objetivo:** carregar e editar as metas da carteira no fluxo existente.
- **Dependências:** INC-008 e INC-011.
- **Critérios de aceite:** estados de carregamento, conflito, erro e confirmação; nenhuma perda silenciosa.
- **Verificações:** testes de componente e integração com fake da API.
- **Definition of Done:** recarregar a página recupera a configuração persistida.

## Fase 2 — Identidade e isolamento

### INC-010 — Decidir autenticação e ameaças básicas

- **Status:** direção Google OpenID Connect e sessão backend aprovados; threat model e primeira implementação em `AUTH_SECURITY_PLAN.md`. Google real e hospedagem privada ainda não configurados.
- **Objetivo:** detalhar Google OpenID Connect, criação da conta interna e sessão por cookie sem expor secrets ao frontend.
- **Dependências:** INC-007.
- **Critérios de aceite:** redirects permitidos, vínculo por `provider + subject`, CSRF, cookies, expiração, rate limit, logout e ownership documentados.
- **Verificações:** threat model pequeno e revisão dos contratos públicos afetados.
- **Definition of Done:** fluxo e configuração aprovados antes de implementar a identidade externa.

### INC-011 — Autenticação e autorização vertical

- **Status:** primeira fatia Google OIDC, sessão JDBC/CSRF e ownership implementada; testes locais usam identidade fictícia em perfil explícito. Validação Google real e operação pública privada pendentes.
- **Objetivo:** entrar com Google, criar ou localizar a conta interna, sair e proteger uma carteira do usuário.
- **Dependências:** INC-008 e INC-010.
- **Critérios de aceite:** identidade validada pelo backend, sessão segura e verificação de ownership no servidor; e-mail não é usado como identificador imutável.
- **Verificações:** testes de autenticação, CSRF, usuário anônimo e tentativa de acesso cruzado.
- **Definition of Done:** usuário A não consegue ler ou alterar recurso do usuário B.

## Fase 3 — Ativos e movimentações manuais

### INC-012 — Ratificar modelo de movimentações

- **Status** — O INC-012A ratificou as regras da compra manual e da posição derivada em 29/11/2026. A [venda manual](MANUAL_SALE_DESIGN.md) foi implementada no INC-014. O estorno segue pendente de decisão.
- **Regras aprovadas para compra:** [`MANUAL_PURCHASE_PLAN.md`](MANUAL_PURCHASE_PLAN.md).
- **Objetivo:** definir ativos, compras, vendas, custos, ordenação, correções e auditoria.
- **Dependências:** INC-011.
- **Critérios de aceite:** escalas numéricas, invariantes e limites educacionais explícitos.
- **Verificações:** exemplos de compra parcial, múltiplas compras, venda e venda acima da posição.
- **Definition of Done:** regra de reconstrução aprovada antes da migration.

### INC-013 — Compra manual e posição derivada

- **Status:** implementado, validado localmente e integrado à `main` remota.
- **Objetivo:** cadastrar um ativo da carteira, registrar compra manual e mostrar quantidade, custo e preço médio derivados.
- **Dependências:** INC-012A.
- **Critérios de aceite:** comandos com propriedade e validação no servidor, compra atômica e idempotente, posição determinística e recuperada após recarregar.
- **Verificações:** testes de domínio, API, PostgreSQL e interface, fluxo `local-wallet` com dados sintéticos e inspeção responsiva nos dois temas. Resultados no [status do projeto](PROJECT_STATUS.md#inc-013--compra-manual-e-posição-derivada).
- **Definition of Done:** fatia backend/frontend funcional com dados fictícios e verificações locais registradas.

### INC-014 — Venda manual e validações

- **Status:** implementado, validado localmente e integrado à `main` remota.
- **Objetivo:** registrar venda sem permitir posição negativa.
- **Dependências:** INC-013.
- **Critérios de aceite:** quantidade disponível verificada no servidor; simplificação de resultado claramente rotulada.
- **Verificações:** venda total/parcial, ordem temporal e concorrência básica.
- **Definition of Done:** posição reconstruída corretamente e teste de regressão para overselling.

### INC-015 — Cotação manual e valor estimado por posição

- **Status:** implementado, validado e integrado à `main` remota (PR #32).
- **Objetivo:** registrar cotação manual em BRL por ativo e mostrar o valor estimado da posição na Carteira.
- **Dependências:** INC-013 e INC-014.
- **Critérios de aceite:** histórico imutável e idempotente, escolha da cotação por referência e recebimento, fonte `MANUAL`, possível defasagem visível e valor indisponível quando falta cotação.
- **Verificações:** precisão, sessão e CSRF, API, PostgreSQL com concorrência, isolamento entre usuários e fluxo de interface. Os resultados locais estão no [status do projeto](PROJECT_STATUS.md#inc-015--cotação-manual-e-valor-estimado-por-posição).
- **Definition of Done** — O usuário registra e recupera a cotação e a estimativa por posição. O PR #32 integrou o preenchimento do simulador pela carteira salva (INC-024) e a visão por classe na Carteira privada (INC-025).

### INC-014A — Histórico privado de movimentações por ativo

- **Status:** implementado, validado e integrado à `main` remota (PR #35).
- **Objetivo:** permitir conferir, após recarregar, os fatos imutáveis de compra e venda que formam cada posição.
- **Critérios de aceite:** página privada de até 100 movimentos (20 por padrão), propriedade de carteira e ativo, ordem por data da operação, criação e sequência persistida; carteira trocada não conserva histórico na tela.
- **Verificações:** fluxo de compra/venda, lançamento retroativo, carteira e ativo alheios, vazio, paginação, erro e teclado.

### CART-9 — Resultado realizado educacional por venda

- **Status** — Integrado à `main` no PR #52 em 15/12/2026.
- **Objetivo:** mostrar no histórico privado o resultado derivado de cada venda em BRL.
- **Regra:** receita bruta menos taxa de venda e custo retirado; custo de compra inclui taxa, venda parcial usa proporção com `HALF_UP` em centavos e venda total remove o residual. Recalcular o histórico inteiro antes da paginação, inclusive após compra retroativa. Compra não tem resultado.
- **Verificação do cliente** — Os testes integrados no PR #54 confirmam que `readMovements` aceita `realizedResult` nulo nas compras e texto decimal com duas casas nas vendas, incluindo prejuízo e zero. Um único registro incompatível invalida a página inteira.
- **Limites:** sem total realizado, rentabilidade, tributos, caixa, proventos ou cotação externa.

### INC-015A — Histórico privado de cotações manuais

- **Status:** implementado, validado e integrado à `main` remota (PR #36).
- **Objetivo:** conferir após recarga preço, fonte, referência e recebimento das cotações do ativo.
- **Critérios de aceite:** páginas de 20 registros por padrão (máximo 100), propriedade de carteira e ativo, ordem da cotação vigente (referência, recebimento e sequência persistida), mais recente primeiro; troca de carteira e nova cotação atualizam a tela.
- **Verificações:** endpoint privado, PostgreSQL, interface com vazio, erro, retry, homônimos e paginação.

## Fase 4 — Acompanhamento da carteira

Os itens desta fase refletem a visão desejada, mas a divisão entre MVP e pós-MVP ainda precisa ser ratificada.

### INC-016 — Definir indicadores e fórmulas

- **Status** — A fotografia privada mostra o resultado não realizado estimado por posição, classe e no total. O histórico mostra o resultado realizado educacional de cada venda (CART-9). Os demais indicadores ainda exigem definição.
- **Objetivo:** definir patrimônio, saldo, custo, preço médio, resultados, rentabilidade e indicadores de proventos sem ambiguidade.
- **Dependências:** modelo de movimentações do INC-012.
- **Critérios de aceite:** período, fórmula, escala, arredondamento e tratamento de compras, vendas, custos e proventos documentados.
- **Verificações:** exemplos sintéticos normais e casos-limite calculados manualmente.
- **Definition of Done:** fórmulas aprovadas antes de aparecerem na API ou na interface.

### INC-017 — Dashboard por categoria e ativo

- **Status** — O PR #55 integrou à `main` o [painel de alocação da Carteira privada](PROJECT_SPEC.md#painel-de-alocação-da-carteira-privada). A fotografia reúne valores e resultado não realizado estimado por posição, classe e total. O painel compara a participação de cada classe com a meta salva. Os demais indicadores aguardam definição.
- **Objetivo:** consolidar valor das posições, resultados e alocação em uma superfície responsiva; caixa só compõe o saldo depois do INC-023.
- **Dependências:** INC-015 e INC-016.
- **Critérios de aceite:** visão por categoria e ativo, estados sem dados/cotação e origem dos valores visível.
- **Verificações:** testes de domínio, endpoint, componente e integração frontend/backend.
- **Definition of Done:** o dashboard reconcilia seus totais com as movimentações e cotações persistidas.

### INC-018 — Proventos manuais e indicadores

- **Status:** proposto.
- **Objetivo:** registrar proventos e exibir totais por ativo e período.
- **Dependências:** INC-013 e INC-016.
- **Critérios de aceite:** tipo, data de referência, data de pagamento, valor e moeda validados; fórmulas claramente rotuladas.
- **Verificações:** dividendos, JCP, rendimentos, estorno e períodos sem pagamento; amortizações exigem um incremento próprio.
- **Definition of Done:** os indicadores podem ser reproduzidos a partir dos fatos persistidos.

### INC-019 — Pesquisa e contrato do primeiro provedor de mercado

- **Status:** pesquisa inicial concluída; shortlist e contrato ainda exigem aprovação.
- **Objetivo:** selecionar uma fonte legalmente adequada para metadados e cotações com fallback manual.
- **Dependências:** universo inicial de ativos aprovado.
- **Critérios de aceite:** documentação oficial, termos, licença, custo, cobertura, defasagem, rate limit e atribuição registrados.
- **Verificações:** prova técnica isolada, timeout, indisponibilidade, símbolo ausente e fake determinístico.
- **Definition of Done:** provedor e contrato aprovados antes de integrar dados externos ao domínio.

### INC-020 — Gráficos de composição e evolução

- **Status** — A comparação da participação atual com a meta salva por classe integra o INC-017. Gráficos por ativo e de evolução histórica seguem como propostas.
- **Objetivo:** visualizar alocação por classe/ativo e evolução dos indicadores aprovados.
- **Dependências:** INC-017 e histórico suficiente.
- **Critérios de aceite:** unidades, períodos, legendas, tooltips e estados vazios acessíveis; nenhum gráfico implica previsão.
- **Verificações:** testes de transformação dos dados, componentes e responsividade.
- **Definition of Done:** cada gráfico usa dados reconciliados e informa período e fonte.

### INC-021 — Busca e cadastro assistido de ativos listados

- **Status:** proposto; depende do primeiro provedor aprovado.
- **Objetivo:** filtrar por tipo e pesquisar símbolo ou nome, como FIIs contendo `MX`, antes de registrar um ativo na carteira.
- **Dependências:** INC-013 e INC-019.
- **Critérios de aceite:** debounce, cancelamento de resposta obsoleta, filtro por tipo/mercado, identidade de integração por provedor + ID externo, listagem identificada por símbolo + MIC, metadados normalizados e formulário editável de compra.
- **Verificações:** busca vazia, nome parcial, símbolo parcial, homônimos em bolsas diferentes, tipo sem resultado, rate limit, indisponibilidade e fake determinístico.
- **Definition of Done:** selecionar um resultado preenche somente metadados públicos; quantidade, preço de compra, data, custos e classe continuam sob controle do usuário.

### INC-022 — Renda fixa nacional manual

- **Status:** proposto; universo inicial aprovado, regras de cálculo pendentes.
- **Objetivo:** cadastrar Tesouro, CDB, LCI, LCA, CRI, CRA, debênture e outros contratos sem depender de ticker universal.
- **Dependências:** INC-013 e modelo `fixed_income_terms` aprovado.
- **Critérios de aceite:** emissor, tipo, vencimento, indexador, taxa e modo unitário/nocional validados; avaliação manual com data e fonte.
- **Verificações:** produtos com taxas/vencimentos diferentes, prefixado, percentual de índice, índice + spread, ausência de avaliação e dados inválidos.
- **Definition of Done:** a posição aparece separadamente e nenhuma rentabilidade contratada ou marcação a mercado é inventada.

### INC-023 — Conta e movimentações de caixa

- **Status:** proposto; não pertence à primeira migration.
- **Objetivo:** incluir caixa real no saldo por meio de fatos reconciliáveis.
- **Dependências:** movimentações da carteira estáveis e modelo de caixa aprovado.
- **Critérios de aceite:** depósitos, retiradas e eventos vinculados são idempotentes; saldo é sempre derivado e não fica negativo sem regra explícita.
- **Verificações:** concorrência, estorno, compra/venda, provento, custo e isolamento entre usuários.
- **Definition of Done:** saldo total soma posições avaliadas e caixa reconciliado sem dupla contagem.

### INC-024 — Simulador preenchido pela carteira salva

- **Status** — Integrado à `main` no PR #32 em 05/12/2026. Desde o PR #53, o atalho de cotação do simulador preserva os rascunhos da Carteira em memória e só os exibe após confirmar a sessão e o acesso à carteira. A regra por ativo continua pendente.
- **Objetivo:** oferecer “usar minha carteira” para carregar posições avaliadas e metas do usuário sem redigitação.
- **Dependências:** INC-009, INC-015 e autorização do INC-011.
- **Critérios de aceite:** somente carteiras pertencentes ao usuário podem ser selecionadas; valores, fontes e instante da fotografia ficam visíveis; a simulação não altera a carteira.
- **Verificações:** carteira vazia, posição sem avaliação, cotação defasada, troca de carteira, acesso cruzado e atualização da fotografia.
- **Definition of Done:** o simulador reproduz a soma por classe da fotografia selecionada e permite voltar ao preenchimento manual. Distribuição por ativo só entra após metas ou regra por ativo aprovadas.

### INC-025 — Visão por classe na Carteira privada

- **Status:** integrado à `main` no PR #32 em 05/12/2026; a demonstração pública não oferece carteira persistente.
- **Objetivo:** conferir na carteira selecionada as posições, metas, valores e datas que formam cada subtotal usado no simulador.
- **Critérios de aceite:** a Carteira e o simulador consomem a mesma fotografia autenticada; valores de posição, classe e total vêm do backend; classes vazias valem zero, avaliações incompletas identificam o ativo sem cotação; atualização e troca de carteira descartam a fotografia anterior.
- **Verificações:** dois ativos de 0,5 unidade com cotação de R$ 0,01 valem R$ 0,01 cada, classe e total de R$ 0,02 nos dois fluxos; classe vazia, cotação ausente, atualização e isolamento.

## Pós-MVP candidato

Prioridade futura, sujeita a pesquisa e aprovação: filtros históricos avançados, watchlist, benchmarks, importação CSV/Excel idempotente, exportação segura, notificações, múltiplas moedas, deploy da aplicação e E2E no navegador.

Integrações financeiras só podem entrar após consulta a fontes oficiais, termos/licenças, custos, limites, atribuição, data da pesquisa e riscos. B3 autenticada, credenciais bancárias e endpoints internos permanecem fora de escopo.
