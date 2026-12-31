import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState } from "react";
import { type LayoutChangeEvent, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { getPrivacyDocument, getTermsDocument } from "@moviemo/domain/policies";
import { buildSupportMailto, supportTopics } from "@moviemo/domain/support";
import { createThemedStyles } from "../appearance";
import { serverOrigin } from "../server-origin";
import { AlertHost, showAlert } from "../app-alert";

export type DocumentName = "terms" | "privacy" | "support";
type Page = { name: DocumentName; section?: string };
type Contact = { contactEmail?: string; policyContact: string };

type ReaderProps = {
  document: DocumentName;
  initialSection?: string;
  onClose: () => void;
  onWithdraw?: () => void;
};

function useContact() {
  const { t } = useI18n();
  const [contact, setContact] = useState<Contact>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let active = true;
    async function loadContact() {
      try {
        const response = await fetch(serverOrigin + "/api/public/policy-contact", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data: Contact = await response.json();
        if (typeof data.policyContact !== "string") throw new Error();
        if (active) setContact(data);
      } catch {
        if (active) setContact({ policyContact: t("문의처를 불러오지 못했어요.") });
      } finally {
        clearTimeout(timer);
      }
    }
    void loadContact();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, t]);
  return { contact, retry: () => { setContact(undefined); setAttempt(attempt + 1); } };
}

export function PolicyReader({ document, initialSection, onClose, onWithdraw }: ReaderProps) {
  const { locale, t } = useI18n();
  const styles = useStyles();
  const { contact, retry } = useContact();
  const [history, setHistory] = useState<Page[]>([{ name: document, section: initialSection }]);
  const current = history[history.length - 1];
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const operator = contact?.policyContact ? t(contact.policyContact) : t("문의처를 확인하고 있어요.");
  const policy = current.name === "terms" ? getTermsDocument(operator, locale)
    : current.name === "privacy" ? getPrivacyDocument(operator, locale) : null;

  function back() {
    if (history.length === 1) onClose();
    else setHistory(history.slice(0, -1));
  }

  function follow(href: string) {
    const [path, section] = href.split("#");
    const name = path.slice(1);
    if (name === "terms" || name === "privacy" || name === "support") {
      setHistory([...history, { name, section }]);
    } else if (path === "/account/delete") {
      if (onWithdraw) onWithdraw();
      else showAlert(t("회원 탈퇴"), t("계정 연결 후 설정에서 회원 탈퇴를 선택하세요. 계정에 접근하기 어렵다면 문의·신고에서 계정 문의를 이용해 주세요."));
    } else if (href.startsWith("https://") || href.startsWith("mailto:")) {
      Linking.openURL(href).catch(() => showAlert(t("링크를 열 수 없어요"), operator));
    }
  }

  function link(label: string, href: string) {
    return (
      <Pressable accessibilityRole="link" key={href} onPress={() => follow(href)} style={styles.link}>
        <Text style={styles.action}>{label} ↗</Text>
      </Pressable>
    );
  }

  function jumpToSection(id: string) {
    if (id !== current.section) return;
    return ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      scroll.current?.scrollTo({ y: layout.y, animated: false });
    };
  }

  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <SafeAreaView style={styles.page}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.heading}>{policy?.title ?? t("문의·신고")}</Text>
          <Pressable accessibilityRole="button" hitSlop={12} onPress={back}>
            <Text style={styles.action}>{history.length > 1 ? t("이전") : t("닫기")}</Text>
          </Pressable>
        </View>
        <ScrollView key={history.length} ref={scroll} contentContainerStyle={styles.content}>
          {policy ? (
            <>
              <Text style={styles.muted}>{policy.documentDate}</Text>
              <Text style={styles.body}>{policy.summary}</Text>
              {policy.sections.map((section, index) => (
                <View key={section.id} style={styles.section} onLayout={jumpToSection(section.id)}>
                  <Text style={styles.title}>{index + 1}. {section.title}</Text>
                  {section.paragraphs.map(text => <Text selectable key={text} style={styles.body}>{text}</Text>)}
                  {section.links?.map(item => link(item.label, item.href))}
                </View>
              ))}
            </>
          ) : (
            <>
              <Text selectable style={styles.body}>{operator}</Text>
              <Text style={styles.muted}>{t("메일 앱에서 내용을 확인한 후 보내 주세요. 비밀번호와 인증번호는 적지 마세요.")}</Text>
              {supportTopics.map(topic => (
                <View key={topic.id} style={styles.section} onLayout={jumpToSection(topic.id)}>
                  <Text style={styles.title}>{t(topic.title)}</Text>
                  {topic.id === "reports" && (
                    <Text style={styles.body}>{t("회원은 프로필과 감상 기록, 그룹 공유 글에서 직접 신고할 수 있어요. 계정 설정에서 신고 상태와 차단한 회원을 확인하세요.")}</Text>
                  )}
                  <Text style={styles.body}>{t(topic.description)}</Text>
                  {link(t(topic.link.label), topic.link.href)}
                  {contact?.contactEmail && link(t("{topic} 메일 작성", { topic: t(topic.action) }), buildSupportMailto(contact.contactEmail, {
                    ...topic,
                    action: t(topic.action),
                    prompts: topic.prompts.map(prompt => t(prompt)),
                  }))}
                </View>
              ))}
            </>
          )}
          {contact && !contact.contactEmail && (
            <>
              {serverOrigin && link(t("웹에서 문의처 확인하기"), serverOrigin + "/support")}
              <Pressable accessibilityRole="button" onPress={retry} style={styles.link}>
                <Text style={styles.action}>{t("문의처 다시 확인")}</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
      <AlertHost />
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20 },
  heading: { fontSize: 21, color: colors.text, fontWeight: "800" },
  content: { paddingHorizontal: 20, paddingBottom: 48, gap: 12 },
  section: { paddingTop: 20, gap: 8 },
  title: { fontSize: 18, fontWeight: "700", color: colors.text },
  body: { fontSize: 16, color: colors.secondary, lineHeight: 25 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  link: { justifyContent: "center", minHeight: 40 },
  action: { color: colors.accent, fontSize: 16, fontWeight: "700" },
}));
