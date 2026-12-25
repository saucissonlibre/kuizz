export const ANSWER_WARNING_MS = 5000;

export function getTimeLeft(deadline, paused, remaining, now = Date.now()) {
  return Math.max(0, paused && Number.isFinite(remaining) ? remaining : deadline - now);
}

export function shouldVibrate({ enabled, paused, deadline, remaining, questionId, warnedQuestionId, now = Date.now() }) {
  if (!enabled || paused || warnedQuestionId === questionId) return false;
  const left = getTimeLeft(deadline, paused, remaining, now);
  return left > 0 && left <= ANSWER_WARNING_MS;
}
