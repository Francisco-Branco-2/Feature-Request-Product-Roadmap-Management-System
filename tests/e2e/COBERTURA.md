# Cobertura da especificação do Sprint 5

Cada linha identifica um caso do PDF. Um teste associado pode verificar apenas parte do resultado esperado. O relatório Playwright regista o resultado de cada execução.

| Caso | Critério | Teste de interface |
|---|---|---|
| TC-01.1 | Submissão completa | Associado |
| TC-01.2 | Campos obrigatórios por preencher | Associado |
| TC-01.3 | Texto acima do limite | Associado |
| TC-01.4 | Pedido duplicado | Associado |
| TC-01.5 | Acesso sem sessão iniciada | Associado |
| TC-02.1 | Pesquisa com resultados | Associado |
| TC-02.2 | Pesquisa sem resultados | Associado |
| TC-02.3 | Pedidos privados de outros clientes | Associado |
| TC-03.1 | Registo de voto | Associado |
| TC-03.2 | Voto duplicado | Associado |
| TC-04.1 | Consulta do estado de um pedido próprio | Associado |
| TC-04.2 | Pedido privado de outro cliente | Associado |
| TC-04.3 | Cliente sem pedidos | Associado |
| TC-05.1 | Resposta a um pedido de esclarecimento | Associado |
| TC-05.2 | Comentário vazio | Associado |
| TC-05.3 | Pedido de outro cliente | Associado |
| TC-06.1 | Envio da notificação | Por automatizar — requer envio de email e caixa de correio de teste |
| TC-06.2 | Acesso pela ligação do email | Por automatizar — requer envio de email e caixa de correio de teste |
| TC-06.3 | Ligação aberta sem sessão iniciada | Por automatizar — requer envio de email e caixa de correio de teste |
| TC-06.4 | Ligação aberta por outro utilizador | Por automatizar — requer envio de email e caixa de correio de teste |
| TC-07.1 | Atribuição de categoria | Associado |
| TC-07.2 | Guardar sem categoria | Associado |
| TC-07.3 | Utilizador sem permissão | Associado |
| TC-08.1 | Associação de etiquetas | Por automatizar — a triagem não disponibiliza etiquetas |
| TC-08.2 | Etiqueta repetida | Por automatizar — a triagem não disponibiliza etiquetas |
| TC-08.3 | Etiqueta vazia | Por automatizar — a triagem não disponibiliza etiquetas |
| TC-09.1 | Revisão com histórico | Por automatizar — a descrição aparece como texto de leitura |
| TC-09.2 | Descrição vazia | Por automatizar — a descrição aparece como texto de leitura |
| TC-09.3 | Edição cancelada | Por automatizar — a descrição aparece como texto de leitura |
| TC-10.1 | Filtro por um critério | Associado |
| TC-10.2 | Filtros combinados | Por automatizar — a listagem apenas disponibiliza o filtro de estado |
| TC-10.3 | Filtro sem resultados | Por automatizar — a listagem apenas disponibiliza o filtro de estado |
| TC-10.4 | Limpar filtros | Por automatizar — a listagem apenas disponibiliza o filtro de estado |
| TC-11.1 | Comparação de dois pedidos | Associado |
| TC-11.2 | Seleção inválida | Associado |
| TC-11.3 | Pedidos distintos | Associado |
| TC-12.1 | Registo da avaliação | Associado |
| TC-12.2 | Avaliação sem valor para o negócio | Associado |
| TC-13.1 | Registo da estimativa | Associado |
| TC-13.2 | Funcionalidade não admitida | Por automatizar |
| TC-13.3 | Valor inválido | Associado |
| TC-14.1 | Consulta da sugestão | Associado |
| TC-14.2 | Decisão final do Product Owner | Associado |
| TC-14.3 | Dados insuficientes | Associado |
| TC-14.4 | Serviço de IA indisponível | Associado |
| TC-15.1 | Alteração da ordem | Por automatizar — o backlog não disponibiliza reordenação |
| TC-15.2 | Utilizador sem permissão | Associado |
| TC-16.1 | Inclusão no sprint | Por automatizar — o backlog não disponibiliza edição do sprint |
| TC-16.2 | Funcionalidade sem estimativa | Por automatizar — o backlog não disponibiliza edição do sprint |
| TC-16.3 | Capacidade excedida | Por automatizar — o backlog não disponibiliza edição do sprint |
| TC-17.1 | Atualização do estado | Associado |
| TC-17.2 | Funcionalidade não atribuída | Por automatizar |
| TC-18.1 | Atribuição com sucesso | Por automatizar — a ficha da release apresenta a equipa sem controlo de atribuição |
| TC-18.2 | Capacidade insuficiente | Por automatizar — a ficha da release apresenta a equipa sem controlo de atribuição |
| TC-18.3 | Funcionalidade sem estimativa | Por automatizar — a ficha da release apresenta a equipa sem controlo de atribuição |
| TC-19.1 | Inclusão de funcionalidade | Por automatizar — a ficha da release não disponibiliza associação de funcionalidades |
| TC-19.2 | Funcionalidade sem estimativa | Por automatizar — a ficha da release não disponibiliza associação de funcionalidades |
| TC-19.3 | Capacidade excedida | Por automatizar — a ficha da release não disponibiliza associação de funcionalidades |
| TC-20.1 | Registo de marco | Associado |
| TC-20.2 | Campos obrigatórios por preencher | Associado |
| TC-20.3 | Data fora do período da release | Associado |
| TC-21.1 | Consulta da linha temporal | Associado |
| TC-21.2 | Período sem planeamento | Por automatizar — o roadmap apresenta trimestres sem seletor de intervalo |
| TC-22.1 | Registo de dependência | Por automatizar — a ficha da funcionalidade não disponibiliza edição de dependências |
| TC-22.2 | Dependência circular | Por automatizar — a ficha da funcionalidade não disponibiliza edição de dependências |
| TC-22.3 | Dependência da própria funcionalidade | Por automatizar — a ficha da funcionalidade não disponibiliza edição de dependências |
| TC-23.1 | Geração do rascunho | Associado |
| TC-23.2 | Pedido não admitido | Associado |
| TC-23.3 | Serviço de IA indisponível | Associado |
| TC-24.1 | Registo de critério | Associado |
| TC-24.2 | Critério vazio | Associado |
| TC-25.1 | Associação de pull request | Por automatizar — a ficha da funcionalidade não disponibiliza associação de pull requests |
| TC-25.2 | Referência inválida ou vazia | Por automatizar — a ficha da funcionalidade não disponibiliza associação de pull requests |
| TC-25.3 | Pull request já associado | Por automatizar — a ficha da funcionalidade não disponibiliza associação de pull requests |
| TC-26.1 | Consulta do histórico | Por automatizar — o histórico existe na vista do PO, falta o percurso da programadora |
| TC-26.2 | Pedido sem alterações | Por automatizar — o histórico existe na vista do PO, falta o percurso da programadora |
| TC-27.1 | Menção com notificação | Associado |
| TC-27.2 | Interveniente sem acesso | Por automatizar |
| TC-27.3 | Comentário vazio | Associado |
| TC-28.1 | Consulta do espaço da equipa | Associado |
| TC-28.2 | Equipa a que não pertence | Por automatizar — o espaço abre a equipa atual sem seletor de outra equipa |
| TC-29.1 | Consulta das métricas | Por automatizar — o painel apresenta métricas globais sem seletor de período |
| TC-29.2 | Período inválido | Por automatizar — o painel apresenta métricas globais sem seletor de período |
| TC-29.3 | Período sem dados | Por automatizar — o painel apresenta métricas globais sem seletor de período |
| TC-30.1 | Fusão completa | Por automatizar — requer confirmação da fusão e dados de votos sobrepostos |
| TC-30.2 | Fusão de um pedido consigo próprio | Associado |
| TC-30.3 | Fusão cancelada | Por automatizar — requer confirmação da fusão e dados de votos sobrepostos |
| TC-31.1 | Pedido tornado privado | Associado |
| TC-31.2 | Acesso de outro cliente | Associado |
| TC-31.3 | Utilizador sem permissão | Associado |
| TC-32.1 | Exportação | Associado |
| TC-32.2 | Período inválido | Por automatizar — a exportação permite escolher um trimestre existente, sem datas livres |
| TC-32.3 | Período sem planeamento | Por automatizar — a exportação permite escolher um trimestre existente, sem datas livres |
| TC-33.1 | Admissão para análise | Por automatizar |
| TC-33.2 | Rejeição com justificação | Associado |
| TC-33.3 | Decisão sem justificação | Associado |
