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

## CI/CD & Governação do Repositório

Este repositório utiliza **GitHub Actions** para garantir a qualidade do código através de integração contínua (CI) e automatizar a preparação de pacotes de produção (CD).

### Pipelines de Automação

- **Continuous Integration (`.github/workflows/ci.yml`)**
  - Execução automatizada da suíte completa de **96 cenários de teste Playwright**.
  - Provisionamento de serviços descartáveis em ambiente de CI: **MySQL** (base de dados) e **Mailpit** (servidor de teste de e-mail com Nodemailer 10.6.7).
  - Publicação automática dos relatórios da execução (relatório HTML, CSV e Matriz de Testes Excel) na secção de artefactos do workflow.

- **Continuous Delivery (`.github/workflows/cd.yml`)**
  - Executada nos Pull Requests com destino a `main` e nos *pushes* para `main`.
  - Compilação de produção do frontend Vite (`client/dist/`) e preparação dos ficheiros de backend (`server/`, `package.json`, `package-lock.json`).
  - Empacotamento automático do artefacto de produção (`aplicacao-producao-erprms.zip`) na secção **Artifacts** do GitHub Actions (com validação estrita de existência de ficheiros).

### Regras de Proteção da Branch (`main`)

- **Push Direto Bloqueado:** Todas as alterações devem ser submetidas via Pull Request.
- **Code Review Obrigatório:** É necessária a aprovação de pelo menos 1 elemento da equipa.
- **Status Checks Obrigatórios:** O merge é bloqueado se a pipeline de CI falhar.

### Pacote de Produção (Artefacto CD)

A pipeline de **Continuous Delivery** (`.github/workflows/cd.yml`) gera e valida automaticamente o artefacto `aplicacao-producao-erprms.zip` em cada Pull Request e *merge* para `main`.

#### 1. Descarregar e extrair

Requisitos para executar o pacote: Node.js 20+, Docker com suporte para `docker compose up --wait` e um cliente de linha de comandos MySQL ou MariaDB (`mysql` ou `mariadb` no PATH da máquina onde corre o Node.js).

1. No separador **Actions**, abre uma execução concluída com sucesso do workflow **CD Pipeline - Entrega Contínua & Validação de Pacote**.
2. Em **Artifacts**, descarrega `aplicacao-producao-erprms`. O GitHub disponibiliza um ZIP que contém o pacote `aplicacao-producao-erprms.zip`.
3. Extrai primeiro o ZIP descarregado e depois o ZIP que está dentro dele. Em Linux ou macOS, ajusta o nome do ficheiro descarregado se necessário:

   ```bash
   unzip aplicacao-producao-erprms.zip -d erprms-download
   unzip erprms-download/aplicacao-producao-erprms.zip -d erprms-prod
   cd erprms-prod
   ```

   Em Windows, extrai ambos os ZIPs com o Explorador de Ficheiros e abre um terminal na pasta que contém `package.json`, `.env.example` e `docker-compose.yml`.

#### 2. Configurar a aplicação e a base de dados

1. Cria o ficheiro de configuração local a partir do exemplo:

   ```bash
   cp .env.example .env
   ```

   Em Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Altera `APP_URL` no ficheiro `.env` para `http://localhost:4000` e confirma os restantes valores para Docker:

   ```dotenv
   PORT=4000

   MYSQL_HOST=127.0.0.1
   MYSQL_PORT=3308
   MYSQL_USER=erprms
   MYSQL_PASSWORD=erprms
   MYSQL_DATABASE=erprms
   MYSQL_ROOT_PASSWORD=root

   SMTP_HOST=127.0.0.1
   SMTP_PORT=1026
   SMTP_SECURE=false
   SMTP_USER=
   SMTP_PASSWORD=
   MAIL_FROM=Nimbo Software <notificacoes@nimbo.local>
   APP_URL=http://localhost:4000
   ```

   Não alteres `MYSQL_PORT` para `3306`; a configuração Docker deste projeto publica o MySQL na porta do host `3308`.

3. Inicia o MySQL e o Mailpit:

   ```bash
   docker compose up -d --wait
   ```

   O comando aguarda que o MySQL passe a verificação de saúde. Para confirmar o estado dos serviços:

   ```bash
   docker compose ps
   ```

4. Instala as dependências necessárias à execução em produção:

   ```bash
   npm ci --omit=dev
   ```

5. Na instalação inicial, cria o esquema e os dados demonstrativos. Este comando apaga os dados existentes na base configurada:

   ```bash
   npm run db:reset
   ```

#### 3. Executar a aplicação

Inicia o servidor a partir da raiz da pasta extraída:

```bash
npm start
```

A aplicação fica disponível em http://localhost:4000.

O servidor Node entrega a interface de produção compilada e a API no mesmo porto. Não é necessário executar `npm run dev`, iniciar o Vite separadamente ou manter o Docker Compose como servidor da aplicação.

Os emails são enviados para o Mailpit local e não para os destinatários reais:

- Interface do Mailpit: http://localhost:8026
- SMTP: `127.0.0.1:1026`

As ligações recebidas nos emails usam `APP_URL=http://localhost:4000` e continuam a exigir autenticação.

#### 4. Encerrar e reiniciar

Para encerrar o servidor Node, usa `Ctrl+C` no terminal onde executaste `npm start`.

Para parar os serviços Docker:

```bash
docker compose down
```

Para parar os serviços Docker e apagar os dados persistentes da base de dados:

```bash
docker compose down -v
```

Para reiniciar a aplicação depois de os serviços Docker já terem sido criados:

```bash
docker compose up -d --wait
npm start
```