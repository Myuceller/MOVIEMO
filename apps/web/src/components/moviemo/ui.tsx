"use client";

import { createPortal } from "react-dom";
import { createContext, useContext, useCallback, useEffect, useEffectEvent, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { Send, X } from "lucide-react";
import { accounts, type AccountId, type FilmComment } from "@/lib/scene-store";
import styles from "./moviemo.module.css";

export function Avatar({ id, small = false }: { id: AccountId; small?: boolean }) {
  const account = accounts.find(a => a.id === id) ?? { name: "나의 계정", initial: "나", color: "#e8e8e8" };
  return <span className={`${styles.avatar} ${small ? styles.smallAvatar : ""}`} style={{ background: account.color }} aria-label={account.name}>{account.initial}<i /></span>;
}
export function Empty({ title, children, headingLevel = 3 }: { title: string; children?: ReactNode; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return <div className={styles.empty}><span aria-hidden="true">＋</span><Heading className={styles.emptyTitle}>{title}</Heading>{children && <p>{children}</p>}</div>;
}
const FooterTarget = createContext<HTMLDivElement | null>(null);

export function ModalFooter({ children }: { children: ReactNode }) {
  const target = useContext(FooterTarget);
  return target ? createPortal(children, target) : null;
}

type DialogHistoryKey = "moviemoMovie" | "moviemoLogin";

export function clearMovieLinkFromWorkspace() {
  const workspaceUrl = new URL(window.location.href);
  if (!workspaceUrl.searchParams.has("movie")) return;
  workspaceUrl.searchParams.delete("movie");
  workspaceUrl.searchParams.delete("action");
  history.replaceState(history.state, "", workspaceUrl);
}

// A login prompt can sit on top of a movie, which can itself sit on a shared group list.
function useDialogHistory(key: DialogHistoryKey | undefined, close: () => boolean) {
  const closeFromBack = useEffectEvent(close);
  useEffect(() => {
    if (!key) return;
    const { history, location } = window;
    const hash = location.hash;
    const path = location.pathname;
    const dialogUrl = location.href;
    const pushDialog = () => history.pushState({ ...history.state, [key]: true }, "", dialogUrl);
    if (!history.state?.[key]) {
      // Keep the movie URL on the dialog for sign-in and leave a clean page behind it.
      if (key === "moviemoMovie") clearMovieLinkFromWorkspace();
      pushDialog();
    }

    const onPopState = (event: PopStateEvent) => {
      if (location.pathname !== path || location.hash !== hash || event.state?.[key]) return;
      // A draft or a save in progress can veto the same close action as Escape.
      if (!closeFromBack()) pushDialog();
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      // Rewatching replaces the dialog in the same render and keeps its history entry.
      queueMicrotask(() => {
        if (location.pathname !== path || location.hash !== hash || !history.state?.[key]) return;
        if (!document.querySelector(`dialog[data-history-key="${key}"]`)) history.back();
      });
    };
  }, [key]);
}

type ModalProps = {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  beforeClose?: () => boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  historyKey?: DialogHistoryKey;
  /** Scroll the body independently and reserve a slot for ModalFooter. */
  scrollRef?: RefObject<HTMLDivElement | null>;
};

export function Modal({ title, children, onClose, wide = false, beforeClose, initialFocusRef, historyKey, scrollRef }: ModalProps) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const timer = useRef<number | null>(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    const initialFocus = initialFocusRef?.current ?? dialog.querySelector<HTMLElement>("[data-modal-title]");
    initialFocus?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (timer.current !== null) window.clearTimeout(timer.current);
      // React can detach the dialog before this cleanup. Only restore focus
      // when it has not already moved to another open dialog or control.
      if (trigger instanceof HTMLElement && trigger.isConnected && document.activeElement === document.body) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [initialFocusRef]);
  // Play the slide-down before the parent unmounts the dialog.
  const close = useCallback(() => {
    if (timer.current !== null) return true;
    if (beforeClose?.() === false) return false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setClosing(true);
    timer.current = window.setTimeout(onClose, still ? 0 : 220);
    return true;
  }, [onClose, beforeClose]);
  useDialogHistory(historyKey, close);
  const content = <>
    <div className={styles.grabber} aria-hidden="true" />
    <div className={styles.dialogHead}>
      <h2 id={titleId} className={styles.dialogTitle} tabIndex={-1} data-modal-title>{title}</h2>
      <button type="button" className={styles.iconButton} onClick={close} aria-label="닫기"><X size={22} /></button>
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
export function Discussion({ comments, onSubmit }: { comments: FilmComment[]; onSubmit: (body: string, spoiler: boolean) => void }) {
  const [body, setBody] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [revealed, setRevealed] = useState<string[]>([]);
  return <div className={styles.discussion}>
    {comments.length === 0 && <Empty title="첫 이야기를 남겨주세요">기억에 남은 장면부터 시작해도 좋아요.</Empty>}
    {comments.map(c => <article className={styles.comment} key={c.id}>
      <Avatar id={c.userId} small /><div><div className={styles.commentMeta}><strong>{c.userId}</strong><span>★ {c.score?.toFixed(1) ?? "별점 미정"}</span><small>작성 당시</small></div>
        {c.spoiler && !revealed.includes(c.id) ? <button className={styles.spoilerButton} onClick={() => setRevealed(v => [...v, c.id])}>스포일러가 포함된 이야기 · 펼쳐보기</button> : <p>{c.body}</p>}</div>
    </article>)}
    <form onSubmit={e => { e.preventDefault(); if (!body.trim()) return; onSubmit(body.trim(), spoiler); setBody(""); setSpoiler(false); }} className={styles.commentForm}>
      <label className="sr-only" htmlFor="comment-body">영화에 대한 이야기</label><textarea id="comment-body" placeholder="같은 영화, 다른 생각. 당신의 이야기는?" value={body} maxLength={2000} onChange={e => setBody(e.target.value)} required />
      <div className={styles.between}><label className={styles.checkLabel}><input type="checkbox" checked={spoiler} onChange={e => setSpoiler(e.target.checked)} /> 스포일러 포함</label><button className={styles.blackButton} disabled={!body.trim()}><Send size={15} /> 이야기 남기기</button></div>
    </form>
  </div>;
}
