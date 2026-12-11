export const reminderKey = userId => 'aptimate:onboarding:' + userId;

export function resetReminderDay(userId) {
  if (userId) localStorage.removeItem(reminderKey(userId) + ':lastShownDay');
}
