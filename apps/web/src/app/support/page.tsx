import { getServerI18n } from "@/lib/i18n-server";
import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";
import { contactEmail } from "@/components/policies/operator";
import { PolicyMain } from "@/components/policies/policy-main";
import { PublicLayout } from "@/components/public/public-layout";
import { buildSupportMailto, supportTopics } from "./topics";
import styles from "./page.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerI18n();
  return {
    title: t("문의와 신고"),
    description: t("무비모 계정 문의, 개인정보 권리 행사, 신고와 이의신청 방법을 안내합니다."),
    alternates: { canonical: "/support" },
    robots: { index: false, follow: true },
  };
}

export default async function SupportPage() {
  const { t } = await getServerI18n();
  return (
    <PublicLayout>
      <PolicyMain className={styles.page}>
        <header className={styles.heading}>
          <h1>{t("문의와 신고")}</h1>
          {contactEmail ? (
            <>
              <p>{t("로그인 없이 무비모 운영자에게 이메일을 보낼 수 있어요.")}</p>
              <strong className={styles.address}>{contactEmail}</strong>
              <p>
                {t("항목별로 메일을 열고 내용을 작성한 뒤 직접 보내 주세요. 메일 앱이 열리지 않으면 위 주소를 복사해 주세요.")}
              </p>
            </>
          ) : (
            <p>{t("현재 문의 이메일을 확인하고 있어요. 잠시 후 다시 방문해 주세요.")}</p>
          )}
          <p className={styles.warning}>
            {t("비밀번호, 인증번호, 로그인 링크, 신분증이나 민감한 개인정보는 보내지 마세요.")}
          </p>
        </header>
        <div className={styles.topics}>
          {supportTopics.map(topic => (
            <section key={topic.id} aria-labelledby={topic.id}>
              <h2 id={topic.id} tabIndex={-1}>{t(topic.title)}</h2>
              {topic.id === "reports" && <p>
                {t("로그인한 회원은 프로필·감상 기록·그룹 공유 글에서 신고 사유를 선택해 접수할 수 있어요. 계정 설정에서 신고 상태와 차단한 회원을 확인하세요. 차단하거나 로그아웃해 대상이 보이지 않으면 이메일을 이용해 주세요.")}
              </p>}
              <p>{t(topic.description)}</p>
              <div className={styles.actions}>
                {contactEmail && (
                  <a className={styles.compose} href={buildSupportMailto(contactEmail, {
                    ...topic,
                    action: t(topic.action),
                    prompts: topic.prompts.map(prompt => t(prompt)),
                  })}>
                    <Mail size={16} aria-hidden="true" />
                    {t("{topic} 메일 작성", { topic: t(topic.action) })}
                  </a>
                )}
                <Link href={topic.link.href} prefetch={false}>{t(topic.link.label)}</Link>
              </div>
            </section>
          ))}
        </div>
      </PolicyMain>
    </PublicLayout>
  );
}
