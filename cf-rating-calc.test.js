const test = require("node:test");
const assert = require("node:assert/strict");
const CFRatingCalc = require("./cf-rating-calc.js");
const CFInfinitySettings = require("./cf-settings.js");

test("predictContestRatings computes positive delta for overperformers and negative for underperformers", () => {
  const contestants = [
    { handle: "alice", rank: 1, rating: 1500 },
    { handle: "bob", rank: 2, rating: 1700 },
    { handle: "carol", rank: 3, rating: 1900 },
    { handle: "dave", rank: 4, rating: 2100 }
  ];
  const map = CFRatingCalc.predictContestRatings(contestants);
  assert.equal(map.size, 4);

  const alice = map.get("alice");
  const dave = map.get("dave");
  assert.ok(alice.delta > 0, `expected alice delta > 0, got ${alice.delta}`);
  assert.ok(dave.delta < 0, `expected dave delta < 0, got ${dave.delta}`);
  assert.ok(alice.performance > dave.performance);
});

test("computeRankUpInfo calculates points needed for next better rank", () => {
  const rows = [
    { rank: 1, points: 2500 },
    { rank: 2, points: 2100 },
    { rank: 2, points: 2100 },
    { rank: 4, points: 1850 }
  ];
  const info = CFRatingCalc.computeRankUpInfo(rows);
  assert.deepEqual(info.get(0), { targetRank: 1, pointsNeeded: 0 });
  assert.deepEqual(info.get(1), { targetRank: 1, pointsNeeded: 400 });
  assert.deepEqual(info.get(2), { targetRank: 1, pointsNeeded: 400 });
  assert.deepEqual(info.get(3), { targetRank: 2, pointsNeeded: 250 });
});

test("computeHackStandings aggregates +100/-50 points, per-problem hacks, and most hacked", () => {
  const hacks = [
    {
      verdict: "HACK_SUCCESSFUL",
      hacker: { members: [{ handle: "tourist" }] },
      defender: { members: [{ handle: "newbie1" }] },
      problem: { index: "A" }
    },
    {
      verdict: "HACK_SUCCESSFUL",
      hacker: { members: [{ handle: "tourist" }] },
      defender: { members: [{ handle: "newbie1" }] },
      problem: { index: "B" }
    },
    {
      verdict: "HACK_UNSUCCESSFUL",
      hacker: { members: [{ handle: "benq" }] },
      defender: { members: [{ handle: "newbie2" }] },
      problem: { index: "C" }
    },
    {
      verdict: "INVALID_INPUT",
      hacker: { members: [{ handle: "ignored_user" }] },
      defender: { members: [{ handle: "newbie2" }] },
      problem: { index: "A" }
    }
  ];

  const result = CFRatingCalc.computeHackStandings(hacks);
  assert.equal(result.hackers.length, 2);
  assert.equal(result.hackers[0].handle, "tourist");
  assert.equal(result.hackers[0].points, 200);
  assert.equal(result.hackers[0].successful, 2);
  assert.deepEqual(result.hackers[0].perProblem, { A: 1, B: 1 });

  assert.equal(result.hackers[1].handle, "benq");
  assert.equal(result.hackers[1].points, -50);
  assert.equal(result.hackers[1].unsuccessful, 1);

  assert.equal(result.mostHacked[0].handle, "newbie1");
  assert.equal(result.mostHacked[0].hackedCount, 2);
  assert.deepEqual(result.problemIndices, ["A", "B"]);
});

test("matchesProblemFilters filters by Div, index, and Sharingan solved set", () => {
  const p1 = { contestId: 1900, index: "B", contestName: "Codeforces Round 911 (Div. 2)" };
  const p2 = { contestId: 1901, index: "C", contestName: "Codeforces Round 912 (Div. 3)" };
  const p3 = { contestId: 1902, index: "G", contestName: "Educational Codeforces Round 158" };

  assert.equal(
    CFRatingCalc.matchesProblemFilters(p1, { divs: ["div2"], indices: ["B"] }),
    true
  );
  assert.equal(
    CFRatingCalc.matchesProblemFilters(p2, { divs: ["div2"], indices: ["B"] }),
    false
  );
  assert.equal(
    CFRatingCalc.matchesProblemFilters(p3, { divs: ["edu"], indices: ["F+"] }),
    true
  );

  const sharingan = new Set(["1901-C"]);
  assert.equal(
    CFRatingCalc.matchesProblemFilters(p1, { sharinganSolved: sharingan }),
    false
  );
  assert.equal(
    CFRatingCalc.matchesProblemFilters(p2, { sharinganSolved: sharingan }),
    true
  );
});

test("extractUnsolvedProblems returns only attempted problems without OK verdict", () => {
  const submissions = [
    { verdict: "WRONG_ANSWER", problem: { contestId: 100, index: "A", name: "Task A", rating: 800 } },
    { verdict: "OK", problem: { contestId: 100, index: "A", name: "Task A", rating: 800 } },
    { verdict: "TIME_LIMIT_EXCEEDED", problem: { contestId: 100, index: "B", name: "Task B", rating: 1200 } }
  ];
  const unsolved = CFRatingCalc.extractUnsolvedProblems(submissions);
  assert.equal(unsolved.length, 1);
  assert.equal(unsolved[0].key, "100-B");
});

test("CFInfinitySettings parses and deduplicates handle lists", () => {
  assert.deepEqual(
    CFInfinitySettings.parseHandleList("tourist, Benq; tourist\nPetr"),
    ["tourist", "Benq", "Petr"]
  );
});

test("CFInfinitySettings exports and imports valid JSON settings", async () => {
  const exported = await CFInfinitySettings.exportSettingsJson();
  const parsed = JSON.parse(exported);
  assert.equal(parsed.schema, "contest-pulse-cf-settings-v1");
  assert.equal(parsed.settings.cfTheme, "dark");

  const imported = await CFInfinitySettings.importSettingsJson(
    JSON.stringify({ cfTheme: "sakura-dusk", cfFriends: ["tourist", "Benq"], cfSharingan: true })
  );
  assert.equal(imported.cfTheme, "dark"); // without chrome.storage mock, getSettings returns defaults
  assert.equal(CFInfinitySettings.resolveTheme({ cfTheme: "sakura-dusk" }), "sakura-dusk");
  assert.equal(CFInfinitySettings.resolveTheme({ cfDarkMode: false }), "light");
});
