import { defineMessage, type Translator } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { Switch, View } from "react-native";
import { Text } from "../typography";
import type { CollectionVisibility, OwnProfile } from "@moviemo/types";
import { useAppearance } from "../appearance";
import { describeSharedFields, supportsFieldSharing, type VisibilityDraft } from "./model";
import { useAccount } from "./requests";
import { Action, useSocialStyles } from "./ui";
import { showAlert } from "../app-alert";

export function useVisibilityLabels(): Record<CollectionVisibility, string> {
  const { t } = useI18n();
  return { private: t("나만 보기"), friends: t("친구에게만"), public: t("전체 공개") };
}

const descriptions: Record<CollectionVisibility, string> = {
  private: defineMessage("내 별점과 리뷰를 나만 볼 수 있어요."),
  friends: defineMessage("수락한 친구에게 영화 제목과 관람 사실이 공개돼요."),
  public: defineMessage("로그인하지 않은 사람도 영화 제목과 관람 사실을 볼 수 있어요."),
};

export function confirmProfileSave(
  draft: VisibilityDraft,
  changes: Partial<OwnProfile> | null,
  save: () => Promise<void>,
  t: Translator,
) {
  if (!changes) return;
  const expandsSharing = changes.collectionVisibility || changes.shareRatings || changes.shareReviews;
  if (draft.collectionVisibility === "private" || !expandsSharing) {
    void save();
    return;
  }
  const notice = [
    describeSharedFields(draft, t),
    t(descriptions[draft.collectionVisibility]),
    t("이전 기록에도 적용돼요."),
  ];
  showAlert(t("기록 공개 범위 변경"), notice.join("\n"), [
    { text: t("취소"), style: "cancel" },
    { text: t("저장"), onPress: save },
  ]);
}

interface VisibilityFieldsProps {
  profile: OwnProfile;
  draft: VisibilityDraft;
  saving: boolean;
  onChange: (draft: VisibilityDraft) => void;
}

export function VisibilityFields({ profile, draft, saving, onChange }: VisibilityFieldsProps) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const labels = useVisibilityLabels();
  const { colors } = useAppearance();
  const { isMember } = useAccount();
  const canChooseFields = supportsFieldSharing(profile);
  const fields = [
    { key: "shareRatings", label: t("별점 공개") },
    { key: "shareReviews", label: t("리뷰 공개") },
  ] as const;
  return (
    <>
      <View style={styles.wrap}>
        {(["private", "friends", "public"] as const).map(visibility => (
          <Action
            key={visibility}
            label={labels[visibility]}
            selected={draft.collectionVisibility === visibility}
            disabled={saving || (!canChooseFields && visibility !== "private")}
            onPress={() => onChange({ ...draft, collectionVisibility: visibility })}
          />
        ))}
      </View>
      {!canChooseFields && (
        <Text style={styles.note}>
          {t("서버에서 별점과 리뷰를 따로 설정할 수 없어요. 지금은 나만 보기로만 변경할 수 있어요.")}
        </Text>
      )}
      {canChooseFields && draft.collectionVisibility !== "private" && fields.map(({ key, label }) => (
        <View key={key} style={[styles.row, { minHeight: 44 }]}>
          <Text style={[styles.label, styles.grow]}>{label}</Text>
          <Switch
            accessibilityLabel={label}
            value={draft[key]}
            disabled={saving}
            trackColor={{ true: colors.accent }}
            onValueChange={enabled => onChange({ ...draft, [key]: enabled })}
          />
        </View>
      ))}
      <Text style={styles.note} accessibilityLiveRegion="polite">
        {t(descriptions[draft.collectionVisibility])}
      </Text>
      {isMember && (
        <Text style={styles.caption}>{t("영화 리스트와 티어표의 공개 범위는 각각 설정할 수 있어요.")}</Text>
      )}
    </>
  );
}
