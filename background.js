importScripts("contest-sources.js", "reminder-schedule.js");

const CONTESTS_ALARM = "contest-pulse-refresh";
const REMINDER_PREFIX = "contest-pulse-reminder-";
const START_PREFIX = "contest-pulse-start-";
const SCHEDULE_HORIZON_SECONDS = 14 * 24 * 60 * 60;
const OPEN_GRACE_SECONDS = 15 * 60;

chrome.runtime.onInstalled.addListener(async () => {
  chrome.alarms.create(CONTESTS_ALARM, { periodInMinutes: 30 });
  await setPreferenceDefaults();
  await checkUpcomingContests();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(CONTESTS_ALARM, { periodInMinutes: 30 });
  checkUpcomingContests();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CONTESTS_ALARM) {
    checkUpcomingContests();
  } else if (alarm.name.startsWith(REMINDER_PREFIX)) {
    sendContestReminder(alarm.name);
  } else if (alarm.name.startsWith(START_PREFIX)) {
    openContestAtStart(alarm.name);
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (
    areaName === "sync" &&
    (
      changes.contestNotifications ||
      changes.autoOpenAtStart ||
      changes.reminderMinutesBefore
    )
  ) {
    checkUpcomingContests();
  }
});

chrome.notifications.onClicked.addListener(async (notificationId) => {
  const { notificationTargets = {} } = await chrome.storage.local.get("notificationTargets");
  const url = notificationTargets[notificationId];
  if (!url) return;

  await chrome.tabs.create({ url });
  delete notificationTargets[notificationId];
  await chrome.storage.local.set({ notificationTargets });
  await chrome.notifications.clear(notificationId);
});

async function setPreferenceDefaults() {
  const preferences = await chrome.storage.sync.get([
    "contestNotifications",
    "autoOpenAtStart",
    "reminderMinutesBefore"
  ]);
  const defaults = {};
  if (typeof preferences.contestNotifications !== "boolean") {
    defaults.contestNotifications = true;
  }
  if (typeof preferences.autoOpenAtStart !== "boolean") {
    defaults.autoOpenAtStart = true;
  }
  if (!isReminderInterval(preferences.reminderMinutesBefore)) {
    defaults.reminderMinutesBefore = 10;
  }
  if (Object.keys(defaults).length) await chrome.storage.sync.set(defaults);
}

async function checkUpcomingContests() {
  try {
    const { contests, errors } = await ContestSources.fetchUpcomingContests();
    for (const error of errors) console.error("Contest feed unavailable:", error);
    await syncContestActions(contests, errors);
  } catch (error) {
    console.error("Could not refresh contest actions:", error);
  }
}

async function syncContestActions(contests, errors = []) {
  const {
    contestNotifications = true,
    autoOpenAtStart = true,
    reminderMinutesBefore = 10
  } = await chrome.storage.sync.get({
    contestNotifications: true,
    autoOpenAtStart: true,
    reminderMinutesBefore: 10
  });
  const reminderMinutes = isReminderInterval(reminderMinutesBefore)
    ? reminderMinutesBefore
    : 10;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const horizon = nowSeconds + SCHEDULE_HORIZON_SECONDS;
  const {
    notifiedContests = {},
    scheduledContestReminders: previousReminders = {},
    scheduledContestStarts: previousStarts = {}
  } = await chrome.storage.local.get([
    "notifiedContests",
    "scheduledContestReminders",
    "scheduledContestStarts"
  ]);
  const activeNames = new Set();
  const scheduledReminders = {};
  const scheduledStarts = {};
  const existingAlarms = await chrome.alarms.getAll();
  const existingNames = new Set(existingAlarms.map((alarm) => alarm.name));
  const failedPlatforms = new Set(errors.map((error) => error.split(":")[0]));

  if (contestNotifications) {
    preserveFailedSchedules(
      previousReminders,
      scheduledReminders,
      activeNames,
      existingNames,
      failedPlatforms,
      nowSeconds
    );
  }
  if (autoOpenAtStart) {
    preserveFailedSchedules(
      previousStarts,
      scheduledStarts,
      activeNames,
      existingNames,
      failedPlatforms,
      nowSeconds
    );
  }

  for (const contest of contests) {
    if (contest.startTimeSeconds <= nowSeconds || contest.startTimeSeconds > horizon) continue;

    const key = contestKey(contest);
    const contestData = {
      key,
      platform: contest.platform,
      name: contest.name,
      startTimeSeconds: contest.startTimeSeconds,
      url: contest.url
    };

    if (contestNotifications && !(notifiedContests[key] > nowSeconds)) {
      const alarmName = `${REMINDER_PREFIX}${key}`;
      const when = getReminderTime(contest.startTimeSeconds, Date.now(), reminderMinutes);
      if (when !== null) {
        await chrome.alarms.create(alarmName, { when });
        activeNames.add(alarmName);
        scheduledReminders[alarmName] = contestData;
      }
    }

    if (autoOpenAtStart) {
      const alarmName = `${START_PREFIX}${key}`;
      const when = getContestStartAlarmTime(contest.startTimeSeconds);
      if (when !== null) {
        await chrome.alarms.create(alarmName, { when });
        activeNames.add(alarmName);
        scheduledStarts[alarmName] = contestData;
      }
    }
  }

  await Promise.all(existingAlarms
    .filter((alarm) =>
      (alarm.name.startsWith(REMINDER_PREFIX) || alarm.name.startsWith(START_PREFIX)) &&
      !activeNames.has(alarm.name)
    )
    .map((alarm) => chrome.alarms.clear(alarm.name)));
  await chrome.storage.local.set({
    scheduledContestReminders: scheduledReminders,
    scheduledContestStarts: scheduledStarts
  });
}

function preserveFailedSchedules(
  previousSchedules,
  nextSchedules,
  activeNames,
  existingNames,
  failedPlatforms,
  nowSeconds
) {
  for (const [alarmName, contest] of Object.entries(previousSchedules)) {
    if (
      failedPlatforms.has(contest.platform) &&
      contest.startTimeSeconds > nowSeconds &&
      existingNames.has(alarmName)
    ) {
      activeNames.add(alarmName);
      nextSchedules[alarmName] = contest;
    }
  }
}

async function sendContestReminder(alarmName) {
  try {
    const { contestNotifications = true } = await chrome.storage.sync.get({
      contestNotifications: true
    });
    const { scheduledContestReminders = {}, notifiedContests = {}, notificationTargets = {} } =
      await chrome.storage.local.get([
        "scheduledContestReminders",
        "notifiedContests",
        "notificationTargets"
      ]);
    const contest = scheduledContestReminders[alarmName];
    if (!contest || !contestNotifications) return;

    const secondsUntilStart = contest.startTimeSeconds - Math.floor(Date.now() / 1000);
    if (secondsUntilStart <= 0 || notifiedContests[contest.key] > Math.floor(Date.now() / 1000)) {
      delete scheduledContestReminders[alarmName];
      await chrome.storage.local.set({ scheduledContestReminders });
      return;
    }

    const notificationId = `contest-pulse-${contest.key}`;
    await chrome.notifications.create(notificationId, {
      type: "basic",
      iconUrl: "notification.png",
      title: `${contest.platform} contest starts soon`,
      message: `${contest.name} starts in ${formatTimeUntil(secondsUntilStart)}.`,
      priority: 1
    });

    notifiedContests[contest.key] = contest.startTimeSeconds + 60 * 60;
    notificationTargets[notificationId] = contest.url;
    delete scheduledContestReminders[alarmName];
    await chrome.storage.local.set({
      notifiedContests,
      notificationTargets,
      scheduledContestReminders
    });
  } catch (error) {
    console.error("Could not send contest reminder:", error);
  }
}

async function openContestAtStart(alarmName) {
  try {
    const { autoOpenAtStart = true } = await chrome.storage.sync.get({
      autoOpenAtStart: true
    });
    const { scheduledContestStarts = {} } =
      await chrome.storage.local.get("scheduledContestStarts");
    const contest = scheduledContestStarts[alarmName];
    if (!contest) return;

    const secondsSinceStart = Math.floor(Date.now() / 1000) - contest.startTimeSeconds;
    if (!autoOpenAtStart || secondsSinceStart > OPEN_GRACE_SECONDS) {
      delete scheduledContestStarts[alarmName];
      await chrome.storage.local.set({ scheduledContestStarts });
      return;
    }
    if (secondsSinceStart < 0) {
      await chrome.alarms.create(alarmName, {
        when: contest.startTimeSeconds * 1000
      });
      return;
    }

    await chrome.tabs.create({ url: contest.url });
    delete scheduledContestStarts[alarmName];
    await chrome.storage.local.set({ scheduledContestStarts });
  } catch (error) {
    console.error("Could not open contest page:", error);
  }
}

function contestKey(contest) {
  return `${contest.platform}-${contest.id}`.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}

function isReminderInterval(value) {
  return [5, 10, 15, 30].includes(value);
}

function formatTimeUntil(seconds) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

if (chrome.runtime?.onMessage?.addListener) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== "object") return false;

    if (message.type === "SEND_TO_EDITOR") {
      sendPayloadToEditors(message.payload, message.ports)
        .then((result) => sendResponse(result))
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }

    return false;
  });
}

async function sendPayloadToEditors(payload, ports = [27121, 10045, 1327]) {
  const uniquePorts = [...new Set(
    (Array.isArray(ports) ? ports : [27121, 10045, 1327])
      .map((p) => Number(p))
      .filter((p) => Number.isInteger(p) && p > 0 && p < 65536)
  )];
  const body = JSON.stringify(payload);
  const delivered = [];
  const errors = [];

  for (const port of uniquePorts) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body
      });
      if (response.ok || response.status === 204) {
        delivered.push(port);
      } else {
        errors.push(`Port ${port}: HTTP ${response.status}`);
      }
    } catch (error) {
      errors.push(`Port ${port}: ${error.message}`);
    }
  }

  if (delivered.length > 0) {
    return { ok: true, deliveredPorts: delivered };
  }
  return {
    ok: false,
    error: `Could not reach cph or CP Editor on ports ${uniquePorts.join(", ")}. Make sure the editor listener is running.`
  };
}
