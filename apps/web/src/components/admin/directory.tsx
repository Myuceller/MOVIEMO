import { useI18n } from "@moviemo/i18n/client";
import { defineMessage } from "@moviemo/i18n";
import { useContext, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { findAchievement } from "@/lib/achievements";
import {
  pageSize,
  type AchievementAudience,
  type UserDetail,
  type UserFilter,
  type UserOrder,
  type Users,
} from "@/types/admin";
import { AdminContext, adminRequest, count, dateLabel, isDenied, useAdminQuery } from "./admin-data";
import { Identity, Loading } from "./shared";
import s from "./admin.module.css";

const filters = {
  all: defineMessage("전체"),
  members: defineMessage("회원"),
  guests: defineMessage("게스트"),
  empty: defineMessage("기록 없음"),
  reported: defineMessage("신고 접수"),
  restricted: defineMessage("작성 제한"),
};
const reasons: Record<string, string> = {
  abuse: defineMessage("괴롭힘"),
  privacy: defineMessage("개인정보"),
  spam: defineMessage("스팸"),
  copyright: defineMessage("저작권"),
  other: defineMessage("기타"),
};
const targets: Record<string, string> = {
  profile: defineMessage("프로필"),
  review: defineMessage("리뷰"),
  group_post: defineMessage("그룹 글"),
};

export function parseUserFilter(value: string | undefined): UserFilter {
  return value && Object.hasOwn(filters, value) ? (value as UserFilter) : "all";
}

interface DirectoryProps {
  onSelect: (id: string) => void;
  routeFilter?: { value: UserFilter; onChange: (filter: UserFilter) => void };
  audience?: AchievementAudience;
}

export function Directory({ onSelect, routeFilter, audience }: DirectoryProps) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [localFilter, setLocalFilter] = useState<UserFilter>("all");
  const filter = routeFilter?.value ?? localFilter;
  const [order, setOrder] = useState<UserOrder>("newest");
  const [page, setPage] = useState(1);
  const { data, error } = useAdminQuery<Users>({ view: "users", search, filter, order, page, audience });
  function changeFilter(value: UserFilter) {
    setPage(1);
    if (!routeFilter) {
      setLocalFilter(value);
    } else {
      routeFilter.onChange(value);
      const hash = value === "all" ? "#users" : "#users/" + value;
      window.history.replaceState(window.history.state, "", hash);
    }
  }
  function resetSearch() {
    setText("");
    setSearch("");
    setOrder("newest");
    changeFilter("all");
  }

  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  return (
    <section className={audience ? undefined : s.card}>
      <form
        className={s.toolbar}
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(text.trim());
          setPage(1);
        }}
      >
        <div className={s.search}>
          <input
            type="search"
            aria-label={t("닉네임 또는 유저 ID")}
            placeholder={t("닉네임 또는 유저 ID")}
            value={text}
            maxLength={80}
            onChange={(event) => {
              setText(event.target.value);
              if (!event.target.value) {
                setSearch("");
                setPage(1);
              }
            }}
          />
          <button aria-label={t("검색")}>
            <Search size={18} />
          </button>
        </div>
        <select
          aria-label={t("유저 유형 및 상태")}
          value={filter}
          onChange={(event) => changeFilter(parseUserFilter(event.target.value))}
        >
          {Object.entries(filters).map(([key, label]) => (
            <option key={key} value={key}>
              {t(label)}
            </option>
          ))}
        </select>
        <select
          aria-label={t("정렬")}
          value={order}
          onChange={(event) => {
            setOrder(event.target.value as UserOrder);
            setPage(1);
          }}
        >
          <option value="newest">{t("생성일순")}</option>
          <option value="records">{t("기록 많은 순")}</option>
          <option value="recent">{t("최근 기록순")}</option>
        </select>
        <button
          type="button"
          onClick={resetSearch}
          className={s.reset}
          disabled={!text && !search && filter === "all" && order === "newest" && page === 1}
        >
          {t("초기화")}
        </button>
      </form>
      {!data ? (
        <Loading error={error} />
      ) : (
        <>
          <div className={s.tableHead}>
            <span>{t("프로필 · {count}명", { count: data.total })}</span>
            <span>{t("유형")}</span>
            <span>{t("기록")}</span>
            <span>{t("리뷰")}</span>
            <span>{t("최근 기록일")}</span>
            <span>{t("상태")}</span>
          </div>
          {!data.items.length && <p className={s.message}>{t("조건에 맞는 유저가 없어요.")}</p>}
          {data.items.map((profile) => (
            <button key={profile.id} className={s.userRow} onClick={() => onSelect(profile.id)}>
              <Identity {...profile} />
              <span>{profile.guest ? t("게스트") : t("회원")}</span>
              <span>{count(profile.records)}</span>
              <span>{count(profile.reviews)}</span>
              <span>{dateLabel(profile.latest)}</span>
              <span>
                {profile.restricted && <em className={s.warning}>{t("제한 중")}</em>}
                {profile.pending > 0 && (
                  <em className={s.pending}>{t("신고 {count}", { count: profile.pending })}</em>
                )}
                {!profile.restricted && !profile.pending && <em>{t("정상")}</em>}
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {(pages > 1 || page > 1) && (
            <div className={s.pages}>
              <button aria-label={t("이전 페이지")} disabled={page <= 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft size={17} />
              </button>
              {page} / {pages}
              <button
                aria-label={t("다음 페이지")}
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

interface Decision {
  action: "restrict" | "restore";
  caseId: string;
}

export function UserDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const { data, error } = useAdminQuery<UserDetail>({ view: "user", id });
  const { userId, deny, refresh } = useContext(AdminContext);
  const [decision, setDecision] = useState<Decision>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  async function apply() {
    if (!decision || saving) return;
    setSaving(true);
    try {
      await adminRequest(userId, JSON.stringify({ ...decision, userId: id, confirmed: true }), "PATCH");
      setMessage(
        decision.action === "restrict" ? t("7일 작성 제한을 적용했어요.") : t("해당 건의 제한을 해제했어요."),
      );
    } catch (error) {
      if (isDenied(error)) deny();
      else setMessage(t("처리 결과를 확인할 수 없어요. 아래의 최신 상태를 확인해 주세요."));
    } finally {
      setDecision(undefined);
      setSaving(false);
      refresh();
    }
  }
  const profile = data?.profile;
  return (
    <dialog
      ref={ref}
      aria-labelledby="user-title"
      className={s.dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <div className={s.cardHead}>
        <h2 id="user-title">{t("유저 상세")}</h2>
        <button disabled={saving} aria-label={t("닫기")} onClick={onClose}>
          <X size={21} />
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {data && profile ? (
        <>
          <Identity {...profile} />
          <p>
            {profile.guest ? t("게스트") : t("회원")} ·{" "}
            {t("{date} 생성", { date: dateLabel(profile.joined) })}
          </p>
          <code>{profile.id}</code>
          <dl className={s.details}>
            <dt>{t("관람 기록")}</dt>
            <dd>{t("{records}회 · {movies}편", { records: profile.records, movies: data.uniqueMovies })}</dd>
            <dt>{t("최근 기록일")}</dt>
            <dd>{dateLabel(profile.latest)}</dd>
            <dt>{t("리뷰 / 보고 싶은 영화")}</dt>
            <dd>
              {t("{count}건", { count: profile.reviews })} / {t("{count}편", { count: data.saved })}
            </dd>
            <dt>{t("획득한 도전과제")}</dt>
            <dd>{t("{count}개", { count: data.unlocked })}</dd>
            <dt>{t("장착 칭호")}</dt>
            <dd>{t(findAchievement(data.title).title)}</dd>
          </dl>
          <h3>{t("신고 및 작성 제한")}</h3>
          {!data.reports.length && !data.restrictions.length && (
            <p>{t("대기 중인 신고나 작성 제한이 없어요.")}</p>
          )}
          {data.reports.map((item) => (
            <div className={s.case} key={item.id}>
              <span>
                {t(targets[item.type])} · {t(reasons[item.reason])}
                <small>
                  {t("{date} 접수", { date: dateLabel(item.created) })} · {item.id}
                </small>
              </span>
              <button
                disabled={!!decision || id === userId}
                onClick={() => setDecision({ action: "restrict", caseId: item.id })}
              >
                {t("7일 작성 제한")}
              </button>
            </div>
          ))}
          {data.restrictions.map((item) => (
            <div className={s.case} key={item.id}>
              <span>
                {t("작성 제한 중")}
                <small>
                  {t("{date} 만료", { date: dateLabel(item.expires) })} · {item.id}
                </small>
              </span>
              <button
                disabled={!!decision || id === userId}
                onClick={() => setDecision({ action: "restore", caseId: item.id })}
              >
                {t("제한 해제")}
              </button>
            </div>
          ))}
          {decision && (
            <div className={s.confirm}>
              <b>
                {profile.name} · {decision.caseId.slice(0, 8)}
              </b>
              <p>
                {decision.action === "restrict"
                  ? t(
                      "운영 도구에서 위반 근거를 확인했나요? 신고를 종결하고 7일간 게시·수정을 제한하며 공개 콘텐츠를 숨깁니다.",
                    )
                  : t("이 건의 제한을 즉시 해제할까요? 다른 건의 제한은 유지됩니다.")}
              </p>
              <button disabled={saving} onClick={() => setDecision(undefined)}>
                {t("취소")}
              </button>
              <button disabled={saving} onClick={apply}>
                {saving ? t("처리 중") : t("확인 및 적용")}
              </button>
            </div>
          )}
        </>
      ) : (
        <Loading error={error} />
      )}
    </dialog>
  );
}
