import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState } from "react";
import { fetchListExposure, setListExposure } from "@/lib/api/list-discovery";
import type { FilmList } from "@/types/film-list";
import styles from "./list-discovery.module.css";

export function ListExposure({ list }: { list: FilmList }) {
  const { t } = useI18n();
  const [listed, setListed] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchListExposure(list.ownerId, list.id, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) setListed(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(t("발견 표시 설정을 불러오지 못했어요."));
      });
    return () => controller.abort();
  }, [list.ownerId, list.id, attempt, t]);

  async function handleToggle() {
    if (pending || listed === null) return;
    setPending(true);
    setError("");
    try {
      await setListExposure(list.ownerId, list.id, !listed, list.revision);
      setListed(!listed);
    } catch (error) {
      setError(error instanceof Error ? error.message : t("표시 설정을 변경하지 못했어요."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.exposure}>
      <label>
        <input type="checkbox" checked={!!listed} disabled={pending || listed === null} onChange={handleToggle} />
        {t("발견에 이 리스트 소개하기")}
      </label>
      <p>{t("닉네임과 영화별 메모까지 누구나 볼 수 있어요. 소개를 끄면 다른 사람의 저장 목록에서도 사라져요.")}</p>
      {error && <p role="alert">{error} {listed === null && (
        <button type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }}>{t("다시 확인")}</button>
      )}</p>}
    </div>
  );
}
