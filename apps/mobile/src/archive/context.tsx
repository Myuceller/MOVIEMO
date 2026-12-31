import { useI18n } from "@moviemo/i18n/client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode, useRef } from "react";
import { AppState } from "react-native";
import type { ArchiveLog, Movie, PersonalArchive } from "@moviemo/types";
import { useAuth } from "../auth";
import { requestJson } from "../native-api";
import { archiveSessionKey } from "./model";
import { createArchiveStore } from "./store";
import type { ArchiveOverview } from "./overview";
import { RecordDialog } from "./record-dialog";
import { showAlert } from "../app-alert";
import { isFirstGuestRecord } from "./record-model";
import { FirstRecordNotice } from "./first-record-notice";

interface ArchiveContextValue {
  overview?: ArchiveOverview;
  revision: number | null;
  requireFullArchive: () => void;
  origin: string;
  archive: PersonalArchive;
  ready: boolean;
  loading: boolean;
  saving: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  openMovie: (movie: Movie, entry?: ArchiveLog) => void;
  addViewing: (movie: Movie, date: string) => void;
  toggleWatchlist: (movie: Movie) => Promise<void>;
  dialogVisible: boolean;
}

interface EditorSelection {
  movie: Movie;
  entryId?: string;
  initialDate?: string;
}

interface ArchiveProviderProps {
  origin: string;
  children: ReactNode;
  /** 상세 화면을 열고, 거기서 돌아오면 onReturn을 부른다. */
  onDetails?: (movie: Movie, onReturn: () => void) => void;
}

const ArchiveContext = createContext<ArchiveContextValue | null>(null);

export function useArchive(scope: "full" | "current" = "current") {
  const value = useContext(ArchiveContext);
  const requireFullArchive = value?.requireFullArchive;
  useEffect(() => {
    if (scope === "full") requireFullArchive?.();
  }, [scope, requireFullArchive]);
  if (!value) throw new Error("ArchiveProvider가 필요해요.");
  return value;
}

export function ArchiveProvider(props: ArchiveProviderProps) {
  const { session, project } = useAuth();
  const key = archiveSessionKey(props.origin, project, session?.user);
  return <ArchiveSession key={key} {...props} />;
}

function ArchiveSession({ origin, children, onDetails }: ArchiveProviderProps) {
  const { t } = useI18n();
  const { session, loading, deviceArchive } = useAuth();
  const token = session?.access_token;
  const [store] = useState(() => createArchiveStore(
    (path, accessToken, options) => requestJson(origin, path, accessToken, options),
    token,
    session ? undefined : deviceArchive,
    Boolean(session),
  ));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  // opened는 창을 새로 열 때마다 바뀌고, hidden은 상세 화면을 보는 동안만 창을 숨긴다.
  const [selection, setSelection] = useState<EditorSelection & { opened: number; hidden?: boolean } | null>(null);
  const openedCount = useRef(0);
  const [showFirstRecordNotice, setShowFirstRecordNotice] = useState(false);

  function closeRecordDialog() {
    store.clearSelection();
    setSelection(null);
  }

  function handleRecordSaved() {
    closeRecordDialog();
    if (isFirstGuestRecord(session?.user, snapshot)) setShowFirstRecordNotice(true);
  }

  const hideFirstRecordNotice = useCallback(() => setShowFirstRecordNotice(false), []);

  useEffect(() => {
    if (!loading) store.setAccessToken(token);
  }, [store, token, loading]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      if (!loading && state === "active") void store.revalidate();
    });
    return () => {
      listener.remove();
      store.stop();
    };
  }, [store, loading]);

  const openMovie = useCallback((movie: Movie, entry?: ArchiveLog) => {
    store.selectMovie(movie.id);
    setSelection({ movie, entryId: entry?.id, opened: ++openedCount.current });
  }, [store]);

  const addViewing = useCallback((movie: Movie, initialDate: string) => {
    store.selectMovie(movie.id);
    setSelection({ movie, initialDate, opened: ++openedCount.current });
  }, [store]);

  const toggleWatchlist = useCallback(async (movie: Movie) => {
    if (loading) {
      showAlert(t("기록을 준비하고 있어요"), t("잠시 후 다시 눌러 주세요."));
      return;
    }
    const current = store.getSnapshot();
    if (current.saving) return;
    if (current.revision === null) {
      showAlert(t("찜 목록을 먼저 확인해 주세요."), current.error ? t(current.error) : t("기록을 불러오는 중이에요."));
      if (!current.loading) await store.refresh();
      return;
    }
    const shouldSave = !current.archive.watchlist.includes(movie.id);
    const succeeded = await store.saveWatchlist(movie, shouldSave);
    if (!succeeded && store.isActive()) {
      const message = store.getSnapshot().error;
      showAlert(t("찜 목록을 확인해 주세요."), message ? t(message) : t("변경 사항을 확인할 수 없어요."));
      await store.refresh();
    }
  }, [store, loading, t]);

  return (
    <ArchiveContext.Provider value={{
      origin,
      archive: snapshot.archive,
      ready: snapshot.revision !== null && !snapshot.overview,
      overview: snapshot.overview,
      revision: snapshot.revision,
      requireFullArchive: store.requireFullArchive,
      loading: loading || snapshot.loading,
      saving: snapshot.saving,
      error: snapshot.error,
      refresh: store.refresh,
      openMovie,
      addViewing,
      toggleWatchlist,
      dialogVisible: Boolean(selection && !selection.hidden),
    }}>
      {children}
      {showFirstRecordNotice && <FirstRecordNotice onDismiss={hideFirstRecordNotice} />}
      {selection && (
        <RecordDialog
          key={selection.opened}
          {...selection}
          origin={origin}
          snapshot={snapshot.overview && snapshot.historyMovieId !== selection.movie.id
            ? { ...snapshot, revision: null } : snapshot}
          store={store}
          onClose={closeRecordDialog}
          onSaved={handleRecordSaved}
          onDetails={onDetails && (movie => {
            const { opened } = selection;
            const setHidden = (hidden: boolean) => {
              setSelection(current => current?.opened === opened ? { ...current, hidden } : current);
            };
            setHidden(true);
            onDetails(movie, () => setHidden(false));
          })}
        />
      )}
    </ArchiveContext.Provider>
  );
}
