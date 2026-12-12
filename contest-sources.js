var ContestSources = (() => {
  const feeds = [
    { platform: "Codeforces", load: fetchCodeforces },
    { platform: "AtCoder", load: fetchAtCoder },
    { platform: "CodeChef", load: fetchCodeChef },
    { platform: "LeetCode", load: fetchLeetCode }
  ];

  async function fetchUpcomingContests(fetcher = fetch) {
    const results = await Promise.all(feeds.map(async ({ platform, load }) => {
      try {
        return { contests: await load(fetcher), error: null };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`${platform} contest feed failed:`, error);
        return { contests: [], error: `${platform}: ${message}` };
      }
    }));

    const now = Math.floor(Date.now() / 1000);
    const contests = results
      .flatMap((result) => result.contests)
      .filter((contest) => contest.startTimeSeconds > now)
      .sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
    return {
      contests,
      errors: results.map((result) => result.error).filter(Boolean)
    };
  }

  async function fetchCodeforces(fetcher) {
    const payload = await fetchJson(
      fetcher,
      "https://codeforces.com/api/contest.list?gym=false"
    );
    if (payload.status !== "OK" || !Array.isArray(payload.result)) {
      throw new Error(payload.comment || "Unexpected API response");
    }
    return payload.result
      .filter((contest) => contest.phase === "BEFORE")
      .map((contest) => {
        const durationSeconds = Number(contest.durationSeconds);
        return {
          platform: "Codeforces",
          id: String(contest.id),
          name: contest.name,
          startTimeSeconds: contest.startTimeSeconds,
          ...(Number.isFinite(durationSeconds) && durationSeconds > 0 ? { durationSeconds } : {}),
          url: `https://codeforces.com/contest/${encodeURIComponent(contest.id)}`
        };
      });
  }

  async function fetchAtCoder(fetcher) {
    const response = await fetcher("https://atcoder.jp/contests/");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return parseAtCoderContests(await response.text());
  }

  async function fetchCodeChef(fetcher) {
    const payload = await fetchJson(
      fetcher,
      "https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all"
    );
    if (payload.status !== "success" || !Array.isArray(payload.future_contests)) {
      throw new Error(payload.message || "Unexpected API response");
    }
    return payload.future_contests.map((contest) => {
      const startTimeSeconds = Math.floor(Date.parse(contest.contest_start_date_iso) / 1000);
      const endTimeSeconds = Math.floor(Date.parse(contest.contest_end_date_iso) / 1000);
      return {
        platform: "CodeChef",
        id: contest.contest_code,
        name: contest.contest_name,
        startTimeSeconds,
        ...(endTimeSeconds > startTimeSeconds
          ? { durationSeconds: endTimeSeconds - startTimeSeconds }
          : {}),
        url: `https://www.codechef.com/${encodeURIComponent(contest.contest_code)}`
      };
    });
  }

  async function fetchLeetCode(fetcher) {
    const query = "query upcomingContests { upcomingContests { title titleSlug startTime duration } }";
    const response = await fetcher(
      `https://leetcode.com/graphql/?query=${encodeURIComponent(query)}`,
      { headers: { Accept: "application/json" } }
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const contests = payload?.data?.upcomingContests;
    if (!Array.isArray(contests)) throw new Error("Upcoming contests were missing from the response");
    return contests.map((contest) => {
      const durationSeconds = Number(contest.duration);
      return {
        platform: "LeetCode",
        id: contest.titleSlug,
        name: contest.title,
        startTimeSeconds: Number(contest.startTime),
        ...(Number.isFinite(durationSeconds) && durationSeconds > 0 ? { durationSeconds } : {}),
        url: `https://leetcode.com/contest/${encodeURIComponent(contest.titleSlug)}/`
      };
    });
  }

  async function fetchJson(fetcher, url) {
    const response = await fetcher(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  function parseAtCoderContests(html) {
    const sectionStart = html.indexOf('id="contest-table-upcoming"');
    if (sectionStart < 0) throw new Error("Upcoming contest table was not found");
    const sectionEnd = html.indexOf("</table>", sectionStart);
    if (sectionEnd < 0) throw new Error("Upcoming contest table was incomplete");

    const section = html.slice(sectionStart, sectionEnd);
    return [...section.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => {
        const dateText = row.match(/<time\b[^>]*>([\s\S]*?)<\/time>/i)?.[1];
        const link = row.match(/<a\b[^>]*href=["']\/contests\/([^"'/?#]+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
        if (!dateText || !link) return null;

        const startTimeSeconds = parseAtCoderTime(stripHtml(dateText));
        const name = stripHtml(link[2]);
        const id = decodeHtml(link[1]);
        if (!Number.isFinite(startTimeSeconds) || !name || !id) return null;
        return {
          platform: "AtCoder",
          id,
          name,
          startTimeSeconds,
          url: `https://atcoder.jp/contests/${encodeURIComponent(id)}`
        };
      })
      .filter(Boolean);
  }

  function parseAtCoderTime(value) {
    const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})([+-]\d{4})$/);
    if (!match) return NaN;
    const offset = `${match[3].slice(0, 3)}:${match[3].slice(3)}`;
    return Math.floor(Date.parse(`${match[1]}T${match[2]}${offset}`) / 1000);
  }

  function stripHtml(value) {
    return decodeHtml(value.replace(/<[^>]*>/g, ""))
      .replace(/\s+/g, " ")
      .trim();
  }

  function decodeHtml(value) {
    const namedEntities = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
    return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (entity, code) => {
      if (code[0] !== "#") return namedEntities[code.toLowerCase()] ?? entity;
      const codePoint = code[1].toLowerCase() === "x"
        ? Number.parseInt(code.slice(2), 16)
        : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : entity;
    });
  }

  return {
    fetchUpcomingContests,
    parseAtCoderContests,
    parseAtCoderTime
  };
})();

if (typeof module !== "undefined") {
  module.exports = ContestSources;
}
