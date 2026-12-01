import Modal from './Modal';
import styles from './TestPickerDialog.module.css';
export default function TestPickerDialog({title,onClose,searchLabel,search,onSearch,filter,items,selected,onChoose,footer,children}) {
return <Modal title={title} onClose={onClose} footer={footer}><div className={styles.filters}><input type="search" autoFocus aria-label={searchLabel} placeholder={searchLabel} value={search} onChange={e=>onSearch(e.target.value)}/>{filter}</div>
<div className={styles.results}>{items.map(item=><button type="button" key={item.snapshotId||item.testId} aria-pressed={item.snapshotId===selected} onClick={()=>onChoose(item)}><strong>{item.title}</strong><span>{item.statusLabel} · v{item.version} {item.snapshotId===selected?'✓':''}</span></button>)}{children}</div></Modal>;
}
