(() => {
  const contestMatch = location.pathname.match(/^\/contest\/(\d+)/);
  if (!contestMatch) return;
  const contestId = Number(contestMatch[1]);
  const isStandingsPage = /^\/contest\/\d+\/standings/.test(location.pathname);

  let settings = { ...CFInfinitySettings.DEFAULTS };
  let predictionsCache = null; // { map, isOfficial, fetchedAt }
  let liveGraphTimer = null;

  function applyListTagSetting(hide) {
    document.documentElement.dataset.cfHideListTag = hide ? "true" : "false";
  }

  async function init() {
    settings = await CFInfinitySettings.getSettings();
    applyListTagSetting(settings.cfHideListTag);

    if (chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync") return;
        let needsStandingsRefresh = false;
        for (const [key, change] of Object.entries(changes)) {
          if (key in settings) {
            settings[key] = change.newValue;
            if (key === "cfHideListTag") applyListTagSetting(Boolean(change.newValue));
            if (key === "cfPerfColumn" || key === "cfDeltaColumn" || key === "cfRankUpColumn") {
              needsStandingsRefresh = true;
            }
          }
        }
        if (needsStandingsRefresh && isStandingsPage) {
          applyStandingsColumns();
        }
      });
    }

    if (settings.cfHackStandings) {
      injectHackStandingsTab();
    }

    if (isStandingsPage) {
      if (settings.cfOrgCountryStandings) {
        injectOrgCountryTabs();
      }
      if (settings.cfLiveRatingGraph) {
        renderLiveRatingGraphBox();
      }
      if (settings.cfPerfColumn || settings.cfDeltaColumn || settings.cfRankUpColumn) {
        await applyStandingsColumns();
      }
    }
  }

  async function getRatedUserMap() {
    const res = await CFInfinitySettings.fetchCfApiWithCache(
      "cfInfRatedListV2",
      "https://codeforces.com/api/user.ratedList?activeOnly=false&includeRetired=true",
      6 * 60 * 60 * 1000
    );
    const map = new Map();
    for (const u of res.data || []) {
      map.set(u.handle.toLowerCase(), {
        rating: u.rating,
        organization: u.organization || "",
        country: u.country || ""
      });
    }
    return map;
  }

  async function getContestPredictions(forceRefresh = false) {
    if (predictionsCache && !forceRefresh) return predictionsCache;

    // 1. Check if official ratingChanges are already published
    try {
      const official = await CFInfinitySettings.fetchCfApiWithCache(
        `cfInfRatingChanges_${contestId}`,
        `https://codeforces.com/api/contest.ratingChanges?contestId=${contestId}`,
        15 * 60 * 1000,
        forceRefresh
      );
      if (Array.isArray(official.data) && official.data.length > 0) {
        const map = new Map();
        for (const c of official.data) {
          map.set(c.handle.toLowerCase(), {
            handle: c.handle,
            rank: c.rank,
            rating: c.oldRating,
            delta: c.newRating - c.oldRating,
            newRating: c.newRating,
            performance: c.oldRating + (c.newRating - c.oldRating) * 2
          });
        }
        predictionsCache = { map, isOfficial: true, fetchedAt: official.fetchedAt };
        return predictionsCache;
      }
    } catch {
      // Contest is live, unrated, or unsupported format; fall through to estimate
    }

    // 2. Live/unofficial Elo estimate
    const [standingsRes, ratedMap] = await Promise.all([
      CFInfinitySettings.fetchCfApiWithCache(
        `cfInfStandings_${contestId}`,
        `https://codeforces.com/api/contest.standings?contestId=${contestId}&from=1&count=10000&showUnofficial=false`,
        60 * 1000,
        forceRefresh
      ),
      getRatedUserMap()
    ]);

    const contestants = (standingsRes.data?.rows || [])
      .filter((row) => row.party?.members?.length === 1)
      .map((row) => {
        const handle = row.party.members[0].handle || "";
        const info = ratedMap.get(handle.toLowerCase());
        return {
          handle,
          rank: row.rank,
          rating: info ? info.rating : 1400
        };
      });

    const map = CFRatingCalc.predictContestRatings(contestants);
    predictionsCache = { map, isOfficial: false, fetchedAt: standingsRes.fetchedAt };
    return predictionsCache;
  }

  async function applyStandingsColumns() {
    const table = document.querySelector("table.standings");
    if (!table) return;

    const showPerf = Boolean(settings.cfPerfColumn);
    const showDelta = Boolean(settings.cfDeltaColumn);
    const showRankUp = Boolean(settings.cfRankUpColumn);

    let predResult = null;
    if (showPerf || showDelta) {
      try {
        predResult = await getContestPredictions();
      } catch (error) {
        console.warn("CF Infinity standings prediction error:", error.message);
      }
    }

    if (showDelta) {
      table.querySelectorAll(".contest-pulse-cell").forEach((el) => {
        el.style.display = "none";
      });
    }

    const rows = [...table.querySelectorAll("tr")];
    if (rows.length < 2) return;

    const headerRow = rows[0];
    const isOfficial = predResult?.isOfficial;
    const modeLabel = isOfficial ? "Final" : "Estimate";
    syncColumnHeader(headerRow, "cf-inf-perf-head", "Π", showPerf, `Performance rating (${modeLabel})`);
    syncColumnHeader(headerRow, "cf-inf-delta-head", isOfficial ? "Δ" : "Est. Δ", showDelta, `Rating change (${modeLabel})`);
    syncColumnHeader(headerRow, "cf-inf-rankup-head", "⮭", showRankUp, "Points needed for next rank");

    const dataRows = rows.slice(1);
    const parsedForRankUp = dataRows.map((row) => {
      const cells = [...row.querySelectorAll("td")];
      const rankText = cells[0]?.textContent?.trim() || "";
      const rankMatch = rankText.match(/^(\d+)/);
      const rank = rankMatch ? Number(rankMatch[1]) : NaN;
      const ptsCell = cells.find(
        (td) => td.classList.contains("standings-result-total") ||
          (/^\s*\d+(?:\.\d+)?\s*$/.test(td.textContent) && td !== cells[0])
      );
      const points = ptsCell ? Number(ptsCell.textContent.trim()) : NaN;
      return { rank, points };
    });
    const rankUpMap = showRankUp ? CFRatingCalc.computeRankUpInfo(parsedForRankUp) : new Map();

    dataRows.forEach((row, idx) => {
      const handleLink = row.querySelector("a.rated-user, td.contestant-cell a");
      const handle = handleLink ? handleLink.textContent.trim() : "";
      const pred = predResult?.map && handle ? predResult.map.get(handle.toLowerCase()) : null;

      syncColumnCell(
        row,
        "cf-inf-col-perf",
        showPerf ? (pred ? String(pred.performance) : "—") : null,
        "",
        pred ? `${modeLabel} performance` : "Unrated or team participant"
      );

      let deltaText = null;
      let deltaClass = "";
      if (showDelta) {
        if (pred) {
          deltaText = `${pred.delta >= 0 ? "+" : ""}${pred.delta}`;
          deltaClass = pred.delta >= 0 ? "cf-inf-delta-pos" : "cf-inf-delta-neg";
        } else {
          deltaText = "—";
        }
      }
      syncColumnCell(
        row,
        "cf-inf-col-delta",
        deltaText,
        deltaClass,
        pred ? `${modeLabel} rating change` : "Unrated or team participant"
      );

      let rankUpText = null;
      if (showRankUp) {
        const ru = rankUpMap.get(idx);
        rankUpText = ru ? (ru.pointsNeeded === 0 ? "Top" : `+${ru.pointsNeeded} → #${ru.targetRank}`) : "—";
      }
      syncColumnCell(row, "cf-inf-col-rankup", rankUpText);
    });
  }

  function syncColumnHeader(headerRow, cls, text, visible, title) {
    let th = headerRow.querySelector(`th.${cls}`);
    if (!visible) {
      if (th) th.remove();
      return;
    }
    if (!th) {
      th = document.createElement("th");
      th.className = cls;
      headerRow.append(th);
    }
    th.textContent = text;
    th.title = title;
  }

  function syncColumnCell(row, cls, text, extraClass = "", title = "") {
    let td = row.querySelector(`td.${cls}`);
    if (text === null) {
      if (td) td.remove();
      return;
    }
    if (!td) {
      td = document.createElement("td");
      row.append(td);
    }
    td.className = `${cls}${extraClass ? ` ${extraClass}` : ""}`;
    td.textContent = text;
    if (title) td.title = title;
  }

  /* ---- Live Rating Graph with Rivals ---- */
  async function renderLiveRatingGraphBox() {
    if (document.querySelector("#cf-inf-live-graph")) return;
    const container = document.querySelector("#pageContent .datatable") || document.querySelector("#pageContent");
    if (!container) return;

    const box = document.createElement("section");
    box.id = "cf-inf-live-graph";
    box.className = "cf-inf-box";
    box.innerHTML = `
      <div class="cf-inf-box-header">
        <span>📈 Live Rating Graph & Rivals <span id="cf-inf-live-badge" class="cf-inf-chip cf-inf-chip-muted">Estimate</span></span>
        <div class="cf-inf-row" style="margin:0;">
          <span id="cf-inf-live-ts" class="cf-inf-muted"></span>
          <button id="cf-inf-live-refresh" type="button" class="cf-inf-btn">↻ Refresh</button>
        </div>
      </div>
      <div class="cf-inf-row">
        <input id="cf-inf-rivals-input" class="cf-inf-input" placeholder="Rival handles (comma separated, up to 5)" />
        <button id="cf-inf-rivals-save" type="button" class="cf-inf-btn cf-inf-btn-primary">Update Rivals</button>
      </div>
      <div id="cf-inf-live-graph-body" class="cf-inf-muted">Loading live predictions...</div>
    `;
    container.before(box);

    const input = box.querySelector("#cf-inf-rivals-input");
    input.value = (settings.cfRivals || []).join(", ");

    const refresh = (force = false) => updateLiveGraphBody(
      box.querySelector("#cf-inf-live-graph-body"),
      box.querySelector("#cf-inf-live-badge"),
      box.querySelector("#cf-inf-live-ts"),
      force
    );

    box.querySelector("#cf-inf-live-refresh").addEventListener("click", () => refresh(true));
    box.querySelector("#cf-inf-rivals-save").addEventListener("click", async () => {
      const rivals = CFInfinitySettings.parseHandleList(input.value).slice(0, 5);
      settings.cfRivals = rivals;
      input.value = rivals.join(", ");
      await CFInfinitySettings.saveSettings({ cfRivals: rivals });
      await refresh(false);
    });

    await refresh(false);

    if (settings.cfAutoRefreshLiveGraph && !predictionsCache?.isOfficial) {
      clearInterval(liveGraphTimer);
      liveGraphTimer = setInterval(() => {
        if (!document.hidden && !predictionsCache?.isOfficial) refresh(true);
      }, 90 * 1000);
    }
  }

  async function updateLiveGraphBody(target, badgeEl, tsEl, forceRefresh = false) {
    try {
      const { map: predictions, isOfficial, fetchedAt } = await getContestPredictions(forceRefresh);
      if (badgeEl) {
        badgeEl.textContent = isOfficial ? "Final Official" : "Estimate";
        badgeEl.className = isOfficial ? "cf-inf-chip" : "cf-inf-chip cf-inf-chip-warn";
      }
      if (tsEl) {
        tsEl.textContent = `Updated ${CFInfinitySettings.formatRelativeTime(fetchedAt)}`;
      }

      const { codeforcesHandle = "" } = await chrome.storage.sync.get({ codeforcesHandle: "" });
      const tracked = [codeforcesHandle, ...(settings.cfRivals || [])]
        .map((h) => h.trim())
        .filter(Boolean);

      if (tracked.length === 0) {
        target.textContent = "Set your Codeforces handle in Contest Pulse or add up to 5 rivals above.";
        return;
      }

      const items = tracked.map((handle) => {
        const pred = predictions.get(handle.toLowerCase());
        return {
          handle,
          found: Boolean(pred),
          oldRating: pred ? pred.rating : null,
          newRating: pred ? pred.newRating : null,
          delta: pred ? pred.delta : null,
          rank: pred ? pred.rank : null,
          perf: pred ? pred.performance : null
        };
      });

      const foundItems = items.filter((i) => i.found);
      if (foundItems.length === 0) {
        target.textContent = `None of [${tracked.join(", ")}] appear in official rated standings for this contest.`;
        return;
      }

      const minR = Math.min(...foundItems.flatMap((i) => [i.oldRating, i.newRating])) - 60;
      const maxR = Math.max(...foundItems.flatMap((i) => [i.oldRating, i.newRating])) + 60;
      const span = Math.max(100, maxR - minR);
      const colors = ["#10b981", "#3b82f6", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4"];

      const rowsHtml = items
        .map((item, idx) => {
          if (!item.found) {
            return `<span class="cf-inf-chip cf-inf-chip-muted">${escapeHtml(item.handle)}: unrated/absent</span>`;
          }
          const sign = item.delta >= 0 ? "+" : "";
          const cls = item.delta >= 0 ? "cf-inf-chip" : "cf-inf-chip cf-inf-chip-warn";
          return `<span class="${cls}" style="border-left: 3px solid ${colors[idx % colors.length]}">
            ${escapeHtml(item.handle)} (#${item.rank}): ${item.oldRating} → <b>${item.newRating}</b> (${sign}${item.delta}, Π ${item.perf})
          </span>`;
        })
        .join(" ");

      const svgLines = foundItems
        .map((item, idx) => {
          const y1 = 120 - ((item.oldRating - minR) / span) * 100;
          const y2 = 120 - ((item.newRating - minR) / span) * 100;
          const color = colors[idx % colors.length];
          return `
            <line x1="60" y1="${y1.toFixed(1)}" x2="460" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="2.5" />
            <circle cx="60" cy="${y1.toFixed(1)}" r="4" fill="${color}" />
            <circle cx="460" cy="${y2.toFixed(1)}" r="4.5" fill="${color}" />
            <text x="468" y="${(y2 + 4).toFixed(1)}" fill="currentColor" font-size="11">${escapeHtml(item.handle)} (${item.newRating})</text>
          `;
        })
        .join("");

      target.innerHTML = `
        <div class="cf-inf-row">${rowsHtml}</div>
        <svg class="cf-inf-svg" viewBox="0 0 600 140" aria-label="Live rating prediction comparison">
          <text x="12" y="20" fill="currentColor" font-size="10" opacity="0.65">${Math.round(maxR)}</text>
          <text x="12" y="125" fill="currentColor" font-size="10" opacity="0.65">${Math.round(minR)}</text>
          <line x1="60" y1="15" x2="60" y2="125" stroke="currentColor" stroke-opacity="0.2" />
          <line x1="460" y1="15" x2="460" y2="125" stroke="currentColor" stroke-opacity="0.2" />
          <text x="48" y="136" fill="currentColor" font-size="10" opacity="0.7">Before</text>
          <text x="440" y="136" fill="currentColor" font-size="10" opacity="0.7">${isOfficial ? "Final" : "Estimate"}</text>
          ${svgLines}
        </svg>
      `;
    } catch (error) {
      target.innerHTML = `<span>${escapeHtml(error.message)}</span> <button type="button" class="cf-inf-btn" id="cf-inf-live-retry">Retry</button>`;
      target.querySelector("#cf-inf-live-retry")?.addEventListener("click", () => {
        updateLiveGraphBody(target, badgeEl, tsEl, true);
      });
    }
  }

  /* ---- Hack Standings Tab ---- */
  function injectHackStandingsTab() {
    const menu = document.querySelector(".second-level-menu-list");
    if (!menu || menu.querySelector("#cf-inf-hack-tab")) return;

    const li = document.createElement("li");
    li.id = "cf-inf-hack-tab";
    const a = document.createElement("a");
    a.href = "#cf-hack-standings";
    a.textContent = "Hack standings";
    a.addEventListener("click", (e) => {
      e.preventDefault();
      showHackStandingsView(false);
    });
    li.append(a);
    menu.append(li);
  }

  async function showHackStandingsView(forceRefresh = false) {
    const pageContent = document.querySelector("#pageContent");
    if (!pageContent) return;

    let panel = document.querySelector("#cf-inf-hack-panel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "cf-inf-hack-panel";
      panel.className = "cf-inf-box";
      pageContent.prepend(panel);
    }
    panel.innerHTML = `<div class="cf-inf-box-header"><span>⚔ Hack Standings</span><button type="button" class="cf-inf-btn" id="cf-inf-hack-close">Close</button></div><p class="cf-inf-muted">Loading contest hacks...</p>`;
    panel.querySelector("#cf-inf-hack-close").addEventListener("click", () => panel.remove());

    try {
      const { data: hacks, fetchedAt } = await CFInfinitySettings.fetchCfApiWithCache(
        `cfInfHacks_${contestId}`,
        `https://codeforces.com/api/contest.hacks?contestId=${contestId}`,
        2 * 60 * 1000,
        forceRefresh
      );
      const { hackers, mostHacked, problemIndices } = CFRatingCalc.computeHackStandings(hacks);

      if (hackers.length === 0) {
        panel.querySelector("p").textContent = "No hacks recorded for this contest yet.";
        return;
      }

      const problemHeaders = problemIndices.map((idx) => `<th>${escapeHtml(idx)}</th>`).join("");
      const hackerRows = hackers
        .slice(0, 100)
        .map((h, i) => {
          const probCells = problemIndices.map((idx) => `<td>${h.perProblem[idx] || 0}</td>`).join("");
          return `
            <tr>
              <td>${i + 1}</td>
              <td><a href="/profile/${encodeURIComponent(h.handle)}" target="_blank">${escapeHtml(h.handle)}</a></td>
              <td><strong>${h.points >= 0 ? `+${h.points}` : h.points}</strong></td>
              <td>+${h.successful} / -${h.unsuccessful}</td>
              ${probCells}
            </tr>
          `;
        })
        .join("");

      const hackedRows = mostHacked
        .slice(0, 20)
        .map((d, i) => `
          <tr>
            <td>${i + 1}</td>
            <td><a href="/profile/${encodeURIComponent(d.handle)}" target="_blank">${escapeHtml(d.handle)}</a></td>
            <td>${d.hackedCount}</td>
            <td>${Object.entries(d.problems).map(([k, v]) => `${escapeHtml(k)}:${v}`).join(", ")}</td>
          </tr>
        `)
        .join("");

      panel.innerHTML = `
        <div class="cf-inf-box-header">
          <span>⚔ Hack Standings (${hackers.length} hackers) · <small class="cf-inf-muted">Updated ${CFInfinitySettings.formatRelativeTime(fetchedAt)}</small></span>
          <div class="cf-inf-row" style="margin:0;">
            <button type="button" class="cf-inf-btn" id="cf-inf-hack-refresh">↻ Refresh</button>
            <button type="button" class="cf-inf-btn" id="cf-inf-hack-close">Close</button>
          </div>
        </div>
        <div style="overflow-x:auto; margin-bottom:12px;">
          <table class="cf-inf-table">
            <thead>
              <tr><th>#</th><th>Hacker</th><th>Points</th><th>+100 / -50</th>${problemHeaders}</tr>
            </thead>
            <tbody>${hackerRows}</tbody>
          </table>
        </div>
        ${mostHacked.length ? `
          <div class="cf-inf-box-header"><span>Most Hacked Contestants</span></div>
          <div style="overflow-x:auto;">
            <table class="cf-inf-table">
              <thead><tr><th>#</th><th>Contestant</th><th>Times Hacked</th><th>Problems</th></tr></thead>
              <tbody>${hackedRows}</tbody>
            </table>
          </div>
        ` : ""}
      `;
      panel.querySelector("#cf-inf-hack-close").addEventListener("click", () => panel.remove());
      panel.querySelector("#cf-inf-hack-refresh").addEventListener("click", () => showHackStandingsView(true));
    } catch (error) {
      panel.querySelector("p").innerHTML = `${escapeHtml(error.message)} <button type="button" class="cf-inf-btn" id="cf-inf-hack-retry">Retry</button>`;
      panel.querySelector("#cf-inf-hack-retry")?.addEventListener("click", () => showHackStandingsView(true));
    }
  }

  /* ---- College & Country Standings ---- */
  function injectOrgCountryTabs() {
    const menu = document.querySelector(".second-level-menu-list");
    if (!menu || menu.querySelector("#cf-inf-college-tab")) return;

    const addTab = (id, label, mode) => {
      const li = document.createElement("li");
      li.id = id;
      const a = document.createElement("a");
      a.href = `#cf-${mode}-standings`;
      a.textContent = label;
      a.addEventListener("click", (e) => {
        e.preventDefault();
        showFilteredStandings(mode);
      });
      li.append(a);
      menu.append(li);
    };

    addTab("cf-inf-college-tab", "College standings", "organization");
    addTab("cf-inf-country-tab", "Country standings", "country");
  }

  async function showFilteredStandings(mode) {
    const pageContent = document.querySelector("#pageContent");
    if (!pageContent) return;

    let panel = document.querySelector("#cf-inf-org-panel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "cf-inf-org-panel";
      panel.className = "cf-inf-box";
      pageContent.prepend(panel);
    }

    const title = mode === "organization" ? "🏫 College Standings" : "🌍 Country Standings";
    panel.innerHTML = `<div class="cf-inf-box-header"><span>${title}</span><button type="button" class="cf-inf-btn" id="cf-inf-org-close">Close</button></div><p class="cf-inf-muted">Loading standings...</p>`;
    panel.querySelector("#cf-inf-org-close").addEventListener("click", () => panel.remove());

    try {
      const { codeforcesHandle = "" } = await chrome.storage.sync.get({ codeforcesHandle: "" });
      if (!codeforcesHandle) {
        panel.querySelector("p").textContent = "Set your Codeforces handle in Contest Pulse first so we know your organization/country.";
        return;
      }

      const [userRes, standingsRes, ratedMap] = await Promise.all([
        CFInfinitySettings.fetchCfApiWithCache(
          `cfInfUserInfo_${codeforcesHandle.toLowerCase()}`,
          `https://codeforces.com/api/user.info?handles=${encodeURIComponent(codeforcesHandle)}`,
          10 * 60 * 1000
        ),
        CFInfinitySettings.fetchCfApiWithCache(
          `cfInfStandingsAll_${contestId}`,
          `https://codeforces.com/api/contest.standings?contestId=${contestId}&from=1&count=10000&showUnofficial=true`,
          2 * 60 * 1000
        ),
        getRatedUserMap()
      ]);

      const me = userRes.data?.[0];
      const targetValue = mode === "organization" ? (me?.organization || "") : (me?.country || "");
      if (!targetValue) {
        panel.querySelector("p").textContent = `Your Codeforces profile (${codeforcesHandle}) does not have a ${mode} set.`;
        return;
      }

      const matchingRows = (standingsRes.data?.rows || []).filter((row) => {
        const h = row.party?.members?.[0]?.handle;
        if (!h) return false;
        const info = ratedMap.get(h.toLowerCase());
        return info && info[mode] === targetValue;
      });

      if (matchingRows.length === 0) {
        panel.querySelector("p").textContent = `No participants found for ${targetValue}.`;
        return;
      }

      const bodyHtml = matchingRows.slice(0, 150).map((row, idx) => {
        const h = row.party.members[0].handle;
        return `
          <tr>
            <td>${idx + 1}</td>
            <td>#${row.rank}</td>
            <td><a href="/profile/${encodeURIComponent(h)}" target="_blank">${escapeHtml(h)}</a></td>
            <td>${row.points}</td>
            <td>${row.penalty}</td>
          </tr>
        `;
      }).join("");

      panel.innerHTML = `
        <div class="cf-inf-box-header">
          <span>${title} · ${escapeHtml(targetValue)} (${matchingRows.length})</span>
          <button type="button" class="cf-inf-btn" id="cf-inf-org-close">Close</button>
        </div>
        <div style="overflow-x:auto;">
          <table class="cf-inf-table">
            <thead><tr><th>Local #</th><th>Global #</th><th>Handle</th><th>Points</th><th>Penalty</th></tr></thead>
            <tbody>${bodyHtml}</tbody>
          </table>
        </div>
      `;
      panel.querySelector("#cf-inf-org-close").addEventListener("click", () => panel.remove());
    } catch (error) {
      panel.querySelector("p").innerHTML = `${escapeHtml(error.message)} <button type="button" class="cf-inf-btn" id="cf-inf-org-retry">Retry</button>`;
      panel.querySelector("#cf-inf-org-retry")?.addEventListener("click", () => showFilteredStandings(mode));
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
