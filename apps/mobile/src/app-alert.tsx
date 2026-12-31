import { getClientLocale } from "@moviemo/i18n/client";
import { getTranslator } from "@moviemo/i18n";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Animated, Modal, ScrollView, StyleSheet, View, type AlertButton, type AlertOptions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createThemedStyles } from "./appearance";
import { FeedbackButton } from "./press-feedback";
import { useSheetDrag } from "./sheet-drag";
import { Text } from "./typography";

// summary는 지우거나 바꾸는 대상을 문구와 따로 카드에 보여줄 때 쓴다.
type AppAlertOptions = AlertOptions & { summary?: { title: string; detail: string } };

interface AlertRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AppAlertOptions;
}

let requests: AlertRequest[] = [];
let hosts: number[] = [];
let nextId = 0;
let version = 0;
const listeners = new Set<() => void>();

function publish() {
  version += 1;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 시스템 Alert.alert와 같은 인자를 받아 앱 디자인의 확인 창을 띄운다. */
export function showAlert(title: string, message?: string, buttons?: AlertButton[], options?: AppAlertOptions) {
  const fallback = [{ text: getTranslator(getClientLocale())("확인") }];
  requests = [...requests, { id: ++nextId, title, message, buttons: buttons?.length ? buttons : fallback, options }];
  publish();
}

function closeAlert(id: number) {
  requests = requests.filter(request => request.id !== id);
  publish();
}

/**
 * 확인 창이 그려지는 자리. 앱 루트와 모든 Modal 안에 하나씩 둔다.
 * iOS는 이미 열린 Modal 위에 루트의 Modal을 띄우지 못하므로 가장 위에 열린 자리가 창을 그린다.
 */
export function AlertHost({ root = false }: { root?: boolean }) {
  const [id] = useState(() => ++nextId);
  useSyncExternalStore(subscribe, () => version);
  useEffect(() => {
    hosts = root ? [id, ...hosts] : [...hosts, id];
    publish();
    return () => {
      hosts = hosts.filter(host => host !== id);
      publish();
    };
  }, [id, root]);

  const request = requests[0];
  if (!request || hosts[hosts.length - 1] !== id) return null;
  return <AlertSheet key={request.id} request={request} />;
}

function AlertSheet({ request }: { request: AlertRequest }) {
  const styles = useStyles();
  const { title, message, buttons, options } = request;
  // 시스템 창처럼 마지막 선택지가 주 동작이다. 두 개면 취소를 왼쪽에 나란히, 셋 이상이면 취소를 맨 아래에 둔다.
  const actions = buttons.filter(button => button.style !== "cancel").reverse();
  const cancels = buttons.filter(button => button.style === "cancel");

  function press(button: AlertButton) {
    closeAlert(request.id);
    button.onPress?.();
  }

  function dismiss() {
    const cancel = cancels[0];
    if (cancel) return press(cancel);
    if (!options?.cancelable) return;
    closeAlert(request.id);
    options.onDismiss?.();
  }

  // 선택지가 하나뿐인 알림은 끌어 내리면 확인한 것으로 본다.
  const isNotice = buttons.length === 1;
  const drag = useSheetDrag({
    onDismiss: () => isNotice ? press(buttons[0]) : dismiss(),
    canSlide: isNotice || cancels.length > 0 || Boolean(options?.cancelable),
  });

  const sideBySide = buttons.length === 2;
  const main = actions[0];
  const ordered = sideBySide ? [...actions, ...cancels].reverse() : [...actions, ...cancels];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.sheet, drag.style]} accessibilityViewIsModal>
        <SafeAreaView edges={["bottom"]} style={styles.content}>
          <View {...drag.handlers} style={styles.handle}>
            <View style={styles.grabber} />
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.copy}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            {options?.summary && (
              <View style={styles.summary}>
                <Text style={styles.summaryTitle}>{options.summary.title}</Text>
                <Text style={styles.summaryDetail}>{options.summary.detail}</Text>
              </View>
            )}
            {!!message && <Text style={styles.message}>{message}</Text>}
          </ScrollView>
          <View style={[styles.buttons, sideBySide && styles.row]}>
            {ordered.map((button, index) => {
              const primary = button === main && button.style !== "cancel";
              const destructive = button.style === "destructive";
              return (
                <FeedbackButton key={index + (button.text ?? "")} accessibilityRole="button" onPress={() => press(button)}
                  style={[styles.button, sideBySide && styles.half, primary && styles.primary, primary && destructive && styles.danger]}>
                  <Text style={[styles.label, primary && styles.primaryLabel, !primary && destructive && styles.dangerLabel]}>
                    {button.text}
                  </Text>
                </FeedbackButton>
              );
            })}
          </View>
        </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(17,17,17,0.47)" },
  sheet: { maxHeight: "88%", backgroundColor: colors.card, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  content: { flexShrink: 1, paddingHorizontal: 20, paddingBottom: 20 },
  handle: { paddingTop: 14, paddingBottom: 20 },
  grabber: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border },
  scroll: { flexGrow: 0 },
  copy: { gap: 10, paddingBottom: 22 },
  title: { color: colors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.8, lineHeight: 31 },
  message: { color: colors.muted, fontSize: 16, lineHeight: 25 },
  summary: { gap: 4, paddingHorizontal: 18, paddingVertical: 16, borderRadius: 16, backgroundColor: colors.subtle },
  summaryTitle: { color: colors.text, fontSize: 17, fontWeight: "700" },
  summaryDetail: { color: colors.muted, fontSize: 15 },
  buttons: { gap: 10 },
  row: { flexDirection: "row" },
  half: { flex: 1, paddingHorizontal: 12 },
  button: { minHeight: 56, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 28, borderWidth: 1.5,
    borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  primary: { borderColor: colors.action, backgroundColor: colors.action },
  danger: { borderColor: colors.accent, backgroundColor: colors.accent },
  label: { color: colors.text, fontSize: 17, fontWeight: "700", textAlign: "center" },
  primaryLabel: { color: colors.onAction },
  dangerLabel: { color: colors.accentText },
}));
