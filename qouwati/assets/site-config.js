/* Qouwati – applies the website settings Aya edits at /admin → Website.
   Loaded in <head> right after <script id="site-config" type="application/json">, so colours, fonts,
   hidden items and section order are in place before the page draws (no flicker).
   Texts, labels and links are applied as the page builds itself.
   Inside the editor (?preview=1 in an iframe) it also takes live, unsaved settings and lets Aya
   click any element to jump to its field. */
(function () {
  'use strict';

  // ── what can be controlled ──────────────────────────────────────────────
  var COLORS = {   // setting → CSS variables it sets (light mode; dark mode keeps its own palette)
    deep: ['--deep'], char: ['--char'], mid: ['--mid'], mocha: ['--mocha'], taupe: ['--taupe'],
    gold: ['--gold'], bg: ['--bg', '--warm'], surface: ['--surface', '--cream'], sand: ['--sand'],
  };
  var FONTS = {
    head: { 'Cormorant Garamond': 'ital,wght@0,300;0,400;0,500;0,600;1,400', 'Playfair Display': 'ital,wght@0,400;0,500;0,600;1,400',
      'Lora': 'ital,wght@0,400;0,500;0,600;1,400', 'Fraunces': 'ital,wght@0,300;0,400;0,600;1,400',
      'DM Serif Display': 'ital@0;1', 'Libre Baskerville': 'ital,wght@0,400;0,700;1,400' },
    body: { 'Jost': 'wght@300;400;500;600', 'Inter': 'wght@300;400;500;600', 'Nunito Sans': 'wght@300;400;600',
      'Lato': 'wght@300;400;700', 'Work Sans': 'wght@300;400;500;600', 'Poppins': 'wght@300;400;500;600' },
    ar_head: { 'Noto Naskh Arabic': 'wght@400;500;600', 'Amiri': 'wght@400;700', 'El Messiri': 'wght@400;500;600',
      'Reem Kufi': 'wght@400;500;600', 'Markazi Text': 'wght@400;500;600' },
    ar_body: { 'IBM Plex Sans Arabic': 'wght@300;400;500;600', 'Tajawal': 'wght@300;400;500;700', 'Cairo': 'wght@300;400;500;600',
      'Almarai': 'wght@300;400;700', 'Noto Kufi Arabic': 'wght@300;400;500;600', 'Readex Pro': 'wght@300;400;500;600' },
  };
  var FONT_VAR = { head: ['--f-head', 'serif'], body: ['--f-body', 'sans-serif'], ar_head: ['--f-ar-head', 'serif'], ar_body: ['--f-ar-body', 'sans-serif'] };
  var FEATURES = {   // on/off switches for buttons that are drawn by the page itself
    save: '.bc-save,.tip-save',
    share: '.bc-share,.share-btn,#m-share',
    react: '.reactions,#m-reactions',
    next: '#m-next',
    dark: '[data-ek="hdr.dark"]',
    lang: '[data-ek="hdr.lang"]',
    search: '[data-ek="hdr.search"],#search-ov',
    btt: '[data-ek="btt"]',
    install: '[data-ek="pwa"]',
  };

  // ── reading the settings ────────────────────────────────────────────────
  var PREVIEW = /[?&]preview=1\b/.test(location.search) && window.parent !== window;
  var CFG = {};
  try { CFG = JSON.parse((document.getElementById('site-config') || {}).textContent || '{}') || {}; } catch (e) { CFG = {}; }
  if (PREVIEW) { try { var pv = sessionStorage.getItem('qcfg-preview'); if (pv) CFG = JSON.parse(pv) || {}; } catch (e) { /* keep saved */ } }

  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  var KEY = /^[a-z0-9_.:-]{1,60}$/i, ID = /^[a-z][a-z0-9-]{0,30}$/;

  // only plain emphasis survives in texts that allow formatting
  function safeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      .replace(/&lt;(\/?)(em|strong|b|i)&gt;/gi, '<$1$2>').replace(/&lt;br\s*\/?&gt;/gi, '<br>');
  }
  function safeHref(h) {
    h = String(h || '').trim();
    return /^(https:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:[+\d\s()-]+|#[A-Za-z][\w-]*|\/[\w\-./?=&#%]*)$/.test(h) ? h : '';
  }

  // ── CSS: colours, fonts, hidden items, section order ───────────────────
  function cssFor(cfg) {
    var out = [], theme = obj(cfg.theme), colors = obj(theme.colors), fonts = obj(theme.fonts);
    var vars = [];
    Object.keys(COLORS).forEach(function (k) {
      var v = String(colors[k] || ''); if (!/^#[0-9a-f]{6}$/i.test(v)) return;
      COLORS[k].forEach(function (cv) { vars.push(cv + ':' + v); });
    });
    if (vars.length) out.push(':root:not([data-theme=dark]){' + vars.join(';') + '}');
    var fv = [];
    Object.keys(FONT_VAR).forEach(function (k) {
      var name = fonts[k]; if (!name || !FONTS[k][name]) return;
      fv.push(FONT_VAR[k][0] + ":'" + name + "'," + FONT_VAR[k][1]);
    });
    if (fv.length) out.push('html:root{' + fv.join(';') + '}');
    var hide = [];
    arr(cfg.hidden).forEach(function (h) {
      h = String(h); if (!KEY.test(h)) return;
      if (h.indexOf('section:') === 0) { var id = h.slice(8); if (ID.test(id)) hide.push('#' + id, '.divider:has(+ #' + id + ')'); }
      else if (h.indexOf('feature:') === 0) { var f = FEATURES[h.slice(8)]; if (f) hide.push(f); }
      else hide.push('[data-ek="' + h + '"]', '[data-i18n="' + h + '"]:not([data-ek])', '[data-i18n-html="' + h + '"]:not([data-ek])');
    });
    if (hide.length) out.push(hide.join(',') + '{display:none!important}');
    var order = arr(cfg.order).filter(function (id) { return ID.test(String(id)); });
    if (order.length) {
      var o = ['main#main{display:flex;flex-direction:column}'];
      order.forEach(function (id, i) { o.push('#' + id + '{order:' + (i * 10 + 10) + '}', '.divider:has(+ #' + id + '){order:' + (i * 10 + 5) + '}'); });
      out.push(o.join(''));
    }
    return out.join('\n');
  }
  function fontsHref(cfg) {
    var fonts = obj(obj(cfg.theme).fonts), fam = [];
    Object.keys(FONT_VAR).forEach(function (k) {
      var name = fonts[k], ax = name && FONTS[k][name]; if (!ax) return;
      fam.push('family=' + encodeURIComponent(name).replace(/%20/g, '+') + ':' + ax);
    });
    return fam.length ? 'https://fonts.googleapis.com/css2?' + fam.join('&') + '&display=swap' : '';
  }
  function applyCss(cfg) {
    var st = document.getElementById('site-config-css');
    if (!st) { st = document.createElement('style'); st.id = 'site-config-css'; document.head.appendChild(st); }
    st.textContent = cssFor(cfg);
    var href = fontsHref(cfg), ln = document.getElementById('site-config-fonts');
    if (href) {
      if (!ln) { ln = document.createElement('link'); ln.id = 'site-config-fonts'; ln.rel = 'stylesheet'; document.head.appendChild(ln); }
      if (ln.href !== href) ln.href = href;
    } else if (ln) ln.remove();
  }
  applyCss(CFG);

  // ── texts ───────────────────────────────────────────────────────────────
  var BASE = null, I18REF = null;
  function mergeI18(I18) {
    I18REF = I18;
    if (!BASE) BASE = JSON.parse(JSON.stringify(I18));
    var t = obj(CFG.texts);
    ['en', 'ar'].forEach(function (l) {
      Object.keys(BASE[l] || {}).forEach(function (k) {
        var o = obj(t[k]), v = typeof o[l] === 'string' ? o[l].trim() : '';
        I18[l][k] = v ? safeHtml(v) : BASE[l][k];
      });
    });
  }
  // labels drawn while the page is used ("Read more", "Link copied!" …), keyed by their English original
  function word(en, ar, l) {
    var o = obj(obj(CFG.words)[en]), v = l === 'ar' ? o.ar : o.en;
    if (typeof v === 'string' && v.trim()) return safeHtml(v.trim());
    return l === 'ar' ? ar : en;
  }

  // ── links + the links page texts ───────────────────────────────────────
  var ORIG_HREF = new WeakMap();
  function applyDom() {
    var links = obj(CFG.links);
    document.querySelectorAll('a[data-ek], a[data-i18n]').forEach(function (a) {
      var k = a.getAttribute('data-ek') || a.getAttribute('data-i18n');
      if (!ORIG_HREF.has(a)) ORIG_HREF.set(a, [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]);
      var h = safeHref(links[k]), orig = ORIG_HREF.get(a);
      if (h) {
        a.setAttribute('href', h);
        if (/^https:/.test(h) && h.indexOf(location.origin) !== 0) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
        else { a.removeAttribute('target'); }
      } else if (PREVIEW && orig[0] != null && a.getAttribute('href') !== orig[0] && !a.hasAttribute('data-book') && !a.hasAttribute('data-set-ig')) {
        a.setAttribute('href', orig[0]);
        if (orig[1]) a.setAttribute('target', orig[1]); else a.removeAttribute('target');
      }
    });
    // pages without the I18 dictionary (links page): texts are applied directly
    if (!I18REF) {
      var t = obj(CFG.texts);
      document.querySelectorAll('[data-i18n],[data-i18n-html]').forEach(function (el) {
        var html = el.hasAttribute('data-i18n-html'), k = el.getAttribute(html ? 'data-i18n-html' : 'data-i18n');
        if (!el.hasAttribute('data-orig')) el.setAttribute('data-orig', html ? el.innerHTML : el.textContent);
        var v = obj(t[k]).en; v = typeof v === 'string' ? v.trim() : '';
        var val = v || el.getAttribute('data-orig');
        if (html) el.innerHTML = v ? safeHtml(v) : val; else el.textContent = val;
      });
    }
  }
  document.addEventListener('DOMContentLoaded', applyDom);

  // ── chat ────────────────────────────────────────────────────────────────
  function chat() { var c = obj(CFG.chat); return { enabled: c.enabled !== false, greeting: String(c.greeting || ''), greeting_ar: String(c.greeting_ar || '') }; }

  // ── editor preview: live settings + click an element to edit it ────────
  if (PREVIEW) {
    var picking = false, hoverEl = null;
    var pst = document.createElement('style');
    pst.textContent = '.qcfg-hover{outline:2px dashed #8b6f47!important;outline-offset:3px!important;cursor:pointer!important}';
    document.head.appendChild(pst);
    function target(e) {
      var el = e.target.closest && e.target.closest('[data-ek],[data-i18n],[data-i18n-html],[data-i18n-ph],[data-i18n-aria]');
      return el;
    }
    function info(el) {
      var sec = el.closest('section[id],#affirmation,header,footer,#mob,.modal,#search-ov');
      return {
        type: 'qpick', ek: el.getAttribute('data-ek') || '',
        key: el.getAttribute('data-i18n') || el.getAttribute('data-i18n-html') || el.getAttribute('data-i18n-ph') || el.getAttribute('data-i18n-aria') || '',
        section: sec ? (sec.id || sec.tagName.toLowerCase()) : '',
      };
    }
    document.addEventListener('mouseover', function (e) {
      if (!picking) return; var el = target(e);
      if (hoverEl && hoverEl !== el) hoverEl.classList.remove('qcfg-hover');
      if (el) { el.classList.add('qcfg-hover'); hoverEl = el; }
    }, true);
    document.addEventListener('click', function (e) {
      if (!picking) return; var el = target(e); if (!el) return;
      e.preventDefault(); e.stopPropagation();
      window.parent.postMessage(info(el), location.origin);
    }, true);
    window.addEventListener('message', function (e) {
      if (e.origin !== location.origin || !e.data) return;
      if (e.data.type === 'qcfg') {
        CFG = obj(e.data.cfg);
        applyCss(CFG);
        if (I18REF) { mergeI18(I18REF); if (typeof window.applyI18 === 'function') try { window.applyI18(document.documentElement.lang === 'ar' ? 'ar' : 'en'); } catch (err) { /* page not ready */ } }
        applyDom();
      } else if (e.data.type === 'qpickmode') {
        picking = !!e.data.on;
        if (!picking && hoverEl) { hoverEl.classList.remove('qcfg-hover'); hoverEl = null; }
      } else if (e.data.type === 'qscroll' && e.data.selector) {
        var el = document.querySelector(e.data.selector);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    window.parent.postMessage({ type: 'qready' }, location.origin);
  }

  window.QCFG = {
    mergeI18: mergeI18, word: word, applyDom: applyDom, chat: chat, preview: PREVIEW,
    cssFor: cssFor, fontsHref: fontsHref, COLORS: COLORS, FONTS: FONTS, FEATURES: FEATURES,
  };
})();
