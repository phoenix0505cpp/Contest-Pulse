const API_BASE = "https://codeforces.com/api";
const SVG_NS = "http://www.w3.org/2000/svg";
const PROBLEM_ANALYTICS_CACHE_KEY = "lastCodeforcesProblemAnalytics";
const PROBLEM_ANALYTICS_CACHE_TTL_MS = 15 * 60 * 1000;
const handleInput = document.querySelector("#handle");
const statusMessage = document.querySelector("#status");
const profileEmpty = document.querySelector("#profile-empty");
const profileSummary = document.querySelector("#profile-summary");
const overviewContestList = document.querySelector("#overview-contests");
const contestList = document.querySelector("#contest-list");
const contestStatus = document.querySelector("#contest-status");
const overviewContestStatus = document.querySelector("#overview-contest-status");
const notificationToggle = document.querySelector("#contest-notifications");
const autoOpenToggle = document.querySelector("#auto-open-contests");
const reminderSelect = document.querySelector("#reminder-minutes");
const themeSelect = document.querySelector("#theme-select");

let profileData = null;
let profileHistory = [];
let profileRequest = 0;
let problemAnalytics = null;
let problemAnalyticsRequest = 0;
let allContests = [];
let favoriteContests = {};
let selectedPlatform = "all";
let goalRatings = {};
let currentTheme = "dark";

document.querySelector("#handle-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const handle = handleInput.value.trim();
  if (!handle) return;

  try {
    await chrome.storage.sync.set({ codeforcesHandle: handle });
    await loadProfile(handle);
  } catch (error) {
    setStatus(`Could not save profile: ${error.message}`, true);
  }
});

document.querySelector("#refresh").addEventListener("click", async () => {
  const handle = handleInput.value.trim();
  await Promise.all([
    loadContests(),
    handle ? loadProfile(handle, true) : Promise.resolve()
  ]);
});

document.querySelectorAll("[data-view-target]").forEach((control) => {
  control.addEventListener("click", () => showView(control.dataset.viewTarget));
});

document.querySelector("[data-view-link]").addEventListener("click", (event) => {
  event.preventDefault();
  showView("overview");
});

document.querySelector("#platform-filters").addEventListener("click", (event) => {
  const button = event.target.closest("[data-platform]");
  if (!button) return;
  selectedPlatform = button.dataset.platform;
  document.querySelectorAll("[data-platform]").forEach((filter) => {
    const active = filter === button;
    filter.classList.toggle("active", active);
    filter.setAttribute("aria-pressed", String(active));
  });
  renderContestLists();
});

document.querySelector("#activity-heatmap").addEventListener("click", (event) => {
  const day = event.target.closest("[data-day]");
  if (day && problemAnalytics) renderActivityDay(day.dataset.day);
});

document.querySelectorAll("#contest-list, #overview-contests").forEach((list) => {
  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-favorite-key]");
    if (!button) return;
    const key = button.dataset.favoriteKey;
    const previousFavorites = favoriteContests;
    const nextFavorites = { ...favoriteContests };
    if (nextFavorites[key]) {
      delete nextFavorites[key];
    } else {
      const contest = allContests.find((item) => contestKey(item) === key);
      if (contest) nextFavorites[key] = contest;
    }

    try {
      await chrome.storage.local.set({ favoriteContests: nextFavorites });
      favoriteContests = nextFavorites;
      renderContestLists();
    } catch (error) {
      favoriteContests = previousFavorites;
      setContestStatus(`Could not save favorite: ${error.message}`, true);
    }
  });
});

notificationToggle.addEventListener("change", () => {
  savePreference(notificationToggle, "contestNotifications", notificationToggle.checked);
});
autoOpenToggle.addEventListener("change", () => {
  savePreference(autoOpenToggle, "autoOpenAtStart", autoOpenToggle.checked);
});
reminderSelect.addEventListener("change", () => {
  savePreference(reminderSelect, "reminderMinutesBefore", Number(reminderSelect.value));
});
themeSelect.addEventListener("change", () => saveTheme(themeSelect.value));
document.querySelector("#theme-toggle").addEventListener("click", () => {
  saveTheme(currentTheme === "dark" ? "light" : "dark");
});

document.querySelector("#goal-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!profileData) {
    setGoalStatus("Track a Codeforces profile before setting a rating goal.", true);
    return;
  }

  const targetRating = Number(document.querySelector("#goal-rating").value);
  if (
    !Number.isFinite(profileData.currentRating) ||
    !Number.isInteger(targetRating) ||
    targetRating <= profileData.currentRating
  ) {
    if (!Number.isFinite(profileData.currentRating)) {
      setGoalStatus("This profile has no rated contests yet; a rating goal needs a current rating.", true);
      return;
    }
    setGoalStatus("Choose a whole-number target above your current rating.", true);
    return;
  }

  const handleKey = profileData.handle.toLowerCase();
  goalRatings[handleKey] = {
    targetRating,
    startingRating: profileData.currentRating,
    createdAt: Date.now()
  };
  try {
    await chrome.storage.sync.set({ goalRatings });
    renderGoal();
    setGoalStatus(`Goal set: reach ${targetRating}.`);
  } catch (error) {
    setGoalStatus(`Could not save goal: ${error.message}`, true);
  }
});

document.querySelector("#clear-goal").addEventListener("click", async () => {
  if (!profileData) return;
  delete goalRatings[profileData.handle.toLowerCase()];
  try {
    await chrome.storage.sync.set({ goalRatings });
    renderGoal();
    setGoalStatus("Rating goal removed.");
  } catch (error) {
    setGoalStatus(`Could not remove goal: ${error.message}`, true);
  }
});

initialize();
window.setInterval(updateCountdowns, 60_000);

async function initialize() {
  if (!hasExtensionApis()) {
    showInstallGuide();
    return;
  }

  try {
    const settings = await chrome.storage.sync.get({
      codeforcesHandle: "",
      contestNotifications: true,
      autoOpenAtStart: true,
      reminderMinutesBefore: 10,
      interfaceTheme: "dark",
      goalRatings: {}
    });
    const localSettings = await chrome.storage.local.get({ favoriteContests: {} });

    handleInput.value = settings.codeforcesHandle;
    notificationToggle.checked = settings.contestNotifications;
    autoOpenToggle.checked = settings.autoOpenAtStart;
    reminderSelect.value = String(validReminderInterval(settings.reminderMinutesBefore) || 10);
    notificationToggle.dataset.savedValue = String(settings.contestNotifications);
    autoOpenToggle.dataset.savedValue = String(settings.autoOpenAtStart);
    reminderSelect.dataset.savedValue = reminderSelect.value;
    goalRatings = settings.goalRatings || {};
    favoriteContests = localSettings.favoriteContests || {};
    applyTheme(settings.interfaceTheme);

    await Promise.all([
      loadContests(),
      settings.codeforcesHandle ? loadProfile(settings.codeforcesHandle) : Promise.resolve()
    ]);
  } catch (error) {
    setStatus(`Could not load preferences: ${error.message}`, true);
    setContestStatus("Contest data is unavailable until extension storage is ready.", true);
  }
}

function hasExtensionApis() {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.sync && chrome.storage?.local);
}

function showInstallGuide() {
  setStatus("This file preview has no Chrome extension storage access.");
  const instruction = "Open chrome://extensions, choose Load unpacked, select this folder, then open Contest Pulse from the toolbar.";
  setContestStatus(instruction);
  overviewContestStatus.textContent = instruction;
  document.querySelector("#hero-system-state").textContent = "OPEN FROM THE CHROME EXTENSION TOOLBAR";
  [
    "#handle",
    "#handle-form button",
    "#refresh",
    "#theme-toggle",
    "#contest-notifications",
    "#auto-open-contests",
    "#reminder-minutes",
    "#theme-select",
    "#goal-rating",
    "#goal-form button",
    "#clear-goal"
  ].forEach((selector) => {
    const control = document.querySelector(selector);
    if (control) control.disabled = true;
  });
}

async function savePreference(control, key, value) {
  const previous = key === "reminderMinutesBefore"
    ? Number(control.dataset.savedValue)
    : control.dataset.savedValue === "true";
  try {
    await chrome.storage.sync.set({ [key]: value });
    control.dataset.savedValue = String(value);
    setContestStatus(preferenceMessage(key, value));
  } catch (error) {
    if (key === "reminderMinutesBefore") control.value = String(previous);
    else control.checked = previous;
    setContestStatus(`Could not save setting: ${error.message}`, true);
  }
}

function preferenceMessage(key, value) {
  if (key === "contestNotifications") return value ? "Contest reminders enabled." : "Contest reminders are off.";
  if (key === "autoOpenAtStart") return value ? "Automatic contest opening enabled." : "Automatic contest opening is off.";
  return `Reminders set for ${value} minutes before each contest.`;
}

const VALID_EXTENSION_THEMES = new Set([
  "dark", "light", "cozy-glass", "sakura-dusk", "midnight-ninja",
  "neon-tokyo", "crimson-eclipse", "arc-reactor", "vibranium-night",
  "aurora-forest", "olympus-gold"
]);

async function saveTheme(theme) {
  if (!VALID_EXTENSION_THEMES.has(theme)) return;
  const previousTheme = currentTheme;
  applyTheme(theme);
  try {
    await chrome.storage.sync.set({ interfaceTheme: theme });
  } catch (error) {
    applyTheme(previousTheme);
    setStatus(`Could not save theme: ${error.message}`, true);
  }
}

function applyTheme(theme) {
  currentTheme = VALID_EXTENSION_THEMES.has(theme) ? theme : "dark";
  document.body.dataset.theme = currentTheme;
  themeSelect.value = currentTheme;
  const label = currentTheme === "light" ? "Switch to dark theme" : "Switch to light theme";
  document.querySelector("#theme-toggle").setAttribute("aria-label", label);
  document.querySelector("#theme-toggle").title = label;
}

function showView(viewName) {
  const title = viewName.toUpperCase();
  document.querySelectorAll(".view").forEach((view) => {
    const active = view.id === `view-${viewName}`;
    view.classList.toggle("active", active);
    view.hidden = !active;
  });
  document.querySelectorAll(".nav-item").forEach((button) => {
    const active = button.dataset.viewTarget === viewName;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.querySelector("#page-title").textContent = title;
}

async function loadProfile(handle, forceAnalytics = false) {
  const requestId = ++profileRequest;
  if (profileData?.handle.toLowerCase() !== handle.toLowerCase()) {
    profileData = null;
    profileHistory = [];
    problemAnalytics = null;
    profileSummary.classList.add("hidden");
    profileEmpty.classList.remove("hidden");
    document.querySelector("#hero-system-state").textContent = "PROFILE LINKING · VERIFYING DATA";
    document.querySelector("#stat-contests").textContent = "—";
    document.querySelector("#stat-best-rank").textContent = "—";
    document.querySelector("#stat-rating-gain").textContent = "—";
    document.querySelector("#stat-goal").textContent = "NOT SET";
    document.querySelector("#rating-chart").classList.add("hidden");
    document.querySelector("#chart-empty").classList.remove("hidden");
    document.querySelector("#chart-empty").textContent = "Track a Codeforces handle to render its official rating history.";
    document.querySelector("#chart-range").textContent = "AWAITING PROFILE";
    document.querySelector("#history-list").replaceChildren(makeMessage("Track a profile to see rated contest results."));
    document.querySelector("#goal-form").classList.remove("hidden");
    document.querySelector("#goal-progress-wrap").classList.add("hidden");
    resetProblemAnalytics("Loading Codeforces submission history…");
  }
  setStatus(`Connecting to Codeforces for ${handle}…`);
  try {
    const [users, history] = await Promise.all([
      fetchApi(`user.info?handles=${encodeURIComponent(handle)}`),
      fetchApi(`user.rating?handle=${encodeURIComponent(handle)}`)
    ]);
    if (requestId !== profileRequest) return;
    const user = users[0];
    if (!user) throw new Error("No Codeforces profile found for that handle.");
    const ratedContests = Array.isArray(history) ? history : [];
    const lastRating = ratedContests.at(-1)?.newRating;
    const currentRating = Number.isFinite(lastRating)
      ? lastRating
      : Number.isFinite(user.rating) ? user.rating : null;

    profileData = {
      handle: user.handle,
      rank: user.rank || "unrated",
      currentRating,
      maxRating: Number.isFinite(user.maxRating) ? user.maxRating : null
    };
    profileHistory = ratedContests;
    renderProfile();
    handleInput.value = user.handle;
    await chrome.storage.sync.set({ codeforcesHandle: user.handle });
    setStatus(`Profile synchronized: ${user.handle}.`);
    document.querySelector("#hero-system-state").textContent = "PROFILE LINKED · LIVE DATA";
    await loadProblemAnalytics(user.handle, forceAnalytics, requestId);
  } catch (error) {
    if (requestId !== profileRequest) return;
    setStatus(error.message, true);
    document.querySelector("#hero-system-state").textContent = "PROFILE LINK FAILED";
  }
}

async function loadContests() {
  contestList.replaceChildren(makeMessage("Syncing contest calendars…"));
  overviewContestList.replaceChildren();
  setContestStatus("Checking public contest feeds…");
  overviewContestStatus.textContent = "Syncing public contest calendars…";

  try {
    const result = await ContestSources.fetchUpcomingContests();
    allContests = result.contests;
    for (const [key, favorite] of Object.entries(favoriteContests)) {
      if (!allContests.some((contest) => contestKey(contest) === key)) {
        favoriteContests[key] = favorite;
      }
    }
    renderContestLists();
    const platforms = new Set(allContests.map((contest) => contest.platform)).size;
    const feedStatus = result.errors.length
      ? `${result.errors.length} feed${result.errors.length === 1 ? "" : "s"} unavailable: ${result.errors.map((error) => error.split(":")[0]).join(", ")}.`
      : `${allContests.length} upcoming contests across ${platforms} platforms.`;
    setContestStatus(feedStatus, result.errors.length > 0);
    overviewContestStatus.textContent = result.errors.length
      ? `Calendar ready · ${result.errors.map((error) => error.split(":")[0]).join(", ")} feed unavailable`
      : `${allContests.length} upcoming · ${platforms} platforms`;
    overviewContestStatus.classList.toggle("error", result.errors.length > 0);
  } catch (error) {
    setContestStatus(`Could not load contests: ${error.message}`, true);
    overviewContestStatus.textContent = "Contest calendars unavailable.";
    overviewContestStatus.classList.add("error");
    contestList.replaceChildren(makeMessage("Could not load public contest calendars."));
  }
}

async function fetchApi(endpoint) {
  const response = await fetch(`${API_BASE}/${endpoint}`);
  if (!response.ok) throw new Error(`Codeforces returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload.status !== "OK") throw new Error(payload.comment || "Codeforces API request failed.");
  return payload.result;
}

function renderProfile() {
  profileEmpty.classList.add("hidden");
  profileSummary.classList.remove("hidden");
  document.querySelector("#profile-handle").textContent = profileData.handle;
  document.querySelector("#avatar").textContent = profileInitials(profileData.handle);
  document.querySelector("#rank").textContent = profileData.rank;
  animateNumber(document.querySelector("#current-rating"), profileData.currentRating);
  animateNumber(document.querySelector("#max-rating"), profileData.maxRating);

  const latest = profileHistory.at(-1);
  const latestChange = latest ? latest.newRating - latest.oldRating : null;
  const changeLabel = document.querySelector("#rating-change");
  changeLabel.className = "";
  if (Number.isFinite(latestChange)) {
    changeLabel.textContent = `${latestChange >= 0 ? "+" : ""}${latestChange} LAST CONTEST`;
    changeLabel.classList.add(latestChange > 0 ? "positive" : latestChange < 0 ? "negative" : "");
  } else {
    changeLabel.textContent = "NO RATED CONTESTS";
  }

  renderStatistics();
  renderRatingChart();
  renderHistory();
  renderGoal();
}

function renderStatistics() {
  document.querySelector("#stat-contests").textContent = profileHistory.length.toLocaleString("en-US");
  const bestRank = profileHistory.reduce((best, item) =>
    Number.isFinite(item.rank) ? Math.min(best, item.rank) : best, Number.POSITIVE_INFINITY);
  document.querySelector("#stat-best-rank").textContent = Number.isFinite(bestRank) ? `#${bestRank}` : "—";
  const firstRating = profileHistory[0]?.oldRating;
  const netGain = Number.isFinite(firstRating) && Number.isFinite(profileData.currentRating)
    ? profileData.currentRating - firstRating
    : null;
  const gainNode = document.querySelector("#stat-rating-gain");
  gainNode.textContent = netGain === null ? "—" : `${netGain >= 0 ? "+" : ""}${netGain}`;
  gainNode.classList.toggle("positive", netGain > 0);
  gainNode.classList.toggle("negative", netGain < 0);

  const goal = goalRatings[profileData.handle.toLowerCase()];
  document.querySelector("#stat-goal").textContent = goal ? String(goal.targetRating) : "NOT SET";
}

function renderRatingChart() {
  const svg = document.querySelector("#rating-chart");
  const empty = document.querySelector("#chart-empty");
  const entries = profileHistory.slice(-60);
  svg.replaceChildren();
  if (entries.length < 2) {
    svg.classList.add("hidden");
    empty.classList.remove("hidden");
    empty.textContent = entries.length
      ? "At least two rated contests are needed to draw a rating trend."
      : "This profile has no rated contests yet.";
    document.querySelector("#chart-range").textContent = "INSUFFICIENT HISTORY";
    return;
  }

  const width = 720;
  const height = 220;
  const plot = { left: 44, right: 12, top: 12, bottom: 28 };
  const values = entries.map((entry) => entry.newRating);
  const low = Math.floor(Math.min(...values) / 100) * 100;
  const high = Math.ceil(Math.max(...values) / 100) * 100;
  const range = Math.max(100, high - low);
  const points = values.map((value, index) => ({
    x: plot.left + index * (width - plot.left - plot.right) / (values.length - 1),
    y: plot.top + (high - value) * (height - plot.top - plot.bottom) / range,
    value,
    event: entries[index]
  }));
  const defs = svgElement("defs");
  const gradient = svgElement("linearGradient", { id: "rating-gradient", x1: "0", x2: "0", y1: "0", y2: "1" });
  gradient.append(
    svgElement("stop", { offset: "0%", "stop-color": "#55f2a5", "stop-opacity": ".35" }),
    svgElement("stop", { offset: "100%", "stop-color": "#55f2a5", "stop-opacity": "0" })
  );
  defs.append(gradient);
  svg.append(defs);

  for (let index = 0; index <= 3; index += 1) {
    const y = plot.top + index * (height - plot.top - plot.bottom) / 3;
    const rating = Math.round(high - index * range / 3);
    svg.append(
      svgElement("line", { x1: plot.left, x2: width - plot.right, y1: y, y2: y, class: "chart-grid-line" }),
      svgElement("text", { x: 0, y: y + 3, class: "chart-grid-label" }, String(rating))
    );
  }

  const linePath = points.map((point, index) =>
    `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`
  ).join(" ");
  const baseline = height - plot.bottom;
  const areaPath = `${linePath} L${points.at(-1).x.toFixed(1)} ${baseline} L${points[0].x.toFixed(1)} ${baseline} Z`;
  svg.append(
    svgElement("path", { d: areaPath, class: "chart-area" }),
    svgElement("path", { d: linePath, pathLength: 1, class: "chart-line" })
  );
  for (const point of points) {
    const marker = svgElement("circle", {
      cx: point.x,
      cy: point.y,
      r: points.length > 36 ? 2 : 3.2,
      class: "chart-point"
    });
    marker.append(svgElement("title", {}, `${point.event.contestName}: ${point.value} · rank ${point.event.rank}`));
    svg.append(marker);
  }

  svg.classList.remove("hidden");
  empty.classList.add("hidden");
  const firstDate = new Date(entries[0].ratingUpdateTimeSeconds * 1000);
  const lastDate = new Date(entries.at(-1).ratingUpdateTimeSeconds * 1000);
  document.querySelector("#chart-range").textContent =
    `${formatShortDate(firstDate)} — ${formatShortDate(lastDate)}`.toUpperCase();
}

function renderHistory() {
  const list = document.querySelector("#history-list");
  list.replaceChildren();
  if (!profileHistory.length) {
    list.append(makeMessage("No rated contest results for this profile."));
    return;
  }

  for (const event of profileHistory.slice(-5).reverse()) {
    const entry = document.createElement("div");
    entry.className = "history-entry";
    const link = document.createElement("a");
    link.href = `https://codeforces.com/contest/${encodeURIComponent(event.contestId)}`;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = event.contestName;
    link.title = event.contestName;
    const rank = document.createElement("span");
    rank.className = "history-rank";
    rank.textContent = `#${event.rank}`;
    const delta = event.newRating - event.oldRating;
    const change = document.createElement("span");
    change.className = `history-delta${delta < 0 ? " negative" : ""}`;
    change.textContent = `${delta >= 0 ? "+" : ""}${delta}`;
    const date = document.createElement("span");
    date.className = "history-date";
    date.textContent = formatShortDate(new Date(event.ratingUpdateTimeSeconds * 1000));
    entry.append(link, rank, change, date);
    list.append(entry);
  }
}

function renderGoal() {
  if (!profileData) return;
  const goal = goalRatings[profileData.handle.toLowerCase()];
  const form = document.querySelector("#goal-form");
  const wrap = document.querySelector("#goal-progress-wrap");
  if (!goal) {
    wrap.classList.add("hidden");
    form.classList.remove("hidden");
    document.querySelector("#goal-rating").value = "";
    document.querySelector("#stat-goal").textContent = "NOT SET";
    return;
  }

  form.classList.add("hidden");
  wrap.classList.remove("hidden");
  const needed = goal.targetRating - goal.startingRating;
  const achieved = profileData.currentRating - goal.startingRating;
  const percent = needed > 0 ? Math.max(0, Math.min(100, Math.round(achieved / needed * 100))) : 100;
  document.querySelector("#goal-progress-copy").textContent = `${percent}% COMPLETE`;
  document.querySelector("#goal-target-copy").textContent = `${profileData.currentRating} / ${goal.targetRating}`;
  document.querySelector("#goal-progress-bar").style.width = `${percent}%`;
  document.querySelector("#stat-goal").textContent = String(goal.targetRating);
}

async function loadProblemAnalytics(handle, force, profileRequestId) {
  const requestId = ++problemAnalyticsRequest;
  const handleKey = handle.toLowerCase();
  let cached = null;
  try {
    const stored = await chrome.storage.local.get(PROBLEM_ANALYTICS_CACHE_KEY);
    const candidate = stored[PROBLEM_ANALYTICS_CACHE_KEY];
    if (candidate?.handle?.toLowerCase() === handleKey) cached = candidate;
  } catch (error) {
    setProblemStatus(`Could not read the local analytics cache: ${error.message}`, true);
  }
  if (requestId !== problemAnalyticsRequest || profileRequestId !== profileRequest) return;

  if (
    !force &&
    cached?.summary &&
    Date.now() - cached.fetchedAt < PROBLEM_ANALYTICS_CACHE_TTL_MS
  ) {
    await displayAndCacheProblemAnalytics(
      cached.summary,
      cached,
      `Using cached data · updated ${formatShortDate(new Date(cached.fetchedAt))}.`,
      requestId,
      profileRequestId
    );
    return;
  }

  setProblemStatus("Fetching up to 1,000 recent submissions from Codeforces…");
  try {
    const submissions = await fetchApi(
      `user.status?handle=${encodeURIComponent(handle)}&from=1&count=1000`
    );
    if (requestId !== problemAnalyticsRequest || profileRequestId !== profileRequest) return;
    const summary = CodeforcesAnalytics.summarizeSubmissions(submissions);
    const cacheEntry = { ...cached, handle, fetchedAt: Date.now(), summary };
    const successMessage = summary.capped
      ? "Analyzed the latest 1,000 submissions. Earlier activity may be missing."
      : `Analyzed ${summary.submissionCount.toLocaleString("en-US")} returned submissions.`;
    await displayAndCacheProblemAnalytics(
      summary,
      cacheEntry,
      successMessage,
      requestId,
      profileRequestId
    );
  } catch (error) {
    if (requestId !== problemAnalyticsRequest || profileRequestId !== profileRequest) return;
    if (cached?.summary) {
      await displayAndCacheProblemAnalytics(
        cached.summary,
        cached,
        `Refresh failed; showing cached data from ${formatShortDate(new Date(cached.fetchedAt))}. ${error.message}`,
        requestId,
        profileRequestId,
        true
      );
    } else {
      resetProblemAnalytics(`Could not load Codeforces submission data: ${error.message}`, true);
    }
  }
}

async function displayAndCacheProblemAnalytics(
  summary,
  cacheEntry,
  statusMessage,
  requestId,
  profileRequestId,
  isError = false
) {
  if (requestId !== problemAnalyticsRequest || profileRequestId !== profileRequest) return;
  CodeforcesAnalytics.applyEnglishProblemTitleMap(summary, cacheEntry.englishTitleMap || {});
  problemAnalytics = summary;
  renderProblemAnalytics();

  let titleLookupAt = null;
  let titleLookupError = null;
  if (CodeforcesAnalytics.hasUnresolvedEnglishTitles(summary)) {
    const recentFailedLookup = cacheEntry.englishTitleLookupError &&
      Date.now() - cacheEntry.englishTitleLookupAt < PROBLEM_ANALYTICS_CACHE_TTL_MS;
    if (recentFailedLookup) {
      titleLookupAt = cacheEntry.englishTitleLookupAt;
      titleLookupError = cacheEntry.englishTitleLookupError;
    } else {
      setProblemStatus(`${statusMessage} Resolving official English problem titles…`, isError);
      try {
        const catalog = await fetchApi("problemset.problems");
        CodeforcesAnalytics.applyEnglishProblemTitles(summary, catalog.problems);
        titleLookupAt = Date.now();
        if (CodeforcesAnalytics.hasUnresolvedEnglishTitles(summary)) {
          titleLookupError = "Some Codeforces problems do not have an English title in the catalog.";
        }
      } catch (error) {
        titleLookupAt = Date.now();
        titleLookupError = `English title lookup failed: ${error.message}`;
      }
    }
  }

  if (requestId !== problemAnalyticsRequest || profileRequestId !== profileRequest) return;
  renderProblemAnalytics();
  const updatedCache = {
    ...cacheEntry,
    summary,
    englishTitleMap: CodeforcesAnalytics.getEnglishProblemTitleMap(summary),
    englishTitleLookupAt: titleLookupAt,
    englishTitleLookupError: titleLookupError
  };
  try {
    await chrome.storage.local.set({ [PROBLEM_ANALYTICS_CACHE_KEY]: updatedCache });
  } catch (error) {
    if (requestId === problemAnalyticsRequest && profileRequestId === profileRequest) {
      setProblemStatus(`${statusMessage} Could not save the local cache: ${error.message}`, true);
    }
    return;
  }
  if (requestId !== problemAnalyticsRequest || profileRequestId !== profileRequest) return;
  const titleNote = titleLookupError
    ? ` ${titleLookupError} Showing English problem identifiers instead.`
    : "";
  setProblemStatus(`${statusMessage}${titleNote}`, isError || Boolean(titleLookupError));
}

function resetProblemAnalytics(message, isError = false) {
  problemAnalytics = null;
  document.querySelector("#problem-summary").classList.add("hidden");
  document.querySelector("#problem-empty").classList.remove("hidden");
  document.querySelector("#problem-empty").textContent = message;
  document.querySelector("#problem-stats-preview").classList.add("hidden");
  document.querySelector("#activity-heatmap").replaceChildren();
  document.querySelector("#difficulty-bars").replaceChildren();
  document.querySelector("#topic-list").replaceChildren();
  document.querySelector("#recent-submissions").replaceChildren();
  document.querySelector("#activity-day-problems").replaceChildren();
  document.querySelector("#activity-day-detail").textContent = "";
  setProblemStatus(message, isError);
}

function renderProblemAnalytics() {
  if (!problemAnalytics) return;
  const summary = problemAnalytics;
  document.querySelector("#problem-empty").classList.add("hidden");
  document.querySelector("#problem-summary").classList.remove("hidden");
  document.querySelector("#problem-stats-preview").classList.remove("hidden");

  document.querySelector("#stat-solved-count").textContent =
    `${summary.capped ? "≥" : ""}${summary.solvedCount.toLocaleString("en-US")}`;
  document.querySelector("#stat-week-solves").textContent = summary.last7Days.toLocaleString("en-US");
  document.querySelector("#stat-solving-streak").textContent = `${summary.currentStreak}d`;
  document.querySelector("#stat-acceptance").textContent =
    summary.acceptanceRate === null ? "—" : `${summary.acceptanceRate}%`;

  document.querySelector("#problem-solved").textContent =
    `${summary.capped ? "≥" : ""}${summary.solvedCount.toLocaleString("en-US")}`;
  document.querySelector("#problem-active-days").textContent = summary.activeDays.toLocaleString("en-US");
  document.querySelector("#problem-current-streak").textContent = `${summary.currentStreak} days`;
  document.querySelector("#problem-longest-streak").textContent = `${summary.longestStreak} days`;
  document.querySelector("#problem-month-solves").textContent = summary.thisMonth.toLocaleString("en-US");
  renderDifficulty(summary.difficulty);
  renderTopicCounts(summary.topicCounts);
  renderActivityHeatmap(summary);
  renderRecentSubmissions(summary.recentSubmissions);
  document.querySelector("#practice-note").textContent =
    CodeforcesAnalytics.buildPracticeNote(summary);
}

function renderDifficulty(distribution) {
  const container = document.querySelector("#difficulty-bars");
  container.replaceChildren();
  const ratedTotal = distribution.easy + distribution.medium + distribution.hard + distribution.advanced;
  document.querySelector("#difficulty-total").textContent = `${ratedTotal} RATED`;
  const rows = [
    ["Easy", distribution.easy, "easy"],
    ["Medium", distribution.medium, "medium"],
    ["Hard", distribution.hard, "hard"],
    ["Advanced", distribution.advanced, "advanced"]
  ];
  for (const [label, count, level] of rows) {
    const row = document.createElement("div");
    row.className = "difficulty-row";
    const heading = document.createElement("div");
    heading.className = "difficulty-label";
    const name = document.createElement("span");
    name.textContent = label;
    const value = document.createElement("strong");
    value.textContent = count.toLocaleString("en-US");
    heading.append(name, value);
    const track = document.createElement("div");
    track.className = "difficulty-track";
    const fill = document.createElement("span");
    fill.className = `difficulty-fill ${level}`;
    fill.style.width = `${ratedTotal ? Math.round(count / ratedTotal * 100) : 0}%`;
    track.append(fill);
    row.append(heading, track);
    container.append(row);
  }
  const unrated = document.createElement("p");
  unrated.className = "unrated-count";
  unrated.textContent = `${distribution.unrated.toLocaleString("en-US")} accepted problems have no rating metadata.`;
  container.append(unrated);
}

function renderTopicCounts(topics) {
  const container = document.querySelector("#topic-list");
  container.replaceChildren();
  if (!topics.length) {
    container.append(makeMessage("No topic tags are available in the accepted problems returned by Codeforces."));
    return;
  }
  const maxCount = topics[0].count;
  for (const topic of topics.slice(0, 8)) {
    const row = document.createElement("div");
    row.className = "topic-row";
    const label = document.createElement("span");
    label.textContent = topic.tag;
    const track = document.createElement("span");
    track.className = "topic-track";
    const fill = document.createElement("span");
    fill.style.width = `${Math.round(topic.count / maxCount * 100)}%`;
    track.append(fill);
    const count = document.createElement("strong");
    count.textContent = topic.count.toLocaleString("en-US");
    row.append(label, track, count);
    container.append(row);
  }
}

function renderActivityHeatmap(summary) {
  const grid = document.querySelector("#activity-heatmap");
  grid.replaceChildren();
  const endDate = utcDateKey(summary.generatedAt);
  const startDate = addUtcDays(endDate, -364);
  const firstWeekday = (new Date(`${startDate}T00:00:00Z`).getUTCDay() + 6) % 7;
  for (let index = 0; index < firstWeekday; index += 1) {
    const spacer = document.createElement("span");
    spacer.className = "heatmap-spacer";
    spacer.setAttribute("aria-hidden", "true");
    grid.append(spacer);
  }

  for (let offset = 0; offset < 365; offset += 1) {
    const day = addUtcDays(startDate, offset);
    const count = summary.dailySolves[day] || 0;
    const known = !summary.capped || !summary.coverageStart || day >= summary.coverageStart;
    const cell = document.createElement(known ? "button" : "span");
    if (known) {
      cell.type = "button";
      cell.dataset.day = day;
      cell.setAttribute("aria-label", `${formatUTCDate(day)}: ${count} accepted problems`);
    } else {
      cell.setAttribute("aria-label", `${formatUTCDate(day)}: history not available in this sample`);
    }
    cell.className = "heatmap-cell";
    cell.dataset.level = known ? heatLevel(count) : "unknown";
    cell.title = known
      ? `${formatUTCDate(day)} · ${count} accepted ${count === 1 ? "problem" : "problems"}`
      : `${formatUTCDate(day)} · outside the returned submission history`;
    grid.append(cell);
  }
  document.querySelector("#heatmap-coverage").textContent = summary.capped
    ? `At least ${summary.solvedCount} unique accepted problems in the latest 1,000 submissions. Days before ${formatUTCDate(summary.coverageStart)} are unknown, not zero.`
    : `${summary.solvedCount} unique accepted problems in ${summary.submissionCount} returned submissions. Empty observed dates show zero accepted solves.`;
  document.querySelector("#heatmap-range").textContent =
    `${formatUTCDate(startDate)} — ${formatUTCDate(endDate)}`.toUpperCase();
  document.querySelector("#activity-day-detail").textContent = "Select an observed day to inspect its accepted problems.";
}

function renderActivityDay(day) {
  const known = !problemAnalytics.capped ||
    !problemAnalytics.coverageStart ||
    day >= problemAnalytics.coverageStart;
  const details = document.querySelector("#activity-day-detail");
  const list = document.querySelector("#activity-day-problems");
  list.replaceChildren();
  if (!known) {
    details.textContent = `${formatUTCDate(day)} is outside the returned submission history.`;
    return;
  }

  const problems = problemAnalytics.dailyProblems[day] || [];
  details.textContent = `${formatUTCDate(day)} · ${problems.length} accepted ${problems.length === 1 ? "problem" : "problems"}.`;
  for (const problem of problems) {
    const item = document.createElement("div");
    item.className = "activity-problem";
    if (problem.url) {
      const link = document.createElement("a");
      link.href = problem.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = CodeforcesAnalytics.displayProblemName(problem);
      item.append(link);
    } else {
      item.textContent = CodeforcesAnalytics.displayProblemName(problem);
    }
    if (problem.rating) {
      const rating = document.createElement("span");
      rating.textContent = `rating ${problem.rating}`;
      item.append(rating);
    }
    list.append(item);
  }
}

function renderRecentSubmissions(submissions) {
  const container = document.querySelector("#recent-submissions");
  container.replaceChildren();
  if (!submissions.length) {
    container.append(makeMessage("No submissions were returned for this profile."));
    return;
  }
  for (const submission of submissions) {
    const row = document.createElement("div");
    row.className = "recent-submission";
    const name = submission.url ? document.createElement("a") : document.createElement("span");
    if (submission.url) {
      name.href = submission.url;
      name.target = "_blank";
      name.rel = "noreferrer";
    }
    name.textContent = CodeforcesAnalytics.displayProblemName(submission);
    name.title = name.textContent;
    const verdict = document.createElement("span");
    verdict.className = `submission-verdict ${submission.verdict === "OK" ? "accepted" : "not-accepted"}`;
    verdict.textContent = submission.verdict.replaceAll("_", " ");
    const time = document.createElement("small");
    time.textContent = Number.isFinite(submission.creationTimeSeconds)
      ? formatShortDate(new Date(submission.creationTimeSeconds * 1000))
      : "Date unavailable";
    row.append(name, verdict, time);
    container.append(row);
  }
}

function utcDateKey(timestampSeconds) {
  return new Date(timestampSeconds * 1000).toISOString().slice(0, 10);
}

function addUtcDays(dateKey, days) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatUTCDate(dateKey) {
  return new Date(`${dateKey}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric", month: "short", day: "numeric", timeZone: "UTC"
  });
}

function heatLevel(count) {
  if (count === 0) return "0";
  if (count === 1) return "1";
  if (count <= 3) return "2";
  return "3";
}

function renderContestLists() {
  const favorites = Object.values(favoriteContests);
  const overviewItems = allContests.slice(0, 3);
  overviewContestList.replaceChildren();
  if (!overviewItems.length) {
    overviewContestList.append(makeMessage("No upcoming contests found. Try refreshing the public feeds."));
  } else {
    for (const contest of overviewItems) overviewContestList.append(makeContestCard(contest));
  }

  let visible = selectedPlatform === "saved"
    ? favorites
    : selectedPlatform === "all"
      ? allContests
      : allContests.filter((contest) => contest.platform === selectedPlatform);
  visible = [...visible].sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
  contestList.replaceChildren();
  if (!visible.length) {
    const message = selectedPlatform === "saved"
      ? "No saved contests yet. Use the star on any contest to keep it here."
      : "No upcoming contests for this filter.";
    contestList.append(makeMessage(message));
    return;
  }
  for (const contest of visible) contestList.append(makeContestCard(contest));
}

function makeContestCard(contest) {
  const key = contestKey(contest);
  const isFavorite = Boolean(favoriteContests[key]);
  const secondsUntil = contest.startTimeSeconds - Date.now() / 1000;
  const isSoon = secondsUntil > 0 && secondsUntil <= 24 * 60 * 60;
  const card = document.createElement("article");
  card.className = `contest-card${isSoon ? " soon" : ""}`;

  const main = document.createElement("div");
  main.className = "contest-card-main";
  const link = document.createElement("a");
  link.className = "contest-card-link";
  link.href = contest.url;
  link.target = "_blank";
  link.rel = "noreferrer";
  const platform = document.createElement("span");
  platform.className = `contest-platform platform-${contest.platform.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;
  platform.textContent = platformShortName(contest.platform);
  const name = document.createElement("span");
  name.className = "contest-name";
  name.textContent = contest.name;
  link.append(platform, name);

  const when = document.createElement("div");
  when.className = "contest-when";
  const date = document.createElement("span");
  date.textContent = new Date(contest.startTimeSeconds * 1000).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
  });
  const countdown = document.createElement("span");
  countdown.className = "contest-countdown";
  countdown.dataset.start = String(contest.startTimeSeconds);
  countdown.textContent = formatCountdown(secondsUntil);
  when.append(date, countdown);
  main.append(link, when);

  const durationSeconds = Number(contest.durationSeconds);
  if (Number.isFinite(durationSeconds) && durationSeconds > 0) {
    const duration = document.createElement("span");
    duration.className = "contest-duration";
    duration.textContent = `Duration · ${formatDuration(durationSeconds)}`;
    main.append(duration);
  }
  if (isSoon) {
    const badge = document.createElement("span");
    badge.className = "soon-badge";
    badge.textContent = "STARTS WITHIN 24H";
    main.append(badge);
  }

  const actions = document.createElement("div");
  actions.className = "contest-actions";
  const favorite = document.createElement("button");
  favorite.type = "button";
  favorite.className = "favorite-button";
  favorite.dataset.favoriteKey = key;
  favorite.setAttribute("aria-pressed", String(isFavorite));
  favorite.setAttribute("aria-label", `${isFavorite ? "Remove" : "Save"} ${contest.name} ${isFavorite ? "from" : "to"} favorites`);
  favorite.title = isFavorite ? "Remove saved contest" : "Save contest";
  favorite.textContent = isFavorite ? "★" : "☆";
  actions.append(favorite);
  card.append(main, actions);
  return card;
}

function updateCountdowns() {
  document.querySelectorAll("[data-start]").forEach((node) => {
    node.textContent = formatCountdown(Number(node.dataset.start) - Date.now() / 1000);
  });
}

function animateNumber(element, target) {
  if (!Number.isFinite(target)) {
    element.textContent = "Unrated";
    return;
  }
  const start = Number(element.dataset.value) || 0;
  element.dataset.value = String(target);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || start === target) {
    element.textContent = String(target);
    return;
  }
  const began = performance.now();
  const duration = 500;
  function frame(now) {
    const progress = Math.min(1, (now - began) / duration);
    const eased = 1 - (1 - progress) ** 3;
    element.textContent = String(Math.round(start + (target - start) * eased));
    if (progress < 1) window.requestAnimationFrame(frame);
  }
  window.requestAnimationFrame(frame);
}

function validReminderInterval(value) {
  return [5, 10, 15, 30].includes(value) ? value : null;
}

function profileInitials(handle) {
  return handle.slice(0, 2).toUpperCase();
}

function contestKey(contest) {
  return `${contest.platform}-${contest.id}`.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}

function platformShortName(platform) {
  return ({ Codeforces: "CF", AtCoder: "AT", CodeChef: "CC", LeetCode: "LC" })[platform] || platform;
}

function formatCountdown(seconds) {
  if (seconds <= 0) return "Started";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours && minutes) return `${hours}h ${minutes}m`;
  if (hours) return `${hours}h`;
  return `${minutes}m`;
}

function formatShortDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "Unknown date";
  return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function svgElement(tag, attributes = {}, text = "") {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  if (text) element.textContent = text;
  return element;
}

function makeMessage(text) {
  const message = document.createElement("p");
  message.className = "empty-state";
  message.textContent = text;
  return message;
}

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
}

function setProblemStatus(message, isError = false) {
  const status = document.querySelector("#problem-status");
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function setContestStatus(message, isError = false) {
  contestStatus.textContent = message;
  contestStatus.classList.toggle("error", isError);
}

function setGoalStatus(message, isError = false) {
  const status = document.querySelector("#goal-status");
  status.textContent = message;
  status.classList.toggle("error", isError);
}

/* ---- CF Tools Settings Binding ---- */
(function initCfToolsSettings() {
  if (typeof CFInfinitySettings === "undefined") return;
  const statusEl = document.querySelector("#cf-tools-status");
  const friendsInput = document.querySelector("#cf-friends-input");
  const rivalsInput = document.querySelector("#cf-rivals-input");
  const searchInput = document.querySelector("#cf-tools-search");
  const themeSelect = document.querySelector("#cf-theme-select");
  const previewCard = document.querySelector("#cf-theme-preview");
  const previewName = document.querySelector("#cf-theme-preview-name");
  const previewDesc = document.querySelector("#cf-theme-preview-desc");
  const applyThemeBtn = document.querySelector("#cf-theme-apply-btn");

  function updateThemePreview(themeKey) {
    const meta = CFInfinitySettings.THEME_META[themeKey] || CFInfinitySettings.THEME_META.dark;
    if (previewName) previewName.textContent = `${meta.label} · ${meta.category}`;
    if (previewDesc) previewDesc.textContent = meta.description;
    if (previewCard) {
      previewCard.style.background = meta.previewBg || "#0d1117";
      previewCard.style.color = meta.previewFg || "#e2e8f0";
      previewCard.style.borderColor = meta.previewBorder || "#253244";
    }
  }

  function hydrateUi(settings) {
    document.querySelectorAll("[data-cf-setting]").forEach((input) => {
      const key = input.dataset.cfSetting;
      if (key in settings) input.checked = Boolean(settings[key]);
    });
    if (themeSelect) {
      themeSelect.value = settings.cfTheme || "dark";
      updateThemePreview(themeSelect.value);
    }
    if (friendsInput) friendsInput.value = (settings.cfFriends || []).join(", ");
    if (rivalsInput) rivalsInput.value = (settings.cfRivals || []).join(", ");
  }

  CFInfinitySettings.getSettings().then(hydrateUi);

  if (themeSelect) {
    themeSelect.addEventListener("change", () => updateThemePreview(themeSelect.value));
  }

  if (applyThemeBtn && themeSelect) {
    applyThemeBtn.addEventListener("click", async () => {
      const cfTheme = themeSelect.value;
      await CFInfinitySettings.saveSettings({ cfTheme });
      if (statusEl) statusEl.textContent = `Applied "${CFInfinitySettings.THEME_META[cfTheme]?.label || cfTheme}" theme.`;
    });
  }

  if (searchInput) {
    const countEl = document.querySelector("#cf-search-count");
    const updateSearch = () => {
      const q = searchInput.value.trim().toLowerCase();
      const rows = [...document.querySelectorAll("#view-cf-tools .setting-row")];
      let visible = 0;
      rows.forEach((row) => {
        const match = !q || row.textContent.toLowerCase().includes(q);
        row.style.display = match ? "" : "none";
        if (match) visible += 1;
      });
      if (countEl) {
        countEl.textContent = q ? `${visible} of ${rows.length} shown` : `${rows.length} settings`;
      }
    };
    searchInput.addEventListener("input", updateSearch);
    updateSearch();
  }

  document.querySelectorAll("[data-cf-group-all]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const [groupName, state] = btn.dataset.cfGroupAll.split(":");
      const enabled = state === "on";
      const section = document.querySelector(`[data-cf-group="${groupName}"]`);
      if (!section) return;
      const updates = {};
      section.querySelectorAll("[data-cf-setting]").forEach((input) => {
        input.checked = enabled;
        updates[input.dataset.cfSetting] = enabled;
      });
      await CFInfinitySettings.saveSettings(updates);
      if (statusEl) statusEl.textContent = `Turned ${enabled ? "on" : "off"} all ${groupName} toggles.`;
    });
  });

  document.querySelectorAll("[data-cf-setting]").forEach((input) => {
    input.addEventListener("change", async () => {
      const key = input.dataset.cfSetting;
      try {
        await CFInfinitySettings.saveSettings({ [key]: input.checked });
        if (statusEl) statusEl.textContent = "Saved.";
      } catch (error) {
        if (statusEl) statusEl.textContent = `Could not save: ${error.message}`;
      }
    });
  });

  if (friendsInput) {
    friendsInput.addEventListener("change", async () => {
      const cfFriends = CFInfinitySettings.parseHandleList(friendsInput.value);
      friendsInput.value = cfFriends.join(", ");
      await CFInfinitySettings.saveSettings({ cfFriends });
      if (statusEl) statusEl.textContent = `Saved ${cfFriends.length} tracked friend(s).`;
    });
  }

  if (rivalsInput) {
    rivalsInput.addEventListener("change", async () => {
      const cfRivals = CFInfinitySettings.parseHandleList(rivalsInput.value).slice(0, 5);
      rivalsInput.value = cfRivals.join(", ");
      await CFInfinitySettings.saveSettings({ cfRivals });
      if (statusEl) statusEl.textContent = `Saved ${cfRivals.length} rival(s).`;
    });
  }

  document.querySelector("#cf-export-btn")?.addEventListener("click", async () => {
    const json = await CFInfinitySettings.exportSettingsJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "contest-pulse-cf-settings.json";
    a.click();
    URL.revokeObjectURL(url);
    if (statusEl) statusEl.textContent = "Exported preferences JSON.";
  });

  const importFile = document.querySelector("#cf-import-file");
  document.querySelector("#cf-import-btn")?.addEventListener("click", () => importFile?.click());
  importFile?.addEventListener("change", async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    if (!window.confirm("Import preferences from this file and overwrite current CF Tools settings?")) {
      importFile.value = "";
      return;
    }
    try {
      const text = await file.text();
      const updated = await CFInfinitySettings.importSettingsJson(text);
      hydrateUi(updated);
      if (statusEl) statusEl.textContent = "Imported preferences successfully.";
    } catch (error) {
      if (statusEl) statusEl.textContent = `Import failed: ${error.message}`;
    } finally {
      importFile.value = "";
    }
  });

  document.querySelector("#cf-reset-btn")?.addEventListener("click", async () => {
    if (!window.confirm("Reset all CF Tools preferences to defaults?")) return;
    const defaults = await CFInfinitySettings.resetSettings();
    hydrateUi(defaults);
    if (statusEl) statusEl.textContent = "Reset CF Tools preferences to defaults.";
  });

  function openViewInNewTab(viewName) {
    const url = chrome.runtime.getURL(`popup.html?tab=1&view=${encodeURIComponent(viewName)}`);
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url });
    } else {
      window.open(url, "_blank", "noopener");
    }
  }

  document.querySelector("#cf-open-tab-btn")?.addEventListener("click", () => openViewInNewTab("cf-tools"));
  document.querySelector("#open-full-tab")?.addEventListener("click", () => {
    const activeBtn = document.querySelector(".nav-item.active");
    openViewInNewTab(activeBtn?.dataset.viewTarget || "overview");
  });

  const params = new URLSearchParams(location.search);
  if (params.get("tab") === "1" || window.innerWidth > 820) {
    document.body.classList.add("full-tab-mode");
  }
  const initialView = params.get("view");
  if (initialView && typeof showView === "function") {
    showView(initialView);
  }

  /* ---- Feedback, Suggestions & Rating ---- */
  const FEEDBACK_FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdoJt1-uYQaCuuk5GuZBajoWYwd-LEr5Uxa9QVQqAp-JItf-w/viewform";
  const DEVELOPER_EMAIL = "pankajagrawal5522@gmail.com";
  let selectedRating = 5;
  const starButtons = [...document.querySelectorAll("#cf-feedback-stars .cf-star-btn")];
  const feedbackType = document.querySelector("#cf-feedback-type");
  const feedbackText = document.querySelector("#cf-feedback-text");
  const feedbackStatus = document.querySelector("#cf-feedback-status");
  const feedbackHistoryEl = document.querySelector("#cf-feedback-history");

  function renderStars(rating) {
    selectedRating = rating;
    starButtons.forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.star) <= rating);
    });
  }

  function renderFeedbackHistory(items) {
    if (!feedbackHistoryEl) return;
    if (!Array.isArray(items) || items.length === 0) {
      feedbackHistoryEl.textContent = "";
      return;
    }
    feedbackHistoryEl.innerHTML = `<strong>Saved feedback (${items.length}):</strong> ` +
      items.slice(0, 3).map((item) => `${item.rating}★ ${item.type}`).join(" · ");
  }

  chrome.storage.local.get({ cfFeedbackHistory: [] }, ({ cfFeedbackHistory }) => {
    renderFeedbackHistory(cfFeedbackHistory);
  });

  starButtons.forEach((btn) => {
    btn.addEventListener("click", () => renderStars(Number(btn.dataset.star)));
  });

  async function saveFeedbackLocally(type, text) {
    const { cfFeedbackHistory = [] } = await chrome.storage.local.get({ cfFeedbackHistory: [] });
    const next = [{ rating: selectedRating, type, text, savedAt: Date.now() }, ...cfFeedbackHistory].slice(0, 20);
    await chrome.storage.local.set({ cfFeedbackHistory: next });
    renderFeedbackHistory(next);
  }

  document.querySelector("#cf-feedback-form-btn")?.addEventListener("click", async () => {
    const type = feedbackType?.value || "Suggestion";
    const text = feedbackText?.value?.trim() || "";
    const summary = `[Contest Pulse] Rating: ${selectedRating}/5 ★ | Type: ${type}\n${text || "(No additional comment)"}`;
    try {
      await saveFeedbackLocally(type, text);
      await navigator.clipboard.writeText(summary);
      if (feedbackStatus) feedbackStatus.textContent = "Copied your feedback & opened Google Form!";
    } catch {
      if (feedbackStatus) feedbackStatus.textContent = "Opened Google Form!";
    }
    window.open(FEEDBACK_FORM_URL, "_blank", "noopener");
  });

  document.querySelector("#cf-feedback-email-btn")?.addEventListener("click", async () => {
    const type = feedbackType?.value || "Suggestion";
    const text = feedbackText?.value?.trim() || "";
    await saveFeedbackLocally(type, text);
    const subject = `[Contest Pulse] ${selectedRating}★ · ${type}`;
    const body = `Rating: ${selectedRating}/5 ★\nCategory: ${type}\n\nFeedback:\n${text || "(Write your message here)"}`;
    const mailtoUrl = `mailto:${encodeURIComponent(DEVELOPER_EMAIL)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.open(mailtoUrl, "_blank", "noopener");
    if (feedbackStatus) feedbackStatus.textContent = "Opened email draft to pankajagrawal5522@gmail.com!";
  });
  const logoSelect = document.querySelector("#extension-logo-select");
  const brandSvg = document.querySelector(".brand-mark svg");

  function applyExtensionLogo(logoKey) {
    const meta = CFInfinitySettings.LOGO_META[logoKey] || CFInfinitySettings.LOGO_META["emerald-shield"];
    if (brandSvg && meta) {
      brandSvg.innerHTML = meta.paths;
    }
    if (logoSelect) logoSelect.value = logoKey in CFInfinitySettings.LOGO_META ? logoKey : "emerald-shield";
  }

  CFInfinitySettings.getSettings().then((s) => {
    applyExtensionLogo(s.extensionLogo);
    if (s.interfaceTheme && themeSelect) {
      document.body.dataset.theme = s.interfaceTheme;
      themeSelect.value = s.interfaceTheme;
    }
  });

  if (logoSelect) {
    logoSelect.addEventListener("change", async () => {
      const extensionLogo = logoSelect.value;
      applyExtensionLogo(extensionLogo);
      await CFInfinitySettings.saveSettings({ extensionLogo });
    });
  }

  /* ---- Theme Studio Controls ---- */
  const TS_DEFAULTS = {
    tsTheme: "off",
    tsGlassAlpha: 0.78,
    tsEpisodeCard: false,
    tsEpisodeLang: "en",
    tsSoundEffects: false,
    tsFocusMode: false
  };
  const tsThemeSelect = document.querySelector("#ts-theme-select");
  const tsGlassAlpha = document.querySelector("#ts-glass-alpha");
  const tsEpisodeCard = document.querySelector("#ts-episode-card");
  const tsEpisodeLang = document.querySelector("#ts-episode-lang");
  const tsSoundEffects = document.querySelector("#ts-sound-effects");
  const tsFocusMode = document.querySelector("#ts-focus-mode");
  const tsWallpaperFile = document.querySelector("#ts-wallpaper-file");
  const tsWallpaperClear = document.querySelector("#ts-wallpaper-clear");
  const tsStatus = document.querySelector("#ts-status");

  chrome.storage.sync.get(TS_DEFAULTS, (s) => {
    if (tsThemeSelect) tsThemeSelect.value = s.tsTheme;
    if (tsGlassAlpha) tsGlassAlpha.value = String(s.tsGlassAlpha);
    if (tsEpisodeCard) tsEpisodeCard.checked = Boolean(s.tsEpisodeCard);
    if (tsEpisodeLang) tsEpisodeLang.value = s.tsEpisodeLang;
    if (tsSoundEffects) tsSoundEffects.checked = Boolean(s.tsSoundEffects);
    if (tsFocusMode) tsFocusMode.checked = Boolean(s.tsFocusMode);
  });

  const saveTs = (partial, msg = "Saved Theme Studio setting.") => {
    chrome.storage.sync.set(partial, () => {
      if (tsStatus) tsStatus.textContent = msg;
    });
  };

  tsThemeSelect?.addEventListener("change", () => saveTs({ tsTheme: tsThemeSelect.value }, "Applied Studio preset."));
  tsGlassAlpha?.addEventListener("input", () => saveTs({ tsGlassAlpha: Number(tsGlassAlpha.value) }));
  tsEpisodeCard?.addEventListener("change", () => saveTs({ tsEpisodeCard: tsEpisodeCard.checked }));
  tsEpisodeLang?.addEventListener("change", () => saveTs({ tsEpisodeLang: tsEpisodeLang.value }));
  tsSoundEffects?.addEventListener("change", () => saveTs({ tsSoundEffects: tsSoundEffects.checked }));
  tsFocusMode?.addEventListener("change", () => saveTs({ tsFocusMode: tsFocusMode.checked }));

  tsWallpaperFile?.addEventListener("change", () => {
    const file = tsWallpaperFile.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      if (tsStatus) tsStatus.textContent = "Please choose an image under 4 MB.";
      tsWallpaperFile.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      chrome.storage.local.set({ tsCustomWallpaper: reader.result }, () => {
        if (tsThemeSelect && tsThemeSelect.value === "off") {
          tsThemeSelect.value = "ts-anime-studio";
          saveTs({ tsTheme: "ts-anime-studio" }, "Custom wallpaper applied with Anime Studio glass.");
        } else if (tsStatus) {
          tsStatus.textContent = "Custom wallpaper saved locally!";
        }
      });
    };
    reader.readAsDataURL(file);
  });

  tsWallpaperClear?.addEventListener("click", () => {
    if (tsWallpaperFile) tsWallpaperFile.value = "";
    chrome.storage.local.remove("tsCustomWallpaper", () => {
      if (tsStatus) tsStatus.textContent = "Cleared custom wallpaper.";
    });
  });
})();
