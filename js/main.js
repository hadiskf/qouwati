/* Qouwati – site script. No dependencies. */
;(function () {
  'use strict'

  var root = document.documentElement
  var STR = {
    phases: ['Breathe in', 'Hold', 'Breathe out', 'Hold'], ready: 'Ready?', start: 'Start', stop: 'Stop',
    next: 'Next', again: 'Start again', copied: 'Link copied', copy_failed: 'Copy failed',
    to_dark: 'Switch to dark mode', to_light: 'Switch to light mode'
  }
  try {
    var custom = JSON.parse(document.getElementById('ui-strings').textContent)
    for (var k in custom) STR[k] = custom[k]
  } catch (err) { /* keep English defaults */ }
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  /* ---------- Mobile menu ---------- */
  var nav = document.querySelector('#header nav')
  var openBtn = document.querySelector('nav .icon-menu')
  var closeBtn = document.querySelector('nav .icon-close')

  function setMenu(open) {
    if (!nav) return
    nav.classList.toggle('show', open)
    document.body.classList.toggle('menu-open', open)
    if (openBtn) openBtn.setAttribute('aria-expanded', String(open))
    document.body.style.overflow = open ? 'hidden' : ''
    if (open && closeBtn) closeBtn.focus()
  }

  if (openBtn) openBtn.addEventListener('click', function () { setMenu(true) })
  if (closeBtn) closeBtn.addEventListener('click', function () { setMenu(false); if (openBtn) openBtn.focus() })
  document.querySelectorAll('nav .menu a').forEach(function (link) {
    link.addEventListener('click', function () { setMenu(false) })
  })
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && nav && nav.classList.contains('show')) setMenu(false)
  })

  /* ---------- Theme (light / dark) ---------- */
  var themeBtn = document.querySelector('.theme-toggle')
  function applyTheme(theme) {
    root.setAttribute('data-theme', theme)
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', String(theme === 'dark'))
      themeBtn.setAttribute('aria-label', theme === 'dark' ? STR.to_light : STR.to_dark)
    }
  }
  applyTheme(root.getAttribute('data-theme') || 'light')
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'
      applyTheme(next)
      try { localStorage.setItem('qouwati-theme', next) } catch (e) { /* storage unavailable */ }
    })
  }

  /* ---------- Header shadow + back-to-top ---------- */
  var header = document.querySelector('#header')
  var backToTop = document.querySelector('.back-to-top')
  function onScroll() {
    if (header) header.classList.toggle('scroll', window.scrollY >= header.offsetHeight)
    if (backToTop) backToTop.classList.toggle('show', window.scrollY >= window.innerHeight * 0.2)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()

  /* ---------- Reveal on scroll (replaces ScrollReveal) ---------- */
  var revealTargets = document.querySelectorAll(
    '#home .image, #home .text, #about .image, #about .text, #services header, #services .card,' +
    '#mood header, #mood .mood-options, #breathe header, #blog-container header, #blog-container .blog, #testimonials header, details,' +
    '#contact .text, #contact .links, footer .brand, footer .social'
  )
  if (!reduceMotion && 'IntersectionObserver' in window && revealTargets.length) {
    root.classList.add('js-reveal')
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed')
          io.unobserve(entry.target)
        }
      })
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })
    revealTargets.forEach(function (el, i) {
      el.classList.add('reveal')
      el.style.transitionDelay = (i % 4) * 100 + 'ms'
      io.observe(el)
    })
  }

  /* ---------- "Need help now?" dialog ---------- */
  var helpDialog = document.getElementById('help-dialog')
  document.querySelectorAll('[data-open-help]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      if (!helpDialog) return
      e.preventDefault()
      if (typeof helpDialog.showModal === 'function') helpDialog.showModal()
      else helpDialog.setAttribute('open', '')
    })
  })
  if (helpDialog) {
    helpDialog.querySelectorAll('[data-close-help]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (typeof helpDialog.close === 'function') helpDialog.close()
        else helpDialog.removeAttribute('open')
      })
    })
    helpDialog.addEventListener('click', function (e) {
      if (e.target === helpDialog && typeof helpDialog.close === 'function') helpDialog.close()
    })
  }

  /* ---------- Breathe with me ---------- */
  var tabs = document.querySelectorAll('.breathe-tabs [role="tab"]')
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tabs.forEach(function (t) {
        var selected = t === tab
        t.setAttribute('aria-selected', String(selected))
        var panel = document.getElementById(t.getAttribute('aria-controls'))
        if (panel) panel.hidden = !selected
      })
      stopBreathing()
    })
  })

  var circle = document.querySelector('.breath-circle')
  var label = document.querySelector('.breath-label .phase')
  var count = document.querySelector('.breath-count')
  var breathBtn = document.querySelector('[data-breath-toggle]')
  var phases = [
    { name: STR.phases[0], cls: 'in' },
    { name: STR.phases[1], cls: 'hold-in' },
    { name: STR.phases[2], cls: 'out' },
    { name: STR.phases[3], cls: 'hold-out' }
  ]
  var breathTimer = null
  var phaseIndex = 0
  var seconds = 4

  function renderPhase() {
    var p = phases[phaseIndex]
    circle.className = 'breath-circle ' + p.cls
    label.textContent = p.name
    count.textContent = seconds
  }
  function tick() {
    seconds -= 1
    if (seconds === 0) {
      phaseIndex = (phaseIndex + 1) % phases.length
      seconds = 4
    }
    renderPhase()
  }
  function startBreathing() {
    phaseIndex = 0
    seconds = 4
    renderPhase()
    breathTimer = setInterval(tick, 1000)
    breathBtn.textContent = STR.stop
    breathBtn.setAttribute('aria-pressed', 'true')
  }
  function stopBreathing() {
    if (!breathBtn) return
    clearInterval(breathTimer)
    breathTimer = null
    circle.className = 'breath-circle'
    label.textContent = STR.ready
    count.textContent = '4 · 4 · 4 · 4'
    breathBtn.textContent = STR.start
    breathBtn.setAttribute('aria-pressed', 'false')
  }
  if (breathBtn && circle) {
    breathBtn.addEventListener('click', function () {
      breathTimer ? stopBreathing() : startBreathing()
    })
  }

  var steps = document.querySelectorAll('.grounding-steps li')
  var groundBtn = document.querySelector('[data-ground-next]')
  var stepIndex = -1
  if (groundBtn && steps.length) {
    groundBtn.addEventListener('click', function () {
      if (stepIndex >= steps.length - 1) {
        stepIndex = -1
        steps.forEach(function (s) { s.classList.remove('active', 'done') })
        groundBtn.textContent = STR.start
        return
      }
      if (stepIndex >= 0) steps[stepIndex].classList.replace('active', 'done')
      stepIndex += 1
      steps[stepIndex].classList.add('active')
      groundBtn.textContent = stepIndex === steps.length - 1 ? STR.again : STR.next
    })
  }

  /* ---------- Mood check-in (nothing is stored or sent) ---------- */
  var moodBtns = document.querySelectorAll('.mood-btn')
  moodBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var wasOpen = btn.getAttribute('aria-pressed') === 'true'
      moodBtns.forEach(function (b) {
        b.setAttribute('aria-pressed', 'false')
        var panel = document.getElementById(b.getAttribute('aria-controls'))
        if (panel) panel.hidden = true
      })
      if (wasOpen) return
      btn.setAttribute('aria-pressed', 'true')
      var target = document.getElementById(btn.getAttribute('aria-controls'))
      if (target) {
        target.hidden = false
        var r = target.getBoundingClientRect()
        if (r.bottom > window.innerHeight) {
          target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' })
        }
      }
    })
  })

  document.querySelectorAll('[data-exercise]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var tab = document.getElementById(btn.getAttribute('data-exercise') === 'ground' ? 'tab-ground' : 'tab-box')
      var section = document.getElementById('breathe')
      if (tab) tab.click()
      if (section) section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
      var startBtn = btn.getAttribute('data-exercise') === 'ground' ? groundBtn : breathBtn
      if (startBtn) setTimeout(function () { startBtn.focus({ preventScroll: true }) }, reduceMotion ? 0 : 600)
    })
  })

  /* ---------- Diary: topic filter + show more ---------- */
  var blogs = Array.prototype.slice.call(document.querySelectorAll('#blog-container .blog'))
  var filterBtns = document.querySelectorAll('.filters button')
  var moreWrap = document.querySelector('.show-more-wrap')
  var moreBtn = document.querySelector('[data-show-more]')
  var INITIAL = 6
  var expanded = false
  var activeTopic = 'all'

  function renderBlogs() {
    var matches = blogs.filter(function (b) {
      return activeTopic === 'all' || (b.getAttribute('data-tags') || '').split('|').indexOf(activeTopic) !== -1
    })
    blogs.forEach(function (b) { b.hidden = true })
    matches.forEach(function (b, i) { b.hidden = !expanded && activeTopic === 'all' && i >= INITIAL })
    if (moreWrap) moreWrap.hidden = expanded || activeTopic !== 'all' || matches.length <= INITIAL
    blogs.forEach(function (b) { if (!b.hidden) b.classList.add('revealed') })
  }
  function setTopic(topic) {
    activeTopic = topic
    filterBtns.forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-filter') === topic))
    })
    renderBlogs()
  }
  if (blogs.length) {
    filterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () { setTopic(btn.getAttribute('data-filter')) })
    })
    if (moreBtn) moreBtn.addEventListener('click', function () { expanded = true; renderBlogs() })
    var params = new URLSearchParams(window.location.search)
    var topicParam = params.get('topic')
    var known = Array.prototype.some.call(filterBtns, function (b) { return b.getAttribute('data-filter') === topicParam })
    setTopic(known ? topicParam : 'all')
  }

  /* ---------- Post page: copy link / native share ---------- */
  var copyBtn = document.querySelector('[data-copy-link]')
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var status = document.querySelector('.share .copied')
      function done(msg) { if (status) status.textContent = msg }
      if (navigator.share) {
        navigator.share({ title: document.title, url: window.location.href }).catch(function () {})
        return
      }
      if (navigator.clipboard) {
        navigator.clipboard.writeText(window.location.href).then(function () { done(STR.copied) }, function () { done(STR.copy_failed) })
      } else {
        done(window.location.href)
      }
    })
  }

  var waLink = document.querySelector('[data-share-whatsapp]')
  if (waLink) {
    var shareTitle = document.title.replace(/\s+–\s+(Qouwati|قوّتي)$/, '')
    waLink.href = 'https://wa.me/?text=' + encodeURIComponent(shareTitle + ' ' + window.location.href)
  }

  /* ---------- Footer year ---------- */
  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear() })
})()
