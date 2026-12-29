/* The releases as HTML, for the build (scripts/build.mjs) and for the live refresh in changelog.js: one source, so both draw the same. */
(function (root) {
  'use strict';
  var REPO = 'https://github.com/abhishakec/archistry/releases';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); }
  function ver(r) { return String(r.tag).replace(/^v/i, ''); }
  function plain(html) { return html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); }
  function same(a, b) { return plain(a).toLowerCase() === plain(b).toLowerCase(); }

  /* GitHub returns clean HTML. Drop the cover picture, the heading that repeats the title and the anchors, open links in a new tab. */
  function tidy(r) {
    var html = r.html.replace(/^\s*<p align="center">\s*(?:<a[^>]*>)?\s*<img[^>]*>\s*(?:<\/a>)?\s*<\/p>/, '');
    html = html.replace(/^([\s\S]{0,400}?)<(h[12])[^>]*>([\s\S]*?)<\/\2>/, function (all, before, tag, text) { return same(text, esc(r.name)) ? before : all; });
    html = html.replace(/<a[^>]*class="anchor"[^>]*>[\s\S]*?<\/a>/g, '').replace(/<a (?![^>]*target=)([^>]*)>/g, function (all, a) { return /href=/.test(a) ? '<a target="_blank" rel="noopener" ' + a.replace(/\s*\brel="[^"]*"/, '') + '>' : all; });
    html = html.replace(/<pre(?![^>]*tabindex)/g, '<pre tabindex="0"'); /* a wide block scrolls by keyboard too */
    /* GitHub keeps the hard line ends of the source as <br>; outside code the text should flow */
    return html.split(/(<pre[\s\S]*?<\/pre>)/).map(function (part, i) { return i % 2 ? part : part.replace(/<br\s*\/?>/g, ' '); }).join('').trim();
  }
  /* the first paragraph of a release, cut at the end of a sentence; no paragraph or no short sentence: nothing */
  function intro(r) {
    var m = tidy(r).match(/^\s*<p[^>]*>([\s\S]*?)<\/p>/); if (!m) return { text: '', whole: '' };
    var text = plain(m[1]), out = '', list = text.match(/[^.!?]+[.!?]+(?=\s|$)/g) || [];
    for (var i = 0; i < list.length && (out + list[i]).length <= 190; i++) out += list[i];
    out = out.trim(); return { text: out, whole: out === text ? m[0] : '' };
  }
  function latest(rel) { return rel.filter(function (r) { return !r.prerelease; })[0] || rel[0]; }

  function card(rel) {
    var r = latest(rel), t = r && intro(r).text; if (!r) return '';
    return '<p class="last__top"><span class="rel__badge rel__badge--latest">Latest release</span>' + (r.date ? '<time datetime="' + esc(r.date) + '">' + esc(day(r.date)) + '</time>' : '') + '</p>' +
      '<p class="last__ver">' + esc(ver(r)) + '</p><div class="last__txt"><p class="last__name">' + esc(r.name) + '</p>' + (t ? '<p>' + t + '</p>' : '') +
      '<a class="btn btn--primary" href="' + (r.html ? '#v' + esc(ver(r)) : REPO) + '">See what changed <svg aria-hidden="true"><use href="#i-arrow"/></svg></a></div>';
  }
  function list(rel) {
    var top = latest(rel);
    return rel.map(function (r) {
      var v = esc(ver(r)), body = tidy(r);
      if (r === top) body = body.replace(intro(r).whole, ''); /* the card above says it already */
      return '<article class="rel" id="v' + v + '"><header class="rel__meta"><a class="rel__ver" href="#v' + v + '">' + v + '</a>' +
        '<time datetime="' + esc(r.date) + '">' + esc(day(r.date)) + '</time>' + (r === top ? '<span class="rel__badge rel__badge--latest">Latest</span>' : '') + (r.prerelease ? '<span class="rel__badge">Pre-release</span>' : '') + '</header>' +
        '<div class="rel__main"><h2>' + esc(r.name) + '</h2><div class="rel__body">' + body + '</div>' +
        '<a class="rel__gh" href="' + esc(r.url) + '" target="_blank" rel="noopener">View release on GitHub <svg aria-hidden="true"><use href="#i-arrow"/></svg></a></div></article>';
    }).join('\n');
  }
  function from(rows) {
    return rows.filter(function (r) { return !r.draft; }).map(function (r) {
      return { tag: r.tag_name, name: r.name || r.tag_name, date: r.published_at || r.created_at, url: r.html_url, prerelease: !!r.prerelease, html: r.body_html || '' };
    });
  }
  function sig(rel) { var s = JSON.stringify(rel.map(function (r) { return [r.tag, r.name, r.date, !!r.prerelease, r.html]; })), h = 5381; for (var i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  root.RELEASES = { card: card, list: list, from: from, sig: sig };
})(typeof window === 'undefined' ? globalThis : window);
