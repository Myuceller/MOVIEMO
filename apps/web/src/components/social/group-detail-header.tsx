'use client';
import { ArrowLeft, Clapperboard, ListPlus, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './groups-panel.module.css';

export function GroupDetailHeader({
  groupName,
  photo,
  memberNames,
  canInvite,
  onBack,
  onInvite,
  onShareMovie,
  onShareList,
}: {
  groupName: string;
  photo: ReactNode;
  memberNames: string[];
  canInvite: boolean;
  onBack: () => void;
  onInvite: () => void;
  onShareMovie: () => void;
  onShareList: () => void;
}) {
  return <header className={styles.groupHeader}>
    <button type="button" className={styles.backButton} onClick={onBack}>
      <ArrowLeft size={16} aria-hidden="true" /> 내 그룹
    </button>
    <div className={styles.groupIdentity}>
      {photo}
      <div>
        <h2>{groupName}</h2>
        <p>멤버 {memberNames.length}명 · {memberNames.join(', ')}</p>
      </div>
      {canInvite && <button type="button" className={styles.inviteButton} onClick={onInvite}>
        <UserPlus size={16} aria-hidden="true" /> 친구 초대
      </button>}
    </div>
    <div className={styles.shareButtons}>
      <button type="button" onClick={onShareMovie}><Clapperboard size={17} aria-hidden="true" /> 영화 공유</button>
      <button type="button" onClick={onShareList}><ListPlus size={17} aria-hidden="true" /> 내 리스트 공유</button>
    </div>
  </header>;
}
