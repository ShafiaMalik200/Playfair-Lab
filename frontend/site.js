/* Playfair Lab: original cipher engine and interface wiring.
   Saved practice runs are stored through the configurable Playfair Lab API. */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  root.classList.remove("no-js");
  if (!reduce) root.classList.add("motion");

  /* ---------------- small DOM helpers ---------------- */

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  function make(tag, className, text) {
    var el = doc.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function setStatus(el, text) {
    if (el) el.textContent = text || "";
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = doc.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.left = "0";
      ta.style.opacity = "0";
      doc.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = doc.execCommand("copy"); } catch (e) { ok = false; }
      doc.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error("copy-unavailable"));
    });
  }

  var dateFmt = null;
  try {
    dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
  } catch (e) { dateFmt = null; }

  function formatDate(ms) {
    if (!ms) return "";
    var d = new Date(ms);
    if (isNaN(d.getTime())) return "";
    return dateFmt ? dateFmt.format(d) : d.toDateString();
  }

  /* ---------------- Playfair cipher core ---------------- */

  var ALPHABET = "ABCDEFGHIKLMNOPQRSTUVWXYZ"; // 25 letters, J shares the I cell
  var RULE_NAME = { row: "Same row", col: "Same column", rect: "Rectangle" };

  function cleanText(text) {
    return String(text || "").toUpperCase().replace(/J/g, "I").replace(/[^A-Z]/g, "");
  }

  function buildSquare(keyword) {
    var s = cleanText(keyword);
    var seen = {};
    var keyPart = "";
    for (var i = 0; i < s.length; i++) {
      if (!seen[s.charAt(i)]) {
        seen[s.charAt(i)] = true;
        keyPart += s.charAt(i);
      }
    }
    var out = keyPart;
    for (var j = 0; j < ALPHABET.length; j++) {
      if (!seen[ALPHABET.charAt(j)]) out += ALPHABET.charAt(j);
    }
    out = out.slice(0, 25);
    var pos = {};
    var fromKey = [];
    for (var k = 0; k < 25; k++) {
      pos[out.charAt(k)] = { r: Math.floor(k / 5), c: k % 5 };
      fromKey.push(k < keyPart.length);
    }
    return { sq: out, pos: pos, fromKey: fromKey, keyPart: keyPart };
  }

  function keyLabel(keyword) {
    var s = cleanText(keyword);
    if (!s) return "A to Z";
    return s.length > 16 ? s.slice(0, 15) + "…" : s;
  }

  function squareRows(S) {
    return S.sq.match(/.{5}/g) || [];
  }

  function squareText(S) {
    return squareRows(S).join("\n");
  }

  function formatPairs(letters) {
    return String(letters || "").replace(/(.{2})/g, "$1 ").trim();
  }

  function prepareText(text) {
    var s = cleanText(text);
    var pairs = [];
    var i = 0;
    while (i < s.length) {
      var a = s.charAt(i);
      if (i + 1 >= s.length) {
        pairs.push({ a: a, b: "X", addedX: true, lone: true });
        i += 1;
      } else if (s.charAt(i + 1) === a) {
        pairs.push({ a: a, b: "X", addedX: true, lone: false });
        i += 1;
      } else {
        pairs.push({ a: a, b: s.charAt(i + 1), addedX: false, lone: false });
        i += 2;
      }
    }
    return pairs;
  }

  function pairStep(S, a, b, decrypt) {
    var pa = S.pos[a];
    var pb = S.pos[b];
    var sq = S.sq;
    var d = decrypt ? -1 : 1;
    var rule;
    var oa;
    var ob;
    if (pa.r === pb.r) {
      rule = "row";
      oa = sq.charAt(pa.r * 5 + (pa.c + d + 5) % 5);
      ob = sq.charAt(pb.r * 5 + (pb.c + d + 5) % 5);
    } else if (pa.c === pb.c) {
      rule = "col";
      oa = sq.charAt(((pa.r + d + 5) % 5) * 5 + pa.c);
      ob = sq.charAt(((pb.r + d + 5) % 5) * 5 + pb.c);
    } else {
      rule = "rect";
      oa = sq.charAt(pa.r * 5 + pb.c);
      ob = sq.charAt(pb.r * 5 + pa.c);
    }
    return { a: a, b: b, oa: oa, ob: ob, rule: rule };
  }

  function stepNote(step, decrypt) {
    var a = step.a, b = step.b, oa = step.oa, ob = step.ob;
    if (step.rule === "row") {
      return a + " and " + b + " share a row. Shift each one cell to the " + (decrypt ? "left" : "right") + ": " + a + " becomes " + oa + " and " + b + " becomes " + ob + ".";
    }
    if (step.rule === "col") {
      return a + " and " + b + " share a column. Shift each one cell " + (decrypt ? "up" : "down") + ": " + a + " becomes " + oa + " and " + b + " becomes " + ob + ".";
    }
    return a + " and " + b + " sit on opposite corners of a rectangle. Each keeps its own row and takes the other letter's column: " + a + " becomes " + oa + " and " + b + " becomes " + ob + ".";
  }

  function runCipher(keyword, text, mode) {
    var S = buildSquare(keyword);

    if (mode === "decrypt") {
      var c = cleanText(text);

      if (!c.length) {
        return { ok: false, reason: "empty", S: S, steps: [], out: "" };
      }

      if (c.length % 2 === 1) {
        return { ok: false, reason: "odd", S: S, steps: [], out: "" };
      }

      var dSteps = [];

      for (var i = 0; i < c.length; i += 2) {
        dSteps.push(pairStep(S, c.charAt(i), c.charAt(i + 1), true));
      }

      return {
        ok: true,
        reason: "",
        S: S,
        steps: dSteps,
        out: dSteps.map(function (s) {
          return s.oa + s.ob;
        }).join("")
      };
    }

    var pairs = prepareText(text);

    if (!pairs.length) {
      return { ok: false, reason: "empty", S: S, steps: [], out: "" };
    }

    var eSteps = pairs.map(function (p) {
      return pairStep(S, p.a, p.b, false);
    });

    return {
      ok: true,
      reason: "",
      S: S,
      steps: eSteps,
      out: eSteps.map(function (s) {
        return s.oa + s.ob;
      }).join("")
    };
}

  /* Remove filler X from a decrypted stream: an X that is the second letter of
     a pair is filler when it ends the message or the next pair repeats the
     same first letter. */
  function tidyPlain(steps) {
    var out = "";
    for (var i = 0; i < steps.length; i++) {
      var s = steps[i];
      out += s.a;
      var dropX = s.b === "X" && (i === steps.length - 1 || steps[i + 1].a === s.a);
      if (!dropX) out += s.b;
    }
    return out;
  }

  /* ---------------- key square rendering ---------------- */

  function renderSquare(el, opts) {
    if (!el) return;
    var S = opts.square;
    var hl = opts.highlight || null;
    var parts = ['<span class="sq-corner" aria-hidden="true"></span>'];
    for (var c = 1; c <= 5; c++) parts.push('<span class="sq-head" aria-hidden="true">' + c + "</span>");
    for (var r = 0; r < 5; r++) {
      parts.push('<span class="sq-head" aria-hidden="true">' + (r + 1) + "</span>");
      for (var cc = 0; cc < 5; cc++) {
        var idx = r * 5 + cc;
        var ch = S.sq.charAt(idx);
        var cls = "cell";
        if (opts.builderMode) cls += S.fromKey[idx] ? " cell-key" : " cell-fill";
        if (hl) {
          var isIn = ch === hl.a || ch === hl.b;
          var isOut = ch === hl.oa || ch === hl.ob;
          if (isIn && isOut) cls += " is-both";
          else if (isIn) cls += " is-a";
          else if (isOut) cls += " is-out";
        }
        parts.push('<span class="' + cls + '">' + ch + "</span>");
      }
    }
    el.innerHTML = parts.join("");
    var rows = squareRows(S).map(function (row) { return row.split("").join(" "); }).join(", ");
    var label = "Key square for " + keyLabel(opts.keyword) + ". Rows: " + rows + ".";
    if (hl) {
      var aWord = hl.a === hl.b ? hl.a : hl.a + " and " + hl.b;
      var oWord = hl.oa === hl.ob ? hl.oa : hl.oa + " and " + hl.ob;
      label += " Highlighted: " + aWord + " become " + oWord + ".";
    }
    el.setAttribute("aria-label", label);
  }

  /* ---------------- navigation menu ---------------- */

  function initNav() {
    var header = $(".site-header");
    var toggle = $("[data-nav-toggle]");
    var menu = doc.getElementById("site-menu");
    if (!header || !toggle || !menu) return;
    var mq = window.matchMedia ? window.matchMedia("(max-width: 900px)") : null;
    function isMobile() { return mq ? mq.matches : window.innerWidth <= 900; }
    function setOpen(open) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (isMobile()) menu.hidden = !open;
      else menu.hidden = false;
    }
    setOpen(false);
    toggle.addEventListener("click", function () {
      setOpen(menu.hidden);
    });
    $all("a", menu).forEach(function (a) {
      a.addEventListener("click", function () {
        if (isMobile()) setOpen(false);
      });
    });
    doc.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && isMobile() && !menu.hidden) {
        setOpen(false);
        toggle.focus();
      }
    });
    doc.addEventListener("click", function (e) {
      if (isMobile() && !menu.hidden && !header.contains(e.target)) setOpen(false);
    });
    if (mq) {
      var onChange = function () { setOpen(false); };
      if (mq.addEventListener) mq.addEventListener("change", onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  /* ---------------- in-page links: smooth for people, direct for tools ---------------- */

  function initAnchorScroll() {
    $all('a[href^="#"]').forEach(function (link) {
      link.addEventListener("click", function (e) {
        var href = link.getAttribute("href");
        if (!href || href === "#") return;
        var target = doc.getElementById(href.slice(1));
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        if (window.history && history.pushState) {
          try { history.pushState(null, "", href); } catch (err) { /* ignore */ }
        }
        if (link.classList.contains("skip-link")) {
          if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
          target.focus({ preventScroll: true });
        }
      });
    });
  }

  /* ---------------- main ---------------- */

  function init() {
    initNav();
    initAnchorScroll();

    /* Decorative art: hero square, statement letters, rules diagrams */
    var demo = buildSquare("PLAYFAIR");
    renderSquare($("#hero-square"), { square: demo, keyword: "PLAYFAIR" });
    renderSquare($("#example-square"), { square: demo, keyword: "PLAYFAIR" });
    var letterField = $("#letter-field");
    if (letterField) {
      for (var li = 0; li < 25; li++) letterField.appendChild(make("span", "", demo.sq.charAt(li)));
    }
    var RULE_DEMOS = {
      row: { a: "E", b: "G", oa: "G", ob: "H" },
      col: { a: "O", b: "L", oa: "V", ob: "R" },
      rect: { a: "H", b: "I", oa: "E", ob: "B" }
    };
    $all("[data-rule-diagram]").forEach(function (el) {
      var kind = el.getAttribute("data-rule-diagram");
      renderSquare(el, { square: demo, keyword: "PLAYFAIR", highlight: RULE_DEMOS[kind] || null });
    });

    /* Elements shared by the builder and the Lab */
    var builderKey = $("#builder-key");
    var builderKeyPill = $("#builder-keypill");
    var builderSquare = $("#builder-square");
    var builderReadout = $("#builder-readout");
    var builderStatus = $("#builder-status");
    var copySquareBtn = $("#copy-square");
    var builderPanel = $(".builder-panel");

    var labKey = $("#lab-key");
    var labKeyPill = $("#lab-keypill");
    var labSquare = $("#lab-square");
    var labText = $("#lab-text");
    var labTextLabel = $("#lab-text-label");
    var labStatus = $("#lab-status");
    var labNote = $("#lab-rule-note");
    var labOutput = $("#lab-output");
    var labOutputLabel = $("#lab-output-label");
    var labOutputTidy = $("#lab-output-tidy");
    var labTraceList = $("#lab-trace-list");
    var labPrev = $("#lab-prev");
    var labNext = $("#lab-next");
    var labRunBtn = $("#lab-run");
    var labClearBtn = $("#lab-clear");
    var labCopyBtn = $("#lab-copy");
    var labSaveBtn = $("#lab-save");
    var labPicks = $("#lab-picks");
    var saveLabel = $("#save-label");
    var saveStatus = $("#save-status");
    var modeEncrypt = $("#mode-encrypt");
    var modeDecrypt = $("#mode-decrypt");

    var state = {
      key: builderKey ? builderKey.value : "PLAYFAIR",
      mode: "encrypt",
      labResult: null,
      labActive: 0,
      labInputRaw: "",
      labKeyUsed: stateKeyDefault(),
      labModeUsed: "encrypt"
    };
    function stateKeyDefault() { return builderKey ? builderKey.value : "PLAYFAIR"; }

    var traceButtons = [];
    var labTimer = null;

    var DEFAULT_NOTE = "Run a message to highlight a pair.";

    function updateBuilder() {
      var S = buildSquare(state.key);
      renderSquare(builderSquare, { square: S, keyword: state.key, builderMode: true });
      if (builderReadout) builderReadout.textContent = squareRows(S).join(" ");
      var lbl = keyLabel(state.key);
      if (builderKeyPill) builderKeyPill.textContent = lbl;
      if (labKeyPill) labKeyPill.textContent = lbl;
      $all("[data-preset]", builderPanel).forEach(function (b) {
        b.classList.toggle("is-active", b.getAttribute("data-preset") === lbl);
      });
    }

    /* ----- Lab rendering ----- */

    function setOutputText(text) {
      if (labOutput) labOutput.textContent = text;
    }

    function pulseOutput() {
      if (!labOutput || reduce) return;
      labOutput.classList.remove("is-fresh");
      // restart the small entrance animation
      void labOutput.offsetWidth;
      labOutput.classList.add("is-fresh");
    }

    function renderLabEmpty(reason) {
      if (labOutput) {
        labOutput.classList.add("is-empty");
        labOutput.classList.remove("is-fresh");
        labOutput.textContent = reason === "odd" ? "Ciphertext needs an even number of letters." : "Your result appears here.";
      }
      if (labOutputTidy) {
        labOutputTidy.hidden = true;
        labOutputTidy.textContent = "";
      }
      if (labOutputLabel) labOutputLabel.textContent = state.mode === "encrypt" ? "Ciphertext" : "Plaintext";
      if (labNote) {
        labNote.textContent = reason === "odd" ? "Fix the letter count to see the steps." : DEFAULT_NOTE;
      }
      if (labTraceList) {
        labTraceList.textContent = "";
        labTraceList.appendChild(make("p", "trace-empty", "No steps yet. Run a message above."));
      }
      traceButtons = [];
      if (labPrev) labPrev.disabled = true;
      if (labNext) labNext.disabled = true;
      renderSquare(labSquare, { square: buildSquare(state.key), keyword: state.key });
    }

    function renderTrace() {
      var res = state.labResult;
      if (!labTraceList) return;
      labTraceList.textContent = "";
      traceButtons = [];
      if (!res) return;
      res.steps.forEach(function (step, i) {
        var btn = make("button", "trace-step");
        btn.type = "button";
        btn.appendChild(make("span", "t-io", step.a + step.b));
        btn.appendChild(make("span", "t-arrow", "→"));
        btn.appendChild(make("span", "t-io", step.oa + step.ob));
        btn.appendChild(make("span", "t-rule", RULE_NAME[step.rule]));
        btn.setAttribute("aria-label", "Pair " + (i + 1) + ": " + step.a + step.b + " becomes " + step.oa + step.ob + ", " + RULE_NAME[step.rule].toLowerCase());
        btn.addEventListener("click", function () { setActive(i); });
        labTraceList.appendChild(btn);
        traceButtons.push(btn);
      });
    }

    function renderLabResult(opts) {
      opts = opts || {};
      var res = state.labResult;
      if (!res) { renderLabEmpty("empty"); return; }
      var mode = state.labModeUsed;
      if (labOutputLabel) labOutputLabel.textContent = mode === "encrypt" ? "Ciphertext" : "Plaintext";
      if (labOutput) {
        labOutput.classList.remove("is-empty");
        labOutput.textContent = formatPairs(res.out);
      }
      if (labOutputTidy) {
        if (mode === "decrypt") {
          var tidy = tidyPlain(res.steps);
          if (tidy !== res.out) {
            labOutputTidy.textContent = "";
            labOutputTidy.appendChild(doc.createTextNode("Reading without filler X: "));
            labOutputTidy.appendChild(make("b", "", tidy));
            labOutputTidy.hidden = false;
          } else {
            labOutputTidy.hidden = true;
            labOutputTidy.textContent = "";
          }
        } else {
          labOutputTidy.hidden = true;
          labOutputTidy.textContent = "";
        }
      }
      renderTrace();
      setActive(0);
      if (opts.pulse) pulseOutput();
    }

    function setActive(i) {
      var res = state.labResult;
      if (!res || !res.steps.length) return;
      if (i < 0) i = 0;
      if (i > res.steps.length - 1) i = res.steps.length - 1;
      state.labActive = i;
      for (var t = 0; t < traceButtons.length; t++) {
        if (t === i) traceButtons[t].setAttribute("aria-current", "step");
        else traceButtons[t].removeAttribute("aria-current");
      }
      var step = res.steps[i];
      var S = buildSquare(state.labKeyUsed);
      renderSquare(labSquare, {
        square: S,
        keyword: state.labKeyUsed,
        highlight: { a: step.a, b: step.b, oa: step.oa, ob: step.ob }
      });
      if (labNote) {
        labNote.textContent = "";
        labNote.appendChild(make("b", "", "Pair " + (i + 1) + " of " + res.steps.length + ": " + RULE_NAME[step.rule] + "."));
        labNote.appendChild(doc.createTextNode(" " + stepNote(step, state.labModeUsed === "decrypt")));
      }
      if (labPrev) labPrev.disabled = i === 0;
      if (labNext) labNext.disabled = i === res.steps.length - 1;
    }

    function computeLab(opts) {
      opts = opts || {};
      var keyRaw = state.key;
      var raw = labText ? labText.value : "";
      var mode = state.mode;
      var res = runCipher(keyRaw, raw, mode);
      if (!res.ok) {
        state.labResult = null;
        state.labActive = 0;
        state.labInputRaw = raw;
        state.labKeyUsed = keyRaw;
        state.labModeUsed = mode;
        if (labText) {
          if (res.reason === "odd") labText.setAttribute("aria-invalid", "true");
          else labText.removeAttribute("aria-invalid");
        }
        renderLabEmpty(res.reason);
        if (res.reason === "odd") {
          setStatus(labStatus, "Ciphertext needs an even number of letters. Add or remove one letter, then run again.");
        } else if (opts.explicit) {
          setStatus(labStatus, mode === "encrypt" ? "Type a message to encrypt first." : "Paste a ciphertext to decrypt first.");
        } else if (opts.clearStatus !== false) {
          setStatus(labStatus, "");
        }
        return;
      }
      if (labText) labText.removeAttribute("aria-invalid");
      state.labResult = res;
      state.labActive = 0;
      state.labInputRaw = raw;
      state.labKeyUsed = keyRaw;
      state.labModeUsed = mode;
      renderLabResult({ pulse: !!opts.pulse });
      if (opts.explicit) {
        var n = res.steps.length;
        setStatus(labStatus, (mode === "encrypt" ? "Encrypted " : "Decrypted ") + n + (n === 1 ? " pair" : " pairs") + " with key " + keyLabel(keyRaw) + ".");
      } else if (opts.clearStatus !== false) {
        setStatus(labStatus, "");
      }
    }

    function flushLabTimer() {
      if (labTimer) {
        clearTimeout(labTimer);
        labTimer = null;
      }
    }

    /* ----- Mode and example picks ----- */

    var PICKS = {
      encrypt: [
        { label: "MEET ME AT THE OLD BRIDGE", text: "MEET ME AT THE OLD BRIDGE" },
        { label: "ATTACK AT DAWN", text: "ATTACK AT DAWN" }
      ],
      decrypt: [
        { label: "EBIMQMGHVRCZ", text: "EBIMQMGHVRCZ" }
      ]
    };

    function renderPicks() {
      if (!labPicks) return;
      labPicks.textContent = "";
      PICKS[state.mode].forEach(function (p) {
        var b = make("button", "chip-btn", p.label);
        b.type = "button";
        b.setAttribute("aria-label", (state.mode === "encrypt" ? "Encrypt example: " : "Decrypt example: ") + p.label);
        b.addEventListener("click", function () {
          flushLabTimer();
          if (labText) labText.value = p.text;
          computeLab({ explicit: true, pulse: true });
        });
        labPicks.appendChild(b);
      });
    }

    function applyModeUI() {
      var enc = state.mode === "encrypt";
      if (modeEncrypt) {
        modeEncrypt.classList.toggle("is-active", enc);
        modeEncrypt.setAttribute("aria-pressed", enc ? "true" : "false");
      }
      if (modeDecrypt) {
        modeDecrypt.classList.toggle("is-active", !enc);
        modeDecrypt.setAttribute("aria-pressed", !enc ? "true" : "false");
      }
      if (labTextLabel) labTextLabel.textContent = enc ? "Plaintext" : "Ciphertext";
      if (labText) labText.placeholder = enc ? "Type a message, e.g. MEET ME AT THE OLD BRIDGE" : "Paste ciphertext, e.g. EBIMQMGHVRCZ";
      if (labOutputLabel) labOutputLabel.textContent = enc ? "Ciphertext" : "Plaintext";
      renderPicks();
    }

    function setMode(mode) {
      if (mode !== "encrypt" && mode !== "decrypt") return;
      flushLabTimer();
      state.mode = mode;
      applyModeUI();
      if (labText && labText.value.trim()) {
        computeLab({});
      } else {
        state.labResult = null;
        state.labActive = 0;
        if (labText) labText.removeAttribute("aria-invalid");
        renderLabEmpty("empty");
        setStatus(labStatus, "");
      }
    }

    /* ----- Shared key ----- */

    function setKey(raw) {
      state.key = raw;
      if (builderKey && builderKey.value !== raw) builderKey.value = raw;
      if (labKey && labKey.value !== raw) labKey.value = raw;
      updateBuilder();
      flushLabTimer();
      if (labText && cleanText(labText.value).length) {
        computeLab({});
      } else {
        state.labResult = null;
        state.labActive = 0;
        if (labText) labText.removeAttribute("aria-invalid");
        renderLabEmpty("empty");
      }
    }

    /* ----- Saved practice: Express + MongoDB API ----- */

    var API_BASE = String(window.PLAYFAIR_API_URL || "https://playfair-lab-api.onrender.com/api").replace(/\/+$/, "");
    var savedList = $("#saved-list");
    var deleteAllBtn = $("#delete-all-saved");
    var savedRows = [];

    if (deleteAllBtn) {
      deleteAllBtn.addEventListener("click", function () {
        deleteAllSavedRuns(deleteAllBtn);
      });
    }

    function apiRequest(path, options) {
      var opts = options || {};
      opts.headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
      return fetch(API_BASE + path, opts).then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (body) {
          if (!response.ok) throw new Error(body.message || "Request failed (" + response.status + ").");
          return body;
        });
      });
    }

    function showSavedState(text) {
      if (!savedList) return;
      savedList.textContent = "";
      savedList.appendChild(make("p", "saved-state", text));
    }

    function listSaved(showLoading) {
      if (!savedList) return;
      if (showLoading) showSavedState("Loading saved runs…");
      apiRequest("/practices?limit=1000")
        .then(function (result) {
          savedRows = Array.isArray(result.items) ? result.items : [];
          renderSaved();
        })
        .catch(function (err) {
          showSavedState("Saved practice could not load. Check that the backend is running. " + err.message);
          console.error("Playfair Lab practice history:", err);
        });
    }

    function deleteSavedRun(row, button) {
      var label = row.label || "this practice";
      if (!window.confirm('Delete "' + label + '"? This action cannot be undone.')) return;
      button.disabled = true;
      button.textContent = "Deleting…";
      apiRequest("/practices/" + encodeURIComponent(row._id), { method: "DELETE" })
        .then(function () {
          savedRows = savedRows.filter(function (item) { return item._id !== row._id; });
          renderSaved();
        })
        .catch(function (err) {
          button.disabled = false;
          button.textContent = "Delete";
          window.alert("Could not delete this practice: " + err.message);
          console.error("Playfair Lab delete practice:", err);
        });
    }

    function deleteAllSavedRuns(button) {
      if (!savedRows.length) return;
      if (!window.confirm("Delete ALL " + savedRows.length + " saved practices? This cannot be undone.")) return;
      button.disabled = true;
      button.textContent = "Deleting…";
      apiRequest("/practices", { method: "DELETE" })
        .then(function () {
          savedRows = [];
          renderSaved();
          button.hidden = true;
        })
        .catch(function (err) {
          button.disabled = false;
          button.textContent = "Delete all";
          window.alert("Could not delete saved practices: " + err.message);
          console.error("Playfair Lab delete all practices:", err);
        });
    }

    function loadSavedRun(row) {
      flushLabTimer();
      state.mode = row.mode === "Decrypt" ? "decrypt" : "encrypt";
      setKey(row.keyword || "");
      applyModeUI();
      if (labText) labText.value = row.input_text || "";
      computeLab({ pulse: true });
      setStatus(saveStatus, "");
      setStatus(labStatus, "Loaded \"" + (row.label || "saved run") + "\" into the Lab.");
      var target = doc.getElementById("lab");
      if (target) target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }

    function renderSaved() {
      if (!savedList) return;
      if (deleteAllBtn) {
        deleteAllBtn.hidden = savedRows.length === 0;
        deleteAllBtn.disabled = false;
        deleteAllBtn.textContent = "Delete all";
      }
      savedList.textContent = "";
      if (!savedRows.length) {
        showSavedState("Nothing saved yet. Run a message in the Lab and choose Save to practice.");
        return;
      }
      var frag = doc.createDocumentFragment();
      savedRows.forEach(function (row) {
        var card = make("article", "saved-card glass");
        var top = make("div", "saved-top");
        top.appendChild(make("h3", "", row.label || "Practice run"));
        var mode = row.mode === "Decrypt" ? "Decrypt" : "Encrypt";
        top.appendChild(make("span", "mode-tag" + (mode === "Decrypt" ? " is-decrypt" : ""), mode));
        card.appendChild(top);

        var meta = make("p", "saved-meta");
        meta.appendChild(doc.createTextNode("Key "));
        meta.appendChild(make("b", "", keyLabel(row.keyword || "")));
        var pairs = typeof row.pair_count === "number" ? row.pair_count : 0;
        meta.appendChild(doc.createTextNode(", " + pairs + (pairs === 1 ? " pair" : " pairs")));
        var when = formatDate(row.createdAt);
        if (when) meta.appendChild(doc.createTextNode(", " + when));
        card.appendChild(meta);

        var ioIn = make("p", "saved-io");
        ioIn.appendChild(make("span", "io-label", "In"));
        ioIn.appendChild(make("span", "io-text", row.input_text || ""));
        card.appendChild(ioIn);

        var ioOut = make("p", "saved-io is-out");
        ioOut.appendChild(make("span", "io-label", "Out"));
        ioOut.appendChild(make("span", "io-text", row.output_text || ""));
        card.appendChild(ioOut);

        var actions = make("div", "saved-actions");
        var loadBtn = make("button", "btn btn-small btn-secondary", "Load in Lab");
        loadBtn.type = "button";
        loadBtn.addEventListener("click", function () { loadSavedRun(row); });

        var copyBtn = make("button", "btn btn-small btn-ghost", "Copy result");
        copyBtn.type = "button";
        copyBtn.addEventListener("click", function () {
          copyText(row.output_text || "").then(function () {
            copyBtn.textContent = "Copied";
            setTimeout(function () { copyBtn.textContent = "Copy result"; }, 1600);
          }, function () {
            copyBtn.textContent = "Copy failed";
            setTimeout(function () { copyBtn.textContent = "Copy result"; }, 1600);
          });
        });

        var deleteBtn = make("button", "btn btn-small btn-ghost", "Delete");
        deleteBtn.type = "button";
        deleteBtn.addEventListener("click", function () { deleteSavedRun(row, deleteBtn); });

        actions.appendChild(loadBtn);
        actions.appendChild(copyBtn);
        actions.appendChild(deleteBtn);
        if (row.sample || row.is_sample) actions.appendChild(make("span", "sample-tag", "Sample"));
        card.appendChild(actions);
        frag.appendChild(card);
      });
      savedList.appendChild(frag);
    }

    /* ----- Event wiring: builder and key inputs ----- */

    $all("[data-preset]", builderPanel).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = btn.getAttribute("data-preset");
        setStatus(builderStatus, "");
        setKey(p);
        setStatus(builderStatus, "Key set to " + p + ".");
      });
    });

    if (builderKey) {
      builderKey.addEventListener("input", function () {
        setStatus(builderStatus, "");
        setKey(builderKey.value);
      });
    }

    if (labKey) {
      labKey.addEventListener("input", function () {
        setStatus(labStatus, "");
        setKey(labKey.value);
      });
    }

    if (copySquareBtn) {
      copySquareBtn.addEventListener("click", function () {
        copyText(squareText(buildSquare(state.key))).then(function () {
          setStatus(builderStatus, "Square copied as five rows.");
        }, function () {
          setStatus(builderStatus, "Could not copy automatically. Select the readout and copy it.");
        });
      });
    }

    /* ----- Event wiring: worked example ----- */

    var EX_KEY = "PLAYFAIR";
    var EX_SOURCE = "HIDE THE GOLD";
    var exS = buildSquare(EX_KEY);
    var exPrep = prepareText(EX_SOURCE);
    var exSteps = exPrep.map(function (p) { return pairStep(exS, p.a, p.b, false); });
    var exCompact = exSteps.map(function (s) { return s.oa + s.ob; }).join("");
    var exIndex = 0;
    var exampleChips = $all("[data-ex-step]");
    var exampleStep = $("#example-step");
    var exampleResult = $("#example-result");
    var exampleStatus = $("#example-status");

    function exOutput(count) {
      return formatPairs(exSteps.slice(0, count).map(function (s) { return s.oa + s.ob; }).join(""));
    }

    function renderExample() {
      exampleChips.forEach(function (chip) {
        var idx = parseInt(chip.getAttribute("data-ex-step"), 10) || 0;
        if (idx === exIndex) chip.setAttribute("aria-current", "step");
        else chip.removeAttribute("aria-current");
        chip.classList.toggle("is-done", idx < exIndex);
      });
      var hl = exIndex > 0 ? exSteps[exIndex - 1] : null;
      renderSquare($("#example-square"), { square: exS, keyword: EX_KEY, highlight: hl });

      var html = "";
      if (exIndex === 0) {
        html += '<p class="mono-tag">Before the pairs</p>';
        html += '<h3>Prepare the message</h3>';
        html += '<p class="step-body">Write the message in capitals with no spaces, merge J into I, then split it into pairs. When two letters in a pair match, slip an X between them; if a single letter is left over, pair it with X.</p>';
        html += '<p class="prep-flow">HIDE THE GOLD → HIDETHEGOLD → ' + exPrep.map(function (p) { return p.a + p.b; }).join(" ") + "</p>";
        html += '<p class="so-far">The pairs come out as HI DE TH EG OL D, with one letter left over. A filler X joins it to make <b>DX</b>.</p>';
        html += '<div class="step-controls"><button type="button" class="btn btn-small btn-ghost" data-ex-back disabled>Back</button><button type="button" class="btn btn-small btn-primary" data-ex-next>Start with pair 1</button></div>';
      } else {
        var s = exSteps[exIndex - 1];
        html += '<p class="mono-tag">Pair ' + exIndex + " of " + exSteps.length + "</p>";
        html += "<h3>" + RULE_NAME[s.rule] + "</h3>";
        html += '<p class="step-pair"><span class="in">' + s.a + s.b + '</span><span class="arrow" aria-hidden="true">→</span><span class="out">' + s.oa + s.ob + "</span></p>";
        html += '<p class="step-body">' + stepNote(s, false) + "</p>";
        html += '<p class="so-far">Ciphertext so far: <b>' + exOutput(exIndex) + "</b></p>";
        html += '<div class="step-controls"><button type="button" class="btn btn-small btn-ghost" data-ex-back>Back</button>';
        html += '<button type="button" class="btn btn-small btn-primary" data-ex-next>' + (exIndex < exSteps.length ? "Next pair" : "Start over") + "</button></div>";
      }
      if (exampleStep) {
        exampleStep.innerHTML = html;
        var back = exampleStep.querySelector("[data-ex-back]");
        var next = exampleStep.querySelector("[data-ex-next]");
        if (back) {
          back.addEventListener("click", function () {
            if (exIndex > 0) {
              exIndex -= 1;
              renderExample();
            }
          });
        }
        if (next) {
          next.addEventListener("click", function () {
            if (exIndex >= exSteps.length) exIndex = 0;
            else exIndex += 1;
            renderExample();
          });
        }
      }
      if (exampleResult) {
        if (exIndex === exSteps.length) {
          exampleResult.hidden = false;
          var rt = $("#example-result-text");
          var rc = $("#example-result-compact");
          if (rt) rt.textContent = formatPairs(exCompact);
          if (rc) rc.textContent = exCompact;
        } else {
          exampleResult.hidden = true;
          setStatus(exampleStatus, "");
        }
      }
    }

    exampleChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        exIndex = parseInt(chip.getAttribute("data-ex-step"), 10) || 0;
        renderExample();
      });
    });

    var exampleCopy = $("#example-copy");
    if (exampleCopy) {
      exampleCopy.addEventListener("click", function () {
        copyText(exCompact).then(function () {
          setStatus(exampleStatus, "Ciphertext copied.");
        }, function () {
          setStatus(exampleStatus, "Could not copy automatically. Select the text and copy it.");
        });
      });
    }

    /* ----- Event wiring: Lab ----- */

    if (modeEncrypt) modeEncrypt.addEventListener("click", function () { setMode("encrypt"); });
    if (modeDecrypt) modeDecrypt.addEventListener("click", function () { setMode("decrypt"); });

    if (labText) {
      labText.addEventListener("input", function () {
        setStatus(labStatus, "");
        flushLabTimer();
        labTimer = setTimeout(function () {
          labTimer = null;
          computeLab({});
        }, 170);
      });
      labText.addEventListener("keydown", function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          flushLabTimer();
          computeLab({ explicit: true, pulse: true });
        }
      });
    }

    if (labRunBtn) {
      labRunBtn.addEventListener("click", function () {
        flushLabTimer();
        computeLab({ explicit: true, pulse: true });
      });
    }

    if (labClearBtn) {
      labClearBtn.addEventListener("click", function () {
        flushLabTimer();
        if (labText) {
          labText.value = "";
          labText.removeAttribute("aria-invalid");
        }
        if (saveLabel) saveLabel.value = "";
        state.labResult = null;
        state.labActive = 0;
        state.labInputRaw = "";
        renderLabEmpty("empty");
        setStatus(labStatus, "Input cleared.");
        setStatus(saveStatus, "");
      });
    }

    if (labPrev) labPrev.addEventListener("click", function () { setActive(state.labActive - 1); });
    if (labNext) labNext.addEventListener("click", function () { setActive(state.labActive + 1); });

    if (labCopyBtn) {
      labCopyBtn.addEventListener("click", function () {
        flushLabTimer();
        if (labText && cleanText(labText.value).length) computeLab({});
        if (!state.labResult) {
          setStatus(labStatus, "Run the cipher first, then copy the result.");
          return;
        }
        copyText(state.labResult.out).then(function () {
          setStatus(labStatus, "Output copied.");
        }, function () {
          setStatus(labStatus, "Could not copy automatically. Select the result and copy it.");
        });
      });
    }

    if (labSaveBtn) {
      labSaveBtn.addEventListener("click", function () {
        flushLabTimer();
        if (labText && cleanText(labText.value).length) computeLab({});
        if (!state.labResult || !state.labResult.steps.length) {
          setStatus(saveStatus, "Run the cipher first, then save the result.");
          return;
        }
        if (!API_BASE) {
          setStatus(saveStatus, "Backend URL is not configured.");
          return;
        }
        var rawInput = String(state.labInputRaw || "").trim();
        var labelText = saveLabel ? saveLabel.value.trim() : "";
        if (!labelText) {
          var short = rawInput.length > 26 ? rawInput.slice(0, 26).trim() + "…" : rawInput;
          labelText = (state.labModeUsed === "encrypt" ? "Encrypt" : "Decrypt") + ": " + short;
        }
        if (labelText.length > 80) labelText = labelText.slice(0, 79) + "…";
        var entry = {
          label: labelText,
          mode: state.labModeUsed === "encrypt" ? "Encrypt" : "Decrypt",
          keyword: String(state.labKeyUsed || "").trim().slice(0, 60),
          input_text: String(state.labInputRaw || "").slice(0, 400),
          output_text: state.labResult.out.slice(0, 700),
          pair_count: state.labResult.steps.length
        };
        labSaveBtn.disabled = true;
        labSaveBtn.textContent = "Saving…";
        setStatus(saveStatus, "Saving your run…");
        apiRequest("/practices", { method: "POST", body: JSON.stringify(entry) }).then(function () {
          setStatus(saveStatus, "Saved. Find it under Saved practice.");
          if (saveLabel) saveLabel.value = "";
          listSaved(false);
        }).catch(function (err) {
          setStatus(saveStatus, "Could not save that run: " + err.message);
          console.error(err);
        }).then(function () {
          labSaveBtn.disabled = false;
          labSaveBtn.textContent = "Save to practice";
        });
      });
    }

    /* ----- First paint of the tools ----- */

    applyModeUI();
    updateBuilder();
    renderLabEmpty("empty");
    renderExample();
    listSaved(true);
  }

  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
