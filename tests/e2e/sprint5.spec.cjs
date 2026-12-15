const { test, expect } = require('playwright/test');
const { randomUUID } = require('node:crypto');

const users = {
  rui: 'rui.antunes@beiradistribuicao.pt', ana: 'ana.silva@norte.pt',
  marta: 'marta.ferreira@nimbo.pt', ines: 'ines.carvalho@nimbo.pt',
  paulo: 'paulo.mendes@nimbo.pt', sofia: 'sofia.e2e@demo.pt', vazio: 'cliente1@demo.pt'
};
async function enter(page, role, path) {
  await page.goto('/login');
  await page.locator('#email').fill(users[role]);
  await page.locator('#password').fill('demo123');
  await page.locator('button[type=submit]').click();
  await page.waitForURL(url => !url.pathname.endsWith('/login'));
  await page.goto(path);
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const submit = page => page.locator('form button[type=submit]').click();
async function fillRequest(page, title, need, benefit) {
  await page.locator('form input').fill(title);
  await page.locator('form textarea').nth(0).fill(need);
  await page.locator('form textarea').nth(1).fill(benefit);
}
async function search(page, term) {
  await page.getByRole('textbox', { name: 'Pesquisar por texto' }).fill(term);
  const loaded = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/api/requests/search' && url.searchParams.get('q') === term && response.ok();
  });
  await submit(page);
  await loaded;
}

test('TC-01.1 Submissão pública associada ao cliente', async ({page}) => {
  await enter(page, 'rui', '/customer/new');
  const title = 'Exportar faturas ' + randomUUID();
  await fillRequest(page, title, 'Exportar faturas em conjunto', 'Poupar duas horas por mês');
  await submit(page);
  await expect(page.getByText('Pedido submetido', {exact:true})).toBeVisible();
  const row = page.getByRole('row').filter({hasText:title});
  await expect(row).toContainText(/pendente de análise/i);
  await expect(row).toContainText(/público/i);
  await page.reload();
  await expect(row).toBeVisible();
});

test('TC-01.2 Campos obrigatórios, individualmente e em conjunto', async ({page}) => {
  await enter(page, 'rui', '/customer/new');
  for (const fields of [['','N','B'], ['T','     ','B'], ['T','N',''], ['','','']]) {
    await fillRequest(page, ...fields);
    await submit(page);
    const firstMissing = ['título','necessidade','benefício'].find((_, i) => !fields[i].trim());
    await expect(page.locator('.toast')).toContainText(new RegExp(firstMissing,'i'));
    await expect(page).toHaveURL(/customer\/new$/);
  }
});

test('TC-01.3 Limites de 100 e 2000 caracteres', async ({page}) => {
  await enter(page, 'rui', '/customer/new');
  for (const [i,limit] of [100,2000,2000].entries()) {
    const field = page.locator('form input, form textarea').nth(i);
    await field.fill('x'.repeat(limit+1));
    await expect(field).toHaveValue('x'.repeat(limit));
  }
  await submit(page);
  await expect(page.getByRole('row').filter({hasText:'x'.repeat(100)}).first()).toBeVisible();
});

test('TC-01.4 Dois pedidos distintos com o mesmo título e necessidade', async ({page}) => {
  const title = 'Exportação ' + randomUUID();
  await enter(page, 'rui', '/customer/new');
  for (let count=1; count<=2; count++) {
    await page.goto('/customer/new');
    await fillRequest(page,title,'Enviar as faturas ao contabilista','Poupar tempo');
    await submit(page);
    const rows = page.getByRole('row').filter({hasText:title});
    await expect(rows).toHaveCount(count);
    await expect(rows.first()).toContainText(/pendente/i);
    if (count === 1) {
      await page.goto('/customer/search');
      await search(page,title);
      await expect(page.locator('.search-result')).toContainText([title]);
    }
  }
});

test('TC-01.5 Novo pedido sem sessão', async ({page}) => {
  await page.goto('/customer/new');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('#email')).toBeVisible();
});

test('TC-02.1 Pesquisa pública preserva a identidade do autor', async ({page}) => {
  await enter(page,'rui','/customer/search');
  await search(page,'faturas');
  const results = page.locator('.search-result');
  await expect(results.filter({hasText:'Centro de custo nas faturas'})).toBeVisible();
  for (const result of await results.all()) await expect(result).not.toContainText(/Ana Silva|Norte Logística|Rui Antunes|Beira Distribuição/i);
});

test('TC-02.2 Pesquisa sem resultados', async ({page}) => {
  await enter(page,'rui','/customer/search');
  await search(page,'xyzqwe');
  await expect(page.locator('.search-result')).toHaveCount(0);
  await expect(page.getByText(/0 resultados para.*xyzqwe/)).toBeVisible();
});

test('TC-02.3 Pesquisa exclui o pedido privado de outro cliente', async ({page}) => {
  await enter(page,'ana','/customer/search');
  await search(page,'Exportar custos por departamento');
  await expect(page.locator('.search-result')).toHaveCount(0);
});

test('TC-04.1 Estado e acompanhamento do pedido próprio', async ({page}) => {
  await enter(page,'rui','/customer/requests');
  await page.getByRole('row').filter({hasText:'Pedido admitido para consulta E2E'}).click();
  await expect(page).toHaveURL(/\/customer\/requests\/\d+$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pedido admitido para consulta E2E');
  await expect(page.locator('.pill').filter({hasText:/admitido/i})).toBeVisible();
  await expect(page.getByRole('heading',{name:/acompanhamento/i})).toBeVisible();
  await expect(page.getByText('Pergunta por responder',{exact:true})).toBeVisible();
});

test('TC-04.3 Conta sem pedidos', async ({page}) => {
  await enter(page,'vazio','/customer/requests');
  await expect(page.getByText(/0 pedidos submetidos|ainda não.*pedidos/i)).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(0);
});

test('TC-05.1 Resposta ao esclarecimento persiste na discussão', async ({page}) => {
  await enter(page,'rui','/customer/requests/142');
  const answer = 'O relatório deve incluir o IVA por cliente. ' + randomUUID();
  await page.locator('textarea').fill(answer);
  await button(page,'Responder').click();
  await expect(page.locator('.card').filter({ has: page.getByRole('heading', { name: /Esclarecimentos e comentários/i }) }).getByText(answer,{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.locator('.card').filter({ has: page.getByRole('heading', { name: /Esclarecimentos e comentários/i }) }).getByText(answer,{exact:true})).toBeVisible();
});

for (const [id,label,control] of [
  ['05.3','Responder a esclarecimento','textarea'],
  ['07.3','Atribuir categoria','select'],
  ['31.3','Alterar visibilidade','select']
]) {
  test('TC-'+id+' Cliente sem opção de '+label, async ({page}) => {
    await enter(page,'rui',id==='05.3'?'/customer/requests/121':'/customer/requests/142');
    await expect(page.locator('h1.page-title')).toContainText('#');
    await expect(page.locator(control)).toHaveCount(0);
  });
}

test('TC-07.1 Categoria guardada no detalhe', async ({page}) => {
  await enter(page,'marta','/po/requests/151');
  const category = page.locator('.field').filter({hasText:'Categoria'}).locator('select');
  await category.selectOption({label:'Faturação'});
  await button(page,'Guardar').click();
  await expect(page.getByText('Descrição guardada',{exact:true})).toBeVisible();
  await page.reload();
  await expect(category.locator('option:checked')).toHaveText('Faturação');
});

test('TC-10.1 Filtro por estado', async ({page}) => {
  await enter(page,'marta','/po/requests');
  await page.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('pending_analysis');
  const rows = page.locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({hasNotText:/pendente de análise/i})).toHaveCount(0);
});

async function filterTriage(page, status) {
  await page.getByRole('combobox', { name: 'Estado', exact: true }).selectOption(status);
  await page.getByRole('combobox', { name: 'Categoria', exact: true }).selectOption({ label: 'Relatórios' });
  await page.getByRole('combobox', { name: 'Etiqueta', exact: true }).selectOption({ label: 'centros-de-custo' });
}

test('TC-10.2 Combinar estado, categoria e etiqueta na triagem', async ({page}) => {
  await enter(page, 'marta', '/po/requests');
  await filterTriage(page, 'admitted');
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Exportar relatórios por centro de custo');
});

test('TC-10.3 Combinação de filtros sem resultados na triagem', async ({page}) => {
  await enter(page, 'marta', '/po/requests');
  await filterTriage(page, 'rejected');
  await expect(page.getByRole('status')).toHaveText('Sem resultados');
  await expect(page.locator('tbody tr')).toHaveCount(0);
});

test('TC-10.4 Limpar todos os filtros da triagem', async ({page}) => {
  await enter(page, 'marta', '/po/requests');
  const rows = page.locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  const total = await rows.count();
  await filterTriage(page, 'admitted');
  await expect(rows).toHaveCount(1);
  await button(page, 'Limpar filtros').click();
  for (const name of ['Estado', 'Categoria', 'Etiqueta']) {
    await expect(page.getByRole('combobox', { name, exact: true })).toHaveValue('');
  }
  await expect(rows).toHaveCount(total);
});

test('TC-12.1 Valor de negócio persiste na avaliação', async ({page}) => {
  await enter(page,'marta','/po/requests/151');
  await button(page,'Prioridade').click();
  const select = page.locator('.field select');
  await select.selectOption('high');
  await button(page,'Guardar').click();
  await expect(page.getByText('Prioridade guardada')).toBeVisible();
  await page.reload();
  await button(page,'Prioridade').click();
  await expect(select).toHaveValue('high');
});

test('TC-13.1 Estimativa persiste na ficha', async ({page}) => {
  await enter(page,'ines','/dev/features/F-142');
  const points = page.getByRole('spinbutton');
  await points.fill('5');
  await button(page,'Guardar').click();
  await expect(page.getByText('Estimativa guardada')).toBeVisible();
  await page.reload();
  await expect(points).toHaveValue('5');
});

test('TC-20.1 Marco registado na release', async ({page}) => {
  await enter(page,'paulo','/pm/releases');
  await button(page,'Novo marco').click();
  const name = 'Fim dos testes ' + randomUUID();
  await page.locator('.modal input').first().fill(name);
  await page.locator('.modal input[type=date]').fill('2027-03-15');
  await button(page,'Guardar').click();
  await expect(page.getByText(name,{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByText(name,{exact:true})).toBeVisible();
});

test('TC-30.2 Impedir autofusão e explicar a seleção inválida', async ({page}) => {
  await enter(page,'marta','/po/merge');
  for (const select of await page.locator('.field select').all()) await select.selectOption('142');
  await expect(button(page,'Fundir pedidos')).toBeDisabled();
  await expect(page.getByText(/selecione dois pedidos distintos/i)).toBeVisible();
});

test('TC-03.1 Um voto incrementa o total visível para outro cliente', async ({page,browser}) => {
  const path = '/customer/requests/121';
  await enter(page,'rui',path);
  const votes = page.locator('.pill').filter({hasText:/^\d+ votos$/});
  const initial = parseInt(await votes.innerText(),10);
  await button(page,'Votar').click();
  await expect(votes).toHaveText((initial+1)+' votos');
  const other = await browser.newPage({baseURL:test.info().project.use.baseURL});
  try {
    await enter(other,'ana',path);
    await expect(other.locator('.pill').filter({hasText:/votos/})).toHaveText((initial+1)+' votos');
  } finally { await other.close(); }
});

test('TC-03.2 Voto já registado', async ({page}) => {
  await enter(page,'rui','/customer/requests/151');
  const votes = page.locator('.pill').filter({hasText:/^\d+ votos$/});
  const initial = await votes.innerText();
  await expect(page.getByText('Já votou',{exact:true})).toBeVisible();
  await expect(button(page,'Votar')).toHaveCount(0);
  await page.reload();
  await expect(votes).toHaveText(initial);
});

test('TC-15.1 Ordem do backlog persiste após recarregar', async ({page}) => {
  await enter(page, 'marta', '/po/backlog');
  const rows = page.locator('.table tbody tr');
  await expect(rows.nth(1)).toBeVisible();
  const firstCode = await rows.first().getByRole('link').innerText();
  const secondCode = await rows.nth(1).getByRole('link').innerText();
  await rows.nth(1).getByRole('button', { name: '↑', exact: true }).click();
  await expect(rows.first().getByRole('link')).toHaveText(secondCode);
  await page.reload();
  await expect(rows.first().getByRole('link')).toHaveText(secondCode);
  await expect(rows.nth(1).getByRole('link')).toHaveText(firstCode);
});

test('TC-15.2 Backlog sem controlos de ordenação para a programadora', async ({page}) => {
  await enter(page,'ines','/dev/backlog');
  const table = page.locator('.table');
  await expect(table.locator('tbody tr').first()).toBeVisible();
  await expect(table.locator('button, input, select, [draggable=true]')).toHaveCount(0);
  await expect(page.getByRole('button',{name:/reordenar|mover|ordenar/i})).toHaveCount(0);
});

test('TC-33.2 Rejeição e justificação visíveis ao autor', async ({page,browser}) => {
  const path = '/requests/160';
  await enter(page,'marta','/po'+path);
  await button(page,'Rejeitar').click();
  const reason = 'Fora do âmbito do produto.';
  await page.locator('.modal textarea').fill(reason);
  await page.locator('.modal').getByRole('button',{name:'Rejeitar'}).click();
  await expect(page.getByText('Pedido rejeitado',{exact:true})).toBeVisible();
  const owner = await browser.newPage({baseURL:test.info().project.use.baseURL});
  try {
    await enter(owner,'rui','/customer'+path);
    await expect(owner.locator('.pill').filter({hasText:/^rejeitado$/i})).toBeVisible();
    await expect(owner.getByText(reason,{exact:true})).toBeVisible();
  } finally { await owner.close(); }
});

for (const [id,role,path,action] of [
  ['05.2','rui','/customer/requests/142','Responder'],
  ['27.3','ines','/dev/features/F-133','Enviar']
]) {
  test('TC-'+id+' Comentário vazio ou só com espaços', async ({page}) => {
    await enter(page,role,path);
    for (const value of ['','   ']) {
      await page.locator('textarea').fill(value);
      await button(page,action).click();
      await expect(page.getByText(/comentário.*obrigatório/i)).toBeVisible();
    }
  });
}

test('TC-14.4 Indisponibilidade da IA preserva a prioridade final', async ({page}) => {
  await enter(page,'marta','/po/requests/142');
  await button(page,'Prioridade').click();
  const priority = page.getByRole('spinbutton').last();
  const original = await priority.inputValue();
  await page.route('**/ai-priority',route => route.fulfill({status:503,body:'{}'}));
  await button(page,'Atualizar sugestão IA').click();
  await expect(page.getByText(/sugestão.*(indisponível|não.*disponível)/i)).toBeVisible();
  await page.reload();
  await button(page,'Prioridade').click();
  await expect(priority).toHaveValue(original);
});

test('TC-32.1 Exportação entrega um ficheiro PDF', async ({page}) => {
  await enter(page,'paulo','/pm/roadmap');
  await expect(page.locator('.roadmap-col').first()).toBeVisible();
  await button(page,'Exportar PDF').click();
  const [file] = await Promise.all([
    page.waitForEvent('download',{timeout:5000}),
    page.locator('.modal').getByRole('button',{name:'Exportar PDF'}).click()
  ]);
  const bytes = await require('node:fs/promises').readFile(await file.path());
  expect(bytes.subarray(0,5).toString()).toBe('%PDF-');
});

test('TC-04.2 Pedido privado de outro cliente', async ({page}) => {
  await enter(page,'ana','/customer/requests/160');
  await expect(page.getByText(/sem permissão|não tem permissão|acesso negado/i)).toBeVisible();
  await expect(page.getByText('Exportar custos por departamento')).toHaveCount(0);
});

test('TC-11.2 Comparação exige dois pedidos distintos', async ({page}) => {
  await enter(page,'marta','/po/merge');
  const selects = page.locator('.field select');
  await selects.first().selectOption('142');
  for (const second of ['','142']) {
    await selects.last().selectOption(second);
    await expect(button(page,'Fundir pedidos')).toBeDisabled();
    await expect(page.getByText(/dois pedidos distintos/i)).toBeVisible();
  }
});

test('TC-14.1 Sugestão fundamentada preserva a decisão do PO', async ({page}) => {
  await enter(page,'marta','/po/requests/142');
  await button(page,'Prioridade').click();
  const priority = page.getByRole('spinbutton').last();
  const before = await priority.inputValue();
  const refresh = button(page,'Atualizar sugestão IA');
  await refresh.click();
  await expect(page.getByText('Sugestão atualizada')).toBeVisible();
  const card = page.locator('.card').filter({has:refresh});
  await expect(card.locator('p').first()).toHaveText(/\d/);
  await expect(card.locator('p.muted')).toHaveText(/\S+/);
  await expect(priority).toHaveValue(before);
});

test('TC-13.3 Estimativa vazia, zero ou negativa', async ({page}) => {
  await enter(page,'ines','/dev/features/F-142');
  const effort = page.getByRole('spinbutton');
  const original = await effort.inputValue();
  for (const value of ['','0','-3']) {
    await effort.fill(value);
    await button(page,'Guardar').click();
    await expect(page.getByText(/esforço.*positivo|estimativa.*positiv/i)).toBeVisible();
    await page.reload();
    await expect(effort).toHaveValue(original);
  }
});

test('TC-20.3 Marco fora da release', async ({page}) => {
  await enter(page,'paulo','/pm/releases');
  await button(page,'Novo marco').click();
  const name = 'Marco fora do período ' + randomUUID();
  await page.locator('.modal input').first().fill(name);
  await page.locator('input[type=date]').fill('2027-04-15');
  await button(page,'Guardar').click();
  await expect(page.getByText(/data.*período.*release/i)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button',{name:'Novo marco'})).toBeVisible();
  await expect(page.getByText(name,{exact:true})).toHaveCount(0);
});

test('TC-23.2 Rascunho de pedido pendente', async ({page}) => {
  await enter(page,'marta','/po/requests/151');
  await button(page,'User story').click();
  await button(page,'Gerar rascunho').click();
  await expect(page.getByText(/pedido.*admitido para análise/i)).toBeVisible();
  await expect(page.getByText('Rascunho gerado')).toHaveCount(0);
});

test('TC-24.2 Critério vazio', async ({page}) => {
  await enter(page,'marta','/po/requests/142');
  await button(page,'User story').click();
  const fields = page.locator('.card .field input');
  const original = await fields.count();
  await button(page,'+ CA').click();
  await expect(fields).toHaveCount(original+1);
  await button(page,'Aprovar user story').click();
  await expect(page.getByText(/critério.*obrigatório/i)).toBeVisible();
  await page.reload();
  await button(page,'User story').click();
  await expect(fields).toHaveCount(original);
});

test('TC-33.3 Decisão sem justificação', async ({page}) => {
  await enter(page,'marta','/po/requests/151');
  await button(page,'Rejeitar').click();
  await page.locator('.modal').getByRole('button',{name:'Rejeitar'}).click();
  await expect(page.getByText(/justificação.*obrigatória/i)).toBeVisible();
  await page.reload();
  await expect(page.locator('.pill').filter({hasText:/pendente de análise/i})).toBeVisible();
});

test('TC-28.1 Quadro, funcionalidades e discussões da equipa', async ({page}) => {
  await enter(page,'ines','/dev/workspace');
  await expect(page.locator('.kanban-card').first()).toBeVisible();
  await button(page,'Funcionalidades').click();
  await page.locator('tbody a').filter({hasText:'F-142'}).click();
  await expect(page.getByRole('heading',{name:'Discussões'})).toBeVisible();
  await expect(page.getByText(/@Marta o centro de custo inclui subcentros/)).toBeVisible();
});

test('TC-27.1 Menção publicada e notificação recebida', async ({page,browser}) => {
  await enter(page,'ines','/dev/features/F-142');
  const message = '@Marta Ferreira o limite de exportação é por mês? ' + randomUUID();
  await page.locator('textarea').fill(message);
  await button(page,'Enviar').click();
  await expect(page.getByText(message,{exact:true})).toBeVisible();
  const po = await browser.newPage({baseURL:test.info().project.use.baseURL});
  try {
    await enter(po,'marta','/po/notifications');
    await expect(po.locator('a.card').filter({hasText:message})).toBeVisible();
  } finally { await po.close(); }
});

test('TC-11.3 Comparar pedidos distintos conserva ambos', async ({page}) => {
  await enter(page,'marta','/po/requests/142');
  async function snapshot(id) {
    await page.goto('/po/requests/'+id);
    await expect(page.locator('h1.page-title')).toContainText('#'+id);
    return page.locator('.grid-2 > .card').first().innerText();
  }
  const ids = ['142','151'];
  const before = [];
  for (const id of ids) before.push(await snapshot(id));
  await page.goto('/po/merge');
  for (const [i,id] of ids.entries()) await page.locator('.field select').nth(i).selectOption(id);
  await expect(page.locator('.card strong')).toHaveText(['#142','#151']);
  for (const [i,id] of ids.entries()) expect(await snapshot(id)).toBe(before[i]);
});

test('TC-17.1 Estado da funcionalidade visível ao Product Owner', async ({page,browser}) => {
  await enter(page,'ines','/dev/features/F-142');
  await page.locator('.field select').selectOption('in_development');
  await expect(page.getByText('Estado atualizado')).toBeVisible();
  const po = await browser.newPage({baseURL:test.info().project.use.baseURL});
  try {
    await enter(po,'marta','/po/backlog');
    await expect(po.locator('tr, .kanban-card').filter({hasText:'F-142'}).first()).toContainText('in_development');
  } finally { await po.close(); }
});

test('TC-11.1 Comparação apresenta problema e benefício de ambos', async ({page}) => {
  await enter(page,'marta','/po/merge');
  const selects = page.locator('.field select');
  await selects.first().selectOption('142');
  await selects.last().selectOption('160');
  const differences = page.locator('.card').filter({has:page.getByRole('heading',{name:'Diferenças'})});
  for (const text of ['Exportar os relatórios separados','Exportar custos agregados']) {
    await expect(differences).toContainText(text);
  }
});

test('TC-23.1 Rascunho associado ao pedido admitido', async ({page}) => {
  await enter(page,'marta','/po/requests/142');
  await button(page,'User story').click();
  await button(page,'Gerar rascunho').click();
  await expect(page.getByText('Rascunho gerado')).toBeVisible();
  await page.reload();
  await button(page,'User story').click();
  const fields = page.locator('.field input');
  await expect(fields.nth(0)).toHaveValue(/\S/);
  await expect(fields.nth(1)).toHaveValue(/export/i);
  await expect(fields.nth(2)).toHaveValue(/\S/);
});

test('TC-23.3 Indisponibilidade da geração de user story', async ({page}) => {
  await enter(page,'marta','/po/requests/142');
  await button(page,'User story').click();
  await page.route('**/142/user-story',r => r.fulfill({status:503,body:'{}'}));
  await button(page,'Gerar rascunho').click();
  await expect(page.getByText(/geraç[ãa]o.*(indisponível|não.*disponível)/i)).toBeVisible();
});

test('TC-21.1 Linha temporal mostra funcionalidades, releases e marcos', async ({page}) => {
  await enter(page,'paulo','/pm/releases');
  const release = page.locator('.grid-2 h3').first();
  const version = (await release.innerText()).split(' · ')[0];
  await page.goto('/pm/roadmap');
  const timeline = page.locator('.roadmap-board');
  await expect(timeline.locator('.kanban-card').first()).toBeVisible();
  await expect(timeline).toContainText(version);
  await expect(timeline).toContainText('Demonstração ao cliente');
  await expect(timeline).toContainText(/\d+%/);
});

test('TC-14.2 Prioridade definida pelo Product Owner prevalece', async ({page}) => {
  await enter(page,'marta','/po/requests/142');
  await button(page,'Prioridade').click();
  const priority = page.getByRole('spinbutton').last();
  await priority.fill('2');
  await button(page,'Guardar').click();
  await expect(page.getByText('Prioridade guardada')).toBeVisible();
  await page.reload();
  await button(page,'Prioridade').click();
  await expect(priority).toHaveValue('2');
});

test('TC-12.2 Avaliação exige valor de negócio', async ({page}) => {
  await enter(page,'marta','/po/requests/151');
  await button(page,'Prioridade').click();
  const select = page.locator('.field select');
  await select.selectOption('',{timeout:3000});
  await button(page,'Guardar').click();
  await expect(page.getByText(/valor.*negócio.*obrigatório/i)).toBeVisible();
});

test('TC-20.2 Marco sem nome, sem data e sem ambos', async ({page}) => {
  await enter(page,'paulo','/pm/releases');
  await button(page,'Novo marco').click();
  for (const [name,date] of [['','2027-03-15'],['Fim dos testes',''],['','']]) {
    const modal = page.locator('.modal');
    await modal.locator('input').first().fill(name);
    await modal.locator('input[type=date]').fill(date);
    await button(modal,'Guardar').click();
    for (const [missing,message] of [[!name,/nome.*obrigatório|descrição.*obrigatória/i],[!date,/data.*obrigatória/i]]) {
      if (missing) await expect(page.getByText(message)).toBeVisible();
    }
  }
});

test('TC-24.1 Critério associado à história e visível à programadora', async ({page,browser}) => {
  await enter(page,'marta','/po/requests/142');
  await button(page,'User story').click();
  const criterion = 'Dado um centro de custo, quando exporto, então obtenho um ficheiro separado. '+randomUUID();
  await button(page,'+ CA').click();
  await page.locator('.card .field input').last().fill(criterion);
  await button(page,'Aprovar user story').click();
  await expect(page.getByText('User story aprovada')).toBeVisible();
  const dev = await browser.newPage({baseURL:test.info().project.use.baseURL});
  try {
    await enter(dev,'ines','/dev/features/F-142');
    const story = dev.getByRole('link',{name:/user story/i});
    if (await story.count()) await story.click();
    await expect(dev.getByText(criterion,{exact:true})).toBeVisible();
  } finally { await dev.close(); }
});

async function freshRequest(page) {
  await enter(page,'rui','/customer/new');
  const title = 'Pedido de teste '+randomUUID();
  await fillRequest(page,title,'Exportar o relatório mensal','Poupar tempo');
  await submit(page);
  await page.getByRole('row').filter({hasText:title}).click();
  await expect(page.locator('h1.page-title')).toContainText(title);
  return {title,number:new URL(page.url()).pathname.split('/').pop()};
}

test('TC-07.2 Categoria obrigatória', async ({page,browser}) => {
  const request = await freshRequest(page);
  const po = await browser.newPage({baseURL:test.info().project.use.baseURL});
  try {
    await enter(po,'marta','/po/requests/'+request.number);
    await expect(po.locator('.field select').first()).toHaveValue('');
    await button(po,'Guardar').click();
    await expect(po.getByText(/categoria.*obrigatória|selecione.*categoria/i)).toBeVisible();
  } finally { await po.close(); }
});

for (const id of ['31.1','31.2']) {
  test('TC-'+id+' Visibilidade privada entre clientes', async ({page,browser}) => {
    const {title,number} = await freshRequest(page);
    const po = await browser.newPage({baseURL:test.info().project.use.baseURL});
    const ana = await browser.newPage({baseURL:test.info().project.use.baseURL});
    try {
      await enter(po,'marta','/po/requests/'+number);
      await po.locator('select').filter({has:po.locator('option[value=private]')}).selectOption('private');
      await button(po,'Guardar').click();
      await expect(po.getByText('Descrição guardada')).toBeVisible();
      if (id==='31.2') {
        await enter(ana,'ana','/customer/requests/'+number);
        await expect(ana.getByText(/sem permissão|acesso negado|não tem permissão/i)).toBeVisible();
        await expect(ana.getByText(title)).toHaveCount(0);
      } else {
        await enter(ana,'ana','/customer/search');
        await search(ana,title);
        await expect(ana.locator('.search-result')).toHaveCount(0);
        await page.reload();
        await expect(page.locator('h1')).toContainText(title);
        await expect(page.getByText('Privado',{exact:true})).toBeVisible();
        await po.reload();
        await expect(po.locator('h1')).toContainText(title);
      }
    } finally { await po.close(); await ana.close(); }
  });
}

test('TC-14.3 Pedido sem avaliação de impacto', async ({page,browser}) => {
  const {number} = await freshRequest(page);
  const po = await browser.newPage({baseURL:test.info().project.use.baseURL});
  try {
    await enter(po,'marta','/po/requests/'+number);
    await button(po,'Prioridade').click();
    await button(po,'Atualizar sugestão IA').click();
    await expect(po.getByText(/dados insuficientes/i)).toBeVisible();
  } finally { await po.close(); }
});

// Os cenários de período partilham a mesma pré-condição funcional.
// Se o ecrã não permite escolher datas, o CSV identifica o caso como bloqueado.
for (const [id,path,start,end,expected] of [
  ['21.2','roadmap','2040-01-01','2040-02-01',/não existe planeamento|sem planeamento/i],
  ['29.2','metrics','2026-11-30','2026-11-01',/período.*inválido/i],
  ['29.3','metrics','2000-01-01','2000-01-31',/não existem dados|sem dados/i],
  ['32.2','export','2026-11-30','2026-11-01',/período.*inválido/i],
  ['32.3','export','2040-01-01','2040-01-31',/não existe planeamento|sem planeamento/i]
]) {
  test('TC-'+id+' Seleção do período '+start+' a '+end, async ({page}) => {
    await enter(page,'paulo','/pm/'+(path==='export'?'roadmap':path));
    await expect(page.locator('h1.page-title')).toBeVisible();
    if (path==='export') await button(page,'Exportar PDF').click();
    const screen = path==='export'?page.locator('.modal'):page;
    const dates = screen.locator('input[type=date]');
    await expect(dates).toHaveCount(2);
    let downloaded = false;
    page.on('download',()=>{downloaded=true;});
    await dates.first().fill(start);
    await dates.nth(1).fill(end);
    const apply = screen.getByRole('button',{name:path==='export'?/exportar pdf/i:/aplicar|filtrar|consultar/i});
    if (await apply.count()) await apply.click();
    await expect(screen.getByText(expected)).toBeVisible();
    expect(downloaded).toBe(false);
  });
}

test('TC-06.3 Ligação para o pedido requer autenticação', async ({page}) => {
  // A origem por email depende do TC-06.1. Aqui verifica-se apenas o destino.
  await page.goto('/customer/requests/142');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('#password')).toBeVisible();
  await expect(page.getByText('Exportar relatórios por centro de custo')).toHaveCount(0);
  await page.locator('#email').fill(users.rui);
  await page.locator('#password').fill('demo123');
  await submit(page);
  await expect(page).toHaveURL(/customer\/requests\/142$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('#142');
});

test('TC-13.2 Estimativa de funcionalidade com pedido pendente', async ({page}) => {
  await enter(page,'ines','/dev/features/F-151');
  const points = page.getByRole('spinbutton');
  const original = await points.inputValue();
  await points.fill('5');
  await button(page,'Guardar').click();
  await expect(page.getByText(/pedido.*admitido para análise/i)).toBeVisible();
  await page.reload();
  await expect(points).toHaveValue(original);
});

async function apiSession(request, role) {
  const login = await request.post('/api/auth/login', {
    data: { email: users[role] ?? role, password: 'demo123' },
  });
  expect(login.ok()).toBe(true);
  const { token } = await login.json();
  return (method, path, data) => request.fetch('/api' + path, {
    method,
    headers: { Authorization: 'Bearer ' + token },
    ...(data === undefined ? {} : { data }),
  });
}

async function newRequest(api, title = 'Pedido de teste ' + randomUUID()) {
  const response = await api('POST', '/requests', {
    title,
    need: 'Exportar o relatório mensal',
    benefit: 'Poupar tempo',
  });
  expect(response.status()).toBe(201);
  return response.json();
}

async function notificationEmail(request, privateRequest = false) {
  const mailpitUrl = process.env.ERPRMS_TEST_MAILPIT_URL;
  expect(mailpitUrl, 'Executar com npm run test:acceptance para iniciar o Mailpit').toBeTruthy();
  const customer = await apiSession(request, 'rui');
  const po = await apiSession(request, 'marta');
  const { number } = await newRequest(customer);
  const reason = 'Decisão de teste ' + randomUUID();
  const changed = await po('PATCH', '/requests/' + number, {
    status: 'rejected',
    visibility: privateRequest ? 'private' : 'public',
    rejection_reason: reason,
  });
  expect(changed.ok()).toBe(true);

  let messageId;
  await expect.poll(async () => {
    const result = await request.get(mailpitUrl + '/api/v1/search', {
      params: { query: 'subject:"Pedido #' + number + ' rejeitado"' },
    });
    if (!result.ok()) return undefined;
    const { messages } = await result.json();
    messageId = messages?.find((message) =>
      message.Subject === 'Pedido #' + number + ' rejeitado' &&
      message.To?.some(({ Address }) => Address === users.rui),
    )?.ID;
    return messageId;
  }, { timeout: 20000 }).toBeTruthy();

  const message = await request.get(mailpitUrl + '/api/v1/message/' + messageId);
  expect(message.ok()).toBe(true);
  const { Text } = await message.json();
  expect(Text).toContain(reason);
  const target = new URL(Text.match(/https?:\/\/[^\s]+/)?.[0]);
  expect(target.pathname).toBe('/customer/requests/' + number);
  return { target: target.pathname + target.search + target.hash, reason };
}

test('TC-06.1 Mailpit recebe a alteração de estado e ligação para o pedido', async ({ request }) => {
  await notificationEmail(request);
});

test('TC-06.2 Ligação do email mostra a alteração ao cliente autenticado', async ({ page, request }) => {
  const { target, reason } = await notificationEmail(request);
  await enter(page, 'rui', target);
  await expect(page.getByText(reason, { exact: true })).toBeVisible();
  await expect(page.locator('.pill').filter({ hasText: /^rejeitado$/i })).toBeVisible();
});

test('TC-06.4 Ligação do email de pedido privado recusa outro cliente', async ({ page, request }) => {
  const { target, reason } = await notificationEmail(request, true);
  await enter(page, 'ana', target);
  await expect(page.getByRole('alert')).toContainText('Não tem permissão');
  await expect(page.getByText(reason, { exact: true })).toHaveCount(0);
});

for (const variant of [
  { id: '09.1', name: 'Editar e consultar o histórico', submit: true, text: 'Nova descrição validada' },
  { id: '09.2', name: 'Impedir descrição vazia', submit: true, text: ' ' },
  { id: '09.3', name: 'Cancelar a edição sem alterar o histórico', submit: false, text: 'Descrição cancelada' },
]) {
  test('TC-' + variant.id + ' ' + variant.name, async ({ page, request }) => {
    const po = await apiSession(request, 'marta');
    const customer = await apiSession(request, 'rui');
    const original = await newRequest(customer);
    const path = '/requests/' + original.number;
    const before = await (await po('GET', path)).json();
    await enter(page, 'marta', '/po' + path);
    await button(page, 'Editar descrição').click();
    await page.getByLabel('Necessidade', { exact: true }).fill(variant.text);
    if (variant.submit) await button(page, 'Guardar descrição').click();
    else await button(page, 'Cancelar').click();
    if (variant.id === '09.2') {
      await expect(page.getByText(/descrição.*obrigatória/i)).toBeVisible();
    } else {
      await expect(button(page, 'Editar descrição')).toBeVisible();
    }
    const after = await (await po('GET', path)).json();
    if (variant.id === '09.1') {
      expect(after.need).toBe(variant.text);
      expect(after.history).toEqual(expect.arrayContaining([
        expect.objectContaining({
          previous_value: before.need, new_value: variant.text,
          actor_name: 'Marta Ferreira', created_at: expect.any(String),
        }),
      ]));
      await button(page, 'Histórico').click();
      await expect(page.getByText('Novo: ' + variant.text, { exact: true })).toBeVisible();
    } else {
      expect(after.need).toBe(before.need);
      expect(after.history).toEqual(before.history);
    }
  });
}

test('TC-16.1 Sprint sem equipa aparece na listagem e permite incluir e remover uma funcionalidade', async ({ page, request }) => {
  const po = await apiSession(request, 'marta');
  const created = await po('POST', '/sprints', {
    start_date: '2034-01-02', end_date: '2034-01-16', capacity: 100,
  });
  expect(created.status()).toBe(201);
  const sprint = await created.json();
  expect(sprint.team_id).toBeNull();
  const path = '/sprints/' + sprint.id + '/features/F-142';
  const original = await (await po('GET', '/features/F-142')).json();
  await enter(page, 'marta', '/po/backlog');
  const feature = page.getByRole('row').filter({ hasText: 'F-142' });
  await expect(feature.getByRole('option', { name: new RegExp('Sprint ' + sprint.number + ' ·') })).toHaveCount(1);
  try {
    expect((await po('POST', path)).ok()).toBe(true);
    await page.reload();
    await expect(feature.locator('select').last()).toHaveValue(String(sprint.id));
    expect((await po('DELETE', path)).ok()).toBe(true);
    const updated = await (await po('GET', '/features/F-142')).json();
    expect(updated.sprint_id).toBeNull();
  } finally {
    if (original.sprint_id) {
      expect((await po('POST', '/sprints/' + original.sprint_id + '/features/F-142')).ok()).toBe(true);
    }
  }
});

const knownPrUrl = 'https://github.com/Francisco-Branco-2/Feature-Request-Product-Roadmap-Management-System/pull/1';
const prLinksPath = '/features/F-142/pull-requests';

async function associatePullRequest(api) {
  const feature = await (await api('GET', '/features/F-142')).json();
  expect(feature.user_story?.id).toBeTruthy();
  return api('POST', prLinksPath, { reference: knownPrUrl, user_story_id: feature.user_story.id });
}

test('TC-25.1 Pull request existente fica visível na história', async ({ page, request }) => {
  const developer = await apiSession(request, 'ines');
  const created = await associatePullRequest(developer);
  expect(created.status()).toBe(201);
  const saved = await created.json();
  try {
    await enter(page, 'ines', '/dev/features/F-142');
    await expect(page.locator('a[href="' + knownPrUrl + '"]')).toBeVisible();
    expect(saved.user_story_id).toBeTruthy();
  } finally {
    expect((await developer('DELETE', prLinksPath + '/' + saved.id)).ok()).toBe(true);
  }
});

test('TC-25.2 Referência vazia ou inexistente é rejeitada', async ({ page, request }) => {
  const developer = await apiSession(request, 'ines');
  const before = await (await developer('GET', prLinksPath)).json();
  await enter(page, 'ines', '/dev/features/F-142');
  await button(page, 'Associar').click();
  await expect(page.getByText(/indique uma referência válida/i)).toBeVisible();
  await page.getByLabel('Referência do pull request').fill(knownPrUrl + '999999999');
  await button(page, 'Associar').click();
  await expect(page.getByText(/pull request não foi encontrado/i)).toBeVisible();
  const after = await (await developer('GET', prLinksPath)).json();
  expect(after).toEqual(before);
});

test('TC-25.3 Associação repetida é recusada e deixa só uma ligação', async ({ request }) => {
  const developer = await apiSession(request, 'ines');
  const created = await associatePullRequest(developer);
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  try {
    const duplicate = await associatePullRequest(developer);
    expect(duplicate.status()).toBe(409);
    const links = await (await developer('GET', prLinksPath)).json();
    expect(links.filter((link) => link.url === knownPrUrl)).toHaveLength(1);
  } finally {
    expect((await developer('DELETE', prLinksPath + '/' + id)).ok()).toBe(true);
  }
});

test('TC-08.1 Etiqueta persiste no pedido e permite filtrar a listagem', async ({ request }) => {
  const po = await apiSession(request, 'marta');
  const customer = await apiSession(request, 'rui');
  const { number } = await newRequest(customer);
  const created = await po('POST', '/tags', { name: 'Etiqueta ' + randomUUID() });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  expect((await po('POST', '/requests/' + number + '/tags', { tag_id: id })).status()).toBe(201);
  const filtered = await (await po('GET', '/requests?tag_id=' + id)).json();
  expect(filtered.map((item) => item.number)).toEqual([number]);
  expect((await po('DELETE', '/requests/' + number + '/tags/' + id)).ok()).toBe(true);
  expect(await (await po('GET', '/requests?tag_id=' + id)).json()).toEqual([]);
});

test('TC-08.2 Repetir etiqueta não cria uma segunda associação', async ({ request }) => {
  const po = await apiSession(request, 'marta');
  const details = await (await po('GET', '/requests/142')).json();
  const id = details.tags[0].id;
  expect((await po('POST', '/requests/142/tags', { tag_id: id })).status()).toBe(409);
  expect((await (await po('GET', '/requests/142')).json()).tags.filter((tag) => tag.id === id)).toHaveLength(1);
});

test('TC-08.3 Etiqueta vazia apresenta mensagem e não é criada', async ({ page, request }) => {
  const po = await apiSession(request, 'marta');
  const before = await (await po('GET', '/tags')).json();
  await enter(page, 'marta', '/po/requests/142');
  await button(page, 'Criar e associar').click();
  await expect(page.getByText(/nome da etiqueta é obrigatório/i)).toBeVisible();
  expect(await (await po('GET', '/tags')).json()).toEqual(before);
});

async function admittedFeature(request, estimate) {
  const po = await apiSession(request, 'marta');
  const customer = await apiSession(request, 'rui');
  const { number } = await newRequest(customer);
  expect((await po('PATCH', '/requests/' + number, {
    status: 'admitted', rejection_reason: 'Tem interesse para o produto',
  })).ok()).toBe(true);
  const code = 'F-' + number;
  if (estimate !== undefined) {
    expect((await po('PATCH', '/features/' + code, { estimate_points: estimate })).ok()).toBe(true);
  }
  return { po, code };
}

for (const scenario of [
  { id: '16.2', name: 'Sprint rejeita funcionalidade sem estimativa', estimate: undefined, expected: 400 },
  { id: '16.3', name: 'Sprint rejeita esforço acima da capacidade', estimate: 5, expected: 409 },
]) {
  test('TC-' + scenario.id + ' ' + scenario.name, async ({ request }) => {
    const { po, code } = await admittedFeature(request, scenario.estimate);
    const created = await po('POST', '/sprints', { start_date: '2034-05-01', end_date: '2034-05-14', capacity: 1 });
    expect(created.status()).toBe(201);
    const sprint = await created.json();
    const response = await po('POST', '/sprints/' + sprint.id + '/features/' + code);
    expect(response.status()).toBe(scenario.expected);
    expect((await response.json()).error).toMatch(scenario.expected === 400 ? /estimate/i : /capacity/i);
    expect((await (await po('GET', '/features/' + code)).json()).sprint_id).toBeNull();
  });
}

test('TC-17.2 Programadora da equipa sem atribuição não pode alterar o estado', async ({ page, request }) => {
  const developer = await apiSession(request, 'sofia');
  await enter(page, 'sofia', '/dev/features/F-142');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('F-142');
  await expect(page.getByRole('combobox', { name: 'Estado', exact: true })).toHaveCount(0);
  expect((await developer('PATCH', '/features/F-142', { status: 'done' })).status()).toBe(403);
});

for (const scenario of [
  { id: '18.1', name: 'Equipa autorizada recebe a funcionalidade', estimate: 2, expected: 200 },
  { id: '18.2', name: 'Equipa sem capacidade recusa a funcionalidade', estimate: 99, expected: 409 },
  { id: '18.3', name: 'Equipa recusa a funcionalidade sem estimativa', estimate: undefined, expected: 400 },
]) {
  test('TC-' + scenario.id + ' ' + scenario.name, async ({ request }) => {
    const pm = await apiSession(request, 'paulo');
    const { code } = await admittedFeature(request, scenario.estimate);
    const teams = await (await pm('GET', '/teams')).json();
    const team = teams.find((item) => item.capacity != null && item.capacity - item.used >= 2);
    expect(team).toBeTruthy();
    const response = await pm('PATCH', '/features/' + code, { team_id: team.id });
    expect(response.status()).toBe(scenario.expected);
    if (scenario.expected !== 200) {
      expect((await response.json()).error).toMatch(scenario.expected === 400 ? /estimate/i : /capacity/i);
    }
    const saved = await (await pm('GET', '/features/' + code)).json();
    expect(saved.team_id).toBe(scenario.expected === 200 ? team.id : null);
  });
}

for (const scenario of [
  { id: '19.1', name: 'Release recebe funcionalidade e atualiza o roadmap', estimate: 2, expected: 200 },
  { id: '19.2', name: 'Release recusa funcionalidade sem estimativa', estimate: undefined, expected: 400 },
  { id: '19.3', name: 'Release recusa esforço acima da capacidade', estimate: 5, expected: 409 },
]) {
  test('TC-' + scenario.id + ' ' + scenario.name, async ({ request }) => {
    const pm = await apiSession(request, 'paulo');
    const { code } = await admittedFeature(request, scenario.estimate);
    const created = await pm('POST', '/releases', {
      name: 'Release teste ' + randomUUID(), start_date: '2035-02-01', end_date: '2035-02-28',
      capacity: scenario.expected === 200 ? 10 : 1,
    });
    expect(created.status()).toBe(201);
    const release = await created.json();
    const response = await pm('POST', '/releases/' + release.id + '/features/' + code);
    expect(response.status()).toBe(scenario.expected);
    if (scenario.expected !== 200) {
      expect((await response.json()).error).toMatch(scenario.expected === 400 ? /estimate/i : /capacity/i);
    }
    const plan = await (await pm('GET', '/roadmap?from=2035-02-01&to=2035-02-28')).json();
    expect(plan.items.some((feature) => feature.code === code)).toBe(scenario.expected === 200);
  });
}

test('TC-22.1 Dependência persiste até ser removida', async ({ request }) => {
  const dev = await apiSession(request, 'ines');
  const path = '/features/F-142/dependencies';
  expect((await dev('POST', path, { dependency_code: 'F-133' })).status()).toBe(201);
  try {
    expect((await (await dev('GET', path)).json()).some((item) => item.code === 'F-133')).toBe(true);
  } finally {
    expect((await dev('DELETE', path + '/F-133')).ok()).toBe(true);
  }
});

test('TC-22.2 Ciclos diretos e indiretos não criam dependências', async ({ request }) => {
  const dev = await apiSession(request, 'ines');
  const path = '/features/F-142/dependencies';
  expect((await dev('POST', path, { dependency_code: 'F-151' })).status()).toBe(409);
  expect((await dev('POST', path, { dependency_code: 'F-133' })).status()).toBe(201);
  try {
    const rejected = await dev('POST', '/features/F-133/dependencies', { dependency_code: 'F-151' });
    expect(rejected.status()).toBe(409);
    expect((await (await dev('GET', '/features/F-133/dependencies')).json()).some((item) => item.code === 'F-151')).toBe(false);
  } finally {
    expect((await dev('DELETE', path + '/F-133')).ok()).toBe(true);
  }
});

test('TC-22.3 Funcionalidade não pode depender de si própria', async ({ request }) => {
  const dev = await apiSession(request, 'ines');
  const path = '/features/F-142/dependencies';
  expect((await dev('POST', path, { dependency_code: 'F-142' })).status()).toBe(400);
  expect((await (await dev('GET', path)).json()).some((item) => item.code === 'F-142')).toBe(false);
});

test('TC-26.1 Histórico mostra conteúdo, autoria e data à programadora', async ({page, request}) => {
  const dev = await apiSession(request, 'ines');
  const history = await (await dev('GET', '/features/F-142/history')).json();
  const entry = history.find((item) => item.changed_content);
  expect(entry).toEqual(expect.objectContaining({ author_name: expect.any(String), created_at: expect.any(String) }));
  await enter(page, 'ines', '/dev/features/F-142');
  const panel = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Histórico de alterações' }) });
  await expect(panel.getByText(entry.author_name, { exact: true }).first()).toBeVisible();
  await expect(panel.getByText(entry.changed_content, { exact: false }).first()).toBeVisible();
  await expect(panel.locator('time').first()).toHaveAttribute('datetime', /[0-9]{4}-[0-9]{2}-[0-9]{2}/);
});

test('TC-26.2 Funcionalidade sem alterações mostra mensagem', async ({ page, request }) => {
  const dev = await apiSession(request, 'ines');
  expect(await (await dev('GET', '/features/F-190/history')).json()).toEqual([]);
  await enter(page, 'ines', '/dev/features/F-190');
  await expect(page.getByText('Esta funcionalidade ainda não tem alterações registadas.')).toBeVisible();
});

test('TC-27.2 Menção sem acesso mostra aviso e não cria notificação', async ({ page, request }) => {
  const customer = await apiSession(request, 'ana');
  const before = await (await customer('GET', '/notifications')).json();
  const message = '@Ana Silva verificação ' + randomUUID();
  await enter(page, 'ines', '/dev/features/F-142');
  await page.locator('textarea').fill(message);
  await button(page, 'Enviar').click();
  await expect(page.getByText(/não é possível mencionar/i)).toBeVisible();
  const after = await (await customer('GET', '/notifications')).json();
  expect(after).toEqual(before);
});

test('TC-28.2 Equipa fora da lista do utilizador é recusada', async ({ page, request }) => {
  const pm = await apiSession(request, 'paulo');
  const dev = await apiSession(request, 'ines');
  const teams = await (await pm('GET', '/teams')).json();
  const other = teams.find((team) => team.name === 'Equipa Faturação');
  expect((await dev('GET', '/team?team_id=' + other.id)).status()).toBe(403);
  await enter(page, 'ines', '/dev/workspace?team_id=' + other.id);
  await expect(page.getByRole('alert')).toContainText('Não tem permissão');
});

test('TC-29.1 O dashboard apresenta métricas do intervalo com atividade', async ({ page, request }) => {
  const pm = await apiSession(request, 'paulo');
  const from = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const expected = await (await pm('GET', '/metrics?from=' + from + '&to=' + to)).json();
  expect(expected.submitted).toBeGreaterThan(0);
  await enter(page, 'paulo', '/pm/metrics');
  const dates = page.locator('input[type=date]');
  await dates.first().fill(from);
  await dates.last().fill(to);
  const filtered = page.waitForResponse((response) =>
    new URL(response.url()).searchParams.get('from') === from &&
    new URL(response.url()).pathname === '/api/metrics' && response.ok(),
  );
  await button(page, 'Aplicar período').click();
  await filtered;
  const values = page.locator('.metric .value');
  await expect(values.nth(0)).toHaveText(String(expected.submitted));
  await expect(values.nth(1)).toHaveText(String(expected.admitted));
  await expect(values.nth(2)).toHaveText(String(expected.rejected));
  await expect(values.nth(6)).toHaveText(expected.roadmapProgress + '%');
});

async function prepareMerge(page, first, second) {
  await enter(page, 'marta', '/po/merge');
  await page.locator('select').nth(0).selectOption(String(first));
  await page.locator('select').nth(1).selectOption(String(second));
  await button(page, 'Fundir pedidos').click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test('TC-30.1 Fusão deduplica votos e preserva a restrição do comentário de origem', async ({ page, request }) => {
  const po = await apiSession(request, 'marta');
  const rui = await apiSession(request, 'rui');
  const ana = await apiSession(request, 'ana');
  const a = await newRequest(rui);
  const b = await newRequest(rui);
  const voters = await Promise.all(['cliente2@demo.pt','cliente3@demo.pt','cliente4@demo.pt','cliente5@demo.pt','cliente6@demo.pt'].map((email) => apiSession(request, email)));
  for (const voter of [rui, ana, ...voters.slice(0, 3)]) {
    expect((await voter('POST', '/requests/' + a.number + '/vote')).ok()).toBe(true);
  }
  for (const voter of [rui, ...voters.slice(3)]) {
    expect((await voter('POST', '/requests/' + b.number + '/vote')).ok()).toBe(true);
  }
  expect((await po('PATCH', '/requests/' + b.number, { visibility: 'private' })).ok()).toBe(true);
  const editedNeed = 'Necessidade privada revista ' + randomUUID();
  expect((await po('PATCH', '/requests/' + b.number + '/description', { need: editedNeed })).ok()).toBe(true);
  const comment = 'Nota privada de fusão ' + randomUUID();
  expect((await po('POST', '/requests/' + b.number + '/comments', { body: comment, kind: 'clarification' })).ok()).toBe(true);
  await prepareMerge(page, a.number, b.number);
  await button(page, 'Confirmar fusão').click();
  await expect(page.getByText('Pedidos fundidos')).toBeVisible();
  const primary = await (await rui('GET', '/requests/' + a.number)).json();
  const other = await (await ana('GET', '/requests/' + a.number)).json();
  const secondary = await (await po('GET', '/requests/' + b.number)).json();
  expect(primary.visibility).toBe('public');
  expect(primary.votes).toBe(7);
  expect(primary.comments.some((entry) => entry.body === comment)).toBe(true);
  expect(primary.history.some((entry) => entry.new_value === editedNeed)).toBe(true);
  expect(other.comments.some((entry) => entry.body === comment)).toBe(false);
  expect(other.history.some((entry) => entry.new_value === editedNeed)).toBe(false);
  expect(secondary.merged_into_id).toBe(a.number);
});

test('TC-30.3 Cancelar a fusão deixa os dois pedidos intactos', async ({ page, request }) => {
  const po = await apiSession(request, 'marta');
  const customer = await apiSession(request, 'rui');
  const a = await newRequest(customer);
  const b = await newRequest(customer);
  const snapshot = async () => Promise.all([a, b].map(async (item) => {
    const record = await (await po('GET', '/requests/' + item.number)).json();
    return { status: record.status, votes: record.votes, merged_into_id: record.merged_into_id, history: record.history };
  }));
  const before = await snapshot();
  await prepareMerge(page, a.number, b.number);
  await button(page, 'Cancelar').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await snapshot()).toEqual(before);
});

test('TC-33.1 Admissão com justificação aparece no backlog e para o cliente', async ({ page, request }) => {
  const po = await apiSession(request, 'marta');
  const customer = await apiSession(request, 'rui');
  const { number } = await newRequest(customer);
  await enter(page, 'marta', '/po/requests/' + number);
  const admit = page.getByRole('button', { name: /admitir/i });
  await admit.click();
  const dialog = page.locator('.modal');
  await dialog.getByLabel('Justificação').fill('Pedido alinhado com o produto.');
  await dialog.getByRole('button', { name: /admitir/i }).click();
  await expect(page.getByText('Pedido admitido', { exact: true })).toBeVisible();
  const backlog = await (await po('GET', '/backlog')).json();
  expect(backlog.map((feature) => feature.code)).toContain('F-' + number);
  const visible = await (await customer('GET', '/requests/' + number)).json();
  expect(visible.status).toBe('admitted');
  expect(visible.decision_reason).toBe('Pedido alinhado com o produto.');
});
