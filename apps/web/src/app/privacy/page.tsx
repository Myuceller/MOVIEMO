import { getPrivacyDocument } from "@moviemo/domain/policies";
import { PolicyDocument } from "@/components/policies/policy-document";
import { policyContact } from "@/components/policies/operator";

export const metadata = {
  title: "개인정보 처리방침",
  description: "무비모의 회원 정보와 영화 기록 처리, 공개 범위, 보유기간 및 개인정보 권리 행사 방법입니다.",
  alternates: { canonical: "/privacy" },
  robots: { index: false, follow: true },
};

export default function PrivacyPage() {
  return <PolicyDocument {...getPrivacyDocument(policyContact)} />;
}
