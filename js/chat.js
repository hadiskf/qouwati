/* Ask Qouwati – a guide to Aya's writing (English & Arabic). No libraries.
 *
 * 1. Every message is checked on this device by js/crisis.js first. A crisis message never
 *    leaves the browser: the helplines are shown at once, even offline.
 * 2. Otherwise, if the site owner has switched on the optional AI (netlify/functions/chat.mjs
 *    with a GROQ_API_KEY), the conversation is sent there; it checks for crisis again.
 * 3. With no AI (the default), or if it is unavailable, the guide answers here from
 *    chat-data.json (built from Aya's posts by tools/build.py). Costs nothing.
 * Nothing is stored: the conversation lives in this page's memory only.
 */
(function () {
  'use strict'

  var script = document.currentScript
  var stringsEl = document.getElementById('ui-strings')
  if (!script || !stringsEl || !window.QouwatiCrisis) return
  var UI
  try { UI = JSON.parse(stringsEl.textContent) } catch (e) { return }
  if (!UI.chat) return

  var ROOT = new URL(script.getAttribute('data-root') || './', location.href)
  var PAGE_LANG = UI.chat_lang === 'ar' ? 'ar' : 'en'
  var S = UI.chat
  var LINKS = UI.chat_links || {}
  var MAX = 600
  var crisisCheck = window.QouwatiCrisis.check
  var norm = window.QouwatiCrisis.normalize

  var history = []          // [{role, content}] sent to the AI – memory only
  var userTurns = []        // everything the visitor typed this session (for the crisis check)
  var data = null           // chat-data.json
  var dataPromise = null
  var aiOff = false         // set once the server says the AI is not switched on
  var busy = false
  var lastFocus = null

  // ------------------------------------------------------------ helpers
  function h(tag, attrs, children) {
    var n = document.createElement(tag)
    for (var k in attrs || {}) {
      if (k === 'text') n.textContent = attrs[k]
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) n.setAttribute(k, attrs[k])
    }
    ;(children || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c) })
    return n
  }
  function url(path) { return new URL(path, ROOT).href }
  function isArabic(s) { return /[؀-ۿ]/.test(s || '') }
  function replyLang(text) {
    if (isArabic(text)) return 'ar'
    // Lebanese Arabizi (numbers inside words: 3ich, 7ale, 2al2) → the page's language
    if (/[a-z][2357]|[2357][a-z]/i.test(text)) return PAGE_LANG
    // Latin letters on the Arabic page: English only if it reads like English
    if (PAGE_LANG === 'ar' && !/\b(?:i|im|the|you|my|me|and|is|am|are|to|of|feel|want|how|what|can|do|it)\b/i.test(text)) return 'ar'
    return 'en'
  }
  function lang(l) { return S[l] || S[PAGE_LANG] }
  function stripEmoji(s) {
    try { return String(s).replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}️‍]/gu, '').replace(/ {2,}/g, ' ') }
    catch (e) { return String(s) }
  }
  function svg(path) {
    var ns = 'http://www.w3.org/2000/svg'
    var s = document.createElementNS(ns, 'svg')
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false')
    var p = document.createElementNS(ns, 'path')
    p.setAttribute('d', path); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor')
    p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round')
    s.appendChild(p)
    return s
  }
  var ICON_CHAT = 'M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z'
  var ICON_SEND = 'M5 12h14M13 6l6 6-6 6'
  var ICON_CLOSE = 'M6 6l12 12M18 6L6 18'

  // ------------------------------------------------------------ DOM
  var L0 = S[PAGE_LANG]
  var launch = h('button', { type: 'button', class: 'qc-launch', 'aria-haspopup': 'dialog', 'aria-controls': 'qc-panel',
    'aria-expanded': 'false', 'aria-label': L0.launch_aria }, [svg(ICON_CHAT), h('span', { text: L0.launch })])
  var log = h('div', { class: 'qc-log', id: 'qc-log', role: 'log', 'aria-live': 'polite', tabindex: '0', 'aria-label': L0.title })
  var input = h('textarea', { class: 'qc-input', id: 'qc-input', rows: '1', maxlength: String(MAX),
    placeholder: L0.placeholder, autocomplete: 'off', enterkeyhint: 'send' })
  var send = h('button', { type: 'submit', class: 'qc-send', 'aria-label': L0.send }, [svg(ICON_SEND)])
  var form = h('form', { class: 'qc-form' }, [h('label', { for: 'qc-input', class: 'visually-hidden', text: L0.input_label }), input, send])
  var helpBtn = h('button', { type: 'button', class: 'qc-help', text: L0.help_now })
  var newBtn = h('button', { type: 'button', class: 'qc-hbtn', text: L0.new_chat })
  var closeBtn = h('button', { type: 'button', class: 'qc-hbtn qc-x', 'aria-label': L0.close }, [svg(ICON_CLOSE)])
  var panel = h('div', { class: 'qc-panel', id: 'qc-panel', role: 'dialog', 'aria-labelledby': 'qc-title', hidden: '' }, [
    h('div', { class: 'qc-head' }, [
      h('div', { class: 'qc-av', 'aria-hidden': 'true', text: 'ق' }),
      h('div', { class: 'qc-titles' }, [h('h2', { class: 'qc-title', id: 'qc-title', text: L0.title }), h('p', { class: 'qc-sub', text: L0.sub })]),
      newBtn, closeBtn
    ]),
    h('div', { class: 'qc-note' }, [h('p', { text: L0.note }), helpBtn]),
    log, form,
    h('p', { class: 'qc-foot', text: L0.foot })
  ])
  document.body.appendChild(launch)
  document.body.appendChild(panel)
  input.dir = PAGE_LANG === 'ar' ? 'rtl' : 'ltr'
  document.body.classList.add('has-chat')

  // ------------------------------------------------------------ rendering
  function richText(text) {   // **bold**, "- " lists, paragraphs – built with text nodes only
    var frag = document.createDocumentFragment()
    String(text || '').trim().split(/\n{2,}/).forEach(function (block) {
      var lines = block.split('\n')
      var isList = lines.every(function (l) { return /^\s*[-•*]\s+/.test(l) })
      var box = h(isList ? 'ul' : 'p')
      lines.forEach(function (line, i) {
        var target = box
        if (isList) { target = h('li'); box.appendChild(target); line = line.replace(/^\s*[-•*]\s+/, '') }
        else if (i) box.appendChild(h('br'))
        line.split(/\*\*(.+?)\*\*/).forEach(function (part, j) {
          target.appendChild(j % 2 ? h('strong', { text: part }) : document.createTextNode(part))
        })
      })
      frag.appendChild(box)
    })
    return frag
  }
  function scrollToEnd() { log.scrollTop = log.scrollHeight }
  function addUser(text) {
    log.appendChild(h('div', { class: 'qc-msg qc-user', dir: 'auto' }, [richText(text)]))
    scrollToEnd()
  }
  function actionLink(label, href, external) {
    var a = h('a', { class: 'qc-act', href: href, text: label })
    if (external) { a.target = '_blank'; a.rel = 'noopener noreferrer' }
    return a
  }
  // actions: {posts: [{id}], tool: 'breathe'|'mood', contact, book, help}
  function addBot(text, l, actions) {
    var L = lang(l)
    var msg = h('div', { class: 'qc-msg qc-bot', dir: l === 'ar' ? 'rtl' : 'ltr', lang: l }, [richText(stripEmoji(text))])
    actions = actions || {}
    var row = h('div', { class: 'qc-acts' })
    ;(actions.posts || []).forEach(function (p) {
      var post = findPost(p.id)
      if (!post) return
      var tr = post[l] || post.en || post.ar
      var a = actionLink(tr.title, url(tr.url))
      a.classList.add('qc-post')
      a.setAttribute('dir', 'auto')
      if (!post[l]) {
        a.setAttribute('lang', post.en ? 'en' : 'ar')
        a.appendChild(h('small', { text: ' · ' + L.in_english, lang: l }))
      }
      row.appendChild(a)
    })
    var home = url(l === 'ar' ? 'ar/' : './')
    if (actions.tool === 'breathe') row.appendChild(actionLink(L.tool_breathe, home + '#breathe'))
    if (actions.tool === 'mood') row.appendChild(actionLink(L.tool_mood, home + '#mood'))
    if (actions.help) {
      var hb = h('button', { type: 'button', class: 'qc-act qc-act-help', text: L.help_now })
      hb.addEventListener('click', function () { addCrisis(l, true) })
      row.appendChild(hb)
    }
    if (actions.book && LINKS.book) row.appendChild(actionLink(L.book, LINKS.book, true))
    if (actions.contact) row.appendChild(actionLink(L.contact, home + '#contact'))
    if (row.childNodes.length) msg.appendChild(row)
    log.appendChild(msg)
    scrollToEnd()
  }
  function addCrisis(l, manual) {
    var L = lang(l)
    var list = h('ul', { class: 'qc-lines' })
    L.lines.forEach(function (line) {
      list.appendChild(h('li', {}, [h('a', { href: 'tel:' + line.number.replace(/[^\d+]/g, '') }, [
        h('span', {}, [document.createTextNode(line.label), h('small', { text: line.note })]),
        h('b', { dir: 'ltr', text: line.number })
      ])]))
    })
    var box = h('div', { class: 'qc-crisis', role: 'alert', dir: l === 'ar' ? 'rtl' : 'ltr', lang: l }, [
      h('h3', { text: L.crisis_title }),
      h('p', { text: manual ? L.help_text : L.crisis_text }),
      list
    ])
    log.appendChild(box)
    log.scrollTop = box.offsetTop - log.offsetTop - 8   // show the heading first, not the bottom
  }
  function addError(text) {
    log.appendChild(h('p', { class: 'qc-err', role: 'status', text: text }))
    scrollToEnd()
  }
  function typing(on) {
    var t = log.querySelector('.qc-typing')
    if (on && !t) {
      log.appendChild(h('div', { class: 'qc-typing', role: 'status', 'aria-label': L0.typing }, [h('span'), h('span'), h('span')]))
      scrollToEnd()
    } else if (!on && t) t.remove()
  }
  function welcome() {
    log.textContent = ''
    history = []
    userTurns = []
    addBot(L0.welcome, PAGE_LANG)
    var box = h('div', { class: 'qc-starters' })
    L0.starters.forEach(function (t) {
      var b = h('button', { type: 'button', class: 'qc-starter', dir: 'auto', text: t })
      b.addEventListener('click', function () { ask(t) })
      box.appendChild(b)
    })
    log.appendChild(box)
  }

  // ------------------------------------------------------------ Aya's posts
  function loadData() {
    if (!dataPromise) {
      dataPromise = fetch(url('chat-data.json'), { credentials: 'same-origin' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json() })
        .then(function (d) { data = d; return d })
        .catch(function () { dataPromise = null; return null })
    }
    return dataPromise
  }
  function findPost(id) {
    if (!data) return null
    for (var i = 0; i < data.posts.length; i++) if (data.posts[i].id === id) return data.posts[i]
    return null
  }

  // Guide mode: topic → Aya's tags/moods, plus words from the message. English, Arabic, Arabizi.
  var TOPICS = [
    { re: /\b(?:anxi|worr|panic|stress|nervous|overthink|scared|afraid|fear|tense|on edge|uneasy|2al2|2ale2|2ala2|5ayef|khayef|khayfe|mtwatter|metwatter)/,
      ar: /قلق|خوف|خايف|متوتر|توتر|هلع|مضغوط|قلقان|تفكير زايد|بفكر كتير/, moods: ['anxious'], tags: ['Anxiety'], tool: 'breathe' },
    { re: /\b(?:war|bomb|strike|shelling|explosion|news|drone|7arb|a5bar|akhbar|ghara)/,
      ar: /حرب|قصف|اخبار|انفجار|غارات|غاره|مسيره/, words: ['war'], tags: ['Coping'], tool: 'breathe' },
    { re: /\b(?:tired|exhaust|burn ?out|burnt out|lazy|fatigue|drained|no energy|motivat|ta3ban|ta3bane|ta3b|mat3oub|kaslan)/,
      ar: /تعبان|تعب|مرهق|ارهاق|كسل|كسلان|طاقه|منهك/, moods: ['tired'], tool: 'mood' },
    { re: /\b(?:sad|down|low|cry|crying|depress|empty|heartbr|grief|griev|7azin|7azine|za3lan|za3lane|mdaya2)/,
      ar: /حزين|زعلان|ببكي|بكيت|مكتئب|اكتئاب|مضايق|حزن|زعل/, moods: ['low'], tool: 'mood' },
    { re: /\b(?:lonely|alone|isolat|no friends|hug|wa7id|wa7de|la7ale|la7ali)/,
      ar: /وحيد|وحده|لحالي|ما عندي حدا|عزله|حضن|عناق/, moods: ['lonely'], tags: ['Connection'] },
    { re: /\b(?:overwhelm|too much|cant focus|pressure|deadline|mdaghout)/,
      ar: /ضغط|كتير عليي|مش ملحق|تشتت|متشتت/, moods: ['overwhelmed'], tool: 'breathe' },
    { re: /\b(?:confiden|self ?worth|self ?love|compar|insecur|fake|happiness|happy|social media|instagram|tiktok|filter|perfect|validation|thi2a)/,
      ar: /ثقه|قيمتي|مقارنه|سعاده|مزيف|كمال|انستغرام|انستا|سوشيال|شكلي|تيك توك|فلتر|تمثيل|اتظاهر|التظاهر/, tags: ['Social media'] },
    { re: /\b(?:therap|counsel|psycholog|stigma|ask for help|get help|mental health|shame|3elej|doctor|session)/,
      ar: /علاج|معالج|نفسي|وصمه|مساعده|عيب|دكتور|جلسه|الصحه النفسيه/, tags: ['Awareness'], book: true },
    { re: /\b(?:ramadan|fasting|iftar|suhoor|faith|christmas|holiday|eid|new year|inner child|childhood)/,
      ar: /رمضان|صيام|صايم|افطار|سحور|ايمان|ميلاد|عيد|طفوله|الطفل الداخلي/, tags: ['Seasons'] },
    { re: /\b(?:memor|the past|trauma|flashback|regret|ptsd)/,
      ar: /ذكريات|ذكري|الماضي|صدمه|ندم/, words: ['memories', 'painful'], tags: ['Coping'] },
    { re: /\b(?:food|eat|eating|diet|nutrition)/, ar: /اكل|طعام|غذاء|اكلات/, words: ['food', 'foods', 'eat'] },
    { re: /\b(?:habit|daily|routine|improve|tips|self ?care|wellbeing|wellness)/, ar: /عادات|روتين|يومي|تحسين|عنايه/, tags: ['Self-care'] },
    { re: /\b(?:sleep|insomnia|cant sleep|nightmare|nem|nom)\b/, ar: /نوم|نام|انام|ارق|سهران|كوابيس/, words: ['sleep', 'rest'], tool: 'breathe' },
    { re: /\b(?:gratitude|grateful|thankful|bless)/, ar: /امتنان|شكر|نعمه/, words: ['gratitude', 'grateful'] }
  ]
  var GREETING = /^(?:hi|hello|hey|hiya|salam|marhaba|hala|kifak|kifik|kifkon|مرحبا|اهلا|اهلين|هلا|السلام عليكم|سلام|كيفك|كيفكم|هاي)(?: there| qouwati| قوتي)?$/
  var STOP = ('about after again also because been before being could does doing dont from have just know like more much ' +
    'really should some that their them then there they this what when where which with would your feel feeling lately ' +
    'always very want need help how why').split(' ')

  function words(s) {
    return norm(s).split(/[^\p{L}\p{N}]+/u).filter(function (w) { return w.length > 3 && STOP.indexOf(w) < 0 })
  }
  function guide(text, l, concern) {
    var L = lang(l)
    var t = norm(text)
    if (!concern && GREETING.test(t)) return { text: L.welcome, actions: {} }
    var topics = TOPICS.filter(function (tp) { return tp.re.test(t) || tp.ar.test(t) })
    if (concern && !topics.length) topics = TOPICS.filter(function (tp) { return tp.moods && (tp.moods[0] === 'low' || tp.moods[0] === 'lonely') })
    var q = words(text)
    var scored = (data ? data.posts : []).map(function (p) {
      var tr = p[l] || p.en
      var title = norm(tr.title), body = norm(tr.excerpt + ' ' + tr.text)
      var s = 0
      topics.forEach(function (tp) {
        ;(tp.moods || []).forEach(function (m) { if (p.moods.indexOf(m) >= 0) s += 4 })
        ;(tp.tags || []).forEach(function (g) { if (p.tags.indexOf(g) >= 0) s += 4 })
        ;(tp.words || []).forEach(function (w) { if (title.indexOf(w) >= 0) s += 4; else if (body.indexOf(w) >= 0) s += 1 })
      })
      q.forEach(function (w) { if (title.indexOf(w) >= 0) s += 3; else if (body.indexOf(w) >= 0) s += 1 })
      return { id: p.id, s: s, date: p.date }
    }).filter(function (x) { return x.s >= 4 })
      .sort(function (a, b) { return b.s - a.s || (a.date < b.date ? 1 : -1) })
    var top = scored.filter(function (x, i) { return i === 0 || x.s >= scored[0].s * 0.6 }).slice(0, 2)
    var tool = (topics.filter(function (tp) { return tp.tool })[0] || {}).tool
    var book = topics.some(function (tp) { return tp.book })

    if (concern) {
      return { text: L.concern + (top.length ? '\n\n' + L.found_more : ''),
               actions: { posts: top, help: true, book: true, contact: !LINKS.book } }
    }
    if (!top.length && !tool) return { text: L.none, actions: { contact: true, book: true } }
    return { text: top.length ? L.found : L.found_more, actions: { posts: top, tool: tool, book: book } }
  }

  // ------------------------------------------------------------ conversation
  function ask(raw) {
    var text = String(raw || '').trim().slice(0, MAX)
    if (!text || busy) return
    var starters = log.querySelector('.qc-starters')
    if (starters) starters.remove()
    addUser(text)
    var l = replyLang(text)
    var prev = userTurns[userTurns.length - 1] || ''

    // 1) Crisis check on this device, before anything is sent anywhere – this message, and
    //    the previous one joined to it ("I want to" … "die").
    var level = crisisCheck(text)
    if (level !== 'crisis' && prev && crisisCheck(prev + ' ' + text) === 'crisis') level = 'crisis'
    userTurns.push(level === 'crisis' ? '' : text)   // a handled crisis doesn't colour the next message
    if (level === 'crisis') { addCrisis(l); return }

    busy = true
    send.disabled = true
    typing(true)
    var finish = function () { typing(false); busy = false; send.disabled = false; input.focus() }

    var local = function () {
      return loadData().then(function () {
        var r = guide(text, l, level === 'concern')
        finish()
        addBot(r.text, l, r.actions)
        history.push({ role: 'user', content: text }, { role: 'assistant', content: r.text })
      })
    }
    // 2) A heavy-but-not-crisis message gets a fixed, gentle reply – never improvised by an AI.
    if (level === 'concern' || aiOff || (navigator.onLine === false && data)) { local(); return }

    // 3) Optional AI.
    history.push({ role: 'user', content: text })
    Promise.all([loadData(), fetch(url('api/chat'), {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history.slice(-8), lang: l })
    }).then(function (r) {
      return r.json().catch(function () { return {} }).then(function (d) { return { ok: r.ok, status: r.status, d: d } })
    })]).then(function (res) {
      var r = res[1], d = r.d || {}
      if (r.ok && d.type === 'crisis') { history.pop(); finish(); addCrisis(l); return }
      if (r.ok && d.type === 'answer' && d.reply) {
        finish()
        addBot(d.reply, l, { posts: (d.sources || []).map(function (id) { return { id: id } }), tool: d.tool, contact: d.contact, book: d.book })
        history.push({ role: 'assistant', content: d.reply })
        return
      }
      history.pop()
      if (r.status === 429) { finish(); addError(lang(l).busy); return }
      aiOff = true          // not switched on (404 / "off") or not working → guide mode from now on
      return local()
    }).catch(function () {
      history.pop()
      if (navigator.onLine === false && !data) { finish(); addError(lang(l).offline); return }
      if (navigator.onLine !== false) aiOff = true
      return local()               // offline but Aya's posts already loaded → the guide still answers
    })
  }

  // ------------------------------------------------------------ open / close
  function open() {
    lastFocus = document.activeElement
    if (!log.childElementCount) welcome()
    loadData()
    panel.hidden = false
    document.body.classList.add('chat-open')
    launch.setAttribute('aria-expanded', 'true')
    launch.hidden = true
    setTimeout(function () { input.focus() }, 30)
  }
  function close() {
    panel.hidden = true
    document.body.classList.remove('chat-open')
    launch.setAttribute('aria-expanded', 'false')
    launch.hidden = false
    ;(lastFocus && document.contains(lastFocus) && lastFocus !== document.body ? lastFocus : launch).focus()
  }
  function autosize() {
    input.style.height = 'auto'
    input.style.height = Math.min(input.scrollHeight, 120) + 'px'
    // empty → the page's direction (so the Arabic hint reads right-to-left); typing → follows the text
    var first = (input.value.match(/[A-Za-z\u0600-\u06FF]/) || [''])[0]
    input.dir = first ? (isArabic(first) ? 'rtl' : 'ltr') : (PAGE_LANG === 'ar' ? 'rtl' : 'ltr')
  }

  launch.addEventListener('click', open)
  closeBtn.addEventListener('click', close)
  newBtn.addEventListener('click', function () { welcome(); input.value = ''; autosize(); input.focus() })
  helpBtn.addEventListener('click', function () { addCrisis(PAGE_LANG, true) })
  form.addEventListener('submit', function (e) { e.preventDefault(); var v = input.value; input.value = ''; autosize(); ask(v) })
  input.addEventListener('input', autosize)
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : ask(input.value) }
  })
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); close() } })
  // links inside the chat that point to this page (#breathe, #mood) – close the panel so the section is visible
  log.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="#"]')
    if (a && a.pathname === location.pathname) close()
  })

  window.QouwatiChat = { open: open, close: close, ask: function (t) { open(); ask(t) } }
})()
