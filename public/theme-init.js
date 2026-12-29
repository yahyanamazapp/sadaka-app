(() => {
  try {
    const stored = window.localStorage.getItem('sadaka.theme');
    const pref = stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const dark = pref === 'dark' || (pref === 'system' && systemDark);
    document.documentElement.dataset.themePref = pref;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const path = window.location.pathname;
    const file = path.slice(path.lastIndexOf('/') + 1);
    const isMainPage = file === '' || file === 'index.html';
    if (isMainPage && window.localStorage.getItem('sadaka.largeFont') === '1') {
      document.documentElement.dataset.font = 'large';
    }
  } catch (error) {
    document.documentElement.dataset.theme = 'light';
  }
})();
