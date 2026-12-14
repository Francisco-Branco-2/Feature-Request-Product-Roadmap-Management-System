# Nimbo Software

Sistema de gestão de pedidos de funcionalidades e roadmap de produto.

## Contas

Palavra-passe de todas as contas: `demo123`

| Papel | Email |
| --- | --- |
| Cliente | `rui.antunes@beiradistribuicao.pt` |
| Product Owner | `marta.ferreira@nimbo.pt` |
| Programadora | `ines.carvalho@nimbo.pt` |
| Gestor de projeto | `paulo.mendes@nimbo.pt` |

## Como correr

Requisitos: Node.js 20+ e Docker.

```bash
cp .env.example .env
docker compose up -d
npm install
npm run db:reset
npm run dev
```

Abrir http://localhost:5173

O MySQL do Docker usa a porta **3308** no host (para não conflituar com um MySQL local na 3306).

Se as portas 4000 ou 5173 estiverem ocupadas:

```bash
fuser -k 4000/tcp 5173/tcp
npm run dev
```

## Testes de aceitação do Sprint 5

A execução automática no GitHub Actions cria uma instância MySQL de demonstração e publica o relatório Playwright com os traces das falhas. A matriz em [COBERTURA.md](tests/e2e/COBERTURA.md) relaciona os testes com a especificação.

Para reproduzir o workflow, usa uma cópia dedicada ao teste com uma instância MySQL descartável e as portas 3308 e 4173 disponíveis. O seed substitui os dados de demonstração. Instala também o cliente mysql ou mariadb para aplicar as migrações.

```bash
cp .env.example .env
docker compose up --wait
npm ci
npx playwright install --with-deps chromium
npm run seed
docker compose exec -T mysql mysql -uerprms -perprms erprms < tests/e2e/fixtures.sql
npm run build -w client
npm run test:e2e
npx playwright show-report
```

Repõe o seed e os dados de fixtures.sql na instância de testes antes de repetir a suite. Os testes usam as contas e os pedidos conhecidos do seed e exercitam ações que alteram o seu estado.

O artefacto do workflow inclui também `test-results/execucao.csv`. O CSV distingue as verificações aprovadas, as falhas com a observação do Playwright e os casos por executar.

O trabalho corresponde a [ERPRMS-50](https://ubi-eng-software.atlassian.net/browse/ERPRMS-50). A execução gera `Matriz_ERPRMS.xlsx` com as 14 colunas do modelo de aula, critérios em Dado / Quando / Então, prioridade, estado e ligação à execução. Os IDs de defeito ficam disponíveis para preencher depois da triagem no Jira.
