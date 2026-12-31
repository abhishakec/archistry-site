/* Archistry site behaviour. Plain JS, no dependencies. Reads window.ARCHISTRY (data.js, written by the build).
   Respects prefers-reduced-motion: the connectors rest and nothing slides. */
(function () {
  'use strict';
  var D = window.ARCHISTRY || { stages: [], types: [] };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement;
  var dark = function () { return root.dataset.theme === 'dark'; };
  var byName = {}; D.types.forEach(function (t) { byName[t.name] = t; });
  var label = function (n) { return byName[n].label; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); };

  /* ---------- theme ---------- */
  var themeBtn = $('#theme');
  function themeLabel() { if (themeBtn) themeBtn.setAttribute('aria-label', 'Switch to ' + (dark() ? 'light' : 'dark') + ' theme'); }
  if (themeBtn) themeBtn.addEventListener('click', function () {
    root.dataset.theme = dark() ? 'light' : 'dark'; themeLabel();
    try { localStorage.setItem('archistry-theme', root.dataset.theme); } catch (e) { /* storage can be blocked */ }
    document.dispatchEvent(new Event('themechange'));
  });
  themeLabel();

  /* ---------- nav ---------- */
  var menuBtn = $('.menu-btn'), links = $('#nav-links');
  function menu(open) { links.dataset.open = open; menuBtn.setAttribute('aria-expanded', open); }
  if (menuBtn && links) {
    menuBtn.addEventListener('click', function () { menu(links.dataset.open !== 'true'); });
    links.addEventListener('click', function (e) { if (e.target.closest('a')) menu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && links.dataset.open === 'true') { menu(false); menuBtn.focus(); } });
  }
  var navLinks = $$('.nav__links a[href^="#"]');
  if ('IntersectionObserver' in window && navLinks.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        navLinks.forEach(function (a) { if (a.getAttribute('href') === '#' + en.target.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main > section[id]').forEach(function (s) { io.observe(s); });
  }

  /* ---------- copy buttons ---------- */
  var said = document.createElement('p'); said.className = 'sr'; said.setAttribute('role', 'status'); ($('main .wrap') || document.body).appendChild(said);
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy-from], [data-copy]'); if (!b) return;
    var src = $(b.getAttribute('data-copy-from') || 'none'), text = b.dataset.copy || (src ? (src.dataset.plain || src.textContent) : '');
    function ok() {
      var span = $('span', b), idle = b.dataset.idle || (b.dataset.idle = span.textContent); b.dataset.done = 'true'; span.textContent = 'Copied'; said.textContent = 'Copied';
      setTimeout(function () { b.dataset.done = 'false'; span.textContent = idle; said.textContent = ''; }, 1600);
    }
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { if (document.execCommand('copy')) ok(); } catch (err) { /* nothing else to try */ }
      ta.remove(); b.focus();
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(ok, fallback); else fallback();
  });

  /* ---------- the editor window: a real Archistry page in a frame. It is inert until its button is pressed, so the
     wheel and the keyboard only belong to it when asked. It loads as the section comes near. ---------- */
  function liveWindow(btn, view, src, title, peek, tour) {
    if (!btn || !view) return;
    var span = $('span', btn), idle = span.textContent, frame = null, on = false, shown = false, spots = null;
    function page() { try { return frame.contentWindow.SFD; } catch (e) { return null; } } // file:// keeps frames apart
    function paint() { var p = page(); if (p) { p.setTheme(dark() ? 'dark' : 'light'); frame.contentDocument.documentElement.style.colorScheme = dark() ? 'dark' : 'light'; } }
    function mark() { frame.inert = !on; view.classList.toggle('is-live', on); btn.setAttribute('aria-pressed', on); span.textContent = on ? 'Close live view' : idle; if (on && spots) spots.close(); }
    /* the whole diagram, centred in the room the panel leaves: what "Fit to window" does */
    function crop() {
      var w = frame.contentWindow, p = page(), d = frame.contentDocument, ins = d.getElementById('inspector').getBoundingClientRect();
      var e = p.state.last.viewBox, box = d.getElementById('stage').getBoundingClientRect();
      var free = ins.width && ins.left < box.right - 1 ? ins.left - box.left : box.width; // on a narrow frame the panel lies over the drawing
      if (!(free > 120)) return;
      var k = Math.min((free - 60) / e[2], (box.height - 60) / e[3], 1), v = p.state.view;
      v.k = k; v.x = e[0] - (free / k - e[2]) / 2; v.y = e[1] - (box.height / k - e[3]) / 2;
      w.dispatchEvent(new w.Event('resize')); // the viewer redraws from its own state
    }
    function ready() { view.classList.add('is-ready'); shown = true; }
    function stage() { crop(); ready(); if (tour && !spots) spots = hotspots(view, frame); if (spots) spots.place(); }
    /* after a visit the editor goes back to the view the dots point at; the visitor's edits stay */
    function rest() {
      var p = page(); if (!p || !peek || !shown) return;
      p.setEditing(true); p.select(peek); var tab = $('.ip-tab', frame.contentDocument); if (tab) tab.click();
      frame.contentDocument.getElementById('inspector').scrollTop = 0; stage();
    }
    function settle() {
      var p = page(), w = frame.contentWindow;
      if (!p || !peek) { ready(); return; }
      p.select(peek);
      if (!w.ResizeObserver) { stage(); return; }
      /* made after the viewer's own observer, so it runs after it: on the first layout, when the panel opens and on a resize */
      new w.ResizeObserver(function () { if (!on || !shown) stage(); }).observe(frame.contentDocument.getElementById('stage'));
    }
    function load() {
      if (frame) return;
      frame = document.createElement('iframe'); frame.title = title; frame.src = src;
      frame.addEventListener('load', function () { paint(); settle(); if (!on) keepOut(window.scrollY); });
      mark(); view.appendChild(frame);
    }
    /* the page inside may focus its own field while it opens: give the focus and the scroll position back */
    function keepOut(y) { try { frame.contentDocument.scrollingElement.scrollTop = 0; } catch (e) { /* file:// */ } if (document.activeElement === frame) { frame.blur(); window.scrollTo({ top: y, behavior: 'instant' }); } }
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', function () {
      if (window.innerWidth < 760 || window.innerHeight < 500) { window.open(src, '_blank', 'noopener'); return; } // a phone gets the whole screen
      on = !on; load(); mark(); if (!on) rest(); // while it is live the zoom is the visitor's
    });
    document.addEventListener('themechange', function () { if (frame) paint(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && on) btn.click(); });
    var net = navigator.connection || {};
    if (peek && window.innerWidth >= 1000 && 'IntersectionObserver' in window && !net.saveData && location.protocol !== 'file:') {
      view.classList.add('is-framed'); // the still picture leaves room for the toolbar
      new IntersectionObserver(function (en, o) { if (en[0].isIntersecting) { o.disconnect(); load(); } }, { rootMargin: '200px' }).observe(view);
    }
  }
  /* ---------- a dot on the editor for each feature of the carousel; they go when the editor is live ---------- */
  function hotspots(view, frame) {
    var cards = $$('#reel-list > [data-at]'), n = cards.length, dots = [], open = -1, layer = document.createElement('div');
    layer.className = 'spots'; layer.setAttribute('role', 'group'); layer.setAttribute('aria-label', 'Where each editor feature is');
    cards.forEach(function (c, i) {
      var d = dots.filter(function (x) { return x.at === c.dataset.at; })[0];
      if (d) { d.of.push(i); return; }
      var b = document.createElement('button'); b.type = 'button'; b.className = 'spot'; b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'spot-card');
      dots.push({ at: c.dataset.at, of: [i], el: b }); layer.appendChild(b);
    });
    var card = document.createElement('div'); card.className = 'spot-card'; card.id = 'spot-card'; card.tabIndex = -1; card.hidden = true; card.setAttribute('role', 'group'); card.setAttribute('aria-labelledby', 'spot-t');
    var go = $$('.reel__go', $('#reel')).map(function (x) { return $('svg', x).outerHTML; });
    card.innerHTML = '<div class="spot-card__b" aria-live="polite"><span class="get__i"></span><b id="spot-t"></b><p></p><small></small><span class="get__tag"></span></div><div class="spot-card__f"><span></span><button type="button" aria-label="Previous feature">' + go[0] + '</button><button type="button" aria-label="Next feature">' + go[1] + '</button></div>';
    layer.appendChild(card); view.appendChild(layer);
    function dotOf(i) { return dots.filter(function (d) { return d.of.indexOf(i) > -1; })[0]; }
    /* data-at: "#id" or ".class" is a control of the editor, "=name" a box of the drawing; then the point on it, in per cent */
    function point(at) { return at.split('|').reduce(function (p, one) { return p || spot(one); }, null); } // the second place is for a window too low for the first
    function spot(at) {
      var f = at.split(' '), px = f[1] / 100, py = f[2] / 100, d = frame.contentDocument, r, v, o;
      if (f[0].charAt(0) !== '=') { r = $(f[0], d); r = r && r.getBoundingClientRect(); return r && r.width && r.bottom < view.clientHeight - 30 ? { x: r.left + r.width * px, y: r.top + r.height * py } : null; }
      v = frame.contentWindow.SFD.state; r = v.last.bounds.get(f[0].slice(1)); o = d.getElementById('stage').getBoundingClientRect();
      return r ? { x: o.left + (r.x + r.w * px - v.view.x) * v.view.k, y: o.top + (r.y + r.h * py - v.view.y) * v.view.k } : null;
    }
    function place() {
      dots.forEach(function (d) {
        var p = point(d.at); d.p = p; d.el.hidden = !p; if (!p) return;
        d.el.style.left = p.x + 'px'; d.el.style.top = p.y + 'px';
      });
      if (open > -1) show(open);
    }
    function show(i) {
      var c = cards[i], d = dotOf(i), p = d.p, W = view.clientWidth, H = view.clientHeight;
      if (!p) { close(); return; }
      open = i; card.hidden = false; card.dataset.c = c.dataset.c;
      $('.get__i', card).innerHTML = $('.get__i', c).innerHTML; $('b', card).textContent = $('h3', c).textContent; $('p', card).textContent = $('p', c).textContent;
      $('small', card).textContent = c.dataset.note || ''; $('.get__tag', card).textContent = $('.get__tag', c).textContent; $('.spot-card__f span', card).textContent = (i + 1) + ' of ' + n;
      dots.forEach(function (x) { x.el.setAttribute('aria-expanded', x === d); });
      var w = card.offsetWidth, h = card.offsetHeight, below = p.y + 22 + h <= H - 8;
      card.style.left = Math.max(8, Math.min(W - w - 8, p.x - w / 2)) + 'px'; card.style.top = (below ? p.y + 22 : Math.max(8, p.y - 22 - h)) + 'px';
    }
    function close(back) { if (open < 0) return; var d = dotOf(open); open = -1; card.hidden = true; d.el.setAttribute('aria-expanded', 'false'); if (back) d.el.focus(); }
    function step(by) { var i = open; do { i = (i + by + n) % n; } while (!dotOf(i).p && i !== open); show(i); }
    dots.forEach(function (d) {
      var t = $('h3', cards[d.of[0]]).textContent; d.el.setAttribute('aria-label', d.of.length > 1 ? t + ', and ' + (d.of.length - 1) + ' more' : t);
      d.el.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && d.of.indexOf(open) < 0) show(d.of[0]); });
      d.el.addEventListener('click', function (e) { if (d.of.indexOf(open) < 0) show(d.of[0]); if (!e.detail) card.focus({ preventScroll: true }); });
      d.of.forEach(function (i) { cards[i].addEventListener('pointerenter', function () { d.el.classList.add('is-hot'); }); cards[i].addEventListener('pointerleave', function () { d.el.classList.remove('is-hot'); }); });
    });
    var arrows = $$('.spot-card__f button', card); arrows[0].addEventListener('click', function () { step(-1); }); arrows[1].addEventListener('click', function () { step(1); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open > -1) close(layer.contains(document.activeElement)); });
    document.addEventListener('pointerdown', function (e) { if (open > -1 && !e.target.closest('.spot, .spot-card')) close(); });
    return { place: place, close: close };
  }
  var ev = $('#edit-view'); if (ev) liveWindow($('#edit-live'), ev, ev.dataset.src, ev.dataset.title, ev.dataset.select, true);

  /* ---------- editor features: the arrows move one screenful; a swipe or the arrow keys work too ---------- */
  (function () {
    var list = $('#reel-list'); if (!list) return;
    var box = $('#reel'), prev = $('.reel__go--prev', box), next = $('.reel__go--next', box), n = $('#reel-n'), all = list.children.length, t = 0, goal = null;
    function step() { return list.children[1].getBoundingClientRect().left - list.children[0].getBoundingClientRect().left; } // not rounded: columns have fractions
    function seen() { return Math.max(1, Math.round(list.clientWidth / step())); }
    function at() { return Math.round(list.scrollLeft / step()); }
    function paint(i) {
      var last = Math.min(all, i + seen());
      n.textContent = (seen() > 1 ? (i + 1) + ' to ' + last : i + 1) + ' of ' + all;
      prev.setAttribute('aria-disabled', i <= 0); next.setAttribute('aria-disabled', last >= all);
    }
    function go(d) {
      var i = Math.max(0, Math.min(all - seen(), (goal === null ? at() : goal) + d * seen()));
      goal = i; paint(i); list.scrollTo({ left: i * step(), behavior: reduce ? 'auto' : 'smooth' }); settle();
    }
    function settle() { clearTimeout(t); t = setTimeout(function () { goal = null; paint(at()); }, 160); }
    prev.addEventListener('click', function () { go(-1); }); next.addEventListener('click', function () { go(1); });
    list.addEventListener('keydown', function (e) { var d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(d); } });
    list.addEventListener('scroll', settle, { passive: true }); window.addEventListener('resize', settle);
    prev.hidden = next.hidden = n.hidden = false; paint(0);
  })();

  /* ---------- a light picture first, then the drawing itself ---------- */
  /* swaps the picture for the SVG once that is ready to paint, so nothing blinks; a newer wish wins */
  function sharpen(img, src) {
    if (img.dataset.want === src) return; img.dataset.want = src;
    var next = new Image(); next.src = src;
    (next.decode ? next.decode() : Promise.resolve()).then(function () { if (img.dataset.want !== src) return; $$('source', img.parentNode).forEach(function (x) { x.remove(); }); img.removeAttribute('srcset'); img.removeAttribute('sizes'); img.src = src; }, function () { delete img.dataset.want; });
  }

  /* once the page has loaded and the browser is free */
  function later(fn) {
    function soon() { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1500 }); else setTimeout(fn, 300); }
    if (document.readyState === 'complete') soon(); else addEventListener('load', soon);
  }

  /* ---------- guide pages: the big diagram, in the theme in use ---------- */
  if ($('.guide__win')) later(function () {
    function show() { $$('.guide__win img').forEach(function (i) { if (i.offsetWidth) sharpen(i, i.dataset.svg); }); }
    show(); document.addEventListener('themechange', show);
  });

  /* ---------- hero: pause the moving connectors ---------- */
  (function pause() {
    var b = $('#hero-pause'); if (!b) return;
    if (reduce) { b.hidden = true; return; }
    b.addEventListener('click', function () {
      var on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on);
      b.setAttribute('aria-label', on ? 'Move the connectors' : 'Pause the moving connectors');
      $('use', b).setAttribute('href', on ? '#i-play' : '#i-pause');
      $$('#hero-view img').forEach(function (i) { i.src = on ? i.dataset.static : i.dataset.flow; });
    });
  })();

  /* ---------- roving focus for tab rows ---------- */
  function rove(box, sel, keys, go) {
    box.addEventListener('keydown', function (e) {
      var all = $$(sel, box), i = all.indexOf(document.activeElement), d = keys[e.key];
      if (i < 0 || !d) return; e.preventDefault(); go(all[(i + d + all.length) % all.length]);
    });
  }

  /* ---------- explorer ---------- */
  (function explorer() {
    var stagesEl = $('#stages'); if (!stagesEl || !D.types.length) return;
    var typesEl = $('#types'), q = $('#q'), view = $('#d-view');
    var st = { stage: D.stages[0], name: '' }, counts = {};
    D.types.forEach(function (t) { counts[t.stage] = (counts[t.stage] || 0) + 1; });
    stagesEl.innerHTML = D.stages.map(function (s) { return '<button class="tab" type="button" role="tab" id="tab-' + s + '" aria-controls="types-panel" data-s="' + s + '"><small>' + counts[s] + '</small>' + s + '</button>'; }).join('');

    function visible() {
      var w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (!w.length) return D.types.filter(function (t) { return t.stage === st.stage; });
      return D.types.filter(function (t) { var h = (t.name + ' ' + label(t.name) + ' ' + t.question + ' ' + t.ask + ' ' + t.aliases.join(' ')).toLowerCase(); return w.every(function (x) { return h.indexOf(x) > -1; }); });
    }
    function picture(t) {
      var k = 'style="--cw:' + (t.w - 50) + ';--ch:' + (t.h - 50) + '" width="' + t.w + '" height="' + t.h + '" loading="lazy" decoding="async" alt="' + esc(label(t.name)) + ' example. ' + esc(t.question) + '"';
      return ['', '-dark'].map(function (x) { return '<img class="on-' + (x ? 'dark' : 'light') + '" src="cards/' + t.name + x + '@2x.webp" data-svg="pics/' + t.name + x + '.svg" ' + k + '>'; }).join('');
    }
    /* every diagram fills the window from its top left corner; the side that runs out is cut and fades. Shown whole: nearly the same shape, and the defect lifecycle, which is so long that a cut leaves only its start */
    function fill() {
      var t = byName[view.dataset.n], box = view.getBoundingClientRect(); if (!t || !box.width) return;
      var pad = 2 * parseFloat(getComputedStyle(view).getPropertyValue('--in')) || 0, wide = (box.width - pad) / (t.w - 50), high = (box.height - pad) / (t.h - 50);
      view.dataset.cut = t.name === 'defect-lifecycle' || Math.min(wide, high) / Math.max(wide, high) > .94 ? '' : wide > high ? 'bottom' : 'right';
    }
    if (window.ResizeObserver) new ResizeObserver(fill).observe(view); else addEventListener('resize', fill);
    function render() {
      var items = visible(), searching = !!q.value.trim();
      $$('.tab', stagesEl).forEach(function (b, i) { var on = !searching && b.dataset.s === st.stage; b.setAttribute('aria-selected', on); b.tabIndex = on || (searching && !i) ? 0 : -1; });
      /* the largest stage fills the column; a search over all types may find more: the rest is one click away */
      var most = Math.max.apply(null, D.stages.map(function (s) { return counts[s]; })), more = $('#types-more'), all = items.length;
      more.hidden = all <= most; items = items.slice(0, most);
      if (!more.hidden) { more.textContent = 'See all ' + all + ' in the gallery'; more.href = 'gallery.html?q=' + encodeURIComponent(q.value.trim()); }
      $('#types-panel').setAttribute('aria-labelledby', 'tab-' + st.stage);
      $('#type-none').textContent = items.length ? '' : 'No type matches. Try ERD, OAuth or roadmap.';
      typesEl.hidden = !items.length;
      if (!items.length) { typesEl.innerHTML = ''; return; }
      if (!items.some(function (t) { return t.name === st.name; })) st.name = items[0].name;
      typesEl.innerHTML = items.map(function (t) { var on = t.name === st.name; return '<button class="type" type="button" role="option" aria-selected="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-n="' + t.name + '" data-s="' + t.stage + '"><i></i>' + esc(label(t.name)) + '</button>'; }).join('');
      var t = byName[st.name];
      if (view.dataset.n === t.name) return;
      view.dataset.n = t.name; view.innerHTML = picture(t);
      $$('img', view).forEach(function (i) { i.addEventListener('load', function () { sharpen(i, i.dataset.svg); }, { once: true }); });
      view.href = $('#d-open').href = $('#d-live').href = 'examples/' + t.name + '.html';
      view.setAttribute('aria-label', 'Open the ' + label(t.name) + ' example (opens in a new tab)');
      $('#d-file').textContent = t.name + '.html'; $('#d-name').textContent = label(t.name); $('#d-q').textContent = t.question; $('#d-ask').textContent = t.ask;
      $('#d-drawio').href = 'examples/' + t.name + '.drawio'; $('#d-guide').href = 'diagrams/' + t.name + '/';
      var tag = $('#d-stage'); tag.textContent = tag.dataset.s = $('#d-frame').dataset.s = t.stage;
      fill();
    }
    function pickStage(b) { q.value = ''; st.stage = b.dataset.s; st.name = ''; render(); typesEl.scrollTop = typesEl.scrollLeft = 0; }
    function pickType(b, focus) {
      var y = typesEl.scrollTop, x = typesEl.scrollLeft; st.name = b.dataset.n; render(); typesEl.scrollTop = y; typesEl.scrollLeft = x;
      var n = $('.type[data-n="' + st.name + '"]', typesEl); if (focus && n) n.focus();
    }
    stagesEl.addEventListener('click', function (e) { var b = e.target.closest('.tab'); if (b) pickStage(b); });
    rove(stagesEl, '.tab', { ArrowRight: 1, ArrowLeft: -1 }, function (b) { pickStage(b); b.focus(); });
    typesEl.addEventListener('click', function (e) { var b = e.target.closest('.type'); if (b) pickType(b, true); });
    rove(typesEl, '.type', { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }, function (b) { pickType(b, true); });
    q.addEventListener('input', render);
    /* a link such as #agent-interaction-map opens that type */
    var want = byName[location.hash.slice(1)];
    if (want) { st.stage = want.stage; st.name = want.name; } else if (byName['solution-architecture']) { st.name = 'solution-architecture'; st.stage = byName[st.name].stage; }
    render();
    if (want) $('#gallery').scrollIntoView();
  })();

  /* ---------- gallery page: the build writes all cards; this adds the search and marks the category in view ---------- */
  (function gallery() {
    var page = $('#all'); if (!page) return;
    var q = $('#gq'), bar = $('.gbar'), row = $('.stages', bar), pills = $$('.tab', row), found = $('#g-found'), none = $('#g-none');
    var groups = $$('.gcat', page).map(function (el) { return { el: el, pill: $('.tab[href="#' + el.id + '"]', row), cards: $$('.gcard', el).map(function (c) { return { el: c, text: (c.dataset.find + ' ' + $('h3', c).textContent + ' ' + $('.gcard__q', c).textContent).toLowerCase() }; }) }; });
    var now = null;
    function mark(p) {
      if (p === now) return; now = p;
      pills.forEach(function (x) { if (x === p) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); });
      if (!row.contains(document.activeElement)) row.scrollTo({ left: p.offsetLeft - (row.clientWidth - p.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
    }
    function edge() { return bar.getBoundingClientRect().bottom + 40; }
    function follow() {
      var y = edge(), at = pills[0];
      bar.classList.toggle('is-stuck', bar.getBoundingClientRect().top <= $('.nav').offsetHeight + 1);
      if (window.scrollY > 8 && bar.getBoundingClientRect().top <= $('.nav').offsetHeight + 1) groups.forEach(function (g) { if (!g.el.hidden && g.el.getBoundingClientRect().top <= y) at = g.pill; });
      if (window.innerHeight + window.scrollY >= root.scrollHeight - 2) at = groups.filter(function (g) { return !g.el.hidden; }).map(function (g) { return g.pill; }).pop() || at;
      mark(at);
    }
    var wait = 0; function soon() { if (!wait) wait = requestAnimationFrame(function () { wait = 0; follow(); }); }
    function filter() {
      var w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean), n = 0;
      groups.forEach(function (g) {
        var hits = 0;
        g.cards.forEach(function (c) { var on = w.every(function (x) { return c.text.indexOf(x) > -1; }); c.el.hidden = !on; if (on) hits++; });
        g.el.hidden = !hits; n += hits; $('small', g.pill).textContent = hits; g.pill.classList.toggle('is-off', !hits);
        if (hits) g.pill.removeAttribute('aria-disabled'); else g.pill.setAttribute('aria-disabled', 'true');
      });
      $('small', pills[0]).textContent = n;
      page.classList.toggle('is-search', !!w.length);
      found.textContent = w.length ? (n === 1 ? '1 type found' : n + ' types found') : '';
      none.hidden = !!n; if (!n) $('b', none).textContent = q.value.trim();
      follow();
    }
    function toList() { var y = page.getBoundingClientRect().top + window.scrollY - bar.offsetHeight - $('.nav').offsetHeight; if (window.scrollY > y) window.scrollTo({ top: y, behavior: 'instant' }); }
    q.addEventListener('input', function () { filter(); toList(); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Escape' && q.value) { e.preventDefault(); q.value = ''; filter(); } });
    $('#g-clear').addEventListener('click', function () { q.value = ''; filter(); q.focus(); });
    row.addEventListener('click', function (e) { var p = e.target.closest('.tab'); if (p && p.getAttribute('aria-disabled')) e.preventDefault(); });
    /* a link to a type that the search has hidden shows everything again */
    window.addEventListener('hashchange', function () { var t = document.getElementById(location.hash.slice(1)); if (t && page.contains(t) && t.closest('[hidden]')) { q.value = ''; filter(); t.scrollIntoView(); } });
    window.addEventListener('scroll', soon, { passive: true }); window.addEventListener('resize', soon);
    try { q.value = new URLSearchParams(location.search).get('q') || ''; } catch (e) { /* no search in the address */ }
    filter();
  })();

  /* ---------- export command builder ---------- */
  (function builder() {
    var b = $('#builder'); if (!b) return;
    var s = { format: 'png', theme: 'light', scale: '2', clear: false }, cmd = $('#export-cmd'), tr = $('#transparent'), pic = $('#export-img'), base = 'pics/solution-architecture';
    var shot = $('#export-shot'), live = $('#export-live'), want = pic.getAttribute('src'), pause;
    /* the diagram's own size in units; an image is that many pixels times the resolution */
    var size = D.types.filter(function (t) { return t.name === 'solution-architecture'; })[0] || { w: pic.width, h: pic.height };
    function px(k) { return size.w * k + ' × ' + size.h * k + ' px'; }
    function say(text) { clearTimeout(pause); live.textContent = ''; pause = setTimeout(function () { live.textContent = text; }, 150); }
    function render(tell) {
      var all = s.format === 'all', raster = s.format !== 'svg', can = s.format !== 'jpg', clear = can && s.clear, dk = s.theme === 'dark';
      var p = ['archistry export diagram.html'];
      p.push(all ? '--format png,jpg,svg' : '-o diagram.' + s.format);
      if (s.scale !== '2' && raster) p.push('--scale ' + s.scale);
      if (dk) p.push('--theme dark');
      if (clear) p.push('--transparent');
      $$('input[name=xp-scale]', b).forEach(function (x) { x.disabled = !raster; });
      tr.disabled = !can; tr.checked = clear;
      $$('[data-w]', b).forEach(function (x) { x.textContent = size.w * x.dataset.w + ' px'; });
      $('#xp-scale-note').textContent = !raster ? 'Not needed for SVG' : all ? 'PNG and JPG only' : '4× suits print';
      $('#xp-clear-note').textContent = !can ? 'A JPG cannot be transparent' : all ? 'PNG and SVG; JPG stays solid' : 'The page shows through';

      var src = base + (dk ? '-dark' : '') + (clear ? '-transparent' : '') + '.svg';
      /* the ground and the picture change together, once the new picture is there */
      function swap() { shot.classList.toggle('is-dark', dk); shot.classList.toggle('is-clear', clear); pic.src = src; }
      if (src !== want) { want = src; var next = new Image(); next.onload = next.onerror = function () { if (want === src) swap(); }; next.src = src; }

      var files = (all ? ['png', 'jpg', 'svg'] : [s.format]).map(function (f) { return 'diagram.' + f; });
      $('#export-name').innerHTML = files.map(function (f) { return '<li>' + f + '</li>'; }).join('');
      var meta = [raster ? px(+s.scale) : 'Vector, ' + size.w + ' × ' + size.h + ' units', s.theme, clear ? (all ? 'transparent, JPG solid' : 'transparent') : dk ? 'dark background' : 'white background'];
      $('#export-meta').textContent = meta.join(' · ');
      var text = p.join(' ');
      cmd.dataset.plain = text;
      /* each flag and its value wrap as one piece */
      cmd.innerHTML = p.map(function (part, i) { return i ? '<span><i>' + esc(part.split(' ')[0]) + '</i>' + esc(part.slice(part.split(' ')[0].length)) + '</span>' : '<span>' + esc(part) + '</span>'; }).join(' ');
      if (tell) say(files.join(', ') + '. ' + meta.join(', ') + '.');
    }
    b.addEventListener('change', function (e) {
      var x = e.target;
      if (x === tr) s.clear = x.checked; else s[x.name.slice(3)] = x.value;
      render(true);
    });
    var copy = $('.copy', b);
    new MutationObserver(function () { if (copy.dataset.done === 'true') say('Command copied'); }).observe(copy, { attributes: true, attributeFilter: ['data-done'] });
    /* a browser may bring a form back as it was left */
    $$('input[type=radio]:checked', b).forEach(function (x) { s[x.name.slice(3)] = x.value; }); s.clear = tr.checked;
    render(false);
  })();

  /* ---------- install: the picked agent fills steps 1 and 2 and the update line. All versions lie in one grid cell, so the
     longest one sets the height and nothing jumps. ---------- */
  (function install() {
    var tabs = $('#agents'); if (!tabs) return;
    var repo = 'https://github.com/abhishakec/archistry.git';
    function agent(id, logo, dir, flag, file, add) {
      return { id: id, logo: logo, 'cmd-add': 'git clone ' + repo + ' ' + dir, 'cmd-setup': 'node ' + dir + '/scripts/archistry.mjs setup --harness ' + flag, 'cmd-update': 'git -C ' + dir + ' pull',
        'get-dir': dir, 'get-file': file, 'out-add': add, 'out-setup': 'Adds a short rule to ' + file + '. --remove takes it out.' };
    }
    var here = 'For this project only. Run it in the project folder.';
    var agents = [
      { id: 'Any agent', logo: '', 'cmd-add': 'npx skills add abhishakec/archistry', 'cmd-setup': 'node .claude/skills/archistry/scripts/archistry.mjs setup', 'cmd-update': 'npx skills update', 'get-dir': 'archistry', 'get-file': 'CLAUDE.md',
        'out-add': 'Finds your agents and installs for the ones you pick.', 'out-setup': 'This is the Claude Code path. The skill also offers setup on first use.' },
      agent('Claude Code', 'claude.svg', '~/.claude/skills/archistry', 'claude', 'CLAUDE.md', 'For all your projects.'),
      agent('Codex', 'openai.png', '.agents/skills/archistry', 'agents', 'AGENTS.md', here),
      agent('Antigravity', 'antigravity.svg', '.agents/skills/archistry', 'agents', 'AGENTS.md', here),
      agent('Copilot', 'githubcopilot.svg', '.github/skills/archistry', 'copilot', '.github/copilot-instructions.md', here),
      agent('Cursor', 'cursor.svg', '.agents/skills/archistry', 'cursor', '.cursor/rules/archistry.mdc', here)
    ];
    var spots = ['cmd-add', 'cmd-setup', 'cmd-update', 'get-dir', 'get-file', 'out-add', 'out-setup'];
    tabs.innerHTML = agents.map(function (a, i) {
      var logo = a.logo ? '<img src="assets/icons/agents/' + a.logo + '" alt="" width="24" height="24">' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
      return '<button class="pick" type="button" role="tab" id="ag' + i + '" aria-controls="agent-panel"><span class="pick__logo">' + logo + '</span>' + esc(a.id) + '</button>';
    }).join('');
    spots.forEach(function (id) {
      $('#' + id).innerHTML = agents.map(function (a) { return '<span>' + esc(a[id]).replace(/([^~\/:])\/(?!\/)/g, '$1/<wbr>').replace('--remove', '<code class="nb">--remove</code>') + '</span>'; }).join('');
    });
    function show(i) {
      $$('.pick', tabs).forEach(function (b, k) { b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1; });
      $('#agent-panel').setAttribute('aria-labelledby', 'ag' + i);
      spots.forEach(function (id) { var el = $('#' + id); el.dataset.plain = agents[i][id]; $$('span', el).forEach(function (s, k) { s.classList.toggle('on', k === i); }); });
    }
    tabs.addEventListener('click', function (e) { var b = e.target.closest('.pick'); if (b) show($$('.pick', tabs).indexOf(b)); });
    rove(tabs, '.pick', { ArrowRight: 1, ArrowLeft: -1 }, function (b) { show($$('.pick', tabs).indexOf(b)); b.focus(); });
    show(0);
  })();
})();
