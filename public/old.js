// Runs before everything else and must stay in the oldest JavaScript there is. The two texts are old.title and old.why in copy/strings.json.
(function () {
  var found = /Chrom(?:e|ium)\/(\d+)/.exec(navigator.userAgent);
  if (found && Number(found[1]) < 140) {
    document.documentElement.setAttribute('data-app', 'old-webview');
    document.addEventListener('DOMContentLoaded', function () {
      var title = document.createElement('h1');
      var why = document.createElement('p');
      title.textContent = 'This phone\'s web view is too old';
      why.textContent = 'Update “Android System WebView” in the Play Store, then open the app again. Your lessons are safe.';
      document.body.textContent = '';
      document.body.appendChild(title);
      document.body.appendChild(why);
      document.body.style.cssText = 'margin:0;padding:96px 24px;background:#111013;color:#F6F2EC;font:18px/1.5 sans-serif';
    });
  }
})();
