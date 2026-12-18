import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

const questions = [
  {
    question: "로그인 없이 어디까지 볼 수 있나요?",
    answer:
      "영화 목록과 검색, 상세 정보, 공개된 영화 기록을 볼 수 있어요. 관람일지와 컬렉션 화면도 둘러볼 수 있습니다. 별점·감상 작성과 저장은 로그인이 필요해요.",
  },
  {
    question: "내 기록이 모두 공개되나요?",
    answer:
      "기록의 공개 범위는 프로필 설정에서 선택합니다. 비공개 또는 친구 공개 기록은 누구나 읽을 수 있는 공개 목록에 표시되지 않아요.",
  },
  {
    question: "영화를 다시 봤을 때도 기록할 수 있나요?",
    answer:
      "재관람 기록을 추가해 날짜마다 달라진 별점과 감상을 남길 수 있어요. 나의 컬렉션에서 지난 기록을 함께 확인하세요.",
  },
];

function Question({ question, answer }: { question: string; answer: string }) {
  const [isExpanded, setIsExpanded] = useState(false);
  return (
    <View style={styles.item}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        style={styles.summary}
        onPress={() => setIsExpanded((previous) => !previous)}
      >
        <View style={[styles.arrow, isExpanded && styles.expanded]} />
        <Text style={styles.question}>{question}</Text>
      </Pressable>
      {isExpanded && <Text style={styles.answer}>{answer}</Text>}
    </View>
  );
}

export function LandingFaq() {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>시작하기 전에</Text>
      {questions.map(({ question, answer }) => (
        <Question key={question} question={question} answer={answer} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginVertical: 90,
    paddingHorizontal: 24,
    alignSelf: "center",
    width: "100%",
    maxWidth: 920,
  },
  heading: { fontFamily: "SceneLog-Bold", color: "#161616", fontSize: 28, marginBottom: 23 },
  item: { borderBottomWidth: 1, borderColor: "#ddd" },
  summary: { paddingVertical: 22, flexDirection: "row", alignItems: "center", gap: 8 },
  arrow: {
    borderLeftWidth: 9,
    borderTopWidth: 6,
    borderBottomWidth: 6,
    borderColor: "transparent",
    borderLeftColor: "#161616",
  },
  expanded: { transform: [{ rotate: "90deg" }] },
  question: {
    flex: 1,
    fontFamily: "SceneLog-Bold",
    fontSize: 16,
    lineHeight: 27.2,
    color: "#161616",
  },
  answer: {
    fontFamily: "SceneLog-Regular",
    fontSize: 16,
    lineHeight: 30.4,
    color: "#555",
    marginBottom: 38,
  },
});
