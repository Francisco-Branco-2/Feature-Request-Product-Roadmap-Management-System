const { test, expect } = require('playwright/test');
const { randomUUID } = require('node:crypto');

const users = {
  rui: 'rui.antunes@beiradistribuicao.pt', ana: 'ana.silva@norte.pt',
  marta: 'marta.ferreira@nimbo.pt', ines: 'ines.carvalho@nimbo.pt',
  paulo: 'paulo.mendes@nimbo.pt', vazio: 'cliente1@demo.pt'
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
  await page.locator('form input').fill(term);
  const loaded = page.waitForResponse(r => r.url().endsWith('/requests/search?q=' + encodeURIComponent(term)) && r.ok());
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
  await expect(page.getByText(answer,{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByText(answer,{exact:true})).toBeVisible();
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
  await expect(page).toHaveURL(/customer\/requests$/);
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
