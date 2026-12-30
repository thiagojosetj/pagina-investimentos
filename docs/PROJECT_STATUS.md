# Status do projeto

## Entrada de dados e navegação

Os PRs #61, #62 e #63 integraram à `main` correções na entrada de valores, na navegação por teclado e na recuperação de rascunhos. O roteiro também cobre ajustes locais do simulador manual e da Carteira. A demonstração pública continua sem contas ou carteiras salvas. Sua versão depende da última publicação no Render.

### Conferir o simulador e a aba Ativos

Comece com o perfil `simulator` ou `demo` em execução local.

1. No aporte, digite `1.234,56` e pressione Enter. Confira `1234,56`. Repita com `1.2,34`, confira que o texto continua visível e corrija o valor.
2. Edite o nome de uma classe e pressione Enter. O texto e o foco devem permanecer no campo, sem iniciar o cálculo. Tab deve levar ao valor atual. Teste Enter também na meta percentual e no nome de uma classe criada com **Adicionar classe**.
3. Clique em **Usar minha carteira**. O aviso deve informar que as carteiras salvas estão indisponíveis e que é possível simular manualmente. Confira se as edições permanecem.
4. Com dados válidos, pressione Enter no botão **Simular distribuição**. O aviso deve desaparecer e o cálculo deve começar. Depois, clique em **Usar minha carteira** e em **Restaurar exemplo**. O aviso deve desaparecer e os valores iniciais devem voltar.
5. Em **Ativos**, acione **Ver detalhes** duas vezes no mesmo ativo. Nas duas vezes, confira o foco no título do painel.
6. Em **Visão geral**, clique em **Simular esta demonstração**. Com os valores do exemplo, clique em **Simular distribuição** e confira R$ 62.000,00 em **Total projetado**.
7. Com a janela de 1.100 px de largura, digite `999999999999999,99` no valor atual de **Ações** e no aporte. Mantenha as demais classes e simule novamente. O **Total projetado** deve mostrar R$ 2.000.000.000.035.999,98 por inteiro.
8. Repita com e sem **Incluir vendas para equalizar classes** em larguras de 1.100, 622 e 320 px. Confira se os três rótulos e valores aparecem sem cortes, inclusive os centavos. Verifique as bordas do painel mesmo que a página não tenha rolagem horizontal.

### Selecionar uma carteira no simulador

Para os próximos passos, use `local-wallet` com PostgreSQL.

1. Sem iniciar sessão, altere o aporte e clique em **Simular distribuição**. Após o cálculo, clique em **Usar minha carteira**. Confira a orientação de entrar pela aba **Carteira**. Abra **Ativos** e volte ao simulador. Confira se o aviso desapareceu e se o aporte e o resultado continuam visíveis.
2. Na aba **Carteira**, escolha **Entrar com usuário fictício**. Se a lista estiver vazia, [confira o nome da primeira carteira](#conferir-o-nome-da-primeira-carteira) antes de criá-la.
3. Crie ou selecione uma carteira com classes salvas. No **Simulador**, edite o nome de uma classe e clique em **Usar minha carteira**. Com a lista carregada e sem seleção, confira se as classes e a soma das metas ficam ocultas, sem erro de 0% e com **Simular distribuição** desabilitado.
4. Em **Carteira salva**, selecione a carteira e confira suas classes e metas. Volte à opção **Escolha uma carteira**. As classes e a soma devem desaparecer e o envio deve ficar bloqueado. Clique em **Voltar ao modo manual** e confira o nome editado.

### Conferir o nome da primeira carteira

1. Com a sessão fictícia aberta e a lista vazia, digite `Primeiro cenário` em **Nome da nova carteira**. Abra **Ativos** e volte à aba **Carteira** sem clicar em **Criar carteira**.
2. Enquanto aparecer **Verificando sua sessão…**, o campo fica oculto. O nome só deve reaparecer depois que a aplicação confirmar a mesma sessão local e a lista ainda vazia. Navegar entre as abas não grava o nome.
3. Repita o primeiro passo com uma falha na consulta da lista. Digite o nome antes de cada tentativa. Restaure a consulta e clique em **Verificar sessão e tentar novamente**. Após HTTP 503, o nome só deve voltar com a mesma confirmação. Após HTTP 403 ou 404, o campo deve voltar vazio.
4. Digite o nome, clique em **Sair** e entre novamente com o usuário fictício. Confira o campo vazio e retome o [passo 3 da seleção de carteira no simulador](#selecionar-uma-carteira-no-simulador).

Os testes da interface simulam essas falhas e os atrasos na abertura da cotação. Para repeti-los, execute na pasta `frontend` o comando `npm run test:run -- src/features/saved-portfolio/SavedPortfolio.test.tsx src/features/saved-portfolio/PortfolioHoldings.test.tsx`.

### Conferir a Carteira no piloto local

Use `local-wallet` com PostgreSQL, a identidade fictícia e uma carteira de teste com classes salvas.

1. Cadastre um ativo com a compra em branco e confira a seleção automática. Recarregue a página, preencha apenas a taxa com `0` sem escolher ativo e cadastre outro. A compra deve continuar sem seleção. Limpe a taxa e repita com uma venda em branco.
2. Em **Adicionar cotação manual**, informe preço e referência antes de escolher o primeiro ativo. Confira que ambos permanecem ao selecioná-lo e ficam vazios ao escolher o segundo.
3. Em **Tipo de movimentação**, selecione **Compra** novamente e escolha um ativo em **Ativo da compra**. Informe a data de hoje, `1000000001` unidades e preço de R$ 0,01. Clique em **Registrar compra** e confira se a mensagem informa o limite de 1 bilhão de unidades e a precisão de até 10 casas decimais.
4. Retire do rascunho uma classe com ativo e edite outra meta. Use **Restaurar classe** e confira o foco no nome, a meta salva e a outra edição intacta. Ajuste as metas para somarem 100% e clique em **Salvar metas** para liberar o atalho **Simular aporte com esta carteira**.
5. Com 21 registros do mesmo tipo em um ativo, use Tab e Enter para avançar e voltar no histórico. O botão que oculta o histórico deve ficar visível e com foco em cada troca. Repita no outro histórico.
6. No **Simulador**, anote o aporte manual. Com uma conexão lenta, clique em **Usar minha carteira** e abra **Ativos** durante a consulta. Ao voltar ao simulador, confira se o rascunho continua editável e se a resposta tardia mantém os dados intactos.
7. Selecione uma carteira com uma posição positiva sem preço. Altere o aporte e a opção de vendas, use o atalho para lançar a cotação e volte por **Simular aporte com esta carteira**. Confira as duas escolhas. Edite o aporte, clique em **Atualizar fotografia** e confira que a edição prevalece. **Voltar ao modo manual** deve recuperar o aporte anotado.

### Conferir nomes longos e foco ao lançar uma cotação

1. Crie uma carteira com um nome de 100 letras sem espaços. Cadastre nela um ativo com um nome de 120 letras sem espaços. Registre a compra de uma unidade a R$ 10,00 com a data de hoje e deixe a posição sem cotação.
2. Clique em **Simular aporte com esta carteira**. Em uma janela de 320 px de largura, confira se o título da fotografia, a posição, o aviso e o botão **Lançar cotação de … na Carteira** cabem no cartão com os nomes completos. Repita em uma janela larga e nos dois temas.
3. Acione o atalho de cotação com a leitura das posições terminando antes da fotografia por classe. **Preço da cotação (R$)** deve receber o foco e continuar visível quando a fotografia chegar. Repita e pressione Tab antes da chegada. O foco deve ficar em **Data e hora da cotação com fuso**.
4. Repita com a fotografia pronta antes das posições. Enquanto aguarda, edite o nome da **Classe 1**. Quando as posições chegarem, digite mais uma letra. Ela deve entrar no nome, na posição do cursor, sem deslocar a página para o preço.

### Conferir avisos de precisão ao voltar à Carteira

1. Em **Ativo da compra**, selecione um ativo com pelo menos uma unidade em carteira. Informe a data de hoje, uma unidade e preço de R$ 10,00. Em **Taxa (R$)**, digite `0,001` e clique em **Registrar compra**. Confira o limite de duas casas decimais.
2. Em **Adicionar cotação manual**, selecione o ativo, informe `2,123456789` em **Preço da cotação (R$)** e uma data passada com fuso, como `2026-11-10T15:00:00-03:00`. Clique em **Registrar cotação** e confira o limite de oito casas.
3. Abra **Ativos** e volte à aba **Carteira**. Após a confirmação do acesso à mesma carteira, confira os dois valores rejeitados e seus avisos. Corrija a taxa para `0,01`. Só o aviso da taxa deve desaparecer. Corrija o preço para `2,12` e confira se o segundo aviso desaparece.
4. Em **Tipo de movimentação**, escolha **Venda**. Digite `0,001` novamente na taxa e clique em **Registrar venda**. Troque de aba e volte à mesma carteira para conferir a taxa e o aviso.

### Distinguir ativos com o mesmo nome

1. Em outra carteira, cadastre em **Ações** os nomes `Café` e `Café` sem código. Na segunda grafia, o `e` vem seguido do acento agudo combinante (U+0301). Cadastre também `Café` com o código `ZXQA4`. Compre uma unidade de um ativo sem código e duas do outro. Deixe ambos sem cotação.
2. Compare **Ativo da compra**, **Ativo da venda** e **Ativo da cotação**. Os dois ativos sem código devem ter referências distintas. Em **Posições**, confira as mesmas referências em **Ver movimentações** e **Ver cotações**. Abra os históricos de movimentações e compare as quantidades. O código `ZXQA4` já identifica o terceiro ativo.
3. Clique em **Simular aporte com esta carteira**. Confira os nomes e as referências na fotografia. O aviso e o botão devem identificar a primeira posição sem preço. Use o atalho, confira o ativo selecionado, registre uma cotação válida e volte por **Simular aporte com esta carteira**. O aviso e o botão devem apontar para o segundo ativo.

## Carteira privada na `main` em 16/12/2026

O [PR #55](https://github.com/thiagojosetj/pagina-investimentos/pull/55) integrou o [painel de alocação](PROJECT_SPEC.md#painel-de-alocação-da-carteira-privada). Ele mostra os totais das posições e compara a participação de cada classe com a meta salva. As metas em edição só entram na comparação após a gravação.

Ao abrir uma cotação manual pelo simulador, a Carteira preserva os rascunhos em memória e confirma a mesma sessão e o acesso à carteira antes de exibi-los ([PR #53](https://github.com/thiagojosetj/pagina-investimentos/pull/53)).

O histórico por ativo mostra o resultado realizado educacional de cada venda desde o [PR #52](https://github.com/thiagojosetj/pagina-investimentos/pull/52). O [PR #54](https://github.com/thiagojosetj/pagina-investimentos/pull/54) integrou os testes do contrato de `realizedResult`, que exige `null` nas compras e texto decimal com duas casas nas vendas.

**Verificação de `6d10777`** — Em um clone limpo com Docker, `scripts/check.ps1` aprovou 279 testes do backend e 271 do frontend. A [CI da `main`](https://github.com/thiagojosetj/pagina-investimentos/actions/runs/49688314256) aprovou Backend, Frontend e Public demo image. A demonstração pública continua sem carteiras salvas.

## Carteira privada em 15/12/2026

A Carteira permite registrar compras, vendas e cotações manuais. O [PR #32](https://github.com/thiagojosetj/pagina-investimentos/pull/32) integrou à `main` a fotografia privada que alimenta o simulador (INC-024) e a visão por classe (INC-025). A Carteira também mostra o resultado não realizado estimado por posição, por classe e no total.

O histórico por ativo reúne compras e vendas (PR #35). Desde o [PR #52](https://github.com/thiagojosetj/pagina-investimentos/pull/52), cada venda mostra seu resultado realizado educacional em BRL. O backend reconstrói as movimentações antes de paginar, por isso uma compra retroativa pode alterar os resultados das vendas posteriores. O resultado por venda não mede rentabilidade nem apura tributos.

Na verificação local, os testes de `readMovements` confirmaram que o cliente aceita `realizedResult` igual a `null` nas compras e ganho, prejuízo ou zero em texto com duas casas decimais nas vendas. O cliente rejeita a página inteira se um registro violar esse contrato.

**Verificação integral local de 15/12/2026** — `scripts/check.ps1` passou com Docker e PostgreSQL 18.6. Os 279 testes do backend e os 244 testes do frontend em 15 arquivos passaram, assim como as verificações de formatação, lint, tipos e builds.

No navegador local, com PostgreSQL descartável, o cenário sintético sem taxas nem cotação incluiu uma compra de quatro unidades a R$ 20,00 cada e três vendas de uma unidade a R$ 22,00, R$ 19,50 e R$ 20,00. Após recarregar a página, a compra ficou sem resultado e as vendas mostraram, na ordem, ganho de R$ 2,00, prejuízo de R$ 0,50 e resultado zero.

**Verificação integral local de 05/12/2026** — Foram aprovados 269 testes backend com Docker/PostgreSQL 18.6 e 199 testes frontend em 12 arquivos, além de Spotless, Prettier, Oxlint, TypeScript e builds. Os registros abaixo preservam os resultados e as pendências de cada entrega na data da verificação.

## Decisões pendentes

Para avançar no INC-019, ainda é preciso comprovar os direitos de uso das cotações externas e aprovar a fonte e o contrato. A busca assistida de ativos (INC-021) depende dessa aprovação. A validação do login Google real e a publicação de um ambiente privado continuam pendentes.

## Limite da simulação pública

O POST de cálculo aceita até 60 requisições por cliente em uma janela móvel de um minuto. Responde HTTP 429 com `Retry-After` e mensagem legível quando o limite é atingido. O identificador padrão é o endereço da conexão; o uso de `CF-Connecting-IP` depende de configuração explícita em um ingresso público confiável. O estado é local à instância e reinicia com o serviço. A configuração operacional necessária antes de publicar está em [render-deployment.md](render-deployment.md).

## INC-015 — Cotação manual e valor estimado por posição

A Carteira registra cotações imutáveis em BRL. A API seleciona a referência mais recente e usa o instante de recebimento e a sequência do registro para desempatar. A posição mostra a estimativa calculada pelo backend, a fonte manual e a data de referência em UTC. As regras estão na [especificação](PROJECT_SPEC.md#cotação-manual-e-valor-estimado).

Os testes focados passaram em 64 casos de domínio, API e integração com PostgreSQL 18.6, incluindo Flyway V5. A verificação frontend passou em 181 testes e conferiu formatação, lint, tipos e build. O formulário permite reenvio com a mesma chave e os mesmos dados enquanto a página permanece aberta. Recarregar recupera a última cotação aplicável, mas encerra esse rascunho.

A cotação manual e o preenchimento do simulador pela carteira salva foram integrados à `main` no PR #32. A demonstração pública continua sem carteira persistente; os perfis de carteira exigem ambiente próprio. O dashboard consolidado ainda depende das fórmulas restantes.

**Atualizado em** 5 de dezembro de 2026.

## INC-014 — venda manual e movimentações

O PR #32 integrou a leitura em lote das movimentações. Para calcular as posições, o serviço consulta os ativos e a última cotação de cada um em uma única instrução SQL. Se houver ativos, uma segunda consulta traz as movimentações ordenadas de toda a carteira na mesma transação.

A implementação reúne compras e vendas em `portfolio_movement`, preserva compras existentes na migration V4 e deriva a posição pelo custo médio proporcional. A venda é imutável, idempotente e verifica saldo em toda a sequência de movimentações. O resultado mostrado é simplificado e não inclui impostos. O fluxo persistente funciona no ambiente local habilitado; a demonstração pública não salva carteiras.

Verificações locais: a suíte completa passou com 222 testes backend e PostgreSQL; a verificação frontend posterior passou com 178 testes. Os testes cobrem upgrade com compra anterior, concorrência, venda retroativa, venda total, ownership, CSRF e recuperação de resposta perdida. No navegador, uma compra e uma venda sintéticas foram persistidas em banco temporário separado; após recarregar, a posição e o custo permaneceram corretos.

## INC-013 — Compra manual e posição derivada

**Verificação local de 29 de novembro de 2026**

A aba **Carteira** permite cadastrar um ativo fictício em uma classe salva, registrar uma compra manual e recuperar a posição derivada ao recarregar a página. O servidor valida a propriedade da carteira, calcula quantidade, custo e preço médio e aplica idempotência às compras. A interface apresenta os resultados do servidor e preserva o rascunho em falhas recuperáveis. As regras e os limites estão no [plano de compra manual](MANUAL_PURCHASE_PLAN.md).

- **Backend:** `./mvnw.cmd --no-transfer-progress verify` aprovou 213 de 213 testes, Spotless e build, incluindo PostgreSQL 18.6 via Testcontainers e a aplicação da migration V3.
- **Frontend:** a verificação local final com `npm run check` aprovou 173 de 173 testes Vitest, formatação, lint, typecheck e build.
- **Integração local:** com o perfil `local-wallet`, Docker, PostgreSQL e Flyway V3, um ativo fictício recebeu uma compra de 5 unidades a R$ 16,00 com R$ 3,00 de taxa. Após recarregar, a posição manteve quantidade 5, custo de R$ 83,00 e preço médio de R$ 16,60000000.
- **Inspeção visual:** a Carteira foi conferida em larguras de 1280, 390 e 320 px, nos temas claro e escuro. Nessas combinações, não houve overflow visível, avisos ou erros no console.

A revisão final local foi aprovada sem achados críticos ou importantes em aberto. A pré-contagem de dígitos antes da conversão para `BigDecimal` ficou adiada como otimização.

A `main` inclui `c8df59b` (backend), `a37e29d` (interface de compra manual), `271ec21` (registro das verificações), `e4e56f8` (recuperação do fluxo) e `fb30cdd` (consistência da sessão e dos nomes de classe). As vendas e cotações manuais vieram depois, nos incrementos INC-014 e INC-015.

## Correção da carga inicial da carteira

Uma falha na primeira consulta das carteiras podia apresentar a lista como vazia e liberar a criação. A interface agora aguarda uma fotografia carregada com sucesso para mostrar essa área; erros 403, 500 ou de rede mostram o aviso e uma nova tentativa. O botão Sair permanece acessível quando a sessão foi confirmada, mesmo se a lista falhar. A recuperação consulta a sessão e as carteiras novamente, sem alterar o contrato da API ou o banco.

Quatro regressões cobrem falhas de listagem, recuperação e saída com sessão válida. Em 28/11/2026, a verificação local aprovou 112 testes do backend e 105 do frontend, além de formatação, lint, tipos e builds. Como o Docker Engine estava indisponível, os testes com PostgreSQL ficaram fora daquela execução. A correção `3decbf9` integra a `main` remota.

## Histórico da primeira carteira salva

Os PRs #12 (Spotless), #13 (dependências frontend) e #11 (snapshot coerente, switch e aba Ativos) foram integrados à `main` após autorização do autor. A CI do #11 foi repetida sobre as dependências atualizadas e aprovou Backend, Frontend e Public demo image: [execução 36928760913](https://github.com/thiagojosetj/pagina-investimentos/actions/runs/36928760913). Isso inclui as regressões PostgreSQL antes pendentes. Os relatos abaixo preservam resultados históricos; menções a falta de push/CI nos incrementos antigos não descrevem mais o estado corrente.

A primeira fatia de carteira utilizável acrescenta a aba Carteira, login fictício local explícito, criação/listagem de carteiras e edição persistida das classes/metas. O servidor obtém o proprietário da sessão, aplica CSRF e mantém a versão otimista; a interface conserva o rascunho em conflito. Spring Security/Google OIDC e Spring Session JDBC estabelecem a fundação da identidade web. Configuração Google real e publicação privada continuam pendentes. A vitrine Render usa `demo`, sem banco ou conta pessoal.

Correções visuais: seta do seletor sem preenchimento nativo branco; destaque do ativo selecionado preservado no hover; navegação volta ao topo mantendo o cabeçalho. A verificação em Edge headless passou em 320, 390 e 1280 px, claro/escuro. Na Carteira, a navegação por teclado mantém o foco ao adicionar/remover classes, e respostas de validação apresentam instruções específicas. O retorno do Google abre a Carteira; o resultado na URL não autentica ninguém, pois a interface verifica a sessão no servidor.

A listagem de carteiras usa uma consulta para os IDs limitados e outra para carregar os respectivos snapshots por proprietário, em vez de uma consulta adicional por carteira. Sessões do modo errado são invalidadas. A atualização local foi verificada com 112 testes backend sem Docker e os checks de formatação, lint, tipos, testes e build do frontend. O Vitest usa até dois processos para evitar pressão de memória no Windows. PostgreSQL e a imagem pública são verificados na CI do PR #26. Os PRs #24 e #25 atualizaram dependências frontend com verificações aprovadas.

## Primeira publicação e infraestrutura

O primeiro corte vertical está implementado, validado e publicado no GitHub e no Render. A demonstração pública está em [pagina-investimentos-demo.onrender.com](https://pagina-investimentos-demo.onrender.com) e oferece uma interface React responsiva conectada a uma API Spring Boot que calcula a distribuição de um novo aporte por déficit monetário projetado.

O primeiro push em `main` foi o commit `2dcdc84976f11c7ab98f6bcef26f4c24d8df98d6`, cuja CI terminou com sucesso nos jobs Backend e Frontend. Desde então `main` recebeu persistência de carteira e metas, visão geral demonstrativa e endurecimento de rede da API. A CI atual possui três jobs: Backend, Frontend e Public demo image. PostgreSQL real, JPA, Flyway e Testcontainers continuam obrigatórios no Backend. O Dependabot está ativo; atualizações de dependências são revisadas separadamente das funcionalidades.

O INC-008 está concluído e sua evolução usa snapshots consistentes validados na CI. Os endpoints de carteira/metas agora existem somente nos perfis autenticados habilitados; a vitrine pública não os disponibiliza.

## RELEASE-001 — demonstração pública no Render Free

O autor aprovou uma primeira versão online com frontend e API Java no mesmo serviço gratuito, sem banco, login ou carteiras salvas. O `Dockerfile` incorpora o build Vite ao JAR. `render.yaml` declara plano Free, branch `main`, healthcheck e deploy após a CI, mas é apenas referência para o serviço criado manualmente: a opção efetiva deve ser conferida no painel. O perfil `demo` desativa a persistência e as rotas de documentação da API. A interface avisa que somente valores fictícios devem ser usados e que as entradas são transmitidas à API para cálculo, sem salvar carteira.

**Estado:** publicação inicial concluída e verificada no Render Free, originalmente a partir do commit `270fa663bf1136992b8893f3ca18183163587e98` da `main`. Continua sem banco, login, cotações externas ou dados persistidos. Atualizações posteriores exigem um novo deploy concluído; o procedimento está em [`render-deployment.md`](render-deployment.md).

**Verificações reais:** a CI da `main` aprovou os jobs Backend, Frontend e Public demo image. O deploy terminou como `Live`; a página pública respondeu HTTP 200, `/actuator/health` respondeu `UP` e uma simulação com valores inteiramente fictícios retornou as parcelas `40.00` e `60.00`.

O Docker Desktop local permaneceu indisponível durante a preparação. A validação completa com PostgreSQL foi executada pela CI; o novo modo local `scripts/check.ps1 -SkipDocker` executa somente a cobertura que não depende de Docker, sem iniciar, parar ou remover serviços.

## DEV-001 — simulação local sem Docker

Em 19 de setembro de 2026, o frontend respondeu em `127.0.0.1:5173`, mas a API em `127.0.0.1:8080` estava desligada porque o Docker Engine/PostgreSQL local não estava disponível. O proxy Vite devolvia HTTP 502 sem JSON e a interface exibia uma mensagem genérica. O frontend agora indica que a API está indisponível. O perfil opt-in `simulator` mantém o cálculo no backend sem iniciar DataSource, Flyway, JPA ou o serviço de carteiras persistidas; o modo completo permanece inalterado. Há configurações portáveis de IntelliJ para iniciar esse perfil sem Docker.

O teste de contexto do perfil confirmou ausência de persistência, health `UP`, cálculo e validação. Uma requisição real com as cinco categorias sintéticas, enviada pelo proxy Vite, retornou `currentTotal=60000.00`, `contribution=2000.00`, `projectedTotal=62000.00` e cinco parcelas que somam exatamente `2000.00`. `npm run check` aprovou format-check, lint, typecheck, testes e build. O Maven Wrapper aprovou a cobertura sem Docker, `spotless:check` e build. Esse modo é somente local e não salva carteira; a cobertura PostgreSQL permanece obrigatória na CI e no modo completo.

## DEV-002 — validação local sem Docker

`./scripts/check.ps1 -SkipDocker` ignora o preflight do Docker e executa Maven com o perfil `without-docker`, que exclui os testes marcados com a tag `postgres` por dependerem de Testcontainers. O frontend continua totalmente validado. Em 21 de setembro de 2026, esse fluxo aprovou 52 testes backend, build e Spotless, além de 24 testes frontend, format-check, lint, typecheck e build. Ele é uma validação parcial intencional: migrations, mapeamentos e integração PostgreSQL continuam cobertos pela CI e pela execução normal com Docker.

## WEB-003 — refinamento visual acessível

Em 22 de setembro de 2026, a navegação ganhou um indicador deslizante que preserva os painéis já montados; a composição do cenário se revela por segmentos; filtros de categoria anunciam a quantidade visível; e os cartões elevam-se discretamente em dispositivos com mouse. O tema alterna com ícones sobrepostos e transição breve.

O resultado do simulador agora expõe `aria-busy` e uma mensagem de estado enquanto calcula; ao responder, revela resumo, comparação e linhas da distribuição em etapas curtas. Não há contagem animada de moeda, alteração do cálculo, dado persistido ou nova dependência.

As animações ficam restritas à preferência `no-preference`; com a preferência do sistema para reduzir movimento, transições e animações não essenciais são reduzidas. `scripts/check.ps1 -SkipDocker` aprovou 52 testes backend sem PostgreSQL/Testcontainers e 24 testes frontend, com format-check, lint, typecheck e build.

## WEB-004 — acabamento dos controles monetários

Em 24 de setembro de 2026, o anel de foco dos controles compostos passou a envolver o campo inteiro, inclusive os prefixos `R$` e sufixos `%`. Ao confirmar um valor monetário com Enter ou ao sair do campo, uma entrada inteira recebe automaticamente os centavos exibidos, por exemplo `4800` para `4800,00`; uma única casa decimal é completada sem arredondamento implícito.

Nos campos monetários, Enter encerra a edição sem disparar a simulação. Valores inválidos ou com mais de duas casas decimais continuam visíveis para validação pela API. No frontend, 25 testes Vitest, format-check, lint, typecheck e build passaram.

## Entregue

- Regra pura e determinística em centavos inteiros.
- Contrato JSON com strings decimais e moeda BRL.
- Validação de 1 a 20 classes, IDs únicos, valores não negativos e soma exata das metas.
- Respostas uniformes para erros de domínio, Bean Validation e JSON malformado.
- Endpoint de status, OpenAPI e Swagger UI.
- Interface com exemplo sintético, classes editáveis, comparação visual e estados de erro/loading/resultado.
- Visão geral demonstrativa com Ações, FIIs, ETFs, Renda fixa e Caixa, filtro por categoria e navegação para o simulador.
- Modos claro e escuro, microinterações de navegação, barras e resultados, com preferência visual persistida somente no navegador e redução de movimento respeitada.
- PostgreSQL 18 isolado em Docker Compose e integrado à inicialização da API.
- Flyway como proprietário do schema e V1 limitada a usuário, identidade externa, carteira e classes de alocação.
- Hibernate impedido de gerar DDL e configurado para validar os mapeamentos JPA em PostgreSQL real descartável via Testcontainers.
- Configurações portáveis do IntelliJ e workflow de CI.
- Documentação de produto, decisões, roadmap e desenvolvimento local.
- Repositório público clonável com CI e demonstração pública no Render verificadas.

## WEB-002 — cenário demonstrativo no simulador

Implementado e validado localmente: a ação explícita “Simular esta demonstração” preenche o simulador com as cinco categorias e metas sintéticas da visão geral, inclusive Caixa apenas como hipótese, e um aporte inicial editável de R$ 2.000,00. A pessoa revisa ou altera os campos antes de enviar o cálculo ao backend; a transferência por si só não faz requisição. Navegar normalmente entre as abas preserva o rascunho, enquanto acionar a transferência novamente substitui as entradas e limpa o resultado anterior. Isso não representa carteira salva, login, cotação externa nem saldo de caixa persistido.

No frontend, `npm run check` passou em 19 de setembro de 2026: format-check, lint, typecheck, 22 testes e build. A CI da `main` após o PR #8 também aprovou Backend, Frontend e Public demo image; o backend não mudou neste incremento.

## Entregue no INC-008

- Entidades e repositories JPA internos para `portfolio` e `allocation_class`.
- Serviço sem endpoint que exige ownership na criação, leitura e substituição das metas.
- Substituição integral transacional de uma a vinte metas, soma exata `100.0000` e compare-and-set pela versão da carteira.
- O INC-008A preserva UUID e data de criação das classes mantidas na substituição interna. A integração com ativos e a API de carteira ficaram para incrementos posteriores.

## INC-008A — IDs estáveis das classes (PR #7)

A substituição interna agora distingue classes existentes pelo UUID e novas por `id = null`. Classes omitidas são removidas; renomeação, reordenação e ajuste de meta preservam identidade. O serviço valida IDs contra a carteira após reivindicar sua versão e usa uma etapa transacional temporária para evitar conflitos dos índices únicos em trocas de nomes ou ordem. Não há migration, endpoint novo, login nem mudança no cálculo do simulador.

Em 19 de setembro, a branch partiu de `origin/main` em `e6794e2`. O Docker Engine local estava indisponível naquela sessão. `spotless:apply test-compile`, 24 testes backend sem Docker, `spotless:check` e o build Java passaram; no frontend, `npm run check` passou com 14 testes, lint, format-check, typecheck e build. No PR #7, a CI executou 44 testes backend sem falhas, incluindo 13 testes de integração do serviço com PostgreSQL/Testcontainers; os jobs Backend e Frontend passaram. Não houve deploy público.

## HARD-001 e WEB-001 — proteção JSON e interface móvel (PR #6)

Implementado originalmente na branch `fix/request-body-limit`, a partir de `e3f8ada`. O PR #6 foi mesclado em `main` em 19 de setembro, após os PRs #4 e #5 de dependências. A CI da combinação na `main` aprovou Backend e Frontend.

- Limite padrão de 65.536 bytes aplicado ao corpo real dos comandos JSON síncronos, inclusive sem tamanho declarado/chunked. Pré-leitura de até limite + 1 byte, rejeição 413 antes do MVC e corpo aceito preservado para o conversor.
- Layout do simulador e posições ajustado para telas estreitas, com rótulos visíveis e controles de toque maiores. Adicionar classe foca seu nome; remover foca a próxima ou a anterior.
- Proposta de evolução web/celular em `WEB_MOBILE_PLAN.md`; nenhum framework móvel, login, provedor ou deploy acrescentado.

Validação em 14 de setembro de 2026:

- `./scripts/check.ps1`: exit 0. Backend com 58 testes, zero falhas/erros/ignorados, Spotless e build aprovados. São 15 testes PostgreSQL/Testcontainers e 43 sem banco (incluindo 21 do filtro e três de integração filtro/controller).
- Frontend: format-check, lint, typecheck, 18 testes e build aprovados. Quatro regressões de foco foram acrescentadas.
- API real: Actuator `UP` e POST JSON chunked acima de 64 KiB retornou 413 pelo Tomcat, sem depender apenas de mocks.
- Navegador Edge headless: 320, 360, 390, 768 e 1440 px, claro/escuro, visão geral, formulário e resultado integrado à API (30 combinações). Sem overflow horizontal ou controles fora do painel nos cenários verificados; foco ao adicionar/remover validado no navegador.
- Screenshot de 320 px inspecionada; a verificação com viewport emulado não substitui teste em aparelho Android/iOS físico. Evidências temporárias ficaram em `backend/target`, ignorado pelo Git.

Limites: esta proteção cobre JSON síncrono em POST/PUT/PATCH/DELETE e o tamanho declarado das demais requisições; não implementa upload, leitura assíncrona, rate limit ou proteção contra clientes lentos. O domínio financeiro, migrations, autenticação e contrato válido do simulador não mudaram.

## Histórico de verificações anteriores

Validação completa repetida em 8 de setembro de 2026 com `./scripts/check.ps1`: exit code 0.

- Backend: Maven `verify`, 37 testes, 0 falhas e artefato gerado.
- Backend/PostgreSQL: 15 testes com PostgreSQL 18.6 real via Testcontainers — sete de migration/contexto e oito do serviço de carteiras/metas.
- Backend sem infraestrutura: 22 testes aprovados — 14 do simulador/API, cinco da validação das metas e três do limite de tamanho de requisição.
- Frontend: format-check, Oxlint, TypeScript, 14 testes Vitest e build Vite.
- Integração local (3 de setembro): frontend, proxy Vite, API, Actuator e OpenAPI responderam HTTP 200; o exemplo retornou `0 / 1200 / 400 / 400`. Esse smoke test HTTP não foi repetido na manutenção de 8 de setembro.
- Docker: Compose validado e PostgreSQL 18.6 saudável em 8 de setembro, com o volume de desenvolvimento preservado. A aplicação da V1 nesse volume havia sido verificada em 3 de setembro; os testes de 8 de setembro reaplicaram a migration em bancos descartáveis.
- Preflight de `check.ps1`: com daemon desligado, encerrou com orientação antes do Maven, sem iniciar o Docker; com daemon ativo, a validação completa passou.
- Configurações `.run/`: seis XMLs analisados sem erro; `git diff --check` sem problemas de whitespace.

Os números desta seção são históricos; as verificações mais recentes de INC-008A e HARD-001/WEB-001 estão nas respectivas seções acima.

## Limitações conhecidas

- A validação do login Google real e a publicação de um ambiente privado seguem pendentes. A Carteira funciona localmente em `local-wallet` com identidade fictícia.
- Classes vinculadas a ativos devem ser mantidas ao substituir as metas da carteira.
- O simulador aceita preenchimento manual, cenário demonstrativo ou fotografia da carteira salva. Uma posição positiva sem cotação bloqueia a simulação pela carteira até o registro do preço.
- Nenhum dado de mercado ou provedor externo.
- Apenas BRL.
- A interface usa conversão numérica somente para formatação/gráficos; contratos financeiros continuam sendo strings e o backend é a fonte de verdade.
- O teste de rollback usa `@MockitoSpyBean`, e o Mockito emite um aviso sobre carregamento dinâmico de agente no JDK. A suíte passa no JDK 21; a configuração do agente deverá ser revista antes de uma migração para um JDK que proíba esse comportamento.
- A visão geral usa dados sintéticos fixos. A Carteira deriva as posições de compras e vendas manuais. Rentabilidade e proventos continuam pendentes.
- A demonstração pública gratuita não persiste entradas e pode dormir após inatividade. Use apenas dados fictícios. O cálculo está sujeito ao [limite da simulação pública](#limite-da-simulação-pública).

## SIM-001 — equalização opcional com vendas simuladas

Implementado e validado na CI do PR #10 em 27 de setembro de 2026: a opção “Incluir vendas para equalizar classes” começa desmarcada e permite simular compras e vendas monetárias para atingir as metas por classe sobre o patrimônio após o aporte. O modo padrão mantém a distribuição proporcional de dinheiro novo. Não há ordem, seleção de ativo, nova persistência ou provedor.

A API preserva chamadas sem a opção e o campo `suggestedContribution`, acrescentando compras e vendas explícitas. Aporte zero permite transferências hipotéticas; metas monetárias usam centavos inteiros e desempate estável por identificador. Regra e limites em [`class-rebalancing.md`](class-rebalancing.md), decisão na ADR-014.

**Validação backend:** `./mvnw.cmd --no-transfer-progress -Pwithout-docker verify` aprovou 62 testes, Spotless e build. PostgreSQL/Testcontainers foram excluídos explicitamente; o Docker Engine local não estava disponível e nenhum recurso Docker foi iniciado ou removido.

**Validação frontend:** format-check, lint, typecheck e build aprovados; a suíte final executou 29 testes com `node node_modules/vitest/vitest.mjs run --pool=forks --maxWorkers=1 --testTimeout=30000 --hookTimeout=30000`. Execuções locais anteriores apresentaram falhas intermitentes de inicialização dos workers e timeout de cinco segundos em testes existentes. A execução com um processo por vez e prazo maior passou; não houve alteração de dependência, configuração de teste versionada ou configuração global.

**Integração real:** a API local respondeu health `UP`, página HTTP 200 e compra/venda do exemplo de R$ 500,00. O navegador Edge headless confirmou os modos padrão/com vendas e aporte zero, em 320 e 1280 px, claro/escuro, sem overflow horizontal ou erros JavaScript nas quatro combinações. O foco envolve o controle monetário inteiro e o aporte inteiro foi completado com centavos. Evidências sintéticas ficaram em `backend/target`, ignorado pelo Git; isso não substitui teste em celular físico.

**Publicação:** os resultados locais não comprovam atualização do Render; confirmar CI e deploy de cada publicação. A última versão pública inicialmente registrada foi `270fa663`.

## WEB-005 e HARD-002 — acessibilidade, cancelamento e demonstração defensiva

Em 27 de setembro de 2026, o simulador ganhou região de anúncio persistente, mensagem textual sobre validade das metas, soma exata em unidades inteiras, cancelamento explícito e timeout de 120 segundos. A validação visual não bloqueia a API nem substitui suas regras. Cancelar abandona a espera no cliente, sem prometer interromper trabalho já recebido pelo servidor.

O perfil `demo` aplica headers de segurança antes do filtro de corpo, também em 413. Arquivos Vite com hash têm cache imutável; HTML revalida. Compressão e limites conservadores do Tomcat reduzem custo sem substituir rate limiting. A imagem contém defaults de bind/porta/memória; Swagger local continua disponível. Decisões nas ADRs 015–017 e prioridades em [`REVIEW_FOLLOW_UP.md`](REVIEW_FOLLOW_UP.md).

**Validação local:** backend `-Pwithout-docker verify` com 68 testes, zero falhas/erros, Spotless e build. Frontend completo com 41 testes e format-check, lint, typecheck e build. HTTP real do JAR demonstrativo confirmou página 200/no-cache e JavaScript com cache imutável/gzip. PostgreSQL e smoke da imagem dependem da CI; nenhum Docker local foi iniciado.

**Validação completa na CI:** [execução 36326271598 do PR #10](https://github.com/thiagojosetj/pagina-investimentos/actions/runs/36326271598), sobre `0da5a32`, aprovou Backend, Frontend e Public demo image. Backend: 88 testes sem falhas, incluindo 20 com PostgreSQL real (sete de contexto/migration e 13 do serviço de carteiras). Frontend: 41 testes e demais verificações. Imagem: inicialização limitada a 512 MB, health, modos padrão/com vendas, 413 protegido, cache/gzip e documentação desativada. Esse resultado não comprova sozinho o deploy no Render.

## INC-008B — leitura coerente e nomes compatíveis

Implementado localmente em 27 de setembro de 2026, a partir de `e912bfb`, na branch `fix/consistent-portfolio-snapshots`. O serviço lê cabeçalho, versão e metas em uma consulta HQL com projeção escalar imutável e ownership, sem locks extras ou novas associações JPA. A carteira sem classes continua legível. CAS, IDs estáveis, contrato público, banco e migrations permanecem inalterados.

Novos nomes de classes e substituições aceitam até 60 unidades UTF-16 após strip. O schema mantém capacidade de 80; nomes históricos são lidos completos e exigem renomeação explícita ao editar, sem truncamento automático.

`./mvnw.cmd --no-transfer-progress -Pwithout-docker verify` aprovou 78 testes, Spotless e build. Inclui cinco testes adicionais de nomes, quatro de mapeamento e um de validação da HQL sem conexão. Quatro regressões PostgreSQL foram acrescentadas e compiladas, mas não executadas: Docker Engine segue desligado. A validação com PostgreSQL é obrigatória antes de concluir o incremento ou integrá-lo à `main`; não reutilizar relatórios antigos.

`./scripts/check.ps1 -SkipDocker` também terminou com exit 0: backend com os mesmos 78 testes e frontend com 41 testes, format-check, lint, typecheck e build. Nenhum arquivo frontend mudou. Depois do ajuste de encerramento do executor no teste concorrente, `spotless:apply` e o Maven `verify` sem Docker foram repetidos e passaram. A branch ainda não foi enviada; a CI e o deploy deste incremento não foram executados.

Uma execução intermediária falhou ao compilar o teste da HQL por uso de um método inexistente em `SelectionQuery`; o teste foi corrigido para validar a construção e o binding dos parâmetros. A execução posterior passou. Os avisos preexistentes de deprecação e autoattach do Mockito continuam sem impedir o build.

## INC-010A — proposta de segurança web

[`AUTH_SECURITY_PLAN.md`](AUTH_SECURITY_PLAN.md) registra uma proposta baseada em fontes oficiais consultadas em 27/09/2026: identidade Google OIDC no Java, vínculo por provider/sub, sessão por cookie, CSRF, expiração, logout, ownership e testes com dados/provedor sintéticos. Inclui ameaças, alternativas e tarefas pequenas. Os detalhes não foram aprovados nem implementados; não existe login novo, endpoint de carteira, credencial ou mudança de deploy neste incremento.

## WEB-006 — botão deslizante para vendas simuladas

Implementado localmente em 27/09/2026: “Incluir vendas para equalizar classes” usa um switch com indicador branco à esquerda e trilho claro quando desligado; ao ativar, desliza para a direita e o trilho fica verde. O input nativo permanece acessível com `role="switch"`, rótulo e descrição, clique/toque e Tab/Espaço. O foco envolve o trilho; movimento reduzido e cores de alto contraste são respeitados. A regra financeira, o estado inicial desligado, a invalidação de resultado e o contrato da API não mudaram.

`npm run check` passou: format-check, lint, typecheck, 42 testes frontend e build. Uma regressão cobre clique no rótulo e teclado sem envio acidental. Edge headless verificou 320/1280 px, claro/escuro, deslocamento e cores, ausência de overflow, foco e movimento reduzido; isso não substitui teste em aparelho físico. O fluxo com API real pelo Vite retornou HTTP 200 nos modos desligado/ligado (`includeSales=false/true`), usando o exemplo sintético. Evidências visuais temporárias em `backend/target`, ignorado pelo Git. Nenhum arquivo backend mudou neste ajuste; PostgreSQL não foi executado novamente. Ainda sem push, CI ou deploy deste incremento.

## WEB-007 — nova aba Ativos

Implementada localmente em 27/09/2026: navegação com Visão geral, Ativos e Simulador, indicador deslizante para três opções e ícones originais. A nova página consulta os sete ativos e quatro categorias da fixture existente; busca por nome/código/tipo/categoria ignora acentos, maiúsculas e espaços, pode combinar filtro e ordem alfabética, e oferece estado vazio e limpeza dos filtros.

O painel inline mostra fonte/data, valor e participação predefinidos, sem inferir quantidade, cotação, preço de compra, rentabilidade ou proventos. A hipótese de caixa não entra na lista, mas permanece explicitamente no denominador do cenário completo. Abrir detalhes leva foco ao título; fechar devolve ao item; limpar filtros leva foco à busca. Um filtro que esconde o ativo limpa a seleção sem fazê-la reaparecer automaticamente. Navegar preserva buscas e o rascunho/resultado do simulador somente enquanto a página está aberta.

`./scripts/check.ps1 -SkipDocker` terminou com exit 0: 78 testes backend sem PostgreSQL e 60 frontend, formatação, lint, typecheck e builds aprovados. Foram acrescentadas 18 regressões de apresentação, consulta e navegação. Edge headless verificou 320, 390, 768 e 1280 px, claro/escuro, alinhamento do indicador, busca sem acentos, filtro, seleção e estados entre abas; zero overflow/cortes, erros JavaScript ou chamadas à API nessa consulta. Screenshots de 320/1280 px foram inspecionadas; evidências temporárias em `backend/target`, ignorado. Isso não substitui teste em aparelhos físicos.

Depois do ajuste de foco ao limpar filtros, `npm run check` passou novamente com os mesmos 60 testes e build. Um smoke adicional confirmou Enter para abrir, foco/restauração/limpeza, movimento reduzido e simulação real HTTP 200 pelo Vite, com resultado preservado ao passar pela aba Ativos.

Uma falha intermediária de importação/typecheck foi corrigida renomeando o helper para `assetCatalog.ts`, sem colisão de caixa com `AssetExplorer.tsx` no Windows. O Vite deste projeto foi reiniciado após resolver uma referência antiga em cache; API e demais processos foram preservados. Nenhum backend, schema, dependência, autenticação, provedor ou configuração de deploy mudou. PostgreSQL continua pendente para o INC-008B; este incremento ainda não teve push, CI ou deploy.

### Conferir o foco em Ativos após o ajuste local de 29/12/2026

Use uma janela do navegador de 390 × 667 px e repita o roteiro em 1280 × 600 px. A rolagem pode continuar depois que o foco muda.

1. Em **Ativos**, selecione **FIIs**. Use Tab até **Ver detalhes** de `SYN-FII-01`, pressione Enter e confira o foco no título **Detalhes do ativo**.
2. Pressione End e espere a rolagem parar.
3. Pressione Shift+Tab duas vezes e Enter em sequência, sem esperar a rolagem entre as teclas. Quando a página parar, confira se o título está visível e com foco. Repita este passo uma vez.
4. Pressione Tab e logo em seguida Enter ou Espaço em **Fechar detalhes**. Quando a página parar, confira se o botão **Ver detalhes** de `SYN-FII-01` está visível e com foco e se o filtro **FIIs** mantém 2 de 7 ativos.

## INC-024 — fotografia privada para o simulador

Implementado localmente em 05/12/2026: a carteira salva oferece uma fotografia por classe em um GET autenticado e aditivo. A leitura de metas, posições e cotações compartilha uma transação `REPEATABLE READ`; o valor de classe soma os valores BRL de cada posição já arredondados no backend. Classe sem posição vale zero. Uma posição positiva sem cotação torna a classe incompleta e bloqueia o envio ao simulador, com identificação do ativo. Fonte, data de referência, instante da fotografia e aviso de possível defasagem aparecem na tela. O usuário pode trocar de carteira, atualizar a fotografia e recuperar o rascunho manual. O cálculo continua no POST existente e não grava a simulação.

`npm ci` instalou 102 pacotes. `scripts/check.ps1` passou com Docker/PostgreSQL, 257 testes backend, 192 testes frontend em 12 arquivos, formatação, lint, tipos e builds. A revisão independente encontrou e confirmou a correção de vazamento visual na troca de carteira e perda de sessão, além da preservação da fotografia após falha comum do cálculo. No navegador local com banco descartável e dados fictícios, compra de 3,5 unidades e cotação de R$ 10,12345678 produziram R$ 35,43 na posição e no patrimônio atual da simulação; cotação ausente bloqueou o envio; atualização e retorno ao manual funcionaram. Sem merge, push ou deploy. Classes históricas com nome acima de 60 caracteres e totais acima do limite do POST exigem correção explícita, sem truncamento automático.

## INC-025 — visão por classe na Carteira privada

Implementada e validada localmente em 05/12/2026. A carteira selecionada exibe metas, subtotal, posições, valor individual, fonte/data e possível defasagem da mesma fotografia autenticada consumida pelo simulador. O backend acrescenta o total da carteira ao GET: soma os subtotais completos já arredondados ou devolve `null` quando houver classe incompleta. A tela identifica o ativo sem cotação, permite atualizar a fotografia e descarta a anterior durante a atualização, na troca de carteira e no logout. O teste de integração passa uma fotografia fictícia com duas posições de 0,5 unidade cotadas a R$ 0,01 ao motor real de aportes: cada posição vale R$ 0,01 e classe, total da carteira e patrimônio atual do simulador valem R$ 0,02.

`npm ci` instalou 102 pacotes. `scripts/check.ps1` com Docker/PostgreSQL 18.6 passou com 258 testes backend e 196 frontend em 12 arquivos, além de formatação, lint, tipos e builds. A revisão independente não encontrou falha reproduzível. No navegador local com banco descartável, uma compra fictícia de 3,5 unidades sem cotação exibiu avaliação incompleta e o nome do ativo; após cotação de R$ 10,12345678, posição, classe, total da carteira e patrimônio inicial no simulador exibiram R$ 35,43. O aporte foi simulado e o retorno ao modo manual restaurou o rascunho. Sem merge, push ou deploy.

## INC-017 — Painel de alocação da Carteira privada

Em 15/12/2026, a implementação local passou a mostrar os totais e a comparação das classes antes dos formulários de ativos e movimentações. O [painel](PROJECT_SPEC.md#painel-de-alocação-da-carteira-privada) usa a fotografia privada existente. A demonstração pública continua separada. Esta etapa do INC-020 cobre apenas a composição atual por classe.

Os 83 testes de `PortfolioHoldings` e `SavedPortfolio` passaram, assim como a verificação de tipos e a formatação dos arquivos alterados no frontend. Os cenários incluem a atualização do painel vazio após salvar a primeira classe, percentuais fracionários, metas nos extremos, total zero, falta de cotação, troca de carteira, saída, atualização e nova tentativa após erro.

## Continuação do fluxo de cotação e tempo dos testes

Uma posição positiva sem cotação na visão por classe oferece “Lançar cotação”. A ação seleciona o ativo no formulário existente e foca o preço quando a posição terminou de carregar; fica indisponível se a leitura está pendente ou falhou. Após o registro, a fotografia da carteira é atualizada. A revisão independente detectou e confirmou a correção da chegada da fotografia antes da lista de posições. No navegador com banco descartável, uma compra fictícia sem cotação deixou a classe incompleta; o atalho abriu o formulário com ativo/foco corretos e a cotação de R$ 10,25 atualizou posição, classe e total para R$ 10,25.

O Vitest passou a usar `vmThreads` com dois workers e isolamento por arquivo. Com 198 testes, a configuração anterior levou 23,62 s; duas execuções com `vmThreads` levaram 15,24 s e 15,03 s. `npm ci` instalou 102 pacotes; `scripts/check.ps1` com Docker/PostgreSQL passou com 258 testes backend e 198 frontend, além de formatação, lint, tipos e builds. Sem merge, push ou deploy.

## WEB-008 — navegação contextual entre visão geral e ativos

Implementado localmente em 28/09/2026: filtrar posições por uma classe de investimento na visão geral oferece um atalho para a aba Ativos já nessa classe. O filtro Todos abre os sete investimentos; Caixa exibe uma explicação e não gera atalho, pois é apenas hipótese visual. A transferência é explícita e reinicia a busca, ordenação e detalhe anteriores da consulta de Ativos; alternar normalmente pelas abas preserva os estados e o rascunho do simulador.

Esta melhoria usa a fixture sintética existente e não adiciona API, cotação, cadastro, persistência ou cálculo financeiro. `./scripts/check.ps1 -SkipDocker` aprovou 78 testes backend sem PostgreSQL e 62 frontend, além de formatação, lint, typecheck e builds. O fluxo foi conferido no Edge headless em 320, 390 e 1280 px, nos dois temas, com transferência para FIIs, preservação/reinício de filtros e Caixa sem atalho, sem overflow, erros JavaScript ou chamadas à API. O Docker Engine local permaneceu indisponível; nenhum recurso foi iniciado ou removido. A CI e a publicação ainda não ocorreram, e os testes PostgreSQL novos do INC-008B seguem obrigatórios antes de integrar esta branch à `main`.
