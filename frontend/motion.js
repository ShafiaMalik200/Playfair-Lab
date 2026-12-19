/* Zocri motion: a small runtime for a site that moves as a film does when
 * you scroll. Plain JavaScript, no library, transform and opacity based,
 * off under prefers-reduced-motion, paused when the tab is hidden. The site
 * loads it once (<script src="motion.js" defer></script>) before site.js and
 * marks elements with data attributes; nothing else is needed.
 *
 *   data-reveal               fades and rises when it scrolls into view;
 *                             data-reveal-delay="120" (ms) staggers a group
 *   data-split                splits the text into words that land one by
 *                             one when in view (the words stay one line for
 *                             a screen reader through aria-label)
 *   data-parallax="0.4"       moves at a fraction of the scroll, positive
 *                             lags, negative leads; keep it on pictures and
 *                             decoration, never on text people read
 *   data-scene                a tall section (200 to 400vh) whose child
 *                             [data-stage] sticks to the top for its length;
 *                             while it is on screen every descendant with
 *                             data-scrub plays along the scroll:
 *   data-scrub="y:120..0; opacity:0..1; scale:1.2..1; blur:12..0; x:0..-40; rotate:0..6"
 *                             from..to over the scene; data-range="0.1..0.5"
 *                             confines it to a part of the scene, so scenes
 *                             chain: one thing leaves as the next arrives
 *   data-pin-fade             inside a scene, the stage's contents fade out
 *                             over the last fifth, so the next section rises
 *                             over a settled picture
 *   data-marquee              a row whose contents glide sideways forever
 *                             (the row is duplicated once so it loops);
 *                             data-marquee="40" sets the seconds per loop
 *   data-counter="120"        counts from 0 to the number when in view, for
 *                             a number the person gave (never one made up)
 *   data-tilt                 tilts toward the pointer (fine pointers only)
 *   data-glow                 a light that follows the pointer over a card
 *   data-progress             a bar whose width is the page's scroll progress
 *   data-curtain              a full page panel that lifts once, on the
 *                             first visit of the session
 *   data-particles="ring"     a canvas filled with slow particles behind a
 *                             hero or a scene: "ring", "wave", "blob" or
 *                             "field"; data-particles-count="400" (60 to
 *                             900), data-particles-colors="#8052ff,#ffb829"
 *                             (one to four), data-particles-size="2". They
 *                             drift, lean away from the pointer, and turn
 *                             with the scroll; paused when the tab is
 *                             hidden, never started under reduced motion.
 *                             The element gives the canvas its box
 *                             (position: absolute; inset: 0; pointer-events: none).
 *
 * CSS the site provides: [data-reveal] starts at opacity 0 and translateY(16px)
 * and .is-in returns it; [data-split] .w spans use the same pair; a scene's
 * [data-stage] is position: sticky; top: 0; height: 100vh; overflow: hidden.
 * Everything else the runtime sets inline. A control (a link, a button, a
 * form) is never inside a [data-reveal] or a [data-split] block.
 */
(function () {
  "use strict";
  var doc = document;
  var win = window;
  var reduce = win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = win.matchMedia && win.matchMedia("(pointer: fine)").matches;
  var each = function (sel, fn) {
    var list = doc.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  };
  var clamp = function (v, a, b) {
    return v < a ? a : v > b ? b : v;
  };
  var ease = function (p) {
    return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  };

  /* ---------------- the scrub grammar ---------------- */
  var UNITS = { y: "px", x: "px", rotate: "deg", blur: "px", scale: "", opacity: "" };
  function parseScrub(text) {
    var out = [];
    var parts = String(text || "").split(";");
    for (var i = 0; i < parts.length; i++) {
      var m = /^\s*([a-z]+)\s*:\s*(-?[\d.]+)\s*\.\.\s*(-?[\d.]+)\s*$/.exec(parts[i]);
      if (!m || !(m[1] in UNITS)) continue;
      out.push({ prop: m[1], from: parseFloat(m[2]), to: parseFloat(m[3]) });
    }
    return out;
  }
  function parseRange(text) {
    var m = /^\s*([\d.]+)\s*\.\.\s*([\d.]+)\s*$/.exec(String(text || ""));
    var a = m ? clamp(parseFloat(m[1]), 0, 1) : 0;
    var b = m ? clamp(parseFloat(m[2]), 0, 1) : 1;
    return b > a ? [a, b] : [0, 1];
  }
  function applyScrub(el, tracks, p) {
    var t = "",
      filter = "";
    for (var i = 0; i < tracks.length; i++) {
      var k = tracks[i];
      var v = k.from + (k.to - k.from) * p;
      if (k.prop === "opacity") el.style.opacity = String(clamp(v, 0, 1));
      else if (k.prop === "blur") filter += "blur(" + Math.max(0, v).toFixed(2) + "px) ";
      else if (k.prop === "scale") t += "scale(" + v.toFixed(4) + ") ";
      else if (k.prop === "x") t += "translateX(" + v.toFixed(2) + "px) ";
      else if (k.prop === "y") t += "translateY(" + v.toFixed(2) + "px) ";
      else if (k.prop === "rotate") t += "rotate(" + v.toFixed(2) + "deg) ";
    }
    el.style.transform = t;
    el.style.filter = filter;
  }
  win.__zocriMotion = { parseScrub: parseScrub, parseRange: parseRange, reduced: reduce };

  if (reduce) {
    each("[data-reveal], [data-split] .w, [data-curtain]", function (el) {
      if (el.hasAttribute("data-curtain")) el.style.display = "none";
      else el.classList.add("is-in");
    });
    each("[data-counter]", function (el) {
      el.textContent = el.getAttribute("data-counter");
    });
    return;
  }

  /* ---------------- reveals and split words ---------------- */
  each("[data-split]", function (el) {
    if (el.getAttribute("data-split-done")) return;
    var text = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) return;
    el.setAttribute("aria-label", text);
    el.setAttribute("data-split-done", "1");
    var words = text.split(" ");
    el.textContent = "";
    for (var i = 0; i < words.length; i++) {
      var s = doc.createElement("span");
      s.className = "w";
      s.setAttribute("aria-hidden", "true");
      s.style.setProperty("--i", String(i));
      s.textContent = words[i] + (i < words.length - 1 ? " " : "");
      el.appendChild(s);
    }
  });
  if (typeof IntersectionObserver === "function") {
    var io = new IntersectionObserver(
      function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var e = entries[i];
          if (!e.isIntersecting) continue;
          var el = e.target;
          var delay = parseInt(el.getAttribute("data-reveal-delay") || "0", 10) || 0;
          (function (el, delay) {
            setTimeout(function () {
              el.classList.add("is-in");
              var words = el.querySelectorAll(".w");
              for (var j = 0; j < words.length; j++) words[j].classList.add("is-in");
            }, delay);
          })(el, delay);
          io.unobserve(el);
          if (el.hasAttribute("data-counter")) count(el);
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" }
    );
    each("[data-reveal], [data-split], [data-counter]", function (el) {
      io.observe(el);
    });
  } else {
    each("[data-reveal], [data-split] .w", function (el) {
      el.classList.add("is-in");
    });
  }
  function count(el) {
    var target = parseFloat(el.getAttribute("data-counter"));
    if (!isFinite(target)) return;
    var decimals = (String(el.getAttribute("data-counter")).split(".")[1] || "").length;
    var t0 = null;
    var step = function (now) {
      if (t0 === null) t0 = now;
      var p = clamp((now - t0) / 1200, 0, 1);
      el.textContent = (target * ease(p)).toFixed(decimals);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------------- marquee ---------------- */
  each("[data-marquee]", function (el) {
    if (el.getAttribute("data-marquee-done")) return;
    el.setAttribute("data-marquee-done", "1");
    var seconds = parseFloat(el.getAttribute("data-marquee")) || 28;
    var track = doc.createElement("div");
    track.className = "marquee-track";
    while (el.firstChild) track.appendChild(el.firstChild);
    var copy = track.cloneNode(true);
    copy.setAttribute("aria-hidden", "true");
    var inner = doc.createElement("div");
    inner.className = "marquee-inner";
    inner.style.display = "inline-flex";
    inner.style.willChange = "transform";
    inner.style.animation = "zocri-glide " + seconds + "s linear infinite";
    inner.appendChild(track);
    inner.appendChild(copy);
    el.style.overflow = "hidden";
    el.style.whiteSpace = "nowrap";
    el.appendChild(inner);
    el.addEventListener("mouseenter", function () {
      inner.style.animationPlayState = "paused";
    });
    el.addEventListener("mouseleave", function () {
      inner.style.animationPlayState = "running";
    });
  });
  if (doc.querySelector("[data-marquee]")) {
    var style = doc.createElement("style");
    style.textContent = ".marquee-track{display:inline-flex;gap:inherit;padding-right:var(--marquee-gap,48px)}@keyframes zocri-glide{to{transform:translateX(-50%)}}";
    doc.head.appendChild(style);
  }

  /* ---------------- the scroll: scenes, parallax, progress ---------------- */
  var scenes = [];
  each("[data-scene]", function (section) {
    var items = [];
    var scrubs = section.querySelectorAll("[data-scrub]");
    for (var i = 0; i < scrubs.length; i++) {
      var el = scrubs[i];
      var tracks = parseScrub(el.getAttribute("data-scrub"));
      if (!tracks.length) continue;
      el.style.willChange = "transform, opacity";
      items.push({ el: el, tracks: tracks, range: parseRange(el.getAttribute("data-range")) });
    }
    var stage = section.querySelector("[data-stage]");
    scenes.push({ section: section, stage: stage, items: items, fade: section.hasAttribute("data-pin-fade") });
  });
  var parallax = [];
  each("[data-parallax]", function (el) {
    var f = parseFloat(el.getAttribute("data-parallax"));
    if (!isFinite(f) || f === 0) return;
    el.style.willChange = "transform";
    parallax.push({ el: el, f: clamp(f, -1, 1) });
  });
  var bars = doc.querySelectorAll("[data-progress]");

  var ticking = false;
  function frame() {
    ticking = false;
    var y = win.pageYOffset || doc.documentElement.scrollTop || 0;
    var vh = win.innerHeight || 1;
    for (var s = 0; s < scenes.length; s++) {
      var sc = scenes[s];
      var r = sc.section.getBoundingClientRect();
      var length = Math.max(1, r.height - vh);
      var p = clamp(-r.top / length, 0, 1);
      if (r.bottom < 0 || r.top > vh) continue;
      for (var i = 0; i < sc.items.length; i++) {
        var it = sc.items[i];
        var local = clamp((p - it.range[0]) / (it.range[1] - it.range[0]), 0, 1);
        applyScrub(it.el, it.tracks, ease(local));
      }
      if (sc.fade && sc.stage) sc.stage.style.opacity = String(p > 0.8 ? 1 - (p - 0.8) / 0.2 : 1);
    }
    for (var k = 0; k < parallax.length; k++) {
      var pe = parallax[k];
      var pr = pe.el.getBoundingClientRect();
      var centre = pr.top + pr.height / 2 - vh / 2;
      if (pr.bottom < -vh || pr.top > vh * 2) continue;
      pe.el.style.transform = "translate3d(0," + (-centre * pe.f).toFixed(1) + "px,0)";
    }
    if (bars.length) {
      var total = Math.max(1, (doc.documentElement.scrollHeight || 1) - vh);
      var w = (clamp(y / total, 0, 1) * 100).toFixed(2) + "%";
      for (var b = 0; b < bars.length; b++) {
        var inner = bars[b].firstElementChild || bars[b];
        inner.style.width = w;
      }
    }
  }
  function onScroll() {
    if (doc.hidden || ticking) return;
    ticking = true;
    requestAnimationFrame(frame);
  }
  if (scenes.length || parallax.length || bars.length) {
    win.addEventListener("scroll", onScroll, { passive: true });
    win.addEventListener("resize", onScroll);
    doc.addEventListener("visibilitychange", onScroll);
    onScroll();
  }

  /* ---------------- the pointer: tilt and glow ---------------- */
  if (fine) {
    each("[data-tilt]", function (el) {
      el.style.transition = "transform .25s ease";
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        var dx = (e.clientX - r.left) / r.width - 0.5;
        var dy = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = "perspective(800px) rotateX(" + (-dy * 8).toFixed(2) + "deg) rotateY(" + (dx * 8).toFixed(2) + "deg)";
      });
      el.addEventListener("pointerleave", function () {
        el.style.transform = "";
      });
    });
    each("[data-glow]", function (el) {
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty("--x", (e.clientX - r.left) + "px");
        el.style.setProperty("--y", (e.clientY - r.top) + "px");
      });
    });
  }

  /* ---------------- particles: the signature gesture ---------------- */
  each("[data-particles]", function (host) {
    if (!host.getAttribute || host.getAttribute("data-particles-done")) return;
    host.setAttribute("data-particles-done", "1");
    var shape = (host.getAttribute("data-particles") || "field").toLowerCase();
    var count = clamp(parseInt(host.getAttribute("data-particles-count") || "300", 10) || 300, 60, 900);
    var colors = (host.getAttribute("data-particles-colors") || "#ffffff").split(",").map(function (c) { return c.trim(); }).filter(Boolean).slice(0, 4);
    var size = clamp(parseFloat(host.getAttribute("data-particles-size") || "2") || 2, 1, 6);
    var canvas = doc.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.position = "absolute";
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.pointerEvents = "none";
    host.appendChild(canvas);
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    var w = 0, h = 0, dpr = 1, pts = [], px = -1e9, py = -1e9, t = 0, raf = null;
    function place(i, n) {
      var a = (i / n) * Math.PI * 2;
      var cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.32;
      if (shape === "ring") return { x: cx + Math.cos(a) * R * (0.85 + Math.random() * 0.3), y: cy + Math.sin(a) * R * (0.85 + Math.random() * 0.3) };
      if (shape === "wave") return { x: (i / n) * w, y: cy + Math.sin(a * 2) * h * 0.18 + (Math.random() - 0.5) * h * 0.12 };
      if (shape === "blob") { var r = R * (0.55 + 0.45 * Math.abs(Math.sin(a * 3 + Math.cos(a * 2)))) * (0.6 + Math.random() * 0.5); return { x: cx + Math.cos(a) * r * 1.15, y: cy + Math.sin(a) * r }; }
      return { x: Math.random() * w, y: Math.random() * h };
    }
    function resize() {
      var r = host.getBoundingClientRect();
      dpr = Math.min(2, win.devicePixelRatio || 1);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pts = [];
      for (var i = 0; i < count; i++) {
        var p = place(i, count);
        pts.push({ hx: p.x, hy: p.y, x: p.x, y: p.y, vx: 0, vy: 0, c: colors[i % colors.length], s: size * (0.5 + Math.random()), ph: Math.random() * Math.PI * 2 });
      }
    }
    function draw() {
      raf = null;
      if (doc.hidden) return;
      var r = host.getBoundingClientRect();
      var vh = win.innerHeight || 1;
      if (r.bottom < 0 || r.top > vh) { raf = requestAnimationFrame(draw); return; }
      t += 0.008;
      var scroll = clamp((vh - r.top) / (vh + r.height), 0, 1) * Math.PI * 0.5;
      var cs = Math.cos(scroll), sn = Math.sin(scroll), cx = w / 2, cy = h / 2;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        var tx = p.hx + Math.sin(t + p.ph) * 6, ty = p.hy + Math.cos(t * 0.8 + p.ph) * 6;
        var dx = tx - p.x, dy = ty - p.y;
        p.vx = (p.vx + dx * 0.02) * 0.9; p.vy = (p.vy + dy * 0.02) * 0.9;
        var mx = p.x - px, my = p.y - py, d2 = mx * mx + my * my;
        if (d2 < 14400) { var d = Math.sqrt(d2) || 1, f = (120 - d) / 120; p.vx += (mx / d) * f * 1.4; p.vy += (my / d) * f * 1.4; }
        p.x += p.vx; p.y += p.vy;
        var ox = p.x - cx, oy = p.y - cy;
        var rx = cx + ox * cs - oy * sn * 0.25, ry = cy + oy * (0.75 + 0.25 * cs) + ox * sn * 0.1;
        ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 2 + p.ph);
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.moveTo(rx, ry - p.s);
        ctx.lineTo(rx + p.s * 0.9, ry + p.s * 0.6);
        ctx.lineTo(rx - p.s * 0.9, ry + p.s * 0.6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    }
    resize();
    win.addEventListener("resize", resize);
    if (fine) {
      win.addEventListener("pointermove", function (e) { var r = host.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; }, { passive: true });
      host.addEventListener("pointerleave", function () { px = -1e9; py = -1e9; });
    }
    doc.addEventListener("visibilitychange", function () { if (!doc.hidden && raf === null) raf = requestAnimationFrame(draw); });
    raf = requestAnimationFrame(draw);
  });

  /* ---------------- the curtain, once a session ---------------- */
  each("[data-curtain]", function (el) {
    var seen = false;
    try {
      seen = win.sessionStorage.getItem("zocri-curtain") === "1";
      win.sessionStorage.setItem("zocri-curtain", "1");
    } catch (e) {}
    if (seen) {
      el.style.display = "none";
      return;
    }
    el.style.transition = "transform .7s cubic-bezier(.76,0,.24,1)";
    el.style.transform = "translateY(0)";
    setTimeout(function () {
      el.style.transform = "translateY(-100%)";
      setTimeout(function () {
        el.style.display = "none";
      }, 750);
    }, 500);
  });
})();
