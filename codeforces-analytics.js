var CodeforcesAnalytics = (() => {
  const DEFAULT_LIMIT = 1000;

  function summarizeSubmissions(
    submissions,
    nowSeconds = Math.floor(Date.now() / 1000),
    submissionLimit = DEFAULT_LIMIT
  ) {
    if (!Array.isArray(submissions)) throw new TypeError("Submissions must be an array.");
    if (!Number.isFinite(nowSeconds) || !Number.isInteger(submissionLimit) || submissionLimit < 1) {
      throw new TypeError("Invalid analytics time or submission limit.");
    }

    const solved = new Map();
    const dailySolves = {};
    const dailyProblems = {};
    const topicCounts = new Map();
    const difficulty = { easy: 0, medium: 0, hard: 0, advanced: 0, unrated: 0 };
    const recentSubmissions = [];
    let acceptedSubmissions = 0;
    let coverageStart = Number.POSITIVE_INFINITY;

    for (const submission of submissions) {
      if (!submission || typeof submission !== "object") continue;
      const timestamp = Number(submission.creationTimeSeconds);
      if (Number.isFinite(timestamp) && timestamp > 0) coverageStart = Math.min(coverageStart, timestamp);

      if (recentSubmissions.length < 8) recentSubmissions.push(formatSubmission(submission));
      if (submission.verdict !== "OK") continue;
      acceptedSubmissions += 1;

      const problem = submission.problem;
      if (!problem || typeof problem !== "object") continue;
      const key = problemKey(problem);
      if (!key) continue;

      const solvedAt = Number(submission.creationTimeSeconds);
      const existing = solved.get(key);
      if (!existing) {
        const rating = Number(problem.rating);
        const tags = Array.isArray(problem.tags)
          ? [...new Set(problem.tags.filter((tag) => typeof tag === "string" && tag.trim()))]
          : [];
        solved.set(key, {
          key,
          name: typeof problem.name === "string" ? problem.name : key,
          url: problemUrl(problem),
          rating: Number.isFinite(rating) && rating > 0 ? rating : null,
          tags,
          solvedAt: Number.isFinite(solvedAt) && solvedAt > 0 ? solvedAt : null
        });
      } else if (Number.isFinite(solvedAt) && solvedAt > 0) {
        existing.solvedAt = existing.solvedAt === null
          ? solvedAt
          : Math.min(existing.solvedAt, solvedAt);
      }
    }

    for (const problem of solved.values()) {
      if (problem.rating === null) {
        difficulty.unrated += 1;
      } else if (problem.rating <= 1200) {
        difficulty.easy += 1;
      } else if (problem.rating <= 1800) {
        difficulty.medium += 1;
      } else if (problem.rating <= 2400) {
        difficulty.hard += 1;
      } else {
        difficulty.advanced += 1;
      }

      for (const tag of problem.tags) {
        topicCounts.set(tag, (topicCounts.get(tag) || 0) + 1);
      }
      if (problem.solvedAt !== null) {
        const date = utcDateKey(problem.solvedAt);
        dailySolves[date] = (dailySolves[date] || 0) + 1;
        if (!dailyProblems[date]) dailyProblems[date] = [];
        dailyProblems[date].push({
          key: problem.key,
          name: problem.name,
          url: problem.url,
          rating: problem.rating
        });
      }
    }

    const days = Object.keys(dailySolves).sort();
    const today = utcDateKey(nowSeconds);
    const dayBefore = addUtcDays(today, -1);
    const currentStart = dailySolves[today] ? today : dailySolves[dayBefore] ? dayBefore : null;
    const topicSummary = [...topicCounts]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

    return {
      submissionCount: submissions.length,
      acceptedSubmissions,
      solvedCount: solved.size,
      acceptanceRate: submissions.length
        ? Math.round(acceptedSubmissions / submissions.length * 100)
        : null,
      difficulty,
      topicCounts: topicSummary,
      dailySolves,
      dailyProblems,
      activeDays: days.length,
      currentStreak: currentStart ? countCurrentStreak(dailySolves, currentStart) : 0,
      longestStreak: countLongestStreak(days),
      last7Days: countPeriod(dailySolves, today, 7),
      thisMonth: countMonth(dailySolves, today),
      coverageStart: Number.isFinite(coverageStart) ? utcDateKey(coverageStart) : null,
      capped: submissions.length >= submissionLimit,
      recentSubmissions,
      generatedAt: nowSeconds
    };
  }

  function buildPracticeNote(summary) {
    if (!summary || summary.solvedCount === 0) {
      return "No accepted problems were found in the returned submission history yet.";
    }
    if (summary.topicCounts.length === 0) {
      return "Codeforces returned no topic tags for the accepted problems in this data window.";
    }
    if (summary.solvedCount < 10) {
      return `Your accepted history includes ${summary.solvedCount} unique problems. More tagged solves are needed before comparing topic coverage.`;
    }

    const leastSeen = [...summary.topicCounts].sort((a, b) => a.count - b.count || a.tag.localeCompare(b.tag))[0];
    const mostSeen = summary.topicCounts[0];
    return `Most observed practice: ${mostSeen.tag} (${mostSeen.count}). Least observed tag coverage: ${leastSeen.tag} (${leastSeen.count}). This describes your returned accepted-problem sample, not skill or weakness.`;
  }

  function problemKey(problem) {
    const index = typeof problem.index === "string" ? problem.index : "";
    if (problem.contestId !== undefined && index) return `${problem.contestId}/${index}`;
    if (typeof problem.problemsetName === "string" && index) {
      return `${problem.problemsetName}/${index}`;
    }
    return typeof problem.name === "string" && problem.name.trim()
      ? problem.name.trim()
      : null;
  }

  function problemUrl(problem) {
    if (problem.contestId === undefined || typeof problem.index !== "string") return null;
    const contestId = encodeURIComponent(String(problem.contestId));
    const index = encodeURIComponent(problem.index);
    return `https://codeforces.com/contest/${contestId}/problem/${index}`;
  }

  function formatSubmission(submission) {
    const problem = submission.problem && typeof submission.problem === "object"
      ? submission.problem
      : {};
    return {
      key: problemKey(problem),
      name: typeof problem.name === "string" ? problem.name : "Unknown problem",
      url: problemUrl(problem),
      verdict: typeof submission.verdict === "string" ? submission.verdict : "Unknown",
      language: typeof submission.programmingLanguage === "string"
        ? submission.programmingLanguage
        : "Unknown",
      rating: Number.isFinite(Number(problem.rating)) ? Number(problem.rating) : null,
      creationTimeSeconds: Number(submission.creationTimeSeconds)
    };
  }

  function hasUnresolvedEnglishTitles(summary) {
    return getSummaryProblems(summary).some((problem) =>
      problem.key && !problem.englishName && containsNonLatinLetters(problem.name)
    );
  }

  function applyEnglishProblemTitles(summary, catalogProblems) {
    if (!Array.isArray(catalogProblems)) {
      throw new TypeError("The Codeforces problem catalog must be an array.");
    }

    const englishNames = new Map();
    for (const problem of catalogProblems) {
      if (!problem || typeof problem !== "object") continue;
      const key = problemKey(problem);
      if (key && typeof problem.name === "string" && !containsNonLatinLetters(problem.name)) {
        englishNames.set(key, problem.name);
      }
    }

    let resolved = 0;
    for (const problem of getSummaryProblems(summary)) {
      if (!problem.key || !containsNonLatinLetters(problem.name)) continue;
      const englishName = englishNames.get(problem.key);
      if (englishName) {
        problem.englishName = englishName;
        resolved += 1;
      }
    }
    return resolved;
  }

  function applyEnglishProblemTitleMap(summary, titleMap) {
    if (!titleMap || typeof titleMap !== "object" || Array.isArray(titleMap)) {
      throw new TypeError("The English problem title map must be an object.");
    }

    let resolved = 0;
    for (const problem of getSummaryProblems(summary)) {
      const englishName = problem.key && titleMap[problem.key];
      if (
        !problem.englishName &&
        containsNonLatinLetters(problem.name) &&
        typeof englishName === "string" &&
        !containsNonLatinLetters(englishName)
      ) {
        problem.englishName = englishName;
        resolved += 1;
      }
    }
    return resolved;
  }

  function getEnglishProblemTitleMap(summary) {
    const titleMap = {};
    for (const problem of getSummaryProblems(summary)) {
      if (problem.key && problem.englishName) titleMap[problem.key] = problem.englishName;
    }
    return titleMap;
  }

  function displayProblemName(problem) {
    if (problem.englishName && !containsNonLatinLetters(problem.englishName)) {
      return problem.englishName;
    }
    if (!containsNonLatinLetters(problem.name)) return problem.name;

    const [contestOrSet, index] = (problem.key || "").split("/");
    if (index && /^\d+$/.test(contestOrSet)) {
      return `Problem ${index} (Contest ${contestOrSet})`;
    }
    if (index && contestOrSet) return `Problem ${index} (${contestOrSet} problemset)`;
    return "Codeforces problem";
  }

  function getSummaryProblems(summary) {
    if (!summary || typeof summary !== "object") return [];
    return [
      ...(Array.isArray(summary.recentSubmissions) ? summary.recentSubmissions : []),
      ...Object.values(summary.dailyProblems || {}).flat()
    ];
  }

  function containsNonLatinLetters(value) {
    if (typeof value !== "string") return false;
    return [...value].some((character) =>
      /\p{L}/u.test(character) && !/\p{Script=Latin}/u.test(character)
    );
  }

  function utcDateKey(timestampSeconds) {
    return new Date(timestampSeconds * 1000).toISOString().slice(0, 10);
  }

  function addUtcDays(dateKey, days) {
    const date = new Date(`${dateKey}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function countCurrentStreak(dailySolves, start) {
    let count = 0;
    for (let date = start; dailySolves[date]; date = addUtcDays(date, -1)) count += 1;
    return count;
  }

  function countLongestStreak(days) {
    let longest = 0;
    let current = 0;
    let previous = null;
    for (const day of days) {
      current = previous && addUtcDays(previous, 1) === day ? current + 1 : 1;
      longest = Math.max(longest, current);
      previous = day;
    }
    return longest;
  }

  function countPeriod(dailySolves, endDay, days) {
    let count = 0;
    for (let offset = 0; offset < days; offset += 1) {
      count += dailySolves[addUtcDays(endDay, -offset)] || 0;
    }
    return count;
  }

  function countMonth(dailySolves, day) {
    const month = day.slice(0, 7);
    return Object.entries(dailySolves)
      .filter(([date]) => date.startsWith(month))
      .reduce((total, [, count]) => total + count, 0);
  }

  return {
    summarizeSubmissions,
    buildPracticeNote,
    hasUnresolvedEnglishTitles,
    applyEnglishProblemTitles,
    applyEnglishProblemTitleMap,
    getEnglishProblemTitleMap,
    displayProblemName
  };
})();

if (typeof module !== "undefined") {
  module.exports = CodeforcesAnalytics;
}
