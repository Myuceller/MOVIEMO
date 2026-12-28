import type { ReactNode } from "react";
import { Trophy } from "lucide-react";
import { achievements, type AchievementDefinition } from "@/lib/achievements";
import { AvatarPlaceholder, TextPlaceholder } from "@/components/social/social-placeholder";
import { UserAvatar } from "./user-avatar";
import styles from "./achievements.module.css";

export const initialAchievementCount = 24;

interface AchievementIntroProps {
  unlocked?: number;
  currentAvatar?: ReactNode;
  currentTitle?: string;
  failure?: ReactNode;
  notice?: string;
  search?: string;
  filter?: string;
  onSearch?: (search: string) => void;
  onFilter?: (filter: string) => void;
  resultCount?: number;
  visibleCount?: number;
}

export function AchievementIntro({
  unlocked, currentAvatar, currentTitle, failure, notice,
  search = "", filter = "전체", onSearch, onFilter,
  resultCount = achievements.length, visibleCount = initialAchievementCount,
}: AchievementIntroProps) {
  return (
    <>
      <div className={styles.summary}>
        <div>
          <span className={styles.eyebrow}>MY SCENE COLLECTION</span>
          <h3>기록이 나의 모습이 돼요.</h3>
          <p>한 달에 한 편도 좋아요. 나만의 속도로 모아보세요.</p>
        </div>
        <span className={styles.total}>
          <Trophy size={18} aria-hidden="true" />
          <b>{unlocked ?? "—"}</b> / {achievements.length}
        </span>
      </div>
      {failure}
      <div className={styles.current}>
        {currentAvatar ?? <AvatarPlaceholder large />}
        <div>
          <small>지금 장착한 칭호</small>
          <strong>{currentTitle ?? <TextPlaceholder width="5em" />}</strong>
          <span>내 사진은 그대로, 취향을 더해요.</span>
        </div>
      </div>
      <label className={styles.search}>
        <span>도전과제 찾기</span>
        <input
          type="search"
          disabled={!onSearch}
          value={search}
          onChange={event => onSearch?.(event.target.value)}
          placeholder="칭호, 장르, 달성 조건 검색"
        />
      </label>
      <div className={styles.filters} role="group" aria-label="도전과제 분류">
        {["전체", "획득", "시작", "누적 관람", "취향", "기록", "꾸준함", "황금"].map(value => (
          <button
            type="button"
            key={value}
            disabled={!onFilter}
            aria-pressed={filter === value}
            onClick={() => onFilter?.(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <p className={styles.notice} role="status">{notice}</p>
      <p className={styles.results}>
        {resultCount}개 도전과제 · {Math.min(visibleCount, resultCount)}개 표시
      </p>
    </>
  );
}

export function AchievementDescription({ item, children }: {
  item: AchievementDefinition;
  children: ReactNode;
}) {
  return (
    <>
      <span className={styles.preview}>{children}</span>
      {item.ornament?.metal && (
        <span className={styles.metalLabel} data-metal={item.ornament.metal}>
          {{ bronze: "동색", silver: "은색", gold: "금색" }[item.ornament.metal]} 칭호
        </span>
      )}
      <span className={styles.rank}>
        {item.ornament?.label}
        {item.metric === "genre" || item.metric === "movies"
          ? ` · ${item.target.toLocaleString("ko-KR")}편`
          : ""}
      </span>
      <strong>{item.title}</strong>
      <span className={styles.condition}>{item.condition}</span>
    </>
  );
}

interface AchievementsSkeletonProps {
  viewer?: { userId: string; name: string; imageUrl?: string | null };
  failure?: ReactNode;
}

export function AchievementsSkeleton({ viewer, failure }: AchievementsSkeletonProps) {
  return (
    <section className={styles.panel} aria-label="나의 도전과제">
      <AchievementIntro failure={failure} notice={failure ? undefined : "나의 진행도를 불러오고 있어요…"} />
      <div className={styles.grid} aria-busy={!failure}>
        {achievements.slice(0, initialAchievementCount).map(item => (
          <article key={item.id} className={styles.card} data-metal={item.ornament?.metal}
            data-gold={item.ornament?.metal === "gold" || undefined}>
            <span className={styles.cardState} aria-hidden="true">
              {!failure && <TextPlaceholder width="3.5em" />}
            </span>
            <AchievementDescription item={item}>
              {viewer ? <UserAvatar {...viewer} size="large" titleId={item.id} /> : <AvatarPlaceholder large />}
            </AchievementDescription>
            <span className={styles.progress} aria-hidden="true" />
            <small>{failure ? "진행도를 불러오지 못했어요" : <TextPlaceholder width="4em" />}</small>
            <span className={styles.ownership} aria-hidden="true">
              {!failure && <TextPlaceholder width="9em" />}
            </span>
          </article>
        ))}
      </div>
    </section>
  );
}
