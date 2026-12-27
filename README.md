# Contest Pulse

A competitive programming dashboard and contest companion for Codeforces, AtCoder, CodeChef, and LeetCode.

## Install

[**Add Contest Pulse to Chrome**](https://chromewebstore.google.com/detail/contest-pulse/epldphehalkbbhookhpekmjapldlpebp)

## Features

### Multi-platform contests

- Browse upcoming contests from Codeforces, AtCoder, CodeChef, and LeetCode in one calendar.
- Filter contests by platform, save favorites, and see countdowns and durations when available.
- Set desktop reminders 5, 10, 15, or 30 minutes before a contest, and optionally open its page when it starts.

### Codeforces dashboard and analytics

- Track a Codeforces handle and view rating, rank, max rating, rating history, and recent contest results.
- Review contest count, best finish, net rating gain, and progress toward an optional rating goal.
- Explore accepted problems, rating bands, tags, daily activity, streaks, and recent submissions. Problem analytics use up to the latest 1,000 submissions.

### CF Tools

Contest Pulse adds tools directly to Codeforces pages:

- **Themes:** Light, Dark, Sakura Dusk, Midnight Ninja, and Neon Tokyo, with animation controls and reduced-motion support.
- **Contest and standings:** Estimated rating performance and change, rank-up points, live rating graphs with up to five rivals, hack standings, and college/country standings.
- **Profiles and friends:** Solve heatmaps, rating and tag distributions, attempted problems, streaks, profile comparisons, and Friends Online.
- **Problems and problemsets:** Progress badges, per-problem timers, revealed tags and difficulty, problem ratings, division/index filters, sorting, and solved-by-user filters.
- **In-page editor:** Templates, sample cases, custom tests, confirmed submission, and sending code to a locally running `cph` or CP Editor.
- **Settings:** Searchable controls, group-level enable/disable, cached API results, refresh and retry actions, and JSON export/import/reset.

### Feedback and support

The extension includes feedback and feature-request controls. You can configure the Google Form URL in the extension settings. Optional support links are also available in the extension.

## Data notes

Codeforces profile, contest, and submission information comes from its public API. Contest dates come from public feeds for the supported platforms. Favorites are stored locally; profile and preference settings use Chrome sync storage. Contest reminders require Chrome to be running, and desktop notifications require browser and operating-system notification permission.

Codeforces-only analytics are limited by the data exposed by other platforms. When the 1,000-submission limit is reached, problem totals are lower bounds and older dates may be unknown. Standings rating changes are estimates, not official ratings.
