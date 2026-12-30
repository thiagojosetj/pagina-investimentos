# Planejador de Carteira

[![CI](https://github.com/thiagojosetj/pagina-investimentos/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/thiagojosetj/pagina-investimentos/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

Plataforma full stack educacional para planejar a alocação de uma carteira de investimentos. O simulador compara a alocação informada com metas definidas pelo próprio usuário e simula novos aportes de forma determinística.

> **Aviso:** este projeto é uma ferramenta de estudo e planejamento. Não seleciona ativos, não analisa perfil de investidor e não constitui recomendação de compra ou venda.

![Simulador de aportes: um aporte de R$ 500,00 distribuído entre as classes abaixo da meta projetada](docs/images/simulador-aportes.png)

Simulador de aportes com o exemplo sintético da própria interface. O aporte de R$ 500,00 é insuficiente para zerar os déficits, então é dividido proporcionalmente entre eles: R$ 375,00 + R$ 79,55 + R$ 45,45 fecham exatamente os R$ 500,00, sem sobra nem centavo criado. Ações já está acima da meta e recebe R$ 0,00. O cálculo é feito no backend em centavos inteiros; a interface apenas formata o resultado.

## O que funciona hoje

- **Simulador de aportes de ponta a ponta:** interface React com classes, valores atuais, metas e aporte editáveis, conectada a uma API Spring Boot.
- **Distribuição proporcional aos déficits** sobre o patrimônio projetado, sem vendas por padrão; opção explícita de compras e vendas simuladas para equalizar classes.
- **Visão geral demonstrativa** com dados sintéticos, filtro por categoria, modos claro e escuro e microinterações que respeitam a preferência por menos movimento.
- **Exploração de ativos demonstrativos:** aba com busca, filtros por categoria, ordenação alfabética e painel de detalhes dos sete ativos fictícios. Valores e participação vêm da mesma fixture; não são cotações ou posições do usuário.
- **Atalho contextual da visão geral para Ativos:** o filtro de posições determina a categoria aberta na aba Ativos; Caixa permanece apenas na visão geral. A navegação normal conserva filtros, enquanto esse atalho reinicia explicitamente a consulta da aba Ativos.
- **Transferência demonstrativa para o simulador:** o botão “Simular esta demonstração” preenche as cinco classes sintéticas, inclusive a hipótese de caixa, sem enviar a requisição até a pessoa confirmar a simulação. Não carrega uma carteira salva.
- **API documentada** com OpenAPI e Swagger UI, com erros no formato `application/problem+json`.
- **Carteiras e metas salvas:** primeira fatia autenticada com criação, consulta e edição das classes/metas, versionamento e isolamento pelo proprietário. Disponível no ambiente local `local-wallet`, com identidade fictícia explícita.
- **Movimentações e posições na Carteira:** no modo `local-wallet`, cadastre ativos fictícios, registre compras e vendas manuais e recupere as posições derivadas após recarregar.
- **Histórico por ativo** em **Ver movimentações**. Cada venda mostra o resultado realizado educacional em reais, que pode ser ganho, prejuízo ou zero. Compras não têm resultado realizado.
- **Cotação manual** em reais, com data e hora de referência e fuso horário. A posição exibe o valor estimado, a fonte manual e a referência em UTC, com aviso de possível defasagem. **Ver cotações** abre o histórico de preços do ativo.
- **Carteira salva no simulador** com os valores por classe e as metas da fotografia privada. Na Carteira, a mesma fotografia mostra a participação de cada classe, o desvio da meta e o resultado não realizado estimado por posição, por classe e no total.
- **Fundação do login web:** Spring Security, Google OpenID Connect, CSRF e sessões JDBC no PostgreSQL. O login Google real depende de credenciais/configuração externa e ainda precisa ser validado nesse ambiente.

A [demonstração pública](https://pagina-investimentos-demo.onrender.com) roda no Render Free, sem banco nem contas. A visão geral usa dados sintéticos e o simulador calcula entradas fictícias sem salvar carteiras. A versão online depende da última publicação no Render.

A aba Ativos e o atalho contextual foram integrados à `main` no PR #11, com Backend, Frontend e imagem pública aprovados na CI. Os PRs #61, #62 e #63 integraram os ajustes de entrada de dados e navegação. O [roteiro de verificação local](docs/PROJECT_STATUS.md#entrada-de-dados-e-navegação) inclui o piloto `local-wallet`, que usa PostgreSQL e uma identidade fictícia.

## Destaques técnicos

- **Simulador em centavos inteiros.** Os valores trafegam como strings decimais e são calculados em `BigInteger`. Os centavos que sobram são distribuídos pelo método dos maiores restos, com desempate determinístico, então a soma sempre fecha exatamente com o aporte.
- **Regras no backend.** O frontend coleta entradas e formata resultados; nenhum cálculo financeiro crítico é feito no navegador.
- **Organização por funcionalidade**, com camadas `api`, `application`, `domain` e `persistence`, DTOs e mappers explícitos.
- **Schema versionado.** O Flyway é o dono do schema e o Hibernate apenas valida os mapeamentos (`ddl-auto=validate`).
- **Atualização de metas protegida contra concorrência** pela versão da carteira (compare-and-set).
- **Leitura coerente de carteira e metas** em uma consulta escalar, sem misturar a versão com metas de outra edição; regressões PostgreSQL acompanham o serviço interno.
- **Testes em várias camadas:** domínio, API, integração com PostgreSQL real via Testcontainers e fluxo da interface com Vitest e Testing Library.
- **Configuração defensiva:** API ligada a `127.0.0.1` por padrão, limite de tamanho do corpo das requisições (HTTP 413) e respostas de erro sem stack trace.
- **CI no GitHub Actions** com jobs Backend, Frontend e Public demo image, actions fixadas por SHA e permissões mínimas, além de Dependabot para Maven, npm e Actions.

## Ainda não implementado

- Validação do login Google com um cliente real e publicação de um ambiente privado com banco durável, backup e operação aprovados.
- Edição, exclusão e estorno de movimentações ou cotações, rentabilidade e proventos.
- Dashboard conectado: a visão geral atual usa uma fixture sintética.
- Distribuição do aporte entre ativos individuais. O simulador distribui o valor entre classes.

Qualquer cotação externa dependerá de pesquisa e aprovação do provedor, licença, limites e defasagem.

## Stack

- **Backend:** Java 21, Spring Boot 4.1, Spring Data JPA, Flyway, Maven Wrapper e JUnit 6.
- **Frontend:** React 19, Vite 8, TypeScript 7, Vitest 5 e Testing Library.
- **Banco:** PostgreSQL 18 em Docker Compose e Testcontainers nos testes de integração.
- **Qualidade:** Spotless, Oxlint, Prettier, typecheck e GitHub Actions.

O repositório mantém frontend e backend em módulos separados. Na demonstração pública, o build incorpora a interface estática ao JAR e um único processo Spring Boot serve a página e a API na mesma origem. O backend é o único proprietário das regras financeiras.

## Demonstração online

A demonstração foi publicada em 21 de setembro de 2026 a partir do commit `270fa663bf1136992b8893f3ca18183163587e98`. A página pública retornou HTTP 200, `/actuator/health` retornou `UP` e uma simulação sintética confirmou as parcelas `40.00` e `60.00`. O [guia do Render Free](docs/render-deployment.md) explica as verificações e como atualizar a versão online. O perfil público `demo` não conecta ao PostgreSQL, não permite salvar carteiras e desativa Swagger; o ambiente local completo permanece disponível para desenvolvimento.

O serviço gratuito pode dormir após 15 minutos sem acessos e levar aproximadamente um minuto para voltar. Use apenas valores fictícios: o formulário envia entradas à API para o cálculo, mas não as armazena como carteira. Uma versão com contas e dados reais exige outra revisão de segurança e hospedagem.

## Executar localmente

Pré-requisitos: JDK 21 e Node.js 24 LTS, versão mínima 24.15.0, com npm. Docker (Docker Desktop no Windows e no macOS) é necessário para o modo completo com PostgreSQL e para os testes de integração; não é necessário para apenas simular aportes.

PowerShell:

```powershell
# Terminal 1 — PostgreSQL
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait postgres

# Terminal 2 — API
Set-Location .\backend
.\mvnw.cmd spring-boot:run

# Terminal 3 — interface
Set-Location .\frontend
npm ci
npm run dev
```

Bash (Linux, macOS ou Git Bash):

```bash
# Terminal 1 — PostgreSQL
cp -n .env.example .env
docker compose up -d --wait postgres

# Terminal 2 — API
cd backend && ./mvnw spring-boot:run

# Terminal 3 — interface
cd frontend && npm ci && npm run dev
```

Acesse:

- Interface: <http://localhost:5173>
- Status da API: <http://localhost:8080/api/v1/system/status>
- Swagger UI: <http://localhost:8080/swagger-ui/index.html>
- OpenAPI JSON: <http://localhost:8080/v3/api-docs>

O servidor Vite encaminha as requisições iniciadas por `/api` para a API na porta `8080`. Para parar o banco sem perder dados, use `docker compose stop postgres`; `docker compose down -v` apaga o volume local.

Se quiser experimentar somente o simulador sem Docker, inicie o backend em outro terminal PowerShell com o perfil local abaixo, em vez de subir o PostgreSQL e executar o backend padrão:

```powershell
Set-Location .\backend
$env:SPRING_PROFILES_ACTIVE = 'simulator'
.\mvnw.cmd spring-boot:run
```

Mantenha o frontend rodando normalmente em `http://localhost:5173`. Esse perfil não conecta ao banco e não disponibiliza carteiras salvas; use um novo terminal sem a variável `SPRING_PROFILES_ACTIVE` para voltar ao modo completo. No IntelliJ, a configuração **Simulator + Frontend** faz o mesmo sem iniciar o Docker.

Para experimentar a transferência demonstrativa, abra **Visão geral** e clique em **Simular esta demonstração**. Confira as cinco classes, incluindo Caixa (hipótese visual), e o aporte inicial editável de R$ 2.000,00; ajuste os campos se quiser e só então envie pelo botão de simulação. Trocar normalmente entre as abas preserva o rascunho manual; clicar novamente na ação demonstrativa substitui esse rascunho e limpa o resultado anterior. Nenhum dado dessa visão é uma carteira pessoal salva ou uma cotação atual.

Configurações de execução para o IntelliJ IDEA ficam em `.run/`. Detalhes do ambiente e solução de problemas estão em [`docs/local-development.md`](docs/local-development.md).

### Primeira carteira salva local

Inicie o PostgreSQL do projeto, execute **Local Wallet + Frontend** no IntelliJ e abra `http://localhost:5173`. Na aba **Carteira**, escolha **Entrar com usuário fictício**, crie uma carteira e edite suas classes e metas. Os percentuais precisam fechar exatamente 100%, com até quatro casas decimais. Salve e recarregue para conferir os dados persistidos. Em caso de edição concorrente, a interface informa o conflito e preserva o rascunho para revisão.

Se retirar uma classe salva do rascunho, use o botão **Restaurar classe** que exibe o nome original. Ele recupera a meta e mantém os ativos vinculados. Criar uma linha com o mesmo nome não recupera o vínculo. Confira as outras edições antes de salvar.

Pelo PowerShell, com o PostgreSQL saudável, execute no terminal do backend:

```powershell
cd backend
$env:SPRING_PROFILES_ACTIVE = 'local-wallet'
.\mvnw.cmd spring-boot:run
```

Em outro terminal, execute o frontend normalmente. Use apenas dados fictícios e mantenha ambos os processos em loopback. Esse perfil não solicita uma conta Google; `wallet` usa OIDC e exige configuração HTTPS/Google, descrita em [`docs/local-development.md`](docs/local-development.md). Na carteira salva, cadastre um ativo fictício vinculado a uma classe e registre uma compra para consultar a posição derivada. Veja os [limites da compra manual](docs/MANUAL_PURCHASE_PLAN.md).

O cadastro de um ativo só o seleciona automaticamente em uma compra inteiramente vazia. Se já começou a preencher uma compra ou venda sem escolher o ativo, selecione-o antes de registrar a movimentação.

Em **Adicionar cotação manual**, selecione o ativo, informe o preço unitário em reais e preencha a data de referência com fuso, como `2026-11-10T15:00:00-03:00`. Por exemplo, 3,5 unidades com cotação de R$ 10,12345678 aparecem como R$ 35,43. As regras de cálculo e o contrato estão na [especificação](docs/PROJECT_SPEC.md#cotação-manual-e-valor-estimado).

Na **Carteira**, clique em **Simular aporte com esta carteira**. Outra opção é abrir o **Simulador**, clicar em **Usar minha carteira** e escolher a carteira salva. Se uma posição com quantidade positiva estiver sem cotação, use o atalho para registrar o preço antes de simular. Ao voltar à mesma carteira no simulador, confira o aporte e a opção de vendas antes de clicar em **Simular distribuição**. O backend faz os cálculos financeiros sem alterar a carteira. **Atualizar fotografia** relê os valores e as metas. **Voltar ao modo manual** recupera o rascunho anterior.

## Testes e verificações

Validação completa no Windows, a partir da raiz:

```powershell
.\scripts\check.ps1
```

Por módulo, em qualquer sistema:

```bash
cd backend && ./mvnw --no-transfer-progress verify
cd frontend && npm run check
```

O `verify` do Maven compila, executa os testes (inclusive os de integração com PostgreSQL via Testcontainers, que exigem o Docker ativo) e confere a formatação Java com Spotless; `./mvnw spotless:apply` corrige a formatação. `npm run check` executa format-check, lint, typecheck, testes e build.

Sem Docker, use `.\scripts\check.ps1 -SkipDocker`. Esse modo valida backend sem a tag `postgres` e todo o frontend; não substitui os testes PostgreSQL da CI. No IntelliJ, use **Backend - Verify without Docker**.

## Contrato do simulador

Exemplo resumido:

```http
POST /api/v1/allocation-simulations/contributions
Content-Type: application/json
```

```json
{
  "currency": "BRL",
  "contribution": "2000.00",
  "allocations": [
    {
      "classId": "stocks",
      "name": "Ações",
      "currentAmount": "4800.00",
      "targetPercentage": "40.0000"
    },
    {
      "classId": "real-estate-funds",
      "name": "FIIs",
      "currentAmount": "1800.00",
      "targetPercentage": "25.0000"
    },
    {
      "classId": "etfs",
      "name": "ETFs",
      "currentAmount": "1400.00",
      "targetPercentage": "15.0000"
    },
    {
      "classId": "fixed-income",
      "name": "Renda fixa",
      "currentAmount": "2000.00",
      "targetPercentage": "20.0000"
    }
  ]
}
```

Os decimais no JSON são strings com ponto. No simulador, `1234.56`, `1234,56` e `1.234,56` representam o mesmo valor. Uma entrada como `1.2,34` permanece visível para correção. No nome da classe ou na meta percentual, Enter mantém o texto e o foco no campo. Para enviar, clique em **Simular distribuição** ou pressione Enter com o foco nesse botão.

A opção **Incluir vendas para equalizar classes** permite simular compras e vendas monetárias entre classes. Ela começa desmarcada. Com a carteira de exemplo e aporte de R$ 500,00, simula R$ 600,00 de vendas e R$ 1.100,00 de compras para chegar às metas sobre R$ 10.500,00. Aporte zero também é permitido.

Na API, envie `"includeSales": true` para essa modalidade; omitir o campo mantém o comportamento anterior. O resultado fornece `suggestedPurchase` e `suggestedSale`; `suggestedContribution` continua representando apenas a divisão do aporte externo. A regra e seus limites estão em [`docs/class-rebalancing.md`](docs/class-rebalancing.md). A simulação ignora impostos, taxas, liquidez e quantidades de ativos e não executa ordens. A versão efetivamente online depende do último deploy concluído no Render.

O formulário indica em texto se as metas fecham exatamente 100%, com até quatro casas decimais, e permite cancelar uma simulação pendente. O cálculo aceita até 120 segundos de espera para acomodar a inicialização do serviço gratuito. Cancelar interrompe a espera no navegador, sem garantir a interrupção de um cálculo que o servidor já recebeu.

## Documentação do projeto

- [`docs/PROJECT_SPEC.md`](docs/PROJECT_SPEC.md) — escopo e modelo proposto.
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — incrementos pequenos e critérios de aceite.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — decisões e alternativas avaliadas.
- [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) — estado detalhado e próximo passo.
- [`docs/local-development.md`](docs/local-development.md) — ambiente local detalhado.
- [`docs/render-deployment.md`](docs/render-deployment.md) — demonstração pública e atualização da versão online.
- [`docs/class-rebalancing.md`](docs/class-rebalancing.md) — regra e limites das vendas simuladas.
- [`docs/REVIEW_FOLLOW_UP.md`](docs/REVIEW_FOLLOW_UP.md) — correções priorizadas e melhorias adiadas.
- [`docs/AUTH_SECURITY_PLAN.md`](docs/AUTH_SECURITY_PLAN.md) — login, sessão JDBC, isolamento e validações externas ainda pendentes.

## Dados e licença

O exemplo, os testes e a interface usam somente valores sintéticos. Nenhum dado de mercado ou provedor externo é consumido nesta versão.

Código distribuído sob a [licença MIT](LICENSE).

## English summary

Educational full-stack portfolio planning app built with Java 21, Spring Boot, PostgreSQL, React and TypeScript. The public demo offers synthetic portfolio views and a deterministic contribution simulator with exact integer cents. An explicit local mode now saves portfolios and allocation targets with server-side ownership, CSRF and JDBC sessions. The Google OIDC foundation is implemented, but live Google login and private hosting still require external configuration and verification. This is not financial advice; examples and tests use synthetic data only.
