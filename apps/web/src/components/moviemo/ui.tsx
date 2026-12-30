"use client";

import { useI18n } from "@moviemo/i18n/client";
import { createPortal } from "react-dom";
import { createContext, useContext, useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import styles from "./moviemo.module.css";

export function Empty({ title, children, headingLevel = 3 }: { title: string; children?: ReactNode; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return <div className={styles.empty}><span aria-hidden="true">＋</span><Heading className={styles.emptyTitle}>{title}</Heading>{children && <p>{children}</p>}</div>;
}
const FooterTarget = createContext<HTMLDivElement | null>(null);

export function ModalFooter({ children }: { children: ReactNode }) {
  const target = useContext(FooterTarget);
  return target ? createPortal(children, target) : null;
}

type DialogHistoryKey = "moviemoMovie" | "moviemoLogin" | "moviemoCompetition";

export function clearMovieLinkFromWorkspace() {
  const workspaceUrl = new URL(window.location.href);
  if (!workspaceUrl.searchParams.has("movie")) return;
  workspaceUrl.searchParams.delete("movie");
  workspaceUrl.searchParams.delete("action");
  history.replaceState(history.state, "", workspaceUrl);
}

// A login prompt can sit on top of a movie, which can itself sit on a shared group list.
function useDialogHistory(key: DialogHistoryKey | undefined, value: string | true, close: () => boolean, restore: () => void) {
  const closeFromBack = useEffectEvent(close);
  const restoreFromForward = useEffectEvent(restore);
  useEffect(() => {
    if (!key) return;
    const { history, location } = window;
    const hash = location.hash;
    const path = location.pathname;
    const dialogUrl = location.href;
    const pushDialog = () => history.pushState({ ...history.state, [key]: value, moviemoDialog: key }, "", dialogUrl);
    if (history.state?.[key] !== value) {
      // Keep the movie URL on the dialog for sign-in and leave a clean page behind it.
      if (key === "moviemoMovie") clearMovieLinkFromWorkspace();
      pushDialog();
    }

    const onPopState = (event: PopStateEvent) => {
      if (location.pathname !== path || location.hash !== hash) return;
      if (event.state?.[key] === value) {
        restoreFromForward();
        return;
      }
      // A draft or a save in progress can veto the same close action as Escape.
      if (!closeFromBack()) pushDialog();
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      // Rewatching replaces the dialog in the same render and keeps its history entry.
      queueMicrotask(() => {
        if (location.pathname !== path || location.hash !== hash || history.state?.[key] !== value) return;
        // 아래쪽 명단이 갱신되더라도 위에서 작성 중인 영화 기록의 방문 이력은 유지한다.
        if (history.state.moviemoDialog && history.state.moviemoDialog !== key) return;
        if (!document.querySelector(`dialog[data-history-key="${key}"]`)) history.back();
      });
    };
  }, [key, value]);
}

type ModalProps = {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  beforeClose?: () => boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  historyKey?: DialogHistoryKey;
  historyValue?: string;
  /** Scroll the body independently and reserve a slot for ModalFooter. */
  scrollRef?: RefObject<HTMLDivElement | null>;
};

export function Modal({ title, children, onClose, wide = false, beforeClose, initialFocusRef, historyKey, historyValue, scrollRef }: ModalProps) {
  const { t } = useI18n();
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [closing, setClosing] = useState(false);
  const finishClose = useEffectEvent(onClose);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    const initialFocus = initialFocusRef?.current ?? dialog.querySelector<HTMLElement>("[data-modal-title]");
    initialFocus?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      // React can detach the dialog before this cleanup. Only restore focus
      // when it has not already moved to another open dialog or control.
      if (trigger instanceof HTMLElement && trigger.isConnected && document.activeElement === document.body) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [initialFocusRef]);
  // 열리는 중에 닫으면 되돌아가는 시간이 짧아진다. 실제 전환이 끝날 때까지만 기다린다.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!closing || !dialog) return;
    let cancelled = false;
    const transitions = dialog.getAnimations();
    void Promise.allSettled(transitions.map(transition => transition.finished)).then(() => {
      if (!cancelled) finishClose();
    });
    return () => { cancelled = true; };
  }, [closing]);

  const close = useCallback(() => {
    if (closing) return true;
    if (beforeClose?.() === false) return false;
    setClosing(true);
    return true;
  }, [closing, beforeClose]);
  useDialogHistory(historyKey, historyValue ?? true, close, () => setClosing(false));
  const content = <>
    <div className={styles.grabber} aria-hidden="true" />
    <div className={styles.dialogHead}>
      <h2 id={titleId} className={styles.dialogTitle} tabIndex={-1} data-modal-title>{title}</h2>
      <button type="button" className={styles.iconButton} onClick={close} aria-label={t("닫기")}><X size={22} /></button>
    </div>
    {children}
  </>;
  return <dialog
    ref={ref}
    data-history-key={historyKey}
    className={`${styles.dialog} ${wide ? styles.wideDialog : ""}`}
    data-closing={closing || undefined}
    aria-labelledby={titleId}
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const { clientX, clientY } = event;
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) close();
    }}
  >
    {scrollRef ? (
      <FooterTarget.Provider value={footer}>
        <div className={styles.dialogScroll} ref={scrollRef}>{content}</div>
        <div className={styles.dialogFooter} ref={setFooter} />
      </FooterTarget.Provider>
    ) : content}
  </dialog>;
}
