const test = require("node:test");
const assert = require("node:assert/strict");
const {
  summarizeSubmissions,
  buildPracticeNote,
  hasUnresolvedEnglishTitles,
  applyEnglishProblemTitles,
  applyEnglishProblemTitleMap,
  getEnglishProblemTitleMap,
  displayProblemName
} = require("./codeforces-analytics.js");

const seconds = (date) => Date.parse(`${date}T12:00:00Z`) / 1000;

test("deduplicates accepted problems and summarizes difficulty, tags, and activity", () => {
  const submissions = [
    { verdict: "OK", creationTimeSeconds: seconds("2026-12-12"), problem: { contestId: 1, index: "A", name: "One", rating: 800, tags: ["greedy"] } },
    { verdict: "OK", creationTimeSeconds: seconds("2026-12-12") + 60, problem: { contestId: 1, index: "A", name: "One", rating: 800, tags: ["greedy"] } },
    { verdict: "OK", creationTimeSeconds: seconds("2026-12-11"), problem: { contestId: 2, index: "B", name: "Two", rating: 1400, tags: ["dp"] } },
    { verdict: "OK", creationTimeSeconds: seconds("2026-12-10"), problem: { contestId: 3, index: "C", name: "Three", rating: 2200, tags: ["dp", "graphs"] } },
    { verdict: "WRONG_ANSWER", creationTimeSeconds: seconds("2026-12-12"), problem: { contestId: 4, index: "A", name: "Four", rating: 900, tags: ["implementation"] } }
  ];

  const summary = summarizeSubmissions(submissions, seconds("2026-12-12"), 1000);
  assert.equal(summary.submissionCount, 5);
  assert.equal(summary.acceptedSubmissions, 4);
  assert.equal(summary.acceptanceRate, 80);
  assert.equal(summary.solvedCount, 3);
  assert.deepEqual(summary.difficulty, { easy: 1, medium: 1, hard: 1, advanced: 0, unrated: 0 });
  assert.deepEqual(summary.topicCounts, [
    { tag: "dp", count: 2 },
    { tag: "graphs", count: 1 },
    { tag: "greedy", count: 1 }
  ]);
  assert.equal(summary.activeDays, 3);
  assert.equal(summary.currentStreak, 3);
  assert.equal(summary.longestStreak, 3);
  assert.equal(summary.last7Days, 3);
  assert.equal(summary.thisMonth, 3);
  assert.equal(summary.dailySolves["2026-12-12"], 1);
  assert.equal(summary.capped, false);
});

test("marks a truncated submission window and does not invent a current streak", () => {
  const submissions = [
    { verdict: "OK", creationTimeSeconds: seconds("2026-12-08"), problem: { contestId: 7, index: "A", name: "Old", tags: ["dp"] } },
    { verdict: "OK", creationTimeSeconds: seconds("2026-12-10"), problem: { contestId: 8, index: "A", name: "Gap", tags: ["graphs"] } }
  ];
  const summary = summarizeSubmissions(submissions, seconds("2026-12-12"), 2);

  assert.equal(summary.capped, true);
  assert.equal(summary.currentStreak, 0);
  assert.equal(summary.longestStreak, 1);
  assert.equal(summary.coverageStart, "2026-12-08");
  assert.match(buildPracticeNote(summary), /More tagged solves/);
});

test("handles empty data and rejects invalid input", () => {
  const summary = summarizeSubmissions([], seconds("2026-12-12"));
  assert.equal(summary.solvedCount, 0);
  assert.equal(summary.currentStreak, 0);
  assert.equal(summary.acceptanceRate, null);
  assert.equal(buildPracticeNote(summary), "No accepted problems were found in the returned submission history yet.");
  assert.throws(() => summarizeSubmissions(null), /array/);
  assert.throws(() => summarizeSubmissions([], Number.NaN), /Invalid analytics/);
});

test("uses official English titles and an English identifier fallback", () => {
  const summary = summarizeSubmissions([
    {
      verdict: "OK",
      creationTimeSeconds: seconds("2026-12-12"),
      problem: { contestId: 1833, index: "A", name: "Три кучки", tags: [] }
    }
  ], seconds("2026-12-12"));

  assert.equal(hasUnresolvedEnglishTitles(summary), true);
  assert.equal(displayProblemName(summary.recentSubmissions[0]), "Problem A (Contest 1833)");
  assert.equal(applyEnglishProblemTitles(summary, [
    { contestId: 1833, index: "A", name: "Three Piles" }
  ]), 2);
  assert.equal(hasUnresolvedEnglishTitles(summary), false);
  assert.equal(displayProblemName(summary.recentSubmissions[0]), "Three Piles");
  assert.equal(displayProblemName(summary.dailyProblems["2026-12-12"][0]), "Three Piles");
  assert.deepEqual(getEnglishProblemTitleMap(summary), { "1833/A": "Three Piles" });
});

test("reuses cached English titles for newly fetched submission data", () => {
  const summary = summarizeSubmissions([
    {
      verdict: "OK",
      creationTimeSeconds: seconds("2026-12-12"),
      problem: { contestId: 1833, index: "A", name: "Три кучки", tags: [] }
    }
  ], seconds("2026-12-12"));

  assert.equal(applyEnglishProblemTitleMap(summary, { "1833/A": "Three Piles" }), 2);
  assert.equal(hasUnresolvedEnglishTitles(summary), false);
  assert.equal(displayProblemName(summary.recentSubmissions[0]), "Three Piles");
});

test("keeps the problem identifier fallback when no English catalog title exists", () => {
  const summary = summarizeSubmissions([
    {
      verdict: "OK",
      creationTimeSeconds: seconds("2026-12-12"),
      problem: { contestId: 1833, index: "B", name: "Пороговое движение", tags: [] }
    }
  ], seconds("2026-12-12"));

  applyEnglishProblemTitles(summary, []);
  assert.equal(hasUnresolvedEnglishTitles(summary), true);
  assert.equal(displayProblemName(summary.recentSubmissions[0]), "Problem B (Contest 1833)");
});
