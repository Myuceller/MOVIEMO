import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useAnimatedValue,
  useWindowDimensions,
  View,
} from "react-native";

const scenes = [
  {
    title: "인터스텔라",
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro의 정적 이미지 경로
    poster: require("../../../web/public/images/interstellar.jpg"),
    rating: "4.8",
    review: "시간이 지나도 첫 관람의 벅참이 그대로 남아 있다.",
    credit: "2014 · 크리스토퍼 놀란",
  },
  {
    title: "그랜드 부다페스트 호텔",
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro의 정적 이미지 경로
    poster: require("../../../web/public/images/grand-budapest.jpg"),
    rating: "4.5",
    review: "한 장면씩 꺼내 보고 싶은 색과 이야기. 나만의 작은 여행.",
    credit: "2014 · 웨스 앤더슨",
  },
];

export function ScenePreview() {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isMotionReduced, setIsMotionReduced] = useState(false);
  const reveal = useAnimatedValue(1);
  const { width } = useWindowDimensions();
  const isWide = width > 760;
  const posterScale = Math.min(1, width / 360);
  const widePosterWidth = width > 1000 ? 200 : 160;
  const posterWidth = isWide ? widePosterWidth : 180 * posterScale;
  const posterHeight = posterWidth * 1.5;
  const scene = scenes[selectedIndex];

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setIsMotionReduced);
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setIsMotionReduced,
    );
    return () => subscription.remove();
  }, []);

  function handlePosterSelect(index: number) {
    if (selectedIndex === index) {
      return;
    }
    setSelectedIndex(index);
    if (!isMotionReduced) {
      reveal.setValue(0);
      Animated.timing(reveal, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start();
    }
  }

  const opacity = reveal.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] });
  const translateY = reveal.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });

  return (
    <View
      style={[styles.visual, isWide && styles.wideVisual, width > 1000 && styles.largeVisual]}
      accessibilityLabel="영화 기록 미리보기"
    >
      <View style={styles.header}>
        <Text style={styles.label}>MY SCENE COLLECTION</Text>
        <Text style={styles.label}>0{selectedIndex + 1} / 02</Text>
      </View>
      <View style={[styles.stack, { height: posterHeight + 35 * posterScale }]}>
        {scenes.map((example, index) => {
          const isSelected = index === selectedIndex;
          const isRightPoster = index === 0;
          return (
            <Pressable
              key={example.title}
              accessibilityRole="button"
              accessibilityLabel={`${example.title} 기록 예시 보기`}
              accessibilityState={{ selected: isSelected }}
              onPress={() => handlePosterSelect(index)}
              style={({ pressed }) => [
                styles.poster,
                {
                  width: posterWidth,
                  height: posterHeight,
                  top: isRightPoster ? 0 : 12,
                  marginLeft: isRightPoster ? -25 * posterScale : 15 * posterScale - posterWidth,
                  zIndex: isSelected ? 2 : 1,
                },
                !isMotionReduced && {
                  transform: [
                    { rotate: isRightPoster ? "9deg" : "-12deg" },
                    { scale: pressed ? 0.98 : 1 },
                  ],
                },
              ]}
            >
              <Image style={styles.image} source={example.poster} />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.record}>
        <Animated.View
          accessibilityLiveRegion="polite"
          style={{ opacity, transform: [{ translateY }] }}
        >
          <Text style={styles.credit}>나의 영화 기록 · 예시</Text>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{scene.title}</Text>
            <Text style={styles.rating}>★ {scene.rating}</Text>
          </View>
          <Text style={styles.review}>{scene.review}</Text>
          <Text style={styles.credit}>{scene.credit}</Text>
        </Animated.View>
      </View>
      <Text style={styles.caption}>포스터를 눌러 다른 장면을 꺼내보세요 ↗</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  visual: {
    backgroundColor: "#e9e7f1",
    minHeight: 490,
    borderRadius: 28,
    overflow: "hidden",
    padding: 22,
  },
  wideVisual: { flex: 1 },
  largeVisual: { minHeight: 540, padding: 30 },
  header: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  label: { fontFamily: "SceneLog-Bold", fontSize: 10, letterSpacing: 1, color: "#585362" },
  stack: { marginTop: 32 },
  poster: {
    position: "absolute",
    left: "50%",
    transformOrigin: "50% 90%",
    borderRadius: 5,
    boxShadow: "0px 16px 30px #24212d38",
  },
  image: { width: "100%", height: "100%", borderRadius: 5 },
  record: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 22,
    boxShadow: "0px 8px 28px #2521340f",
  },
  credit: { fontFamily: "SceneLog-Regular", fontSize: 11, color: "#6d6d75" },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    gap: 12,
  },
  title: { flexShrink: 1, fontFamily: "SceneLog-Bold", fontSize: 20, color: "#161616" },
  rating: { fontFamily: "SceneLog-Bold", fontSize: 16, color: "#d63814" },
  review: {
    minHeight: 47,
    marginVertical: 13,
    fontFamily: "SceneLog-Regular",
    fontSize: 13,
    lineHeight: 23.4,
    color: "#161616",
  },
  caption: {
    marginTop: 25,
    textAlign: "center",
    fontFamily: "SceneLog-Regular",
    fontSize: 11,
    letterSpacing: 0.2,
    color: "#5a5663",
  },
});
