const test = require("node:test");
const assert = require("node:assert/strict");
const { getContestStartAlarmTime, getReminderTime } = require("./reminder-schedule.js");

test("schedules reminders using the selected interval", () => {
  const nowMilliseconds = 1_000_000;
  const startTimeSeconds = 2_200;

  assert.equal(getReminderTime(startTimeSeconds, nowMilliseconds), 1_600_000);
  assert.equal(getReminderTime(startTimeSeconds, nowMilliseconds, 5), 1_900_000);
  assert.equal(getReminderTime(startTimeSeconds, nowMilliseconds, 30), 1_001_000);
});

test("schedules an immediate alert when first discovered within the ten-minute window", () => {
  const nowMilliseconds = 1_000_000;
  const startTimeSeconds = 1_300;

  assert.equal(getReminderTime(startTimeSeconds, nowMilliseconds), 1_001_000);
});

test("rejects invalid reminder times", () => {
  assert.equal(getReminderTime(Number.NaN, 1_000_000), null);
  assert.equal(getReminderTime(2_200, 1_000_000, 0), null);
  assert.equal(getReminderTime(2_200, 1_000_000, 10.5), null);
});

test("schedules automatic contest opening at the contest start time", () => {
  assert.equal(getContestStartAlarmTime(2_200, 1_000_000), 2_200_000);
  assert.equal(getContestStartAlarmTime(999, 1_000_000), null);
});
