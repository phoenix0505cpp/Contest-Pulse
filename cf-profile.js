(() => {
  const profileMatch = location.pathname.match(/^\/profile\/([^/?#]+)/);
  if (!profileMatch) return;
  const profileHandle = decodeURIComponent(profileMatch[1]);

  let settings = { ...CFInfinitySettings.DEFAULTS };

  function isOwnProfilePage(trackedHandle) {
    const headerProfile = document.querySelector("#header .lang-chooser a[href*='/profile/']");
    const signedInHandle = headerProfile?.textContent?.trim();
    if (signedInHandle && signedInHandle.toLowerCase() === profileHandle.toLowerCase()) return true;
    if (trackedHandle && trackedHandle.toLowerCase() === profileHandle.toLowerCase()) return true;
    return false;
  }

  async function init() {
    settings = await CFInfinitySettings.getSettings();
    const { codeforcesHandle = "" } = await chrome.storage.sync.get({ codeforcesHandle: "" });

    if (settings.cfSolveStreak || settings.cfProfileCharts) {
      loadProfileSubmissions(false);
    }
    if (settings.cfCompareUsers) {
      renderCompareUsersBox();
    }
    if (settings.cfFriendsOnline && isOwnProfilePage(codeforcesHandle)) {
      renderFriendsOnlineSidebar(false);
    }
  }

  async function loadProfileSubmissions(forceRefresh = false) {
    try {
      const { data: submissions, fetchedAt } = await CFInfinitySettings.fetchCfApiWithCache(
        `cfInfUserStatus_${profileHandle.toLowerCase()}`,
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(profileHandle)}&from=1&count=1000`,
        5 * 60 * 1000,
        forceRefresh
      );
      const summary = CodeforcesAnalytics.summarizeSubmissions(submissions);
      const unsolved = CFRatingCalc.extractUnsolvedProblems(submissions);

      if (settings.cfSolveStreak) {
        renderSolveStreak(summary);
      }
      if (settings.cfProfileCharts) {
        renderAnalyticsCharts(summary, unsolved, fetchedAt);
      }
    } catch (error) {
      console.warn("CF Infinity profile analytics error:", error.message);
    }
  }

  function renderSolveStreak(summary) {
    if (document.querySelector("#cf-inf-streak-badge")) return;
    const infoList = document.querySelector(".userbox .info ul");
    if (!infoList) return;

    const li = document.createElement("li");
    li.id = "cf-inf-streak-badge";
    li.innerHTML = `🔥 Solve streak: <strong>${summary.currentStreak} day${summary.currentStreak === 1 ? "" : "s"}</strong> (Best: ${summary.longestStreak} · Solved: ${summary.solvedCount})`;
    infoList.append(li);
  }

  function renderAnalyticsCharts(summary, unsolved, fetchedAt) {
    let box = document.querySelector("#cf-inf-profile-charts");
    const anchor = document.querySelector(".userbox")?.closest(".roundbox") || document.querySelector("#pageContent");
    if (!anchor) return;
    if (!box) {
      box = document.createElement("section");
      box.id = "cf-inf-profile-charts";
      box.className = "cf-inf-box";
      anchor.after(box);
    }

    const diff = summary.difficulty;
    const diffMax = Math.max(1, diff.easy, diff.medium, diff.hard, diff.advanced, diff.unrated);
    const diffRows = [
      ["≤ 1200", diff.easy],
      ["1300–1800", diff.medium],
      ["1900–2400", diff.hard],
      ["2500+", diff.advanced],
      ["Unrated", diff.unrated]
    ].map(([label, count]) => barRowHtml(label, count, diffMax)).join("");

    const topTags = summary.topicCounts.slice(0, 8);
    const tagMax = Math.max(1, ...topTags.map((t) => t.count));
    const tagRows = topTags.map((t) => barRowHtml(t.tag, t.count, tagMax)).join("");

    const today = new Date();
    const heatCells = [];
    for (let i = 139; i >= 0; i--) {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
      const key = d.toISOString().slice(0, 10);
      const cnt = summary.dailySolves[key] || 0;
      const lvl = cnt === 0 ? 0 : cnt === 1 ? 1 : cnt <= 3 ? 2 : cnt <= 5 ? 3 : 4;
      heatCells.push(`<span class="cf-inf-heat-cell" data-level="${lvl}" title="${key}: ${cnt} solved"></span>`);
    }

    const unsolvedHtml = unsolved.length === 0
      ? `<span class="cf-inf-muted">No unsolved attempted problems in recent submissions.</span>`
      : unsolved.slice(0, 24).map((p) =>
          `<a class="cf-inf-chip cf-inf-chip-warn" href="${p.url}" target="_blank">${escapeHtml(p.key)}${p.rating ? ` (${p.rating})` : ""}</a>`
        ).join(" ");

    box.innerHTML = `
      <div class="cf-inf-box-header">
        <span>📊 Profile Analytics · ${escapeHtml(profileHandle)}</span>
        <div class="cf-inf-row" style="margin:0;">
          <span class="cf-inf-muted">Updated ${CFInfinitySettings.formatRelativeTime(fetchedAt)}</span>
          <button id="cf-inf-charts-refresh" type="button" class="cf-inf-btn">↻ Refresh</button>
        </div>
      </div>
      <div style="margin-bottom:10px;">
        <div class="cf-inf-muted" style="margin-bottom:4px;">Activity Heatmap (Last 140 days · ${summary.solvedCount} unique solved)</div>
        <div class="cf-inf-heatmap">${heatCells.join("")}</div>
      </div>
      <div class="cf-inf-profile-grid">
        <div>
          <div class="cf-inf-muted" style="margin-bottom:4px;">Problem Ratings</div>
          ${diffRows}
        </div>
        <div>
          <div class="cf-inf-muted" style="margin-bottom:4px;">Top Tags</div>
          ${tagRows || '<span class="cf-inf-muted">No tags found.</span>'}
        </div>
      </div>
      <div style="margin-top:10px;">
        <div class="cf-inf-muted" style="margin-bottom:4px;">Unsolved Attempted Problems (${unsolved.length})</div>
        <div class="cf-inf-row">${unsolvedHtml}</div>
      </div>
    `;
    box.querySelector("#cf-inf-charts-refresh").addEventListener("click", () => loadProfileSubmissions(true));
  }

  function barRowHtml(label, count, max) {
    const pct = Math.round((count / max) * 100);
    return `
      <div class="cf-inf-bar-row">
        <span title="${escapeHtml(label)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(label)}</span>
        <div class="cf-inf-bar-track"><div class="cf-inf-bar-fill" style="width:${pct}%"></div></div>
        <span style="text-align:right;">${count}</span>
      </div>
    `;
  }

  /* ---- Compare Users on Rating Graph ---- */
  function renderCompareUsersBox() {
    if (document.querySelector("#cf-inf-compare-box")) return;
    const graphAnchor = document.querySelector("#usersRatingGraphPlaceholder")?.closest(".roundbox")
      || document.querySelector("#pageContent");
    if (!graphAnchor) return;

    const box = document.createElement("section");
    box.id = "cf-inf-compare-box";
    box.className = "cf-inf-box";
    box.innerHTML = `
      <div class="cf-inf-box-header">
        <span>📈 Compare Users Rating Graph</span>
        <span class="cf-inf-muted">Overlay handles against ${escapeHtml(profileHandle)}</span>
      </div>
      <div class="cf-inf-row">
        <input id="cf-inf-compare-input" class="cf-inf-input" placeholder="Handles to compare (e.g. tourist, Benq)" />
        <button id="cf-inf-compare-btn" type="button" class="cf-inf-btn cf-inf-btn-primary">Compare</button>
      </div>
      <div id="cf-inf-compare-chart" class="cf-inf-muted">Add handles above and click Compare to plot rating histories.</div>
    `;
    graphAnchor.after(box);

    const input = box.querySelector("#cf-inf-compare-input");
    input.value = (settings.cfCompareHandles || []).join(", ");

    const runCompare = async () => {
      const others = CFInfinitySettings.parseHandleList(input.value).slice(0, 5);
      settings.cfCompareHandles = others;
      await CFInfinitySettings.saveSettings({ cfCompareHandles: others });
      await plotCompareChart([profileHandle, ...others], box.querySelector("#cf-inf-compare-chart"));
    };

    box.querySelector("#cf-inf-compare-btn").addEventListener("click", runCompare);
    if ((settings.cfCompareHandles || []).length > 0) {
      runCompare();
    }
  }

  async function plotCompareChart(handles, container) {
    const unique = [...new Set(handles.map((h) => h.trim()).filter(Boolean))];
    if (unique.length === 0) return;
    container.textContent = "Loading rating histories...";

    try {
      const series = await Promise.all(
        unique.map(async (h) => {
          try {
            const res = await CFInfinitySettings.fetchCfApiWithCache(
              `cfInfUserRating_${h.toLowerCase()}`,
              `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(h)}`,
              15 * 60 * 1000
            );
            return { handle: h, history: res.data || [] };
          } catch {
            return { handle: h, history: [] };
          }
        })
      );

      const nonEmpty = series.filter((s) => s.history.length > 0);
      if (nonEmpty.length === 0) {
        container.textContent = "No rated contest history found for these handles.";
        return;
      }

      const allPoints = nonEmpty.flatMap((s) => s.history);
      const minTime = Math.min(...allPoints.map((p) => p.ratingUpdateTimeSeconds));
      const maxTime = Math.max(...allPoints.map((p) => p.ratingUpdateTimeSeconds));
      const minRating = Math.min(...allPoints.map((p) => p.newRating)) - 100;
      const maxRating = Math.max(...allPoints.map((p) => p.newRating)) + 100;
      const timeSpan = Math.max(1, maxTime - minTime);
      const ratingSpan = Math.max(100, maxRating - minRating);
      const colors = ["#10b981", "#3b82f6", "#f59e0b", "#ec4899", "#8b5cf6", "#ef4444"];

      const legend = nonEmpty.map((s, idx) => {
        const last = s.history[s.history.length - 1];
        return `<span class="cf-inf-chip" style="border-left:3px solid ${colors[idx % colors.length]}">${escapeHtml(s.handle)}: ${last.newRating}</span>`;
      }).join(" ");

      const paths = nonEmpty.map((s, idx) => {
        const color = colors[idx % colors.length];
        const pts = s.history.map((p) => {
          const x = 44 + ((p.ratingUpdateTimeSeconds - minTime) / timeSpan) * 536;
          const y = 165 - ((p.newRating - minRating) / ratingSpan) * 145;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(" ");
        return `<polyline fill="none" stroke="${color}" stroke-width="2" points="${pts}" />`;
      }).join("");

      container.innerHTML = `
        <div class="cf-inf-row">${legend}</div>
        <svg class="cf-inf-svg" viewBox="0 0 600 185" aria-label="User rating comparison chart">
          <text x="6" y="24" fill="currentColor" font-size="10" opacity="0.65">${Math.round(maxRating)}</text>
          <text x="6" y="168" fill="currentColor" font-size="10" opacity="0.65">${Math.round(minRating)}</text>
          <line x1="44" y1="20" x2="580" y2="20" stroke="currentColor" stroke-opacity="0.12" />
          <line x1="44" y1="165" x2="580" y2="165" stroke="currentColor" stroke-opacity="0.2" />
          ${paths}
        </svg>
      `;
    } catch (error) {
      container.innerHTML = `${escapeHtml(error.message)} <button type="button" class="cf-inf-btn" id="cf-inf-compare-retry">Retry</button>`;
      container.querySelector("#cf-inf-compare-retry")?.addEventListener("click", () => plotCompareChart(handles, container));
    }
  }

  /* ---- Friends Online Sidebar + Import CF Friends ---- */
  async function renderFriendsOnlineSidebar(forceRefresh = false) {
    const sidebar = document.querySelector("#sidebar");
    if (!sidebar) return;

    let box = document.querySelector("#cf-inf-friends-online");
    if (!box) {
      box = document.createElement("div");
      box.id = "cf-inf-friends-online";
      box.className = "cf-inf-box";
      sidebar.prepend(box);
    }

    const friends = settings.cfFriends || [];
    box.innerHTML = `
      <div class="cf-inf-box-header">
        <span>🟢 Friends Online (${friends.length})</span>
        <button id="cf-inf-friends-refresh" type="button" class="cf-inf-btn">↻</button>
      </div>
      <div id="cf-inf-friends-online-body" class="cf-inf-muted">
        ${friends.length ? "Checking online status..." : "No friends tracked yet."}
      </div>
      <div class="cf-inf-row" style="margin-top:8px;margin-bottom:0;">
        <button id="cf-inf-import-friends" type="button" class="cf-inf-btn">Import CF Friends</button>
        <span id="cf-inf-friends-ts" class="cf-inf-muted"></span>
      </div>
    `;

    box.querySelector("#cf-inf-friends-refresh").addEventListener("click", () => renderFriendsOnlineSidebar(true));
    box.querySelector("#cf-inf-import-friends").addEventListener("click", () => importCodeforcesFriends(box));

    if (friends.length === 0) return;

    try {
      const { data: users, fetchedAt } = await CFInfinitySettings.fetchCfApiWithCache(
        `cfInfFriendsOnline_${friends.join("_").toLowerCase()}`,
        `https://codeforces.com/api/user.info?handles=${friends.map(encodeURIComponent).join(";")}`,
        2 * 60 * 1000,
        forceRefresh
      );
      const nowSec = Math.floor(Date.now() / 1000);
      const body = box.querySelector("#cf-inf-friends-online-body");
      box.querySelector("#cf-inf-friends-ts").textContent = CFInfinitySettings.formatRelativeTime(fetchedAt);

      const online = users.filter((u) => nowSec - (u.lastOnlineTimeSeconds || 0) <= 5 * 60);
      const offline = users.filter((u) => nowSec - (u.lastOnlineTimeSeconds || 0) > 5 * 60);

      const rows = [
        ...online.map((u) => `<div class="cf-inf-row"><span class="cf-inf-chip">● ${escapeHtml(u.handle)}</span><span class="cf-inf-muted">Online now</span></div>`),
        ...offline.slice(0, 8).map((u) => {
          const minsAgo = Math.max(1, Math.round((nowSec - (u.lastOnlineTimeSeconds || nowSec)) / 60));
          const agoText = minsAgo < 60 ? `${minsAgo}m ago` : minsAgo < 1440 ? `${Math.round(minsAgo / 60)}h ago` : `${Math.round(minsAgo / 1440)}d ago`;
          return `<div class="cf-inf-row"><span class="cf-inf-chip cf-inf-chip-muted">○ ${escapeHtml(u.handle)}</span><span class="cf-inf-muted">${agoText}</span></div>`;
        })
      ];
      body.innerHTML = rows.join("") || "No tracked friends found.";
    } catch (error) {
      box.querySelector("#cf-inf-friends-online-body").innerHTML = `${escapeHtml(error.message)} <button type="button" class="cf-inf-btn" id="cf-inf-friends-retry">Retry</button>`;
      box.querySelector("#cf-inf-friends-retry")?.addEventListener("click", () => renderFriendsOnlineSidebar(true));
    }
  }

  async function importCodeforcesFriends(box) {
    const ok = window.confirm(
      "Import your Codeforces friends list from your signed-in Codeforces session? This reads https://codeforces.com/friends locally and merges handles into your tracked friends."
    );
    if (!ok) return;

    const body = box.querySelector("#cf-inf-friends-online-body");
    body.textContent = "Reading Codeforces friends page...";
    try {
      const res = await fetch("https://codeforces.com/friends", { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      if (/Enter\s*\|\s*Codeforces/i.test(html) && !/My friends/i.test(html)) {
        throw new Error("Please sign in to Codeforces in this browser to import your friends.");
      }
      const doc = new DOMParser().parseFromString(html, "text/html");
      const imported = [...doc.querySelectorAll("table.tablesorter a.rated-user, .datatable a.rated-user")]
        .map((a) => a.textContent.trim())
        .filter(Boolean);

      if (imported.length === 0) {
        throw new Error("No friends found on your Codeforces friends page.");
      }

      const merged = CFInfinitySettings.parseHandleList([...(settings.cfFriends || []), ...imported]);
      settings.cfFriends = merged;
      await CFInfinitySettings.saveSettings({ cfFriends: merged });
      renderFriendsOnlineSidebar(true);
    } catch (error) {
      body.textContent = error.message;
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
