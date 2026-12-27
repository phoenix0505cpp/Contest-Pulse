(() => {
  const isProblemsetTablePage = /^\/problemset(?:\/page\/\d+)?\/?$/.test(location.pathname);
  const isStatusPage = /^\/problemset\/status/.test(location.pathname);

  let settings = { ...CFInfinitySettings.DEFAULTS };
  let contestNameMap = new Map();
  let sharinganSolvedSet = null;
  let mySolvedSet = null;
  let friendSolvedMap = new Map();
  const activeDivs = new Set();
  const activeIndices = new Set();
  let sortMode = "default";
  let originalRowOrder = [];

  async function init() {
    settings = await CFInfinitySettings.getSettings();

    if (chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync") return;
        for (const [k, c] of Object.entries(changes)) {
          if (k in settings) settings[k] = c.newValue;
        }
        if (changes.cfProblemsetFilters || changes.cfSharingan || changes.cfSharinganUnsolvedOnly) {
          applyAllFilters();
        }
      });
    }

    if (isProblemsetTablePage) {
      const table = document.querySelector("table.problems");
      if (table) {
        originalRowOrder = [...table.querySelectorAll("tr")].slice(1);
      }
      if (settings.cfProblemsetFilters) {
        renderProblemsetFilterBar();
        loadContestNames().then(() => applyAllFilters());
      }
      if (settings.cfSharingan) {
        renderSharinganBox();
      }
      if (settings.cfFriendsOnProblemset && (settings.cfFriends || []).length > 0) {
        loadFriendsSolved().then(() => annotateFriendBadges());
      }
    }

    if (isStatusPage && settings.cfProblemRatings) {
      annotateStatusRatings();
    }
  }

  async function loadContestNames() {
    try {
      const res = await CFInfinitySettings.fetchCfApiWithCache(
        "cfInfContestListV2",
        "https://codeforces.com/api/contest.list?gym=false",
        6 * 60 * 60 * 1000
      );
      contestNameMap = new Map((res.data || []).map((c) => [String(c.id), c.name]));
    } catch (error) {
      console.warn("CF Infinity contest.list error:", error.message);
    }
  }

  function renderProblemsetFilterBar() {
    if (document.querySelector("#cf-inf-ps-filters")) return;
    const datatable = document.querySelector("#pageContent .datatable");
    if (!datatable) return;

    const bar = document.createElement("section");
    bar.id = "cf-inf-ps-filters";
    bar.className = "cf-inf-box";

    const divs = [
      ["div1", "Div. 1"],
      ["div2", "Div. 2"],
      ["div3", "Div. 3"],
      ["div4", "Div. 4"],
      ["edu", "Edu"],
      ["global", "Global"]
    ];
    const indices = ["A", "B", "C", "D", "E", "F+"];

    bar.innerHTML = `
      <div class="cf-inf-box-header">
        <span>🧩 Problemset Filters</span>
        <div class="cf-inf-row" style="margin:0;">
          <select id="cf-inf-ps-sort" class="cf-inf-input" style="flex:0 0 auto;" aria-label="Sort problems">
            <option value="default">Sort: Default</option>
            <option value="rating-asc">Sort: Rating ↑</option>
            <option value="rating-desc">Sort: Rating ↓</option>
            <option value="solved-desc">Sort: Most Solved</option>
          </select>
          <button type="button" id="cf-inf-ps-reset" class="cf-inf-btn">Clear / Reset</button>
        </div>
      </div>
      <div class="cf-inf-row">
        <span class="cf-inf-muted">Division:</span>
        ${divs.map(([k, lbl]) => `<button type="button" class="cf-inf-btn" data-cf-div="${k}">${lbl}</button>`).join("")}
      </div>
      <div class="cf-inf-row" style="margin-bottom:0;">
        <span class="cf-inf-muted">Index:</span>
        ${indices.map((idx) => `<button type="button" class="cf-inf-btn" data-cf-idx="${idx}">${idx}</button>`).join("")}
        <span id="cf-inf-ps-count" class="cf-inf-muted" style="margin-left:auto;"></span>
      </div>
    `;

    datatable.before(bar);

    bar.querySelector("#cf-inf-ps-sort").addEventListener("change", (e) => {
      sortMode = e.target.value;
      applySortAndFilters();
    });

    bar.addEventListener("click", (e) => {
      const divBtn = e.target.closest("[data-cf-div]");
      if (divBtn) {
        const val = divBtn.dataset.cfDiv;
        if (activeDivs.has(val)) activeDivs.delete(val);
        else activeDivs.add(val);
        divBtn.classList.toggle("active", activeDivs.has(val));
        applyAllFilters();
        return;
      }

      const idxBtn = e.target.closest("[data-cf-idx]");
      if (idxBtn) {
        const val = idxBtn.dataset.cfIdx;
        if (activeIndices.has(val)) activeIndices.delete(val);
        else activeIndices.add(val);
        idxBtn.classList.toggle("active", activeIndices.has(val));
        applyAllFilters();
        return;
      }

      if (e.target.closest("#cf-inf-ps-reset")) {
        activeDivs.clear();
        activeIndices.clear();
        sortMode = "default";
        bar.querySelector("#cf-inf-ps-sort").value = "default";
        bar.querySelectorAll(".cf-inf-btn.active").forEach((b) => b.classList.remove("active"));
        applySortAndFilters();
      }
    });
  }

  /* ---- Sharingan: Filter problemset by problems solved by any target user ---- */
  function renderSharinganBox() {
    if (document.querySelector("#cf-inf-sharingan-box")) return;
    const sidebar = document.querySelector("#sidebar");
    const anchor = sidebar || document.querySelector("#pageContent");
    if (!anchor) return;

    const box = document.createElement("div");
    box.id = "cf-inf-sharingan-box";
    box.className = "cf-inf-box";
    box.innerHTML = `
      <div class="cf-inf-box-header">
        <span>👁 Sharingan</span>
        <span class="cf-inf-muted">User-solved filter</span>
      </div>
      <div class="cf-inf-row">
        <input id="cf-inf-sharingan-input" class="cf-inf-input" placeholder="Handle (e.g. tourist)" />
        <button id="cf-inf-sharingan-go" type="button" class="cf-inf-btn cf-inf-btn-primary">Apply</button>
        <button id="cf-inf-sharingan-clear" type="button" class="cf-inf-btn">Clear</button>
      </div>
      <label class="cf-inf-row" style="margin-bottom:4px;cursor:pointer;">
        <input id="cf-inf-sharingan-unsolved" type="checkbox" ${settings.cfSharinganUnsolvedOnly ? "checked" : ""}>
        <span>Show only problems I have not solved</span>
      </label>
      <div id="cf-inf-sharingan-status" class="cf-inf-muted">Show only problems solved by a specific user.</div>
    `;

    if (sidebar) sidebar.prepend(box);
    else anchor.prepend(box);

    const input = box.querySelector("#cf-inf-sharingan-input");
    const unsolvedCb = box.querySelector("#cf-inf-sharingan-unsolved");
    const status = box.querySelector("#cf-inf-sharingan-status");

    if (settings.cfSharinganHandle) {
      input.value = settings.cfSharinganHandle;
      activateSharingan(settings.cfSharinganHandle, status);
    }

    unsolvedCb.addEventListener("change", async () => {
      settings.cfSharinganUnsolvedOnly = unsolvedCb.checked;
      await CFInfinitySettings.saveSettings({ cfSharinganUnsolvedOnly: unsolvedCb.checked });
      if (unsolvedCb.checked && !mySolvedSet) {
        await loadMySolvedSet();
      }
      applyAllFilters();
    });

    box.querySelector("#cf-inf-sharingan-go").addEventListener("click", async () => {
      const handle = input.value.trim();
      if (!handle) return;
      await CFInfinitySettings.saveSettings({ cfSharinganHandle: handle });
      await activateSharingan(handle, status);
    });

    box.querySelector("#cf-inf-sharingan-clear").addEventListener("click", async () => {
      input.value = "";
      sharinganSolvedSet = null;
      status.textContent = "Sharingan cleared.";
      await CFInfinitySettings.saveSettings({ cfSharinganHandle: "" });
      applyAllFilters();
    });
  }

  async function loadMySolvedSet() {
    const { codeforcesHandle = "" } = await chrome.storage.sync.get({ codeforcesHandle: "" });
    if (!codeforcesHandle) return;
    try {
      const res = await CFInfinitySettings.fetchCfApiWithCache(
        `cfInfUserStatus_${codeforcesHandle.toLowerCase()}`,
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(codeforcesHandle)}&from=1&count=10000`,
        5 * 60 * 1000
      );
      const solved = new Set();
      for (const sub of res.data || []) {
        if (sub.verdict === "OK" && sub.problem?.contestId && sub.problem?.index) {
          solved.add(`${sub.problem.contestId}-${String(sub.problem.index).toUpperCase()}`);
        }
      }
      mySolvedSet = solved;
    } catch {
      // Ignore if own handle fails
    }
  }

  async function activateSharingan(handle, statusEl) {
    statusEl.textContent = `Scanning ${handle}'s accepted submissions...`;
    try {
      if (settings.cfSharinganUnsolvedOnly && !mySolvedSet) {
        await loadMySolvedSet();
      }
      const res = await CFInfinitySettings.fetchCfApiWithCache(
        `cfInfSharingan_${handle.toLowerCase()}`,
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=10000`,
        15 * 60 * 1000
      );
      const solved = new Set();
      for (const sub of res.data || []) {
        if (sub.verdict === "OK" && sub.problem?.contestId && sub.problem?.index) {
          solved.add(`${sub.problem.contestId}-${String(sub.problem.index).toUpperCase()}`);
        }
      }
      sharinganSolvedSet = solved;
      statusEl.textContent = `👁 Active: ${handle} (${solved.size} solved · ${CFInfinitySettings.formatRelativeTime(res.fetchedAt)})`;
      applyAllFilters();
    } catch (error) {
      statusEl.textContent = `Could not load ${handle}: ${error.message}`;
    }
  }

  function applySortAndFilters() {
    const table = document.querySelector("table.problems");
    if (!table) return;
    const tbody = table.querySelector("tbody") || table;

    if (sortMode === "default" && originalRowOrder.length > 0) {
      originalRowOrder.forEach((r) => tbody.append(r));
    } else {
      const rows = [...table.querySelectorAll("tr")].slice(1);
      const getRating = (row) => {
        const txt = row.querySelector("span.ProblemRating")?.textContent?.trim();
        const num = Number(txt);
        return Number.isFinite(num) ? num : null;
      };
      const getSolved = (row) => {
        const txt = row.querySelector("a[title='Participants solved the problem']")?.textContent?.replace(/[^0-9]/g, "");
        return Number(txt) || 0;
      };
      rows.sort((a, b) => {
        if (sortMode === "rating-asc") return (getRating(a) ?? 99999) - (getRating(b) ?? 99999);
        if (sortMode === "rating-desc") return (getRating(b) ?? -1) - (getRating(a) ?? -1);
        if (sortMode === "solved-desc") return getSolved(b) - getSolved(a);
        return 0;
      });
      rows.forEach((r) => tbody.append(r));
    }

    applyAllFilters();
  }

  function applyAllFilters() {
    const table = document.querySelector("table.problems");
    if (!table) return;
    const rows = [...table.querySelectorAll("tr")].slice(1);
    let visibleCount = 0;

    for (const row of rows) {
      const idLink = row.querySelector("td.id a");
      if (!idLink) continue;
      const href = idLink.getAttribute("href") || "";
      const match = href.match(/\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)/)
        || href.match(/\/contest\/(\d+)\/problem\/([A-Za-z0-9]+)/);
      if (!match) continue;

      const contestId = match[1];
      const index = match[2].toUpperCase();
      const key = `${contestId}-${index}`;
      const contestName = contestNameMap.get(String(contestId)) || "";

      let visible = CFRatingCalc.matchesProblemFilters(
        { contestId, index, contestName },
        {
          divs: [...activeDivs],
          indices: [...activeIndices],
          sharinganSolved: sharinganSolvedSet
        }
      );

      if (visible && settings.cfSharingan && settings.cfSharinganUnsolvedOnly && mySolvedSet) {
        if (mySolvedSet.has(key)) visible = false;
      }

      row.style.display = visible ? "" : "none";
      if (visible) visibleCount += 1;
    }

    const countEl = document.querySelector("#cf-inf-ps-count");
    if (countEl) {
      countEl.textContent = `Showing ${visibleCount} of ${rows.length} on page`;
    }
  }

  /* ---- Friends on the Problemset ---- */
  async function loadFriendsSolved() {
    const friends = (settings.cfFriends || []).slice(0, 10);
    await Promise.all(
      friends.map(async (handle) => {
        try {
          const res = await CFInfinitySettings.fetchCfApiWithCache(
            `cfInfFriendSolved_${handle.toLowerCase()}`,
            `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=2000`,
            15 * 60 * 1000
          );
          const solved = new Set();
          for (const sub of res.data || []) {
            if (sub.verdict === "OK" && sub.problem?.contestId && sub.problem?.index) {
              solved.add(`${sub.problem.contestId}-${String(sub.problem.index).toUpperCase()}`);
            }
          }
          friendSolvedMap.set(handle, solved);
        } catch {
          // Ignore individual friend fetch errors
        }
      })
    );
  }

  function annotateFriendBadges() {
    const table = document.querySelector("table.problems");
    if (!table || friendSolvedMap.size === 0) return;

    const rows = [...table.querySelectorAll("tr")].slice(1);
    for (const row of rows) {
      const idLink = row.querySelector("td.id a");
      const nameCell = row.querySelectorAll("td")[1];
      if (!idLink || !nameCell) continue;

      const match = (idLink.getAttribute("href") || "").match(/\/problem\/(\d+)\/([A-Za-z0-9]+)/);
      if (!match) continue;
      const key = `${match[1]}-${match[2].toUpperCase()}`;

      const solvers = [];
      for (const [handle, set] of friendSolvedMap.entries()) {
        if (set.has(key)) solvers.push(handle);
      }
      if (solvers.length === 0) continue;

      let holder = nameCell.querySelector(".cf-inf-friend-badges");
      if (!holder) {
        holder = document.createElement("span");
        holder.className = "cf-inf-friend-badges";
        const titleDiv = nameCell.querySelector("div") || nameCell;
        titleDiv.append(holder);
      }
      holder.innerHTML = solvers
        .slice(0, 4)
        .map((h) => `<span class="cf-inf-friend-badge" title="Solved by ${escapeHtml(h)}">✓ ${escapeHtml(h)}</span>`)
        .join("");
    }
  }

  /* ---- Problem Ratings in Submission Tables ---- */
  async function annotateStatusRatings() {
    try {
      const res = await CFInfinitySettings.fetchCfApiWithCache(
        "cfInfProblemsetProblemsV1",
        "https://codeforces.com/api/problemset.problems",
        6 * 60 * 60 * 1000
      );
      const ratingMap = new Map();
      for (const p of res.data?.problems || []) {
        if (p.contestId && p.index && Number.isFinite(p.rating)) {
          ratingMap.set(`${p.contestId}-${String(p.index).toUpperCase()}`, p.rating);
        }
      }

      document.querySelectorAll("table.status-frame-datatable td a[href*='/problem/']").forEach((a) => {
        const m = (a.getAttribute("href") || "").match(/\/(?:contest|problemset\/problem)\/(\d+)\/(?:problem\/)?([A-Za-z0-9]+)/);
        if (!m) return;
        const r = ratingMap.get(`${m[1]}-${m[2].toUpperCase()}`);
        if (r && !a.parentElement.querySelector(".cf-inf-friend-badge")) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "cf-inf-friend-badge";
          btn.style.cursor = "pointer";
          btn.textContent = "*?";
          btn.title = "Click to reveal problem rating";
          btn.addEventListener("click", () => {
            btn.textContent = `*${r}`;
            btn.title = `Difficulty rating: ${r}`;
          });
          a.after(" ", btn);
        }
      });
    } catch {
      // Ignore API errors on status page
    }
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  init();
})();
