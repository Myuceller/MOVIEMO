"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { Send } from "lucide-react";
import { accounts, type AccountId, type FilmComment } from "@/lib/scene-store";
import { Empty } from "./ui";
import styles from "./moviemo.module.css";

export function Avatar({ id, small = false }: { id: AccountId; small?: boolean }) {
  const { t } = useI18n();
  const account = accounts.find(a => a.id === id) ?? { name: t("나의 계정"), initial: t("나"), color: "#e8e8e8" };
  return <span className={`${styles.avatar} ${small ? styles.smallAvatar : ""}`} style={{ background: account.color }} aria-label={account.name}>{account.initial}<i /></span>;
}

export function Discussion({ comments, onSubmit }: { comments: FilmComment[]; onSubmit: (body: string, spoiler: boolean) => void }) {
  const { t } = useI18n();
  const [body, setBody] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [revealed, setRevealed] = useState<string[]>([]);
  return <div className={styles.discussion}>
    {comments.length === 0 && <Empty title={t("첫 이야기를 남겨주세요")}>{t("기억에 남은 장면부터 시작해도 좋아요.")}</Empty>}
    {comments.map(c => <article className={styles.comment} key={c.id}>
      <Avatar id={c.userId} small /><div><div className={styles.commentMeta}><strong>{c.userId}</strong><span>★ {c.score?.toFixed(1) ?? t("별점 미정")}</span><small>{t("작성 당시")}</small></div>
        {c.spoiler && !revealed.includes(c.id) ? <button className={styles.spoilerButton} onClick={() => setRevealed(v => [...v, c.id])}>{t("스포일러가 포함된 이야기 · 펼쳐보기")}</button> : <p>{c.body}</p>}</div>
    </article>)}
    <form onSubmit={e => { e.preventDefault(); if (!body.trim()) return; onSubmit(body.trim(), spoiler); setBody(""); setSpoiler(false); }} className={styles.commentForm}>
      <label className="sr-only" htmlFor="comment-body">{t("영화에 대한 이야기")}</label><textarea id="comment-body" placeholder={t("같은 영화, 다른 생각. 당신의 이야기는?")} value={body} maxLength={2000} onChange={e => setBody(e.target.value)} required />
      <div className={styles.between}><label className={styles.checkLabel}><input type="checkbox" checked={spoiler} onChange={e => setSpoiler(e.target.checked)} /> {t("스포일러 포함")}</label><button className={styles.blackButton} disabled={!body.trim()}><Send size={15} /> {t("이야기 남기기")}</button></div>
    </form>
  </div>;
}
