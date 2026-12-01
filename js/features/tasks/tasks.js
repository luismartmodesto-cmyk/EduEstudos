(function () {
  const storage = typeof window !== 'undefined' && window.eduEstudos ? window.eduEstudos.storage : globalThis.eduEstudosStorage;

  if (!storage) {
    return;
  }

  const state = storage.getSharedState ? storage.getSharedState() : storage.readStoredState();
  let initialized = false;
  const stages = { pending: 'na mochila', doing: 'caminho', done: 'feito' };
  const categoryLabels = { estudo: 'Estudos', projeto: 'Projeto', leitura: 'Leitura', outras: 'Outras' };

  function syncCustomCategoryField() {
    const visible = document.getElementById('task-category').value === 'outras';
    const input = document.getElementById('task-custom-type');
    document.getElementById('task-custom-type-field').hidden = !visible;
    input.disabled = !visible;
    input.required = visible;
  }

  function setFeedback(message, tone = 'info') {
    const feedback = document.getElementById('task-feedback');
    if (!feedback) return;

    feedback.textContent = message || '';
    feedback.dataset.tone = tone;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  const displayDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

  function localInputValue(instant) {
    if (!instant) return '';
    const date = new Date(instant);
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  function readSchedule() {
    const start = document.getElementById('task-start');
    const end = document.getElementById('task-end');
    const schedule = {};
    for (const [key, field] of [['startsAt', start], ['endsAt', end]]) {
      const date = field.value ? new Date(field.value) : null;
      if (field.validity.badInput || (date && (!Number.isFinite(date.getTime()) || localInputValue(date) !== field.value))) {
        setFeedback('Confira a data e o horário informados.', 'error');
        field.focus();
        return null;
      }
      schedule[key] = date ? date.toISOString() : null;
    }
    if (schedule.startsAt && schedule.endsAt && schedule.endsAt <= schedule.startsAt) {
      setFeedback('O término precisa ser depois do início.', 'error');
      end.focus();
      return null;
    }
    return schedule;
  }

  function renderTaskCount() {
    const countElement = document.getElementById('task-count');
    if (!countElement) return;

    const total = state.tasks.length;
    countElement.textContent = `${total} tarefa${total === 1 ? '' : 's'}`;
  }

  function renderTaskList() {
    const list = document.getElementById('task-list');
    if (!list) return;
    renderTaskCount();
    list.innerHTML = '';
    const columns = {};
    for (const [stage, label] of Object.entries(stages)) {
      const column = document.createElement('section');
      column.className = 'kanban-column';
      column.dataset.stage = stage;
      const title = document.createElement('h3');
      title.textContent = label;
      const cards = document.createElement('ul');
      cards.className = 'task-list';
      cards.setAttribute('aria-label', label);
      column.appendChild(title);
      column.appendChild(cards);
      list.appendChild(column);
      columns[stage] = cards;
    }

    const overview = document.getElementById('task-overview');
    const emptyState = document.getElementById('task-overview-empty');
    if (overview) overview.innerHTML = '';
    if (emptyState) emptyState.hidden = state.tasks.length > 0;

    const sortedTasks = [...state.tasks].sort((left, right) => {
      const leftDate = new Date(left.updatedAt || left.createdAt).getTime();
      const rightDate = new Date(right.updatedAt || right.createdAt).getTime();
      return rightDate - leftDate;
    });

    sortedTasks.forEach((task) => {
      const item = document.createElement('li');
      item.className = 'task-item' + (task.completed ? ' task-item--completed' : '');
      item.dataset.taskId = task.id;

      const priorityLabel = { baixa: 'Baixa', media: 'Média', alta: 'Alta' }[task.priority] || 'Média';
      const category = Object.hasOwn(categoryLabels, task.category) ? task.category : 'estudo';
      const categoryLabel = category === 'outras' && task.customCategory ? task.customCategory : categoryLabels[category];
      const categoryBadge = `<span class="task-badge task-badge--${category}">${escapeHtml(categoryLabel)}</span>`;
      const escapedTaskId = escapeHtml(task.id);
      const times = [];
      if (task.startsAt) times.push('Início: ' + displayDate.format(new Date(task.startsAt)));
      if (task.endsAt) times.push('Término: ' + displayDate.format(new Date(task.endsAt)));
      const scheduleMarkup = times.length ? '<p>' + times.join(' · ') + '</p>' : '';

      item.innerHTML = `
        <div class="task-item__header">
          <div class="task-item__content">
            <h4>${escapeHtml(task.title)}</h4>
              ${scheduleMarkup}
            ${task.details ? `<p>${escapeHtml(task.details)}</p>` : ''}
          </div>
        </div>
        <div class="task-item__meta">
          ${categoryBadge}
          <span class="task-badge task-badge--priority">${priorityLabel}</span>

        </div>
        <label class="field">Coluna
          <select data-action="move" data-id="${escapedTaskId}" aria-label="Mover ${escapeHtml(task.title)} para a coluna">
            ${Object.entries(stages).map(([stage, label]) =>
              `<option value="${stage}"${stage === task.stage ? ' selected' : ''}>${label}</option>`).join('')}
          </select>
        </label>
        <div class="task-item__actions">
          <button type="button" class="task-action task-action--secondary" data-action="focus" data-id="${escapedTaskId}">Focar</button>
          <button type="button" class="task-action task-action--secondary" data-action="edit" data-id="${escapedTaskId}">Editar</button>
          <button type="button" class="task-action task-action--danger" data-action="delete" data-id="${escapedTaskId}">Remover</button>
        </div>
      `;

      item.draggable = true;
      columns[task.stage].appendChild(item);

      if (overview) {
        const overviewItem = document.createElement('li');
        overviewItem.className = 'task-item' + (task.completed ? ' task-item--completed' : '');
        overviewItem.dataset.taskId = task.id;
        const statusLabel = task.completed ? 'Concluída' : task.stage === 'doing' ? 'Em andamento' : 'Pendente';
        overviewItem.innerHTML = `
          <div class="task-item__header">
            <button type="button" class="task-toggle" data-action="toggle" data-id="${escapedTaskId}"
              aria-label="${task.completed ? 'Marcar como pendente' : 'Marcar como concluída'}: ${escapeHtml(task.title)}"
              aria-pressed="${task.completed}">
              <span aria-hidden="true">${task.completed ? '✓' : ''}</span>
            </button>
            <div class="task-item__content">
              <h4>${escapeHtml(task.title)}</h4>
              ${scheduleMarkup}
              ${task.details ? `<p>${escapeHtml(task.details)}</p>` : '<p class="task-item__hint">Sem detalhes extras.</p>'}
            </div>
          </div>
          <div class="task-item__meta">
            ${categoryBadge}
            <span class="task-badge task-badge--priority">${priorityLabel}</span>
            <span class="task-badge ${task.completed ? 'task-badge--done' : 'task-badge--status'}">${statusLabel}</span>
          </div>
          <div class="task-item__actions">
            <button type="button" class="task-action task-action--secondary" data-action="edit" data-id="${escapedTaskId}">Editar</button>
            ${task.startsAt || task.endsAt ? `<button type="button" class="task-action task-action--secondary" data-action="agenda" data-id="${escapedTaskId}" aria-label="Exportar ${escapeHtml(task.title)} para agenda">Exportar .ics</button>` : ''}
            <button type="button" class="task-action task-action--danger" data-action="delete" data-id="${escapedTaskId}">Remover</button>
          </div>
        `;
        overview.appendChild(overviewItem);
      }
    });
    window.eduEstudos?.agenda?.render();
  }

  function resetForm() {
    const form = document.getElementById('task-form');
    const titleInput = document.getElementById('task-title');
    const detailsInput = document.getElementById('task-details');
    const categoryInput = document.getElementById('task-category');
    const priorityInput = document.getElementById('task-priority');
    const submitButton = document.getElementById('task-submit');
    const cancelButton = document.getElementById('task-cancel-edit');
    const taskIdInput = document.getElementById('task-id');

    if (!form || !titleInput || !detailsInput || !categoryInput || !priorityInput || !taskIdInput) return;

    form.reset();
    taskIdInput.value = '';
    categoryInput.value = 'estudo';
    syncCustomCategoryField();
    priorityInput.value = 'media';
    submitButton.textContent = 'Adicionar tarefa';
    cancelButton.hidden = true;
    titleInput.focus();
  }

  function fillFormForEditing(taskId) {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return;
      
    const titleInput = document.getElementById('task-title');
    const detailsInput = document.getElementById('task-details');
    const categoryInput = document.getElementById('task-category');
    const priorityInput = document.getElementById('task-priority');
    const taskIdInput = document.getElementById('task-id');
    const submitButton = document.getElementById('task-submit');
    const cancelButton = document.getElementById('task-cancel-edit');

    if (!titleInput || !detailsInput || !categoryInput || !priorityInput || !taskIdInput || !submitButton || !cancelButton) return;

    document.getElementById('task-editor').open = true;
    document.getElementById('task-template').value = '';
    document.getElementById('task-start').value = localInputValue(task.startsAt);
    document.getElementById('task-end').value = localInputValue(task.endsAt);
    titleInput.value = task.title;
    detailsInput.value = task.details || '';
    categoryInput.value = task.category;
    document.getElementById('task-custom-type').value = task.customCategory || '';
    syncCustomCategoryField();
    priorityInput.value = task.priority;
    taskIdInput.value = task.id;
    submitButton.textContent = 'Salvar alterações';
    cancelButton.hidden = false;
    titleInput.focus();
  }

  function saveTaskState() {
    try {
      const snapshot = storage.saveStoredState(state);
      Object.assign(state, snapshot);
    } catch (error) {
      console.error('Não foi possível guardar as tarefas.', error);
      setFeedback('Não foi possível salvar. Verifique o armazenamento e tente novamente.', 'error');
      renderTaskList();
      window.eduEstudos?.progression?.render?.();
      window.eduEstudos?.shop?.render?.();
      window.eduEstudos?.missions?.render?.();
      window.eduEstudos?.parentSummary?.render?.();
      window.eduEstudos?.focus?.refreshTasks?.();
      return false;
    }
    renderTaskList();
    if (window.eduEstudos?.progression?.render) {
      window.eduEstudos.progression.render();
    }
    if (window.eduEstudos?.shop?.render) {
      window.eduEstudos.shop.render();
    }
    if (window.eduEstudos?.missions?.onTasksChanged) {
      window.eduEstudos.missions.onTasksChanged(state.tasks);
    }
    if (window.eduEstudos?.parentSummary?.render) {
      window.eduEstudos.parentSummary.render();
    }
    if (typeof window !== 'undefined' && window.eduEstudos && window.eduEstudos.focus && typeof window.eduEstudos.focus.refreshTasks === 'function') {
      window.eduEstudos.focus.refreshTasks();
    }
    return true;
  }

  function handleSubmit(event) {
    event.preventDefault();

    const titleInput = document.getElementById('task-title');
    const detailsInput = document.getElementById('task-details');
    const categoryInput = document.getElementById('task-category');
    const priorityInput = document.getElementById('task-priority');
    const taskIdInput = document.getElementById('task-id');

    if (!titleInput || !detailsInput || !categoryInput || !priorityInput || !taskIdInput) return;

    const title = titleInput.value.trim();

    if (!title) {
      setFeedback('Digite um título para a tarefa antes de salvar.', 'error');
      titleInput.focus();
      return;
    }

    const schedule = readSchedule();
    if (!schedule) return;
    const customInput = document.getElementById('task-custom-type');
    const customCategory = categoryInput.value === 'outras' ? customInput.value.trim() : '';
    if (categoryInput.value === 'outras' && !customCategory) {
      setFeedback('Escreva o tipo da tarefa.', 'error');
      customInput.focus();
      return;
    }
    const sanitizedDetails = detailsInput.value.trim().slice(0, 500);
    const taskId = taskIdInput.value || null;
    const now = new Date().toISOString();

    if (taskId) {
      const task = state.tasks.find((item) => item.id === taskId);
      if (!task) {
        setFeedback('A tarefa selecionada não foi encontrada.', 'error');
        return;
      }

      Object.assign(task, schedule);
      task.title = title;
      task.details = sanitizedDetails;
      task.category = categoryInput.value || 'estudo';
      task.customCategory = customCategory;
      task.priority = priorityInput.value || 'media';
      task.updatedAt = now;
    } else {
      state.tasks.push({
        id: 'task-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
        title,
        details: sanitizedDetails,
        ...schedule,
        category: categoryInput.value || 'estudo',
        customCategory,
        priority: priorityInput.value || 'media',
        stage: 'pending',
        completed: false,
        xpAwarded: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (!saveTaskState()) {
      return;
    }
    setFeedback(taskId ? 'Tarefa atualizada com sucesso.' : 'Nova tarefa adicionada com sucesso.', 'success');
    resetForm();
  }

  function handleListClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target) return;

    const action = target.dataset.action;
    const taskId = target.dataset.id;
    if (!taskId) return;
    if (action === 'agenda') {
  const tarefa = state.tasks.find((item) => item.id === taskId);

  if (tarefa && !exportarTarefaICS(tarefa)) {
    setFeedback('Preencha o início ou o término para exportar.', 'error');
  }
  return;
}

    if (action === 'toggle') {
      const task = state.tasks.find((item) => item.id === taskId);
      if (task) moveTask(taskId, task.completed ? 'pending' : 'done', 'overview');
      return;
    }

    if (action === 'focus') {
      window.eduEstudos.focus.prepareTask(taskId);
      return;
    }

    if (action === 'edit') {
      fillFormForEditing(taskId);
      setFeedback('Edite os dados da tarefa e salve as alterações.', 'info');
      return;
    }

    if (action === 'agenda') {
      const task = state.tasks.find((item) => item.id === taskId);
      if (task && window.eduEstudos?.agenda?.download(task)) {
        setFeedback('Arquivo .ics gerado para importar na sua agenda.', 'success');
      } else {
        setFeedback('Não foi possível gerar o arquivo. Confira o horário da tarefa e tente de novo.', 'error');
      }
      return;
    }

    if (action === 'delete') {
      const task = state.tasks.find((item) => item.id === taskId);
      if (!task) return;

      const shouldDelete = window.confirm(`Remover a tarefa "${task.title}"?`);
      if (!shouldDelete) return;

      state.tasks = state.tasks.filter((item) => item.id !== taskId);
      if (!saveTaskState()) return;
      setFeedback('Tarefa removida.', 'success');

      if (document.getElementById('task-id')?.value === taskId) {
        resetForm();
      }
    }
  }

  function moveTask(taskId, stage, focusArea = 'board') {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task || !Object.hasOwn(stages, stage) || task.stage === stage) return;

    const previousStage = task.stage;
    task.stage = stage;
    task.completed = stage === 'done';
    if (task.completed && !task.xpAwarded && !window.eduEstudos.progression.awardTaskXp(task)) {
      task.stage = previousStage;
      task.completed = false;
      renderTaskList();
      setFeedback('Não foi possível registrar o XP desta tarefa.', 'error');
      return;
    }
    task.updatedAt = new Date().toISOString();
    if (saveTaskState()) {
      setFeedback(`Tarefa movida para ${stages[stage]}.`, 'success');
      const area = document.getElementById(focusArea === 'overview' ? 'task-overview' : 'task-list');
      const card = Array.from(area?.querySelectorAll?.('.task-item') || []).find((item) => item.dataset.taskId === taskId);
      card?.querySelector(focusArea === 'overview' ? '[data-action="toggle"]' : '[data-action="move"]')?.focus({ preventScroll: true });
    }
  }

  function init() {
    if (initialized) {
      return;
    }

    const form = document.getElementById('task-form');
    const list = document.getElementById('task-list');
    const cancelButton = document.getElementById('task-cancel-edit');

    if (!form || !list) {
      return;
    }

    form.addEventListener('submit', handleSubmit);
    document.getElementById('task-category').addEventListener('change', syncCustomCategoryField);
    syncCustomCategoryField();
    list.addEventListener('click', handleListClick);
    document.getElementById('task-overview')?.addEventListener('click', handleListClick);
    list.addEventListener('change', (event) => {
      if (event.target.dataset.action === 'move') moveTask(event.target.dataset.id, event.target.value);
    });
    list.addEventListener('dragstart', (event) => {
      const card = event.target.closest('.task-item');
      if (card) event.dataTransfer.setData('application/x-eduestudos-task', card.dataset.taskId);
    });
    list.addEventListener('dragover', (event) => {
      if (event.dataTransfer.types.includes('application/x-eduestudos-task')) event.preventDefault();
    });
    list.addEventListener('drop', (event) => {
      const column = event.target.closest('.kanban-column');
      if (!column) return;
      event.preventDefault();
      moveTask(event.dataTransfer.getData('application/x-eduestudos-task'), column.dataset.stage);
    });
    document.getElementById('task-template')?.addEventListener('change', (event) => {
      const title = document.getElementById('task-title');
      title.value = event.target.value;
      title.focus();
    });
    cancelButton?.addEventListener('click', resetForm);
    initialized = true;
    renderTaskList();

  }

  const api = {
    init,
    getTasks: () => [...state.tasks],
    addTask: (task) => {
      const nextTask = {
        id: task.id || 'task-' + Date.now().toString(36),
        title: String(task.title || '').trim(),
        startsAt: task.startsAt || null,
        endsAt: task.endsAt || null,
        details: String(task.details || '').trim(),
        category: task.category || 'estudo',
        customCategory: task.category === 'outras' ? String(task.customCategory || '').trim().slice(0, 60) : '',
        priority: task.priority || 'media',
        stage: task.completed ? 'done' : task.stage === 'doing' ? 'doing' : 'pending',
        completed: Boolean(task.completed),
        xpAwarded: Boolean(task.xpAwarded),
        createdAt: task.createdAt || new Date().toISOString(),
        updatedAt: task.updatedAt || new Date().toISOString(),
      };

      if (!nextTask.title) {
        throw new Error('Título da tarefa obrigatório.');
      }
      if (nextTask.category === 'outras' && !nextTask.customCategory) {
        throw new Error('Escreva o tipo da tarefa.');
      }

      state.tasks.push(nextTask);
      if (!saveTaskState()) {
        throw new Error('Não foi possível salvar a tarefa no armazenamento do navegador.');
      }
      return nextTask;
    },
    updatePriority: (taskId, priority) => {
      const task = state.tasks.find((item) => item.id === taskId);
      if (!task || !['baixa', 'media', 'alta'].includes(priority)) {
        return false;
      }

      task.priority = priority;
      task.updatedAt = new Date().toISOString();
      return saveTaskState();
    },
  };

  if (typeof window !== 'undefined') {
    window.eduEstudos = window.eduEstudos || {};
    window.eduEstudos.tasks = api;
  }

})();
