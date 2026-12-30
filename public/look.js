// Theme and light before the first line is drawn, so that nothing flashes. Stored by saveLook in src/ui/look.ts.
(function () {
  var root = document.documentElement;
  var kept = null;
  try { kept = JSON.parse(localStorage.getItem('look')); } catch (error) { kept = null; }
  var theme = kept && /^(charcoal|rosewood|gold)$/.test(kept.theme) ? kept.theme : 'charcoal';
  var light = kept && /^(night|day|auto)$/.test(kept.light) ? kept.light : 'night';
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-rule', theme === 'gold' ? '1' : '0');
  root.setAttribute('data-light', light === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'day' : 'night') : light);
})();
