import { getServerI18n } from "@/lib/i18n-server";
import { workspaceFontUrl } from "@/lib/workspace-font";
import { LoginPage } from "@/components/auth/login-page";
export async function generateMetadata() {
  const { t } = await getServerI18n();
  return { title: t("로그인"), robots: { index: false, follow: true } };
}

export default function Page() {
  return <>
    <link rel="preload" href={workspaceFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
    <LoginPage />
  </>;
}
