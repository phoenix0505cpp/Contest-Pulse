const test = require("node:test");
const assert = require("node:assert/strict");
const ContestSources = require("./contest-sources.js");

function mockResponse(payload) {
  return {
    ok: true,
    async json() {
      return payload;
    },
    async text() {
      return payload;
    },
  };
}

test("parses AtCoder contest names and timezone-aware start times", () => {
  const start = "2027-01-03 21:00:00+0900";
  const html = `<div id="contest-table-upcoming"><table><tr>
    <td><time class="fixtime">${start}</time></td>
    <td><a href="/contests/abc500">Contest A &amp; B</a></td>
  </tr></table></div>`;

  const [contest] = ContestSources.parseAtCoderContests(html);
  assert.equal(contest.name, "Contest A & B");
  assert.equal(contest.id, "abc500");
  assert.equal(contest.startTimeSeconds, Date.parse("2027-01-03T21:00:00+09:00") / 1000);
});

test("combines upcoming contests from all four public feeds in start-time order", async () => {
  const start = Math.floor(Date.now() / 1000) + 3600;
  const atcoderDate = new Date(start * 1000).toISOString()
    .replace("T", " ")
    .replace(".000Z", "+0000");
  const responses = [
    ["codeforces.com/api", mockResponse({
      status: "OK",
      result: [
        { id: 1, name: "CF Round", phase: "BEFORE", startTimeSeconds: start + 40, durationSeconds: 7200 },
        { id: 2, name: "Finished", phase: "FINISHED", startTimeSeconds: start - 100 }
      ]
    })],
    ["atcoder.jp/contests/", mockResponse(`<div id="contest-table-upcoming"><table><tr>
      <td><time>${atcoderDate}</time></td><td><a href="/contests/abc501">AtCoder Round</a></td>
    </tr></table></div>`)],
    ["codechef.com/api/", mockResponse({
      status: "success",
      future_contests: [{
        contest_code: "START999",
        contest_name: "CodeChef Round",
        contest_start_date_iso: new Date((start + 20) * 1000).toISOString(),
        contest_end_date_iso: new Date((start + 7220) * 1000).toISOString()
      }]
    })],
    ["leetcode.com/graphql", mockResponse({
      data: { upcomingContests: [{
        title: "LeetCode Round",
        titleSlug: "weekly-contest-999",
        startTime: start + 10,
        duration: 5400
      }] }
    })]
  ];

  const fetcher = async (url) => {
    const response = responses.find(([fragment]) => String(url).includes(fragment))?.[1];
    if (!response) throw new Error(`Unexpected request: ${url}`);
    return response;
  };
  const { contests, errors } = await ContestSources.fetchUpcomingContests(fetcher);

  assert.deepEqual(errors, []);
  assert.deepEqual(contests.map((contest) => contest.platform), [
    "AtCoder", "LeetCode", "CodeChef", "Codeforces"
  ]);
  assert.equal(contests.length, 4);
  assert.equal(contests.find((contest) => contest.platform === "Codeforces").durationSeconds, 7200);
  assert.equal(contests.find((contest) => contest.platform === "CodeChef").durationSeconds, 7200);
  assert.equal(contests.find((contest) => contest.platform === "LeetCode").durationSeconds, 5400);
});

test("reports a failed feed without discarding other platform results", async () => {
  const future = Math.floor(Date.now() / 1000) + 600;
  const fetcher = async (url) => {
    const requestUrl = String(url);
    if (requestUrl.includes("codeforces.com/api")) {
      return { ok: false, status: 503 };
    }
    if (requestUrl.includes("atcoder.jp")) {
      return mockResponse('<div id="contest-table-upcoming"><table></table></div>');
    }
    if (requestUrl.includes("codechef.com/api")) {
      return mockResponse({ status: "success", future_contests: [] });
    }
    return mockResponse({ data: { upcomingContests: [{
      title: "Upcoming",
      titleSlug: "weekly-contest-test",
      startTime: future
    }] } });
  };
  const { contests, errors } = await ContestSources.fetchUpcomingContests(fetcher);

  assert.equal(contests.length, 1);
  assert.equal(contests[0].platform, "LeetCode");
  assert.deepEqual(errors, ["Codeforces: HTTP 503"]);
});
