# Primeira compra manual — desenho aprovado

**Status:** regras ratificadas em 29/11/2026 (INC-012A). Cadastro de ativos, compra manual e posição derivada foram implementados e validados localmente no INC-013. As verificações estão no [status do projeto](PROJECT_STATUS.md#inc-013--compra-manual-e-posição-derivada).

O fluxo usa ativos fictícios e opera em BRL. O servidor controla propriedade, cálculo e persistência.

## Fluxo local

No perfil `local-wallet`, abra **Carteira**, entre com a identidade fictícia e selecione uma carteira com classes salvas. Cadastre um ativo em uma dessas classes, selecione-o para registrar a compra e consulte a posição na mesma aba. A tela apresenta quantidade, custo e preço médio retornados pelo servidor. Após recarregar a página, a posição é consultada novamente.

## Ativos e compras

- O ativo tem UUID interno, nome de 1 a 120 caracteres e classe da mesma carteira. O código manual opcional tem até 32 caracteres. O servidor remove espaços nas extremidades e converte código vazio em `null`. O código é livre e não identifica uma listagem em bolsa.
- A compra registra ativo, data civil, quantidade, preço unitário, taxa, custo bruto, UUID local do usuário autenticado e instante UTC. O servidor usa esse UUID para verificar a propriedade da carteira. A data aceita hoje ou dias anteriores segundo o relógio do servidor em `America/Sao_Paulo`.
- Quantidade positiva até `1000000000`, com até 10 casas decimais (`NUMERIC(20,10)`). Preço unitário positivo até R$ 1 bilhão, com até 8 casas (`NUMERIC(18,8)`). Taxa de zero até R$ 1 milhão, com até duas casas, persistida em centavos (`NUMERIC(9,2)`).
- O custo bruto arredonda quantidade vezes preço unitário a centavos com `HALF_UP` e soma a taxa. O resultado pode ser `0.00` e tem teto de R$ 1 bilhão por compra (`NUMERIC(12,2)`).
- A compra é imutável. Uma substituição de metas que remova uma classe em uso retorna `409` e mantém versão e metas. Renomear ou reordenar classes mantidas continua permitido.

## API privada e posições

- `POST /api/v1/portfolios/{portfolioId}/assets` cadastra o ativo com `201`.
- `POST /api/v1/portfolios/{portfolioId}/assets/{assetId}/purchases` exige `Idempotency-Key` de 1 a 64 caracteres após remover espaços nas extremidades. A chave é única por carteira. Uma compra nova retorna `201`, uma repetição equivalente retorna a compra original com `200` e uma reutilização com conteúdo diferente retorna `409`. A comparação contempla ativo, data e valores validados, inclusive custo bruto. Zeros à direita não diferenciam valores aceitos.
- `GET /api/v1/portfolios/{portfolioId}/positions` lista os ativos por nome e ID. A quantidade e o custo são somas sem os limites individuais de compra. O preço médio divide custo por quantidade e arredonda a oito casas com `HALF_UP`, sem teto de magnitude. Um ativo sem compras aparece com quantidade `0`, custo `0.00` e preço médio `null`. A posição é derivada na leitura.
- A API usa strings decimais com ponto. Números JSON, sinal, expoente, vírgula, espaços e casas excedentes (inclusive zeros finais) geram `400`. A sessão define a propriedade e os comandos exigem CSRF. Recursos alheios ou ausentes retornam o mesmo `404`.

**Exemplo:** duas unidades a R$ 10,00 com R$ 1,00 de taxa e três a R$ 20,00 com R$ 2,00 de taxa somam cinco unidades, custo de R$ 83,00 e preço médio de R$ 16,60.

Venda, edição ou exclusão de compras, estorno, proventos, caixa, catálogo, cotação, patrimônio a mercado, rentabilidade, apuração fiscal, importação, integração externa, preenchimento do simulador e renda fixa contratual ficam fora desta fatia.
