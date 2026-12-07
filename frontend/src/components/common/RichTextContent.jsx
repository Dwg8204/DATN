import { memo, useMemo } from 'react';
import { sanitizeRichText, toRichTextHtml } from './richText';
import styles from './RichTextContent.module.css';

function RichTextContent({ value, as: Element = 'div', className = '', lang, translate }) {
  const html = useMemo(() => sanitizeRichText(toRichTextHtml(value)), [value]);
  return <Element lang={lang} translate={translate} className={`${styles.content} ${className}`} dangerouslySetInnerHTML={{ __html: html }}/>;
}

export default memo(RichTextContent);

