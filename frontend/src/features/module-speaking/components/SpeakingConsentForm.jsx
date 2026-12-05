import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiTranslation } from '../../../i18n/useUiTranslation.jsx';
import styles from './SpeakingAiConsentGate.module.css';

export default function SpeakingConsentForm({ inline = false, practice = false, saving, onAgree, onDecline }) {
  const ui = useUiTranslation();
  const { i18n } = useTranslation();
  const [accepted, setAccepted] = useState(false);
  return <section className={inline ? styles.inlinePanel : [styles.panel, practice && styles.practicePanel].filter(Boolean).join(' ')} aria-label={ui("Consent to Speaking AI assessment")}>
    {practice && <h1 className={styles.practiceTitle}>
      {i18n.language.startsWith('vi') ? 'Xác nhận trước khi luyện Nói' : 'Speaking practice confirmation'}
    </h1>}
    <p>{i18n.language.startsWith('vi')
      ? <>Chúng tôi sẽ ghi âm và sử dụng giọng nói của bạn để đánh giá kết quả.<br />Hãy tích nếu bạn đồng ý.</>
      : 'We will record and use your voice to assess your performance. Tick the box if you agree.'}</p>
    <label><input type="checkbox" checked={accepted} disabled={saving}
      onChange={event => setAccepted(event.target.checked)} />{' '}
      {i18n.language.startsWith('vi')
        ? 'Tôi đồng ý gửi bản ghi âm để chấm bài.'
        : 'I agree to submit my recording for assessment.'}
    </label>
    <div className={styles.actions}>
      <button type="button" disabled={saving} onClick={onDecline}>{i18n.language.startsWith('vi') ? 'Từ chối và quay lại' : 'Decline and Go back'}</button>
      <button type="button" disabled={!accepted || saving} onClick={() => onAgree()}>{saving ? ui("Saving…") : (i18n.language.startsWith('vi') ? 'Đồng ý và tiếp tục' : 'Agree and Continue')}</button>
    </div>
  </section>;
}
