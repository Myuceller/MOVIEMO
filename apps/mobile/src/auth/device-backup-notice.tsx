import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles } from "../appearance";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { Text } from "../typography";
import { useArchive } from "../archive";
import { hasDeviceRecords } from "../archive/device-archive";
import { useAuth } from "./index";
import { authMessage } from "./messages";
import { showAlert } from "../app-alert";

// 인증 서버가 복구되어 이전 세션이 돌아와도 따로 작성한 기기 기록은 동의 없이 올리지 않는다.
export function DeviceBackupNotice() {
  const { t } = useI18n();
  const styles = useStyles();
  const { session, deviceArchive, project } = useAuth();
  const { saving, refresh } = useArchive();
  const [revision, setRevision] = useState<number>();
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!session) return;
    let active = true;
    void deviceArchive.read().then(snapshot => {
      if (active && hasDeviceRecords(snapshot)) setRevision(snapshot.revision);
    }).catch(() => {
      if (active) showAlert(t("기기 기록을 확인하지 못했어요"), t("잠금과 저장 공간을 확인한 뒤 앱을 다시 열어 주세요."));
    });
    return () => { active = false; };
  }, [deviceArchive, session, t]);

  if (!session || !project || revision === undefined) return null;
  const target = { project, userId: session.user.id, accessToken: session.access_token };
  const name = session.user.is_anonymous
    ? t("현재 게스트 계정")
    : session.user.email || session.user.user_metadata?.name || t("현재 연결된 계정");

  async function upload(approvedRevision: number) {
    setUploading(true);
    try {
      await deviceArchive.connect(target, approvedRevision);
      setRevision(undefined);
      await refresh();
    } catch (error) {
      showAlert(t("기기 기록을 백업하지 못했어요"), authMessage(error));
    } finally {
      setUploading(false);
    }
  }

  function confirm(approvedRevision: number) {
    let message = t("{name}에 이 기기의 관람 기록과 찜을 추가해요. 합친 기록은 계정의 공개 설정을 따라요.", {
      name: String(name),
    });
    if (session?.user.is_anonymous) {
      message += " " + t("게스트로는 앱을 지우거나 기기를 바꾼 뒤 기록을 다시 열 수 없어요. 그 전에 계정을 연결해 주세요.");
    }
    showAlert(t("기기 기록을 합칠까요?"), message, [
      { text: t("나중에"), style: "cancel" },
      { text: t("백업하기"), onPress: () => void upload(approvedRevision) },
    ]);
  }

  return (
    <Pressable accessibilityRole="button" disabled={uploading || saving}
      style={styles.notice} onPress={() => confirm(revision)}>
      <Text style={styles.text}>{uploading ? t("백업 확인 중…") : t("이 기기에 남은 기록이 있어요. 백업 확인하기")}</Text>
    </Pressable>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  notice: { backgroundColor: colors.tint, padding: 14 },
  text: { fontWeight: "700", fontSize: 14, textAlign: "center", color: colors.accent },
}));
