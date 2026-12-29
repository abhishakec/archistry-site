/* Header behaviour shared by the home page and the changelog.
   1. At the top of a page the header has no ground of its own; after a short scroll it gets one.
   2. The theme button pops on a click.
   3. GitHub and overview icons: useanimations Lottie icons (MIT), played by lottie-web (MIT) on hover or focus.
      The drawn icon stays when the player cannot load, when the page is opened from disk, and with reduced motion. */
(function () {
  'use strict';
  var here = document.currentScript.src.replace(/head\.js.*$/, ''); // the guides sit two folders down
  var nav = document.querySelector('.nav'); if (!nav) return;
  /* home page: the header's Install button stays quiet while the big one is still in view */
  var lead = document.querySelector('.hero__act');
  function ground() {
    var y = window.scrollY, has = nav.classList.contains.bind(nav.classList);
    nav.classList.toggle('is-stuck', y > (has('is-stuck') ? 2 : 8));
    /* two lines, 24px apart: on once the big buttons are under the header, off only when they are clearly out again.
       The row is measured, not the button, which moves on hover and as the page enters. */
    var end = lead ? lead.getBoundingClientRect().bottom : 0;
    nav.classList.toggle('is-past', end <= nav.offsetHeight + (has('is-past') ? 24 : 0));
  }
  /* no transitions until the page has loaded and put its scroll position back */
  function live() { requestAnimationFrame(function () { requestAnimationFrame(function () { nav.classList.add('is-live'); }); }); }
  ground();
  window.addEventListener('scroll', ground, { passive: true }); window.addEventListener('resize', ground);
  window.addEventListener('pageshow', function (e) { if (e.persisted) nav.classList.remove('is-live'); ground(); live(); });
  /* a reader who scrolls before the last picture has loaded gets the fade too */
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (t) { window.addEventListener(t, function () { nav.classList.add('is-live'); }, { once: true, passive: true }); });

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var theme = document.getElementById('theme');
  if (theme) {
    theme.addEventListener('click', function () { theme.classList.remove('is-pop'); void theme.offsetWidth; theme.classList.add('is-pop'); });
    theme.addEventListener('animationend', function () { theme.classList.remove('is-pop'); });
  }

  /* one light passes over the big name when it first comes into view */
  var name = document.querySelector('.foot__mark');
  if (name && 'IntersectionObserver' in window) new IntersectionObserver(function (en, o) { if (en[0].isIntersecting) { o.disconnect(); name.classList.add('is-lit'); } }, { threshold: .6 }).observe(name);

  /* credits and trademarks: slides open and shut, and turns round smoothly when clicked half way */
  (function () {
    var box = document.querySelector('.legal');
    if (!box || !box.animate) return;
    var body = box.querySelector('div'), run = null, shut = { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 };
    function now() { var c = getComputedStyle(body); return { height: c.height, paddingTop: c.paddingTop, paddingBottom: c.paddingBottom, opacity: c.opacity }; }
    box.querySelector('summary').addEventListener('click', function (e) {
      e.preventDefault();
      var opening = !box.open || box.classList.contains('is-closing'), from = run ? now() : null;
      if (run) { run.onfinish = null; run.cancel(); }
      box.open = true;
      var full = now();
      box.classList.toggle('is-closing', !opening);
      body.style.overflow = 'hidden';
      run = body.animate([from || (opening ? shut : full), opening ? full : shut], { duration: opening ? 420 : 320, easing: 'cubic-bezier(.3, .7, .2, 1)', fill: 'both' });
      run.onfinish = function () { if (!opening) box.open = false; box.classList.remove('is-closing'); body.style.overflow = ''; run.cancel(); run = null; };
    });
  })();

  var hosts = document.querySelectorAll('[data-lottie]');
  if (!hosts.length || location.protocol === 'file:') return;
  function play(host) {
    var area = host.closest('a, .get') || host, still = host.querySelector('svg'), inside = false;
    var a = window.lottie.loadAnimation({ container: host, renderer: 'svg', loop: false, autoplay: false, path: host.dataset.lottie });
    a.addEventListener('DOMLoaded', function () { still.remove(); host.classList.add('is-lottie'); });
    a.addEventListener('complete', function () { if (inside && host.hasAttribute('data-loop')) a.goToAndPlay(0, true); else a.goToAndStop(0, true); });
    function go() { inside = true; if (a.isPaused) a.goToAndPlay(0, true); }
    function rest() { inside = false; } // the turn that is playing runs to its end
    area.addEventListener('mouseenter', go); area.addEventListener('mouseleave', rest);
    area.addEventListener('focusin', go); area.addEventListener('focusout', rest);
  }
  function load() {
    var s = document.createElement('script'); s.src = here + 'vendor/lottie_light.min.js'; s.async = true;
    s.onload = function () { Array.prototype.forEach.call(hosts, play); };
    document.head.appendChild(s);
  }
  if (document.readyState === 'complete') load(); else window.addEventListener('load', load);
})();
