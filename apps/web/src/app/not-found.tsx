import Link from "next/link";
import { HomeLogo } from "@/components/layout/home-logo";

export default function NotFound() {
  return (
    <main id="main" className="container" style={{ paddingBlock: "clamp(24px, 8vh, 96px)", textAlign: "center", wordBreak: "keep-all" }}>
      <HomeLogo />
      <p>404</p>
      <h1>아직 기록되지 않은 장면이에요.</h1>
      <p>요청한 페이지를 찾을 수 없습니다.</p>
      <Link href="/films" prefetch={false} style={{ textDecoration: "underline", textUnderlineOffset: 4 }}>
        영화 둘러보기
      </Link>
    </main>
  );
}
