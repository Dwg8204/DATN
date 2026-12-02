import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HOME_FEATURES, REVIEW_IMAGES } from '../../../pages/homeFeatures';
import './FeatureShowcase.css';

function ReviewWall({ title, vi }) {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width:700px)').matches);
  const [selected, setSelected] = useState(null);
  const dialog = useRef(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width:700px)');
    const resize = () => setMobile(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    if (selected !== null) dialog.current.showModal();
  }, [selected]);
  const columns = mobile ? 2 : 5;
  const label = index => (vi ? 'Cảm nhận của người học ' : 'Learner review ') + (index + 1);
  return (
    <section id="voices">
      <h2>{title}</h2>
      <div id="wall">
        {Array.from({ length: columns }, (_, col) => {
          const indexes = REVIEW_IMAGES.map((_, i) => i).filter(i => i % columns === col);
          return <div className="track" key={col}>
            {[...indexes, ...indexes].map((index, position) =>
              <button type="button" className="shot" key={position} tabIndex={position < indexes.length ? 0 : -1}
                onClick={() => setSelected(index)}>
                <img src={REVIEW_IMAGES[index]} alt={label(index)} loading="lazy" />
              </button>
            )}
          </div>;
        })}
      </div>
      <dialog ref={dialog} id="zoom" aria-label={selected === null ? title : label(selected)}
        onClose={() => setSelected(null)} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
        {selected !== null && <img src={REVIEW_IMAGES[selected]} alt={label(selected)} />}
        <button type="button" aria-label={vi ? 'Đóng ảnh' : 'Close image'} onClick={() => dialog.current.close()}>×</button>
      </dialog>
    </section>
  );
}

export default function FeatureShowcase() {
  const { t, i18n } = useTranslation();
  const vi = i18n.language.startsWith('vi');
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const count = HOME_FEATURES.length;
  const slide = HOME_FEATURES[active];
  useEffect(() => {
    if (focused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => setActive((active + 1) % count), 5000);
    return () => window.clearTimeout(timer);
  }, [active, count, focused]);
  return <>
    <section id="showcase">
      <h2>{t('home.keyFeatures')}</h2>
      <div id="stage">
        <button id="prev" className="step" aria-label={vi ? 'Ảnh trước' : 'Previous slide'} onClick={() => setActive((active + count - 1) % count)}>‹</button>
        {HOME_FEATURES.map((item, index) => {
          const distance = (index - active + count) % count;
          const pos = distance === count - 1 ? -1 : distance;
          return <Link key={item.id} className="paper" data-pos={pos} to={item.to} tabIndex={pos === 0 ? 0 : -1}
            aria-hidden={Math.abs(pos) > 1} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
            <img src={item.image} alt={item.title + ' — ' + (vi ? item.vi : item.en)} width="1280" height="780" />
          </Link>;
        })}
        <button id="next" className="step" aria-label={vi ? 'Ảnh sau' : 'Next slide'} onClick={() => setActive((active + 1) % count)}>›</button>
      </div>
      <h3 id="caption">{slide.title}</h3>
      <p id="hint">{vi ? slide.vi : slide.en}</p>
      <div id="dots">{HOME_FEATURES.map((item, i) => <button key={item.id} aria-label={item.title}
        aria-current={i === active} onClick={() => setActive(i)} />)}</div>
    </section>
    <ReviewWall title={t('home.reviews')} vi={vi} />
  </>;
}
