(function () {
  const app = window.eduEstudos;
  let initialized = false;
  let lastCheck;
  let pendingRegistration;
  let lastPermission;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let audioContext;
  let endSoundEnabled = false;
  const soundControls = ['task', 'focus'];
  const defaultHint = 'Os avisos de tarefas e foco funcionam com o site aberto.';
  const testBody = 'Notificação de teste do EduEstudos.';
  const testHint = 'Teste enviado. Confira a central de notificações. Se não encontrar o aviso, confira nas configurações do celular se as notificações do navegador ou do EduEstudos estão permitidas.';
  const blockedHint = 'A permissão está bloqueada. Abra as permissões deste site no navegador, permita as notificações e volte aqui.';
  const failedHint = 'O navegador não conseguiu enviar o aviso. Abra o EduEstudos diretamente no navegador e confira as permissões de notificações do site e do celular.';

  function updateSoundButton(message) {
    for (const section of soundControls) {
      const button = document.getElementById(section + '-end-sound-toggle');
      button.textContent = endSoundEnabled ? 'Desativar apito' : 'Ativar e testar apito';
      const info = document.getElementById(section + '-end-sound-info');
      info.textContent = message;
      info.hidden = false;
    }
  }
app.notifications = { init, focusFinished, breakFinished };
  function playEndSound() {
    if (audioContext?.state !== 'running') return false;
    const volume = audioContext.createGain();
    const now = audioContext.currentTime;
    volume.connect(audioContext.destination);

    const tone = audioContext.createOscillator();
    tone.connect(volume);
    tone.frequency.setValueAtTime(740, now);
    tone.frequency.setValueAtTime(880, now + 0.18);
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(0.16, now + 0.02);
    volume.gain.linearRampToValueAtTime(0, now + 0.13);
    volume.gain.setValueAtTime(0, now + 0.18);
    volume.gain.linearRampToValueAtTime(0.16, now + 0.20);
    volume.gain.linearRampToValueAtTime(0, now + 0.36);
    tone.onended = () => {
      tone.disconnect();
      volume.disconnect();
    };
    tone.start(now);
    tone.stop(now + 0.36);
    return true;
  }

  async function toggleEndSound() {
    if (endSoundEnabled) {
      endSoundEnabled = false;
      updateSoundButton('Apito desativado.');
      return;
    }
    const buttons = soundControls.map((section) => document.getElementById(section + '-end-sound-toggle'));
    buttons.forEach((button) => { button.disabled = true; });
    try {
      // O áudio precisa ser iniciado durante o toque, antes do lembrete.
      audioContext ??= new AudioContext();
      await audioContext.resume();
      endSoundEnabled = playEndSound();
      if (!endSoundEnabled) throw new Error('Áudio indisponível.');
      updateSoundButton('Apito ligado nesta aba. Se você recarregar ou reabrir o site, ative-o novamente.');
    } catch {
      updateSoundButton('Não conseguimos tocar o teste. Confira o volume de mídia e tente ativar de novo.');
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  }

  function permissionState() {
    if (!window.isSecureContext || typeof window.Notification?.requestPermission !== 'function') return 'unavailable';
    return window.Notification.permission;
  }

  function setupHint(permission) {
    if (window.top !== window) return 'Abra o EduEstudos em outra aba do navegador para pedir a permissão.';
    if (!window.isSecureContext) return 'Para receber avisos no dispositivo, abra o endereço HTTPS do EduEstudos no navegador.';
    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (appleMobile && !navigator.standalone && !window.matchMedia?.('(display-mode: standalone)').matches) {
      return 'No iPhone ou iPad com iOS 16.4 ou mais recente, abra o site no Safari, toque em Compartilhar e em Adicionar à Tela de Início. Abra pelo ícone para ativar as notificações.';
    }
    if (permission === 'unavailable') return 'Este navegador não oferece notificações aqui. Se abriu o link dentro de outro app, use a opção Abrir no navegador.';
    return '';
  }

  function updateButton(message = '') {
    const permission = permissionState();
    lastPermission = permission;
    const setup = setupHint(permission);
    const enabled = permission === 'granted' && app.storage.getSharedState().deviceReminders;
    const button = document.getElementById('task-notification-toggle');
    button.hidden = Boolean(setup);
    button.textContent = enabled ? 'Desativar notificações do dispositivo' : 'Ativar notificações do dispositivo';
    document.getElementById('task-notification-test').hidden = !enabled || Boolean(setup);
    document.getElementById('task-notification-open').hidden = window.top === window;
    const hint = message || setup || (permission === 'denied' ? blockedHint : '');
    document.getElementById('task-notification-info').textContent = [hint, defaultHint].filter(Boolean).join(' ');
  }

  async function activeRegistration() {
    let timer;
    try {
      return await Promise.race([
        navigator.serviceWorker.register('./task-notifications-sw.js').then(() => navigator.serviceWorker.ready),
        new Promise((_, reject) => {
          timer = window.setTimeout(() => reject(new Error('Tempo de ativação esgotado.')), 10000);
        }),
      ]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function notifyDevice(body, tag = '') {
    if (permissionState() !== 'granted') return false;
    if ('serviceWorker' in navigator) {
      try {
        if (!pendingRegistration) pendingRegistration = activeRegistration();
        const registration = await pendingRegistration;
        await registration.showNotification('EduEstudos', { body, tag });
        return true;
      } catch {
        pendingRegistration = null;
      }
    }
    try {
      new Notification('EduEstudos', { body, tag });
      return true;
    } catch {
      return false;
    }
  }

  async function handleDeviceButton(event) {
    const button = document.getElementById('task-notification-toggle');
    const testButton = document.getElementById('task-notification-test');
    const testOnly = event.currentTarget === testButton;
    button.disabled = true;
    testButton.disabled = true;
    try {
      const state = app.storage.getSharedState();
      let permission = permissionState();
      if (setupHint(permission)) {
        updateButton();
        return;
      }
      if (!testOnly && state.deviceReminders && permission === 'granted') {
        state.deviceReminders = false;
        app.storage.saveStoredState(state);
        updateButton('Notificações do dispositivo desativadas.');
        return;
      }
      if (permission === 'default') {
        // O navegador exige que a solicitação aconteça diretamente no toque.
        updateButton('Toque em Permitir no pedido do navegador. Se o pedido não aparecer, confira as permissões deste site junto à barra de endereço.');
        permission = await window.Notification.requestPermission();
      }
      if (permission !== 'granted') {
        updateButton(permission === 'denied' ? blockedHint : 'A permissão continua pendente. Toque novamente em Ativar e confira o pedido junto à barra de endereço.');
        return;
      }
      updateButton('Enviando uma notificação de teste…');
      if (!await notifyDevice(testBody)) {
        updateButton(failedHint);
        return;
      }
      if (!state.deviceReminders) {
        state.deviceReminders = true;
        app.storage.saveStoredState(state);
      }
      updateButton(testHint);
    } catch {
      updateButton('Não foi possível concluir a ativação. Confira as permissões do site no navegador e tente outra vez.');
    } finally {
      button.disabled = false;
      testButton.disabled = false;
    }
  }

  function showReminder(message) {
    const panel = document.getElementById('task-reminder');
    const text = document.getElementById('task-reminder-message');
    text.textContent = panel.hidden || !text.textContent ? message : text.textContent + '\n' + message;
    panel.hidden = false;
  }

  function playReminderSound() {
    if (!endSoundEnabled) return false;
    if (playEndSound()) return true;
    endSoundEnabled = false;
    updateSoundButton('O navegador pausou o áudio. Toque em “Ativar e testar apito” para ligar de novo.');
    return false;
  }

  async function sendReminderToDevice(message, tag) {
    const sent = await notifyDevice(message, tag);
    if (!sent) updateButton(permissionState() === 'denied' ? blockedHint : failedHint);
    return sent;
  }

function avisarFim(message, tag) {
  showReminder(message);
  if (app.storage.getSharedState().deviceReminders) {
    void sendReminderToDevice(message, tag);
  }
  playReminderSound();
}

function focusFinished(sessionId) {
  avisarFim('Foco concluído! Hora de fazer uma pausa.', 'focus-finished-' + sessionId);
}

function breakFinished(endsAt) {
  avisarFim('Pausa concluída! Hora de voltar ao foco.', 'focus-finished-break-' + endsAt);
}

  async function testFocusAlert(event) {
    const button = event.currentTarget;
    const feedback = document.getElementById('focus-alert-feedback');
    const settings = document.getElementById('focus-device-settings');
    const message = 'Teste do aviso de fim do Foco.';
    button.disabled = true;
    feedback.hidden = false;
    try {
      showReminder(message);
      const sound = playReminderSound() ? 'Apito tocado.' : AudioContext
        ? 'Apito desligado ou pausado. Use “Ativar e testar apito”.'
        : 'O apito está indisponível neste navegador.';
      feedback.textContent = 'Aviso na tela exibido. ' + sound;
      const setup = setupHint(permissionState());
      const enabled = app.storage.getSharedState().deviceReminders;
      const sent = !setup && enabled && await sendReminderToDevice(message, 'focus-finished-test');
      settings.hidden = Boolean(sent);
      const device = sent ? 'Notificação enviada. Confira a central de notificações.'
        : setup || (enabled ? 'O navegador não enviou a notificação.' : 'As notificações do dispositivo estão desligadas.');
      feedback.textContent += ' ' + device;
    } finally {
      button.disabled = false;
    }
  }

  function check() {
    const now = Date.now();
    const since = lastCheck;
    lastCheck = now;
    // Leia o último salvamento: outra aba pode ter concluído ou reagendado a tarefa.
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(app.storage.STORAGE_KEY));
    } catch {
      return;
    }
    if (!Array.isArray(saved?.tasks)) return;
    const messages = [];
    let endDue = false;
    for (const task of saved.tasks) {
      if (!task || task.completed) continue;
      for (const [field, label] of [['startsAt', 'Hora de começar'], ['endsAt', 'Horário de término']]) {
        const at = Date.parse(task[field]);
        if (!(at > since && at <= now)) continue;
        const message = label + ': ' + task.title;
        messages.push(message);
        if (field === 'endsAt') endDue = true;
        if (saved.deviceReminders) {
          void sendReminderToDevice(message, task.id + '-' + field + '-' + at);
        }
      }
    }
    if (!messages.length) return;
    showReminder(messages.join('\n'));
    if (endDue) playReminderSound();
  }

  function init() {
    if (initialized) return;
    initialized = true;
    lastCheck = Date.now();
    const button = document.getElementById('task-notification-toggle');
    button.addEventListener('click', handleDeviceButton);
    document.getElementById('task-notification-test').addEventListener('click', handleDeviceButton);
    document.getElementById('focus-alert-test').addEventListener('click', testFocusAlert);
    if (AudioContext) {
      for (const section of soundControls) {
        const soundButton = document.getElementById(section + '-end-sound-toggle');
        soundButton.hidden = false;
        soundButton.addEventListener('click', toggleEndSound);
      }
      updateSoundButton('O apito vale para tarefas e para o Foco. Para ouvir na hora, mantenha esta aba aberta e visível.');
    }
    document.getElementById('task-reminder-dismiss').addEventListener('click', () => {
      document.getElementById('task-reminder').hidden = true;
    });
    updateButton();
    window.setInterval(check, 5000);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (permissionState() !== lastPermission) updateButton();
      check();
    });
  }
  app.notifications = { init, focusFinished };
})();
