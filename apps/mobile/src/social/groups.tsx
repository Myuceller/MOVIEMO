import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useAppearance } from "../appearance";
import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { BackHandler, Image, Pressable, View } from "react-native";
import { Text, TextInput } from "../typography";
import { fromByteArray } from "base64-js";
import { findAchievement } from "@moviemo/domain";
import type {
  GroupAction, GroupDetail, GroupMovieCategory, GroupOverview, SocialList,
} from "@moviemo/types";
import { socialQuery, toggleSelection } from "./model";
import { pickPhoto } from "./photo";
import { GroupPolls } from "./polls";
import { DirectoryPlaceholder, GroupPlaceholder, InvitePlaceholder } from "./placeholders";
import { needsMyVote } from "./profile-model";
import { ReportAction } from "./report";
import { SafetyActions } from "./safety";
import { Resource, useAccount, useMutation } from "./requests";
import { GroupShares } from "./shares";
import { Action, Avatar, confirmAction, Page, Pager, SearchField, SectionTabs, useSocialStyles } from "./ui";

type GroupResult = { id: string } | { ok: true };
export interface GroupControls {
  detail: GroupDetail;
  saving: boolean;
  onSubmit: (action: GroupAction) => Promise<GroupResult | undefined>;
}

function GroupPhoto({ group, size }: { group: GroupDetail["group"]; size?: number }) {
  const { origin, token } = useAccount();
  const [uri, setUri] = useState<string>();
  // 개인 그룹 사진은 기기 공용 이미지 캐시에 계정별 데이터가 남지 않도록 메모리에서만 표시한다.
  useEffect(() => {
    if (!group.hasPhoto || !token) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadPhoto() {
      const response = await fetch(origin + "/api/groups?id=" + encodeURIComponent(group.id) + "&photo=1", {
        signal,
        redirect: "error",
        headers: { Authorization: "Bearer " + token },
      });
      if (!response.ok) return;
      const bytes = await response.arrayBuffer();
      if (!signal.aborted) setUri("data:image/webp;base64," + fromByteArray(new Uint8Array(bytes)));
    }
    // 사진 로딩이 실패해도 그룹명 첫 글자로 그룹을 구분할 수 있다.
    void loadPhoto().catch(() => undefined);
    return () => controller.abort();
  }, [group.hasPhoto, group.id, origin, token]);

  return <Avatar name={group.name} uri={group.hasPhoto ? uri : undefined} size={size} />;
}

function InviteFriends({ membership, selected, onSelect }: {
  membership?: ReadonlyMap<string, string>;
  selected: string[];
  onSelect: (ids: string[]) => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  return (
    <>
      <Text style={styles.label}>{t("친구 초대 · {count}명 선택", { count: selected.length })}</Text>
      <SearchField
        placeholder={t("내 친구 검색")}
        onSearch={text => {
          setQuery(text);
          setPage(1);
        }}
      />
      <Resource<SocialList> path={socialQuery("friends", query, page)} placeholder={<InvitePlaceholder />}>
        {({ users, hasNext }) => (
          <>
            <View style={styles.stack}>
              {!users.length && <Text style={styles.caption}>{t("초대할 친구가 없어요.")}</Text>}
              {users.map(person => {
                const status = membership?.get(person.id);
                const checked = selected.includes(person.id);
                const disabled = !!status || (selected.length >= 100 && !checked);
                return (
                  <Pressable
                    key={person.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ disabled, checked }}
                    disabled={disabled}
                    onPress={() => onSelect(toggleSelection(selected, person.id))}
                    style={[styles.row, { minHeight: 56 }]}
                  >
                    <Avatar name={person.displayName} uri={person.avatarUrl} titleId={person.equippedTitle} animate={false} />
                    <View style={styles.grow}>
                      <Text style={styles.label}>{person.displayName}</Text>
                      <Text style={styles.caption}>{t(findAchievement(person.equippedTitle).title)}</Text>
                    </View>
                    <Text style={checked ? styles.accent : styles.caption}>
                      {status ?? (checked ? t("✓ 선택됨") : t("선택하기"))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pager page={page} hasNext={hasNext} onPage={setPage} />
          </>
        )}
      </Resource>
    </>
  );
}

function CreateGroup({ onOpen }: { onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const { save, saving } = useMutation();
  const [name, setName] = useState("");
  const [invitees, setInvitees] = useState<string[]>([]);
  const [photoBase64, setPhotoBase64] = useState<string>();

  async function create() {
    const body: GroupAction = { action: "create", name: name.trim(), invitees, photoBase64 };
    const created = await save<{ id: string }>("/api/groups", "POST", body);
    if (created) onOpen(created.id);
  }

  async function choosePhoto() {
    const photo = await pickPhoto(true);
    if (photo?.base64) setPhotoBase64(photo.base64);
  }

  return (
    <View style={styles.card}>
      <TextInput
        accessibilityLabel={t("그룹 이름")}
        placeholder={t("그룹 이름")}
        placeholderTextColor={colors.muted}
        value={name}
        maxLength={60}
        style={styles.field}
        onChangeText={setName}
      />
      <View style={styles.wrap}>
        {photoBase64 && <Image style={styles.avatar} source={{ uri: "data:image/jpeg;base64," + photoBase64 }} />}
        <Action label={t("그룹 사진 선택")} onPress={choosePhoto} />
        {photoBase64 && <Action label={t("지우기")} onPress={() => setPhotoBase64(undefined)} />}
      </View>
      <InviteFriends selected={invitees} onSelect={setInvitees} />
      <Action label={t("그룹 만들기")} primary onPress={create} disabled={!name.trim() || saving} />
    </View>
  );
}

export function GroupDirectory({ onOpen, onChange, revision }: {
  onOpen: (id: string) => void;
  onChange: () => void;
  revision: number;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { save, saving } = useMutation();
  const [creating, setCreating] = useState(false);

  function openCreatedGroup(groupId: string) {
    setCreating(false);
    onOpen(groupId);
  }

  async function respond(groupId: string, action: "accept" | "decline") {
    const saved = await save("/api/groups", "POST", { action, groupId });
    if (saved) onChange();
  }
  return (
    <>
      <Resource<GroupOverview> key={revision} path="/api/groups" refreshWhileVisible placeholder={<DirectoryPlaceholder groups />}>
        {({ groups, invitations }) => (
          <>
            <View style={styles.row}>
              <Text style={[styles.title, styles.grow]}>{t("그룹 {count}개", { count: groups.length })}</Text>
              <Action
                label={creating ? t("만들기 닫기") : t("＋ 새 그룹")}
                onPress={() => setCreating(!creating)}
                primary={!creating}
              />
            </View>
            {creating && <CreateGroup onOpen={openCreatedGroup} />}
            {invitations.length > 0 && <Text style={styles.title}>{t("받은 초대 {count}개", { count: invitations.length })}</Text>}
            {invitations.map(group => (
              <View key={group.id} style={styles.card}>
                <Text style={styles.title}>{group.name}</Text>
                <Text style={styles.note}>{t("{name}님이 초대했어요.", { name: group.inviterName })}</Text>
                <View style={styles.wrap}>
                  <Action label={t("수락")} primary disabled={saving} onPress={() => respond(group.id, "accept")} />
                  <Action label={t("거절")} disabled={saving} onPress={() => respond(group.id, "decline")} />
                </View>
              </View>
            ))}
            {groups.map(group => (
              <Pressable
                accessibilityRole="button"
                key={group.id}
                style={[styles.card, styles.row]}
                onPress={() => onOpen(group.id)}
              >
                <GroupPhoto group={group} />
                <View style={styles.grow}>
                  <Text style={styles.title}>{group.name}</Text>
                  <Text style={styles.caption}>{t("멤버 {count}명", { count: group.memberCount })}</Text>
                </View>
                <Text style={styles.title}>›</Text>
              </Pressable>
            ))}
            {!groups.length && !creating && (
              <Text style={[styles.caption, { textAlign: "center", paddingVertical: 36 }]}>
                {t("친구들과 볼 영화를 함께 정하는 그룹을 만들어 보세요.")}</Text>
            )}
          </>
        )}
      </Resource>
    </>
  );
}

const departureNotice = defineMessage("투표한 표와 올린 리스트는 그룹에서 빠지고, 추천한 영화와 함께 본 기록은 남아요.");

function GroupMembers({ detail, saving, onSubmit }: GroupControls) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const [invitees, setInvitees] = useState<string[]>([]);
  const { group, members, pendingInvites } = detail;
  const membership = new Map(members.map(member => [member.id, t("이미 멤버")]));
  for (const invite of pendingInvites) membership.set(invite.id, t("초대 보냄"));
  const availableInvitees = invitees.filter(id => !membership.has(id));
  const owner = group.ownerId === userId;
  const groupId = group.id;

  async function choosePhoto() {
    const photo = await pickPhoto(true);
    if (photo?.base64) {
      await onSubmit({ action: "setPersonalPhoto", groupId, photoBase64: photo.base64 });
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.caption}>{t("내가 보는 그룹 사진만 변경돼요.")}</Text>
      <View style={styles.wrap}>
        <Action label={t("사진 선택")} onPress={choosePhoto} disabled={saving} />
        {group.hasPersonalPhoto && (
          <Action
            label={t("기본 사진으로")}
            disabled={saving}
            onPress={() => onSubmit({ action: "setPersonalPhoto", groupId, photoBase64: null })}
          />
        )}
      </View>
      {[...members, ...pendingInvites].map(member => {
        const isPending = pendingInvites.some(invite => invite.id === member.id);
        const label = isPending ? t("초대 취소") : t("내보내기");
        const isOwner = group.ownerId === member.id;
        const message = isPending
          ? t("{name}님에게 보낸 초대를 취소할까요?", { name: member.name })
          : t("{name}님을 그룹에서 내보낼까요?", { name: member.name }) + "\n" + t(departureNotice);
        return (
          <View key={member.id} style={styles.stack}>
            <View style={styles.row}>
              <Avatar name={member.name} uri={member.avatarUrl} />
              <View style={styles.grow}>
                <Text style={styles.label}>{member.name}{member.id === userId && " " + t("(나)")}</Text>
                {isOwner && <Text style={styles.accent}>{t("방장")}</Text>}
                {isPending && <Text style={styles.caption}>{t("초대 중")}</Text>}
              </View>
              {owner && !isOwner && (
                <Action
                  label={label}
                  disabled={saving}
                  onPress={() => confirmAction(label, message, () =>
                    onSubmit({ action: "removeMember", groupId, memberId: member.id }))}
                />
              )}
            </View>
            <SafetyActions name={member.name} target={{ targetType: "profile", targetUserId: member.id }} />
          </View>
        );
      })}
      {owner ? (
        <>
          <InviteFriends
            membership={membership}
            selected={availableInvitees}
            onSelect={setInvitees}
          />
          <Action
            label={t("선택한 친구 초대")}
            primary
            disabled={!availableInvitees.length || saving}
            onPress={() => onSubmit({ action: "invite", groupId, invitees: availableInvitees })}
          />
        </>
      ) : (
        <Action
          label={t("그룹 나가기")}
          disabled={saving}
          onPress={() => confirmAction(t("그룹 나가기"), t(departureNotice), () =>
            onSubmit({ action: "leaveGroup", groupId }))}
        />
      )}
    </View>
  );
}

type Section = "polls" | GroupMovieCategory | "lists";

export function GroupPage({ groupId, onLeave }: { groupId: string; onLeave: () => void }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { save, saving } = useMutation();
  const [revision, setRevision] = useState(0);
  const [section, setSection] = useState<Section>("polls");
  const [showMembers, setShowMembers] = useState(false);
  const [pollId, setPollId] = useState<string>();
  const refresh = () => setRevision(current => current + 1);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (showMembers) setShowMembers(false);
      else if (section === "polls" && pollId) setPollId(undefined);
      else return false;
      return true;
    });
    return () => subscription.remove();
  }, [showMembers, section, pollId]));

  async function submit(action: GroupAction) {
    const result = await save<GroupResult>("/api/groups", "POST", action);
    if (!result) return;
    if (action.action === "leaveGroup") {
      onLeave();
      return result;
    }
    if (action.action === "createPoll" && "id" in result) setPollId(result.id);
    if (action.action === "deletePoll") setPollId(undefined);
    if (action.action === "markPollWatched") {
      setPollId(undefined);
      setSection("watched");
    }
    refresh();
    return result;
  }

  return (
    <Page>
      <Resource<GroupDetail>
        key={revision}
        path={"/api/groups?id=" + encodeURIComponent(groupId)}
        refreshWhileVisible
        placeholder={<GroupPlaceholder section={section} members={showMembers} />}
      >
        {detail => (
          <>
            <View style={styles.row}>
              <GroupPhoto group={detail.group} size={68} />
              <View style={[styles.grow, { gap: 8 }]}>
                <Text style={[styles.title, { fontSize: 22 }]}>{detail.group.name}</Text>
                <View style={styles.wrap}>
                  <View style={{ flexDirection: "row" }}>
                    {detail.members.slice(0, 5).map((member, index) => (
                      <View key={member.id} style={{ marginLeft: index === 0 ? 0 : -6 }}>
                        <Avatar size={24} name={member.name} uri={member.avatarUrl} />
                      </View>
                    ))}
                  </View>
                  <Text style={styles.caption}>{t("{count}명", { count: detail.members.length })}</Text>
                </View>
              </View>
              <Action
                label={showMembers ? t("멤버 닫기") : t("멤버 ›")}
                selected={showMembers}
                onPress={() => setShowMembers(!showMembers)}
              />
            </View>
            {showMembers && <GroupMembers detail={detail} saving={saving} onSubmit={submit} />}
            <SectionTabs
              labels={{ polls: t("투표"), recommendation: t("추천"), watched: t("함께 봄"), lists: t("리스트") }}
              notification={detail.polls.some(needsMyVote) ? { tab: "polls", label: t("아직 안 한 투표 있음") } : undefined}
              selected={section}
              onSelect={next => {
                if (next !== "polls") setPollId(undefined);
                setSection(next);
              }}
            />
            {section === "polls"
              ? <GroupPolls detail={detail} saving={saving} onSubmit={submit} pollId={pollId} onOpen={setPollId} />
              : <GroupShares key={section} detail={detail} saving={saving} onSubmit={submit} category={section} />}
          </>
        )}
      </Resource>
      <View style={styles.wrap}>
        <Action label={t("새로고침")} disabled={saving} onPress={refresh} />
        <ReportAction label={t("그룹 신고")} quiet />
      </View>
    </Page>
  );
}
