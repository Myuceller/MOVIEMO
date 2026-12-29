import { useI18n } from "@moviemo/i18n/client";
import { Plus } from "lucide-react";
import { defaultTierListRanks } from "@/types/tier-list";
import film from "./film-lists.module.css";
import tier from "./topic-tier-lists.module.css";

export function FilmListsHeading({ onCreate }: { onCreate?: () => void }) {
  const { t } = useI18n();
  return (
    <div className={film.heading}>
      <div>
        <h2>{t("나만의 영화 플레이리스트")}</h2>
        <p className={film.muted}>{t("좋아하는 영화들을 주제와 마음으로 묶어보세요.")}</p>
      </div>
      <button type="button" className={film.primary} disabled={!onCreate} onClick={onCreate}>
        <Plus size={18} /> {t("새 리스트")}
      </button>
    </div>
  );
}

export function FilmListCardsSkeleton() {
  const { t } = useI18n();
  return (
    <div className={film.grid} role="status" aria-label={t("리스트를 불러오는 중")} aria-busy="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div className={film.card} key={index} aria-hidden="true">
          <div className={film.heading}>
            <div className={film.skeletonTitle}><span className={film.skeleton} /></div>
            <span className={`${film.skeleton} ${film.badge}`} />
          </div>
          <div className={film.cover}>
            <div className={`${film.posterTrack} ${film.skeletonRail}`}>
              {Array.from({ length: 4 }, (_, slot) => (
                <div key={slot} className={`${film.posterSlot} ${film.skeleton}`} />
              ))}
            </div>
          </div>
          <div className={film.cardFooter}>
            <span className={film.skeleton} />
            <span className={film.skeleton} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function FilmListsSkeleton() {
  return (
    <div className={film.root}>
      <FilmListsHeading />
      <FilmListCardsSkeleton />
    </div>
  );
}

export function TierListsHeading({ showCreate = true, onCreate }: {
  showCreate?: boolean;
  onCreate?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className={tier.heading}>
      <h2>{t("내 티어표")}</h2>
      {showCreate && (
        <button type="button" className={tier.primary} disabled={!onCreate} onClick={onCreate}>
          <Plus size={17} /> {t("새 티어리스트")}
        </button>
      )}
    </div>
  );
}

export function TierListCardsSkeleton() {
  const { t } = useI18n();
  return (
    <div className={tier.cards} role="status" aria-label={t("티어표 목록을 불러오는 중")} aria-busy="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className={tier.card} aria-hidden="true">
          <div className={tier.cardHeader}>
            <strong className={film.skeleton} />
            <span className={film.skeleton} />
          </div>
          <div className={tier.preview}>
            {defaultTierListRanks.map(rank => <i key={rank.id} className={film.skeleton} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function TierListsSkeleton() {
  return (
    <div className={tier.root}>
      <TierListsHeading />
      <TierListCardsSkeleton />
    </div>
  );
}
