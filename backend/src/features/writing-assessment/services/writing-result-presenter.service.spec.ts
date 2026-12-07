import { writingFixture } from '../testing/writing.fixture';
import { writingPart, writingSummary } from './writing-result-presenter.service';
import { AssessmentResult } from '../../test-attempts/types/attempt.type';

it('renders stored references as prose without rewriting evidence or keys', () => {
  const { result: writing } = writingFixture(3);
  const question = writing.details.parts[0].questions[2];
  question.comment = 'Ở câu p3:q3, bạn đã đưa ra lời khuyên.';
  question.criteria[0].evidenceQuotes = ['p3:q3'];
  writing.summary.overallComment = 'Xem lại `p3:q3:e1`.';
  const result = {writing} as AssessmentResult;
  expect(writingSummary(result,'WRITING')?.writing?.summary.overallComment).toBe('Xem lại câu 3 của phần 3.');
  const shown = writingPart(result,'WRITING',3,1)?.part?.questions[2];
  expect(shown?.comment).toBe('Ở câu 3 của phần 3, bạn đã đưa ra lời khuyên.');
  expect(shown?.questionKey).toBe('p3:q3');
  expect(shown?.criteria[0].evidenceQuotes).toEqual(['p3:q3']);
  expect(question.comment).toContain('p3:q3');
});
