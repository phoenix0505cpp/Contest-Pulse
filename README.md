# Contest Pulse

Contest Pulse is a Manifest V3 Chrome extension for Codeforces performance tracking, live standings estimates, and upcoming contests from Codeforces, AtCoder, CodeChef, and LeetCode.

The toolbar, extension listing, notification, and popup favicon use the original emerald shield icon.

## Install

[Install Contest Pulse from the Chrome Web Store](https://chromewebstore.google.com/detail/contest-pulse/epldphehalkbbhookhpekmjapldlpebp)

For local development:

1. Open `chrome://extensions` and enable **Developer mode**.
2. Select **Load unpacked** and choose this folder.
3. Open Contest Pulse. Enter a Codeforces handle and select **Track** to load the public profile and rating history.

After making local changes, reload the extension on `chrome://extensions`. Do not open `popup.html` directly: Chrome extension APIs only work in the installed extension.

## Dashboard features

- **Overview:** Codeforces profile rating, rank, max rating, latest rating change, personal stats, contest calendar preview, and links to all four platforms.
- **Analytics:** Official Codeforces rating history chart, recent rated contests, contest count, best finish, net rating gain, and an optional rating goal. Goal progress uses the real rating at the time the goal is created.
- **Problem analytics:** Recent Codeforces submissions summarize unique accepted problems, rating bands, official tags, observed daily solves, UTC streaks, and recent submissions. Problem titles use Codeforces' English catalog where available, with an English problem/contest identifier fallback. Select an observed heatmap day to inspect its accepted problems. Results are cached locally for 15 minutes.
- **Contests:** Upcoming public contests, platform filters, countdowns, contest durations when a feed supplies them, a 24-hour highlight, and locally saved favorites.
- **Settings:** Independent desktop reminders and start-time auto-open, configurable reminder lead time (5, 10, 15, or 30 minutes), and dark/light themes.
- **CF Tools (Codeforces enhancements):**
  - **Themes & experience:** Light, Dark, and original CSS-animated anime-inspired themes (**Sakura Dusk**, **Midnight Ninja**, **Neon Tokyo**) with a preview picker, animation toggle, `prefers-reduced-motion` support, and a `☾`/`☀` header toggle on Codeforces.
  - **Contest & standings:** Elo-based `Π` performance, `Δ` rating change (labeled *Estimate* until official ratings publish), `⮭` rank-up points, live rating graph with up to 5 rivals, Hack standings (`+100`/`−50`), College/Country standings, and hideable list tag.
  - **Profiles & friends:** Solve heatmap, rating/tag distributions, unsolved attempted problems, solve streak, rating graph user comparison, and Friends Online (with optional confirmed import from your signed-in Codeforces friends page).
  - **Problem & problemset tools:** Progress badge, persistent per-problem timer (optional auto-start, auto-stops on AC), click-to-reveal tags/difficulty, one-click problem ratings, Division/Index filters + sorting, **Sharingan** user-solved filter (with unsolved-by-me toggle), friend badges, an in-page editor with templates/sample cases/Custom Test/confirmed Submit, and **Send to editor** (`cph` / `CP Editor` running locally).
  - **Searchable settings & safeguards:** Searchable CF Tools tab with group-level All On / All Off, API caching with refresh timestamps and retry buttons, and JSON export/import/reset.
- **Support:** Optional Buy Me a Coffee and hosted Razorpay payment links. Payments are handled by the providers; the extension never receives payment details.
- **Live standings estimates:** A rough rank-only **Est. Δ** column on supported standings pages. It is not an official rating formula and does not use participant ratings.

The extension refreshes contest calendars every 30 minutes and schedules alerts/open actions for contests within 14 days. The browser must be running when an alarm is due. Desktop notifications also require browser and operating-system notification permissions.

## Data and limitations

Codeforces profile and contest history use its public API. Contest dates come from public feeds for Codeforces, AtCoder, CodeChef, and LeetCode; a feed failure is reported without discarding the other platforms' results. Favorites are saved locally, while profile and preference settings use Chrome sync storage.

Rated contest history, goal analytics, and problem analytics are Codeforces-only because the other providers do not expose compatible public profile or submission data through the current extension. Problem analytics use at most the latest 1,000 submissions; when that limit is reached, totals are lower bounds and dates before the returned sample are marked unknown. Acceptance rate is accepted submissions divided by returned submissions, not an official account-wide metric. A daily problem recommender is not included: topic counts cannot establish a user's skill or identify an appropriate next problem. Official cross-platform rating predictions are also unavailable; no prediction confidence is shown. The avatar is an initials monogram, so the extension does not fetch third-party profile images.
