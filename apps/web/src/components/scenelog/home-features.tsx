"use client";

import Image from "next/image";
import { useMemo } from "react";
import { ArrowUpRight } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { AccountId, FilmLog } from "@/lib/scene-model";
import { buildDiscoveryFeatures } from "@/lib/discovery-preview";
import type { DiscoveryFeatures } from "@/types/discovery";
import styles from "./home-features.module.css";

/** Two shortcuts at the bottom of the home screen, filled with the user's own records. */
export function HomeFeatures({
  movies,
  logs,
  user,
  preview,
  onDiary,
  onPrint,
}: {
  movies: ArchiveMovie[];
  logs: FilmLog[];
  user: AccountId;
  preview?: DiscoveryFeatures;
  onDiary: () => void;
  onPrint: () => void;
}) {
  const { days, favourites } = useMemo(
    () => preview ?? buildDiscoveryFeatures(movies, logs, user),
    [preview, movies, logs, user],
  );
  // Best film in the middle, in front.
  const fan = favourites.length === 3 ? [favourites[1], favourites[0], favourites[2]] : favourites;

  return (
    <section className={styles.features} aria-label="바로가기">
      <article className={styles.card}>
        <h2>한 달의 장면들</h2>
        <p>달력 위에 쌓이는 나의 영화 기록</p>
        <div className={styles.calendar} aria-hidden="true">
          {days.map(({ date, day, poster }) =>
            poster ? (
              <i key={date} data-has>
                <Image src={poster} width={90} height={135} sizes="48px" alt="" />
              </i>
            ) : (
              <i key={date}>{day}</i>
            ),
          )}
        </div>
        <button className={styles.go} onClick={onDiary}>
          일지 열기
          <ArrowUpRight size={18} />
        </button>
      </article>
      <article className={styles.card}>
        <h2>좋아하는 영화를 한 장으로</h2>
        <p>별점과 티어를 프린트로 저장해요</p>
        <div className={styles.fan} aria-hidden="true">
          {fan.length
            ? fan.map(({ id, poster, tier }, i) => (
                <div key={id} data-mid={(fan.length === 3 && i === 1) || undefined}>
                  <Image src={poster} width={150} height={225} sizes="120px" alt="" />
                  <b>{tier}</b>
                </div>
              ))
            : [0, 1, 2].map((i) => (
                <div key={i} data-empty data-mid={i === 1 || undefined}>
                  <b>{["S", "A", "B"][i]}</b>
                </div>
              ))}
        </div>
        <button className={styles.go} onClick={onPrint}>
          프린트룸 열기
          <ArrowUpRight size={18} />
        </button>
      </article>
    </section>
  );
}
