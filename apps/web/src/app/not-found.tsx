import { getServerI18n } from "@/lib/i18n-server";
import { RecoveryHomeLogo } from "@/components/layout/home-logo-mark";

export default async function NotFound() {
  const { t } = await getServerI18n();
  return (
    <main id="main" className="container" style={{ paddingBlock: "clamp(24px, 8vh, 96px)", textAlign: "center", wordBreak: "keep-all" }}>
      <RecoveryHomeLogo />
      <p>404</p>
      <h1>{t("아직 기록되지 않은 장면이에요.")}</h1>
      <p>{t("요청한 페이지를 찾을 수 없습니다.")}</p>
      <a href="/films" style={{ textDecoration: "underline", textUnderlineOffset: 4 }}>
        {t("영화 둘러보기")}
      </a>
    </main>
  );
}
