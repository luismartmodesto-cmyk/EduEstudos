// Exibe lembretes locais em navegadores móveis. A página controla os horários.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const home = new URL('./', self.registration.scope);
  const isFocus = event.notification.tag.startsWith('focus-finished-');
  const destination = new URL(isFocus ? '#foco' : '#tarefas', home).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const appWindow = windows.find((client) => {
      const page = new URL(client.url);
      return page.origin === home.origin && (page.pathname === home.pathname || page.pathname === home.pathname + 'index.html');
    });
    if (appWindow) {
      const target = isFocus && appWindow.url !== destination
        ? await appWindow.navigate(destination)
        : appWindow;
      return (target || appWindow).focus();
    }
    return self.clients.openWindow(destination);
  })());
});
