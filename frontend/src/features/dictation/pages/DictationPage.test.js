import { withUiTranslationMocks } from "../../../../tests/helpers/mockUiTranslation.js";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';

const compiled = transformSync(readFileSync(new URL('./DictationPage.jsx', import.meta.url), 'utf8'), { loader: 'jsx', format: 'cjs', jsx: 'automatic' }).code;
const ConfirmModal = () => null;
const jsx = (type, props) => ({ type, props });
const walk = node => !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(walk)];
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

function harness(tab = 'words', topicMode = null) {
  let cursor = 0, effects = [], saving = false, owner = 'user-1', remove = async () => ({ deleted: true });
  const slots = [], calls = [], errors = [], spoken = [], writes = [];
  const hooks = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }]; },
    useRef(initial) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useEffect(effect, deps) { const index = cursor++; if (!slots[index] || deps.some((value, i) => value !== slots[index].deps[i])) { slots[index] = { deps }; effects.push(effect); } },
  };
  const query = new URLSearchParams({ mode: 'notebook', tab });
  if (topicMode) { query.set('mode', topicMode); query.set('topic', 'topic-1'); }
  const word = { id: 'word-entry', notebookId: 'notebook-word', word: 'look after', meaning: 'chăm sóc', topic: 'Daily life', type: 'phrase' };
  const sentence = { id: 'exercise-id', notebookId: 'notebook-sentence', title: 'My morning', transcript: 'I wake up early.', topic: 'Daily life' };
  word.folderId = sentence.folderId = 'topic-1';
  const words = [word], ratings = {};
  const component = { __esModule: true, default: () => null };
  const mocks = {
    react: hooks,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-router-dom': { Link: () => null, useSearchParams: () => [query, updater => { const next = typeof updater === 'function' ? updater(query) : new URLSearchParams(updater); for (const key of [...query.keys()]) query.delete(key); next.forEach((value, key) => query.set(key, value)); }] },
    'react-i18next': { useTranslation: () => ({ t: (key, values) => `${key}${values?.name ? `:${values.name}` : ''}` }) },
    'lucide-react': new Proxy({}, { get: () => () => null }),
    '../../../components/common/Pagination': component,
    '../../../components/common/PageLoader.jsx': component,
    '../../../components/common/AnswerSelect': component,
    '../../../components/common/ConfirmModal': { __esModule: true, default: ConfirmModal },
    '../../../context/AuthContext': { useAuth: () => ({ user: { id: owner }, isAuthReady: true }) },
    '../../../context/ToastContext': { useToast: () => ({ showError: message => errors.push(message), showSuccess() {}, showInfo() {}, dismissToast() {} }) },
    '../hooks/useStudyData': { useStudyData: () => ({ data: { topics: [{ id: 'topic-1', name: 'Daily life' }], words, exercises: [sentence], progress: {}, ratings }, loading: false, saving, mutate: async operation => { saving = true; try { return await operation(); } finally { saving = false; } } }) },
    '../services/studyApi': { studyApi: { remove: id => { calls.push(id); return remove(); }, create: async dto => { writes.push(dto); return { id: 'created' }; } } },
    '../utils/legacyStudyImport': { hasLegacyStudyData: () => false },
    '../../../services/apiError': { normalizeApiError: cause => ({ message: cause.message }) },
    './DictationPage.module.css': { __esModule: true, default: new Proxy({}, { get: (_target, key) => key }) },
    '../components/VocabularyWordInput': component,
    '../components/VocabularyBulkImport': component,
  };
  const module = { exports: {} };
  runInNewContext(compiled, { module, require: withUiTranslationMocks(name => { if (!(name in mocks)) throw new Error(`Unexpected import: ${name}`); return mocks[name]; }), URLSearchParams, crypto: { randomUUID: () => 'test-create-uuid' },
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    window: { speechSynthesis: { cancel() {}, speak: utterance => spoken.push(utterance) }, addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null }, confirm: () => { throw new Error('Native confirmation must not be used'); } } });
  return {
    word, words, ratings, sentence, calls, errors, query, spoken, writes,
    setReview: handler => { mocks['../services/studyApi'].studyApi.review = handler; },
    setSubmit: handler => { mocks['../services/studyApi'].studyApi.submit = handler; },
    setRemove: handler => { remove = handler; },
    setOwner: value => { owner = value; },
    render() { cursor = 0; effects = []; const tree = module.exports.default(); effects.forEach(effect => effect()); return walk(tree); },
    modal() { return this.render().find(node => node.type === ConfirmModal)?.props; },
    open() { const nodes = this.render(); nodes.find(node => node.props?.className === 'deleteSavedItem').props.onClick(); return this.modal(); },
    openCreate() { this.render().find(node => node.props?.className === 'createButton').props.onClick(); return this.wordInput(); },
    wordInput() { return this.render().find(node => node.props?.knownWords)?.props; },
    wordType() { return this.render().find(node => node.props?.ariaLabel === 'dictation.wordType')?.props; },
  };
}

test('Browse unmarks a known word in place and advances when marked known again', async () => {
  const h = harness('words', 'browse');
  h.words.push({ ...h.word, id: 'second', word: 'close' });
  h.ratings[h.word.id] = 'know';
  const reviews = [];
  h.setReview(async ({ notebookItemId, rating }) => {
    reviews.push([notebookItemId, rating]);
    h.ratings[notebookItemId] = rating === 'KNOWN' ? 'know' : 'learning';
    return { saved: true };
  });
  const toggle = () => h.render().find(node => node.type === 'button' && node.props.title?.startsWith('dictation.mark')).props;
  assert.equal(toggle()['aria-pressed'], true);
  await toggle().onClick();
  assert.deepEqual(reviews, [[h.word.id, 'LEARNING']]);
  assert.equal(toggle()['aria-pressed'], false);
  assert.ok(toggle().children.includes('dictation.markKnown'));
  await toggle().onClick();
  assert.deepEqual(reviews[1], [h.word.id, 'KNOWN']);
  assert.equal(toggle()['aria-pressed'], false, 'the second word is now shown');
  h.render().find(node => node.props?.className === 'referenceActions').props.children[0].props.onClick();
  assert.equal(toggle()['aria-pressed'], true);
});

test('dictation shows trailing words struck through and preserves the server score', async () => {
  const h = harness('sentences', 'dictation');
  h.setSubmit(async () => ({
    data: { accuracy: '66.67' },
    feedback: { wordResults: [
      ...['i', 'wake', 'up', 'early'].map(target => ({ target, typed: target, isCorrect: true })),
      { target: '', typed: 'today', isCorrect: false },
      { target: '', typed: 'too', isCorrect: false },
    ] },
  }));
  h.render().find(node => node.props?.id === 'dictation-answer').props.onChange({ target: { value: 'I wake up early today too' } });
  await h.render().find(node => node.props?.className === 'checkButton').props.onClick();
  const result = h.render();
  assert.deepEqual(result.filter(node => node.type === 'del').map(node => node.props.children), ['today', 'too']);
  assert.ok(result.some(node => node.type === 'strong' && node.props.children[0] === 66.67));
});

test('choosing a suggestion locks the actual Word type and saves it without UI-only metadata', async () => {
  const h = harness(), input = h.openCreate(), snapshot = { ...input.item };
  input.onChange('make', { lookup: true, fromSuggestion: true });
  assert.equal(h.wordType().disabled, true);
  h.wordInput().onResolved('make', { type: 'verb', meaning: 'làm', example: 'I make progress.' }, snapshot, { fromSuggestion: true });
  assert.equal(h.wordType().value, 'verb'); assert.equal(h.wordType().disabled, true);
  h.wordType().onChange({ target: { value: 'noun' } }); assert.equal(h.wordType().value, 'verb');
  h.render().find(node => node.type === 'button' && node.props.children === 'dictation.word').props.onClick();
  assert.equal(h.wordType().disabled, true); assert.equal(h.wordType().value, 'verb');
  await h.render().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(h.writes[0].type, 'verb'); assert.equal('typeLocked' in h.writes[0], false);
});

test('changing words and unsuccessful lookups unlock Word type; manual words remain editable', () => {
  const h = harness(), input = h.openCreate(), snapshot = { ...input.item };
  input.onChange('make', { lookup: true, fromSuggestion: true });
  h.wordInput().onResolved('make', { type: 'verb' }, snapshot, { fromSuggestion: true });
  h.wordInput().onChange('handmade'); assert.equal(h.wordType().disabled, false);
  h.wordType().onChange({ target: { value: 'adjective' } }); assert.equal(h.wordType().value, 'adjective');
  h.wordInput().onResolved('make', { type: 'verb' }, snapshot, { fromSuggestion: true });
  assert.equal(h.wordType().disabled, false, 'late lookup cannot relock a different word');
  h.wordInput().onChange('other', { lookup: true, fromSuggestion: true });
  h.wordInput().onResolved('other', {}, snapshot, { fromSuggestion: true });
  assert.equal(h.wordType().disabled, false);
});

test('dictionary part-of-speech outside the original five options is retained, not converted to phrase', () => {
  const h = harness(), input = h.openCreate(), snapshot = { ...input.item };
  input.onChange('under', { lookup: true, fromSuggestion: true });
  h.wordInput().onResolved('under', { type: 'preposition' }, snapshot, { fromSuggestion: true });
  assert.equal(h.wordType().value, 'preposition'); assert.equal(h.wordType().disabled, true);
  assert.ok(h.wordType().options.includes('preposition'));
});

test('word/phrase deletion opens the shared popup, cancel never calls the API', () => {
  const h = harness(), popup = h.open();
  assert.equal(popup.title, 'dictation.deleteWordTitle');
  assert.equal(popup.message, 'dictation.deleteConfirm:look after');
  assert.equal(popup.confirmText, 'dictation.deleteAction');
  assert.equal(h.calls.length, 0);
  popup.onCancel();
  assert.equal(h.modal(), undefined);
  assert.equal(h.calls.length, 0);
});

test('Quiz and Match expose the answered and selected visual states', () => {
  const quiz = harness('words', 'quiz');
  quiz.render();
  const option = quiz.render().find(node => node.type === 'button' && node.props['aria-pressed'] === false);
  option.props.onClick();
  assert.ok(quiz.render().some(node => node.props?.className === 'correctQuizOption' && node.props.disabled));
  const match = harness('words', 'matching');
  match.render();
  const word = match.render().find(node => node.type === 'button' && node.props['aria-pressed'] === false);
  word.props.onClick();
  assert.ok(match.render().some(node => node.props?.className === 'selectedMatch' && node.props['aria-pressed']));
});

test('confirm removes only the captured notebook id and closes the popup on success', async () => {
  const h = harness();
  await h.open().onConfirm();
  assert.deepEqual(h.calls, ['notebook-word']);
  assert.equal(h.modal(), undefined);
  assert.ok(h.render().some(node => [node.props?.children].flat(Infinity).includes('dictation.itemDeleted:look after')));
});

test('saved sentences use the same popup and their notebook id, not the exercise id', async () => {
  const h = harness('sentences'), popup = h.open();
  assert.equal(popup.title, 'dictation.deleteSentenceTitle');
  assert.equal(popup.message, 'dictation.deleteConfirm:My morning');
  await popup.onConfirm();
  assert.deepEqual(h.calls, ['notebook-sentence']);
});

test('pending deletion prevents duplicate requests and cancellation', async () => {
  const h = harness(), pending = deferred(); h.setRemove(() => pending.promise);
  const popup = h.open(), first = popup.onConfirm();
  await popup.onConfirm();
  popup.onCancel();
  assert.equal(h.modal().busy, true);
  assert.deepEqual(h.calls, ['notebook-word']);
  pending.resolve({ deleted: true }); await first;
  assert.equal(h.modal(), undefined);
});

test('failed deletion keeps the popup and can be retried without a false success notice', async () => {
  const h = harness(); h.setRemove(async () => { throw new Error('offline'); });
  await h.open().onConfirm();
  assert.deepEqual(h.errors, ['offline']);
  assert.ok(h.modal());
  assert.equal(h.modal().busy, false);
  h.setRemove(async () => ({ deleted: true })); await h.modal().onConfirm();
  assert.equal(h.modal(), undefined);
});

test('account changes dismiss the previous account deletion target', async () => {
  const h = harness(); h.open(); h.setOwner('user-2'); h.render();
  assert.equal(h.modal(), undefined);
  assert.equal(h.calls.length, 0);
});

test('topic study modes hide Notebook while keeping Dictation and the four vocabulary activities', () => {
  const expected = ['dictation.dictation', 'dictation.browseWords', 'dictation.flashcard', 'dictation.quiz', 'dictation.matching'];
  for (const mode of ['dictation', 'browse', 'flashcard', 'quiz', 'matching']) {
    const h = harness('words', mode);
    const nav = h.render().find(node => node.props?.className === 'selectedTopicModes');
    assert.ok(nav, mode);
    const buttons = walk(nav).filter(node => node.type === 'button');
    assert.deepEqual(buttons.map(node => node.props.children.find(child => typeof child === 'string' && child.startsWith('dictation.'))), expected);
    assert.equal(buttons.filter(node => node.props.className === 'activeStudyMode').length, 1);
  }
});

test('remaining activities retain the selected topic and Notebook stays accessible from the landing page', () => {
  const h = harness('words', 'dictation');
  const nav = h.render().find(node => node.props?.className === 'selectedTopicModes');
  walk(nav).find(node => node.type === 'button' && node.props.children.includes('dictation.flashcard')).props.onClick();
  assert.equal(h.query.get('mode'), 'flashcard');
  assert.equal(h.query.get('topic'), 'topic-1');
  const nodes = h.render();
  nodes.find(node => node.props?.['aria-label'] === 'dictation.backToTopics').props.onClick();
  assert.equal(h.query.get('topic'), null);
  assert.ok(h.render().some(node => node.type === 'button' && [node.props?.children].flat(Infinity).includes('dictation.notebook')));
});

test('notebook word audio reads the displayed word or phrase, not its meaning or example', () => {
  const h = harness(); h.word.example = 'My colleague looks after the children.';
  h.render().find(node => node.props?.['aria-label'] === 'dictation.listenTo').props.onClick();
  assert.equal(h.spoken.length, 1);
  assert.equal(h.spoken[0].text, 'look after');
  assert.equal(h.spoken[0].lang, 'en-GB');
  assert.equal(h.spoken[0].rate, 0.85);
});

test('saved sentence audio reads the title phrase, not the longer practice transcript', () => {
  const h = harness('sentences');
  h.sentence.title = 'make progress';
  h.sentence.transcript = 'Practicing every day helps me make progress quickly.';
  h.render().find(node => node.props?.['aria-label'] === 'dictation.listenTo').props.onClick();
  assert.equal(h.spoken.length, 1);
  assert.equal(h.spoken[0].text, 'make progress');
  assert.notEqual(h.spoken[0].text, h.sentence.transcript);
});

test('Dictation exercise playback still reads the full transcript for listening practice', () => {
  const h = harness('words', 'dictation'); h.sentence.accent = 'en-GB';
  h.render().find(node => node.props?.['aria-label'] === 'dictation.playSentence').props.onClick();
  assert.equal(h.spoken.length, 1);
  assert.equal(h.spoken[0].text, h.sentence.transcript);
});
