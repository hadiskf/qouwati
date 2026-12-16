/* Qouwati artwork – original abstract compositions in the site's colours, used where a
   photo is missing (hero, "My DNA", diary covers, post headers). Each post always gets
   the same picture (seeded by its id), and a motif that fits its topic:
     Mental Health → ripples · Mindfulness → crescent · Self-Love → two circles · Wellness → leaf
   Colours come from CSS variables (--art-*) so the artwork follows light/dark mode.
   qArt(seed, {topic, label})  →  '<svg …>' string (decorative, aria-hidden) */
(function () {
  'use strict';
  var uid = 0;

  function rng(seed) {                       // small deterministic PRNG (mulberry32)
    var h = 1779033703 ^ String(seed).length;
    for (var i = 0; i < String(seed).length; i++) { h = Math.imul(h ^ String(seed).charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
    return function () {
      h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909);
      var t = (h ^= h >>> 16) >>> 0;
      t += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function r1(n) { return Math.round(n * 10) / 10; }

  // smooth closed blob through points around a centre (Catmull-Rom → Bézier)
  function blob(rand, cx, cy, rad, wobble, n) {
    var pts = [];
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2, r = rad * (1 - wobble + rand() * wobble * 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    var d = 'M' + r1(pts[0][0]) + ' ' + r1(pts[0][1]);
    for (var j = 0; j < n; j++) {
      var p0 = pts[(j - 1 + n) % n], p1 = pts[j], p2 = pts[(j + 1) % n], p3 = pts[(j + 2) % n];
      d += 'C' + r1(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + r1(p1[1] + (p2[1] - p0[1]) / 6) + ' ' +
        r1(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + r1(p2[1] - (p3[1] - p1[1]) / 6) + ' ' + r1(p2[0]) + ' ' + r1(p2[1]);
    }
    return d + 'Z';
  }
  function hill(rand, y, amp, w, h) {
    var d = 'M0 ' + r1(y), x = 0, step = w / 3;
    for (var i = 0; i < 3; i++) {
      var ny = y + (rand() - .5) * amp * 2;
      d += 'C' + r1(x + step * .45) + ' ' + r1(y - amp * (rand() + .3)) + ' ' + r1(x + step * .55) + ' ' + r1(ny + amp * (rand() - .3)) + ' ' + r1(x + step) + ' ' + r1(ny);
      x += step; y = ny;
    }
    return d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z';
  }
  function v(n) { return 'var(--art-' + n + ')'; }

  function qArt(seed, opts) {
    opts = opts || {};
    var rand = rng(seed + '|' + (opts.topic || ''));
    var W = 800, H = 640, id = 'qa' + (++uid);
    var pick = function (arr) { return arr[Math.floor(rand() * arr.length)]; };
    var bgA = pick(['b0', 'b1', 'b2', 'b3']), bgB = pick(['b1', 'b2', 'b3', 'b0']);
    var cols = ['s0', 's1', 's2', 's3', 's4', 's5'];
    for (var i = cols.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)), t = cols[i]; cols[i] = cols[j]; cols[j] = t; }
    var sunX = 180 + rand() * 440, sunY = 130 + rand() * 170, sunR = 70 + rand() * 50;
    var topic = String(opts.topic || '').toLowerCase();

    var s = '<svg class="q-art" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
      '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="' + r1(.3 + rand() * .7) + '" y2="1"><stop offset="0" style="stop-color:' + v(bgA) + '"/><stop offset="1" style="stop-color:' + v(bgB) + '"/></linearGradient>' +
      '<radialGradient id="' + id + 's" cx=".4" cy=".35" r=".75"><stop offset="0" style="stop-color:' + v('glow') + '"/><stop offset="1" style="stop-color:' + v(cols[0]) + '"/></radialGradient>' +
      '<filter id="' + id + 'b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="18"/></filter>' +
      '<filter id="' + id + 'n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .3  0 0 0 0 .22  0 0 0 0 .15  0 0 0 .5 0"/></filter>' +
      '</defs>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#' + id + 'g)"/>' +
      // soft, blurred colour clouds
      '<path d="' + blob(rand, rand() * W, rand() * H * .6, 230, .25, 7) + '" style="fill:' + v(cols[1]) + '" opacity=".55" filter="url(#' + id + 'b)"/>' +
      '<path d="' + blob(rand, rand() * W, H * .5 + rand() * H * .4, 200, .3, 6) + '" style="fill:' + v(cols[2]) + '" opacity=".45" filter="url(#' + id + 'b)"/>';

    // topic motif
    if (/mindful/.test(topic)) {
      s += '<circle cx="' + r1(sunX) + '" cy="' + r1(sunY) + '" r="' + r1(sunR) + '" fill="url(#' + id + 's)"/>' +
        '<circle cx="' + r1(sunX + sunR * .45) + '" cy="' + r1(sunY - sunR * .2) + '" r="' + r1(sunR * .9) + '" style="fill:' + v(bgA) + '"/>';
    } else if (/self|love/.test(topic)) {
      s += '<circle cx="' + r1(sunX - sunR * .45) + '" cy="' + r1(sunY) + '" r="' + r1(sunR) + '" style="fill:' + v(cols[3]) + '" opacity=".8"/>' +
        '<circle cx="' + r1(sunX + sunR * .45) + '" cy="' + r1(sunY + sunR * .15) + '" r="' + r1(sunR * .9) + '" fill="url(#' + id + 's)" opacity=".85"/>';
    } else if (/well/.test(topic)) {
      var lx = sunX, ly = sunY + 40, L = sunR * 1.8, rot = -35 + rand() * 30;
      s += '<g transform="rotate(' + r1(rot) + ' ' + r1(lx) + ' ' + r1(ly) + ')">' +
        '<path d="M' + r1(lx - L) + ' ' + r1(ly) + 'Q' + r1(lx) + ' ' + r1(ly - L * .75) + ' ' + r1(lx + L) + ' ' + r1(ly) + 'Q' + r1(lx) + ' ' + r1(ly + L * .75) + ' ' + r1(lx - L) + ' ' + r1(ly) + 'Z" style="fill:' + v(cols[3]) + '" opacity=".85"/>' +
        '<path d="M' + r1(lx - L * .85) + ' ' + r1(ly) + 'L' + r1(lx + L * .9) + ' ' + r1(ly) + '" style="stroke:' + v('line') + '" stroke-width="2" fill="none" opacity=".6"/></g>';
    } else if (/mental/.test(topic)) {
      for (var k = 4; k >= 1; k--) s += '<circle cx="' + r1(sunX) + '" cy="' + r1(sunY) + '" r="' + r1(sunR * k * .55) + '" fill="none" style="stroke:' + v('line') + '" stroke-width="1.6" opacity="' + r1(.15 + (4 - k) * .12) + '"/>';
      s += '<circle cx="' + r1(sunX) + '" cy="' + r1(sunY) + '" r="' + r1(sunR * .45) + '" fill="url(#' + id + 's)"/>';
    } else {
      s += '<circle cx="' + r1(sunX) + '" cy="' + r1(sunY) + '" r="' + r1(sunR) + '" fill="url(#' + id + 's)"/>';
    }

    // layered hills and one fine line
    s += '<path d="' + hill(rand, H * .62, 60, W, H) + '" style="fill:' + v(cols[4]) + '" opacity=".75"/>' +
      '<path d="' + hill(rand, H * .76, 45, W, H) + '" style="fill:' + v(cols[5]) + '" opacity=".85"/>' +
      '<path d="M' + r1(rand() * 200) + ' ' + r1(H * .3 + rand() * 120) + 'Q' + r1(W * .5) + ' ' + r1(rand() * H * .4) + ' ' + r1(W - rand() * 200) + ' ' + r1(H * .35 + rand() * 120) + '" fill="none" style="stroke:' + v('line') + '" stroke-width="1.5" opacity=".45"/>' +
      '<rect width="' + W + '" height="' + H + '" filter="url(#' + id + 'n)" opacity=".35"/>';
    if (opts.label) {
      s += '<text x="' + W / 2 + '" y="' + r1(H * .9) + '" text-anchor="middle" style="fill:' + v('line') + ';font-family:\'Aref Ruqaa\',\'Noto Naskh Arabic\',serif;font-size:96px" opacity=".35">' + opts.label + '</text>';
    }
    return s + '</svg>';
  }

  // swap a missing photo for artwork (used by onerror on the hero and "My DNA" images)
  function qArtReplace(img, seed, label) {
    if (!img || img.dataset.art) return;
    var box = document.createElement('div');
    box.className = 'q-art-box';
    box.innerHTML = qArt(seed, { label: label });
    img.dataset.art = '1';
    img.replaceWith(box);
  }

  window.qArt = qArt;
  window.qArtReplace = qArtReplace;
})();
