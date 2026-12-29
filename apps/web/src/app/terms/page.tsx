import { getServerI18n } from "@/lib/i18n-server";
import { getTermsDocument } from "@moviemo/domain/policies";
import { PolicyDocument } from "@/components/policies/policy-document";
import { policyContact } from "@/components/policies/operator";

export async function generateMetadata() {
  const { t } = await getServerI18n();
  return {
    title: t("서비스 이용약관"),
    description: t("무비모 회원가입, 영화 기록과 공개 범위, 그룹 이용, 탈퇴에 관한 약속입니다."),
    alternates: { canonical: "/terms" },
    robots: { index: false, follow: true },
  };
}

export default async function TermsPage() {
  const { locale, t } = await getServerI18n();
  return <PolicyDocument {...getTermsDocument(t(policyContact), locale)} />;
}
