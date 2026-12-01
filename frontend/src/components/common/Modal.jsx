import { useUiTranslation } from "../../i18n/useUiTranslation.jsx";
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import styles from './Modal.module.css';

export default function Modal({ title, onClose, children, footer, className = "", id, onTouchStart, onTouchEnd }) {
  const ui = useUiTranslation();
  const ref = useRef(null);
  useEffect(() => { const previous = document.activeElement; const dialog = ref.current; dialog.showModal(); return () => { dialog.close(); previous?.focus(); }; }, []);
  return <dialog ref={ref} id={id} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} className={`${styles.modal} ${className}`} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) { const r=e.currentTarget.getBoundingClientRect(); if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose(); } }}>
    <header><h2>{ui(title)}</h2><button type="button" aria-label={ui("Close")} onClick={onClose}><X /></button></header>{children}{footer && <footer className={styles.footer}>{footer}</footer>}
  </dialog>;
}
