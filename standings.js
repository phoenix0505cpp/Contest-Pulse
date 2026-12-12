(() => {
  const site = getSite();
  if (!site || !isContestStandingsPage(site)) return;

  function applyTheme(theme) {
    document.documentElement.dataset.contestPulseTheme = theme === "light" ? "light" : "dark";
  }

  chrome.storage.sync.get({ interfaceTheme: "dark" }, ({ interfaceTheme }) => {
    applyTheme(interfaceTheme);
  });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "sync" && changes.interfaceTheme) {
      applyTheme(changes.interfaceTheme.newValue);
    }
  });

  const notice = document.createElement("aside");
  notice.className = "contest-pulse-notice";
  notice.setAttribute("role", "status");
  const noticeTitle = document.createElement("strong");
  const noticeText = document.createElement("span");
  notice.append(noticeTitle, noticeText);
  setNotice("Contest Pulse", "Est. Δ is a rough rank-only estimate, not the site's official rating formula.");
  document.documentElement.append(notice);

  let updateTimer;
  let initialTimer;

  function scheduleUpdate() {
    clearTimeout(updateTimer);
    updateTimer = setTimeout(updateStandings, 250);
  }

  function updateStandings() {
    const tables = [...document.querySelectorAll("table, [role='table']")];
    let updated = false;
    for (const table of tables) {
      if (addEstimateColumn(table)) updated = true;
    }
    if (updated) {
      notice.hidden = false;
      setNotice(`Contest Pulse · ${site}`, "Est. Δ uses visible rank and field size only. Treat it as a rough estimate, not the official rating change.");
      clearTimeout(initialTimer);
    }
  }

  function addEstimateColumn(table) {
    const rows = [...table.querySelectorAll("tr, [role='row']")];
    if (rows.length < 3) return false;

    const headerRow = rows.find((row) =>
      [...row.querySelectorAll("th, td, [role='columnheader']")].some((cell) =>
        /rank|place|position|順位/i.test(cell.textContent.trim())
      )
    );
    if (!headerRow) return false;

    const headerCells = [...headerRow.querySelectorAll("th, td, [role='columnheader']")];
    if (!headerCells.length) return false;
    const rankIndex = Math.max(0, headerCells.findIndex((cell) =>
      /rank|place|position|順位/i.test(cell.textContent.trim())
    ));

    const rankedRows = rows
      .filter((row) => row !== headerRow)
      .map((row) => {
        const cells = [...row.querySelectorAll("th, td, [role='cell'], [role='gridcell']")];
        const rank = parseRank(cells[rankIndex]?.textContent);
        return { row, cells, rank };
      })
      .filter((entry) => entry.rank !== null);
    if (!rankedRows.length) return false;

    const participantCount = Math.max(
      rankedRows.length,
      ...rankedRows.map((entry) => entry.rank)
    );
    addCell(headerRow, "Est. Δ", true);
    for (const entry of rankedRows) {
      const estimate = estimateRankDelta(entry.rank, participantCount);
      if (estimate === null) continue;
      const label = `${estimate >= 0 ? "+" : ""}${estimate}`;
      const cell = addCell(entry.row, label, false);
      if (cell) {
        cell.dataset.delta = label;
        cell.title = `Approximate rank-only estimate for rank ${entry.rank} of ${participantCount}; not an official platform rating change.`;
        cell.setAttribute("aria-label", `Estimated rating change ${label}`);
      }
    }
    return true;
  }

  function addCell(row, text, isHeader) {
    const cells = [...row.querySelectorAll("th, td, [role='columnheader'], [role='cell'], [role='gridcell']")];
    let cell = cells.find((item) => item.dataset.contestPulse === "true");
    if (!cell) {
      cell = document.createElement(isHeader ? "th" : "td");
      if (row.getAttribute("role") === "row") {
        cell.setAttribute("role", isHeader ? "columnheader" : "cell");
      }
      cell.className = "contest-pulse-cell";
      cell.dataset.contestPulse = "true";
      if (isHeader) cell.classList.add("contest-pulse-head");
      row.append(cell);
    }
    if (cell.textContent !== text) cell.textContent = text;
    return cell;
  }

  function setNotice(title, text) {
    if (noticeTitle.textContent !== title) noticeTitle.textContent = title;
    if (noticeText.textContent !== text) noticeText.textContent = text;
  }

  function parseRank(value) {
    const match = value?.trim().match(/^#?\s*(\d+)/);
    if (!match) return null;
    const rank = Number(match[1]);
    return Number.isSafeInteger(rank) && rank > 0 ? rank : null;
  }

  function getSite() {
    const host = location.hostname;
    if (host === "codeforces.com") return "Codeforces";
    if (host === "atcoder.jp") return "AtCoder";
    if (host === "www.codechef.com") return "CodeChef";
    if (host === "leetcode.com") return "LeetCode";
    return null;
  }

  function isContestStandingsPage(name) {
    const path = location.pathname;
    if (name === "Codeforces") return /\/contest\/\d+\/standings\/?/.test(path);
    if (name === "AtCoder") return /\/contests\/[^/]+\/standings\/?/.test(path);
    if (name === "CodeChef") return /\/(?:rankings|contests\/[^/]+\/rankings)(?:\/|$)/.test(path);
    return name === "LeetCode" && /\/contest\/[^/]+\/ranking\/?/.test(path);
  }

  const observer = new MutationObserver(scheduleUpdate);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scheduleUpdate();
  initialTimer = setTimeout(() => {
    if (notice.isConnected && !notice.hidden) {
      setNotice(`Contest Pulse · ${site}`, "Open the contest's standings page to see rough rank-based estimates.");
    }
  }, 8000);
})();
