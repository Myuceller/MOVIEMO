import { getServerI18n } from "@/lib/i18n-server";
import { getPrivacyDocument } from "@moviemo/domain/policies";
import { PolicyDocument } from "@/components/policies/policy-document";
import { policyContact } from "@/components/policies/operator";

export async function generateMetadata() {
  const { t } = await getServerI18n();
  return {
    title: t("개인정보 처리방침"),
    description: t("무비모의 회원 정보와 영화 기록 처리, 공개 범위, 보유기간 및 개인정보 권리 행사 방법입니다."),
    alternates: { canonical: "/privacy" },
    robots: { index: false, follow: true },
  };
}

export default async function PrivacyPage() {
  const { locale, t } = await getServerI18n();
  return <PolicyDocument {...getPrivacyDocument(t(policyContact), locale)} />;
}
