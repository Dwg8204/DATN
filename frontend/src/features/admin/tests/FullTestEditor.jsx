import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowUp, ArrowDown, Edit3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import Modal from '../../../components/common/Modal';
import { ChevronDown } from 'lucide-react';
import ImageField from '../shared-test-builder/ImageField';
import { writingTestsApi } from '../writing/services/writingTestsApi';
import styles from './FullTestManager.module.css';

import {paths, skillEditorUrl} from './fullTestEditorPaths';
const normalizeTitle = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim();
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
  const [pickerSkill, setPickerSkill] = useState(null);
  const [query, setQuery] = useState('');
  const current = form.components.find(c => c.component === pickerSkill);
  const options = candidates.filter(c => c.component === pickerSkill);
  if (current && !options.some(c => c.snapshotId === current.snapshotId)) options.unshift(current);
  const term = normalizeTitle(query);
  const matches = options.filter(c => normalizeTitle(c.title).includes(term));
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
    <>
    <form
      className={styles.editor}
      onSubmit={(e) => {
        e.preventDefault();
        if (!preview) save(form, e.nativeEvent.submitter?.value === 'publish');
      }}
    >
      <button className={styles.back} type="button" disabled={busy} onClick={close}><ArrowLeft size={16}/>{label('back')}</button>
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
      <div className={styles.scroll}>
        <table>
          <thead>
            <tr>
              <th>{label('skill')}</th>
              <th>{label('skillTest')}</th>
              {!preview && <th>{label('actions')}</th>}
            </tr>
          </thead>
          <tbody>
        {form.order.map((skill, index) => {
          const selected = form.components.find((c) => c.component === skill);
          const choices = candidates.filter((c) => c.component === skill);
          const latest = selected && choices.find((c) => c.testId === selected.testId);
          const stale = selected && latest?.snapshotId !== selected.snapshotId;
          return (
            <tr key={skill}>
              <th scope="row">{index + 1}. {label(skill)}</th>
              <td>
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
                <button type="button" className={styles.pickerTrigger} disabled={busy}
                  aria-haspopup="dialog" aria-label={label(skill) + ' · ' + (selected?.title ?? label('choose'))}
                  onClick={() => { setQuery(''); setPickerSkill(skill); }}>
                  <span>{selected ? selected.title + ' · v' + selected.version : label('choose')}</span>
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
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
            </td>
              {!preview && <td>
                  <div className={styles.rowActions}>
                    {selected && <Link to={skillEditorUrl(skill, selected.testId, row?.id)}
                      target="_blank" rel="noopener noreferrer" aria-label={label('edit') + ' · ' + label(skill)} title={label('edit')}><Edit3 size={16}/></Link>}
                    {[-1, 1].map((step) => (
                      <button
                        key={step}
                        type="button"
                        disabled={busy || !form.order[index + step]}
                        aria-label={label(step < 0 ? 'up' : 'down') + ' ' + label(skill)}
                        onClick={() => move(index, step)}
                      >
                        {step < 0 ? <ArrowUp size={16}/> : <ArrowDown size={16}/>}
                      </button>
                    ))}
                  </div>
              </td>}
            </tr>
          );
        })}
          </tbody>
        </table>
      </div>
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

      </div>
    </form>
    {pickerSkill && <Modal title={label('choose') + ' · ' + label(pickerSkill)} onClose={() => setPickerSkill(null)}>
      <div className={styles.picker}>
        <input type="search" autoFocus placeholder={label('searchTitle')} aria-label={label('searchTitle')}
          value={query} onChange={event => setQuery(event.target.value)} />
        <div className={styles.results}>
          {matches.map(option => (
            <button type="button" key={option.snapshotId} aria-pressed={option.snapshotId === current?.snapshotId}
              onClick={() => { choose(pickerSkill, option); setPickerSkill(null); }}>
              {option.title} · v{option.version}
            </button>
          ))}
          {!matches.length && <p role="status">{label('noMatches')}</p>}
        </div>
        {current && <button className={styles.clearChoice} type="button"
          onClick={() => { choose(pickerSkill, null); setPickerSkill(null); }}>{label('clearChoice')}</button>}
      </div>
    </Modal>}
    </>
  );
}
