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
    for (const [i, label] of ['título','necessidade','benefício'].entries()) {
      if (!fields[i].trim()) await expect(page.locator('.toast')).toContainText(new RegExp(label,'i'));
    }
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
  await page.getByRole('row').filter({hasText:'Exportar relatórios por centro de custo'}).click();
  await expect(page.locator('.pill').filter({hasText:/admitido/i})).toBeVisible();
  await expect(page.getByRole('heading',{name:/acompanhamento/i})).toBeVisible();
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
  await page.locator('select').selectOption('pending_analysis');
  const rows = page.locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({hasNotText:/pendente de análise/i})).toHaveCount(0);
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
  ['27.3','ines','/dev/features/F-131','Enviar']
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
