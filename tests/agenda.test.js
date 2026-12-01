import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const source = await Deno.readTextFile(new URL('../js/features/agenda/agenda.js', import.meta.url));

function setup() {
  let file;
  const window = { eduEstudos: {}, setTimeout() {} };
  const link = { click() {}, remove() {} };
  const document = { createElement: () => link, body: { appendChild() {} } };
  const URL = {
    createObjectURL(value) {
      file = value;
      return 'blob:agenda';
    },
  };
  runInNewContext(source, { window, document, URL, Blob, TextEncoder });
  return { download: window.eduEstudos.agenda.download, file: () => file, link };
}

Deno.test('exportação gera evento em UTC, escapa texto e preserva caracteres em linhas longas', async () => {
  const page = setup();
  const title = 'Revisão, áudio; capítulo \\ ' + 'ção 📚 '.repeat(12);
  const task = {
    id: 'estudar-1', title,
    startsAt: '2027-05-10T14:00:00-03:00',
    endsAt: '2027-05-10T14:30:00-03:00',
  };
  assert.equal(page.download(task), true);
  const file = page.file();
  assert.equal(file.type, 'text/calendar;charset=utf-8');
  assert.match(page.link.download, /\.ics$/);
  const content = await file.text();
  for (const line of content.split('\r\n')) {
    assert.ok(new TextEncoder().encode(line).length <= 75);
  }
  const unfolded = content.replace(/\r\n /g, '');
  assert.ok(unfolded.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(unfolded.endsWith('END:VCALENDAR\r\n'));
  assert.ok(unfolded.includes('UID:estudar-1@eduestudos.local\r\n'));
  assert.ok(unfolded.includes('DTSTART:20270510T170000Z\r\n'));
  assert.ok(unfolded.includes('DTEND:20270510T173000Z\r\n'));
  assert.ok(unfolded.includes('SUMMARY:Revisão\\, áudio\\; capítulo \\\\ ' + 'ção 📚 '.repeat(12)));
});

Deno.test('horário individual vira evento pontual e tarefa sem horário não gera arquivo', async () => {
  const page = setup();
  const task = { id: '1', title: 'Ler\nDTSTART:texto' };
  assert.equal(page.download(task), false);
  assert.equal(page.file(), undefined);
  for (const field of ['startsAt', 'endsAt']) {
    assert.equal(page.download({ ...task, [field]: '2027-05-11T19:00:00Z' }), true);
    const content = await page.file().text();
    assert.ok(content.includes('\r\nDTSTART:20270511T190000Z\r\n'));
    assert.ok(content.includes('\r\nSUMMARY:Ler\\nDTSTART:texto\r\n'));
    assert.ok(!content.includes('\r\nDTEND:'));
  }
});
