/* =========================================================
   ASK QOUWATI — AI guide widget (front end)
   - Conversation lives in memory only (never saved to the device or server).
   - "Get help now" works offline and never calls the AI.
   - Talks to /api/chat (netlify/functions/chat.mjs).
   ========================================================= */
(function () {
  'use strict';
  // Aya can switch the chat off or change its greeting at /admin → Chat
  var CHATCFG = (window.QCFG && window.QCFG.chat) ? window.QCFG.chat() : { enabled: true, greeting: '', greeting_ar: '' };
  if (!CHATCFG.enabled) return;

  // Keep in sync with HELPLINES in netlify/functions/chat.mjs
  var HELPLINES = [
    { label: 'Lebanon — National Lifeline (Embrace)', number: '1564', note: 'Emotional support & suicide prevention' },
    { label: 'Lebanon — KAFA helpline', number: '03 018 019', note: 'If someone is hurting you · 24/7' },
    { label: 'Lebanon — Emergency', number: '112', note: 'Police / Red Cross: 140' },
    { label: 'UAE — Mental Support Line', number: '800 4673', note: '800-HOPE · 8am–8pm' }
  ];
  var HELPLINES_AR = [
    { label: 'لبنان — الخط الوطني للدعم النفسي (Embrace)', number: '1564', note: 'دعم نفسي والوقاية من الانتحار' },
    { label: 'لبنان — خط كفى', number: '03 018 019', note: 'إذا كان أحد يؤذيكم · ٢٤/٧' },
    { label: 'لبنان — الطوارئ', number: '112', note: 'قوى الأمن · الصليب الأحمر: 140' },
    { label: 'الإمارات — خط الدعم النفسي', number: '800 4673', note: '800-HOPE · ٨ صباحًا – ٨ مساءً' }
  ];
  // Page language (index.html sets <html lang>); replies follow the visitor's own writing.
  var PAGE_AR = document.documentElement.getAttribute('lang') === 'ar';
  function T(en, ar) { return PAGE_AR ? ar : en; }
  function arText(t) { return /[\u0600-\u06FF]/.test(t || ''); }
  var HELP_TEXT = {
    en: "If you're struggling or not safe, please talk to a real person now. These lines are free and confidential. If you're in immediate danger, call emergency services or go to the nearest emergency room.",
    ar: 'إذا كنتم تمرّون بوقت صعب أو لستم بأمان، تحدّثوا رجاءً مع إنسان حقيقي الآن. هذه الخطوط مجانية وسرّية. إذا كنتم في خطر مباشر، اتصلوا بالطوارئ أو توجّهوا إلى أقرب قسم طوارئ.'
  };
  var CRISIS_TEXT = {
    en: "I'm really glad you told me. What you're feeling matters, and you deserve support from a real person right now. I'm only an automated guide, so please reach out to one of these free lines. If you're in immediate danger, call 112 or 140, or go to the nearest emergency room. You don't have to go through this alone.",
    ar: 'شكرًا لأنكم أخبرتموني. ما تشعرون به مهم، وتستحقون دعمًا من إنسان حقيقي الآن. أنا مجرد دليل آلي، لذا تواصلوا رجاءً مع أحد هذه الخطوط المجانية. إذا كنتم في خطر مباشر، اتصلوا بالرقم 112 أو 140، أو توجّهوا إلى أقرب قسم طوارئ. لستم وحدكم في هذا.'
  };
  var CONCERN_TEXT = {
    en: "That sounds really heavy, and I'm glad you said it. You don't have to carry it alone — talking to someone can help. If you ever feel unsafe, “Get help now” has free, confidential lines.",
    ar: 'يبدو هذا ثقيلًا جدًا، ويسعدني أنكم قلتموه. لستم مضطرين لحمله وحدكم، والحديث مع شخص ما قد يساعد. إذا شعرتم يومًا بأنكم لستم بأمان، ففي «مساعدة فورية» خطوط مجانية وسرّية.'
  };
  var STARTERS = PAGE_AR
    ? ['أشعر بالقلق مؤخرًا', 'أنا متعب طوال الوقت', 'كيف أتوقف عن التظاهر بالسعادة؟', 'I feel lonely']
    : ['I feel anxious lately', "I'm exhausted all the time", 'How do I stop faking happiness?', 'بحس حالي تعبان كتير'];
  var userTurns = [];   // what the visitor typed (memory only), for the two-message crisis check
  function bookingUrl() {
    try { return (window.SITE_SETTINGS && window.SITE_SETTINGS.calendly_url) || ''; } catch (e) { return ''; }
  }
  var MAX = 600;

  var history = [];   // [{role, content}] — memory only
  var busy = false;
  var lastFocus = null;

  // ── Build DOM ─────────────────────────────────────────────
  function el(tag, attrs, html) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (html != null) n.innerHTML = html;
    return n;
  }

  var launch = el('button', { class: 'qc-launch', type: 'button', 'aria-haspopup': 'dialog', 'aria-controls': 'qc-panel' },
    '<span class="qc-launch-ico" aria-hidden="true">✦</span><span class="qc-launch-txt">' + T('Ask Qouwati', 'اسألوا قُوَّتي') + '</span><span class="qc-sr">' + T('Open the Ask Qouwati assistant', 'افتحوا مساعد «اسألوا قُوَّتي»') + '</span>');

  var panel = el('div', { class: 'qc-panel', id: 'qc-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'qc-title', 'aria-hidden': 'true' });
  panel.inert = true; // closed: nothing inside can take keyboard focus
  panel.innerHTML =
    '<div class="qc-head">' +
      '<div class="qc-av" aria-hidden="true">ق</div>' +
      '<div class="qc-titles"><div class="qc-title" id="qc-title">' + T('Ask Qouwati', 'اسألوا قُوَّتي') + '</div><div class="qc-sub">' + T('Guide to Aya’s writing', 'دليل إلى كتابات آية') + '</div></div>' +
      '<button type="button" class="qc-hbtn" id="qc-clear" title="' + T('Start a new conversation', 'ابدأوا محادثة جديدة') + '">' + T('New chat', 'محادثة جديدة') + '</button>' +
      '<button type="button" class="qc-hbtn qc-x" id="qc-close" aria-label="' + T('Close assistant', 'إغلاق المساعد') + '">✕</button>' +
    '</div>' +
    '<div class="qc-note"><span>' + T('I’m an automated guide, not Aya and not a therapist. I answer from Aya’s posts.', 'أنا دليل آلي، لستُ آية ولستُ معالِجًا. أجيب من تدوينات آية.') + '</span>' +
      '<button type="button" class="qc-help" id="qc-help">' + T('Get help now', 'مساعدة فورية') + '</button></div>' +
    '<div class="qc-log" id="qc-log" role="log" aria-live="polite" aria-relevant="additions"></div>' +
    '<form class="qc-form" id="qc-form" autocomplete="off">' +
      '<label for="qc-input" class="qc-sr">' + T('Your message', 'رسالتكم') + '</label>' +
      '<textarea class="qc-input" id="qc-input" rows="1" maxlength="' + MAX + '" dir="auto" placeholder="' + T('Ask about stress, rest, self-love…', 'اسألوا عن التوتر، أو الراحة، أو محبة الذات…') + '"></textarea>' +
      '<button type="submit" class="qc-send" id="qc-send" aria-label="' + T('Send', 'إرسال') + '">➤</button>' +
    '</form>' +
    '<div class="qc-foot">' + T('Conversations aren’t saved. Not medical advice.', 'لا تُحفظ المحادثات. هذه ليست نصيحة طبية.') + '</div>';

  document.body.appendChild(launch);
  document.body.appendChild(panel);

  var log = panel.querySelector('#qc-log');
  var form = panel.querySelector('#qc-form');
  var input = panel.querySelector('#qc-input');
  var send = panel.querySelector('#qc-send');

  // ── Rendering (all text escaped before formatting) ─────────
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function format(text) {
    var blocks = esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').split(/\n{2,}/);
    return blocks.map(function (b) {
      var lines = b.split('\n');
      if (lines.every(function (l) { return /^\s*[-•*]\s+/.test(l); })) {
        return '<ul>' + lines.map(function (l) { return '<li>' + l.replace(/^\s*[-•*]\s+/, '') + '</li>'; }).join('') + '</ul>';
      }
      return '<p>' + lines.join('<br>') + '</p>';
    }).join('');
  }
  function scroll() { log.scrollTop = log.scrollHeight; }

  function addUser(text) {
    var m = el('div', { class: 'qc-msg qc-user', dir: 'auto' }, format(text));
    log.appendChild(m); scroll();
  }
  var TOOLS = {
    breathing: { id: 'breathing', en: '🌬️ Breathing exercise', ar: '🌬️ تمرين التنفّس' },
    journal: { id: 'gratitude', en: '✍️ Gratitude journal', ar: '✍️ دفتر الامتنان' },
    mood: { id: 'mood', en: '🙂 Mood check-in', ar: '🙂 متابعة المزاج' }
  };
  function addBot(text, sources, contact, tool, book) {
    var m = el('div', { class: 'qc-msg qc-bot', dir: 'auto' }, format(text));
    var ar = /[؀-ۿ]/.test(text || '');
    var bk = (contact || book) ? bookingUrl() : '';
    if ((sources && sources.length) || contact || bk || TOOLS[tool]) {
      var wrap = el('div', { class: 'qc-srcs' });
      (sources || []).forEach(function (s) {
        var b = el('button', { type: 'button', class: 'qc-src', dir: 'auto' }, '📖 ' + esc(s.title));
        b.addEventListener('click', function () { openSource(s.id); });
        wrap.appendChild(b);
      });
      if (TOOLS[tool]) {
        var t = el('button', { type: 'button', class: 'qc-src' }, esc(ar ? TOOLS[tool].ar : TOOLS[tool].en));
        t.addEventListener('click', function () { goSection(TOOLS[tool].id); });
        wrap.appendChild(t);
      }
      if (bk) {
        var b2 = el('a', { class: 'qc-src qc-book', href: bk, target: '_blank', rel: 'noopener noreferrer' }, esc(ar ? 'احجزوا جلسة مع آية' : 'Book a session with Aya'));
        wrap.appendChild(b2);
      }
      if (contact) {
        var c = el('button', { type: 'button', class: 'qc-src' }, ar ? '✉️ تواصلوا مع آية' : '✉️ Contact Aya');
        c.addEventListener('click', function () { goSection('contact'); });
        wrap.appendChild(c);
      }
      m.appendChild(wrap);
    }
    log.appendChild(m); scroll();
  }
  function addCrisis(text, lines, isArabic) {
    var box = el('div', { class: 'qc-crisis', role: 'alert', dir: isArabic ? 'rtl' : 'ltr' });
    box.innerHTML = '<div class="qc-crisis-h">' + (isArabic ? 'لستم وحدكم في هذا' : 'You don’t have to face this alone') + '</div>' +
      '<p>' + esc(text) + '</p>';
    var list = el('div', { class: 'qc-lines' });
    (lines || HELPLINES).forEach(function (h) {
      var a = el('a', { class: 'qc-line', href: 'tel:' + String(h.number).replace(/[^\d+]/g, '') },
        '<span class="qc-line-l">' + esc(h.label) + '<span class="qc-line-n">' + esc(h.note || '') + '</span></span>' +
        '<span class="qc-line-num">' + esc(h.number) + '</span>');
      list.appendChild(a);
    });
    box.appendChild(list);
    log.appendChild(box);
    log.scrollTop = box.offsetTop - log.offsetTop - 8; // show the heading first
  }
  function showHelpBtn(ar) {
    var b = el('button', { type: 'button', class: 'qc-src qc-help-inline' }, ar ? 'مساعدة فورية' : 'Get help now');
    b.addEventListener('click', function () { addCrisis(HELP_TEXT[ar ? 'ar' : 'en'], ar ? HELPLINES_AR : HELPLINES, ar); });
    var last = log.lastElementChild, wrap = last && last.querySelector('.qc-srcs');
    (wrap || last || log).appendChild(b);
  }
  function addError(text) {
    log.appendChild(el('div', { class: 'qc-err', role: 'status' }, esc(text))); scroll();
  }
  function welcome() {
    log.innerHTML = '';
    userTurns = [];
    var hiEn = CHATCFG.greeting.trim() || "Hi, I'm Ask Qouwati 🌿 I can help you find what Aya has written about how you're feeling — in English or Arabic. What's on your mind?";
    var hiAr = CHATCFG.greeting_ar.trim() || 'أهلًا، أنا «اسألوا قُوَّتي» 🌿 أساعدكم في إيجاد ما كتبته آية عمّا تشعرون به، بالعربية أو الإنجليزية. ما الذي يشغل بالكم؟';
    addBot(T(hiEn, hiAr));
    var s = el('div', { class: 'qc-starters' });
    STARTERS.forEach(function (t) {
      var b = el('button', { type: 'button', class: 'qc-starter', dir: 'auto' }, esc(t));
      b.addEventListener('click', function () { s.remove(); ask(t); });
      s.appendChild(b);
    });
    log.appendChild(s);
  }
  function typing(on) {
    var t = log.querySelector('.qc-typing');
    if (on && !t) { log.appendChild(el('div', { class: 'qc-typing', 'aria-label': T('Ask Qouwati is typing', '«اسألوا قُوَّتي» يكتب') }, '<span></span><span></span><span></span>')); scroll(); }
    if (!on && t) t.remove();
  }

  // ── Actions ───────────────────────────────────────────────
  function openSource(id) {
    close(false);
    if (typeof window.openPost === 'function') window.openPost(id);
  }
  function goSection(id) {
    close(false);
    if (window.showHubTab && ['mood', 'feelings', 'mood-tracker'].indexOf(id) >= 0) { window.showHubTab(id); return; }
    var s = document.getElementById(id);
    if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function ask(text) {
    text = String(text || '').trim().slice(0, MAX);
    if (!text || busy) return;
    var starters = log.querySelector('.qc-starters'); if (starters) starters.remove();
    addUser(text);
    var ar = arText(text) || (PAGE_AR && !/\b(i|im|the|you|my|me|and|is|am|to|feel|want|how|what)\b/i.test(text));
    // 1) Crisis check on this device first (assets/crisis.js): a crisis message is never sent anywhere.
    var prev = userTurns[userTurns.length - 1] || '';
    var level = window.QouwatiCrisis ? window.QouwatiCrisis.check(text) : null;
    if (level !== 'crisis' && prev && window.QouwatiCrisis && window.QouwatiCrisis.check(prev + ' ' + text) === 'crisis') level = 'crisis';
    userTurns.push(level === 'crisis' ? '' : text);
    if (level === 'crisis') { addCrisis(CRISIS_TEXT[ar ? 'ar' : 'en'], ar ? HELPLINES_AR : HELPLINES, ar); return; }
    // 2) Heavy, but not a crisis: a fixed, gentle reply with help and booking — never improvised by an AI.
    if (level === 'concern') { addBot(CONCERN_TEXT[ar ? 'ar' : 'en'], [], false, null, true); showHelpBtn(ar); return; }
    history.push({ role: 'user', content: text });
    busy = true; send.disabled = true; typing(true);

    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history.slice(-8), lang: PAGE_AR ? 'ar' : 'en' })
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: d }; });
      })
      .then(function (res) {
        typing(false);
        var d = res.d || {};
        if (res.ok && d.type === 'crisis') {
          addCrisis(d.reply, d.helplines, d.lang === 'ar');
          // Keep the model out of the crisis turn: drop it from history.
          history.pop();
        } else if (res.ok && d.type === 'answer') {
          addBot(d.reply, d.sources, d.contact, d.tool, d.book);
          history.push({ role: 'assistant', content: d.reply });
        } else {
          history.pop();
          addError(d.error || (res.status === 429 ? T('Too many messages — please wait a minute.', 'رسائل كثيرة، انتظروا دقيقة رجاءً.') : T('Something went wrong. Please try again.', 'حدث خطأ. حاولوا مرة أخرى.')));
        }
      })
      .catch(function () {
        typing(false); history.pop();
        addError(navigator.onLine === false ? T("You're offline. The “Get help now” numbers still work.", 'لا يوجد اتصال بالإنترنت. أرقام «مساعدة فورية» تعمل دائمًا.') : T('Could not reach the assistant. Please try again.', 'تعذّر الوصول إلى المساعد. حاولوا مرة أخرى.'));
      })
      .then(function () { busy = false; send.disabled = false; input.focus(); });
  }

  function open() {
    lastFocus = document.activeElement;
    if (!log.childElementCount) welcome();
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false'); panel.inert = false;
    launch.hidden = true;
    launch.setAttribute('aria-expanded', 'true');
    setTimeout(function () { input.focus(); }, 60);
  }
  function close(restoreFocus) {
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true'); panel.inert = true;
    launch.hidden = false;
    launch.setAttribute('aria-expanded', 'false');
    if (restoreFocus !== false) (lastFocus && lastFocus.focus ? lastFocus : launch).focus();
  }

  // ── Events ────────────────────────────────────────────────
  launch.addEventListener('click', open);
  panel.querySelector('#qc-close').addEventListener('click', function () { close(); });
  panel.querySelector('#qc-clear').addEventListener('click', function () { history = []; welcome(); input.value = ''; input.focus(); });
  panel.querySelector('#qc-help').addEventListener('click', function () { addCrisis(HELP_TEXT[PAGE_AR ? 'ar' : 'en'], PAGE_AR ? HELPLINES_AR : HELPLINES, PAGE_AR); });
  form.addEventListener('submit', function (e) { e.preventDefault(); var v = input.value; input.value = ''; autosize(); ask(v); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit')); }
  });
  function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; }
  input.addEventListener('input', autosize);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !panel.classList.contains('open')) return;
    var modal = document.getElementById('blog-modal');
    if (modal && modal.classList.contains('open')) return;
    close();
  });

  // Public hook, e.g. <a href="#" onclick="QouwatiChat.open()">
  function help() { open(); addCrisis(HELP_TEXT[PAGE_AR ? 'ar' : 'en'], PAGE_AR ? HELPLINES_AR : HELPLINES, PAGE_AR); }
  window.QouwatiChat = { open: open, close: close, help: help };
})();
