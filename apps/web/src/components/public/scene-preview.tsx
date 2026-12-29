"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { useState } from "react";
import styles from "./public.module.css";

const scenes = [
  { id: "interstellar", title: defineMessage("인터스텔라"), poster: "/images/interstellar.jpg", rating: "4.8", review: defineMessage("시간이 지나도 첫 관람의 벅참이 그대로 남아 있다."), credit: defineMessage("2014 · 크리스토퍼 놀란") },
  { id: "budapest", title: defineMessage("그랜드 부다페스트 호텔"), poster: "/images/grand-budapest.jpg", rating: "4.5", review: defineMessage("한 장면씩 꺼내 보고 싶은 색과 이야기. 나만의 작은 여행."), credit: defineMessage("2014 · 웨스 앤더슨") },
] as const;

export function ScenePreview() {
  const { t } = useI18n();
  const [selected, setSelected] = useState(0);
  const scene = scenes[selected];
  return <section className={styles.visual} aria-label={t("영화 기록 미리보기")}>
    <div className={styles.visualLabel}>MY SCENE COLLECTION <span>0{selected + 1} / 02</span></div>
    <div className={styles.posterStack} role="group" aria-label={t("예시 영화 선택")}>
      {scenes.map((item, index) => <button key={item.id} type="button" className={`${styles.posterButton} ${index === 0 ? styles.posterTwo : styles.posterOne}`} aria-pressed={selected === index} aria-label={t("{title} 기록 예시 보기", { title: t(item.title) })} onClick={() => setSelected(index)}>
        <Image src={item.poster} alt={t("{title} 포스터", { title: t(item.title) })} width={240} height={360} sizes="(max-width: 760px) 180px, (max-width: 1000px) 160px, 200px" preload={index === 0} />
      </button>)}
    </div>
    <div className={styles.recordExample} aria-live="polite" aria-atomic="true">
      <div key={scene.id} className={styles.recordReveal}>
        <span>{t("나의 영화 기록 · 예시")}</span><strong>{t(scene.title)} <b>★ {scene.rating}</b></strong><p>{t(scene.review)}</p><small>{t(scene.credit)}</small>
      </div>
    </div>
    <p className={styles.visualCaption}>{t("포스터를 눌러 다른 장면을 꺼내보세요")}{" "}<span aria-hidden="true">↗</span></p>
  </section>;
}
