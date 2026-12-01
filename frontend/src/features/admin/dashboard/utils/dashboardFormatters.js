import { SKILLS } from '../../../../constants/skills';
import { uiLocale } from '../../../../i18n/translateUi.js';
export const DASHBOARD_PERIODS = [
  { value: 'this-year', label: 'This year' },
  { value: '12-months', label: '12 months' },
  { value: '6-months', label: '6 months' },
  { value: '30-days', label: '30 days' },
  { value: 'week', label: 'Week' },
  { value: '24-hours', label: '24 hours' },
];

export const DASHBOARD_SKILLS = [
  { value: 'ALL', label: 'All skills' },
  { value: 'READING', label: 'Reading' },
  { value: 'LISTENING', label: 'Listening' },
  { value: 'WRITING', label: 'Writing' },
  { value: 'GRAMMAR_VOCAB', label: 'Grammar & Vocab' },
  {value:'FULL_TEST', label:'Full Test'},
  { value: 'SPEAKING', label: 'Speaking' },
];

export const SKILL_COLORS = Object.fromEntries(Object.entries(SKILLS).map(([key,skill])=>[key,skill.color]));

export const formatCount = value => new Intl.NumberFormat(uiLocale()).format(value ?? 0);

export function formatGeneratedAt(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat(uiLocale(), {
    hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short', timeZone: 'Asia/Bangkok',
  }).format(new Date(value));
}
