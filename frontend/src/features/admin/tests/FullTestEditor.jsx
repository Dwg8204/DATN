import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import ImageField from '../shared-test-builder/ImageField';
import { writingTestsApi } from '../writing/services/writingTestsApi';
import styles from './FullTestManager.module.css';

const paths = {
  GRAMMAR_VOCAB: 'grammar',
  READING: 'reading',
  LISTENING: 'listening',
  WRITING: 'writing',
  SPEAKING: 'speaking',
};
const defaultOrder = Object.keys(paths);

function editorModel(row, purpose) {
  return {
    id: row?.id,
    version: row?.version,
    purpose,
    title: row?.title ?? '',
    pictureUrl: row?.cover?.pictureUrl ?? '',
    description: row?.part_contents.description ?? '',
    order: row?.part_contents.order ?? defaultOrder,
    components: row?.part_contents.components ?? [],
  };
}

export default function FullTestEditor({ row, purpose, preview: readOnly, candidates, busy, save, close }) {
  const { t } = useTranslation();
  const label = (key) => t('fullTestAdmin.' + key);
  const [form, setForm] = useState(() => editorModel(row, purpose));
  const [preview, setPreview] = useState(readOnly);
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  function move(index, step) {
    const order = [...form.order];
    [order[index], order[index + step]] = [order[index + step], order[index]];
    change('order', order);
  }
  function choose(skill, choice) {
    const others = form.components.filter((c) => c.component !== skill);
    change('components', choice ? [...others, choice] : others);
  }
  return (
    <form
      className={styles.editor}
      onSubmit={(e) => {
        e.preventDefault();
        if (!preview) save(form, e.nativeEvent.submitter?.value === 'publish');
      }}
    >
      <h2>{label(preview ? 'preview' : row ? 'edit' : 'create')}</h2>
      <fieldset disabled={busy || preview}>
        <label>
          {label('title')}
          <input
            required
            maxLength={255}
            value={form.title}
            onChange={(e) => change('title', e.target.value)}
          />
        </label>
        <label>
          {label('description')}
          <textarea
            maxLength={4000}
            value={form.description}
            onChange={(e) => change('description', e.target.value)}
          />
        </label>
        <ImageField
          label={label('cover')}
          readOnly={preview}
          value={form.pictureUrl}
          onChange={(value) => change('pictureUrl', value)}
          uploadFile={writingTestsApi.uploadCover}
        />
      </fieldset>
      <ol className={styles.parts}>
        {form.order.map((skill, index) => {
          const selected = form.components.find((c) => c.component === skill);
          const choices = candidates.filter((c) => c.component === skill);
          const latest = selected && choices.find((c) => c.testId === selected.testId);
          const stale = selected && latest?.snapshotId !== selected.snapshotId;
          return (
            <li key={skill}>
              <strong>
                {index + 1}. {label(skill)}
              </strong>
              {preview ? (
                selected ? (
                  <Link
                    target="_blank"
                    rel="noopener noreferrer"
                    to={`/admin/tests/${paths[skill]}/${selected.testId}/preview?snapshot=${selected.snapshotId}`}
                  >
                    {selected.title} · v{selected.version}
                  </Link>
                ) : (
                  <span>{label('missing')}</span>
                )
              ) : (
                <>
                  <select
                    aria-label={label(skill)}
                    disabled={busy}
                    value={selected?.snapshotId ?? ''}
                    onChange={(e) =>
                      choose(
                        skill,
                        choices.find((c) => c.snapshotId === e.target.value),
                      )
                    }
                  >
                    <option value="">{label('choose')}</option>
                    {(stale ? [selected, ...choices] : choices).map((c) => (
                      <option key={c.snapshotId} value={c.snapshotId}>
                        {c.title} · v{c.version}
                      </option>
                    ))}
                  </select>
                  <div className={styles.actions}>
                    {[-1, 1].map((step) => (
                      <button
                        key={step}
                        type="button"
                        disabled={busy || !form.order[index + step]}
                        aria-label={label(step < 0 ? 'up' : 'down') + ' ' + label(skill)}
                        onClick={() => move(index, step)}
                      >
                        {step < 0 ? '↑' : '↓'}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {stale && (
                <small>
                  {label(latest ? 'newVersion' : 'unavailable')}{' '}
                  {latest && !preview && (
                    <button type="button" onClick={() => choose(skill, latest)}>
                      {label('update')}
                    </button>
                  )}
                </small>
              )}
            </li>
          );
        })}
      </ol>
      <div className={styles.actions}>
        {!preview && (
          <>
            <button type="button" disabled={busy} onClick={() => change('order', defaultOrder)}>
              {label('reset')}
            </button>
            <button disabled={busy}>{label('save')}</button>
            <button value="publish" disabled={busy || form.components.length !== defaultOrder.length}>
              {label('publish')}
            </button>
          </>
        )}
        {!readOnly && (
          <button type="button" disabled={busy} onClick={() => setPreview(!preview)}>
            {label(preview ? 'edit' : 'preview')}
          </button>
        )}
        <button type="button" disabled={busy} onClick={close}>
          {label('back')}
        </button>
      </div>
    </form>
  );
}
