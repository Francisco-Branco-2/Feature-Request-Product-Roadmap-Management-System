const PDFDOC_EXTRA = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84],
  [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88],
  [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c],
  [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93],
  [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b],
  [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);

function pdfString(value) {
  let encoded = '';
  for (const character of String(value ?? '')) {
    const code = character.codePointAt(0);
    const byte = PDFDOC_EXTRA.get(code) ?? (code <= 0xff ? code : 0x3f);
    encoded += String.fromCharCode(byte);
  }
  return `(${encoded.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)').replace(/[\r\n]/g, ' ')})`;
}

function wrapLine(value, width = 92) {
  const words = String(value ?? '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line && `${line} ${word}`.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function buildPage(lines) {
  const commands = ['BT', '/F1 10 Tf', '50 790 Td', '14 TL'];
  for (const line of lines) {
    commands.push(`${pdfString(line)} Tj`, 'T*');
  }
  commands.push('ET');
  return Buffer.from(commands.join('\n'), 'binary');
}

export function buildRoadmapPdf({ from, to, releases }) {
  const period = `${from || 'Sem limite'} a ${to || 'Sem limite'}`;
  const lines = [
    'Roadmap de produto',
    `Período: ${period}`,
    `Gerado em: ${new Date().toISOString().slice(0, 10)}`,
    '',
  ];

  for (const release of releases) {
    lines.push(`${release.name} (${release.data_inicio} — ${release.data_fim})`);
    if (!release.features.length) lines.push('  Sem funcionalidades planeadas.');
    for (const feature of release.features) {
      lines.push(
        `  ${feature.code} · ${feature.title} · ${feature.status} · ${feature.progress}% · ${feature.team || 'Sem equipa'}`,
      );
    }
    if (!release.milestones.length) lines.push('  Sem marcos planeados.');
    for (const milestone of release.milestones) {
      lines.push(`  Marco ${milestone.target_date}: ${milestone.name}`);
    }
    lines.push('');
  }

  const wrapped = lines.flatMap((line) => wrapLine(line));
  const pageLines = [];
  for (let i = 0; i < wrapped.length; i += 50) pageLines.push(wrapped.slice(i, i + 50));
  const pages = pageLines.length ? pageLines : [['Roadmap sem planeamento.']];

  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'binary'),
    null,
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', 'binary'),
  ];
  const pageRefs = [];
  for (const linesOnPage of pages) {
    const pageObject = objects.length + 1;
    const contentObject = pageObject + 1;
    pageRefs.push(`${pageObject} 0 R`);
    const content = buildPage(linesOnPage);
    objects.push(
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObject} 0 R >>`,
        'binary',
      ),
      Buffer.concat([
        Buffer.from(`<< /Length ${content.length} >>\nstream\n`, 'binary'),
        content,
        Buffer.from('\nendstream', 'binary'),
      ]),
    );
  }
  objects[1] = Buffer.from(
    `<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${pages.length} >>`,
    'binary',
  );

  const parts = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  const offsets = [0];
  let offset = parts[0].length;
  for (let index = 0; index < objects.length; index += 1) {
    const object = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, 'binary'),
      objects[index],
      Buffer.from('\nendobj\n', 'binary'),
    ]);
    offsets.push(offset);
    parts.push(object);
    offset += object.length;
  }
  const xrefOffset = offset;
  const xref = [
    `xref\n0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.slice(1).map((position) => `${String(position).padStart(10, '0')} 00000 n `),
  ].join('\n');
  parts.push(
    Buffer.from(
      `${xref}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
      'binary',
    ),
  );
  return Buffer.concat(parts);
}
