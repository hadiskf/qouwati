/* Qouwati – visual enhancements (Dec 2026)
   1. "How are you feeling?" tabs: Check in · Name the feeling · My mood over time
   2. Links to #mood, #feelings, #mood-tracker open the right tab
   3. Emoji inside Aya's own text (post titles, tips…) are shown as Twemoji images,
      so they look the same on Windows, Android and iPhone (Twemoji, CC-BY 4.0). */
(function () {
  'use strict';

  // ── 1–2. Tabs ─────────────────────────────────────────────
  var TABS = ['mood', 'feelings', 'mood-tracker'];
  function tabFor(id) { return document.getElementById('tab-' + id); }

  function showHubTab(id, noScroll) {
    if (TABS.indexOf(id) < 0) return;
    TABS.forEach(function (t) {
      var on = t === id, tab = tabFor(t), panel = document.getElementById(t);
      if (tab) { tab.setAttribute('aria-selected', on ? 'true' : 'false'); tab.tabIndex = on ? 0 : -1; }
      if (panel) panel.hidden = !on;
    });
    if (!noScroll) {
      var sec = document.getElementById('start');
      if (sec) window.scrollTo({ top: sec.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
    }
  }
  window.showHubTab = showHubTab;

  function initTabs() {
    var list = document.querySelector('.hub-tabs');
    if (!list) return;
    TABS.forEach(function (t, i) {
      var tab = tabFor(t); if (!tab) return;
      tab.addEventListener('click', function () { showHubTab(t, true); });
      tab.addEventListener('keydown', function (e) {
        var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
        if (j === null) return;
        e.preventDefault();
        if (document.documentElement.dir === 'rtl' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) j = 2 * i - j;
        var k = TABS[(j + TABS.length) % TABS.length];
        showHubTab(k, true); tabFor(k).focus();
      });
    });
    // in-page links (menu, footer, chat) to a tab
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      var id = a.getAttribute('href').slice(1);
      if (TABS.indexOf(id) < 0) return;
      e.preventDefault();
      showHubTab(id);
      if (history.replaceState) history.replaceState(null, '', '#' + id);
    }, true);
    var h = location.hash.slice(1);
    if (TABS.indexOf(h) >= 0) setTimeout(function () { showHubTab(h); }, 200);
    window.addEventListener('hashchange', function () {
      var k = location.hash.slice(1); if (TABS.indexOf(k) >= 0) showHubTab(k);
    });
  }

  // ── 3. Same-looking emoji everywhere ──────────────────────
  var CDN = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/';
  var RE;
  try {
    RE = new RegExp('(?:\\p{Regional_Indicator}{2}|(?:\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F)' +
      '\\p{Emoji_Modifier}?(?:\\u200D\\p{Extended_Pictographic}\\uFE0F?\\p{Emoji_Modifier}?)*)', 'gu');
  } catch (e) { RE = null; }   // very old browsers: leave emoji as they are
  var SKIP = /^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT|OPTION|svg|title|CODE|PRE)$/i;

  function fileName(seq) {
    var cps = Array.from(seq).map(function (c) { return c.codePointAt(0).toString(16); });
    if (cps.indexOf('200d') < 0) cps = cps.filter(function (c) { return c !== 'fe0f'; });
    return cps.join('-');
  }
  function emojifyText(node) {
    var text = node.nodeValue;
    RE.lastIndex = 0;
    if (!RE.test(text)) return;
    RE.lastIndex = 0;
    var frag = document.createDocumentFragment(), last = 0, m;
    while ((m = RE.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      var img = document.createElement('img');
      img.className = 'emoji'; img.alt = m[0]; img.draggable = false; img.decoding = 'async';
      img.src = CDN + fileName(m[0]) + '.svg';
      img.addEventListener('error', function () { this.replaceWith(document.createTextNode(this.alt)); });
      frag.appendChild(img);
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
  function emojifyTree(root) {
    if (!RE || !root) return;
    if (root.nodeType === 3) { if (root.parentNode && !SKIP.test(root.parentNode.nodeName) && !root.parentNode.isContentEditable) emojifyText(root); return; }
    if (root.nodeType !== 1 || SKIP.test(root.nodeName) || root.isContentEditable) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        for (var p = n.parentNode; p && p !== root.parentNode; p = p.parentNode) if (p.nodeType === 1 && (SKIP.test(p.nodeName) || p.isContentEditable)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(emojifyText);
  }
  var queue = [], pending = false;
  function flush() {
    pending = false;
    var q = queue; queue = [];
    q.forEach(function (n) { if (n.isConnected) emojifyTree(n); });
  }
  function initEmoji() {
    if (!RE) return;
    emojifyTree(document.body);
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        if (r.type === 'characterData') queue.push(r.target);
        else r.addedNodes.forEach(function (n) { if (!(n.nodeName === 'IMG' && n.className === 'emoji')) queue.push(n); });
      });
      if (!pending && queue.length) { pending = true; requestAnimationFrame(flush); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // Escape closes an open post (keyboard users had no way out except the close button)
  function initEscape() {
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var m = document.getElementById('blog-modal');
      if (m && m.classList.contains('open') && typeof window.closeModal === 'function') window.closeModal();
    });
  }

  function init() { initTabs(); initEmoji(); initEscape(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
