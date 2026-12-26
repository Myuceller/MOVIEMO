import styles from './content-skeleton.module.css';

type SkeletonVariant =
  | 'groups'
  | 'group-detail'
  | 'people'
  | 'records'
  | 'rows'
  | 'movie-rows'
  | 'posters'
  | 'profile'
  | 'settings'
  | 'movie-detail';

export function ContentSkeleton({ variant, label, count }: {
  variant: SkeletonVariant;
  label: string;
  count?: number;
}) {
  const itemCount = count ?? (variant === 'posters' ? 8 : 4);
  const isRow = variant === 'rows' || variant === 'movie-rows';
  const showIntro = variant === 'group-detail' || variant === 'profile'
    || variant === 'settings' || variant === 'movie-detail';
  const gridClass = variant === 'posters'
    ? styles.posterGrid
    : variant === 'people' || variant === 'records' ? styles.cardGrid : styles.stack;

  return <div className={styles.root} data-variant={variant} role="status" aria-label={label} aria-busy="true">
    <span className={styles.srOnly}>{label}</span>
    <div aria-hidden="true">
      {showIntro && <div className={`${styles.intro} ${variant === 'profile' ? styles.center : ''}`}>
        {(variant === 'profile' || variant === 'settings') && <span className={`${styles.block} ${styles.avatarLarge}`} />}
        {variant === 'movie-detail' && <span className={`${styles.block} ${styles.detailPoster}`} />}
        <div className={styles.lines}>
          <span className={`${styles.block} ${styles.title}`} />
          <span className={`${styles.block} ${styles.short}`} />
          <span className={`${styles.block} ${styles.medium}`} />
        </div>
      </div>}
      <div className={gridClass}>
        {Array.from({ length: itemCount }, (_, index) => {
          if (variant === 'posters') {
            return <div className={styles.posterItem} key={index}>
              <span className={`${styles.block} ${styles.poster}`} />
              <span className={`${styles.block} ${styles.line}`} />
              <span className={`${styles.block} ${styles.short}`} />
            </div>;
          }
          return <div key={index} className={isRow ? styles.row : styles.card}>
            {(variant === 'people' || variant === 'rows') && <span className={`${styles.block} ${styles.avatar}`} />}
            {(variant === 'records' || variant === 'movie-rows') && <span className={`${styles.block} ${styles.smallPoster}`} />}
            <div className={styles.lines}>
              <span className={`${styles.block} ${styles.medium}`} />
              <span className={`${styles.block} ${styles.short}`} />
            </div>
          </div>;
        })}
      </div>
    </div>
  </div>;
}
