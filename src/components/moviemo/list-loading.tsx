import styles from './film-lists.module.css';

export function ListLoading({detail=false}:{detail?:boolean}) {
  return <div role="status" aria-label="리스트를 불러오는 중" aria-busy="true">
    <p className={styles.loadingStatus}><span className={styles.loadingSpinner} aria-hidden="true"/>리스트를 불러오는 중…</p>
    {detail?<div className={styles.loadingFilmGrid} aria-hidden="true">{Array.from({length:9},(_,i)=><div key={i}><div className={`${styles.skeleton} ${styles.skeletonPoster}`}/><div className={`${styles.skeleton} ${styles.skeletonLine}`}/></div>)}</div>
    :<div className={styles.grid} aria-hidden="true">{Array.from({length:2},(_,i)=><div className={styles.card} key={i}><div className={`${styles.skeleton} ${styles.skeletonTitle}`}/><div className={`${styles.skeleton} ${styles.skeletonLine}`}/><div className={styles.skeletonRail}>{Array.from({length:4},(_,j)=><div key={j} className={`${styles.skeleton} ${styles.skeletonPoster}`}/>)}</div><div className={`${styles.skeleton} ${styles.skeletonLine}`}/></div>)}</div>}
  </div>;
}
