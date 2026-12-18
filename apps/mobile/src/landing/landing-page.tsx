import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { LandingFaq } from "./landing-faq";
import { ScenePreview } from "./scene-preview";

type LandingPageProps = {
  onNavigate: (path: string) => void;
};

const features = [
  {
    label: "01 / RECORD",
    title: "0.1점에 담긴 마음",
    description:
      "별점과 감상, 관람일을 함께 남기세요. OST·미장센·스토리를 따로 평가하면 좋아한 이유까지 기억할 수 있어요.",
    path: "/films",
    linkText: "기록할 영화 찾기 ↗",
  },
  {
    label: "02 / DIARY",
    title: "포스터로 채우는 달력",
    description:
      "어느 날 어떤 영화를 봤는지, 한눈에 돌아보세요. 다시 본 영화도 그날의 감상과 함께 모아둘 수 있어요.",
    path: "/app#diary",
    linkText: "관람일지 둘러보기 ↗",
  },
  {
    label: "03 / COLLECTION",
    title: "나만의 순서로 모으기",
    description:
      "별점순, 관람순, 나만의 티어로 정리하세요. 좋아하는 영화를 한 장의 포스터로 만드는 프린트룸도 있어요.",
    path: "/app#collection",
    linkText: "컬렉션 둘러보기 ↗",
  },
];

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { width } = useWindowDimensions();
  const isWide = width > 760;
  const titleSize = isWide ? Math.min(78, width * 0.058) : Math.min(57, width * 0.16);
  const headingSize = isWide ? 45 : Math.min(35, width * 0.095);
  const headingStyle = [styles.heading, { fontSize: headingSize, lineHeight: headingSize * 1.25 }];
  const sectionStyle = [isWide && styles.wideSection, width > 1000 && styles.largeSection];

  return (
    <>
      <View style={[styles.hero, isWide && styles.wideHero, width > 1000 && styles.largeHero]}>
        <View style={isWide && styles.wideCopy}>
          <Text style={styles.eyebrow}>A LIFE IN SCENES / 나만의 영화 기록</Text>
          <Text
            accessibilityRole="header"
            style={[
              styles.title,
              isWide && styles.wideTitle,
              { fontSize: titleSize, lineHeight: titleSize * 1.12 },
            ]}
          >
            영화가 끝나도,{"\n"}
            <Text style={styles.emphasis}>장면은</Text>{"\n"}
            남으니까.
          </Text>
          <Text style={[styles.lead, isWide && styles.wideLead]}>
            좋아한 영화, 잊고 싶지 않은 감상.{"\n"}
            별점 하나부터 시작하는 나만의 영화 아카이브.
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="link"
              style={styles.primary}
              onPress={() => onNavigate("/app")}
            >
              <Text style={styles.primaryText}>로그인 없이 둘러보기</Text>
              <Text style={styles.primaryText}>↗</Text>
            </Pressable>
            <Pressable
              accessibilityRole="link"
              style={styles.secondary}
              onPress={() => onNavigate("/login")}
            >
              <Text style={styles.secondaryText}>나의 기록 시작하기</Text>
            </Pressable>
          </View>
          <Text style={styles.note}>둘러보기는 자유롭게. 기록을 남길 때 로그인하세요.</Text>
        </View>
        <ScenePreview />
      </View>

      <View style={[styles.features, sectionStyle, isWide && styles.wideFeatures]}>
        <Text style={styles.eyebrow}>NOT JUST WATCHED. REMEMBERED.</Text>
        <Text accessibilityRole="header" style={headingStyle}>
          본 영화가,{"\n"}나를 보여주는 취향으로.
        </Text>
        <View style={[styles.featureGrid, isWide && styles.wideFeatureGrid]}>
          {features.map((feature) => (
            <View key={feature.path} style={isWide ? styles.wideFeature : styles.feature}>
              <Text style={styles.featureLabel}>{feature.label}</Text>
              <Text
                accessibilityRole="header"
                style={[styles.featureTitle, isWide && styles.wideFeatureTitle]}
              >
                {feature.title}
              </Text>
              <Text style={styles.description}>{feature.description}</Text>
              <Pressable
                accessibilityRole="link"
                hitSlop={12}
                style={styles.featureLink}
                onPress={() => onNavigate(feature.path)}
              >
                <Text style={styles.linkText}>{feature.linkText}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.invite, sectionStyle, isWide && styles.wideInvite]}>
        <Text style={styles.eyebrow}>FIND YOUR NEXT SCENE</Text>
        <Text accessibilityRole="header" style={headingStyle}>
          다음 장면은,{"\n"}어떤 영화인가요?
        </Text>
        <Text style={styles.invitation}>
          영화를 검색하고, 다른 사람의 공개된 감상을 읽어보세요.
        </Text>
        <Pressable
          accessibilityRole="link"
          style={styles.primary}
          onPress={() => onNavigate("/films")}
        >
          <Text style={styles.primaryText}>영화 둘러보기 ↗</Text>
        </Pressable>
      </View>
      <LandingFaq />
    </>
  );
}

const regular = "SceneLog-Regular";
const bold = "SceneLog-Bold";
const button = {
  paddingHorizontal: 23,
  paddingVertical: 17,
  borderRadius: 99,
};

const styles = StyleSheet.create({
  hero: { paddingVertical: 42, paddingHorizontal: 24, gap: 35 },
  wideHero: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    width: "100%",
    maxWidth: 1280,
    paddingHorizontal: 40,
    paddingTop: 76,
    paddingBottom: 90,
    gap: 30,
  },
  largeHero: { gap: 48 },
  wideCopy: { flex: 1.05 },
  eyebrow: {
    marginTop: 11,
    fontFamily: bold,
    fontSize: 11,
    letterSpacing: 1.5,
    lineHeight: 20,
    color: "#666",
  },
  title: {
    marginVertical: 30,
    fontFamily: "SceneLog-ExtraBold",
    letterSpacing: -3.5,
    color: "#161616",
  },
  wideTitle: { letterSpacing: -5 },
  emphasis: { color: "#ee461f" },
  lead: { fontFamily: regular, fontSize: 16, lineHeight: 30.4, letterSpacing: -0.4, color: "#565656" },
  wideLead: { fontSize: 17, lineHeight: 32.3 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, marginTop: 30 },
  primary: {
    ...button,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 24,
    backgroundColor: "#171717",
  },
  primaryText: { fontFamily: bold, fontSize: 14, color: "#fff", flexShrink: 1 },
  secondary: { ...button, borderWidth: 1, borderColor: "#ccc" },
  secondaryText: { fontFamily: bold, fontSize: 14, color: "#161616" },
  note: { marginTop: 18, marginBottom: 12, fontFamily: regular, fontSize: 12, color: "#666" },
  wideSection: { marginHorizontal: 32 },
  largeSection: { width: "100%", maxWidth: 1200, alignSelf: "center", marginHorizontal: 0 },
  features: { margin: 24, paddingVertical: 42, borderTopWidth: 1, borderColor: "#ddd" },
  wideFeatures: { marginVertical: 0, paddingVertical: 75 },
  heading: { marginTop: 18, fontFamily: bold, letterSpacing: -2, color: "#161616" },
  featureGrid: { marginTop: 48, gap: 35 },
  wideFeatureGrid: { flexDirection: "row", gap: 40 },
  feature: { paddingBottom: 24, borderBottomWidth: 1, borderColor: "#ddd" },
  wideFeature: { flex: 1 },
  featureLabel: { fontFamily: regular, fontSize: 11, color: "#666", letterSpacing: 1 },
  featureTitle: {
    marginTop: 14,
    marginBottom: 15,
    fontFamily: bold,
    fontSize: 23,
    letterSpacing: -0.8,
    color: "#161616",
  },
  wideFeatureTitle: { marginTop: 26 },
  description: { fontFamily: regular, fontSize: 15, lineHeight: 28.5, color: "#555" },
  featureLink: { marginTop: 35, alignSelf: "flex-start" },
  linkText: { fontFamily: bold, fontSize: 13, color: "#161616" },
  invite: { marginHorizontal: 24, borderRadius: 24, padding: 30, backgroundColor: "#f0ece3" },
  wideInvite: { marginTop: 40, padding: 55 },
  invitation: {
    marginTop: 20,
    marginBottom: 36,
    fontFamily: regular,
    fontSize: 16,
    color: "#585348",
    lineHeight: 28.8,
  },
});
