var CFInfinitySettings = (() => {
  const DEFAULTS = {
    cfDarkMode: true,
    cfTheme: "dark", // "light" | "dark" | "sakura-dusk" | "midnight-ninja" | "neon-tokyo"
    cfThemeAnimations: true,
    cfLiveRatingGraph: false,
    cfAutoRefreshLiveGraph: true,
    cfPerfColumn: false,
    cfDeltaColumn: false,
    cfRankUpColumn: false,
    cfHackStandings: false,
    cfOrgCountryStandings: false,
    cfHideListTag: false,
    cfProfileCharts: false,
    cfCompareUsers: false,
    cfSolveStreak: false,
    cfFriendsOnline: true,
    cfProgressBox: true,
    cfProblemTimer: false,
    cfAutoStartTimer: false,
    cfHideTagsDifficulty: true,
    cfProblemRatings: true,
    cfFriendsSubmissions: true,
    cfProblemsetFilters: true,
    cfSharingan: false,
    cfSharinganUnsolvedOnly: false,
    cfFriendsOnProblemset: true,
    cfCodeEditor: true,
    cfFocusMode: true,
    cfSendToEditor: true,
    cfFriends: [],
    cfRivals: [],
    cfCompareHandles: [],
    cfSharinganHandle: "",
    cfEditorDock: "bottom",
    extensionTheme: "dark",
    extensionLogo: "emerald-shield"
  };

  const LOGO_META = {
    "emerald-shield": {
      label: "Emerald Shield (Default)",
      category: "Classic",
      paths: `<path d="M20 3 34 9v10c0 8-5.8 14.4-14 18C11.8 33.4 6 27 6 19V9l14-6Z"/><path d="m11 13 9-4 9 4-2 14-7 5-7-5-2-14Z"/><path d="m12 18 8-3 8 3M16 21h8M18 26h4"/>`
    },
    "arc-core": {
      label: "Arc Core (Tech Hero)",
      category: "Hero-Inspired",
      paths: `<circle cx="20" cy="20" r="15"/><polygon points="20,9 30,27 10,27"/><circle cx="20" cy="21" r="4"/>`
    },
    "panther-crest": {
      label: "Panther Crest (Vibranium)",
      category: "Hero-Inspired",
      paths: `<path d="M9 8l5 5h12l5-5 1 13-12 15L8 21 9 8Z"/><path d="M13 19l4 2m6-2l-4 2M15 27h10"/>`
    },
    "storm-hammer": {
      label: "Storm Hammer (Asgard)",
      category: "Hero-Inspired",
      paths: `<rect x="8" y="8" width="24" height="12" rx="2"/><path d="M20 20v15M16 35h8M12 12h16"/>`
    },
    "mystic-sigil": {
      label: "Mystic Sigil (Crimson)",
      category: "Hero-Inspired",
      paths: `<circle cx="20" cy="20" r="15"/><rect x="11" y="11" width="18" height="18" transform="rotate(45 20 20)"/><circle cx="20" cy="20" r="5"/>`
    },
    "mystic-eye": {
      label: "Mystic Eye (Sharingan)",
      category: "Anime-Inspired",
      paths: `<circle cx="20" cy="20" r="15"/><circle cx="20" cy="20" r="9"/><circle cx="20" cy="20" r="3"/><circle cx="20" cy="11" r="2"/><circle cx="12" cy="24" r="2"/><circle cx="28" cy="24" r="2"/>`
    },
    "kitsune-mask": {
      label: "Kitsune Mask (Fox Spirit)",
      category: "Anime-Inspired",
      paths: `<path d="M8 7l6 8h12l6-8-2 15-10 13L10 22 8 7Z"/><path d="M13 19l4 2m6-2l-4 2M20 26v5"/>`
    },
    "sakura-crest": {
      label: "Sakura Blossom (Anime)",
      category: "Anime-Inspired",
      paths: `<circle cx="20" cy="20" r="3"/><path d="M20 5c4 4 4 9 0 12-4-3-4-8 0-12ZM35 20c-4 4-9 4-12 0 3-4 8-4 12 0ZM20 35c-4-4-4-9 0-12 4 3 4 8 0 12ZM5 20c4-4 9-4 12 0-3 4-8 4-12 0Z"/>`
    },
    "shinobi-kunai": {
      label: "Shinobi Kunai (Ninja)",
      category: "Anime-Inspired",
      paths: `<path d="M20 4l7 14-7 7-7-7 7-14Z"/><path d="M20 25v6"/><circle cx="20" cy="34" r="3"/>`
    }
  };

  const THEME_META = {
    light: { label: "Light", category: "Classic", isDark: false, effect: "none", previewBg: "#f8fafc", previewFg: "#0f172a", previewBorder: "#cbd5e1", description: "Classic Codeforces light appearance" },
    dark: { label: "Dark", category: "Classic", isDark: true, effect: "none", previewBg: "#0d1117", previewFg: "#e2e8f0", previewBorder: "#253244", description: "Calm slate dark mode" },
    "cozy-glass": { label: "Cozy Glass", category: "Classic", isDark: true, effect: "snow", previewBg: "linear-gradient(135deg, #101526, #1b2234)", previewFg: "#f1f5f9", previewBorder: "#fbbf24", description: "Frosted dark glass over a warm twilight backdrop" },

    "sakura-dusk": { label: "Sakura Dusk", category: "Anime", isDark: true, effect: "petals", previewBg: "linear-gradient(135deg, #16101a, #2c162d)", previewFg: "#f3e8f5", previewBorder: "#f472b6", description: "Twilight plum with gently drifting petals" },
    "midnight-ninja": { label: "Midnight Ninja", category: "Anime", isDark: true, effect: "stars", previewBg: "linear-gradient(135deg, #090e18, #16223b)", previewFg: "#e2e8f0", previewBorder: "#38bdf8", description: "Deep indigo night with starry shimmer" },
    "neon-tokyo": { label: "Neon Tokyo", category: "Anime", isDark: true, effect: "pulse", previewBg: "linear-gradient(135deg, #0b0a14, #20123a)", previewFg: "#ede9fe", previewBorder: "#e879f9", description: "Cyber midnight with soft neon pulse" },
    "astral-spirit": { label: "Astral Spirit", category: "Anime", isDark: true, effect: "fireflies", previewBg: "linear-gradient(135deg, #0d1321, #1d1b38)", previewFg: "#e0e7ff", previewBorder: "#a78bfa", description: "Mystic shrine dusk with drifting spirit orbs" },
    "crimson-eclipse": { label: "Crimson Eclipse", category: "Anime", isDark: true, effect: "embers", previewBg: "linear-gradient(135deg, #12090c, #2b1016)", previewFg: "#fee2e2", previewBorder: "#f87171", description: "Obsidian night with glowing crimson embers" },

    "arc-reactor": { label: "Arc Reactor", category: "Hero & Cosmic", isDark: true, effect: "pulse", previewBg: "linear-gradient(135deg, #08121c, #0f2537)", previewFg: "#e0f2fe", previewBorder: "#22d3ee", description: "Precision tech slate with cyan arc-energy glow" },
    "vibranium-night": { label: "Vibranium Night", category: "Hero & Cosmic", isDark: true, effect: "fireflies", previewBg: "linear-gradient(135deg, #0e0a1a, #21133b)", previewFg: "#f3e8ff", previewBorder: "#c084fc", description: "Kinetic obsidian with violet vibranium shimmer" },
    "bifrost-cosmos": { label: "Bifrost Cosmos", category: "Hero & Cosmic", isDark: true, effect: "stars", previewBg: "linear-gradient(135deg, #090d1f, #1b1738)", previewFg: "#f8fafc", previewBorder: "#fbbf24", description: "Deep cosmic expanse with golden starlight" },
    "scarlet-nexus": { label: "Scarlet Nexus", category: "Hero & Cosmic", isDark: true, effect: "embers", previewBg: "linear-gradient(135deg, #150910, #311020)", previewFg: "#ffe4e6", previewBorder: "#fb7185", description: "Velvet shadow with soft chaos-ruby embers" },

    "aurora-forest": { label: "Aurora Forest", category: "Nature", isDark: true, effect: "aurora", previewBg: "linear-gradient(135deg, #071412, #0f2a24)", previewFg: "#ecfdf5", previewBorder: "#34d399", description: "Evergreen night under emerald northern lights" },
    "ocean-abyss": { label: "Ocean Abyss", category: "Nature", isDark: true, effect: "bubbles", previewBg: "linear-gradient(135deg, #06131d, #0c2638)", previewFg: "#e0f2fe", previewBorder: "#38bdf8", description: "Deep ocean trench with rising bioluminescence" },
    "autumn-amber": { label: "Autumn Amber", category: "Nature", isDark: true, effect: "leaves", previewBg: "linear-gradient(135deg, #17100b, #2b1b10)", previewFg: "#fef3c7", previewBorder: "#f59e0b", description: "Warm cedar night with drifting golden leaves" },
    "glacier-frost": { label: "Glacier Frost", category: "Nature", isDark: true, effect: "snow", previewBg: "linear-gradient(135deg, #0b131e, #162436)", previewFg: "#f0f9ff", previewBorder: "#7dd3fc", description: "Arctic twilight with gentle falling frost" },

    "olympus-gold": { label: "Olympus Gold", category: "Divine & Mythic", isDark: true, effect: "embers", previewBg: "linear-gradient(135deg, #14110b, #292011)", previewFg: "#fef9c3", previewBorder: "#facc15", description: "Royal marble dark with warm golden sun-embers" },
    "kailash-serenity": { label: "Kailash Serenity", category: "Divine & Mythic", isDark: true, effect: "snow", previewBg: "linear-gradient(135deg, #0b1020, #17203a)", previewFg: "#e2e8f0", previewBorder: "#93c5fd", description: "Sacred Himalayan night with calm moonlit mist" },
    "celestial-lotus": { label: "Celestial Lotus", category: "Divine & Mythic", isDark: true, effect: "petals", previewBg: "linear-gradient(135deg, #170e18, #2b1728)", previewFg: "#fdf2f8", previewBorder: "#fbbf24", description: "Sacred lotus twilight with golden-rose petals" },
    "valhalla-storm": { label: "Valhalla Storm", category: "Divine & Mythic", isDark: true, effect: "stars", previewBg: "linear-gradient(135deg, #0a0f18, #162030)", previewFg: "#f1f5f9", previewBorder: "#60a5fa", description: "Nordic storm sky with silver starlight" }
  };

  function normalizeHandle(handle) {
    return typeof handle === "string" ? handle.trim() : "";
  }

  function parseHandleList(input) {
    if (Array.isArray(input)) {
      return [...new Set(input.map(normalizeHandle).filter(Boolean))];
    }
    if (typeof input !== "string") return [];
    return [...new Set(
      input
        .split(/[\s,;]+/)
        .map(normalizeHandle)
        .filter(Boolean)
    )];
  }

  function resolveTheme(settings) {
    if (settings.cfTheme && THEME_META[settings.cfTheme]) {
      return settings.cfTheme;
    }
    return settings.cfDarkMode === false ? "light" : "dark";
  }

  function getSettings() {
    return new Promise((resolve) => {
      if (typeof chrome === "undefined" || !chrome.storage?.sync) {
        resolve({ ...DEFAULTS });
        return;
      }
      chrome.storage.sync.get(DEFAULTS, (items) => {
        const merged = { ...DEFAULTS, ...items };
        merged.cfTheme = resolveTheme(merged);
        merged.cfDarkMode = THEME_META[merged.cfTheme]?.isDark ?? true;
        resolve(merged);
      });
    });
  }

  function saveSettings(partial) {
    const next = { ...partial };
    if (typeof next.cfTheme === "string" && THEME_META[next.cfTheme]) {
      next.cfDarkMode = THEME_META[next.cfTheme].isDark;
    } else if (typeof next.cfDarkMode === "boolean" && !("cfTheme" in next)) {
      next.cfTheme = next.cfDarkMode ? "dark" : "light";
    }
    return new Promise((resolve, reject) => {
      if (typeof chrome === "undefined" || !chrome.storage?.sync) {
        resolve();
        return;
      }
      chrome.storage.sync.set(next, () => {
        if (chrome.runtime?.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve();
        }
      });
    });
  }

  async function resetSettings() {
    await saveSettings({ ...DEFAULTS });
    return { ...DEFAULTS };
  }

  async function exportSettingsJson() {
    const current = await getSettings();
    return JSON.stringify(
      {
        schema: "contest-pulse-cf-settings-v1",
        exportedAt: new Date().toISOString(),
        settings: current
      },
      null,
      2
    );
  }

  async function importSettingsJson(rawJson) {
    const parsed = JSON.parse(rawJson);
    const source = parsed && typeof parsed === "object" && parsed.settings ? parsed.settings : parsed;
    if (!source || typeof source !== "object") {
      throw new Error("Invalid settings JSON format.");
    }
    const sanitized = {};
    for (const key of Object.keys(DEFAULTS)) {
      if (!(key in source)) continue;
      if (typeof DEFAULTS[key] === "boolean") {
        sanitized[key] = Boolean(source[key]);
      } else if (Array.isArray(DEFAULTS[key])) {
        sanitized[key] = parseHandleList(source[key]);
      } else if (typeof DEFAULTS[key] === "string") {
        sanitized[key] = String(source[key]);
      }
    }
    if (sanitized.cfTheme && !THEME_META[sanitized.cfTheme]) {
      sanitized.cfTheme = "dark";
    }
    await saveSettings(sanitized);
    return getSettings();
  }

  /**
   * Fetches a Codeforces API endpoint with local cache, TTL, and readable error messages.
   */
  async function fetchCfApiWithCache(cacheKey, url, ttlMs = 5 * 60 * 1000, forceRefresh = false) {
    const storageAvailable = typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
    if (!forceRefresh && storageAvailable && cacheKey) {
      try {
        const stored = await chrome.storage.local.get(cacheKey);
        const entry = stored[cacheKey];
        if (entry && typeof entry.savedAt === "number" && Date.now() - entry.savedAt < ttlMs) {
          return { data: entry.data, fetchedAt: entry.savedAt, fromCache: true };
        }
      } catch {
        // Ignore cache read error
      }
    }

    let response;
    try {
      response = await fetch(url);
    } catch {
      throw new Error("Network error reaching Codeforces. Check your connection and retry.");
    }

    if (response.status === 429 || response.status === 503) {
      throw new Error("Codeforces API rate limit or temporary overload (HTTP " + response.status + "). Please wait a few seconds and retry.");
    }
    if (!response.ok) {
      throw new Error("Codeforces API returned HTTP " + response.status + ".");
    }

    const payload = await response.json();
    if (!payload || payload.status !== "OK") {
      const comment = payload?.comment || "Unknown Codeforces API error";
      if (/limit exceeded/i.test(comment)) {
        throw new Error("Codeforces API rate limit exceeded. Wait a few seconds and retry.");
      }
      throw new Error(comment);
    }

    const now = Date.now();
    if (storageAvailable && cacheKey) {
      try {
        await chrome.storage.local.set({ [cacheKey]: { savedAt: now, data: payload.result } });
      } catch {
        // Ignore quota errors
      }
    }
    return { data: payload.result, fetchedAt: now, fromCache: false };
  }

  function formatRelativeTime(timestampMs) {
    if (!Number.isFinite(timestampMs)) return "Never";
    const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
    if (diffSec < 10) return "just now";
    if (diffSec < 60) return `${diffSec}s ago`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m ago`;
    return `${Math.floor(mins / 60)}h ago`;
  }

  return {
    DEFAULTS,
    THEME_META,
    LOGO_META,
    normalizeHandle,
    parseHandleList,
    resolveTheme,
    getSettings,
    saveSettings,
    resetSettings,
    exportSettingsJson,
    importSettingsJson,
    fetchCfApiWithCache,
    formatRelativeTime
  };
})();

if (typeof module !== "undefined") {
  module.exports = CFInfinitySettings;
}
