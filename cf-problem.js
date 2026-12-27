(() => {
  const probMatch = location.pathname.match(/\/(?:problemset\/problem|contest\/\d+\/problem|gym\/\d+\/problem)\/?/);
  if (!probMatch) return;

  const contestMatch = location.pathname.match(/\/(?:problemset\/problem|contest|gym)\/(\d+)\/(?:problem\/)?([A-Za-z0-9]+)/);
  const contestId = contestMatch ? contestMatch[1] : "";
  const problemIndex = contestMatch ? contestMatch[2].toUpperCase() : "";
  const problemKey = `${contestId}-${problemIndex}`;

  const TEMPLATES = {
    "89": `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    return 0;\n}\n`,
    "31": `import sys\ninput = sys.stdin.readline\n\ndef solve():\n    pass\n\nif __name__ == "__main__":\n    solve()\n`,
    "70": `import sys\ninput = sys.stdin.readline\n\ndef solve():\n    pass\n\nif __name__ == "__main__":\n    solve()\n`,
    "87": `import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n    }\n}\n`,
    "75": `use std::io::{self, Read};\n\nfn main() {\n    let mut input = String::new();\n    io::stdin().read_to_string(&mut input).unwrap();\n}\n`
  };

  let settings = { ...CFInfinitySettings.DEFAULTS };
  let timerInterval = null;
  let elapsedSeconds = 0;
  let timerRunning = false;
  let pauseTimerFn = null;

  async function init() {
    settings = await CFInfinitySettings.getSettings();

    if (settings.cfHideTagsDifficulty) {
      hideTagsAndDifficulty();
    }
    if (settings.cfProgressBox || settings.cfProblemTimer || settings.cfSendToEditor) {
      renderProgressBox();
    }
    if (settings.cfFriendsSubmissions) {
      renderFriendsSubmissionsBox();
    }
    if (settings.cfCodeEditor) {
      renderCodeEditor();
    }
  }

  /* ---- Hide Tags & Difficulty with Click-to-Reveal ---- */
  function hideTagsAndDifficulty() {
    const sideboxes = [...document.querySelectorAll("#sidebar .roundbox.sidebox")];
    const tagBox = sideboxes.find((box) => /Problem tags/i.test(box.textContent || ""));
    if (!tagBox) return;

    const tagNodes = [...tagBox.querySelectorAll(".tag-box")];
    if (tagNodes.length === 0) return;

    const difficultyNodes = [];
    const regularTagNodes = [];
    for (const node of tagNodes) {
      if (/^\s*\*\d+\s*$/.test(node.textContent || "") || node.title === "Difficulty") {
        difficultyNodes.push(node);
      } else {
        regularTagNodes.push(node);
      }
    }

    const wrapHidden = (nodes, label) => {
      if (nodes.length === 0) return;
      nodes.forEach((n) => n.classList.add("cf-inf-hidden-node"));
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cf-inf-reveal-btn";
      btn.style.margin = "4px 4px 4px 0";
      btn.textContent = label;
      btn.addEventListener("click", () => {
        nodes.forEach((n) => n.classList.remove("cf-inf-hidden-node"));
        btn.remove();
      });
      nodes[0].parentElement.before(btn);
    };

    wrapHidden(difficultyNodes, "👁 Reveal difficulty");
    wrapHidden(regularTagNodes, `👁 Reveal tags (${regularTagNodes.length})`);
  }

  /* ---- Your Progress Box + Problem Timer + Send to Editor ---- */
  async function renderProgressBox() {
    const sidebar = document.querySelector("#sidebar");
    if (!sidebar || document.querySelector("#cf-inf-progress-box")) return;

    const box = document.createElement("div");
    box.id = "cf-inf-progress-box";
    box.className = "cf-inf-box";

    const timerHtml = settings.cfProblemTimer
      ? `
        <div class="cf-inf-row" style="margin-top:6px;">
          <span id="cf-inf-timer-display" style="font-weight:700;font-variant-numeric:tabular-nums;">⏱ 00:00</span>
          <button id="cf-inf-timer-toggle" type="button" class="cf-inf-btn">Start</button>
          <button id="cf-inf-timer-reset" type="button" class="cf-inf-btn">Reset</button>
        </div>
      `
      : "";

    const sendBtnHtml = settings.cfSendToEditor
      ? `<button id="cf-inf-send-editor" type="button" class="cf-inf-btn cf-inf-btn-primary" style="margin-top:4px;">⚡ Send to cph / CP Editor</button><div id="cf-inf-send-status" class="cf-inf-muted">Requires cph (VS Code) or CP Editor running locally.</div>`
      : "";

    box.innerHTML = `
      <div class="cf-inf-box-header">
        <span>🧩 Your Progress</span>
        <span id="cf-inf-progress-badge" class="cf-inf-chip cf-inf-chip-muted">Checking...</span>
      </div>
      <div id="cf-inf-progress-detail" class="cf-inf-muted">Problem ${escapeHtml(problemKey)}</div>
      ${timerHtml}
      ${sendBtnHtml}
    `;
    sidebar.prepend(box);

    if (settings.cfProblemTimer) {
      await setupTimer(box);
    }

    if (settings.cfProgressBox) {
      checkOwnProgress(
        box.querySelector("#cf-inf-progress-badge"),
        box.querySelector("#cf-inf-progress-detail")
      );
    } else {
      box.querySelector("#cf-inf-progress-badge").remove();
    }

    if (settings.cfSendToEditor) {
      box.querySelector("#cf-inf-send-editor").addEventListener("click", () => {
        sendProblemToEditor(box.querySelector("#cf-inf-send-status"));
      });
    }
  }

  async function checkOwnProgress(badgeEl, detailEl) {
    try {
      const { codeforcesHandle = "" } = await chrome.storage.sync.get({ codeforcesHandle: "" });
      if (!codeforcesHandle) {
        badgeEl.textContent = "No handle";
        detailEl.textContent = "Set your handle in Contest Pulse to track status.";
        return;
      }

      const res = await CFInfinitySettings.fetchCfApiWithCache(
        `cfInfUserStatus_${codeforcesHandle.toLowerCase()}`,
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(codeforcesHandle)}&from=1&count=1000`,
        60 * 1000
      );
      const subs = res.data || [];
      const matching = subs.filter(
        (s) => s.problem && String(s.problem.contestId) === String(contestId) && String(s.problem.index).toUpperCase() === problemIndex
      );
      const accepted = matching.find((s) => s.verdict === "OK");

      if (accepted) {
        badgeEl.className = "cf-inf-chip";
        badgeEl.textContent = "✓ Solved";
        detailEl.textContent = `${codeforcesHandle} solved this (${matching.length} submission${matching.length === 1 ? "" : "s"}).`;
        if (pauseTimerFn && timerRunning) {
          pauseTimerFn();
        }
      } else if (matching.length > 0) {
        badgeEl.className = "cf-inf-chip cf-inf-chip-warn";
        badgeEl.textContent = "Attempted";
        detailEl.textContent = `${matching.length} attempt${matching.length === 1 ? "" : "s"} by ${codeforcesHandle}.`;
      } else {
        badgeEl.className = "cf-inf-chip cf-inf-chip-muted";
        badgeEl.textContent = "Not attempted";
        detailEl.textContent = `No recent submissions by ${codeforcesHandle}.`;
      }
    } catch (error) {
      badgeEl.textContent = "Unavailable";
      detailEl.textContent = error.message;
    }
  }

  async function setupTimer(box) {
    const display = box.querySelector("#cf-inf-timer-display");
    const toggleBtn = box.querySelector("#cf-inf-timer-toggle");
    const resetBtn = box.querySelector("#cf-inf-timer-reset");
    const storageKey = `cfInfTimer_${problemKey}`;

    try {
      const saved = await chrome.storage.local.get(storageKey);
      if (Number.isFinite(saved[storageKey])) elapsedSeconds = saved[storageKey];
    } catch {
      // Ignore
    }

    const renderTime = () => {
      const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, "0");
      const secs = String(elapsedSeconds % 60).padStart(2, "0");
      display.textContent = `⏱ ${mins}:${secs}`;
    };

    const start = () => {
      if (timerRunning) return;
      timerRunning = true;
      toggleBtn.textContent = "Pause";
      toggleBtn.classList.add("active");
      timerInterval = setInterval(() => {
        elapsedSeconds += 1;
        renderTime();
        if (elapsedSeconds % 5 === 0) {
          chrome.storage.local.set({ [storageKey]: elapsedSeconds }).catch(() => {});
        }
      }, 1000);
    };

    const pause = () => {
      timerRunning = false;
      clearInterval(timerInterval);
      toggleBtn.textContent = "Start";
      toggleBtn.classList.remove("active");
      chrome.storage.local.set({ [storageKey]: elapsedSeconds }).catch(() => {});
    };

    pauseTimerFn = pause;

    toggleBtn.addEventListener("click", () => (timerRunning ? pause() : start()));
    resetBtn.addEventListener("click", () => {
      pause();
      elapsedSeconds = 0;
      renderTime();
      chrome.storage.local.set({ [storageKey]: 0 }).catch(() => {});
    });

    renderTime();
    if (settings.cfAutoStartTimer) start();
  }

  /* ---- Send to cph / CP Editor (Competitive Companion format) ---- */
  function extractSamples() {
    const inputs = [...document.querySelectorAll(".sample-test .input pre")];
    const outputs = [...document.querySelectorAll(".sample-test .output pre")];
    const tests = [];
    for (let i = 0; i < Math.min(inputs.length, outputs.length); i++) {
      tests.push({
        input: `${inputs[i].innerText.trim()}\n`,
        output: `${outputs[i].innerText.trim()}\n`
      });
    }
    return tests;
  }

  function sendProblemToEditor(statusEl) {
    const title = document.querySelector(".problem-statement .title")?.textContent?.trim() || problemKey;
    const tlText = document.querySelector(".problem-statement .time-limit")?.textContent || "2";
    const mlText = document.querySelector(".problem-statement .memory-limit")?.textContent || "256";
    const timeLimit = Math.round((parseFloat(tlText.replace(/[^0-9.]/g, "")) || 2) * 1000);
    const memoryLimit = Math.round(parseFloat(mlText.replace(/[^0-9.]/g, "")) || 256);

    const payload = {
      name: title,
      group: `Codeforces - Contest ${contestId}`,
      url: location.href,
      interactive: /interactive/i.test(document.querySelector(".problem-statement")?.textContent || ""),
      memoryLimit,
      timeLimit,
      tests: extractSamples(),
      testType: "single",
      input: { type: "stdin" },
      output: { type: "stdout" },
      languages: { java: { mainClass: "Main", taskClass: title.replace(/[^A-Za-z0-9]/g, "") || "Task" } },
      batch: { id: `cf-${contestId}`, size: 1 }
    };

    statusEl.textContent = "Sending to local editor...";
    chrome.runtime.sendMessage({ type: "SEND_TO_EDITOR", payload }, (response) => {
      if (chrome.runtime.lastError) {
        statusEl.textContent = `Editor unreachable: ${chrome.runtime.lastError.message}`;
        return;
      }
      if (response?.ok) {
        statusEl.textContent = `✓ Sent to editor (port ${response.deliveredPorts.join(", ")})`;
      } else {
        statusEl.textContent = response?.error || "Local receiver not found. Open cph or CP Editor and retry.";
      }
    });
  }

  /* ---- Friends' Submissions ---- */
  function renderFriendsSubmissionsBox() {
    const sidebar = document.querySelector("#sidebar");
    if (!sidebar || document.querySelector("#cf-inf-friends-sub-box")) return;

    const box = document.createElement("div");
    box.id = "cf-inf-friends-sub-box";
    box.className = "cf-inf-box";
    box.innerHTML = `
      <div class="cf-inf-box-header">
        <span>👥 Friends' Submissions</span>
        <button id="cf-inf-friends-sub-refresh" type="button" class="cf-inf-btn">↻</button>
      </div>
      <div id="cf-inf-friends-sub-list" class="cf-inf-muted">Loading...</div>
      <div id="cf-inf-friends-sub-ts" class="cf-inf-muted" style="margin-top:4px;"></div>
      <div class="cf-inf-row" style="margin-top:8px;margin-bottom:0;">
        <input id="cf-inf-friends-manage" class="cf-inf-input" placeholder="Manage handles (comma separated)" />
        <button id="cf-inf-friends-save" type="button" class="cf-inf-btn">Save</button>
      </div>
    `;
    sidebar.append(box);

    const input = box.querySelector("#cf-inf-friends-manage");
    input.value = (settings.cfFriends || []).join(", ");
    const listEl = box.querySelector("#cf-inf-friends-sub-list");
    const tsEl = box.querySelector("#cf-inf-friends-sub-ts");

    const refreshFriends = async (force = false) => {
      const friends = settings.cfFriends || [];
      if (friends.length === 0) {
        listEl.textContent = "Add friend handles below to see who solved this problem.";
        tsEl.textContent = "";
        return;
      }
      listEl.textContent = "Checking friends...";
      let latestFetch = 0;
      const results = await Promise.all(
        friends.slice(0, 10).map(async (handle) => {
          try {
            const res = await CFInfinitySettings.fetchCfApiWithCache(
              `cfInfUserStatus_${handle.toLowerCase()}`,
              `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=1000`,
              5 * 60 * 1000,
              force
            );
            latestFetch = Math.max(latestFetch, res.fetchedAt);
            const ok = (res.data || []).find(
              (s) => s.verdict === "OK" && String(s.problem?.contestId) === String(contestId) && String(s.problem?.index).toUpperCase() === problemIndex
            );
            return { handle, solved: Boolean(ok), subId: ok?.id };
          } catch {
            return { handle, solved: false, error: true };
          }
        })
      );

      if (latestFetch) {
        tsEl.textContent = `Updated ${CFInfinitySettings.formatRelativeTime(latestFetch)}`;
      }
      const solvedFriends = results.filter((r) => r.solved);
      if (solvedFriends.length === 0) {
        listEl.textContent = `None of your ${friends.length} tracked friends solved ${problemKey} recently.`;
      } else {
        listEl.innerHTML = solvedFriends
          .map((r) => `<a class="cf-inf-chip" href="https://codeforces.com/contest/${contestId}/submission/${r.subId}" target="_blank">✓ ${escapeHtml(r.handle)}</a>`)
          .join(" ");
      }
    };

    box.querySelector("#cf-inf-friends-sub-refresh").addEventListener("click", () => refreshFriends(true));
    box.querySelector("#cf-inf-friends-save").addEventListener("click", async () => {
      const next = CFInfinitySettings.parseHandleList(input.value);
      settings.cfFriends = next;
      input.value = next.join(", ");
      await CFInfinitySettings.saveSettings({ cfFriends: next });
      refreshFriends(false);
    });

    refreshFriends(false);
  }

  /* ---- In-Page Code Editor + Templates + Sample Testing + Custom Test + Confirmed Submit ---- */
  function renderCodeEditor() {
    const pageContent = document.querySelector("#pageContent");
    if (!pageContent || document.querySelector("#cf-inf-editor-box")) return;

    const samples = extractSamples();
    const sampleOptions = samples.length
      ? samples.map((_, i) => `<option value="${i}">Sample ${i + 1}</option>`).join("")
      : `<option value="0">Custom Input</option>`;

    const editor = document.createElement("section");
    editor.id = "cf-inf-editor-box";
    editor.className = "cf-inf-editor-box";
    editor.innerHTML = `
      <div class="cf-inf-box-header">
        <span>💻 Code Editor · Custom Test</span>
        <div class="cf-inf-row" style="margin:0;">
          <select id="cf-inf-lang" class="cf-inf-input" style="flex:0 0 auto;">
            <option value="89">C++20 (GCC 13-64)</option>
            <option value="31">Python 3.8</option>
            <option value="70">PyPy 3.10</option>
            <option value="87">Java 21</option>
            <option value="75">Rust 1.75</option>
          </select>
          <button id="cf-inf-load-tpl" type="button" class="cf-inf-btn">Template</button>
          <button id="cf-inf-dock-toggle" type="button" class="cf-inf-btn">Dock Side</button>
          <button id="cf-inf-run-custom" type="button" class="cf-inf-btn cf-inf-btn-primary">Custom Test</button>
          <button id="cf-inf-submit-btn" type="button" class="cf-inf-btn">Submit ↗</button>
        </div>
      </div>
      <textarea id="cf-inf-code-area" class="cf-inf-editor-textarea" spellcheck="false" placeholder="// Write your solution here..."></textarea>
      <div class="cf-inf-row" style="margin-top:8px;margin-bottom:4px;">
        <span class="cf-inf-muted">Sample Case:</span>
        <select id="cf-inf-sample-select" class="cf-inf-input" style="flex:0 0 auto;">${sampleOptions}</select>
      </div>
      <div class="cf-inf-io-grid">
        <div>
          <div class="cf-inf-muted">Sample Input</div>
          <textarea id="cf-inf-sample-in" class="cf-inf-io-textarea">${escapeHtml(samples[0]?.input || "")}</textarea>
        </div>
        <div>
          <div class="cf-inf-muted">Expected Output</div>
          <textarea id="cf-inf-sample-out" class="cf-inf-io-textarea" readonly>${escapeHtml(samples[0]?.output || "")}</textarea>
        </div>
      </div>
      <div id="cf-inf-editor-status" class="cf-inf-muted" style="margin-top:6px;">Code auto-saves locally per problem.</div>
    `;
    pageContent.append(editor);

    const langSelect = editor.querySelector("#cf-inf-lang");
    const codeArea = editor.querySelector("#cf-inf-code-area");
    const sampleSelect = editor.querySelector("#cf-inf-sample-select");
    const sampleIn = editor.querySelector("#cf-inf-sample-in");
    const sampleOut = editor.querySelector("#cf-inf-sample-out");
    const dockBtn = editor.querySelector("#cf-inf-dock-toggle");
    const statusEl = editor.querySelector("#cf-inf-editor-status");
    const codeKey = `cfInfCode_${problemKey}`;

    chrome.storage.local.get(codeKey, (items) => {
      if (typeof items[codeKey] === "string" && items[codeKey].length > 0) {
        codeArea.value = items[codeKey];
      } else {
        codeArea.value = TEMPLATES[langSelect.value] || "";
      }
    });

    codeArea.addEventListener("input", () => {
      chrome.storage.local.set({ [codeKey]: codeArea.value }).catch(() => {});
    });

    editor.querySelector("#cf-inf-load-tpl").addEventListener("click", () => {
      if (codeArea.value.trim() && !window.confirm("Replace current editor code with the selected language template?")) {
        return;
      }
      codeArea.value = TEMPLATES[langSelect.value] || "";
      chrome.storage.local.set({ [codeKey]: codeArea.value }).catch(() => {});
      statusEl.textContent = "Loaded language template.";
    });

    sampleSelect.addEventListener("change", () => {
      const idx = Number(sampleSelect.value) || 0;
      sampleIn.value = samples[idx]?.input || "";
      sampleOut.value = samples[idx]?.output || "";
    });

    const applyDock = (side) => {
      document.body.classList.toggle("cf-inf-editor-side", side);
      pageContent.classList.toggle("cf-inf-side-layout", side);
      document.body.classList.toggle("cf-inf-focus-mode", side && Boolean(settings.cfFocusMode));
      dockBtn.textContent = side ? "Dock Bottom" : "Dock Side";
      dockBtn.classList.toggle("active", side);
    };

    applyDock(settings.cfEditorDock === "side");

    dockBtn.addEventListener("click", async () => {
      const nextSide = !document.body.classList.contains("cf-inf-editor-side");
      settings.cfEditorDock = nextSide ? "side" : "bottom";
      applyDock(nextSide);
      await CFInfinitySettings.saveSettings({ cfEditorDock: settings.cfEditorDock });
    });

    editor.querySelector("#cf-inf-run-custom").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(codeArea.value);
        statusEl.textContent = "✓ Code copied to clipboard. Opening Codeforces Custom Test...";
      } catch {
        statusEl.textContent = "Opening Codeforces Custom Test...";
      }
      const targetUrl = contestId
        ? `https://codeforces.com/contest/${contestId}/customtest`
        : "https://codeforces.com/problemset/customtest";
      window.open(targetUrl, "_blank", "noopener");
    });

    editor.querySelector("#cf-inf-submit-btn").addEventListener("click", async () => {
      if (!codeArea.value.trim()) {
        statusEl.textContent = "Editor is empty. Write or paste code before submitting.";
        return;
      }
      const confirmed = window.confirm(
        `Submit solution for ${problemKey} on Codeforces? Your code will be copied to clipboard and the Codeforces Submit page will open.`
      );
      if (!confirmed) return;

      try {
        await navigator.clipboard.writeText(codeArea.value);
      } catch {
        // Clipboard permission optional
      }
      const submitUrl = contestId
        ? `https://codeforces.com/contest/${contestId}/submit/${problemIndex}`
        : "https://codeforces.com/problemset/submit";
      window.open(submitUrl, "_blank", "noopener");
    });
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
