const fs = require('node:fs');
const path = require('node:path');

class ExecucaoSprint {
  constructor() {
    this.results = new Map();
  }

  onTestEnd(test, result) {
    const id = test.title.match(/TC-\d+\.\d+/)?.[0];
    if (!id) return;
    const passed = result.status === 'passed';
    const blocked = ['skipped', 'interrupted'].includes(result.status);
    const detail = result.error?.message?.replace(/\x1b\[[0-9;]*m/g, '') || '';
    this.results.set(id, [passed ? 'Passou' : blocked ? 'Bloqueado' : 'Falhou',
      passed ? 'As verificações implementadas passaram.' : detail || test.annotations.find(a => a.type === 'skip')?.description || result.status]);
  }

  onEnd() {
    const catalog = fs.readFileSync(path.join(__dirname,'COBERTURA.md'),'utf8');
    const rows = [['Caso','Critério','Execução','Observação']];
    for (const match of catalog.matchAll(/^\| (TC-\d+\.\d+) \| (.*?) \| (.*?) \|$/gm)) {
      const [,id,title,coverage] = match;
      rows.push([id,title,...(this.results.get(id) || ['Não executado',coverage])]);
    }
    const csv = rows.map(row => row.map(cell => '"'+cell.replaceAll('"','""')+'"').join(';')).join('\r\n');
    fs.mkdirSync('test-results',{recursive:true});
    fs.writeFileSync('test-results/execucao.csv','\uFEFF'+csv+'\r\n');
  }
}
module.exports = ExecucaoSprint;
