(() => {
  try {
    const stored = window.localStorage.getItem('sadaka.theme');
    const pref = stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const dark = pref === 'dark' || (pref === 'system' && systemDark);
    document.documentElement.dataset.themePref = pref;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  } catch (error) {
    document.documentElement.dataset.theme = 'light';
  }
})();
