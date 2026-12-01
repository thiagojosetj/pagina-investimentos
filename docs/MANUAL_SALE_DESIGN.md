# Venda manual — desenho inicial

O INC-014 amplia a carteira local com vendas manuais e um registro unificado de movimentações. O cálculo é educacional e não constitui apuração fiscal. A demonstração pública não possui carteira persistente; o fluxo de compra e venda está disponível no ambiente local habilitado.

## Direção

O autor escolheu uma tabela única para compras e vendas. Uma migration nova deve preservar os identificadores, datas, valores, autores, instantes e chaves de idempotência das compras existentes. A migration aplicada V3 permanece imutável. A compatibilidade do endpoint de compras e a preservação dos dados existentes precisam ser testadas em PostgreSQL.

Movimentações são imutáveis. As compras e vendas de um ativo são reconstruídas em ordem determinística de data civil e instante de registro, com desempate estável. Inserções retroativas exigem reconstruir o histórico completo e rejeitar qualquer sequência que produza quantidade negativa. A verificação e a inserção devem ser serializadas por ativo, inclusive para compras concorrentes, e repetição idempotente não pode gerar duplicatas.

## Cálculo proposto

- BRL; quantidades com até 10 casas, preços com até 8 e taxas em centavos, conforme a compra atual. A API transporta decimais como strings.
- Uma compra acrescenta sua quantidade e o custo já calculado pela regra atual.
- Em venda parcial, o custo retirado é o custo anterior multiplicado pela fração vendida, arredondado para centavos com `HALF_UP`; o custo restante é a diferença. Na venda total, retira-se todo o custo residual, evitando centavos órfãos. O resultado exibido reflete a reconstrução corrente e pode mudar se for incluída uma movimentação retroativa.
- Valor bruto da venda é quantidade multiplicada pelo preço, arredondado para centavos com `HALF_UP`. Resultado simplificado é valor bruto menos taxa e custo retirado. Não inclui impostos nem pretende reproduzir apuração oficial.
- O preço médio exibido é custo remanescente dividido pela quantidade, com oito casas e `HALF_UP`. Na posição zerada, custo é zero e preço médio é ausente.

## Verificações necessárias

O valor bruto segue o limite conservador existente de compra: bruto mais taxa não pode exceder R$ 1 bilhão. A taxa pode exceder o valor bruto, produzindo resultado negativo. A API exige `Idempotency-Key` por carteira, compartilhada entre compras e vendas. A venda usa `POST /api/v1/portfolios/{portfolioId}/assets/{assetId}/sales` e devolve `grossProceeds` e `simplifiedResult` como strings decimais; a repetição equivalente retorna `200`.

Foram testados upgrade de V3 com compra sintética, cálculo com centavos residuais, venda parcial, idempotência, venda retroativa que invalidaria saldo posterior, concorrência de vendas, CSRF e interface de registro. A suíte completa passou localmente; os testes não substituem uma revisão de segurança e de uso com dados reais.
