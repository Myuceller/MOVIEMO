import { useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import { useAppearance } from "../appearance";
import { ReportAction } from "./report";
import { Action, confirmAction, useSocialStyles } from "./ui";
import { Resource, useAccount, useMutation, useSocialRefresh } from "./requests";
import { reasons, reportBody, type OwnReport, type ReportTarget, type ReportReason } from "./safety-model";

const targets = { profile: "프로필", review: "관람 기록", group_post: "그룹 게시물" };
const statuses = { pending: "접수", resolved: "처리 완료", dismissed: "조치 없이 종료" };

interface BlockedMember {
  userId: string;
  displayName: string;
}

function BlockAction({ member, undo = false }: { member: BlockedMember; undo?: boolean }) {
  const { saving, save } = useMutation();
  const { refresh } = useSocialRefresh();
  const label = undo ? "차단 해제" : "회원 차단";
  const message = undo
    ? member.displayName + "님의 차단을 풀까요? 이전 친구 관계는 자동으로 복원되지 않아요."
    : member.displayName + "님과의 친구 관계와 서로 보낸 대기 요청이 사라져요. 같은 그룹에는 그대로 남아요. 로그인하지 않고도 전체 공개 글은 볼 수 있어요. 신고는 차단 전에 해 주세요.";

  function changeBlock() {
    void save("/api/blocks", undo ? "DELETE" : "POST", { userId: member.userId }, () => {
      refresh();
      Alert.alert(undo ? "차단을 해제했어요" : "차단했어요", "내 프로필의 차단 목록에서 확인할 수 있어요.");
    });
  }

  return <Action label={label} disabled={saving} onPress={() => confirmAction(label, message, changeBlock)} />;
}

function ReportForm({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState("");
  const { saving, save } = useMutation();

  async function submit() {
    if (!reason) return;
    const result = await save<{ id: string }>("/api/reports", "POST", reportBody(target, reason, details));
    if (result?.id) {
      Alert.alert("신고를 접수했어요", "내 프로필의 신고 내역에서 처리 상태를 확인할 수 있어요.");
      onClose();
    }
  }

  return (
    <View style={styles.stack}>
      <Text style={styles.label}>{targets[target.targetType]} 신고 사유</Text>
      <View style={styles.wrap}>
        {(Object.keys(reasons) as ReportReason[]).map(key => (
          <Action key={key} label={reasons[key]} disabled={saving} selected={reason === key} onPress={() => setReason(key)} />
        ))}
      </View>
      <TextInput
        style={styles.field}
        multiline
        accessibilityLabel="신고 설명"
        value={details}
        onChangeText={setDetails}
        editable={!saving}
        maxLength={500}
        placeholder="상세 설명 (선택, 최대 500자)"
        placeholderTextColor={colors.muted}
      />
      <Text style={styles.caption}>연락처 등 불필요한 개인정보는 적지 마세요.</Text>
      <Action label="신고 접수" disabled={!reason || saving} primary onPress={submit} />
    </View>
  );
}

export function SafetyActions({ target, name }: { target: ReportTarget; name: string }) {
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const [expanded, setExpanded] = useState(false);
  if (!userId) return <ReportAction label="신고 방법" quiet />;
  if (userId === target.targetUserId) return null;

  return (
    <View style={styles.stack}>
      <Action
        quiet
        label={expanded ? "닫기" : "신고 · 차단"}
        selected={expanded}
        onPress={() => setExpanded(!expanded)}
      />
      {expanded && (
        <>
          <ReportForm target={target} onClose={() => setExpanded(false)} />
          <BlockAction member={{ userId: target.targetUserId, displayName: name }} />
        </>
      )}
    </View>
  );
}

export function SafetySettings() {
  const styles = useSocialStyles();
  const [panel, setPanel] = useState<"blocks" | "reports">();
  return (
    <View style={styles.card}>
      <Text style={styles.label}>신고와 차단</Text>
      <View style={styles.wrap}>
        <Action
          label="차단 목록" selected={panel === "blocks"}
          onPress={() => setPanel(panel === "blocks" ? undefined : "blocks")}
        />
        <Action
          label="신고 내역" selected={panel === "reports"}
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
          )) : <Text style={styles.caption}>차단한 회원이 없어요.</Text>}
        </Resource>
      )}
      {panel === "reports" && (
        <Resource<{ reports: OwnReport[] }> path="/api/reports" refreshWhileVisible>
          {({ reports }) => reports.length ? reports.map(report => (
            <View key={report.id} style={styles.stack}>
              <Text style={styles.label}>
                {targets[report.targetType]} · {reasons[report.reason]} · {statuses[report.status]}
              </Text>
              <Text selectable style={styles.caption}>
                {new Date(report.createdAt).toLocaleDateString("ko-KR")} · {report.id}
              </Text>
            </View>
          )) : <Text style={styles.caption}>접수한 신고가 없어요.</Text>}
        </Resource>
      )}
    </View>
  );
}
