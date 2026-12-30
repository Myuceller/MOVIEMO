import type { ArchiveMovie } from "@moviemo/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Poster } from "./components";
import { fetchUpdatedPosterCandidates, getPosterCandidates } from "./poster-sources";

interface ArchivePosterProps {
  movie: ArchiveMovie;
  origin: string;
  style: StyleProp<ViewStyle>;
  onReady?: (content: "image" | "title") => void;
}

const posterTimeoutMs = 4_000;

export function ArchivePoster(props: ArchivePosterProps) {
  const { movie, origin } = props;
  return <PosterLoader key={JSON.stringify([origin, movie.id, movie.poster])} {...props} />;
}

function PosterLoader({ movie, origin, style, onReady }: ArchivePosterProps) {
  const [candidates, setCandidates] = useState(() => getPosterCandidates(movie.poster, origin));
  const [hasRefreshed, setHasRefreshed] = useState(false);
  const finished = useRef(new Set<string>());
  const imageTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const poster = candidates[0];
  const needsRefresh = !poster && !hasRefreshed;

  const tryNextPoster = useCallback(() => {
    if (finished.current.has(poster)) return;
    finished.current.add(poster);
    setCandidates(current => current[0] === poster ? current.slice(1) : current);
  }, [poster]);

  function handleImageLoad() {
    // 시간 초과 뒤 이전 이미지의 완료 이벤트가 도착해도 새 이미지가 준비된 것으로 보지 않는다.
    if (finished.current.has(poster)) return;
    finished.current.add(poster);
    clearTimeout(imageTimeout.current);
    onReady?.("image");
  }

  useEffect(() => {
    if (!poster || finished.current.has(poster)) return;
    const timeout = setTimeout(tryNextPoster, posterTimeoutMs);
    imageTimeout.current = timeout;
    return () => clearTimeout(timeout);
  }, [poster, tryNextPoster]);

  useEffect(() => {
    if (!needsRefresh) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), posterTimeoutMs);
    let active = true;
    // 저장 당시 포스터가 없거나 URL이 바뀌어도 기록 원본을 수정하지 않는다.
    void fetchUpdatedPosterCandidates(movie, origin, controller.signal)
      .catch(() => [])
      .then(updated => {
        if (!active) return;
        setCandidates(updated.filter(candidate => !finished.current.has(candidate)));
        setHasRefreshed(true);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [needsRefresh, movie, origin]);

  if (!poster) {
    return (
      <Poster
        key={needsRefresh ? "loading" : "title"}
        movie={{ title: movie.title, poster: null }}
        origin={origin}
        style={style}
        onReady={needsRefresh ? undefined : () => onReady?.("title")}
      />
    );
  }

  return (
    <Poster
      key={poster}
      movie={{ title: movie.title, poster }}
      origin={origin}
      style={style}
      onReady={handleImageLoad}
      onError={tryNextPoster}
    />
  );
}
