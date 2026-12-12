function getReminderTime(
  startTimeSeconds,
  nowMilliseconds = Date.now(),
  minutesBefore = 10
) {
  if (
    !Number.isFinite(startTimeSeconds) ||
    !Number.isFinite(nowMilliseconds) ||
    !Number.isInteger(minutesBefore) ||
    minutesBefore < 1
  ) return null;
  return Math.max(nowMilliseconds + 1000, startTimeSeconds * 1000 - minutesBefore * 60 * 1000);
}

function getContestStartAlarmTime(startTimeSeconds, nowMilliseconds = Date.now()) {
  if (!Number.isFinite(startTimeSeconds) || !Number.isFinite(nowMilliseconds)) return null;
  const startTimeMilliseconds = startTimeSeconds * 1000;
  return startTimeMilliseconds > nowMilliseconds ? startTimeMilliseconds : null;
}

if (typeof module !== "undefined") {
  module.exports = { getReminderTime, getContestStartAlarmTime };
}
