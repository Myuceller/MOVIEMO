"use client";

import { ArrowUpRight, ChevronRight, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchAwardCompetition } from "@/lib/api/list-discovery";
import { normalizeMovie } from "@/lib/archive-movies";
import type { AwardCompetition, CompetitionMovie, DiscoveryListItem } from "@/types/list-discovery";
import { ListPosterThumbnail, LoadError, type BrowserProps } from "./list-discovery-shared";
import { Modal } from "./ui";
import styles from "./list-discovery.module.css";

interface CompetitionProps {
  listTitle: string;
  listId: string;
  competitionKey: string;
  winner: DiscoveryListItem;
  onOpen: BrowserProps["onOpen"];
}

const festivals = new Set(["cannes", "venice", "berlin"]);

function getPoster(entry: CompetitionMovie) {
  return entry.posterPath ? "https://image.tmdb.org/t/p/w500" + entry.posterPath : "/images/poster-placeholder.svg";
}

function CompetitionRow({ entry, onSelect }: {
  entry: CompetitionMovie;
  onSelect: (entry: CompetitionMovie) => void;
}) {
  const content = (
    <>
      <ListPosterThumbnail poster={getPoster(entry)} />
      {entry.title}
      {entry.won && <span><Trophy size={14} aria-hidden="true" />수상</span>}
    </>
  );
  if (!entry.movieId) return <div className={styles.unlinkedMovie}>{content}</div>;
  return <button type="button" onClick={() => onSelect(entry)}>{content}</button>;
}

function CompetitionList({ listId, competitionKey, winner, onOpen }: Omit<CompetitionProps, "listTitle">) {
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
      year: null,
      poster: getPoster(entry),
      description: "",
      genres: [],
      rating: null,
      source: "tmdb",
    }));
  }

  if (failed) return <LoadError message="명단을 불러오지 못했어요." retry={retry} />;
  if (!competition) {
    return (
      <div role="status" aria-label="명단을 불러오는 중" className={styles.competitors}>
        {Array.from({ length: 6 }, (_, index) => <div className={styles.loadingCompetitor} key={index} />)}
      </div>
    );
  }

  return (
    <>
      <div className={styles.competitionInfo}>
        <span>수상작 포함 {competition.items.length}편</span>
        <a href={competition.source} target="_blank" rel="noopener noreferrer">
          출처 보기 <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </div>
      <ul className={styles.competitors}>
        {competition.items.map((entry, index) => (
          <li key={entry.movieId ?? entry.title + index}>
            <CompetitionRow entry={entry} onSelect={openMovie} />
            {entry.secondPart && <CompetitionRow entry={entry.secondPart} onSelect={openMovie} />}
          </li>
        ))}
      </ul>
    </>
  );
}

export function AwardCompetitionButton({ listTitle, listId, competitionKey, winner, onOpen }: CompetitionProps) {
  const [open, setOpen] = useState(false);
  const label = festivals.has(listId) ? "경쟁작" : "후보작";
  const edition = winner.awardEdition ? ` 제${winner.awardEdition}회` : "";
  const title = `${winner.awardYear}년${edition} ${listTitle} ${label}`;

  function handleMovieOpen(movie: DiscoveryListItem["movie"]) {
    setOpen(false);
    onOpen(movie);
  }

  return (
    <>
      <button type="button" className={styles.competitionButton} aria-label={title + " 보기"}
        aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {winner.awardEdition && `${winner.awardEdition}회 `}{label}<ChevronRight size={14} aria-hidden="true" />
      </button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)} wide>
          <CompetitionList listId={listId} competitionKey={competitionKey} winner={winner} onOpen={handleMovieOpen} />
        </Modal>
      )}
    </>
  );
}
