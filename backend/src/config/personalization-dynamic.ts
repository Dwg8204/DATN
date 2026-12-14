// [AptiMate policy – đã chốt 08/12]
export const cyclePolicy = {
  maxFocusSkills: 2,
  remainingBudget: { focus: 0.6, maintenance: 0.2, review: 0.2 },
  unchangedCycles: { scaffold: 1, suggestGoalReview: 2 },
  maxCarryCycles: 3,
  checkpoint: {
    optional: true,
    makeupThroughNextWeekDay: 2,
    maxProductiveParts: 1,
    productiveFocusOnly: true,
    durationMinutes: { min: 15, max: 25 },
  },
  skillTest: {
    perWeek: 1,
    skipFullTestWeeks: true,
    day: 4,
    budgetCost: 1,
    exclusiveDay: true,
  },
} as const;

export function dynamicEnabled() {
  return process.env.PERSONALIZATION_DYNAMIC_ENABLED?.toLowerCase() === 'true';
}
