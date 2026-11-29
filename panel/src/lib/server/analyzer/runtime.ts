// The small script Switchboard adds to a website. It reads the flags for one
// Flagsmith environment and hides every element marked data-flag="name" whose
// flag is OFF, using CSS (so it works with any framework, even after re-renders).
// It also reports which flags visitors were shown, so Switchboard has live usage.
// No dependencies, no build step, about 2 KB.

export const RUNTIME_FILE = "switchboard-flags.js";

export const RUNTIME_JS = `/*! Switchboard feature flags runtime. Hides elements marked data-flag="name"
    when that flag is OFF in Flagsmith. Add once:
    <script src="/switchboard-flags.js" data-switchboard-env="ENV_KEY"
            data-switchboard-api="https://your-flagsmith/api/v1/" async></script> */
(function () {
  var el = document.querySelector("script[data-switchboard-env]");
  if (!el) return;
  var env = el.getAttribute("data-switchboard-env");
  var api = (el.getAttribute("data-switchboard-api") || "https://edge.api.flagsmith.com/api/v1/").replace(/\\/?$/, "/");
  var refresh = Number(el.getAttribute("data-switchboard-refresh")) || 5000;
  var store = "switchboard-flags:" + env;
  var style = document.createElement("style");
  style.setAttribute("data-switchboard", "");
  document.head.appendChild(style);

  var who = "anonymous";
  try {
    who = localStorage.getItem("switchboard-visitor") || "visitor-" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem("switchboard-visitor", who);
  } catch (e) {}

  var flags = {};
  try { flags = JSON.parse(localStorage.getItem(store) || "{}"); } catch (e) {}

  function apply() {
    var css = "";
    for (var name in flags) {
      if (flags[name] === false) css += '[data-flag="' + name.replace(/["\\\\]/g, "") + '"]{display:none!important}\\n';
    }
    style.textContent = css;
  }
  apply(); // last known state, before Flagsmith answers

  var pending = {};
  var lastPath = null;
  function countShown() {
    var onPage = {};
    var nodes = document.querySelectorAll("[data-flag]");
    for (var i = 0; i < nodes.length; i++) onPage[nodes[i].getAttribute("data-flag")] = true;
    for (var name in onPage) {
      if (!(name in flags)) continue;
      var key = name + "|" + flags[name];
      pending[key] = (pending[key] || 0) + 1;
    }
  }

  function load() {
    return fetch(api + "identities/?identifier=" + encodeURIComponent(who), { headers: { "X-Environment-Key": env } })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (data) {
        var next = {};
        (data.flags || []).forEach(function (f) { next[f.feature.name] = !!f.enabled; });
        flags = next;
        try { localStorage.setItem(store, JSON.stringify(flags)); } catch (e) {}
        apply();
        if (location.pathname !== lastPath) {
          lastPath = location.pathname;
          setTimeout(countShown, 800);
        }
      })
      .catch(function () { /* Flagsmith unreachable: keep the last known state */ });
  }

  function flush() {
    var evaluations = Object.keys(pending).map(function (key) {
      var parts = key.split("|");
      return { feature_name: parts[0], identity_identifier: who, enabled_when_evaluated: parts[1] === "true", count: pending[key] };
    });
    if (!evaluations.length) return;
    pending = {};
    fetch(api.replace(/\\/v1\\/$/, "/v2/") + "analytics/flags/", {
      method: "POST",
      keepalive: true,
      headers: { "X-Environment-Key": env, "Content-Type": "application/json" },
      body: JSON.stringify({ evaluations: evaluations }),
    }).catch(function () {});
  }

  load();
  setInterval(load, refresh);
  setInterval(flush, 10000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });
})();
`;
