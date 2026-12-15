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

Os emails de notificação são enviados para o Mailpit de teste (sem contactar os destinatários):
consultar a caixa de entrada em http://localhost:8026. As ligações dos emails abrem os pedidos
na aplicação e continuam a exigir autenticação.

O backlog permite reordenação pelo Product Owner e planeamento de sprints. Releases, equipas e
roadmap validam estimativas, permissões e capacidade; o roadmap e a pesquisa aceitam filtros
combinados. Alterações à descrição dos pedidos ficam registadas no histórico.

O MySQL do Docker usa a porta **3308** no host (para não conflituar com um MySQL local na 3306).

Se as portas 4000 ou 5173 estiverem ocupadas:

```bash
fuser -k 4000/tcp 5173/tcp
npm run dev
```

## Testes de aceitação

Com o Docker ativo, instala o Chromium de teste e corre a suite com MySQL e Mailpit descartáveis.

```bash
npx playwright install chromium
npm run test:acceptance
```

O catálogo dos 96 casos está em [criterios.json](tests/e2e/criterios.json). A execução gera o relatório HTML em `playwright-report/` e o CSV de rastreabilidade em `test-results/execucao.csv`. Para gerar a matriz Excel a partir desse CSV, instala `openpyxl` no ambiente Python e corre `npm run test:matrix`.
