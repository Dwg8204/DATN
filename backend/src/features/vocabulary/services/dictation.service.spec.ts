import { BadRequestException } from '@nestjs/common';
import { DictationRepository } from '../repositories/dictation.repository';
import { DictationService } from './dictation.service';

describe('DictationService.submitAttempt', () => {
  function setup(transcript = 'I love English.') {
    const repo = {
      findExerciseById: jest.fn().mockResolvedValue({ id: 'exercise', transcript }),
      createAttempt: jest.fn(),
    };
    const service = new DictationService(repo as unknown as DictationRepository);
    const submit = (typedText: string) =>
      service.submitAttempt('user', { exerciseId: 'exercise', typedText });
    return { repo, submit };
  }

  it.each([
    ['I love English today', 3, 4, 75],
    ['I love English today today', 3, 5, 60],
    ['I like English today', 2, 4, 50],
    ['I love', 2, 3, 66.67],
    ['I like English', 2, 3, 66.67],
    ['  i   LOVE English! ', 3, 3, 100],
    ['I love English ...', 3, 3, 100],
    ['nothing matches here', 0, 3, 0],
  ])('scores "%s" by position over the longer word count', async (answer, correctWords, totalWords, accuracy) => {
    const { repo, submit } = setup();
    const { feedback } = await submit(answer);
    expect(repo.createAttempt).toHaveBeenCalledWith(
      'user', expect.anything(), expect.objectContaining({ correctWords, totalWords, accuracy }),
    );
    expect(feedback.wordResults).toHaveLength(totalWords);
    expect(feedback.wordResults.filter(word => word.isCorrect)).toHaveLength(correctWords);
  });

  it('reports each extra word as incorrect and keeps missing words visible', async () => {
    const { submit } = setup();
    const extra = await submit('I love English today too');
    expect(extra.feedback.wordResults.slice(3)).toEqual([
      { target: '', typed: 'today', isCorrect: false },
      { target: '', typed: 'too', isCorrect: false },
    ]);
    const missing = await submit('I love');
    expect(missing.feedback.wordResults[2]).toEqual({ target: 'english', typed: undefined, isCorrect: false });
  });

  it('rejects answers without words before saving', async () => {
    const { repo, submit } = setup();
    await expect(submit('...')).rejects.toThrow(BadRequestException);
    expect(repo.createAttempt).not.toHaveBeenCalled();
  });
});
