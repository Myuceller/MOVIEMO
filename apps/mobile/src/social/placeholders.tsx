import { useI18n } from "@moviemo/i18n/client";
import { View, type DimensionValue } from "react-native";
import type { GroupMovieCategory } from "@moviemo/types";
import { useAppearance } from "../appearance";
import { titleFilters } from "./profile-model";
import { Action, useSocialStyles } from "./ui";

function Bar({ width = "100%", height = 14, round }: {
  width?: DimensionValue;
  height?: number;
  round?: boolean;
}) {
  const { colors } = useAppearance();
  return <View style={{ backgroundColor: colors.subtle, height, width, borderRadius: round ? height / 2 : 8 }} />;
}

function Identity({ size = 46 }: { size?: number }) {
  const styles = useSocialStyles();
  return (
    <View style={styles.row}>
      <Bar height={size} width={size} round />
      <View style={[styles.grow, { gap: 8 }]}>
        <Bar width="45%" height={18} />
        <Bar width="68%" />
      </View>
    </View>
  );
}

export function DirectoryPlaceholder({ groups, friends }: { groups?: boolean; friends?: boolean }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <View accessible accessibilityLabel={groups ? t("그룹을 불러오는 중") : t("친구를 불러오는 중")} style={{ gap: 16 }}>
      {groups && (
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Bar width="28%" height={22} />
          <Bar width={104} height={42} round />
        </View>
      )}
      {friends && <Bar width="28%" height={22} />}
      {[1, 2, 3].map(index => (
        <View key={index} style={styles.card}>
          <Identity />
          {!groups && (
            <>
              <Bar width="54%" height={20} />
              <Bar width={68} height={friends ? 18 : 42} round />
              <View style={{ alignSelf: "flex-end", paddingVertical: 11 }}><Bar width={60} /></View>
            </>
          )}
        </View>
      ))}
    </View>
  );
}

export function InvitePlaceholder() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <View accessible accessibilityLabel={t("초대할 친구를 불러오는 중")} style={styles.stack}>
      {[1, 2].map(index => (
        <View style={[styles.row, { minHeight: 56 }]} key={index}>
          <View style={styles.grow}><Identity /></View>
          <Bar width={52} />
        </View>
      ))}
    </View>
  );
}

export function SharedListPlaceholder() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <View accessible accessibilityLabel={t("공유 리스트를 불러오는 중")} style={styles.content}>
      <Bar width="60%" height={22} />
      <Bar width="36%" />
      {[1, 2, 3, 4].map(index => (
        <View style={styles.row} key={index}>
          <Bar width={52} height={78} />
          <View style={[styles.grow, { gap: 8 }]}>
            <Bar width="68%" height={18} />
            <Bar width="45%" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function GroupPlaceholder({ section, members }: {
  section: "polls" | GroupMovieCategory | "lists";
  members: boolean;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <View accessible accessibilityLabel={t("그룹을 불러오는 중")} style={{ gap: 16 }}>
      <View style={styles.row}>
        <View style={styles.grow}><Identity size={68} /></View>
        <Bar width={82} height={42} round />
      </View>
      {members && (
        <View style={styles.card}>
          <Bar width="64%" height={20} />
          <Bar width={110} height={42} round />
          <Identity />
          <Identity />
        </View>
      )}
      <View style={[styles.tabs, { alignItems: "center", height: 52, justifyContent: "space-around" }]}>
        {[1, 2, 3, 4].map(index => <Bar key={index} width="15%" height={20} />)}
      </View>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Bar width="35%" height={22} />
        <Bar width="40%" height={42} round />
      </View>
      <View style={styles.card}>
        <Bar width="72%" height={20} />
        <Bar width="35%" />
        {section === "lists" ? <Bar height={42} round /> : (
          <View style={styles.row}>
            {section === "polls"
              ? [1, 2, 3].map(index => <Bar key={index} height={78} width={52} />)
              : <><Bar height={78} width={52} /><Bar width="52%" /></>}
          </View>
        )}
        <Bar width="55%" />
      </View>
    </View>
  );
}

export function ProfilePlaceholder({ editing, friend }: { editing?: boolean; friend?: boolean }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <View accessible accessibilityLabel={t("프로필을 불러오는 중")} style={friend ? styles.stack : styles.card}>
      {friend ? (
        <View style={styles.center}>
          <Bar width={84} height={84} round />
          <Bar width="45%" height={26} />
          <Bar width="60%" height={20} />
        </View>
      ) : <Identity size={72} />}
      {editing ? (
        <>
          <Bar width="54%" height={42} round />
          <Bar width={80} height={20} />
          <Bar height={46} />
          <Bar width="42%" height={18} />
          <Bar height={20} />
          <Bar height={42} round />
          <Bar width="65%" height={23} />
          <Bar height={42} round />
        </>
      ) : (
        <View style={styles.row}>
          <Bar width="48%" height={78} />
          <Bar width="48%" height={78} />
        </View>
      )}
    </View>
  );
}

export function TitlePlaceholder() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <View accessible accessibilityLabel={t("도전과제를 불러오는 중")} style={{ gap: 16 }}>
      <Identity size={72} />
      <Bar height={46} />
      <View style={styles.wrap}>
        {titleFilters.map(label => <Action key={label} label={t(label)} disabled onPress={() => {}} />)}
      </View>
      <Bar width="52%" />
      <View style={styles.row}>
        {[1, 2].map(index => (
          <View key={index} style={[styles.card, styles.grow, { alignItems: "center" }]}>
            <Bar height={20} width="50%" />
            <Bar width={64} height={64} round />
            <Bar width="74%" />
            <Bar height={36} />
            <Bar height={6} />
            <Bar width="62%" />
          </View>
        ))}
      </View>
    </View>
  );
}
