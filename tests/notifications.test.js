import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const source = await Deno.readTextFile(new URL('../js/ui/notifications.js', import.meta.url));

function setup({ permission = 'default', answer = 'granted', embedded = false, fail = false, iphone = false, audio = false } = {}) {
  const elements = new Map();
  function element(name) {
    if (!elements.has(name)) {
      elements.set(name, {
        addEventListener(type, fn) { this[type] = fn; },
      });
    }
    return elements.get(name);
  }
  const state = { deviceReminders: false };
  const shown = [];
  let played = 0;
  let now = 1000;
  let tick;
  const tasks = [];
  let prompts = 0;
  class MobileNotification {
    constructor() { throw new Error('Use o serviço de notificações neste celular.'); }
    static permission = permission;
    static requestPermission() {
      prompts++;
      this.permission = answer;
      return Promise.resolve(answer);
    }
  }
  const registration = {
    async showNotification(title, options) {
      if (fail) throw new Error('Falha do serviço');
      shown.push({ title, ...options });
    },
  };
  const window = {
    eduEstudos: { storage: { STORAGE_KEY: 'state', getSharedState: () => state, saveStoredState() {} } },
    Notification: MobileNotification, isSecureContext: true, setInterval(fn) { tick = fn; }, setTimeout, clearTimeout,
  };
  if (audio) {
    const param = { setValueAtTime() {}, linearRampToValueAtTime() {} };
    window.AudioContext = class {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      async resume() { this.state = 'running'; }
      createGain() { return { gain: param, connect() {}, disconnect() {} }; }
      createOscillator() {
        return { frequency: param, connect() {}, disconnect() {}, start() { played++; }, stop() {} };
      }
    };
  }
  window.top = embedded ? {} : window;
  const document = { getElementById: element, addEventListener() {} };
  const navigator = {
    userAgent: iphone ? 'iPhone' : 'Android', serviceWorker: {
      register: async () => registration, ready: Promise.resolve(registration),
    },
  };
  const localStorage = { getItem: () => JSON.stringify({ ...state, tasks }) };
  class Clock extends Date {
    static now() { return now; }
  }
  runInNewContext(source, { window, document, navigator, Notification: MobileNotification, localStorage, Date: Clock });
  window.eduEstudos.notifications.init();
  const toggle = element('task-notification-toggle');
  const testButton = element('task-notification-test');
  return {
    toggle, testButton, shown, state, prompts: () => prompts,
    click: (button = toggle) => button.click({ currentTarget: button }),
    hint: () => element('task-notification-info').textContent,
    openLink: element('task-notification-open'),
    soundButton: element('task-end-sound-toggle'),
    focusSoundButton: element('focus-end-sound-toggle'),
    focusTestButton: element('focus-alert-test'),
    focusFeedback: element('focus-alert-feedback'),
    focusDeviceSettings: element('focus-device-settings'),
    focusFinished: window.eduEstudos.notifications.focusFinished,
    reminder: element('task-reminder-message'),
    played: () => played,
    tasks,
    advanceTo(time) { now = time; tick(); },
  };
}

Deno.test('o toque pede permissão imediatamente, testa o serviço e permite testar outra vez', async () => {
  const page = setup();
  const enabling = page.click();
  assert.equal(page.prompts(), 1);
  assert.equal(page.state.deviceReminders, false);
  await enabling;
  assert.equal(page.shown[0].body, 'Notificação de teste do EduEstudos.');
  assert.equal(page.state.deviceReminders, true);
  assert.equal(page.testButton.hidden, false);
  await page.click(page.testButton);
  assert.equal(page.shown.length, 2);
  assert.equal(page.prompts(), 1);
  await page.click();
  assert.equal(page.state.deviceReminders, false);
  assert.equal(page.testButton.hidden, true);
});

Deno.test('permissões bloqueadas ou dispensadas mostram orientações e permitem nova tentativa', async () => {
  const blocked = setup({ permission: 'denied' });
  await blocked.click();
  assert.equal(blocked.prompts(), 0);
  assert.match(blocked.hint(), /permissões deste site/);
  const dismissed = setup({ answer: 'default' });
  await dismissed.click();
  assert.match(dismissed.hint(), /pendente/);
  assert.equal(dismissed.toggle.disabled, false);
  assert.equal(dismissed.shown.length, 0);
  assert.equal(dismissed.state.deviceReminders, false);
});

Deno.test('o app só confirma a ativação após o serviço aceitar a notificação de teste', async () => {
  const page = setup({ permission: 'granted', fail: true });
  await page.click();
  assert.equal(page.prompts(), 0);
  assert.equal(page.state.deviceReminders, false);
  assert.match(page.hint(), /não conseguiu enviar/);
  assert.equal(page.toggle.disabled, false);
});

Deno.test('prévia incorporada oferece outra aba e o iPhone orienta abrir pela Tela de Início', () => {
  const frame = setup({ embedded: true });
  assert.equal(frame.openLink.hidden, false);
  assert.equal(frame.toggle.hidden, true);
  assert.match(frame.hint(), /outra aba/);
  assert.match(setup({ iphone: true }).hint(), /Tela de Início/);
});

Deno.test('apito toca no teste e no término de uma tarefa em aberto, mesmo sem permissão de notificação', async () => {
  const page = setup({ audio: true, permission: 'denied' });
  page.tasks.push({ title: 'Ler', startsAt: new Date(2000).toISOString(), endsAt: new Date(3000).toISOString() });
  page.tasks.push({ title: 'Concluída', completed: true, endsAt: new Date(4000).toISOString() });
  page.tasks.push({ title: 'Escrever', endsAt: new Date(5000).toISOString() });

  await page.click(page.soundButton);
  assert.equal(page.played(), 1);
  page.advanceTo(2000);
  assert.equal(page.played(), 1);
  page.advanceTo(3000);
  assert.match(page.reminder.textContent, /Horário de término: Ler/);
  assert.equal(page.played(), 2);
  page.advanceTo(4000);
  assert.equal(page.played(), 2);
  await page.click(page.soundButton);
  page.advanceTo(5000);
  assert.match(page.reminder.textContent, /Horário de término: Escrever/);
  assert.equal(page.played(), 2);
  assert.equal(page.shown.length, 0);
});

Deno.test('fim do foco mostra o aviso, reaproveita o apito e envia a notificação para o dispositivo', async () => {
  const page = setup({ audio: true, permission: 'granted' });
  await page.click(page.focusSoundButton);
  assert.equal(page.soundButton.textContent, 'Desativar apito');
  page.state.deviceReminders = true;
  page.focusFinished('session-25');
  assert.match(page.reminder.textContent, /Foco concluído/);
  assert.equal(page.played(), 2);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(page.shown.length, 1);
  assert.equal(page.shown[0].tag, 'focus-finished-session-25');
});

Deno.test('teste do Foco informa o estado de cada aviso e oferece acesso às configurações', async () => {
  const page = setup({ audio: true, permission: 'granted' });
  await page.click(page.focusTestButton);
  assert.match(page.reminder.textContent, /Teste do aviso de fim do Foco/);
  assert.match(page.focusFeedback.textContent, /Apito desligado/);
  assert.match(page.focusFeedback.textContent, /notificações do dispositivo estão desligadas/);
  assert.equal(page.focusDeviceSettings.hidden, false);
  await page.click(page.focusSoundButton);
  await page.click();
  await page.click(page.focusTestButton);
  assert.equal(page.played(), 2);
  assert.equal(page.shown.at(-1).tag, 'focus-finished-test');
  assert.match(page.focusFeedback.textContent, /Apito tocado.*Notificação enviada/);
  assert.equal(page.focusDeviceSettings.hidden, true);
});
