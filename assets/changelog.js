/* Changelog page: the build writes the releases into the page; this asks GitHub for newer ones,
   so a release shows up without waiting for a rebuild. */
(function () {
  'use strict';
  var REPO = 'abhishakec/archistry';
  var list = document.getElementById('rel-list');
  var card = document.getElementById('rel-card');
  var root = document.documentElement;

  /* theme + menu, same behaviour as the home page */
  var themeBtn = document.getElementById('theme');
  function themeLabel() { if (themeBtn) themeBtn.setAttribute('aria-label', 'Switch to ' + ((root.dataset.theme || 'light') === 'dark' ? 'light' : 'dark') + ' theme'); }
  themeLabel();
  if (themeBtn) themeBtn.addEventListener('click', function () {
    var next = (root.dataset.theme || 'light') === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next; themeLabel();
    try { localStorage.setItem('archistry-theme', next); } catch (e) { /* storage can be blocked */ }
  });
  var menuBtn = document.querySelector('.menu-btn'), links = document.getElementById('nav-links');
  if (menuBtn && links) {
    menuBtn.addEventListener('click', function () {
      var open = links.dataset.open === 'true';
      links.dataset.open = open ? 'false' : 'true';
      menuBtn.setAttribute('aria-expanded', open ? 'false' : 'true');
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && links.dataset.open === 'true') { links.dataset.open = 'false'; menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.focus(); } });
    links.addEventListener('click', function (e) { if (e.target.closest('a')) { links.dataset.open = 'false'; menuBtn.setAttribute('aria-expanded', 'false'); } });
  }

  /* the build has written the card and the list; ask GitHub once and draw again only when something changed */
  function show(rel) {
    if (!rel.length || RELEASES.sig(rel) === list.dataset.sig) return;
    list.dataset.sig = RELEASES.sig(rel); list.innerHTML = RELEASES.list(rel); card.innerHTML = RELEASES.card(rel);
    var t = location.hash && document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView();
  }
  fetch('https://api.github.com/repos/' + REPO + '/releases?per_page=100', { headers: { Accept: 'application/vnd.github.html+json' } })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (rows) { show(RELEASES.from(rows)); })
    .catch(function () { /* the release data of the build stays */ });
})();
