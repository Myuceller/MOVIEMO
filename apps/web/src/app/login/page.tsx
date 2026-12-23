import { workspaceFontUrl } from "@/lib/workspace-font";
import { LoginPage } from "@/components/auth/login-page";
export const metadata = { title: "로그인", robots: { index: false, follow: true } };
export default function Page() {
  return <>
    <link rel="preload" href={workspaceFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
    <LoginPage />
  </>;
}
