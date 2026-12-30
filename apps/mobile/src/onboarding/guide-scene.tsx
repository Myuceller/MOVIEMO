import Feather from "@expo/vector-icons/Feather";
import { useI18n } from "@moviemo/i18n/client";
import { StyleSheet, View } from "react-native";
import { createThemedStyles, useAppearance } from "../appearance";
import { FloatingNavigation } from "../floating-navigation";
import { Action, AddMovieButton } from "../archive/components";
import { Rating } from "../archive/rating";
import { Text } from "../typography";
import type { GuideStep } from "./guide";
import type { guideLayout } from "./guide-layout";

// 샘플은 계정·보관함과 연결하지 않는다. 모든 터치는 안내 레이어가 받는다.
function previewOnly() {
  // 실제 입력과 저장은 안내를 마친 뒤에만 가능하다.
}

function PosterArt({ night = false }: { night?: boolean }) {
  return (
    <View style={[styles.poster, night && styles.night]}>
      <View style={[styles.sun, night && styles.moon]} />
      <View style={styles.horizon} />
    </View>
  );
}

type SceneProps = {
  step: GuideStep;
  showTabs: boolean;
  target: ReturnType<typeof guideLayout>["target"];
};

export function GuideScene({ step, target, showTabs }: SceneProps) {
  const { t } = useI18n();
  const theme = useStyles();
  const { colors } = useAppearance();
  const isRecording = step === "rating" || step === "save";
  const rating = <Rating inline label={t("나의 별점")} value={3.8} disabled onChange={previewOnly} />;
  const save = <Action label={t("나의 장면으로 저장")} onPress={previewOnly} />;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, theme.background]}>
      {step === "collection" && (
        <>
          <View style={[styles.before, { height: target.top }]}>
            {target.top > 210 && <View style={styles.row}>
              <Feather name="film" color={colors.accent} size={24} />
              <Text style={theme.heading}>{t("무비모")}</Text>
            </View>}
            <View style={styles.collection}>
              {target.top > 175 && <Text style={theme.label}>03 / COLLECTION</Text>}
              <Text style={theme.title}>{t("나의 영화")} {t("컬렉션.")}</Text>
              {target.top > 140 && <Text style={theme.body}>{t("좋아하는 만큼, 나만의 순서로. {count}편의 취향이 모였어요.", { count: 0 })}</Text>}
            </View>
          </View>
          {showTabs && <FloatingNavigation active="collection" notifications={0} onSelect={previewOnly} />}
        </>
      )}
      {step === "poster" && (
        <>
          <View style={[styles.searchHeader, { height: target.top }]}>
            {target.top >= 110 && <Text style={theme.heading}>{t("영화 검색")}</Text>}
            {target.top >= 62 && <View style={[styles.row, theme.search]}>
              <Feather name="search" size={20} color={colors.muted} />
              <Text style={theme.body}>{t("영화 제목")}</Text>
            </View>}
          </View>
          <View style={[styles.frame, target, { left: target.width + 12 }]}>
            <PosterArt night />
          </View>
        </>
      )}
      {isRecording && (
        <>
          <View style={[styles.before, { height: target.top, justifyContent: "flex-start" }]}>
            <View style={styles.row}>
              <Text style={[theme.heading, styles.fill]}>{t("붉은 해")}</Text>
              <Feather name="x" size={24} color={colors.text} />
            </View>
            <View style={styles.row}>
              <View style={target.top < 460 ? styles.smallPoster : styles.thumbnail}><PosterArt /></View>
              <View style={styles.collection}>
                <Text style={theme.heading}>{t("붉은 해")}</Text>
                <Text style={theme.body}>2026 · {t("드라마")}</Text>
                <Text style={theme.label}>{t("예시 영화")}</Text>
              </View>
            </View>
            {target.top > 540 && <Action secondary label={t("보고 싶은 영화에 저장")} onPress={previewOnly} />}
            {target.top > 580 && (
              <View style={styles.collection}>
                <Text style={theme.heading}>{t("나의 기록")}</Text>
                <Text style={theme.body}>{t("이 영화, 어땠나요?")}</Text>
              </View>
            )}
          </View>
          <View style={[styles.frame, { bottom: step === "rating" ? 14 : 86 }]}>
            {step === "rating" ? save : rating}
          </View>
        </>
      )}
      <View style={styles.shade} />
      <View style={[styles.frame, theme.focus, target, step === "poster" && styles.posterFocus]}>
        {step === "collection" && <AddMovieButton onPress={previewOnly} />}
        {step === "poster" && <PosterArt />}
        {step === "rating" && rating}
        {step === "save" && save}
      </View>
    </View>
  );
}

export const guideShade = "rgba(16,18,27,0.28)";

const styles = StyleSheet.create({
  fill: { flex: 1 },
  before: { paddingVertical: 20, justifyContent: "space-between", gap: 20, overflow: "hidden" },
  searchHeader: { paddingVertical: 8, justifyContent: "space-between", overflow: "hidden" },
  row: { flexDirection: "row", gap: 12, alignItems: "center" },
  collection: { gap: 12, flexShrink: 1 },
  frame: { position: "absolute", width: "100%", padding: 5, justifyContent: "center" },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: guideShade },
  posterFocus: { borderRadius: 18 },
  poster: { flex: 1, backgroundColor: "#c32732", alignItems: "center", justifyContent: "center", borderRadius: 12 },
  night: { backgroundColor: "#193754" },
  sun: { width: "50%", aspectRatio: 1, borderRadius: 150, backgroundColor: "#ffedba" },
  moon: { backgroundColor: "#c3dfed", transform: [{ scale: 0.68 }] },
  horizon: { width: "74%", height: "4%", backgroundColor: "#ffedba", marginTop: "16%" },
  smallPoster: { width: 54, height: 81 },
  thumbnail: { width: 92, height: 138 },
});

const useStyles = createThemedStyles(colors => StyleSheet.create({
  background: { overflow: "hidden", backgroundColor: colors.background },
  focus: { borderRadius: 34, borderWidth: 3, padding: 2, borderColor: "#ff672d", backgroundColor: colors.background },
  title: { color: colors.text, fontSize: 28, fontWeight: "700", letterSpacing: -1 },
  heading: { color: colors.text, fontSize: 19, fontWeight: "700" },
  label: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  body: { color: colors.secondary, fontSize: 16, lineHeight: 24 },
  search: { backgroundColor: colors.subtle, borderRadius: 24, padding: 12 },
}));
