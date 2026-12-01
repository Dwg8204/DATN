import {useEffect,useRef} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import Modal from '../common/Modal';
import {SKILLS} from '../../constants/skills';
import styles from './Header.module.css';
export default function SkillSheet({items,close}) {
  const {t}=useTranslation(), location=useLocation(), initial=useRef(location.key), start=useRef(null);
  useEffect(()=>{if(location.key!==initial.current)close()},[location.key,close]);
  return <Modal id="mobile-skill-sheet" className={styles.bottomSheet} title={t('fullTest.skills')} onClose={close}
    onTouchStart={e=>{start.current=e.currentTarget.scrollTop===0?e.touches[0].clientY:null}}
    onTouchEnd={e=>{if(start.current!==null && e.changedTouches[0].clientY-start.current>80)close()}}>
    <div className={styles.sheetGrid}>{items.map(item=>{
      const skill=Object.values(SKILLS).find(s=>s.key===item.key), Icon=skill.icon;
      return <div key={item.key} style={{'--skill':skill.color}}><Link to={item.to} onClick={close}><Icon size={20}/>{t('nav.'+item.key)}</Link>
      {['tests','practice'].map(path=><Link key={path} to={'/'+skill.slug+'/'+path} onClick={close}>{t(path==='tests'?'fullTest.EXAM':'fullTest.PRACTICE')} ›</Link>)}</div>
    })}</div></Modal>
}
