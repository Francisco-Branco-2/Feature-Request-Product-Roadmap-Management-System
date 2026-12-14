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
