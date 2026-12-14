const fs = require('node:fs');
const path = require('node:path');
const cases = require('./criterios.json');

class ExecucaoSprint {
  constructor() {
    this.results = new Map();
    this.automated = new Set();
  }

  onBegin(config, suite) {
    for (const test of suite.allTests()) {
      const id = test.title.match(/TC-\d+\.\d+/)?.[0];
      if (id) this.automated.add(id);
    }
  }

  onTestEnd(test, result) {
    const id = test.title.match(/TC-\d+\.\d+/)?.[0];
    if (!id) return;
    const passed = result.status === 'passed';
    const blocked = ['skipped', 'interrupted'].includes(result.status);
    const error = result.error?.message?.replace(/\x1b\[[0-9;]*m/g, '');
    const note = passed ? 'As verificações implementadas passaram.' :
      error || test.annotations.find(a => a.type === 'skip')?.description || result.status;
    this.results.set(id, {state:passed ? 'Passou' : blocked ? 'Bloqueado' : 'Falhou',
      date:result.startTime.toISOString().slice(0,10),note});
  }

  onEnd() {
    const catalog = fs.readFileSync(path.join(__dirname,'COBERTURA.md'),'utf8');
    const notes = new Map([...catalog.matchAll(/^\| (TC-\d+\.\d+) \| .*? \| (.*?) \|$/gm)]
      .map(match=>[match[1],match[2]]));
    const {GITHUB_SERVER_URL,GITHUB_REPOSITORY,GITHUB_RUN_ID} = process.env;
    const link = GITHUB_RUN_ID ? GITHUB_SERVER_URL+'/'+GITHUB_REPOSITORY+'/actions/runs/'+GITHUB_RUN_ID : '';
    const rows = [['ID US','User Story','ID CA','Critério de Aceitação (Dado / Quando / Então)',
      'ID Teste','Tipo de Teste','Execução','Prioridade','Estado','Data de execução',
      'Executado por','ID Defeito','Evidência / Link','Observações']];
    for (const c of cases) {
      const r = this.results.get(c.id);
      const automatic = this.automated.has(c.id) || notes.get(c.id)==='Associado';
      const n = c.id.slice(3);
      rows.push(['US-'+n.split('.')[0],c.story,'CA-'+n,
        'Dado: '+c.given+'\nQuando: '+c.when+'\nEntão: '+c.then,c.id,'Aceitação',
        automatic?'Automático':'Manual',c.priority,r?.state || 'Por executar',r?.date || '',
        r ? (link?'GitHub Actions / Chromium':'Playwright / Chromium') : '', '',r?link:'',
        r?.note || notes.get(c.id) || '']);
    }
    const csv = rows.map(row=>row.map(cell=>'"'+cell.replaceAll('"','""')+'"').join(';')).join('\r\n');
    fs.mkdirSync('test-results',{recursive:true});
    fs.writeFileSync('test-results/execucao.csv','\uFEFF'+csv+'\r\n');
  }
}
module.exports = ExecucaoSprint;
