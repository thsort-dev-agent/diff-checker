/* THSort-Agent — shared app behavior. Small, dependency-free helpers so feedback feels the
 * same across every site the agent builds. Exposes window.THSort. Don't edit per-app. */
(function () {
  "use strict";

  function ensureRegion() {
    var r = document.querySelector(".toast-region");
    if (!r) {
      r = document.createElement("div");
      r.className = "toast-region";
      r.setAttribute("aria-live", "polite");
      r.setAttribute("aria-atomic", "true");
      document.body.appendChild(r);
    }
    return r;
  }

  /** Show a transient toast. type: "default" | "success" | "error". */
  function toast(message, type, ms) {
    var region = ensureRegion();
    var el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    if (type) el.dataset.type = type;
    el.textContent = message;
    region.appendChild(el);
    var timeout = typeof ms === "number" ? ms : 2400;
    setTimeout(function () {
      el.style.transition = "opacity .2s, transform .2s";
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      setTimeout(function () { el.remove(); }, 220);
    }, timeout);
    return el;
  }

  /** Copy text to the clipboard with a consistent toast. Returns a Promise<boolean>. */
  function copyText(text, okMessage) {
    var done = function () { toast(okMessage || "Copied", "success"); return true; };
    var fail = function () { toast("Couldn't copy", "error"); return false; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(done).catch(function () {
        return legacyCopy(text) ? done() : fail();
      });
    }
    return Promise.resolve(legacyCopy(text) ? done() : fail());
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "absolute"; ta.style.left = "-9999px";
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  window.THSort = { toast: toast, copyText: copyText };
})();
