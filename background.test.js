const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { getContestStartAlarmTime, getReminderTime } = require("./reminder-schedule.js");

function createBackgroundHarness(preferences) {
  const values = { sync: { ...preferences }, local: {} };
  const alarms = new Map();
  const event = { addListener() {} };
  const storageArea = (areaName) => ({
    async get(query) {
      const current = values[areaName];
      if (typeof query === "string") return { [query]: current[query] };
      if (Array.isArray(query)) {
        return Object.fromEntries(query.map((key) => [key, current[key]]));
      }
      return { ...query, ...current };
    },
    async set(updates) {
      Object.assign(values[areaName], updates);
    }
  });
  const chrome = {
    runtime: { onInstalled: event, onStartup: event },
    alarms: {
      onAlarm: event,
      async create(name, info) { alarms.set(name, { name, ...info }); },
      async getAll() { return [...alarms.values()]; },
      async clear(name) { return alarms.delete(name); }
    },
    storage: {
      sync: storageArea("sync"),
      local: storageArea("local"),
      onChanged: event
    },
    notifications: { onClicked: event },
    tabs: { async create() {} }
  };
  const source = readFileSync(require.resolve("./background.js"), "utf8")
    .replace(/^importScripts\([^\n]*\);\s*/u, "")
    .concat("\nglobalThis.syncContestActionsForTest = syncContestActions;");
  const context = vm.createContext({
    chrome,
    console: { error() {} },
    getReminderTime,
    getContestStartAlarmTime,
    ContestSources: { async fetchUpcomingContests() { return { contests: [], errors: [] }; } }
  });
  vm.runInContext(source, context);
  return { context, values, alarms };
}

test("schedules the selected reminder interval and keeps alert types independent", async () => {
  const reminderMinutesBefore = 15;
  const { context, values, alarms } = createBackgroundHarness({
    contestNotifications: true,
    autoOpenAtStart: true,
    reminderMinutesBefore
  });
  const contest = {
    id: "round-1",
    platform: "Codeforces",
    name: "Round 1",
    startTimeSeconds: Math.floor(Date.now() / 1000) + 3600,
    url: "https://codeforces.com/contest/1"
  };

  await context.syncContestActionsForTest([contest]);
  const reminderName = [...alarms.keys()].find((name) => name.startsWith("contest-pulse-reminder-"));
  const startName = [...alarms.keys()].find((name) => name.startsWith("contest-pulse-start-"));
  assert.ok(reminderName);
  assert.ok(startName);
  assert.equal(alarms.get(reminderName).when, contest.startTimeSeconds * 1000 - reminderMinutesBefore * 60_000);
  assert.equal(alarms.get(startName).when, contest.startTimeSeconds * 1000);

  values.sync.contestNotifications = false;
  await context.syncContestActionsForTest([contest]);
  assert.equal(alarms.has(reminderName), false);
  assert.equal(alarms.has(startName), true);

  values.sync.contestNotifications = true;
  values.sync.autoOpenAtStart = false;
  await context.syncContestActionsForTest([contest]);
  assert.equal(alarms.has(reminderName), true);
  assert.equal(alarms.has(startName), false);
});
