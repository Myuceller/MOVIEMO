"use client";

import { useI18n } from "@moviemo/i18n/client";
import { ArrowUpRight, ChevronRight, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchAwardCompetition } from "@/lib/api/list-discovery";
import { normalizeMovie } from "@/lib/archive-movies";
import type { AwardCompetition, CompetitionMovie, DiscoveryListItem } from "@/types/list-discovery";
import {
  ListMovieRating, ListPosterThumbnail, LoadError, type BrowserProps,
} from "./list-discovery-shared";
import { Modal } from "./ui";
import styles from "./list-discovery.module.css";

interface CompetitionProps extends Pick<BrowserProps, "watchedRatings" | "onOpen"> {
  label?: "후보작" | "경쟁작";
  listTitle: string;
  listId: string;
  competitionKey: string;
  winner: DiscoveryListItem;
}

function getPoster(entry: CompetitionMovie) {
  return entry.posterPath ? "https://image.tmdb.org/t/p/w500" + entry.posterPath : "/images/poster-placeholder.svg";
}

function CompetitionRow({ entry, watchedRatings, onSelect }: {
  entry: CompetitionMovie;
  watchedRatings: BrowserProps["watchedRatings"];
  onSelect: (entry: CompetitionMovie) => void;
}) {
  const { t } = useI18n();
  const rating = entry.movieId ? watchedRatings.get(entry.movieId) : null;
  const content = (
    <>
      <ListPosterThumbnail poster={getPoster(entry)} />
      {entry.title}
      {(entry.won || rating != null) && (
        <span className={styles.competitionStatus}>
          {entry.won && (
            <span className={styles.competitionWinner}>
              <Trophy size={14} aria-hidden="true" />
              {t("수상")}
            </span>
          )}
          {rating != null && <ListMovieRating rating={rating} />}
        </span>
      )}
    </>
  );
  if (!entry.movieId) return <div className={styles.unlinkedMovie}>{content}</div>;
  return <button type="button" onClick={() => onSelect(entry)}>{content}</button>;
}

function CompetitionList({
  listId, competitionKey, winner, watchedRatings, onOpen,
}: Omit<CompetitionProps, "listTitle" | "label">) {
  const { t } = useI18n();
  const [competition, setCompetition] = useState<AwardCompetition | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchAwardCompetition(listId, competitionKey, controller.signal).then(result => {
      if (!controller.signal.aborted) setCompetition(result);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [listId, competitionKey, attempt]);

  function retry() {
    setFailed(false);
    setAttempt(previous => previous + 1);
  }

  function openMovie(entry: CompetitionMovie) {
    if (!entry.movieId) return;
    if (entry.movieId === winner.movie.id) return onOpen(winner.movie);
    onOpen(normalizeMovie({
      id: entry.movieId,
      title: entry.title,
      originalTitle: entry.title,
      year: entry.year ?? null,
      poster: getPoster(entry),
      description: "",
      genres: [],
      rating: null,
      source: "tmdb",
    }));
  }

  if (failed) return <LoadError message={t("명단을 불러오지 못했어요.")} retry={retry} />;
  if (!competition) {
    return (
      <div role="status" aria-label={t("명단을 불러오는 중")} className={styles.competitors}>
        {Array.from({ length: 6 }, (_, index) => <div className={styles.loadingCompetitor} key={index} />)}
      </div>
    );
  }

  return (
    <>
      <div className={styles.competitionInfo}>
        <span>{t("수상작 포함 {count}편", { count: competition.items.length })}</span>
        <a href={competition.source} target="_blank" rel="noopener noreferrer">
          {t("출처 보기")} <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </div>
      <ul className={styles.competitors}>
        {competition.items.map((entry, index) => (
          <li key={entry.movieId ?? entry.title + index}>
            <CompetitionRow entry={entry} watchedRatings={watchedRatings} onSelect={openMovie} />
            {entry.secondPart && (
              <CompetitionRow
                entry={entry.secondPart}
                watchedRatings={watchedRatings}
                onSelect={openMovie}
              />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function AwardCompetitionButton({
  listTitle, listId, competitionKey, winner, watchedRatings, onOpen, label: competitionLabel,
}: CompetitionProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const competitionId = `${listId}:${competitionKey}`;
  useEffect(() => {
    function restoreCompetition(event: PopStateEvent) {
      if (event.state?.moviemoCompetition === competitionId && !event.state.moviemoMovie) setOpen(true);
    }
    window.addEventListener("popstate", restoreCompetition);
    return () => window.removeEventListener("popstate", restoreCompetition);
  }, [competitionId]);
  const label = competitionLabel === "경쟁작" ? t("경쟁작") : t("후보작");
  const edition = winner.awardEdition ? t(" 제{edition}회", { edition: winner.awardEdition }) : "";
  const title = t("{year}년{edition} {listTitle} {label}", { year: winner.awardYear ?? "—", edition, listTitle, label });

  return (
    <>
      <button type="button" className={styles.competitionButton} aria-label={t("{title} 보기", { title })}
        aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {winner.awardEdition && t("{edition}회 ", { edition: winner.awardEdition })}{label}<ChevronRight size={14} aria-hidden="true" />
      </button>
      {open && (
        <Modal title={title} historyKey="moviemoCompetition" historyValue={competitionId} onClose={() => setOpen(false)} wide>
          <CompetitionList
            listId={listId}
            competitionKey={competitionKey}
            winner={winner}
            watchedRatings={watchedRatings}
            onOpen={onOpen}
          />
        </Modal>
      )}
    </>
  );
}
