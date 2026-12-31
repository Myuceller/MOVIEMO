import { useI18n } from "@moviemo/i18n/client";
import { useMemo, useRef, useState, type ComponentRef, type ReactElement } from "react";
import {
  FlatList, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions,
} from "react-native";
import { Text } from "./typography";
import { listVisibilityLabels } from "@moviemo/types";
import { createThemedStyles } from "./appearance";
import { Action, Chip, Poster } from "./archive/components";
import type { BoardDraft, BoardEntry } from "./list-model";
import { filmImagePages } from "./list-sharing";
import { shareImage } from "./share-image";
import { AlertHost, showAlert } from "./app-alert";

interface GalleryProps {
  header: ReactElement;
  footer?: ReactElement;
  items: BoardEntry[];
  origin: string;
  onPress: (movieId: string) => void;
}

export function FilmListGallery({ header, footer, items, origin, onPress }: GalleryProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { width, fontScale } = useWindowDimensions();
  const [grid, setGrid] = useState(true);
  const columns = grid ? Math.max(2, Math.min(5, Math.floor((width - 36) / (112 * fontScale)))) : 1;
  return (
    <FlatList
      key={columns}
      data={items}
      keyExtractor={item => item.movie.id}
      initialNumToRender={5}
      maxToRenderPerBatch={4}
      windowSize={5}
      numColumns={columns}
      columnWrapperStyle={grid ? styles.gridRow : undefined}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.stack}>
          {header}
          {!!items.length && (
            <View style={styles.choices}>
              <Chip selected={grid} label={t("포스터")} onPress={() => setGrid(true)} />
              <Chip selected={!grid} label={t("목록")} onPress={() => setGrid(false)} />
            </View>
          )}
        </View>
      }
      renderItem={({ item, index }) => (
        <Pressable accessibilityRole="button" onPress={() => onPress(item.movie.id)}
          style={grid ? [styles.tile, { flex: 1 / columns }] : styles.row}>
          <Poster movie={item.movie} origin={origin} style={grid ? styles.cover : styles.thumbnail} />
          <View style={grid ? styles.caption : styles.details}>
            <Text style={styles.index}>#{index + 1}{item.movie.year ? " · " + t("{year}년", { year: item.movie.year }) : ""}</Text>
            <Text style={styles.name}>{item.movie.title}</Text>
            {!!item.note && <Text style={styles.note}>{item.note}</Text>}
          </View>
        </Pressable>
      )}
      ListFooterComponent={footer}
    />
  );
}

interface ShareProps {
  draft: BoardDraft;
  origin: string;
  owner?: string;
  onClose: () => void;
}

export function FilmListSharePreview({ draft, origin, owner, onClose }: ShareProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { width, scale, fontScale } = useWindowDimensions();
  const sheetWidth = Math.min(460, width - 36);
  const pages = useMemo(() => filmImagePages(draft, { width: sheetWidth, scale, fontScale }),
    [draft, sheetWidth, scale, fontScale]);
  const [selected, setSelected] = useState(0);
  const page = Math.min(selected, pages.length - 1);
  const { start, items } = pages[page];
  const [sharing, setSharing] = useState(false);
  const sheet = useRef<ComponentRef<typeof View>>(null);
  const loaded = useRef(new Set<string>());

  async function sharePage() {
    if (items.some(item => !loaded.current.has(item.movie.id))) {
      showAlert(t("포스터를 불러오고 있어요."), t("이미지가 표시되면 다시 시도해 주세요."));
      return;
    }
    setSharing(true);
    try {
      await shareImage(sheet);
    } catch {
      showAlert(t("이미지를 공유하지 못했어요."));
    } finally {
      setSharing(false);
    }
  }

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.preview}>
        <View style={styles.choices}>
          <Text style={[styles.heading, styles.details]}>{t("리스트 이미지 공유")}</Text>
          <Chip label={t("닫기")} onPress={onClose} />
        </View>
        {pages.length > 1 && <>
          <Text style={styles.note}>{t("긴 리스트는 여러 장으로 나눠요. 공유할 장을 선택하세요.")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pager}
            contentContainerStyle={styles.gridRow}>
            {pages.map((sheetPage, index) => (
              <Chip key={sheetPage.start} selected={page === index} label={t("{page}장", { page: index + 1 })}
                onPress={() => {
                  if (sharing || index === page) return;
                  loaded.current.clear();
                  setSelected(index);
                }} />
            ))}
          </ScrollView>
        </>}
        <Action label={sharing ? t("준비 중…") : t("이미지 공유")} onPress={sharePage} disabled={sharing} />
        <ScrollView key={start} contentContainerStyle={styles.previewContent} removeClippedSubviews={false}>
          <View ref={sheet} collapsable={false} style={[styles.sheet, { width: sheetWidth }]}>
            <Text style={styles.index}>MOVIEMO　/　{draft.items.length} FILMS{pages.length > 1 && " · " + (page + 1) + "/" + pages.length}</Text>
            <Text style={styles.heading}>{draft.title}</Text>
            <Text style={styles.note}>{owner && owner + " · "}{t(listVisibilityLabels[draft.visibility])}</Text>
            {!!draft.description && <Text style={styles.note}>{draft.description}</Text>}
            {items.map(({ movie, note }, index) => (
              <View key={movie.id} style={styles.row}>
                <Poster movie={movie} origin={origin} style={styles.thumbnail} onReady={() => loaded.current.add(movie.id)} />
                <View style={styles.details}>
                  <Text style={styles.index}>#{start + index + 1}{movie.year ? " · " + movie.year : ""}</Text>
                  <Text style={styles.name} numberOfLines={4}>{movie.title}</Text>
                  {!!note && <Text style={styles.note}>{note}</Text>}
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
      <AlertHost />
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  content: { padding: 18, gap: 16, paddingBottom: 50 },
  stack: { gap: 14 },
  choices: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  gridRow: { gap: 10 },
  tile: { gap: 8 },
  cover: { width: "100%", borderRadius: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumbnail: { width: 66, borderRadius: 8 },
  caption: { gap: 4 },
  details: { flex: 1 },
  index: { fontSize: 12, lineHeight: 18, fontWeight: "800", color: colors.accentText },
  name: { fontSize: 15, lineHeight: 21, fontWeight: "700", color: colors.text },
  note: { fontSize: 14, lineHeight: 20, color: colors.muted },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: "800", color: colors.text },
  preview: { flex: 1, padding: 18, gap: 12, backgroundColor: colors.background },
  pager: { flexGrow: 0, flexShrink: 0 },
  previewContent: { alignItems: "center", paddingBottom: 40 },
  sheet: { borderRadius: 18, padding: 16, gap: 12, backgroundColor: colors.card },
}));
