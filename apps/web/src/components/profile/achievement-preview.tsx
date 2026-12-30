"use client";

import { SlidingGroup } from "@/components/ui/sliding-group";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import type { ReactNode } from "react";
import { Trophy } from "lucide-react";
import { achievements, type AchievementDefinition } from "@/lib/achievements";
import { AvatarPlaceholder, TextPlaceholder } from "@/components/social/social-placeholder";
import { UserAvatar } from "./user-avatar";
import styles from "./achievements.module.css";

export const initialAchievementCount = 24;
const filters = [
  defineMessage("전체"),
  defineMessage("획득"),
  defineMessage("시작"),
  defineMessage("누적 관람"),
  defineMessage("취향"),
  defineMessage("기록"),
  defineMessage("꾸준함"),
  defineMessage("황금"),
];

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
  const { t } = useI18n();
  return (
    <>
      <div className={styles.summary}>
        <div>
          <span className={styles.eyebrow}>MY SCENE COLLECTION</span>
          <h3>{t("기록이 나의 모습이 돼요.")}</h3>
          <p>{t("한 달에 한 편도 좋아요. 나만의 속도로 모아보세요.")}</p>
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
          <small>{t("지금 장착한 칭호")}</small>
          <strong>{currentTitle ?? <TextPlaceholder width="5em" />}</strong>
          <span>{t("내 사진은 그대로, 취향을 더해요.")}</span>
        </div>
      </div>
      <label className={styles.search}>
        <span>{t("도전과제 찾기")}</span>
        <input
          type="search"
          disabled={!onSearch}
          value={search}
          onChange={event => onSearch?.(event.target.value)}
          placeholder={t("칭호, 장르, 달성 조건 검색")}
        />
      </label>
      <SlidingGroup className={styles.filters} label={t("도전과제 분류")} value={filter}>
        {filters.map(value => (
          <button
            type="button"
            key={value}
            disabled={!onFilter}
            aria-pressed={filter === value}
            onClick={() => onFilter?.(value)}
          >
            {t(value)}
          </button>
        ))}
      </SlidingGroup>
      <p className={styles.notice} role="status">{notice}</p>
      <p className={styles.results}>
        {t("{total}개 도전과제 · {shown}개 표시", {
          total: resultCount,
          shown: Math.min(visibleCount, resultCount),
        })}
      </p>
    </>
  );
}

export function AchievementDescription({ item, children }: {
  item: AchievementDefinition;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <>
      <span className={styles.preview}>{children}</span>
      {item.ornament?.metal && (
        <span className={styles.metalLabel} data-metal={item.ornament.metal}>
          {{ bronze: t("동색"), silver: t("은색"), gold: t("금색") }[item.ornament.metal]} {" "}{t("칭호")}
        </span>
      )}
      <span className={styles.rank}>
        {item.ornament && t(item.ornament.label)}
        {item.metric === "genre" || item.metric === "movies"
          ? t(" · {count, number}편", { count: item.target })
          : ""}
      </span>
      <strong>{t(item.title)}</strong>
      <span className={styles.condition}>{t(item.condition)}</span>
    </>
  );
}

interface AchievementsSkeletonProps {
  viewer?: { userId: string; name: string; imageUrl?: string | null };
  failure?: ReactNode;
}

export function AchievementsSkeleton({ viewer, failure }: AchievementsSkeletonProps) {
  const { t } = useI18n();
  return (
    <section className={styles.panel} aria-label={t("나의 도전과제")}>
      <AchievementIntro failure={failure} notice={failure ? undefined : t("나의 진행도를 불러오고 있어요…")} />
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
            <small>{failure ? t("진행도를 불러오지 못했어요") : <TextPlaceholder width="4em" />}</small>
            <span className={styles.ownership} aria-hidden="true">
              {!failure && <TextPlaceholder width="9em" />}
            </span>
          </article>
        ))}
      </div>
    </section>
  );
}
