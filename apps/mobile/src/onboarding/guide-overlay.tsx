import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo, Animated, BackHandler, Easing, Pressable, StyleSheet, useAnimatedValue, View,
} from "react-native";
import { useMotionEnabled } from "../press-feedback";
import { Text } from "../typography";
import { useGuide } from "./context";
import { guideSteps } from "./guide";
import { guideLayout, isSameRect, type GuideRect } from "./guide-layout";
import { features, findFeature, type TourStepId } from "./tour";

const measureInterval = 100;
const missingTargetDelay = 2500;
const padding = 10;
const accent = "#ff672d";
const dim = "rgba(12,12,16,0.85)";
const holeRadius: Record<TourStepId, number> = {
  collection: 28, poster: 16, rating: 22, details: 16, save: 28, tier: 18,
  discover: 16, diary: 16, themes: 16, lists: 18, friends: 22, print: 22,
};
const nextButtonSteps: readonly TourStepId[] = ["rating", "details"];

// 실제 화면 위를 어둡게 덮고 눌러야 할 요소만 남긴다. 대상이 있는 화면마다 하나씩 둔다.
export function GuideOverlay({ steps }: { steps: readonly TourStepId[] }) {
  const { currentStep, enterSteps, leaveSteps } = useGuide();

  useEffect(() => {
    enterSteps(steps);
    return () => leaveSteps(steps);
  }, [steps, enterSteps, leaveSteps]);

  if (!currentStep || !steps.includes(currentStep)) return null;
  return <Spotlight stepId={currentStep} />;
}

function Spotlight({ stepId }: { stepId: TourStepId }) {
  const { t } = useI18n();
  const { targets, phase, goNext, closeGuide, showMenu } = useGuide();
  const root = useRef<ComponentRef<typeof View>>(null);
  const [stageHeight, setStageHeight] = useState(0);
  const [rect, setRect] = useState<GuideRect | null>(null);
  const [missingStep, setMissingStep] = useState<TourStepId>();
  const isMissing = missingStep === stepId;
  const index = guideSteps.findIndex(step => step.id === stepId);
  const feature = findFeature(stepId);
  const step = feature ?? guideSteps[index];

  // 화면 전환·스크롤·목록 로딩으로 대상이 움직이므로, 두 번 연속 같은 위치일 때 따라간다.
  useEffect(() => {
    let previous: GuideRect | null = null;
    const started = Date.now();
    const timer = setInterval(() => {
      const target = targets.current.get(stepId);
      if (!target) {
        if (Date.now() - started > missingTargetDelay) {
          setRect(null);
          setMissingStep(stepId);
        }
        return;
      }
      root.current?.measureInWindow((rootX, rootY) => {
        target.measureInWindow((x, y, width, height) => {
          if (!width || !height) return;
          const measured = { x: x - rootX, y: y - rootY, width, height };
          if (isSameRect(previous, measured)) {
            setRect(current => isSameRect(current, measured) ? current : measured);
            setMissingStep(undefined);
          }
          previous = measured;
        });
      });
    }, measureInterval);
    return () => clearInterval(timer);
  }, [stepId, targets]);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(t(step.title) + ". " + t(step.description));
  }, [step, t]);

  useEffect(() => {
    if (stepId !== "collection" && !feature) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (feature) showMenu();
      else closeGuide();
      return true;
    });
    return () => back.remove();
  }, [stepId, feature, closeGuide, showMenu]);

  function nextLabel() {
    if (!feature) return t("다음");
    if (phase.kind !== "feature" || !phase.isSequential) return t("선택 화면으로");
    return feature.id === features[features.length - 1].id ? t("마치기") : t("다음 기능");
  }

  const hole = rect && {
    x: rect.x - padding, y: rect.y - padding,
    width: rect.width + padding * 2, height: rect.height + padding * 2,
  };
  const layout = hole && stageHeight > 0 ? guideLayout(hole, stageHeight) : null;

  return (
    <View ref={root} collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}
      onLayout={event => setStageHeight(event.nativeEvent.layout.height)}>
      {hole ? <Blockers hole={hole} /> : <Pressable accessible={false} style={[StyleSheet.absoluteFill, styles.dim]} />}
      {hole && <Hole hole={hole} radius={holeRadius[stepId]} />}
      {/* 기능 소개는 설명만 한다. 밝은 영역을 눌러도 다른 화면으로 넘어가지 않는다. */}
      {hole && feature && <Pressable accessible={false}
        style={[styles.blocker, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]} />}
      <View pointerEvents="box-none" style={styles.topBar}>
        {feature ? <Text style={styles.skip}>{t(feature.label)}</Text> : (
          <View style={styles.dots} accessible accessibilityLabel={
            t("무비모 사용법 {total}단계 중 {step}단계", { total: guideSteps.length, step: index + 1 })}>
            {guideSteps.map((item, position) => (
              <View key={item.id} style={[styles.dot, position === index && styles.activeDot]} />
            ))}
          </View>
        )}
        <Pressable accessibilityRole="button" onPress={feature ? showMenu : closeGuide} style={styles.control}>
          <Text style={styles.skip}>{feature ? t("선택 화면") : t("건너뛰기")}</Text>
        </Pressable>
      </View>
      {(layout || isMissing) && (
        <Message key={stepId} style={layout ? layout.message : styles.centered} above={layout?.above ?? false}>
          {layout && !feature && stepId !== "details" && <Hand direction={layout.above ? "down" : "up"} swipes={stepId === "rating"}
            above={layout.above} />}
          <View pointerEvents="none" style={styles.copy}>
            <Text style={styles.title} maxFontSizeMultiplier={1.1}>{t(step.title)}</Text>
            <Text style={styles.body} maxFontSizeMultiplier={1.15}>{t(step.description)}</Text>
          </View>
          {(nextButtonSteps.includes(stepId) || feature || isMissing) && (
            <Pressable accessibilityRole="button" onPress={goNext} style={styles.next}>
              <Text style={styles.nextLabel}>{nextLabel()}</Text>
            </Pressable>
          )}
        </Message>
      )}
    </View>
  );
}

// 뚫린 영역 바깥의 터치를 막는다.
function Blockers({ hole }: { hole: GuideRect }) {
  const bottom = hole.y + hole.height;
  return (
    <>
      <Pressable accessible={false} style={[styles.blocker, { top: 0, left: 0, right: 0, height: Math.max(0, hole.y) }]} />
      <Pressable accessible={false} style={[styles.blocker, { top: bottom, left: 0, right: 0, bottom: 0 }]} />
      <Pressable accessible={false} style={[styles.blocker,
        { top: hole.y, left: 0, width: Math.max(0, hole.x), height: hole.height }]} />
      <Pressable accessible={false} style={[styles.blocker,
        { top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height }]} />
    </>
  );
}

// 다음 대상까지 밝은 영역이 미끄러지듯 이동한다.
function Hole({ hole, radius }: { hole: GuideRect; radius: number }) {
  const enabled = useMotionEnabled();
  const x = useAnimatedValue(hole.x);
  const y = useAnimatedValue(hole.y);
  const width = useAnimatedValue(hole.width);
  const height = useAnimatedValue(hole.height);

  useEffect(() => {
    const movement = Animated.parallel(([
      [x, hole.x], [y, hole.y], [width, hole.width], [height, hole.height],
    ] as const).map(([value, toValue]) => Animated.timing(value, {
      toValue, duration: enabled ? 360 : 0, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: false,
    })));
    movement.start();
    return () => movement.stop();
  }, [enabled, hole.x, hole.y, hole.width, hole.height, x, y, width, height]);

  return (
    <Animated.View pointerEvents="none"
      style={[styles.hole, { left: x, top: y, width, height, borderRadius: radius }]} />
  );
}

function Message({ style, above, children }: {
  style: object;
  above: boolean;
  children: React.ReactNode;
}) {
  const enabled = useMotionEnabled();
  const entry = useAnimatedValue(enabled ? 0 : 1);
  useEffect(() => {
    Animated.timing(entry, { toValue: 1, duration: enabled ? 280 : 0, delay: enabled ? 160 : 0,
      useNativeDriver: true }).start();
  }, [enabled, entry]);
  const translateY = entry.interpolate({ inputRange: [0, 1], outputRange: [above ? -8 : 8, 0] });
  return (
    <Animated.View pointerEvents="box-none"
      style={[styles.message, above && styles.reversed, style, { opacity: entry, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

// 눌러야 할 곳은 톡톡, 별점은 좌우로 미는 동작을 손가락으로 보여 준다.
function Hand({ direction, swipes, above }: { direction: "up" | "down"; swipes: boolean; above: boolean }) {
  const enabled = useMotionEnabled();
  const progress = useAnimatedValue(0);
  useEffect(() => {
    if (!enabled) return;
    const movement = Animated.loop(Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: swipes ? 800 : 500, useNativeDriver: true }),
      Animated.timing(progress, { toValue: 0, duration: swipes ? 800 : 500, useNativeDriver: true }),
    ]));
    movement.start();
    return () => movement.stop();
  }, [enabled, progress, swipes]);
  const offset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: swipes ? [-70, 70] : [0, above ? 10 : -10],
  });
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ transform: [swipes ? { translateX: offset } : { translateY: offset }] }}>
      <MaterialCommunityIcons name={direction === "up" ? "hand-pointing-up" : "hand-pointing-down"}
        size={52} color="#fff" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: dim },
  blocker: { position: "absolute" },
  hole: { position: "absolute", borderWidth: 2, borderColor: accent, boxShadow: "0 0 0 2000px " + dim },
  topBar: { position: "absolute", top: 8, left: 20, right: 14, flexDirection: "row",
    alignItems: "center", justifyContent: "space-between" },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#ffffff55" },
  activeDot: { width: 20, backgroundColor: accent },
  control: { minWidth: 56, minHeight: 44, alignItems: "center", justifyContent: "center" },
  skip: { color: "#fff", fontSize: 16, fontWeight: "600" },
  message: { position: "absolute", left: 24, right: 24, alignItems: "center", gap: 10 },
  reversed: { flexDirection: "column-reverse" },
  centered: { top: "38%" },
  copy: { alignItems: "center", gap: 8 },
  title: { color: "#fff", fontSize: 24, lineHeight: 32, fontWeight: "800", textAlign: "center", letterSpacing: -0.7 },
  body: { color: "#e8e7ea", fontSize: 17, lineHeight: 25, textAlign: "center" },
  next: { minHeight: 48, paddingHorizontal: 34, borderRadius: 26, backgroundColor: accent,
    justifyContent: "center", marginTop: 4 },
  nextLabel: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
