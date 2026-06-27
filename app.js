/* Diff Checker — LCS-based line diff, fully client-side. No network, no storage. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };

  var els = {
    form: $("diff-form"),
    a: $("text-a"),
    b: $("text-b"),
    errA: $("error-a"),
    errB: $("error-b"),
    countA: $("count-a"),
    countB: $("count-b"),
    compare: $("compare-btn"),
    sample: $("sample-btn"),
    swap: $("swap-btn"),
    clear: $("clear-btn"),
    ignoreWs: $("ignore-ws"),
    empty: $("empty-state"),
    match: $("match-state"),
    output: $("diff-output"),
    stats: $("stats"),
    statAdd: $("stat-add"),
    statDel: $("stat-del"),
    statSame: $("stat-same"),
    copy: $("copy-btn")
  };

  var MAX_LINES = 5000; // keep the quadratic LCS fast and the UI responsive
  var lastDiff = null;  // cached rows for copy

  /* ---- Diff core --------------------------------------------------------- */

  function splitLines(text) {
    // Normalize newlines; a trailing newline shouldn't create a phantom line.
    var normalized = text.replace(/\r\n?/g, "\n");
    if (normalized === "") return [];
    return normalized.split("\n");
  }

  function normLine(line, ignoreWs) {
    return ignoreWs ? line.replace(/^\s+|\s+$/g, "") : line;
  }

  /**
   * Classic LCS over lines, reconstructed into an ordered list of ops.
   * Returns [{ type: "same"|"add"|"del", text, aLine, bLine }]
   */
  function diffLines(aLines, bLines, ignoreWs) {
    var n = aLines.length, m = bLines.length;
    var aKey = aLines.map(function (l) { return normLine(l, ignoreWs); });
    var bKey = bLines.map(function (l) { return normLine(l, ignoreWs); });

    // DP table of LCS lengths. (n+1) x (m+1).
    var dp = new Array(n + 1);
    for (var i = 0; i <= n; i++) {
      dp[i] = new Int32Array(m + 1);
    }
    for (i = n - 1; i >= 0; i--) {
      var row = dp[i], next = dp[i + 1];
      var ak = aKey[i];
      for (var j = m - 1; j >= 0; j--) {
        if (ak === bKey[j]) {
          row[j] = next[j + 1] + 1;
        } else {
          row[j] = next[j] >= row[j + 1] ? next[j] : row[j + 1];
        }
      }
    }

    // Walk the table to build the op list.
    var ops = [];
    var ai = 0, bi = 0;
    while (ai < n && bi < m) {
      if (aKey[ai] === bKey[bi]) {
        ops.push({ type: "same", text: bLines[bi], aLine: ai + 1, bLine: bi + 1 });
        ai++; bi++;
      } else if (dp[ai + 1][bi] >= dp[ai][bi + 1]) {
        ops.push({ type: "del", text: aLines[ai], aLine: ai + 1, bLine: null });
        ai++;
      } else {
        ops.push({ type: "add", text: bLines[bi], aLine: null, bLine: bi + 1 });
        bi++;
      }
    }
    while (ai < n) { ops.push({ type: "del", text: aLines[ai], aLine: ai + 1, bLine: null }); ai++; }
    while (bi < m) { ops.push({ type: "add", text: bLines[bi], aLine: null, bLine: bi + 1 }); bi++; }
    return ops;
  }

  /* ---- Rendering --------------------------------------------------------- */

  function showOnly(node) {
    [els.empty, els.match, els.output].forEach(function (el) {
      el.hidden = el !== node;
    });
  }

  function renderDiff(ops) {
    var frag = document.createDocumentFragment();
    var signs = { same: " ", add: "+", del: "−" }; // nbsp, plus, minus

    ops.forEach(function (op) {
      var rowEl = document.createElement("div");
      rowEl.className = "diff-row is-" + op.type;
      rowEl.setAttribute("role", "row");

      var lnA = document.createElement("span");
      lnA.className = "ln ln-a";
      lnA.textContent = op.aLine == null ? "" : String(op.aLine);

      var lnB = document.createElement("span");
      lnB.className = "ln ln-b";
      lnB.textContent = op.bLine == null ? "" : String(op.bLine);

      var sign = document.createElement("span");
      sign.className = "sign";
      sign.setAttribute("aria-hidden", "true");
      sign.textContent = signs[op.type];

      var code = document.createElement("span");
      code.className = "code";
      code.setAttribute("role", "cell");
      if (op.text === "") {
        var em = document.createElement("span");
        em.className = "empty-line";
        em.textContent = "(empty line)";
        code.appendChild(em);
      } else {
        code.textContent = op.text;
      }

      // Screen-reader prefix so the change type is announced when navigating.
      var srLabel = { same: "unchanged", add: "added", del: "removed" }[op.type];
      var sr = document.createElement("span");
      sr.className = "sr-only";
      sr.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);";
      sr.textContent = srLabel + ": ";
      code.insertBefore(sr, code.firstChild);

      rowEl.appendChild(lnA);
      rowEl.appendChild(lnB);
      rowEl.appendChild(sign);
      rowEl.appendChild(code);
      frag.appendChild(rowEl);
    });

    els.output.textContent = "";
    els.output.appendChild(frag);
  }

  function updateStats(ops) {
    var add = 0, del = 0, same = 0;
    ops.forEach(function (op) {
      if (op.type === "add") add++;
      else if (op.type === "del") del++;
      else same++;
    });
    els.statAdd.textContent = String(add);
    els.statDel.textContent = String(del);
    els.statSame.textContent = String(same);
    els.stats.hidden = false;
    return { add: add, del: del, same: same };
  }

  function diffToText(ops) {
    return ops.map(function (op) {
      var prefix = op.type === "add" ? "+ " : op.type === "del" ? "- " : "  ";
      return prefix + op.text;
    }).join("\n");
  }

  /* ---- Validation & flow ------------------------------------------------- */

  function setError(field, errEl, msg) {
    if (msg) {
      errEl.textContent = msg;
      errEl.hidden = false;
      field.classList.add("is-error");
      field.querySelector("textarea").setAttribute("aria-invalid", "true");
    } else {
      errEl.textContent = "";
      errEl.hidden = true;
      field.classList.remove("is-error");
      field.querySelector("textarea").removeAttribute("aria-invalid");
    }
  }

  function clearErrors() {
    setError(els.a.closest(".field"), els.errA, "");
    setError(els.b.closest(".field"), els.errB, "");
  }

  function lineCount(text) {
    return splitLines(text).length;
  }

  function updateCounts() {
    var na = lineCount(els.a.value);
    var nb = lineCount(els.b.value);
    els.countA.textContent = na + (na === 1 ? " line" : " lines");
    els.countB.textContent = nb + (nb === 1 ? " line" : " lines");
  }

  function compare() {
    clearErrors();

    var aRaw = els.a.value;
    var bRaw = els.b.value;
    var aEmpty = aRaw.trim() === "";
    var bEmpty = bRaw.trim() === "";

    if (aEmpty && bEmpty) {
      setError(els.a.closest(".field"), els.errA, "Enter some text to compare.");
      setError(els.b.closest(".field"), els.errB, "Enter some text to compare.");
      THSort.toast("Both fields are empty — nothing to compare.", "error");
      showOnly(els.empty);
      els.stats.hidden = true;
      els.copy.hidden = true;
      els.a.focus();
      return;
    }

    var aLines = splitLines(aRaw);
    var bLines = splitLines(bRaw);

    if (aLines.length > MAX_LINES || bLines.length > MAX_LINES) {
      THSort.toast("That's a lot of lines — keep each side under " + MAX_LINES + ".", "error");
      var which = aLines.length > MAX_LINES ? els.a : els.b;
      setError(which.closest(".field"),
        which === els.a ? els.errA : els.errB,
        "Too many lines (max " + MAX_LINES + ").");
      return;
    }

    // Loading state on the button for very large inputs feels responsive.
    var heavy = (aLines.length + bLines.length) > 1500;
    var run = function () {
      var ops = diffLines(aLines, bLines, els.ignoreWs.checked);
      var counts = updateStats(ops);
      lastDiff = ops;

      if (counts.add === 0 && counts.del === 0) {
        showOnly(els.match);
        els.copy.hidden = true;
        THSort.toast("No differences — the texts match.", "success");
      } else {
        renderDiff(ops);
        showOnly(els.output);
        els.copy.hidden = false;
        THSort.toast(counts.add + " added · " + counts.del + " removed", "success");
      }

      els.compare.removeAttribute("data-loading");
      els.compare.disabled = false;
    };

    if (heavy) {
      els.compare.setAttribute("data-loading", "true");
      els.compare.disabled = true;
      // Defer so the loading spinner can paint before the synchronous diff.
      setTimeout(run, 16);
    } else {
      run();
    }
  }

  function clearAll() {
    els.a.value = "";
    els.b.value = "";
    clearErrors();
    updateCounts();
    showOnly(els.empty);
    els.stats.hidden = true;
    els.copy.hidden = true;
    lastDiff = null;
    els.a.focus();
    THSort.toast("Cleared", "default");
  }

  function swap() {
    var tmp = els.a.value;
    els.a.value = els.b.value;
    els.b.value = tmp;
    updateCounts();
    if (lastDiff) compare();
  }

  var SAMPLE_A = [
    "function greet(name) {",
    "  const message = 'Hello, ' + name;",
    "  console.log(message);",
    "  return message;",
    "}",
    "",
    "greet('world');"
  ].join("\n");

  var SAMPLE_B = [
    "function greet(name) {",
    "  // Personalised greeting",
    "  const message = `Hello, ${name}!`;",
    "  console.log(message);",
    "  return message;",
    "}",
    "",
    "greet('THSort');"
  ].join("\n");

  function loadSample() {
    els.a.value = SAMPLE_A;
    els.b.value = SAMPLE_B;
    updateCounts();
    clearErrors();
    compare();
  }

  /* ---- Wire up ----------------------------------------------------------- */

  els.form.addEventListener("submit", function (e) {
    e.preventDefault();
    compare();
  });

  els.clear.addEventListener("click", clearAll);
  els.swap.addEventListener("click", swap);
  els.sample.addEventListener("click", loadSample);

  els.copy.addEventListener("click", function () {
    if (!lastDiff) return;
    THSort.copyText(diffToText(lastDiff), "Diff copied to clipboard");
  });

  [els.a, els.b].forEach(function (ta) {
    ta.addEventListener("input", function () {
      updateCounts();
      // Clear an error on the field once the user starts typing.
      var field = ta.closest(".field");
      if (field.classList.contains("is-error") && ta.value.trim() !== "") {
        setError(field, ta === els.a ? els.errA : els.errB, "");
      }
    });
  });

  els.ignoreWs.addEventListener("change", function () {
    if (lastDiff) compare();
  });

  // Ctrl/Cmd+Enter from either textarea runs the compare.
  [els.a, els.b].forEach(function (ta) {
    ta.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        compare();
      }
    });
  });

  // Initial state.
  updateCounts();
  showOnly(els.empty);
})();
