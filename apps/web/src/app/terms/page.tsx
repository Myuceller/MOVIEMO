import { getTermsDocument } from "@moviemo/domain/policies";
import { PolicyDocument } from "@/components/policies/policy-document";
import { policyContact } from "@/components/policies/operator";

export const metadata = {
  title: "서비스 이용약관",
  description: "무비모 회원가입, 영화 기록과 공개 범위, 그룹 이용, 탈퇴에 관한 약속입니다.",
  alternates: { canonical: "/terms" },
  robots: { index: false, follow: true },
};

export default function TermsPage() {
  return <PolicyDocument {...getTermsDocument(policyContact)} />;
}
