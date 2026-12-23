/* Qouwati editor – qouwati.com/admin
   Signs in with one username + password (checked by /api/admin), loads the content files,
   and saves each change back. The site rebuilds itself about a minute after a save. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  var state = { posts: [], site: {}, view: 'diary', dirty: false, editing: null };
  var VIEWS = {};   // extra sections registered by editor-more.js
  // photos uploaded in this visit are shown from the device: the website only has them after its next update
  var local = {};
  function imgTag(path, alt, style) {
    return '<img src="' + esc(local[path] || path) + '" alt="' + esc(alt) + '"' + (style ? ' style="' + style + '"' : '') +
      ' onerror="this.outerHTML=\'<div class=ph>Saved – visible once the website updates (about a minute)</div>\'"/>';
  }

  // ── server ──────────────────────────────────────────────────────────────
  function api(path, method, body) {
    return fetch('/api/admin/' + path, {
      method: method || 'GET', credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401 && path !== 'login') { showLogin(path === 'me' ? '' : 'Your session ended. Please sign in again.'); throw new Error('signed out'); }
        if (!r.ok) throw new Error(d.error || 'Something went wrong (' + r.status + ')');
        return d;
      });
    });
  }
  function busy(on) { $('#busy').hidden = !on; }
  var toastT;
  function toast(msg, bad) {
    var t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'toast' + (bad ? ' bad' : ''); }, bad ? 6000 : 3800);
  }
  var SAVED = 'Saved. The website updates in about a minute.';

  // ── sign in ─────────────────────────────────────────────────────────────
  function showLogin(msg) {
    $('#app').hidden = true; $('#login').hidden = false;
    $('#login-err').textContent = msg || '';
    setTimeout(function () { ($('#u').value ? $('#p') : $('#u')).focus(); }, 50);
  }
  $('#pw-show').addEventListener('click', function () {
    var p = $('#p'), show = p.type === 'password';
    p.type = show ? 'text' : 'password'; this.textContent = show ? 'Hide' : 'Show';
    this.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#login-btn'); btn.disabled = true; btn.textContent = 'Signing in…'; $('#login-err').textContent = '';
    api('login', 'POST', { username: $('#u').value, password: $('#p').value })
      .then(function () { $('#p').value = ''; return start(); })
      .catch(function (err) { $('#login-err').textContent = err.message; })
      .then(function () { btn.disabled = false; btn.textContent = 'Sign in'; });
  });
  $('#logout').addEventListener('click', function () {
    if (!leaveOk()) return;
    api('logout', 'POST').catch(function () {}).then(function () { state.dirty = false; showLogin('You are signed out.'); });
  });

  function start() {
    busy(true);
    return api('content').then(function (d) {
      state.posts = d.posts || []; state.site = d.site || {};
      $('#login').hidden = true; $('#app').hidden = false;
      go(state.view, true);
    }).catch(function (err) { if (err.message !== 'signed out') showLogin(err.message); })
      .then(function () { busy(false); });
  }

  // ── navigation & unsaved changes ────────────────────────────────────────
  function leaveOk() { return !state.dirty || confirm('You have changes that are not saved. Leave without saving?'); }
  function setDirty(on) {
    state.dirty = on;
    var d = $('.dirty'); if (d) d.textContent = on ? 'Unsaved changes' : '';
  }
  window.addEventListener('beforeunload', function (e) { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
  $('#nav').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-view]'); if (!b) return;
    if (!leaveOk()) return;
    go(b.dataset.view);
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      var s = $('#save'); if (s && !s.disabled) { e.preventDefault(); s.click(); }
    }
  });
  function go(view, keepScroll) {
    state.view = view; setDirty(false); state.editing = null;
    $$('#nav button').forEach(function (b) { b.toggleAttribute('aria-current', b.dataset.view === view); if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); });
    var v = $('#view'); v.oninput = null; v.className = 'view';
    if (VIEWS[view]) VIEWS[view](); else if (view === 'diary') renderDiary(); else if (view === 'settings') renderSettings(); else if (view === 'photos') renderPhotos(); else renderList(view);
    if (!keepScroll) window.scrollTo(0, 0);
    v.focus({ preventScroll: true });
  }
  function onInput(e) { if (e.target.matches('input,textarea,select') && e.target.id !== 'q') setDirty(true); }
  $('#view').addEventListener('input', onInput); $('#view').addEventListener('change', onInput);

  // ── shared bits ─────────────────────────────────────────────────────────
  function topics() { return ((state.site.topics && state.site.topics.data && state.site.topics.data.items) || []).map(function (t) { return t; }); }
  function topicAr(name) { var t = topics().find(function (x) { return x.name === name; }); return t && t.name_ar ? t.name_ar : ''; }
  function field(id, label, value, opts) {
    opts = opts || {};
    var ar = opts.ar ? ' dir="rtl" lang="ar"' : '';
    var req = opts.required ? ' class="req"' : '';
    var input = opts.textarea
      ? '<textarea id="' + id + '"' + ar + (opts.rows ? ' rows="' + opts.rows + '"' : '') + (opts.cls ? ' class="' + opts.cls + '"' : '') + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') + '>' + esc(value) + '</textarea>'
      : '<input id="' + id + '"' + ar + ' value="' + esc(value) + '"' + (opts.type ? ' type="' + opts.type + '"' : '') + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') + '/>';
    return '<div class="field"><label for="' + id + '"' + req + '>' + label + '</label>' + input + (opts.hint ? '<p class="hint">' + opts.hint + '</p>' : '') + '</div>';
  }
  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }

  // ── My Diary: list ──────────────────────────────────────────────────────
  function sortedPosts() {
    return state.posts.filter(function (p) { return p.data; }).slice().sort(function (a, b) {
      return String(b.data.date).localeCompare(String(a.data.date));
    });
  }
  function renderDiary() {
    var v = $('#view');
    v.innerHTML = '<div class="head"><h2>My Diary</h2><button class="btn primary" id="new-post" type="button">＋ New entry</button></div>' +
      '<p class="sub">Click an entry to edit it. Drafts are hidden from the website.</p>' +
      '<div class="field search"><label for="q" class="lbl">Search</label><input id="q" type="search" placeholder="Title in English or Arabic"/></div>' +
      '<div class="rows" id="rows"></div>';
    function draw() {
      var q = val('q').trim().toLowerCase();
      var list = sortedPosts().filter(function (p) {
        return !q || (p.data.title + ' ' + (p.data.title_ar || '')).toLowerCase().indexOf(q) >= 0;
      });
      $('#rows').innerHTML = list.length ? list.map(function (p) {
        var d = p.data;
        return '<button class="row" type="button" data-slug="' + esc(p.slug) + '"><span class="t"><strong>' + esc(d.title) + '</strong>' +
          '<span>' + esc(d.date) + ' · ' + esc(d.tag) + (d.title_ar ? ' · <span lang="ar">' + esc(d.title_ar) + '</span>' : '') + '</span></span>' +
          (d.draft ? '<span class="badge draft">Draft</span>' : '') +
          (!d.title_ar || !d.body_ar ? '<span class="badge noar">No Arabic yet</span>' : '') + '</button>';
      }).join('') : '<div class="empty">No entries found.</div>';
    }
    draw();
    $('#q').addEventListener('input', function (e) { e.stopPropagation(); draw(); });
    $('#rows').addEventListener('click', function (e) {
      var r = e.target.closest('.row'); if (r) editPost(r.dataset.slug);
    });
    $('#new-post').addEventListener('click', function () { editPost(null); });
  }

  // ── My Diary: one entry ─────────────────────────────────────────────────
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function slugify(s) {
    return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '') || 'entry';
  }
  function freeSlug(base) {
    var s = base, i = 2;
    while (state.posts.some(function (p) { return p.slug === s; })) s = base + '-' + i++;
    return s;
  }
  function editPost(slug) {
    var p = slug ? state.posts.find(function (x) { return x.slug === slug; }) : null;
    var d = p ? p.data : { title: '', title_ar: '', date: today(), tag: (topics()[0] || {}).name || 'Mental Health', draft: false, excerpt: '', excerpt_ar: '', body: '', body_ar: '', image: '' };
    state.editing = { slug: slug, sha: p ? p.sha : null, image: d.image || '' };
    var tops = topics(); if (d.tag && !tops.some(function (t) { return t.name === d.tag; })) tops = tops.concat([{ name: d.tag, name_ar: '' }]);
    var v = $('#view');
    v.innerHTML =
      '<div class="bar"><button class="btn small" id="back" type="button">← All entries</button><span class="grow"></span><span class="dirty"></span>' +
      (p ? '<button class="btn danger small" id="del" type="button">Delete</button>' : '') +
      '<button class="btn primary" id="save" type="button">' + (p ? 'Save' : 'Publish') + '</button></div>' +
      '<div class="head"><h2>' + (p ? 'Edit entry' : 'New entry') + '</h2></div>' +
      '<div class="card"><div class="grid3">' +
        '<label class="switch"><input type="checkbox" id="draft"' + (d.draft ? ' checked' : '') + '/> Draft <span class="hint">(hidden from the site)</span></label>' +
        field('date', 'Date', d.date, { type: 'date', required: true }) +
        '<div class="field"><span class="lbl req">Topic</span><div class="topics" role="radiogroup" aria-label="Topic">' +
          tops.map(function (t, i) {
            return '<label><input type="radio" name="tag" value="' + esc(t.name) + '"' + (t.name === d.tag ? ' checked' : '') + '/> ' + esc(t.name) +
              (t.name_ar ? ' · <span lang="ar">' + esc(t.name_ar) + '</span>' : '') + '</label>';
          }).join('') + '</div><p class="hint">Need another topic? Add it under <a href="#" id="to-topics">Topics</a>.</p></div>' +
      '</div>' +
      '<div class="field"><span class="lbl">Photo (optional)</span><div class="photo" id="photo"></div>' +
        '<p class="hint">Without a photo, the site draws its own soft artwork. Photos are resized and their location data removed.</p></div></div>' +
      '<div class="cols">' +
        '<div class="card"><div class="col-h">English</div>' +
          field('title', 'Title', d.title, { required: true, hint: 'Emoji are fine 🌱' }) +
          field('excerpt', 'Short summary (shown on the card)', d.excerpt, { textarea: true, rows: 3 }) +
          textBlock('body', 'Text', d.body, false) + '</div>' +
        '<div class="card" dir="rtl" lang="ar"><div class="col-h"><span>العربية</span><span class="hint" lang="en" dir="ltr">Optional – English shows until this is filled</span></div>' +
          field('title_ar', 'العنوان', d.title_ar, { ar: true }) +
          field('excerpt_ar', 'ملخّص قصير (يظهر على البطاقة)', d.excerpt_ar, { textarea: true, rows: 3, ar: true }) +
          textBlock('body_ar', 'النص', d.body_ar, true) + '</div>' +
      '</div>';
    drawPhoto();
    window.scrollTo(0, 0);
    $('#back').addEventListener('click', function () { if (leaveOk()) go('diary'); });
    $('#to-topics').addEventListener('click', function (e) { e.preventDefault(); if (leaveOk()) go('topics'); });
    $('#save').addEventListener('click', savePost);
    if (p) $('#del').addEventListener('click', deletePost);
    wireText('body'); wireText('body_ar');
  }
  function textBlock(id, label, value, ar) {
    var t = ar ? { b: 'غامق', i: 'مائل', h: 'عنوان', ul: '• قائمة', ol: '1. قائمة', q: '“ اقتباس', a: 'رابط', pv: 'معاينة', ed: 'تحرير' }
               : { b: 'Bold', i: 'Italic', h: 'Heading', ul: '• List', ol: '1. List', q: '“ Quote', a: 'Link', pv: 'Preview', ed: 'Edit' };
    return '<div class="field"><label for="' + id + '">' + label + '</label>' +
      '<div class="tools" data-for="' + id + '">' +
        '<button type="button" data-md="b" title="' + t.b + '"><b>B</b></button>' +
        '<button type="button" data-md="i" title="' + t.i + '"><i>I</i></button>' +
        '<button type="button" data-md="h">' + t.h + '</button>' +
        '<button type="button" data-md="ul">' + t.ul + '</button>' +
        '<button type="button" data-md="ol">' + t.ol + '</button>' +
        '<button type="button" data-md="q">' + t.q + '</button>' +
        '<button type="button" data-md="a">' + t.a + '</button>' +
        '<span class="sp"></span><button type="button" data-md="pv" data-pv="' + t.pv + '" data-ed="' + t.ed + '">' + t.pv + '</button>' +
      '</div>' +
      '<textarea id="' + id + '" class="body"' + (ar ? ' dir="rtl" lang="ar"' : '') + '>' + esc(value) + '</textarea>' +
      '<div class="preview" id="' + id + '-pv"' + (ar ? ' dir="rtl" lang="ar"' : '') + ' hidden></div>' +
      '<p class="hint"' + (ar ? ' dir="rtl"' : '') + '>' + (ar ? 'اتركوا سطرًا فارغًا بين الفقرات.' : 'Leave an empty line between paragraphs.') + '</p></div>';
  }
  function wireText(id) {
    var ta = document.getElementById(id), tools = $('.tools[data-for="' + id + '"]'), pv = document.getElementById(id + '-pv');
    tools.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var k = b.dataset.md;
      if (k === 'pv') {
        var showing = !pv.hidden;
        if (showing) { pv.hidden = true; ta.hidden = false; b.textContent = b.dataset.pv; ta.focus(); }
        else { pv.innerHTML = md(ta.value) || '<p class="hint">Nothing written yet.</p>'; pv.hidden = false; ta.hidden = true; b.textContent = b.dataset.ed; }
        return;
      }
      if (!pv.hidden) return;
      var s = ta.selectionStart, en = ta.selectionEnd, sel = ta.value.slice(s, en), before = ta.value.slice(0, s), after = ta.value.slice(en), ins, cs, ce;
      function lines(prefix) {
        var ls = (sel || '').split('\n');
        return ls.map(function (l, i) { return (typeof prefix === 'function' ? prefix(i) : prefix) + l; }).join('\n');
      }
      var atLineStart = !before || before.endsWith('\n');
      var nl = atLineStart ? '' : '\n';
      if (k === 'b') { ins = '**' + (sel || 'bold text') + '**'; cs = s + 2; ce = cs + (sel || 'bold text').length; }
      else if (k === 'i') { ins = '*' + (sel || 'italic text') + '*'; cs = s + 1; ce = cs + (sel || 'italic text').length; }
      else if (k === 'h') { ins = nl + '### ' + (sel || 'Heading'); cs = s + nl.length + 4; ce = s + ins.length; }
      else if (k === 'ul') { ins = nl + lines('- '); cs = ce = s + ins.length; }
      else if (k === 'ol') { ins = nl + lines(function (i) { return (i + 1) + '. '; }); cs = ce = s + ins.length; }
      else if (k === 'q') { ins = nl + lines('> '); cs = ce = s + ins.length; }
      else if (k === 'a') {
        var url = prompt('Link address (starts with https://)', 'https://'); if (!url || !/^(https?:\/\/|mailto:|tel:)/.test(url)) return;
        ins = '[' + (sel || 'link text') + '](' + url.trim() + ')'; cs = s + 1; ce = cs + (sel || 'link text').length;
      }
      ta.value = before + ins + after; ta.focus(); ta.setSelectionRange(cs, ce); setDirty(true);
    });
  }

  // photo: resize in the browser (removes location data), upload, keep the path
  function drawPhoto() {
    var box = $('#photo'), img = state.editing.image;
    box.innerHTML = (img ? imgTag(img, 'Current photo') : '<div class="ph">No photo</div>') +
      '<label class="btn small" tabindex="0">' + (img ? 'Change photo' : 'Choose photo') +
      '<input type="file" id="photo-in" accept="image/jpeg,image/png,image/webp" hidden/></label>' +
      (img ? '<button type="button" class="btn small danger" id="photo-rm">Remove</button>' : '');
    $('#photo-in').addEventListener('change', function () { if (this.files[0]) uploadPhoto(this.files[0]); });
    var lbl = box.querySelector('label'); lbl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#photo-in').click(); } });
    if (img) $('#photo-rm').addEventListener('click', function () { state.editing.image = ''; setDirty(true); drawPhoto(); });
  }
  function shrink(file, crop) {
    return new Promise(function (ok, fail) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var max = 1600, w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas');
        if (crop) {   // fill crop.w × crop.h, centred (link previews need an exact size)
          c.width = crop.w; c.height = crop.h;
          var sc = Math.max(crop.w / w, crop.h / h), dw = w * sc, dh = h * sc;
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, crop.w, crop.h);
          g.drawImage(im, (crop.w - dw) / 2, (crop.h - dh) / 2, dw, dh);
        } else {
          c.width = Math.round(w * k); c.height = Math.round(h * k);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        }
        URL.revokeObjectURL(url);
        c.toBlob(function (b) {
          if (crop) return c.toBlob(function (j) { j ? ok(j) : fail(new Error('Could not read this photo')); }, 'image/jpeg', 0.86);
          if (b && b.type === 'image/webp') return ok(b);
          c.toBlob(function (j) { j ? ok(j) : fail(new Error('Could not read this photo')); }, 'image/jpeg', 0.85);
        }, 'image/webp', 0.82);
      };
      im.onerror = function () { URL.revokeObjectURL(url); fail(new Error('Could not read this photo')); };
      im.src = url;
    });
  }
  function uploadPhoto(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('Please choose a JPG, PNG or WebP photo.', true);
    busy(true);
    var blobUrl;
    shrink(file).then(function (blob) {
      blobUrl = URL.createObjectURL(blob);
      return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.readAsDataURL(blob); });
    }).then(function (b64) {
      return api('upload', 'POST', { name: (val('title') || file.name).replace(/\.[^.]+$/, ''), data: b64 });
    }).then(function (d) {
      local[d.path] = blobUrl; state.editing.image = d.path; setDirty(true); drawPhoto();
      toast('Photo added. Press ' + ($('#save').textContent) + ' to keep it on this entry.');
    }).catch(function (e) { if (e.message !== 'signed out') toast(e.message, true); })
      .then(function () { busy(false); });
  }

  function collectPost() {
    var tag = ($('input[name=tag]:checked') || {}).value || '';
    return {
      title: val('title').trim(), title_ar: val('title_ar').trim(), date: val('date'), tag: tag,
      draft: $('#draft').checked, excerpt: val('excerpt').trim(), excerpt_ar: val('excerpt_ar').trim(),
      body: val('body'), body_ar: val('body_ar'), image: state.editing.image || '',
    };
  }
  function savePost() {
    var d = collectPost();
    if (!d.title) { toast('Please write an English title.', true); $('#title').focus(); return; }
    if (!d.date) { toast('Please pick a date.', true); $('#date').focus(); return; }
    if (!d.tag) { toast('Please choose a topic.', true); return; }
    if (!d.body.trim()) { toast('Please write the English text.', true); $('#body').hidden = false; $('#body').focus(); return; }
    var ed = state.editing, slug = ed.slug || freeSlug(slugify(d.title)), btn = $('#save');
    btn.disabled = true; busy(true);
    api('file', 'PUT', { path: 'posts/' + slug, sha: ed.sha, data: d }).then(function (r) {
      var existing = state.posts.find(function (p) { return p.slug === slug; });
      if (existing) { existing.sha = r.sha; existing.data = r.data; }
      else state.posts.push({ slug: slug, sha: r.sha, data: r.data });
      ed.slug = slug; ed.sha = r.sha; setDirty(false);
      toast(d.draft ? 'Saved as a draft (hidden from the website).' : SAVED);
      btn.textContent = 'Save';
      if (!$('#del')) editPost(slug);
    }).catch(function (e) { if (e.message !== 'signed out') toast(e.message, true); })
      .then(function () { btn.disabled = false; busy(false); });
  }
  function deletePost() {
    var ed = state.editing, p = state.posts.find(function (x) { return x.slug === ed.slug; });
    if (!confirm('Delete "' + (p ? p.data.title : ed.slug) + '"? It will disappear from the website.\n\nTip: tick "Draft" instead if you only want to hide it.')) return;
    busy(true);
    api('file', 'DELETE', { path: 'posts/' + ed.slug, sha: ed.sha }).then(function () {
      state.posts = state.posts.filter(function (x) { return x.slug !== ed.slug; });
      setDirty(false); toast('Deleted. The website updates in about a minute.'); go('diary');
    }).catch(function (e) { if (e.message !== 'signed out') toast(e.message, true); })
      .then(function () { busy(false); });
  }

  // ── Photos: hero, Aya's photo, link preview ─────────────────────────────
  var PHOTOS = [
    { k: 'hero', title: 'Home page picture', where: 'The large picture at the top of the home page (shown tall, about 4 × 5).', ph: 'Using the site\'s drawn artwork' },
    { k: 'portrait', title: 'Aya\'s photo', where: 'The “My DNA” section, and the round picture on the links page.', ph: 'Using the site\'s drawn artwork' },
    { k: 'share', title: 'Link preview picture', where: 'Shown when someone shares the website on WhatsApp, Instagram, Facebook… It is cut to 1200 × 630 automatically. Apps can take a few days to show a new one.', ph: 'Using the Qouwati preview design', crop: { w: 1200, h: 630 } },
  ];
  function renderPhotos() {
    var cur = JSON.parse(JSON.stringify((state.site.photos && state.site.photos.data) || { hero: '', portrait: '', share: '' }));
    var v = $('#view');
    function draw() {
      v.innerHTML =
        '<div class="bar"><span class="grow"></span><span class="dirty"></span><button class="btn primary" id="save" type="button">Save</button></div>' +
        '<div class="head"><h2>Photos</h2></div>' +
        '<p class="sub">Photos are resized and their location data removed. Remove a photo to go back to the drawn artwork.</p>' +
        PHOTOS.map(function (p) {
          var src = cur[p.k];
          return '<div class="card"><div class="photo-h"><h3>' + p.title + '</h3><p class="hint">' + p.where + '</p></div><div class="photo">' +
            (src ? imgTag(src, p.title, p.crop ? 'width:240px;height:126px' : '') : '<div class="ph">' + p.ph + '</div>') +
            '<label class="btn small" tabindex="0">' + (src ? 'Change' : 'Choose photo') +
            '<input type="file" data-k="' + p.k + '" accept="image/jpeg,image/png,image/webp" hidden/></label>' +
            (src ? '<button type="button" class="btn small danger" data-rm="' + p.k + '">Remove</button>' : '') +
            '</div></div>';
        }).join('');
      $$('input[type=file]', v).forEach(function (inp) {
        inp.addEventListener('change', function () {
          var f = inp.files[0], p = PHOTOS.find(function (x) { return x.k === inp.dataset.k; }); if (!f) return;
          if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return toast('Please choose a JPG, PNG or WebP photo.', true);
          busy(true); var blobUrl;
          shrink(f, p.crop).then(function (blob) {
            blobUrl = URL.createObjectURL(blob);
            return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.readAsDataURL(blob); });
          }).then(function (b64) { return api('upload', 'POST', { name: p.k, data: b64 }); })
            .then(function (d) { local[d.path] = blobUrl; cur[p.k] = d.path; draw(); setDirty(true); toast('Photo added. Press Save to use it on the website.'); })
            .catch(function (e) { if (e.message !== 'signed out') toast(e.message, true); })
            .then(function () { busy(false); });
        });
        var lbl = inp.closest('label');
        lbl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
      });
      $$('[data-rm]', v).forEach(function (b) {
        b.addEventListener('click', function () { cur[b.dataset.rm] = ''; draw(); setDirty(true); });
      });
      $('#save').addEventListener('click', function () { saveSite('photos', cur); });
      if (state.dirty) setDirty(true);
    }
    draw();
  }

  // ── Booking & contact ───────────────────────────────────────────────────
  function renderSettings() {
    var s = (state.site.settings && state.site.settings.data) || {};
    $('#view').innerHTML =
      '<div class="bar"><span class="grow"></span><span class="dirty"></span><button class="btn primary" id="save" type="button">Save</button></div>' +
      '<div class="head"><h2>Booking &amp; contact</h2></div>' +
      '<div class="card">' +
        field('calendly_url', 'Booking link (Calendly)', s.calendly_url, { ph: 'https://calendly.com/…', hint: 'Every “Book a session” button on the website and the links page opens this. Leave it empty to hide those buttons.' }) +
        field('email', 'Email', s.email, { type: 'email', required: true }) +
        field('phone', 'Phone (as it should appear)', s.phone) +
        field('whatsapp', 'WhatsApp number', s.whatsapp, { hint: 'Digits only, with country code, e.g. 96170861490' }) +
        field('instagram', 'Instagram username', s.instagram, { hint: 'Without the @' }) +
        '<div class="cols">' + field('location', 'Location – English', s.location) + field('location_ar', 'الموقع – عربي', s.location_ar, { ar: true }) + '</div>' +
      '</div>';
    $('#save').addEventListener('click', function () {
      var data = {}; ['calendly_url', 'email', 'phone', 'whatsapp', 'instagram', 'location', 'location_ar'].forEach(function (k) { data[k] = val(k).trim(); });
      saveSite('settings', data);
    });
  }

  // ── lists: topics, tips, questions, affirmations, resources ────────────
  var LISTS = {
    topics: { title: 'Topics', one: 'topic', sub: 'The topic filter on “My Diary” follows this order. A topic shows on the site once an entry uses it.',
      fields: [['name', 'Topic – English', 'input', true], ['name_ar', 'الموضوع – عربي', 'input', false, true],
        ['art', 'Artwork for entries without a photo', 'select', false, false, [['ripples', 'Ripples'], ['crescent', 'Crescent moon'], ['circles', 'Two circles'], ['leaf', 'Leaf'], ['sun', 'Sun']]]],
      blank: { name: '', name_ar: '', art: 'sun' } },
    tips: { title: 'Tips', one: 'tip', sub: 'Shown as “Gentle Reminders” on the home page.',
      fields: [['title', 'Tip – English', 'input', true], ['title_ar', 'النصيحة – عربي', 'input', false, true], ['text', 'Explanation – English', 'textarea'], ['text_ar', 'الشرح – عربي', 'textarea', false, true]],
      blank: { title: '', text: '', title_ar: '', text_ar: '' } },
    faqs: { title: 'Questions', one: 'question', sub: 'The “Frequent Questions” on the home page.',
      fields: [['q', 'Question – English', 'input', true], ['q_ar', 'السؤال – عربي', 'input', false, true], ['a', 'Answer – English', 'textarea', true], ['a_ar', 'الجواب – عربي', 'textarea', false, true]],
      blank: { q: '', a: '', q_ar: '', a_ar: '' } },
    affirmations: { title: 'Affirmations', one: 'affirmation', sub: 'One is shown at a time on the home page; “Another one” shows the next.',
      fields: [['text', 'English', 'input', true], ['text_ar', 'عربي', 'input', false, true]],
      blank: { text: '', text_ar: '' } },
    resources: { title: 'Resources', one: 'resource', sub: 'Books, apps and support lines under “Helpful Resources”.',
      fields: [['type', 'Kind', 'select', false, false, [['Book', 'Book · كتاب'], ['App', 'App · تطبيق'], ['Crisis Line', 'Support line · خط دعم']]],
        ['title', 'Name – English', 'input', true], ['title_ar', 'الاسم – عربي', 'input', false, true],
        ['text', 'Description – English', 'textarea'], ['text_ar', 'الوصف – عربي', 'textarea', false, true],
        ['link', 'Link (optional, starts with https://)', 'input']],
      blank: { type: 'Book', title: '', text: '', title_ar: '', text_ar: '', link: '' } },
  };
  function usedBy(name) { return state.posts.filter(function (p) { return p.data && p.data.tag === name; }).length; }
  function renderList(name) {
    var cfg = LISTS[name], file = state.site[name], items = JSON.parse(JSON.stringify((file && file.data && file.data.items) || []));
    if (name === 'topics') items.forEach(function (it) { it.__orig = it.name; });
    var v = $('#view');
    function draw() {
      v.innerHTML =
        '<div class="bar"><span class="grow"></span><span class="dirty"></span><button class="btn primary" id="save" type="button">Save</button></div>' +
        '<div class="head"><h2>' + cfg.title + '</h2><button class="btn" id="add" type="button">＋ Add ' + cfg.one + '</button></div>' +
        '<p class="sub">' + cfg.sub + '</p><div class="items">' +
        items.map(function (it, i) {
          var used = name === 'topics' ? usedBy(it.__orig) : 0;
          return '<div class="item" data-i="' + i + '"><div class="item-h"><span class="n">' + (i + 1) + '.' + (used ? ' <span class="badge">' + used + ' entr' + (used > 1 ? 'ies' : 'y') + '</span>' : '') + '</span>' +
            '<button type="button" data-act="up" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button>' +
            '<button type="button" data-act="down" aria-label="Move down"' + (i < items.length - 1 ? '' : ' disabled') + '>↓</button>' +
            '<button type="button" class="rm" data-act="rm"' + (used ? ' disabled title="Move its entries to another topic first"' : '') + '>Remove</button></div>' +
            '<div class="cols">' + cfg.fields.map(function (f) {
              var id = name + '-' + i + '-' + f[0], value = it[f[0]] == null ? '' : it[f[0]];
              if (f[2] === 'select') return '<div class="field"><label for="' + id + '">' + f[1] + '</label><select id="' + id + '" data-k="' + f[0] + '">' +
                f[5].map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === value ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>';
              return field(id, f[1], value, { textarea: f[2] === 'textarea', rows: 3, required: f[3], ar: f[4] }).replace(/ id="/, ' data-k="' + f[0] + '" id="');
            }).join('') + '</div>' +
            (used ? '<p class="warn" data-warn hidden>Renaming: entries using “' + esc(it.__orig) + '” will be moved to the new name when you save.</p>' : '') +
            '</div>';
        }).join('') + (items.length ? '' : '<div class="empty">Nothing here yet.</div>') + '</div>';
      wire();
    }
    function read() {
      $$('.item', v).forEach(function (el) {
        var it = items[+el.dataset.i];
        $$('[data-k]', el).forEach(function (inp) { it[inp.dataset.k] = inp.value; });
      });
    }
    function wire() {
      $('#add').addEventListener('click', function () { read(); items.push(JSON.parse(JSON.stringify(cfg.blank))); draw(); setDirty(true); var last = $$('.item', v).pop(); last.scrollIntoView({ block: 'center' }); $('[data-k]', last).focus(); });
      $$('.item-h button', v).forEach(function (b) {
        b.addEventListener('click', function () {
          read(); var i = +b.closest('.item').dataset.i, act = b.dataset.act;
          if (act === 'rm') { if (!confirm('Remove this ' + cfg.one + '?')) return; items.splice(i, 1); }
          if (act === 'up' && i > 0) items.splice(i - 1, 0, items.splice(i, 1)[0]);
          if (act === 'down' && i < items.length - 1) items.splice(i + 1, 0, items.splice(i, 1)[0]);
          draw(); setDirty(true);
        });
      });
      $('#save').addEventListener('click', function () {
        read();
        var clean = items.map(function (it) { var o = {}; cfg.fields.forEach(function (f) { o[f[0]] = String(it[f[0]] == null ? '' : it[f[0]]).trim(); }); return o; });
        var missing = clean.findIndex(function (o) { return cfg.fields.some(function (f) { return f[3] && !o[f[0]]; }); });
        if (missing >= 0) { toast('Item ' + (missing + 1) + ' is missing its English text.', true); return; }
        var renames = name === 'topics' ? items.filter(function (it) { return it.__orig && it.name.trim() !== it.__orig && usedBy(it.__orig); })
          .map(function (it) { return { from: it.__orig, to: it.name.trim() }; }) : [];
        saveSite(name, { items: clean }).then(function (ok) {
          if (!ok) return;
          if (name === 'topics') items.forEach(function (it) { it.__orig = String(it.name || '').trim(); });
          if (renames.length) return moveTopics(renames).then(draw); else draw();
        });
      });
    }
    if (name === 'topics') v.oninput = function (e) {
      if (!e.target.dataset || e.target.dataset.k !== 'name') return;
      var item = e.target.closest('.item'), w = item && $('[data-warn]', item);
      if (w) w.hidden = e.target.value.trim() === items[+item.dataset.i].__orig;
    }; else v.oninput = null;
    draw();
  }
  // after a topic is renamed, move its entries to the new name
  function moveTopics(renames) {
    var jobs = [];
    renames.forEach(function (r) {
      var from = r.from, to = r.to;
      state.posts.forEach(function (p) {
        if (p.data && p.data.tag === from) {
          var d = Object.assign({}, p.data, { tag: to });
          jobs.push(function () { return api('file', 'PUT', { path: 'posts/' + p.slug, sha: p.sha, data: d }).then(function (res) { p.sha = res.sha; p.data = res.data; }); });
        }
      });
    });
    busy(true);
    return jobs.reduce(function (chain, job) { return chain.then(job); }, Promise.resolve())
      .then(function () { toast('Saved, and ' + jobs.length + ' entr' + (jobs.length === 1 ? 'y' : 'ies') + ' moved to the new topic name.'); })
      .catch(function (e) { if (e.message !== 'signed out') toast(e.message, true); })
      .then(function () { busy(false); });
  }

  function saveSite(name, data) {
    var f = state.site[name] || {}, btn = $('#save');
    btn.disabled = true; busy(true);
    return api('file', 'PUT', { path: 'site/' + name, sha: f.sha, data: data }).then(function (r) {
      state.site[name] = { sha: r.sha, data: r.data }; setDirty(false); toast(SAVED); return true;
    }).catch(function (e) { if (e.message !== 'signed out') toast(e.message, true); return false; })
      .then(function (ok) { btn.disabled = false; busy(false); return ok; });
  }

  // ── preview: same rules as the site's renderer (tools/markdown.py) ─────
  function inline(text) {
    var stash = [];
    function keep(f) { stash.push(f); return '\u0000' + (stash.length - 1) + '\u0000'; }
    text = text.replace(/\\([\\`*_{}\[\]()#+\-.!>~|"'])/g, function (m, c) { return keep(esc(c)); });
    text = text.replace(/`([^`\n]+)`/g, function (m, c) { return keep('<code>' + esc(c) + '</code>'); });
    text = text.replace(/(^|[^!])\[([^\]\n]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, function (m, pre, label, url) {
      if (!/^(https?:\/\/|mailto:|tel:|\/|\.{0,2}\/|#)/.test(url)) return pre + keep(esc(m.slice(pre.length)));
      return pre + keep('<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">') + label + keep('</a>');
    });
    text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    text = text.replace(/(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\1/g, '<strong>$2</strong>');
    text = text.replace(/(?<![\w*])\*(?=\S)([\s\S]+?)(?<=\S)\*(?![\w*])/g, '<em>$1</em>');
    text = text.replace(/(?<![\w_])_(?=\S)([\s\S]+?)(?<=\S)_(?![\w_])/g, '<em>$1</em>');
    text = text.replace(/~~(?=\S)([\s\S]+?)(?<=\S)~~/g, '<del>$1</del>');
    text = text.replace(/(?:\\| {2,})\n/g, '<br>').replace(/\s*\n\s*/g, ' ');
    return text.replace(/\u0000(\d+)\u0000/g, function (m, i) { return stash[+i]; }).trim();
  }
  var LIST = /^( {0,3})([-*+]|\d{1,9}[.)])\s+(.*)$/, HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/;
  function md(src) {
    var lines = String(src || '').replace(/\r\n?/g, '\n').split('\n'), out = [], i = 0, n = lines.length, m;
    while (i < n) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }
      if ((m = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line))) { var lv = m[1].length <= 2 ? 2 : m[1].length === 3 ? 3 : 4; out.push('<h' + lv + '>' + inline(m[2]) + '</h' + lv + '>'); i++; continue; }
      if (HR.test(line)) { out.push('<hr>'); i++; continue; }
      if (/^ {0,3}>/.test(line)) { var q = []; while (i < n && lines[i].trim() && /^ {0,3}>/.test(lines[i])) q.push(lines[i++].replace(/^ {0,3}> ?/, '')); out.push('<blockquote>' + md(q.join('\n')) + '</blockquote>'); continue; }
      if ((m = LIST.exec(line))) {
        var ordered = /\d/.test(m[2][0]), items = [], cur = [m[3]]; i++;
        while (i < n) {
          var nx = lines[i], m2 = LIST.exec(nx);
          if (m2 && /\d/.test(m2[2][0]) === ordered) { items.push(cur); cur = [m2[3]]; i++; }
          else if (nx.trim() && /^(  |\t)/.test(nx)) { cur.push(nx.trim()); i++; }
          else if (!nx.trim() && i + 1 < n && LIST.exec(lines[i + 1]) && /\d/.test(LIST.exec(lines[i + 1])[2][0]) === ordered) i++;
          else break;
        }
        items.push(cur);
        var tag = ordered ? 'ol' : 'ul';
        out.push('<' + tag + '>' + items.map(function (it) { return '<li>' + inline(it.join('\n')) + '</li>'; }).join('') + '</' + tag + '>');
        continue;
      }
      var para = [];
      while (i < n && lines[i].trim() && !LIST.test(lines[i]) && !/^ {0,3}(#{1,6}\s|>)/.test(lines[i]) && !HR.test(lines[i])) para.push(lines[i++]);
      out.push('<p>' + inline(para.join('\n')) + '</p>');
    }
    return out.join('\n');
  }

  // shared with editor-more.js (Website, Chat, Stats, History)
  window.QE = { $: $, $$: $$, esc: esc, api: api, state: state, toast: toast, busy: busy, setDirty: setDirty, leaveOk: leaveOk,
    field: field, val: val, go: function (v) { go(v); }, saveSite: saveSite, views: VIEWS, reload: start, SAVED: SAVED };

  // ── go ──────────────────────────────────────────────────────────────────
  api('me').then(start).catch(function (e) { if (e.message !== 'signed out') showLogin(/not set up/.test(e.message) ? e.message : ''); });
})();
