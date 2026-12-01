(function () {
  const app = window.eduEstudos;
  const monthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
  const dayFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });
  const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
  const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
  let selectedDate;
  let controls;

  function dateKey(date) {
    return [
      String(date.getFullYear()).padStart(4, '0'),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
  }

  function shiftDate(date, days) {
    const shifted = new Date(date);
    shifted.setHours(12, 0, 0, 0);
    shifted.setDate(shifted.getDate() + days);
    return shifted;
  }

  function scheduledDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  }

  function calendarDate(date) {
    return date.toISOString().replace(/[-:]|\.\d{3}/g, '');
  }

  function calendarText(value) {
    return value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      .replace(/[\\,;]/g, '\\$&')
      .replace(/\r\n|\r|\n/g, '\\n');
  }

  function foldLine(line, encoder) {
    let folded = '';
    let bytes = 0;
    for (const character of line) {
      const width = encoder.encode(character).length;
      if (bytes + width > 75) {
        folded += '\r\n ';
        bytes = 1;
      }
      folded += character;
      bytes += width;
    }
    return folded;
  }

  function download(task) {
    const start = scheduledDate(task.startsAt);
    const end = scheduledDate(task.endsAt);
    if (!start && !end) return false;

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//EduEstudos//Tarefas//PT-BR',
      'BEGIN:VEVENT',
      'UID:' + calendarText(task.id) + '@eduestudos.local',
      'DTSTAMP:' + calendarDate(new Date()),
      'DTSTART:' + calendarDate(start || end),
      'SUMMARY:' + calendarText(task.title),
    ];
    if (start && end && end > start) lines.push('DTEND:' + calendarDate(end));
    lines.push('END:VEVENT', 'END:VCALENDAR');
    const encoder = new TextEncoder();
    const content = lines.map((line) => foldLine(line, encoder)).join('\r\n') + '\r\n';
    const file = new Blob([content], { type: 'text/calendar;charset=utf-8' });

    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    const name = task.title.replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').trim().slice(0, 80);
    link.href = url;
    link.download = 'EduEstudos - ' + (name || 'tarefa') + '.ics';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  function eventDays() {
    const days = new Map();
    for (const task of app.tasks.getTasks()) {
      const start = scheduledDate(task.startsAt);
      const end = scheduledDate(task.endsAt);
      const startKey = start && dateKey(start);
      const endKey = end && dateKey(end);
      const add = (key, entry) => {
        if (!days.has(key)) days.set(key, []);
        days.get(key).push({ task, ...entry });
      };

      if (start) add(startKey, { start, end: startKey === endKey ? end : null });
      if (end && startKey !== endKey) add(endKey, { start: null, end });
    }
    return days;
  }

  function renderWeek(days, selectedKey) {
    const monday = shiftDate(selectedDate, -((selectedDate.getDay() + 6) % 7));
    const today = dateKey(new Date());
    const buttons = [];
    for (let index = 0; index < 7; index++) {
      const date = shiftDate(monday, index);
      const key = dateKey(date);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'agenda-day';
      button.dataset.date = key;
      button.setAttribute('aria-pressed', String(key === selectedKey));
      if (key === today) button.setAttribute('aria-current', 'date');
      const scheduled = days.has(key);
      if (scheduled) button.classList.add('agenda-day--scheduled');
      button.setAttribute('aria-label', dayFormat.format(date) + (scheduled ? ', com tarefas' : ''));
      const weekday = document.createElement('span');
      weekday.textContent = weekdayFormat.format(date).replace('.', '');
      const number = document.createElement('strong');
      number.textContent = String(date.getDate());
      button.append(weekday, number);
      buttons.push(button);
    }
    controls.week.replaceChildren(...buttons);
  }

  function renderEvent({ task, start, end }) {
    const item = document.createElement('li');
    item.className = 'agenda-event';
    const content = document.createElement('div');
    const title = document.createElement('h4');
    title.textContent = task.title;
    const time = document.createElement('p');
    const times = [];
    if (start) times.push('Início ' + timeFormat.format(start));
    if (end) times.push('Término ' + timeFormat.format(end));
    time.textContent = times.join(' · ');
    content.append(title, time);
    if (task.completed) {
      const badge = document.createElement('span');
      badge.className = 'task-badge task-badge--done';
      badge.textContent = 'Concluída';
      content.appendChild(badge);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action-button action-button--secondary';
    button.textContent = 'Exportar .ics';
    button.setAttribute('aria-label', 'Exportar ' + task.title + ' para agenda');
    button.addEventListener('click', () => {
      controls.feedback.textContent = download(task) ? 'Arquivo .ics gerado para importar na sua agenda.' : 'Adicione um horário à tarefa para exportá-la.';
    });
    item.append(content, button);
    return item;
  }

  function render() {
    if (!controls) return;
    const days = eventDays();
    const selectedKey = dateKey(selectedDate);
    controls.month.textContent = monthFormat.format(selectedDate);
    controls.dayTitle.textContent = dayFormat.format(selectedDate);
    controls.date.value = selectedKey;
    renderWeek(days, selectedKey);

    const events = days.get(selectedKey) || [];
    events.sort((left, right) => (left.start || left.end) - (right.start || right.end));
    controls.events.replaceChildren(...events.map(renderEvent));
    controls.empty.hidden = events.length > 0;
    controls.feedback.textContent = '';
  }

  function init() {
    const week = document.getElementById('agenda-week');
    if (!week || controls) return;
    controls = {
      week,
      month: document.getElementById('agenda-month'),
      dayTitle: document.getElementById('agenda-day-title'),
      date: document.getElementById('agenda-date'),
      events: document.getElementById('agenda-events'),
      empty: document.getElementById('agenda-empty'),
      feedback: document.getElementById('agenda-feedback'),
    };
    selectedDate = new Date();
    const selectDay = (date) => {
      selectedDate = date;
      render();
    };
    document.getElementById('agenda-prev').addEventListener('click', () => selectDay(shiftDate(selectedDate, -7)));
    document.getElementById('agenda-next').addEventListener('click', () => selectDay(shiftDate(selectedDate, 7)));
    document.getElementById('agenda-today').addEventListener('click', () => selectDay(new Date()));
    controls.date.addEventListener('change', () => {
      const date = scheduledDate(controls.date.value + 'T12:00:00');
      if (date) selectDay(date);
      else controls.date.value = dateKey(selectedDate);
    });
    week.addEventListener('click', (event) => {
      const day = event.target.closest('[data-date]');
      if (!day) return;
      selectDay(new Date(day.dataset.date + 'T12:00:00'));
      week.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    });
    render();
  }

  app.agenda = { init, render, download };
})();

function exportarTarefaICS(tarefa) {
  const inicio = tarefa.startsAt;
  const termino = tarefa.endsAt;
  if (!inicio && !termino) return false;

  const formatarData = (valor) => new Date(valor).toISOString()
    .replace(/[-:]|\.\d{3}/g, '');

  const formatarTexto = (valor) => String(valor)
    .replace(/[\\,;]/g, '\\$&')
    .replace(/\r\n|\r|\n/g, '\\n');

  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EduEstudos//Tarefas//PT-BR',
    'BEGIN:VEVENT',
    'UID:' + formatarTexto(tarefa.id) + '@eduestudos.local',
    'DTSTAMP:' + formatarData(new Date()),
    'DTSTART:' + formatarData(inicio || termino),
    'SUMMARY:' + formatarTexto(tarefa.title),
  ];

  if (inicio && termino) {
    linhas.push('DTEND:' + formatarData(termino));
  }
  linhas.push('END:VEVENT', 'END:VCALENDAR');

  const arquivo = new Blob([linhas.join('\r\n') + '\r\n'], {
    type: 'text/calendar;charset=utf-8',
  });

  const url = URL.createObjectURL(arquivo);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'tarefa.ics';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
