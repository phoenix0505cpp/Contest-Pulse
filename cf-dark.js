(() => {
  let lastDarkTheme = "dark";

  function applyThemeState(theme, animationsEnabled) {
    const resolved = CFInfinitySettings.THEME_META[theme] ? theme : "dark";
    const isDark = CFInfinitySettings.THEME_META[resolved].isDark;
    if (isDark) lastDarkTheme = resolved;

    document.documentElement.dataset.cfTheme = resolved;
    document.documentElement.dataset.cfDark = isDark ? "true" : "false";
    document.documentElement.dataset.cfAnimations = animationsEnabled ? "true" : "false";

    const btn = document.querySelector("#cf-inf-dark-toggle");
    if (btn) {
      btn.textContent = isDark ? "☀" : "☾";
      btn.title = isDark ? "Switch Codeforces to light mode" : `Switch Codeforces to ${CFInfinitySettings.THEME_META[lastDarkTheme].label}`;
      btn.setAttribute("aria-pressed", String(isDark));
    }

    syncAmbientLayer(resolved, animationsEnabled);
  }

  function syncAmbientLayer(theme, animationsEnabled) {
    if (!document.body) return;
    const meta = CFInfinitySettings.THEME_META[theme];
    const effect = meta?.effect || "none";
    let layer = document.querySelector("#cf-inf-ambient-layer");

    if (!animationsEnabled || effect === "none") {
      if (layer) layer.innerHTML = "";
      return;
    }
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "cf-inf-ambient-layer";
      layer.setAttribute("aria-hidden", "true");
      document.body.prepend(layer);
    }

    if (layer.dataset.renderedTheme === theme) return;
    layer.dataset.renderedTheme = theme;
    layer.innerHTML = "";

    if (theme === "cozy-glass") {
      const backdrop = document.createElement("div");
      backdrop.className = "cf-inf-cozy-backdrop";
      layer.append(backdrop);
    }

    if (effect === "snow") {
      spawnParticles(layer, "cf-inf-snow", 18, (el, i) => {
        el.style.left = `${(i * 13.7) % 100}%`;
        el.style.animationDuration = `${11 + (i % 6) * 2.5}s`;
        el.style.animationDelay = `${-(i * 1.4)}s`;
      });
    } else if (effect === "petals" || effect === "leaves") {
      spawnParticles(layer, "cf-inf-petal", 14, (el, i) => {
        el.style.left = `${(i * 7.3) % 100}%`;
        el.style.animationDuration = `${12 + (i % 6) * 2.5}s`;
        el.style.animationDelay = `${-(i * 1.9)}s`;
        if (effect === "leaves") el.style.background = "rgba(245, 158, 11, 0.28)";
        else if (theme === "celestial-lotus") el.style.background = "rgba(251, 191, 36, 0.24)";
      });
    } else if (effect === "stars") {
      spawnParticles(layer, "cf-inf-star", 28, (el, i) => {
        el.style.left = `${(i * 19.7) % 100}%`;
        el.style.top = `${(i * 29.3) % 100}%`;
        el.style.animationDuration = `${4 + (i % 5) * 1.4}s`;
        el.style.animationDelay = `${-(i * 0.7)}s`;
      });
    } else if (effect === "fireflies" || effect === "embers") {
      spawnParticles(layer, "cf-inf-orb", 16, (el, i) => {
        el.style.left = `${(i * 17.3) % 95}%`;
        el.style.top = `${(i * 23.1) % 92}%`;
        el.style.animationDuration = `${7 + (i % 5) * 1.8}s`;
        el.style.animationDelay = `${-(i * 1.1)}s`;
      });
    } else if (effect === "bubbles") {
      spawnParticles(layer, "cf-inf-bubble", 16, (el, i) => {
        el.style.left = `${(i * 11.9) % 96}%`;
        el.style.animationDuration = `${10 + (i % 5) * 2.2}s`;
        el.style.animationDelay = `${-(i * 1.5)}s`;
      });
    } else if (effect === "aurora") {
      const glow = document.createElement("div");
      glow.className = "cf-inf-aurora-glow";
      layer.append(glow);
    } else if (effect === "pulse") {
      const glow = document.createElement("div");
      glow.className = "cf-inf-neon-glow";
      layer.append(glow);
    }
  }

  function spawnParticles(layer, cls, count, configure) {
    for (let i = 0; i < count; i++) {
      const el = document.createElement("span");
      el.className = cls;
      configure(el, i);
      layer.append(el);
    }
  }

  CFInfinitySettings.getSettings().then((settings) => {
    applyThemeState(settings.cfTheme, settings.cfThemeAnimations);
  });

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      if (changes.cfTheme || changes.cfDarkMode || changes.cfThemeAnimations) {
        CFInfinitySettings.getSettings().then((settings) => {
          applyThemeState(settings.cfTheme, settings.cfThemeAnimations);
        });
      }
    });
  }

  function onDomReady() {
    const currentTheme = document.documentElement.dataset.cfTheme || "dark";
    const animations = document.documentElement.dataset.cfAnimations !== "false";
    syncAmbientLayer(currentTheme, animations);

    if (document.querySelector("#cf-inf-dark-toggle")) return;
    const langChooser = document.querySelector("#header .lang-chooser");
    if (!langChooser) return;

    const btn = document.createElement("button");
    btn.id = "cf-inf-dark-toggle";
    btn.type = "button";
    btn.className = "cf-inf-theme-btn";
    const isDark = document.documentElement.dataset.cfDark === "true";
    btn.textContent = isDark ? "☀" : "☾";
    btn.title = isDark ? "Switch Codeforces to light mode" : "Switch Codeforces to dark mode";
    btn.setAttribute("aria-pressed", String(isDark));
    btn.addEventListener("click", async () => {
      const currentlyDark = document.documentElement.dataset.cfDark === "true";
      const nextTheme = currentlyDark ? "light" : lastDarkTheme;
      const anim = document.documentElement.dataset.cfAnimations !== "false";
      applyThemeState(nextTheme, anim);
      await CFInfinitySettings.saveSettings({ cfTheme: nextTheme });
    });

    langChooser.prepend(btn);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onDomReady, { once: true });
  } else {
    onDomReady();
  }
})();
