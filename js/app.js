(function () {
  if (typeof document === 'undefined') {
    return;
  }

  function start() {
    const storage = window.eduEstudos?.storage;
    if (storage?.getSharedState) {
      storage.getSharedState();
    }

    if (storage?.hasLoadError?.()) {
      window.eduEstudos?.privacyNotice?.init();
      return;
    }

    const themeToggle = document.getElementById('theme-toggle');
    if (themeToggle && storage) {
      const state = storage.getSharedState();
      const applyTheme = () => {
        document.documentElement.dataset.theme = state.theme;
        themeToggle.setAttribute('aria-pressed', String(state.theme === 'dark'));
      };
      applyTheme();
      themeToggle.addEventListener('click', () => {
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
        try {
          storage.saveStoredState(state);
        } catch (error) {
          console.error('Não foi possível salvar o tema.', error);
        }
        applyTheme();
      });
    }

    window.eduEstudos?.notifications?.init();

    if (window.eduEstudos && typeof window.eduEstudos.tasks?.init === 'function') {
      window.eduEstudos.tasks.init();
    }
    window.eduEstudos?.agenda?.init();

    if (window.eduEstudos && typeof window.eduEstudos.focus?.init === 'function') {
      window.eduEstudos.focus.init();
    }

    if (window.eduEstudos && typeof window.eduEstudos.progression?.init === 'function') {
      window.eduEstudos.progression.init();
    }

    if (window.eduEstudos && typeof window.eduEstudos.shop?.init === 'function') {
      window.eduEstudos.shop.init();
    }

    if (window.eduEstudos && typeof window.eduEstudos.missions?.init === 'function') {
      window.eduEstudos.missions.init();
    }

    if (window.eduEstudos && typeof window.eduEstudos.parentSummary?.init === 'function') {
      window.eduEstudos.parentSummary.init();
    }

    if (window.eduEstudos && typeof window.eduEstudos.privacyNotice?.init === 'function') {
      window.eduEstudos.privacyNotice.init();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
