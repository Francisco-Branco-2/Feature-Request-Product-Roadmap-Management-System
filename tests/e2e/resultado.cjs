const fs = require('node:fs');
const cases = require('./criterios.json');

class AcceptanceResults {
  constructor() {
    this.results = new Map();
    this.automated = new Set();
    this.coverageErrors = [];
  }

  onBegin(_config, suite) {
    for (const test of suite.allTests()) {
      const id = test.title.match(/TC-\d+\.\d+/)?.[0];
      if (!id) {
        this.coverageErrors.push(`Teste sem identificador: ${test.title}`);
        continue;
      }
      if (!cases.some((criterion) => criterion.id === id)) this.coverageErrors.push(`Caso desconhecido: ${id}`);
      if (this.automated.has(id)) this.coverageErrors.push(`Caso duplicado: ${id}`);
      this.automated.add(id);
    }
  }

  onTestEnd(test, result) {
    const id = test.title.match(/TC-\d+\.\d+/)?.[0];
    if (!id) return;
    const blocked = ['skipped', 'interrupted'].includes(result.status);
    const note = result.error?.message?.replace(/\x1b\[[0-9;]*m/g, '') ||
      (blocked ? result.status : 'As verificações executadas passaram.');
    this.results.set(id, {
      state: result.status === 'passed' ? 'Passou' : blocked ? 'Bloqueado' : 'Falhou',
      date: result.startTime.toISOString().slice(0, 10),
      note,
    });
  }

  onEnd() {
    const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
    const link = GITHUB_RUN_ID
      ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
      : '';
    const rows = [[
      'ID US',
      'User Story',
      'ID CA',
      'Critério de Aceitação (Dado / Quando / Então)',
      'ID Teste',
      'Tipo de Teste',
      'Execução',
      'Prioridade',
      'Estado',
      'Data de execução',
      'Executado por',
      'ID Defeito',
      'Evidência / Link',
      'Observações',
    ]];
    for (const criterion of cases) {
      const result = this.results.get(criterion.id);
      const storyId = criterion.id.slice(3).split('.')[0];
      rows.push([
        `US-${storyId}`,
        criterion.story,
        `CA-${criterion.id.slice(3)}`,
        `Dado: ${criterion.given}\nQuando: ${criterion.when}\nEntão: ${criterion.then}`,
        criterion.id,
        'Aceitação',
        this.automated.has(criterion.id) ? 'Automático' : 'Por automatizar',
        criterion.priority,
        result?.state || 'Por executar',
        result?.date || '',
        result
          ? (link ? 'GitHub Actions / Chromium' : 'Playwright / Chromium')
          : '',
        '',
        result ? link : '',
        result?.note || 'Não foi executado nesta execução.',
      ]);
    }

    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(';'))
      .join('\r\n');
    fs.mkdirSync('test-results', { recursive: true });
    fs.writeFileSync('test-results/execucao.csv', `\uFEFF${csv}\r\n`);

    if (process.env.ERPRMS_REQUIRE_FULL_ACCEPTANCE !== '1') return;
    const unverified = cases
      .filter(({ id }) => this.results.get(id)?.state !== 'Passou')
      .map(({ id }) => id);
    if (unverified.length) this.coverageErrors.push(`Casos sem aprovação: ${unverified.join(', ')}`);
    if (this.coverageErrors.length) {
      console.error(this.coverageErrors.join('\n'));
      return { status: 'failed' };
    }
  }
}

module.exports = AcceptanceResults;
