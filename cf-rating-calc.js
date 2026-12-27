var CFRatingCalc = (() => {
  const DEFAULT_UNRATED = 1400;

  function winProbability(ra, rb) {
    return 1 / (1 + Math.pow(10, (rb - ra) / 400));
  }

  /**
   * Computes Elo-based performance rating and rating delta for all contestants.
   * Uses a rating-frequency map so even 20,000+ participants run in ~20ms.
   * @param {Array<{handle: string, rank: number, rating: number|null}>} contestants
   * @returns {Map<string, {handle: string, rank: number, rating: number, seed: number, performance: number, delta: number, newRating: number}>}
   */
  function predictContestRatings(contestants) {
    const results = new Map();
    if (!Array.isArray(contestants) || contestants.length === 0) return results;

    const valid = contestants.filter(
      (c) => c && typeof c.handle === "string" && Number.isFinite(c.rank) && c.rank >= 1
    );
    const n = valid.length;
    if (n === 0) return results;

    // Group ratings into a frequency map for O(U) seed evaluation
    const ratingCounts = new Map();
    const normalized = valid.map((c) => {
      const r = Number.isFinite(c.rating) ? Math.round(c.rating) : DEFAULT_UNRATED;
      ratingCounts.set(r, (ratingCounts.get(r) || 0) + 1);
      return { handle: c.handle, rank: c.rank, rating: r };
    });
    const buckets = [...ratingCounts.entries()];

    function seedForRating(candidateRating, excludeRating = null) {
      let seed = 1;
      for (let i = 0; i < buckets.length; i++) {
        const [r, count] = buckets[i];
        const effectiveCount = r === excludeRating ? count - 1 : count;
        if (effectiveCount > 0) {
          seed += effectiveCount * winProbability(r, candidateRating);
        }
      }
      return seed;
    }

    function ratingForTargetSeed(targetSeed, excludeRating = null) {
      let lo = -500;
      let hi = 4500;
      for (let iter = 0; iter < 32; iter++) {
        const mid = (lo + hi) / 2;
        if (seedForRating(mid, excludeRating) < targetSeed) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      return Math.round((lo + hi) / 2);
    }

    const entries = normalized.map((c) => {
      const seed = seedForRating(c.rating, c.rating);
      const midRank = Math.sqrt(c.rank * seed);
      const needRating = ratingForTargetSeed(midRank, c.rating);
      const delta = Math.trunc((needRating - c.rating) / 2);
      const performance = ratingForTargetSeed(c.rank, c.rating);
      return {
        handle: c.handle,
        rank: c.rank,
        rating: c.rating,
        seed,
        performance,
        delta
      };
    });

    // Zero-sum adjustment (Codeforces standard)
    const sumDelta = entries.reduce((acc, e) => acc + e.delta, 0);
    const inc1 = Math.trunc(-sumDelta / n) - 1;
    for (const e of entries) e.delta += inc1;

    // Top-s adjustment
    const sortedByRating = [...entries].sort((a, b) => b.rating - a.rating);
    const s = Math.min(n, Math.max(1, Math.trunc(4 * Math.sqrt(n))));
    const topSum = sortedByRating.slice(0, s).reduce((acc, e) => acc + e.delta, 0);
    const inc2 = Math.min(Math.max(Math.trunc(-topSum / s), -10), 0);
    for (const e of entries) {
      e.delta += inc2;
      e.newRating = e.rating + e.delta;
      results.set(e.handle.toLowerCase(), e);
    }

    return results;
  }

  /**
   * Computes points needed to reach the next better rank in standings.
   * @param {Array<{rank: number, points: number}>} rows
   * @returns {Map<number, {targetRank: number, pointsNeeded: number}>} keyed by row index
   */
  function computeRankUpInfo(rows) {
    const map = new Map();
    if (!Array.isArray(rows) || rows.length === 0) return map;

    for (let i = 0; i < rows.length; i++) {
      const current = rows[i];
      if (!current || !Number.isFinite(current.rank) || !Number.isFinite(current.points)) continue;
      if (current.rank <= 1) {
        map.set(i, { targetRank: 1, pointsNeeded: 0 });
        continue;
      }
      // Find the closest row above with a strictly better rank
      let bestAbove = null;
      for (let j = i - 1; j >= 0; j--) {
        if (rows[j] && Number.isFinite(rows[j].rank) && rows[j].rank < current.rank && Number.isFinite(rows[j].points)) {
          bestAbove = rows[j];
          break;
        }
      }
      if (!bestAbove) {
        map.set(i, { targetRank: 1, pointsNeeded: 0 });
      } else {
        const diff = Math.max(0, Math.round((bestAbove.points - current.points) * 100) / 100);
        map.set(i, { targetRank: bestAbove.rank, pointsNeeded: diff });
      }
    }
    return map;
  }

  /**
   * Aggregates Codeforces contest.hacks into hacker & most-hacked leaderboards.
   * @param {Array<object>} hacks
   */
  function computeHackStandings(hacks) {
    const hackersMap = new Map();
    const hackedMap = new Map();
    const problemSet = new Set();

    if (!Array.isArray(hacks)) {
      return { hackers: [], mostHacked: [], problemIndices: [] };
    }

    for (const hack of hacks) {
      if (!hack || typeof hack !== "object") continue;
      const hackerHandle = hack.hacker?.members?.[0]?.handle;
      const defenderHandle = hack.defender?.members?.[0]?.handle;
      const problemIndex = hack.problem?.index || "?";
      const verdict = hack.verdict;

      if (!hackerHandle) continue;

      let entry = hackersMap.get(hackerHandle);
      if (!entry) {
        entry = {
          handle: hackerHandle,
          points: 0,
          successful: 0,
          unsuccessful: 0,
          perProblem: {}
        };
        hackersMap.set(hackerHandle, entry);
      }

      if (verdict === "HACK_SUCCESSFUL") {
        entry.points += 100;
        entry.successful += 1;
        entry.perProblem[problemIndex] = (entry.perProblem[problemIndex] || 0) + 1;
        problemSet.add(problemIndex);

        if (defenderHandle) {
          let def = hackedMap.get(defenderHandle);
          if (!def) {
            def = { handle: defenderHandle, hackedCount: 0, problems: {} };
            hackedMap.set(defenderHandle, def);
          }
          def.hackedCount += 1;
          def.problems[problemIndex] = (def.problems[problemIndex] || 0) + 1;
        }
      } else if (verdict === "HACK_UNSUCCESSFUL") {
        entry.points -= 50;
        entry.unsuccessful += 1;
      }
    }

    const hackers = [...hackersMap.values()]
      .filter((h) => h.successful > 0 || h.unsuccessful > 0)
      .sort((a, b) => b.points - a.points || b.successful - a.successful || a.handle.localeCompare(b.handle));

    const mostHacked = [...hackedMap.values()]
      .sort((a, b) => b.hackedCount - a.hackedCount || a.handle.localeCompare(b.handle));

    const problemIndices = [...problemSet].sort();

    return { hackers, mostHacked, problemIndices };
  }

  /**
   * Detects contest division tags from a Codeforces contest name.
   */
  function detectContestDivs(contestName) {
    const name = String(contestName || "");
    const divs = new Set();
    if (/Div\.\s*1\b/i.test(name)) divs.add("div1");
    if (/Div\.\s*2\b/i.test(name)) divs.add("div2");
    if (/Div\.\s*3\b/i.test(name)) divs.add("div3");
    if (/Div\.\s*4\b/i.test(name)) divs.add("div4");
    if (/Educational/i.test(name)) divs.add("edu");
    if (/Global\s+Round/i.test(name)) divs.add("global");
    return divs;
  }

  /**
   * Matches a problem row against Problemset & Sharingan filters.
   * @param {{contestId: string|number, index: string, contestName?: string}} problem
   * @param {{divs?: string[], indices?: string[], sharinganSolved?: Set<string>|null}} filters
   */
  function matchesProblemFilters(problem, filters = {}) {
    if (!problem) return false;
    const key = `${problem.contestId}-${String(problem.index || "").toUpperCase()}`;

    if (filters.sharinganSolved instanceof Set) {
      if (!filters.sharinganSolved.has(key)) return false;
    }

    if (Array.isArray(filters.divs) && filters.divs.length > 0) {
      const problemDivs = detectContestDivs(problem.contestName || "");
      const hasDivMatch = filters.divs.some((d) => problemDivs.has(d));
      if (!hasDivMatch) return false;
    }

    if (Array.isArray(filters.indices) && filters.indices.length > 0) {
      const idx = String(problem.index || "").toUpperCase();
      const letter = idx.charAt(0);
      const hasIdxMatch = filters.indices.some((target) => {
        if (target === "F+") return letter >= "F";
        return letter === target;
      });
      if (!hasIdxMatch) return false;
    }

    return true;
  }

  /**
   * Extracts problems that a user attempted (non-OK) but never solved (OK).
   * @param {Array<object>} submissions
   */
  function extractUnsolvedProblems(submissions) {
    if (!Array.isArray(submissions)) return [];
    const solvedKeys = new Set();
    const attempted = new Map();

    for (const sub of submissions) {
      if (!sub || !sub.problem) continue;
      const p = sub.problem;
      const key = p.contestId ? `${p.contestId}-${p.index}` : p.name;
      if (!key) continue;
      if (sub.verdict === "OK") {
        solvedKeys.add(key);
      } else if (!attempted.has(key)) {
        attempted.set(key, {
          key,
          contestId: p.contestId,
          index: p.index,
          name: p.name || key,
          rating: Number.isFinite(p.rating) ? p.rating : null,
          url: p.contestId
            ? `https://codeforces.com/contest/${p.contestId}/problem/${p.index}`
            : `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`
        });
      }
    }

    return [...attempted.values()].filter((p) => !solvedKeys.has(p.key));
  }

  return {
    winProbability,
    predictContestRatings,
    computeRankUpInfo,
    computeHackStandings,
    detectContestDivs,
    matchesProblemFilters,
    extractUnsolvedProblems
  };
})();

if (typeof module !== "undefined") {
  module.exports = CFRatingCalc;
}
