const { test, expect } = require('playwright/test');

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

