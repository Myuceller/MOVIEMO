import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { View } from "react-native";
import { Text, TextInput } from "../typography";
import type { AppRoutes } from "../navigation";
import { useAppearance } from "../appearance";
import { ReportAction } from "./report";
import { Action, confirmAction, useSocialStyles } from "./ui";
import { Resource, useAccount, useMutation, useSocialRefresh } from "./requests";
import {
  isBlockedMemberProfile, reasons, reportBody, reportDate, type OwnReport, type ReportTarget, type ReportReason,
} from "./safety-model";
import { showAlert } from "../app-alert";

const targets = { profile: defineMessage("프로필"), review: defineMessage("관람 기록"), group_post: defineMessage("그룹 게시물") };
const statuses = { pending: defineMessage("접수"), resolved: defineMessage("처리 완료"), dismissed: defineMessage("조치 없이 종료") };

interface BlockedMember {
  userId: string;
  displayName: string;
}

function BlockAction({ member, undo = false }: { member: BlockedMember; undo?: boolean }) {
  const { t } = useI18n();
  const navigation = useNavigation<NativeStackNavigationProp<AppRoutes>>();
  const { saving, save } = useMutation();
  const { refresh } = useSocialRefresh();
  const label = undo ? t("차단 해제") : t("회원 차단");
  const message = undo
    ? t("{name}님의 차단을 풀까요? 이전 친구 관계는 자동으로 복원되지 않아요.", { name: member.displayName })
    : t("{name}님과의 친구 관계와 서로 보낸 대기 요청이 사라져요. 같은 그룹에는 그대로 남아요. 로그인하지 않고도 전체 공개 글은 볼 수 있어요. 신고는 차단 전에 해 주세요.", { name: member.displayName });

  function changeBlock() {
    void save("/api/blocks", undo ? "DELETE" : "POST", { userId: member.userId }, () => {
      const { routes, index } = navigation.getState();
      if (!undo && navigation.isFocused() && isBlockedMemberProfile(routes[index], member.userId)) {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.replace("Home", { tab: "friends" });
      }
      refresh();
      if (undo) showAlert(t("차단을 해제했어요"));
      else showAlert(t("차단했어요"), t("계정 설정의 차단 목록에서 확인할 수 있어요."));
    });
  }

  return <Action label={label} disabled={saving} onPress={() => confirmAction(label, message, changeBlock)} />;
}

function ReportForm({ target, initialDetails, onClose }: {
  target: ReportTarget;
  initialDetails?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState(initialDetails ?? "");
  const { saving, save } = useMutation();

  async function submit() {
    if (!reason) return;
    const result = await save<{ id: string }>("/api/reports", "POST", reportBody(target, reason, details));
    if (result?.id) {
      showAlert(t("신고를 접수했어요"), t("계정 설정의 신고 내역에서 처리 상태를 확인할 수 있어요."));
      onClose();
    }
  }

  return (
    <View style={styles.stack}>
      <Text style={styles.label}>{t("{target} 신고 사유", { target: t(targets[target.targetType]) })}</Text>
      <View style={styles.wrap}>
        {(Object.keys(reasons) as ReportReason[]).map(key => (
          <Action key={key} label={t(reasons[key])} disabled={saving} selected={reason === key} onPress={() => setReason(key)} />
        ))}
      </View>
      <TextInput
        style={styles.field}
        multiline
        accessibilityLabel={t("신고 설명")}
        value={details}
        onChangeText={setDetails}
        editable={!saving}
        maxLength={500}
        placeholder={t("상세 설명 (선택, 최대 500자)")}
        placeholderTextColor={colors.muted}
      />
      <Text style={styles.caption}>{t("연락처 등 불필요한 개인정보는 적지 마세요.")}</Text>
      <Action label={t("신고 접수")} disabled={!reason || saving} primary onPress={submit} />
    </View>
  );
}

export function SafetyActions({ target, name, initialDetails }: {
  target: ReportTarget;
  name: string;
  initialDetails?: string;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const [expanded, setExpanded] = useState(false);
  if (!userId) return <ReportAction label={t("신고 방법")} quiet />;
  if (userId === target.targetUserId) return null;

  return (
    <View style={styles.stack}>
      <Action
        quiet
        label={expanded ? t("닫기") : t("신고 · 차단")}
        selected={expanded}
        onPress={() => setExpanded(!expanded)}
      />
      {expanded && (
        <>
          <ReportForm target={target} initialDetails={initialDetails} onClose={() => setExpanded(false)} />
          <BlockAction member={{ userId: target.targetUserId, displayName: name }} />
        </>
      )}
    </View>
  );
}

export function SafetySettings() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [panel, setPanel] = useState<"blocks" | "reports">();
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{t("신고와 차단")}</Text>
      <View style={styles.wrap}>
        <Action
          label={t("차단 목록")} selected={panel === "blocks"}
          onPress={() => setPanel(panel === "blocks" ? undefined : "blocks")}
        />
        <Action
          label={t("신고 내역")} selected={panel === "reports"}
          onPress={() => setPanel(panel === "reports" ? undefined : "reports")}
        />
      </View>
      {panel === "blocks" && (
        <Resource<{ blocks: BlockedMember[] }> path="/api/blocks" refreshWhileVisible>
          {({ blocks }) => blocks.length ? blocks.map(member => (
            <View key={member.userId} style={styles.row}>
              <Text style={[styles.note, styles.grow]}>{member.displayName}</Text>
              <BlockAction member={member} undo />
            </View>
          )) : <Text style={styles.caption}>{t("차단한 회원이 없어요.")}</Text>}
        </Resource>
      )}
      {panel === "reports" && (
        <Resource<{ reports: OwnReport[] }> path="/api/reports" refreshWhileVisible>
          {({ reports }) => reports.length ? reports.map(report => (
            <View key={report.id} style={styles.stack}>
              <Text style={styles.label}>
                {t(targets[report.targetType])} · {t(reasons[report.reason])} · {t(statuses[report.status])}
              </Text>
              <Text selectable style={styles.caption}>
                {reportDate(report.createdAt)} · {report.id}
              </Text>
            </View>
          )) : <Text style={styles.caption}>{t("접수한 신고가 없어요.")}</Text>}
        </Resource>
      )}
    </View>
  );
}
