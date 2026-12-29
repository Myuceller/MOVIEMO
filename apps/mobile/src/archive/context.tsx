import { useI18n } from "@moviemo/i18n/client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Alert, AppState } from "react-native";
import type { ArchiveLog, Movie, PersonalArchive } from "@moviemo/types";
import { useAuth } from "../auth";
import { requestJson } from "../native-api";
import { createArchiveStore } from "./store";
import { RecordDialog } from "./record-dialog";

interface ArchiveContextValue {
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
  onDetails?: (movie: Movie) => void;
}

const ArchiveContext = createContext<ArchiveContextValue | null>(null);

export function useArchive() {
  const value = useContext(ArchiveContext);
  if (!value) throw new Error("ArchiveProvider가 필요해요.");
  return value;
}

export function ArchiveProvider(props: ArchiveProviderProps) {
  const { session } = useAuth();
  // 로그인·로그아웃 시 이전 계정의 초안, 화면 기록과 저장소를 한 번에 폐기한다.
  return <ArchiveSession key={props.origin + "/" + (session?.user.id ?? "public")} {...props} />;
}

function ArchiveSession({ origin, children, onDetails }: ArchiveProviderProps) {
  const { t } = useI18n();
  const { session, loading, deviceArchive } = useAuth();
  const token = session?.access_token;
  const [store] = useState(() => createArchiveStore(
    (path, accessToken, options) => requestJson(origin, path, accessToken, options),
    token,
    session ? undefined : deviceArchive,
  ));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [selection, setSelection] = useState<EditorSelection | null>(null);

  useEffect(() => {
    if (!loading) store.setAccessToken(token);
  }, [store, token, loading]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      if (!loading && state === "active") void store.refresh();
    });
    return () => {
      listener.remove();
      store.stop();
    };
  }, [store, loading]);

  const openMovie = useCallback((movie: Movie, entry?: ArchiveLog) => {
    setSelection({ movie, entryId: entry?.id });
  }, []);

  const addViewing = useCallback((movie: Movie, initialDate: string) => {
    setSelection({ movie, initialDate });
  }, []);

  const toggleWatchlist = useCallback(async (movie: Movie) => {
    if (loading) {
      Alert.alert(t("기록을 준비하고 있어요"), t("잠시 후 다시 눌러 주세요."));
      return;
    }
    const current = store.getSnapshot();
    if (current.saving) return;
    if (current.revision === null) {
      Alert.alert(t("찜 목록을 먼저 확인해 주세요."), current.error ? t(current.error) : t("기록을 불러오는 중이에요."));
      if (!current.loading) await store.refresh();
      return;
    }
    const shouldSave = !current.archive.watchlist.includes(movie.id);
    const succeeded = await store.saveWatchlist(movie, shouldSave);
    if (!succeeded && store.isActive()) {
      const message = store.getSnapshot().error;
      Alert.alert(t("찜 목록을 확인해 주세요."), message ? t(message) : t("변경 사항을 확인할 수 없어요."));
      await store.refresh();
    }
  }, [store, loading, t]);

  return (
    <ArchiveContext.Provider value={{
      origin,
      archive: snapshot.archive,
      ready: snapshot.revision !== null,
      loading: loading || snapshot.loading,
      saving: snapshot.saving,
      error: snapshot.error,
      refresh: store.refresh,
      openMovie,
      addViewing,
      toggleWatchlist,
      dialogVisible: Boolean(selection),
    }}>
      {children}
      {selection && (
        <RecordDialog
          key={selection.movie.id}
          {...selection}
          origin={origin}
          snapshot={snapshot}
          store={store}
          onClose={() => setSelection(null)}
          onDetails={onDetails}
        />
      )}
    </ArchiveContext.Provider>
  );
}
