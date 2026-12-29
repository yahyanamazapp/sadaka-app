(function () {
  const raw = String(window.SADAKA_METRIKA_ID || '').trim();
  if (!/^\d{1,12}$/.test(raw)) return;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) return;

  window.ym =
    window.ym ||
    function () {
      (window.ym.a = window.ym.a || []).push(arguments);
    };
  window.ym.l = 1 * new Date();

  if (!document.querySelector('script[src^="https://mc.yandex.ru/metrika/tag.js"]')) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://mc.yandex.ru/metrika/tag.js?id=${id}`;
    document.head.appendChild(script);
  }

  window.ym(id, 'init', {
    clickmap: true,
    trackLinks: true,
    accurateTrackBounce: true,
  });
})();
