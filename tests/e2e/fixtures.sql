-- Executar só na instância descartável, logo após o seed do projeto.
SET @rui = (SELECT id FROM utilizadores WHERE email='rui.antunes@beiradistribuicao.pt');
SET @marta = (SELECT id FROM utilizadores WHERE email='marta.ferreira@nimbo.pt');
INSERT INTO pedidos (produto_id, cliente_id, titulo, necessidade, beneficio,
  descricao_publica, estado, visibilidade, justificacao_decisao, decidido_por, decidido_em)
SELECT produto_id, @rui, 'Pedido admitido para consulta E2E', 'Exportar relatórios',
  'Reduzir o tempo de preparação', 'Exportar relatórios', 'ADMITIDO_ANALISE', 'PUBLICO',
  'Alinhado com a estratégia do produto', @marta, NOW()
FROM pedidos WHERE id=142;
SET @admitido = LAST_INSERT_ID();
INSERT INTO comentarios (pedido_id, autor_id, texto, visibilidade)
VALUES (@admitido,@marta,'Que período deve constar no relatório?','PRIVADO');

-- Pedido pendente com funcionalidade acessível à programadora para validar a regra de estimativa.
INSERT INTO equipa_membros (equipa_id, programador_id)
SELECT f.equipa_id, u.id
FROM funcionalidades f
JOIN utilizadores u ON u.email = 'ines.carvalho@nimbo.pt'
WHERE f.pedido_origem_id = 151;

-- Uma programadora adicional partilha a equipa Reporting sem ser responsável por F-142.
INSERT INTO utilizadores (nome, email) VALUES ('Sofia Teste', 'sofia.e2e@demo.pt');
SET @sofia = LAST_INSERT_ID();
INSERT INTO programadores (utilizador_id) VALUES (@sofia);
INSERT INTO identidades_autenticacao (utilizador_id, fornecedor, identificador_externo)
VALUES (@sofia, 'local', 'sofia.e2e@demo.pt');
INSERT INTO credenciais_locais (utilizador_id, password_hash)
SELECT @sofia, c.password_hash FROM credenciais_locais c JOIN utilizadores u ON u.id = c.utilizador_id
WHERE u.email = 'ines.carvalho@nimbo.pt';
INSERT INTO equipa_membros (equipa_id, programador_id)
SELECT equipa_id, @sofia FROM funcionalidades WHERE pedido_origem_id = 142;

-- Funcionalidade da equipa Reporting cujo pedido ainda não tem entradas de histórico.
INSERT INTO pedidos (id, produto_id, cliente_id, titulo, necessidade, beneficio, descricao_publica, estado, visibilidade,
  justificacao_decisao, decidido_por, decidido_em)
SELECT 190, produto_id, @rui, 'Pedido sem histórico E2E', 'Consultar histórico vazio', 'Validar o estado inicial', 'Consulta de histórico vazio',
  'ADMITIDO_ANALISE', 'PUBLICO', 'Fixture de aceitação', @marta, NOW()
FROM pedidos WHERE id = 142;
INSERT INTO funcionalidades (produto_id, pedido_origem_id, espaco_id, titulo, estado, equipa_id)
SELECT produto_id, 190, espaco_id, 'Funcionalidade sem histórico E2E', 'A_FAZER', equipa_id
FROM funcionalidades WHERE pedido_origem_id = 142;
