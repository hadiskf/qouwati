/* Qouwati editor – Website & buttons, Chat, Stats, History.
   Website settings live in content/site/site.json; the live site applies them with assets/site-config.js.
   The list of everything editable comes from /data/site-defaults.json, written by the build. */
(function () {
  'use strict';
  var Q = window.QE; if (!Q) return;
  var $ = Q.$, $$ = Q.$$, esc = Q.esc, state = Q.state;

  var DEF = null;            // /data/site-defaults.json
  var cfg = null;            // working copy of site.json
  var tab = 'texts', group = 'all', query = '', pvLang = 'en', pvWidth = window.innerWidth < 860 ? 'phone' : 'desktop', picking = false;

  function blankCfg() { return { texts: {}, words: {}, hidden: [], links: {}, order: [], theme: { colors: {}, fonts: {} }, chat: { enabled: true, greeting: '', greeting_ar: '' } }; }
  function loadCfg() {
    var d = state.site.site && state.site.site.data;
    var c = Object.assign(blankCfg(), JSON.parse(JSON.stringify(d || {})));
    c.theme = Object.assign({ colors: {}, fonts: {} }, c.theme || {}); c.theme.colors = c.theme.colors || {}; c.theme.fonts = c.theme.fonts || {};
    c.chat = Object.assign({ enabled: true, greeting: '', greeting_ar: '' }, c.chat || {});
    return c;
  }
  function getDefaults() {
    if (DEF) return Promise.resolve(DEF);
    return fetch('/data/site-defaults.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('The list of website items is not available yet. It appears after the next website update.');
      return r.json();
    }).then(function (d) { DEF = d; return d; });
  }
  function saveCfg() {
    return Q.saveSite('site', cfg).then(function (ok) { if (ok) cfg = loadCfg(); return ok; });
  }
  function changed() { Q.setDirty(true); schedulePreview(); }

  // ── preview iframe ──────────────────────────────────────────────────────
  var pvTimer = null, needReload = false;
  function pvFrame() { return $('#pv-frame'); }
  function pvUrl() { return (tab === 'links' ? '/links.html?preview=1' : '/?preview=1&lang=' + pvLang); }
  function pushPreview() {
    try { sessionStorage.setItem('qcfg-preview', JSON.stringify(cfg)); } catch (e) { /* private mode */ }
    var f = pvFrame(); if (!f) return;
    if (needReload) { needReload = false; f.src = pvUrl(); return; }
    try { f.contentWindow.postMessage({ type: 'qcfg', cfg: cfg }, location.origin); } catch (e) { /* not loaded yet */ }
  }
  function schedulePreview(reload) { if (reload) needReload = true; clearTimeout(pvTimer); pvTimer = setTimeout(pushPreview, reload ? 700 : 200); }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'qready') {
      var f = pvFrame(); if (f && picking) f.contentWindow.postMessage({ type: 'qpickmode', on: true }, location.origin);
    }
    if (e.data.type === 'qpick') focusItem(e.data);
  });
  function previewPane() {
    return '<aside class="pv"><div class="pv-bar">' +
      '<div class="seg" role="group" aria-label="Preview size"><button type="button" data-pvw="desktop"' + (pvWidth === 'desktop' ? ' aria-pressed="true"' : '') + '>Computer</button><button type="button" data-pvw="phone"' + (pvWidth === 'phone' ? ' aria-pressed="true"' : '') + '>Phone</button></div>' +
      (tab === 'links' ? '' : '<div class="seg" role="group" aria-label="Preview language"><button type="button" data-pvl="en"' + (pvLang === 'en' ? ' aria-pressed="true"' : '') + '>English</button><button type="button" data-pvl="ar"' + (pvLang === 'ar' ? ' aria-pressed="true"' : '') + '>عربي</button></div>') +
      '<label class="pick"><input type="checkbox" id="pv-pick"' + (picking ? ' checked' : '') + '/> Click to edit</label>' +
      '</div><div class="pv-wrap ' + pvWidth + '"><iframe id="pv-frame" title="Live preview of the website" src="' + pvUrl() + '"></iframe></div>' +
      '<p class="hint">Live preview with your unsaved changes. Visitors see them after you press Save (about a minute).</p></aside>';
  }
  function fitPreview() {
    var w = $('.pv-wrap'), f = pvFrame(); if (!w || !f) return;
    if (pvWidth === 'desktop') {
      var s = Math.min(1, w.clientWidth / 1280);
      f.style.width = '1280px'; f.style.height = (w.clientHeight / s) + 'px'; f.style.transform = 'scale(' + s + ')';
    } else { f.style.width = ''; f.style.height = ''; f.style.transform = ''; }
  }
  window.addEventListener('resize', fitPreview);
  function wirePreview() {
    try { sessionStorage.setItem('qcfg-preview', JSON.stringify(cfg)); } catch (e) { /* ignore */ }
    fitPreview();
    $$('[data-pvw]').forEach(function (b) { b.onclick = function () { pvWidth = b.dataset.pvw; $('.pv-wrap').className = 'pv-wrap ' + pvWidth; $$('[data-pvw]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); fitPreview(); }; });
    $$('[data-pvl]').forEach(function (b) { b.onclick = function () { pvLang = b.dataset.pvl; $$('[data-pvl]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); pvFrame().src = pvUrl(); }; });
    var pk = $('#pv-pick'); if (pk) pk.onchange = function () { picking = pk.checked; try { pvFrame().contentWindow.postMessage({ type: 'qpickmode', on: picking }, location.origin); } catch (e) { /* ignore */ } };
  }
  // clicking an element in the preview opens its field here
  function focusItem(d) {
    var ek = d.ek || d.key, sec = d.section;
    if (tab !== 'texts' && tab !== 'links') { tab = d.section === '' && /^lp\./.test(ek) ? 'links' : 'texts'; render(); }
    group = 'all'; query = ''; var q = $('#ws-q'); if (q) q.value = '';
    var gsel = $('#ws-group'); if (gsel) gsel.value = 'all';
    drawRows();
    var row = $('.ws-row[data-ek="' + cssEsc(ek) + '"]') || (d.key && $('.ws-row[data-key="' + cssEsc(d.key) + '"]'));
    if (!row && sec) row = $('.ws-group[data-group="section:' + cssEsc(sec) + '"]');
    if (row) {
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      row.classList.add('flash'); setTimeout(function () { row.classList.remove('flash'); }, 1600);
      var inp = row.querySelector('input,textarea'); if (inp) inp.focus({ preventScroll: true });
    }
  }
  function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&'); }

  // ── Website & buttons ───────────────────────────────────────────────────
  var TABS = [['texts', 'Texts & buttons'], ['sections', 'Sections'], ['look', 'Colours & fonts'], ['links', 'Links page'], ['words', 'Other labels'], ['features', 'Features']];
  Q.views.website = function () {
    var v = $('#view');
    v.innerHTML = '<div class="empty">Loading…</div>';
    getDefaults().then(function () { cfg = loadCfg(); render(); })
      .catch(function (e) { v.innerHTML = '<div class="head"><h2>Website &amp; buttons</h2></div><div class="empty">' + esc(e.message) + '</div>'; });
  };
  function render() {
    var v = $('#view');
    v.classList.add('wide');
    v.innerHTML =
      '<div class="bar"><span class="grow"></span><span class="dirty"></span>' +
      '<button class="btn small" id="ws-discard" type="button">Undo unsaved changes</button>' +
      '<button class="btn primary" id="save" type="button">Save</button></div>' +
      '<div class="head"><h2>Website &amp; buttons</h2></div>' +
      '<div class="tabs" role="tablist">' + TABS.map(function (t) {
        return '<button role="tab" type="button" data-tab="' + t[0] + '" aria-selected="' + (tab === t[0]) + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="ws"><div class="ws-main" id="ws-main"></div>' + previewPane() + '</div>';
    $$('[data-tab]').forEach(function (b) { b.onclick = function () { var wasLinks = tab === 'links'; tab = b.dataset.tab; render(); if (wasLinks !== (tab === 'links')) { /* preview page changes */ } }; });
    $('#save').onclick = function () { saveCfg().then(function (ok) { if (ok) schedulePreview(); }); };
    $('#ws-discard').onclick = function () { if (!state.dirty || confirm('Undo all changes since your last save?')) { cfg = loadCfg(); Q.setDirty(false); render(); schedulePreview(true); } };
    ({ texts: tabTexts, sections: tabSections, look: tabLook, links: tabTexts, words: tabWords, features: tabFeatures })[tab]();
    wirePreview();
    if (state.dirty) Q.setDirty(true);
  }

  // texts & buttons (also the links page)
  function groupName(g) {
    if (g.indexOf('section:') === 0) { var s = DEF.sections.find(function (x) { return 'section:' + x.id === g; }); return s ? s.name : g; }
    return DEF.groups[g] || 'Other';
  }
  function groupsInOrder() {
    var order = ['hdr', 'mob'].concat(DEF.sections.map(function (s) { return 'section:' + s.id; })).concat(['footer', 'modal', 'search', 'pwa', 'other']);
    var have = {}; DEF.elements.forEach(function (e) { have[e.group] = 1; });
    return order.filter(function (g) { return have[g]; });
  }
  function tabTexts() {
    var links = tab === 'links', m = $('#ws-main');
    m.innerHTML = (links
      ? '<p class="sub">The page at qouwati.com/links (for your Instagram bio). Booking, Instagram and email follow “Booking &amp; contact”.</p>'
      : '<p class="sub">Every text and button on the home page, in both languages. Leave a box empty to keep the original. Tip: tick “Click to edit” and click anything in the preview.</p>' +
        '<div class="ws-filter"><input id="ws-q" type="search" placeholder="Search text…" value="' + esc(query) + '"/>' +
        '<select id="ws-group" aria-label="Part of the page"><option value="all">All parts of the page</option>' + groupsInOrder().map(function (g) {
          return '<option value="' + g + '"' + (group === g ? ' selected' : '') + '>' + esc(groupName(g)) + '</option>';
        }).join('') + '</select></div>') +
      '<div id="ws-rows"></div>';
    if (!links) {
      $('#ws-q').oninput = function (e) { e.stopPropagation(); query = this.value; drawRows(); };
      $('#ws-group').onchange = function (e) { e.stopPropagation(); group = this.value; drawRows(); };
    }
    drawRows();
  }
  function keyUses(key) { return DEF.elements.filter(function (e) { return e.key === key; }).map(function (e) { return groupName(e.group); }); }
  function drawRows() {
    var box = $('#ws-rows'); if (!box) return;
    var links = tab === 'links', q = query.trim().toLowerCase();
    var els = DEF.elements.filter(function (e) { return links ? e.group === 'links' : e.group !== 'links'; });
    if (!links && group !== 'all') els = els.filter(function (e) { return e.group === group; });
    if (!links && q) els = els.filter(function (e) {
      var t = DEF.texts[e.key] || {}, o = cfg.texts[e.key] || {};
      return [e.label, t.en, t.ar, o.en, o.ar].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    var groups = {}, gorder = [];
    els.forEach(function (e) { if (!groups[e.group]) { groups[e.group] = []; gorder.push(e.group); } groups[e.group].push(e); });
    var GO = links ? gorder.slice() : groupsInOrder(); gorder.sort(function (a, b) { return GO.indexOf(a) - GO.indexOf(b); });
    var shownKey = {};
    box.innerHTML = gorder.length ? gorder.map(function (g) {
      return '<div class="ws-group" data-group="' + esc(g) + '"><h3>' + esc(groupName(g)) + '</h3>' + groups[g].map(function (e) { return row(e, shownKey); }).join('') + '</div>';
    }).join('') : '<div class="empty">Nothing matches.</div>';
    wireRows(box);
  }
  function row(e, shownKey) {
    var t = DEF.texts[e.key], o = cfg.texts[e.key] || {}, hidden = cfg.hidden.indexOf(e.ek) >= 0;
    var kindName = { a: 'Button / link', button: 'Button', input: 'Box', textarea: 'Box', h1: 'Title', h2: 'Title', h3: 'Heading', h4: 'Heading', p: 'Text', label: 'Label', summary: 'Heading' }[e.tag] || (e.kind === 'placeholder' ? 'Box hint' : e.kind === 'label' ? 'Screen-reader label' : 'Text');
    if (e.kind === 'placeholder') kindName = 'Hint inside a box';
    var h = '<div class="ws-row' + (hidden ? ' off' : '') + '" data-ek="' + esc(e.ek) + '" data-key="' + esc(e.key) + '">' +
      '<div class="ws-row-h"><span class="ws-kind">' + kindName + '</span>' +
      (e.hideable ? '<label class="vis"><input type="checkbox" data-vis="' + esc(e.ek) + '"' + (hidden ? '' : ' checked') + '/> Show</label>' : '') + '</div>';
    if (t) {
      var first = !shownKey[e.key]; shownKey[e.key] = 1;
      var long = (t.en || '').length > 70 || t.html;
      var uses = keyUses(e.key);
      var inp = function (lang, def, val) {
        var attrs = ' data-text="' + esc(e.key) + '" data-lang="' + lang + '" placeholder="' + esc(stripTags(def || '')) + '"' + (lang === 'ar' ? ' dir="rtl" lang="ar"' : '');
        return long ? '<textarea rows="3"' + attrs + '>' + esc(val || '') + '</textarea>' : '<input' + attrs + ' value="' + esc(val || '') + '"/>';
      };
      h += '<div class="ws-texts' + (t.ar === null ? ' one' : '') + '">' +
        '<div><span class="lbl">English</span>' + inp('en', t.en, o.en) + '</div>' +
        (t.ar === null ? '' : '<div dir="rtl"><span class="lbl">عربي</span>' + inp('ar', t.ar, o.ar) + '</div>') + '</div>';
      if (t.html) h += '<p class="hint">You can use &lt;em&gt;…&lt;/em&gt; for the coloured italic word, and &lt;br&gt; for a new line.</p>';
      if (uses.length > 1 && first) h += '<p class="hint">This text is also used in: ' + esc(uses.filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ')) + '.</p>';
    } else if (e.label) h += '<p class="ws-label">' + esc(e.label) + '</p>';
    if (e.link) h += '<div class="ws-link"><span class="lbl">Goes to</span><input data-link="' + esc(e.ek) + '" placeholder="' + esc(e.href || '') + '" value="' + esc(cfg.links[e.ek] || '') + '"/></div>';
    else if (e.managed) h += '<p class="hint">Link set under ' + ({ booking: '“Booking &amp; contact → Booking link”', instagram: '“Booking &amp; contact → Instagram”', contact: '“Booking &amp; contact → Email”', latest: 'automatically (newest diary entry)' }[e.managed]) + '.</p>';
    return h + '</div>';
  }
  function stripTags(s) { return String(s).replace(/<[^>]+>/g, ''); }
  function wireRows(box) {
    $$('[data-text]', box).forEach(function (inp) {
      inp.addEventListener('input', function (ev) {
        ev.stopPropagation();
        var k = inp.dataset.text, l = inp.dataset.lang, o = cfg.texts[k] || { en: '', ar: '' };
        o[l] = inp.value; if (!o.en && !o.ar) delete cfg.texts[k]; else cfg.texts[k] = o;
        $$('[data-text="' + cssEsc(k) + '"][data-lang="' + l + '"]', box).forEach(function (x) { if (x !== inp) x.value = inp.value; });
        changed();
      });
    });
    $$('[data-link]', box).forEach(function (inp) {
      inp.addEventListener('input', function (ev) {
        ev.stopPropagation();
        var v = inp.value.trim(), ok = !v || /^(https:\/\/\S+|mailto:\S+|tel:[+\d\s()-]+|#[A-Za-z][\w-]*|\/\S*)$/.test(v);
        inp.classList.toggle('bad', !ok);
        if (v && ok) cfg.links[inp.dataset.link] = v; else delete cfg.links[inp.dataset.link];
        changed();
      });
    });
    $$('[data-vis]', box).forEach(function (cb) {
      cb.addEventListener('change', function (ev) { ev.stopPropagation(); setHidden(cb.dataset.vis, !cb.checked); cb.closest('.ws-row').classList.toggle('off', !cb.checked); changed(); });
    });
  }
  function setHidden(id, hide) {
    var i = cfg.hidden.indexOf(id);
    if (hide && i < 0) cfg.hidden.push(id);
    if (!hide && i >= 0) cfg.hidden.splice(i, 1);
  }

  // sections: order + show/hide
  function sectionOrder() {
    var all = DEF.sections.map(function (s) { return s.id; });
    var o = (cfg.order || []).filter(function (id) { return all.indexOf(id) >= 0; });
    all.forEach(function (id) { if (o.indexOf(id) < 0) o.push(id); });
    return o;
  }
  function tabSections() {
    var m = $('#ws-main'), order = sectionOrder();
    m.innerHTML = '<p class="sub">Move parts of the home page up or down, or hide them. The menu links to a hidden part are hidden in “Texts &amp; buttons”.</p>' +
      '<div class="items">' + order.map(function (id, i) {
        var s = DEF.sections.find(function (x) { return x.id === id; }), hid = cfg.hidden.indexOf('section:' + id) >= 0;
        return '<div class="item sec-row' + (hid ? ' off' : '') + '" data-id="' + id + '"><div class="item-h"><span class="n">' + (i + 1) + '. ' + esc(s.name) + '</span>' +
          '<label class="vis"><input type="checkbox" data-sec="' + id + '"' + (hid ? '' : ' checked') + '/> Show</label>' +
          '<button type="button" data-mv="-1" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button>' +
          '<button type="button" data-mv="1" aria-label="Move down"' + (i < order.length - 1 ? '' : ' disabled') + '>↓</button>' +
          '<button type="button" data-goto="' + id + '">View</button></div></div>';
      }).join('') + '</div>' +
      '<p><button class="btn small" id="sec-reset" type="button">Original order</button></p>';
    $$('[data-sec]', m).forEach(function (cb) { cb.onchange = function () { setHidden('section:' + cb.dataset.sec, !cb.checked); changed(); tabSections(); }; });
    $$('[data-mv]', m).forEach(function (b) {
      b.onclick = function () {
        var o = sectionOrder(), id = b.closest('.sec-row').dataset.id, i = o.indexOf(id), j = i + Number(b.dataset.mv);
        o.splice(j, 0, o.splice(i, 1)[0]); cfg.order = o; changed(); tabSections();
      };
    });
    $$('[data-goto]', m).forEach(function (b) { b.onclick = function () { try { pvFrame().contentWindow.postMessage({ type: 'qscroll', selector: '#' + b.dataset.goto }, location.origin); } catch (e) { /* ignore */ } }; });
    $('#sec-reset').onclick = function () { cfg.order = []; changed(); tabSections(); };
  }

  // colours & fonts
  var PRESETS = {
    'Original': {},
    'Sage': { deep: '#34453a', char: '#1f2a22', mid: '#5a6a5e', mocha: '#5f7f63', taupe: '#a9bfa6', gold: '#b9a978', bg: '#f7f9f5', surface: '#eef2ea', sand: '#d6e0d0' },
    'Rose': { deep: '#5a3840', char: '#2e1d21', mid: '#76595e', mocha: '#9b5562', taupe: '#d4a5ab', gold: '#cf9f86', bg: '#fbf7f6', surface: '#f6eeec', sand: '#ecd3d1' },
    'Ocean': { deep: '#2c4250', char: '#1a2830', mid: '#556a75', mocha: '#36707f', taupe: '#9fbac4', gold: '#c2ae78', bg: '#f6f9fa', surface: '#ecf2f4', sand: '#d3e1e6' },
    'Golden sand': { deep: '#56412c', char: '#33271a', mid: '#7a6550', mocha: '#94693a', taupe: '#d3b68c', gold: '#d2a85d', bg: '#fcf9f4', surface: '#f6efe4', sand: '#ecdcc4' },
  };
  function col(id) { var d = DEF.colors.find(function (c) { return c.id === id; }); return cfg.theme.colors[id] || (d && d.default); }
  function lum(h) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function contrastWarnings() {
    var checks = [['Text', col('deep'), col('bg'), 4.5], ['Headings', col('char'), col('bg'), 4.5], ['Body text', col('mid'), col('bg'), 4.5],
      ['Body text on panels', col('mid'), col('surface'), 4.5], ['Button text', '#ffffff', col('deep'), 4.5], ['Accent', col('mocha'), col('bg'), 3]];
    return checks.filter(function (c) { return ratio(c[1], c[2]) < c[3]; })
      .map(function (c) { return c[0] + ' is hard to read (' + ratio(c[1], c[2]).toFixed(1) + ':1, needs ' + c[3] + ':1)'; });
  }
  function loadFontSamples() {
    if ($('#font-samples')) return;
    var fam = [];
    Object.keys(DEF.fonts).forEach(function (k) { DEF.fonts[k].forEach(function (n) { fam.push('family=' + encodeURIComponent(n).replace(/%20/g, '+')); }); });
    var l = document.createElement('link'); l.id = 'font-samples'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?' + fam.join('&') + '&display=swap'; document.head.appendChild(l);
  }
  function tabLook() {
    loadFontSamples();
    var m = $('#ws-main'), warn = contrastWarnings();
    var FL = { head: ['Headings (English)', 'Your Mind, Your Strength'], body: ['Text (English)', 'A space where strength and self-love come alive.'],
      ar_head: ['Headings (Arabic)', 'عقلكم، قوّتكم'], ar_body: ['Text (Arabic)', 'مساحة تنبض فيها القوة ومحبة الذات.'] };
    m.innerHTML = '<p class="sub">Colours apply to the light theme (dark mode keeps its own calm palette).</p>' +
      '<h3 class="ws-h">Colour themes</h3><div class="presets">' + Object.keys(PRESETS).map(function (n) {
        var p = PRESETS[n], sw = ['deep', 'mocha', 'taupe', 'sand', 'bg'].map(function (k) { return '<i style="background:' + (p[k] || DEF.colors.find(function (c) { return c.id === k; }).default) + '"></i>'; }).join('');
        return '<button type="button" class="preset" data-preset="' + esc(n) + '"><span class="sw">' + sw + '</span>' + esc(n) + '</button>';
      }).join('') + '</div>' +
      '<h3 class="ws-h">Colours</h3><div class="colors">' + DEF.colors.map(function (c) {
        var v = col(c.id);
        return '<label class="color"><input type="color" data-color="' + c.id + '" value="' + v + '"/><span><b>' + esc(c.name) + '</b><input class="hex" data-hex="' + c.id + '" value="' + v + '" maxlength="7"/></span></label>';
      }).join('') + '</div>' +
      (warn.length ? '<div class="warn-box"><b>Readability:</b><ul>' + warn.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>' : '<p class="ok-box">✓ All text is easy to read with these colours.</p>') +
      '<h3 class="ws-h">Fonts</h3><div class="fonts">' + Object.keys(FL).map(function (k) {
        var cur = cfg.theme.fonts[k] || DEF.fonts[k][0];
        return '<div class="field"><label for="font-' + k + '">' + FL[k][0] + '</label><select id="font-' + k + '" data-font="' + k + '">' +
          DEF.fonts[k].map(function (n, i) { return '<option value="' + esc(n) + '"' + (n === cur ? ' selected' : '') + '>' + esc(n) + (i === 0 ? ' (original)' : '') + '</option>'; }).join('') +
          '</select><p class="font-sample" style="font-family:\'' + esc(cur) + '\'"' + (k.indexOf('ar') === 0 ? ' dir="rtl" lang="ar"' : '') + '>' + FL[k][1] + '</p></div>';
      }).join('') + '</div>' +
      '<p><button class="btn danger small" id="look-reset" type="button">Reset to the original design</button></p>';
    $$('[data-preset]', m).forEach(function (b) { b.onclick = function () { cfg.theme.colors = JSON.parse(JSON.stringify(PRESETS[b.dataset.preset])); changed(); tabLook(); }; });
    function setColor(id, v) {
      var d = DEF.colors.find(function (c) { return c.id === id; }).default;
      if (v.toLowerCase() === d) delete cfg.theme.colors[id]; else cfg.theme.colors[id] = v.toLowerCase();
      changed();
      var w = contrastWarnings(), box = $('.warn-box,.ok-box', m);
      box.outerHTML = w.length ? '<div class="warn-box"><b>Readability:</b><ul>' + w.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : '<p class="ok-box">✓ All text is easy to read with these colours.</p>';
    }
    $$('[data-color]', m).forEach(function (inp) {
      inp.addEventListener('input', function (ev) { ev.stopPropagation(); $('[data-hex="' + inp.dataset.color + '"]', m).value = inp.value; setColor(inp.dataset.color, inp.value); });
    });
    $$('[data-hex]', m).forEach(function (inp) {
      inp.addEventListener('input', function (ev) {
        ev.stopPropagation(); var v = inp.value.trim(); if (!/^#[0-9a-f]{6}$/i.test(v)) { inp.classList.add('bad'); return; }
        inp.classList.remove('bad'); $('[data-color="' + inp.dataset.hex + '"]', m).value = v; setColor(inp.dataset.hex, v);
      });
    });
    $$('[data-font]', m).forEach(function (sel) {
      sel.addEventListener('change', function (ev) {
        ev.stopPropagation(); var k = sel.dataset.font;
        if (sel.value === DEF.fonts[k][0]) delete cfg.theme.fonts[k]; else cfg.theme.fonts[k] = sel.value;
        sel.parentNode.querySelector('.font-sample').style.fontFamily = "'" + sel.value + "'"; changed();
      });
    });
    $('#look-reset').onclick = function () { if (confirm('Go back to the original colours and fonts?')) { cfg.theme = { colors: {}, fonts: {} }; changed(); tabLook(); } };
  }

  // labels shown while the site is used ("Read more", "Link copied!", …)
  function tabWords() {
    var m = $('#ws-main'), W = DEF.words;
    m.innerHTML = '<p class="sub">Small labels and messages that appear while visitors use the site. Leave empty to keep the original.</p>' +
      '<div id="ws-rows">' + Object.keys(W).map(function (en) {
        var o = cfg.words[en] || {};
        return '<div class="ws-row"><div class="ws-texts">' +
          '<div><span class="lbl">English</span><input data-word="' + esc(en) + '" data-lang="en" placeholder="' + esc(stripTags(en)) + '" value="' + esc(o.en || '') + '"/></div>' +
          '<div dir="rtl"><span class="lbl">عربي</span><input dir="rtl" lang="ar" data-word="' + esc(en) + '" data-lang="ar" placeholder="' + esc(stripTags(W[en])) + '" value="' + esc(o.ar || '') + '"/></div></div></div>';
      }).join('') + '</div>';
    $$('[data-word]', m).forEach(function (inp) {
      inp.addEventListener('input', function (ev) {
        ev.stopPropagation();
        var k = inp.dataset.word, o = cfg.words[k] || { en: '', ar: '' }; o[inp.dataset.lang] = inp.value;
        if (!o.en.trim() && !o.ar.trim()) delete cfg.words[k]; else cfg.words[k] = o;
        Q.setDirty(true); schedulePreview(true);
      });
    });
  }

  // features: buttons the page draws itself
  function tabFeatures() {
    var m = $('#ws-main');
    m.innerHTML = '<p class="sub">Turn whole features on or off everywhere on the site.</p><div class="items">' + DEF.features.map(function (f) {
      var on = cfg.hidden.indexOf('feature:' + f.id) < 0;
      return '<label class="item feat' + (on ? '' : ' off') + '"><input type="checkbox" data-feat="' + f.id + '"' + (on ? ' checked' : '') + '/> <span>' + esc(f.name) + '</span></label>';
    }).join('') + '</div><p class="hint">The “Ask Qouwati” chat has its own section: Chat.</p>';
    $$('[data-feat]', m).forEach(function (cb) { cb.onchange = function () { setHidden('feature:' + cb.dataset.feat, !cb.checked); cb.closest('.feat').classList.toggle('off', !cb.checked); changed(); }; });
  }

  // ── Chat ────────────────────────────────────────────────────────────────
  Q.views.chat = function () {
    cfg = loadCfg();
    var c = cfg.chat, v = $('#view');
    v.innerHTML = '<div class="bar"><span class="grow"></span><span class="dirty"></span><button class="btn primary" id="save" type="button">Save</button></div>' +
      '<div class="head"><h2>Chat – “Ask Qouwati”</h2></div>' +
      '<div class="card"><label class="switch big"><input type="checkbox" id="chat-on"' + (c.enabled ? ' checked' : '') + '/> Show the chat on the website</label>' +
      '<p class="hint">When it is off, the chat button disappears and the chat stops answering. The crisis support numbers stay on the site.</p></div>' +
      '<div class="card"><h3 class="ws-h">Greeting</h3><p class="hint">The first message visitors see. Leave empty for the original.</p><div class="cols">' +
      Q.field('chat-g', 'English', c.greeting, { textarea: true, rows: 4, ph: "Hi, I'm Ask Qouwati 🌿 I can help you find what Aya has written about how you're feeling — in English or Arabic. What's on your mind?" }) +
      Q.field('chat-g-ar', 'عربي', c.greeting_ar, { textarea: true, rows: 4, ar: true, ph: 'أهلًا، أنا «اسألوا قُوَّتي» 🌿 أساعدكم في إيجاد ما كتبته آية عمّا تشعرون به، بالعربية أو الإنجليزية. ما الذي يشغل بالكم؟' }) +
      '</div></div>';
    $('#save').onclick = function () {
      cfg.chat = { enabled: $('#chat-on').checked, greeting: Q.val('chat-g').trim(), greeting_ar: Q.val('chat-g-ar').trim() };
      saveCfg();
    };
  };

  // ── Stats ───────────────────────────────────────────────────────────────
  var statDays = 30;
  Q.views.stats = function () {
    var v = $('#view');
    v.innerHTML = '<div class="head"><h2>Stats</h2><select id="st-days" aria-label="Period">' + [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year']].map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === statDays ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '<p class="sub">Counted without cookies or personal data. Visitors with “Do Not Track” on are not counted.</p><div id="st-body"><div class="empty">Loading…</div></div>';
    $('#st-days').onchange = function (e) { e.stopPropagation(); statDays = Number(this.value); Q.views.stats(); };
    Q.api('stats?days=' + statDays).then(drawStats).catch(function (e) { if (e.message !== 'signed out') $('#st-body').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  };
  function pct(o, k) { var t = Object.values(o).reduce(function (a, b) { return a + b; }, 0); return t ? Math.round(100 * (o[k] || 0) / t) + '%' : '–'; }
  function drawStats(d) {
    var reads = d.days.reduce(function (a, x) { return a + x.reads; }, 0);
    var max = Math.max.apply(null, d.days.map(function (x) { return x.views; }).concat([1]));
    var W = 720, H = 170, bw = W / d.days.length;
    var bars = d.days.map(function (x, i) {
      var h = Math.round((x.views / max) * (H - 24));
      return '<rect x="' + (i * bw + 1).toFixed(1) + '" y="' + (H - h - 18) + '" width="' + Math.max(bw - 2, 1).toFixed(1) + '" height="' + h + '" rx="2"><title>' + x.day + ': ' + x.views + ' visits, ' + x.reads + ' reads</title></rect>';
    }).join('');
    var ticks = [0, Math.floor(d.days.length / 2), d.days.length - 1].map(function (i) {
      return '<text x="' + (i * bw + bw / 2) + '" y="' + (H - 3) + '" text-anchor="' + (i === 0 ? 'start' : i === d.days.length - 1 ? 'end' : 'middle') + '">' + d.days[i].day.slice(5) + '</text>'; }).join('');
    var title = {}; state.posts.forEach(function (p) { if (p.data) title[p.slug] = p.data.title; });
    var top = Object.entries(d.posts).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10);
    var refs = Object.entries(d.ref).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8);
    $('#st-body').innerHTML =
      '<div class="kpis"><div class="kpi"><b>' + d.total + '</b><span>visits</span></div><div class="kpi"><b>' + reads + '</b><span>diary entries opened</span></div>' +
      '<div class="kpi"><b>' + pct(d.device, 'phone') + '</b><span>on phones</span></div><div class="kpi"><b>' + pct(d.lang, 'ar') + '</b><span>in Arabic</span></div>' +
      '<div class="kpi"><b>' + (d.pages.links || 0) + '</b><span>links-page visits</span></div></div>' +
      '<div class="card"><h3 class="ws-h">Visits per day</h3><svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Visits per day">' + bars + ticks + '</svg></div>' +
      '<div class="cols"><div class="card"><h3 class="ws-h">Most-read entries</h3>' + (top.length ? '<ol class="toplist">' + top.map(function (t) {
        return '<li><span>' + esc(title[t[0]] || t[0]) + '</span><b>' + t[1] + '</b></li>'; }).join('') + '</ol>' : '<p class="hint">No entries opened yet.</p>') + '</div>' +
      '<div class="card"><h3 class="ws-h">Where visitors came from</h3>' + (refs.length ? '<ol class="toplist">' + refs.map(function (t) {
        return '<li><span>' + esc(t[0]) + '</span><b>' + t[1] + '</b></li>'; }).join('') + '</ol>' : '<p class="hint">Mostly direct visits so far (typed address, bookmarks, apps).</p>') + '</div></div>';
  }

  // ── History ─────────────────────────────────────────────────────────────
  function friendly(m) {
    m = String(m || '');
    var r = [[/^Editor: undo "(.*)"$/, 'Undid: $1'], [/^Editor: update diary entry "(.*)"$/, 'Edited diary entry “$1”'], [/^Editor: add diary entry "(.*)"$/, 'Published diary entry “$1”'],
      [/^Editor: delete diary entry "(.*)"$/, 'Deleted diary entry “$1”'], [/^Editor: (update|add) site$/, 'Changed website & buttons / chat'],
      [/^Editor: (update|add) settings$/, 'Changed booking & contact'], [/^Editor: (update|add) photos$/, 'Changed photos'],
      [/^Editor: (update|add) (topics|tips|faqs|affirmations|resources)$/, 'Changed $2']];
    for (var i = 0; i < r.length; i++) if (r[i][0].test(m)) return m.replace(r[i][0], r[i][1]).replace('faqs', 'questions');
    return m.replace(/^Editor: /, '') + (/^Editor:/.test(m) ? '' : ' (website update)');
  }
  function when(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var s = (Date.now() - d) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  Q.views.history = function () {
    var v = $('#view');
    v.innerHTML = '<div class="head"><h2>History</h2></div><p class="sub">Every save, newest first. “Undo” puts the items changed in that save back the way they were just before it.</p><div id="hi-list"><div class="empty">Loading…</div></div>';
    Q.api('history').then(function (d) {
      var items = d.items || [];
      $('#hi-list').innerHTML = items.length ? '<div class="rows">' + items.map(function (c) {
        var mine = /^Editor:/.test(c.message);
        return '<div class="row static"><span class="t"><strong>' + esc(friendly(c.message)) + '</strong><span>' + esc(when(c.date)) + '</span></span>' +
          (mine ? '<button class="btn small" type="button" data-undo="' + esc(c.sha) + '" data-msg="' + esc(friendly(c.message)) + '">Undo</button>' : '<span class="badge">by Hadi</span>') + '</div>';
      }).join('') + '</div>' : '<div class="empty">No saves yet.</div>';
      $$('[data-undo]').forEach(function (b) {
        b.onclick = function () {
          if (!confirm('Undo “' + b.dataset.msg + '”?\n\nThe items changed in that save go back to how they were just before it. Later changes to those same items are undone too.')) return;
          Q.busy(true);
          Q.api('undo', 'POST', { sha: b.dataset.undo }).then(function (r) {
            Q.toast('Undone. The website updates in about a minute.');
            return Q.reload().then(function () { Q.go('history'); });
          }).catch(function (e) { if (e.message !== 'signed out') Q.toast(e.message, true); }).then(function () { Q.busy(false); });
        };
      });
    }).catch(function (e) { if (e.message !== 'signed out') $('#hi-list').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  };
})();
