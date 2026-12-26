import { StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { guideSteps } from "./guide";

type Scene = typeof guideSteps[number]["id"];

const backgrounds = { search: "#ffe6db", rate: "#ece9ff", backup: "#dff1ff" };
const barcode = [1, 3, 2, 1, 3, 1, 1, 2];

function TicketArt({ scene }: { scene: Scene }) {
  if (scene === "rate") {
    return (
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map(number => (
          <Ionicons key={number} name={number === 5 ? "star-half" : "star"} size={19} color="#ff5927" />
        ))}
      </View>
    );
  }
  if (scene === "backup") {
    return <Ionicons name="cloud-upload-outline" size={44} color="#141414" />;
  }
  return (
    <View>
      <Ionicons name="film" size={44} color="#ff4b21" />
      <View style={styles.search}>
        <Ionicons name="search" size={20} color="white" />
      </View>
    </View>
  );
}

export function GuideTicket({ scene }: { scene: Scene }) {
  const backgroundColor = backgrounds[scene];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.stage, { backgroundColor }]}
    >
      <View style={[styles.ticket, styles.back]} />
      <View style={[styles.ticket, styles.front]}>
        <View style={styles.art}>
          <TicketArt scene={scene} />
        </View>
        <View style={styles.stub}>
          {barcode.map((width, index) => (
            <View key={index} style={{ width, height: 32, backgroundColor: "#171717" }} />
          ))}
        </View>
        <View style={[styles.cut, { backgroundColor, top: -7 }]} />
        <View style={[styles.cut, { backgroundColor, bottom: -7 }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: "center", justifyContent: "center", height: 116, borderRadius: 18 },
  ticket: { width: 166, height: 68, borderRadius: 11, flexDirection: "row", overflow: "hidden" },
  back: { position: "absolute", transform: [{ rotate: "7deg" }], backgroundColor: "#171717" },
  front: { transform: [{ rotate: "-6deg" }], backgroundColor: "#fff" },
  art: { flex: 1, alignItems: "center", justifyContent: "center" },
  search: {
    position: "absolute", bottom: -4, right: -13, backgroundColor: "#171717",
    width: 31, height: 31, borderRadius: 16, alignItems: "center", justifyContent: "center",
  },
  stars: { flexDirection: "row", gap: 1 },
  stub: {
    flexDirection: "row", gap: 1.5, width: 42, alignItems: "center", justifyContent: "center",
    borderLeftWidth: 1, borderColor: "#ddd",
  },
  cut: { position: "absolute", right: 35, width: 14, height: 14, borderRadius: 7 },
});
