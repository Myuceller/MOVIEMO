import type { Metadata } from "next";
import { landingFontUrl } from "@/lib/landing-font";
import "./landing-font.css";
import { ScenePreview } from "@/components/public/scene-preview";
import Link from "next/link";
import { LegacyEntry } from "@/components/public/legacy-entry";
import { PublicLayout } from "@/components/public/public-layout";
import { siteUrl } from "@/lib/site-url";
import styles from "@/components/public/public.module.css";

export const metadata: Metadata = {
  title: "무비모 Moviemo — 영화 기록, 별점과 나만의 영화 다이어리",
  description: "좋아한 영화를 0.1점의 별점과 감상으로 기록하세요. 포스터 달력, 나만의 컬렉션과 테마별 취향까지. 영화와 공개 기록은 로그인 없이 둘러볼 수 있어요.",
  alternates: { canonical: "/" },
  openGraph: { siteName: "무비모", title: "무비모 — 영화가 끝나도, 장면은 남으니까.", description: "영화 기록, 포스터 달력과 나만의 취향 아카이브.", url: "/" },
};

export default function HomePage() {
  const website = { "@context": "https://schema.org", "@type": "WebSite", name: "무비모", alternateName: "Moviemo", url: siteUrl, inLanguage: "ko-KR" };
  return <PublicLayout><link rel="preload" href={landingFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" /><LegacyEntry /><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
    <main id="main" className={styles.landing}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}><p className={styles.eyebrow}>A LIFE IN SCENES / 나만의 영화 기록</p>
          <h1>영화가 끝나도,<br /><em>장면은</em><br />남으니까.</h1>
          <p className={styles.lead}>좋아한 영화, 잊고 싶지 않은 감상.<br />별점 하나부터 시작하는 나만의 영화 아카이브.</p>
          <div className={styles.actions}><Link className={styles.primary} prefetch={false} href="/app">로그인 없이 둘러보기 <span>↗</span></Link><Link className={styles.secondary} prefetch={false} href="/login">나의 기록 시작하기</Link></div>
          <p className={styles.note}>둘러보기는 자유롭게. 기록을 남길 때 로그인하세요.</p>
        </div>
        <ScenePreview />
      </section>
      <section className={styles.features} aria-labelledby="features-title"><p className={styles.eyebrow}>NOT JUST WATCHED. REMEMBERED.</p><h2 id="features-title">본 영화가,<br />나를 보여주는 취향으로.</h2>
        <div className={styles.featureGrid}>
          <article><span>01 / RECORD</span><h3>0.1점에 담긴 마음</h3><p>별점과 감상, 관람일을 함께 남기세요. OST·미장센·스토리·연출을 따로 평가하면 좋아한 이유까지 기억할 수 있어요.</p><Link href="/films">기록할 영화 찾기 ↗</Link></article>
          <article><span>02 / DIARY</span><h3>포스터로 채우는 달력</h3><p>어느 날 어떤 영화를 봤는지, 한눈에 돌아보세요. 다시 본 영화도 그날의 감상과 함께 모아둘 수 있어요.</p><Link prefetch={false} href="/app#diary">관람일지 둘러보기 ↗</Link></article>
          <article><span>03 / COLLECTION</span><h3>나만의 순서로 모으기</h3><p>별점순, 관람순, 나만의 티어로 정리하세요. 좋아하는 영화를 한 장의 포스터로 만드는 프린트룸도 있어요.</p><Link prefetch={false} href="/app#collection">컬렉션 둘러보기 ↗</Link></article>
        </div>
      </section>
      <section className={styles.invite}><p className={styles.eyebrow}>FIND YOUR NEXT SCENE</p><h2>다음 장면은,<br />어떤 영화인가요?</h2><p>영화를 검색하고, 다른 사람의 공개된 감상을 읽어보세요.</p><Link className={styles.primary} href="/films">영화 둘러보기 ↗</Link></section>
      <section className={styles.faq} aria-labelledby="faq-title"><h2 id="faq-title">시작하기 전에</h2>
        <details><summary>로그인 없이 어디까지 볼 수 있나요?</summary><p>영화 목록과 검색, 상세 정보, 공개된 영화 기록을 볼 수 있어요. 관람일지와 컬렉션 화면도 둘러볼 수 있습니다. 별점·감상 작성과 저장은 로그인이 필요해요.</p></details>
        <details><summary>내 기록이 모두 공개되나요?</summary><p>기록의 공개 범위는 프로필 설정에서 선택합니다. 비공개 또는 친구 공개 기록은 누구나 읽을 수 있는 공개 목록에 표시되지 않아요.</p></details>
        <details><summary>영화를 다시 봤을 때도 기록할 수 있나요?</summary><p>재관람 기록을 추가해 날짜마다 달라진 별점과 감상을 남길 수 있어요. 나의 컬렉션에서 지난 기록을 함께 확인하세요.</p></details>
      </section>
    </main>
  </PublicLayout>;
}
