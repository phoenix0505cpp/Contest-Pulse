(() => {
  const TS_DEFAULTS = {
    tsTheme: "off",
    tsGlassAlpha: 0.78,
    tsEpisodeCard: false,
    tsEpisodeLang: "en",
    tsSoundEffects: false,
    tsFocusMode: false
  };

  let current = { ...TS_DEFAULTS };
  let customWallpaper = "";

  function applyThemeStudio() {
    document.documentElement.dataset.tsTheme = current.tsTheme || "off";
    document.documentElement.dataset.tsFocus = current.tsFocusMode ? "true" : "false";
    document.documentElement.style.setProperty("--ts-glass-alpha", String(current.tsGlassAlpha ?? 0.78));

    if (!document.body) return;
    let layer = document.querySelector("#ts-wallpaper-layer");
    if (current.tsTheme === "off" || current.tsFocusMode) {
      if (layer) layer.style.backgroundImage = "";
      return;
    }

    if (!layer) {
      layer = document.createElement("div");
      layer.id = "ts-wallpaper-layer";
      layer.setAttribute("aria-hidden", "true");
      document.body.prepend(layer);
    }

    if (customWallpaper) {
      layer.style.backgroundImage = `url("${customWallpaper}")`;
    } else {
      layer.style.backgroundImage = "";
    }
  }

  function showEpisodeCardIfProblem() {
    if (!current.tsEpisodeCard || current.tsTheme === "off" || current.tsFocusMode) return;
    const isProblem = /\/problem|\/problems\//.test(location.pathname);
    if (!isProblem || document.querySelector("#ts-episode-card")) return;

    const rawTitle = document.querySelector(".problem-statement .title, [data-cy='question-title'], h4")?.textContent?.trim()
      || document.title.split("-")[0].trim();
    if (!rawTitle) return;

    const card = document.createElement("div");
    card.id = "ts-episode-card";
    const eyebrow = current.tsEpisodeLang === "jp" ? "第1話 · PROBLEM ARC" : "EPISODE · CHALLENGE ARC";
    card.innerHTML = `<small>${eyebrow}</small><strong>${escapeHtml(rawTitle)}</strong>`;
    card.title = "Click to dismiss";
    card.addEventListener("click", () => card.remove());
    document.body.append(card);
    setTimeout(() => card.remove(), 3800);
  }

  function playVerdictTone(accepted) {
    if (!current.tsSoundEffects || current.tsFocusMode) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = accepted ? "sine" : "triangle";
      osc.frequency.setValueAtTime(accepted ? 587.33 : 220, ctx.currentTime);
      if (accepted) osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.29);
    } catch {
      // Ignore autoplay restrictions
    }
  }

  function watchVerdicts() {
    let lastVerdictText = "";
    const observer = new MutationObserver(() => {
      if (!current.tsSoundEffects || current.tsFocusMode) return;
      const verdictNode = document.querySelector(".verdict-accepted, .verdict-rejected, [data-e2e-locator='submission-result']");
      if (!verdictNode) return;
      const txt = verdictNode.textContent?.trim() || "";
      if (!txt || txt === lastVerdictText) return;
      lastVerdictText = txt;
      if (/Accepted/i.test(txt)) playVerdictTone(true);
      else if (/Wrong|Time limit|Runtime|Error/i.test(txt)) playVerdictTone(false);
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  // Focus Mode shortcut: Ctrl + Shift + .
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.key === ".") {
      current.tsFocusMode = !current.tsFocusMode;
      applyThemeStudio();
      chrome.storage.sync.set({ tsFocusMode: current.tsFocusMode }).catch(() => {});
    }
  });

  chrome.storage.sync.get(TS_DEFAULTS, (items) => {
    current = { ...TS_DEFAULTS, ...items };
    chrome.storage.local.get({ tsCustomWallpaper: "" }, ({ tsCustomWallpaper }) => {
      customWallpaper = tsCustomWallpaper || "";
      applyThemeStudio();
      showEpisodeCardIfProblem();
      watchVerdicts();
    });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync") {
      let updated = false;
      for (const key of Object.keys(TS_DEFAULTS)) {
        if (key in changes) {
          current[key] = changes[key].newValue;
          updated = true;
        }
      }
      if (updated) applyThemeStudio();
    } else if (area === "local" && changes.tsCustomWallpaper) {
      customWallpaper = changes.tsCustomWallpaper.newValue || "";
      applyThemeStudio();
    }
  });

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
