/* Qouwati line icons – replaces emoji used as UI icons (they look different on Windows,
   Android and iPhone). One stroke style, coloured by CSS (currentColor).
   qIcon('leaf')            → '<svg …>…</svg>' (decorative, hidden from screen readers)
   qIcon('leaf', 'my-cls')  → same, with an extra class */
(function () {
  'use strict';
  var P = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5 16 16"/>',
    moon: '<path d="M20.5 13.4A8.5 8.5 0 1 1 10.6 3.5a6.6 6.6 0 0 0 9.9 9.9z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    heart: '<path d="M12 20.3S3.5 15.4 3.5 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.5 2.5c0 6.1-8.5 11-8.5 11z"/>',
    waves: '<path d="M2.5 9c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 3.2-1.6 4.8 0 3.1 1.6 4.6 0M2.5 15c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 3.2-1.6 4.8 0 3.1 1.6 4.6 0"/>',
    battery: '<rect x="2.5" y="7" width="16.5" height="10" rx="2"/><path d="M21.5 10.5v3M5.5 10v4"/>',
    cloud: '<path d="M7 16.5a4.5 4.5 0 0 1-.4-9 6 6 0 0 1 11.3 1.6A3.7 3.7 0 0 1 17.5 16.5z"/><path d="M8.5 19.5l-.8 1.5M12.5 19.5l-.8 1.5M16.5 19.5l-.8 1.5"/>',
    news: '<path d="M4 5h12.5v14H5.5A1.5 1.5 0 0 1 4 17.5zM16.5 9H20v8.5a1.5 1.5 0 0 1-3 0"/><path d="M7 8.5h6.5M7 12h6.5M7 15.5h4"/>',
    mirror: '<ellipse cx="12" cy="9.5" rx="5.5" ry="7"/><path d="M12 16.5v5M9 21.5h6M10 7a2.5 2.5 0 0 1 2.2-1.6"/>',
    leaf: '<path d="M5 19.5C5 11 10.5 4.5 20 4.5c0 9.5-6.5 15-15 15z"/><path d="M5 19.5 13 11.5"/>',
    sparkle: '<path d="M12 3.5 13.7 10.3 20.5 12 13.7 13.7 12 20.5 10.3 13.7 3.5 12 10.3 10.3z"/>',
    smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
    meh: '<circle cx="12" cy="12" r="8.5"/><path d="M9 14.5h6M9 9.5h.01M15 9.5h.01"/>',
    book: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/>',
    app: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    phone: '<path d="M6.5 3.5h3l1.5 4-2 1.3a11 11 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>',
    pin: '<path d="M12 21.5s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11z"/><circle cx="12" cy="10.5" r="2.3"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8.5 14.5l2 2 4-4"/>',
    flame: '<path d="M12 21.5c-3.9 0-6.5-2.6-6.5-6 0-4.5 4-6 4.5-10.5 2.7 1.8 4.5 4.3 4.5 6.8.9-.6 1.5-1.7 1.6-3 1.6 1.6 2.4 3.8 2.4 6.7 0 3.4-2.6 6-6.5 6z"/>',
    brain: '<path d="M9 4.5a2.5 2.5 0 0 0-2.5 2.5 3 3 0 0 0-2 5 3 3 0 0 0 1.5 5 2.5 2.5 0 0 0 4.5 1.5V5.8A2.4 2.4 0 0 0 9 4.5zM15 4.5a2.5 2.5 0 0 1 2.5 2.5 3 3 0 0 1 2 5 3 3 0 0 1-1.5 5 2.5 2.5 0 0 1-4.5 1.5V5.8A2.4 2.4 0 0 1 15 4.5z"/>',
    feather: '<path d="M19.5 4.5c-6.5 0-12 4.5-12 11.5v4M7.5 16C12 16 17 12 19.5 4.5M10 12.5h5.5"/>',
    bulb: '<path d="M9 18h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0c-.8.6-1.5 1.5-1.5 2.5h-4c0-1-.7-1.9-1.5-2.5z"/>',
    wifiOff: '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4.5-2.5M19 13a10 10 0 0 0-2.4-1.8M2 9.5a15 15 0 0 1 4-2.6M22 9.5A15 15 0 0 0 11 5.6M12 20h.01"/>',
    chart: '<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>'
  };
  // mood keys used by the mood chart and the check-in cards
  var MOODS = { amazing: 'sun', good: 'leaf', okay: 'meh', tired: 'battery', anxious: 'waves', sad: 'cloud' };
  // diary topics → placeholder icon (used until each post has its photo)
  var TOPICS = { 'mental health': 'brain', mindfulness: 'moon', 'self-love': 'heart', wellness: 'leaf' };

  function qIcon(name, cls) {
    var body = P[name] || P.sparkle;
    return '<svg class="qi' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }
  window.qIcon = qIcon;
  window.qMoodIcon = function (mood, cls) { return qIcon(MOODS[mood] || 'meh', cls); };
  window.qTopicIcon = function (tag, cls) { return qIcon(TOPICS[String(tag || '').toLowerCase()] || 'feather', cls); };
})();
