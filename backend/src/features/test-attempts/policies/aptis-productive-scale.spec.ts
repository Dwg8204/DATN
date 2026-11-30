import { fullProductiveEstimate, scaleQualityFlags, taskDescriptors, TaskRating, validateRating } from './aptis-productive-scale';

function writing(points: number[]) {
  return points.map((taskRating, index): TaskRating => {
    const partNumber = (index + 1) as TaskRating['partNumber'];
    return { partNumber, taskRating, ratingDescriptorLevel: taskDescriptors('WRITING', partNumber)[taskRating], hasLanguage: taskRating > 0 };
  });
}
describe('AptiMate productive scale', () => {
  it.each([{ pts: [3,5,4,3], score: 42, band: 'B2' }, { pts: [3,4,3,1], score: 30, band: 'B1' },
    { pts: [3,2,3,0], score: 24, band: 'A2' }, { pts: [0,0,0,0], score: 0, band: null }])(
    'maps $pts to $score/50', ({ pts, score, band }) => {
      expect(fullProductiveEstimate('WRITING', writing(pts))).toMatchObject({ score, estimatedCefr: band });
    });
  it('flags only opinions more than one General band away', () => {
    expect(scaleQualityFlags('C', 'C2')).toEqual([]);
    expect(scaleQualityFlags('B1', 'A1')).toEqual(['SCALE_CEFR_MISMATCH']);
    expect(scaleQualityFlags('B1', null)).toEqual([]);
  });
  it('rejects incorrect tags and fractional ratings', () => {
    const row = writing([3])[0];
    expect(() => validateRating('WRITING', { ...row, ratingDescriptorLevel: 'C1' })).toThrow();
    expect(() => validateRating('WRITING', { ...row, taskRating: 2.5 })).toThrow();
  });
  it('does not generate a skill score for partial or duplicate parts', () => {
    expect(() => fullProductiveEstimate('WRITING', writing([3]))).toThrow();
    const rows = writing([3,5,4,3]);
    expect(() => fullProductiveEstimate('WRITING', [rows[0], ...rows.slice(0,3)])).toThrow();
  });
});
