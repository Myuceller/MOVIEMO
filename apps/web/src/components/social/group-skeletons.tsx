"use client";

import { useI18n } from "@moviemo/i18n/client";
import type { GroupLocation, GroupSection } from "@/lib/group-navigation";
import shimmer from "@/components/ui/content-skeleton.module.css";
import { GroupBackButton, GroupTabs } from "./group-navigation";
import { LoadingRegion, TextPlaceholder } from "./social-placeholder";
import styles from "./group-detail.module.css";
import panel from "./groups-panel.module.css";
import pollStyles from "./group-poll.module.css";

function FacePlaceholder() {
  return <span className={styles.face}><span className={shimmer.block} /></span>;
}

function MemberFacesPlaceholder() {
  return (
    <span className={styles.faces}>
      <FacePlaceholder />
      <FacePlaceholder />
    </span>
  );
}

function GroupPhotoPlaceholder() {
  return <span className={`${shimmer.block} ${panel.groupPhoto}`} />;
}

export function GroupListSkeleton({ invitationCount = 0 }: { invitationCount?: number }) {
  const { t } = useI18n();
  return (
    <LoadingRegion label={t("그룹을 불러오는 중")}>
      {invitationCount > 0 && (
        <div className={styles.invitations}>
          <h2>{t("받은 초대")}{" "}<em>{invitationCount}</em></h2>
          {Array.from({ length: Math.min(invitationCount, 5) }, (_, index) => (
            <div className={styles.invitation} key={index}>
              <GroupRowText />
              <span className={styles.actionPlaceholder} />
              <span className={styles.actionPlaceholder} />
            </div>
          ))}
        </div>
      )}
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className={styles.groupRow}>
          <GroupPhotoPlaceholder />
          <GroupRowText />
          <span className={styles.arrow}>›</span>
        </div>
      ))}
    </LoadingRegion>
  );
}

function GroupRowText() {
  return (
    <span className={styles.listText}>
      <strong><TextPlaceholder width="7em" /></strong>
      <small><TextPlaceholder width="4em" /></small>
    </span>
  );
}

function PollPlaceholder() {
  return (
    <article className={styles.poll}>
      <div className={styles.pollTitle}>
        <div className={pollStyles.heading}>
          <h2><TextPlaceholder width="6em" /></h2>
          <span className={pollStyles.badge}><TextPlaceholder width="5em" /></span>
        </div>
        <span className={styles.due}><TextPlaceholder width="3em" /></span>
      </div>
      <div className={styles.covers}>
        {Array.from({ length: 3 }, (_, index) => <span key={index} className={`${shimmer.block} ${styles.coverPlaceholder}`} />)}
      </div>
      <div className={styles.pollFoot}>
        <p><TextPlaceholder width="8em" /></p>
        <span className={styles.actionPlaceholder} />
      </div>
    </article>
  );
}

function SharedListPlaceholder() {
  return (
    <div className={styles.list}>
      <div className={styles.listOpen}>
        <span className={styles.stack}><span /><span /><span /></span>
        <GroupRowText />
      </div>
      <span className={styles.menuPlaceholder} />
    </div>
  );
}

function WatchedMoviePlaceholder() {
  return (
    <div className={styles.watchedRow}>
      <span className={`${shimmer.block} ${styles.watchedPoster}`} />
      <span className={styles.listText}>
        <strong><TextPlaceholder width="7em" /></strong>
        <small><TextPlaceholder width="5em" /></small>
        <span className={styles.watchedWith}>
          <MemberFacesPlaceholder />
          <TextPlaceholder width="6em" />
        </span>
      </span>
      <span className={styles.arrow}>›</span>
    </div>
  );
}

function GroupContentPlaceholder({ section }: { section: GroupSection }) {
  if (section === "recommendation") {
    return (
      <div className={styles.picks}>
        {[0, 1].map(index => (
          <div key={index} className={styles.film}>
            <span className={`${shimmer.block} ${styles.poster}`} />
            <div className={styles.filmActions}>
              <p className={styles.by}>
                <FacePlaceholder />
                <TextPlaceholder width="5em" />
              </p>
              <span className={styles.menuPlaceholder} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (section === "polls") return <PollPlaceholder />;
  const Row = section === "lists" ? SharedListPlaceholder : WatchedMoviePlaceholder;
  return <>{Array.from({ length: 3 }, (_, index) => <Row key={index} />)}</>;
}

export function GroupDetailSkeleton({ section }: { section: GroupSection }) {
  const { t } = useI18n();
  return (
    <LoadingRegion label={t("그룹을 불러오는 중")}>
      <div className={styles.identity}>
        <GroupPhotoPlaceholder />
        <div className={styles.identityText}>
          <h1><TextPlaceholder width="6em" /></h1>
          <div className={styles.members}>
            <MemberFacesPlaceholder />
            <TextPlaceholder width="5em" />
          </div>
        </div>
      </div>
      <GroupTabs section={section} />
      <div className={styles.page}>
        <div className={styles.bar}>
          <TextPlaceholder width="5em" />
          <TextPlaceholder width="6em" />
        </div>
        <GroupContentPlaceholder section={section} />
      </div>
    </LoadingRegion>
  );
}

export function GroupsPanelSkeleton({ groupLocation, incomingInvitations }: {
  groupLocation: GroupLocation;
  incomingInvitations?: number;
}) {
  const { t } = useI18n();
  if (groupLocation.groupId) {
    return (
      <div className={styles.screen}>
        <div inert aria-hidden="true"><GroupBackButton /></div>
        <GroupDetailSkeleton section={groupLocation.section} />
      </div>
    );
  }
  return (
    <section className={styles.screen}>
      <div inert aria-hidden="true" className={styles.bar}>
        <TextPlaceholder width="4em" />
        <button type="button">{t("＋ 새 그룹")}</button>
      </div>
      <GroupListSkeleton invitationCount={incomingInvitations} />
    </section>
  );
}
