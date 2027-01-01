import { getServerI18n } from "@/lib/i18n-server";
import type { Metadata } from "next";
import { landingFontUrl } from "@/lib/landing-font";
import { ScenePreview } from "@/components/public/scene-preview";
import Link from "next/link";
import { LegacyEntry } from "@/components/public/legacy-entry";
import { MovieLinks } from "@/components/public/movie-links";
import { PublicLayout } from "@/components/public/public-layout";
import { brandMetadata, homeDescription, homeTitle, serializeJsonLd } from "@/lib/public-metadata";
import { siteUrl } from "@/lib/site-url";
import styles from "@/components/public/public.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getServerI18n();
  return {
    title: { absolute: t(homeTitle) },
    description: t(homeDescription),
    alternates: { canonical: `${siteUrl}/` },
    verification: {
      other: {
        "naver-site-verification": "f09bb55c6cf27ed8152e45f3dc7c69a863544178",
      },
    },
    ...brandMetadata(locale, "/"),
  };
}

export default async function HomePage() {
  const { locale, t } = await getServerI18n();
  const [opening, highlight, closing] = t("영화가 끝나도,\n장면은\n남으니까.").split("\n");
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: t("무비모"),
    alternateName: locale === "ko" ? "Moviemo" : "무비모",
    description: t(homeDescription),
    url: `${siteUrl}/`,
    inLanguage: locale === "en" ? "en-US" : "ko-KR",
  };

  return <PublicLayout>
    <link rel="preload" href={landingFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
    <LegacyEntry />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(website) }} />
    <main id="main" className={styles.landing}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}><p className={styles.eyebrow}>{t("A LIFE IN SCENES / 나만의 영화 기록")}</p>
          <h1>{opening}<br /><em>{highlight}</em><br />{closing}</h1>
          <p className={styles.lead}>{t("좋아한 영화, 잊고 싶지 않은 감상.")}<br />{t("별점 하나부터 시작하는 나만의 영화 아카이브.")}</p>
          <div className={styles.actions}>
            <Link className={styles.primary} prefetch={false} href="/app">
              {t("영화 둘러보기")} <span aria-hidden="true">↗</span>
            </Link>
            <Link className={styles.secondary} prefetch={false} href="/login">{t("로그인하기")}</Link>
          </div>
        </div>
        <ScenePreview />
      </section>
      <section className={styles.features} aria-labelledby="features-title"><p className={styles.eyebrow}>NOT JUST WATCHED. REMEMBERED.</p><h2 id="features-title">{t("본 영화가,\n나를 보여주는 취향으로.")}</h2>
        <div className={styles.featureGrid}>
          <article><span>01 / RECORD</span><h3>{t("0.1점에 담긴 마음")}</h3><p>{t("별점과 감상, 관람일을 함께 남기세요. OST·미장센·스토리·연출을 따로 평가하면 좋아한 이유까지 기억할 수 있어요.")}</p><Link prefetch={false} href="/app">{t("기록할 영화 찾기 ↗")}</Link></article>
          <article><span>02 / DIARY</span><h3>{t("포스터로 채우는 달력")}</h3><p>{t("어느 날 어떤 영화를 봤는지, 한눈에 돌아보세요. 다시 본 영화도 그날의 감상과 함께 모아둘 수 있어요.")}</p><Link prefetch={false} href="/app#diary">{t("관람일지 둘러보기 ↗")}</Link></article>
          <article><span>03 / COLLECTION</span><h3>{t("나만의 순서로 모으기")}</h3><p>{t("별점순, 관람순, 나만의 티어로 정리하세요. 좋아하는 영화를 한 장의 포스터로 만드는 프린트룸도 있어요.")}</p><Link prefetch={false} href="/app#collection">{t("컬렉션 둘러보기 ↗")}</Link></article>
        </div>
      </section>
      <section className={styles.invite}><p className={styles.eyebrow}>FIND YOUR NEXT SCENE</p><h2>{t("다음 장면은,\n어떤 영화인가요?")}</h2><p>{t("다음에 볼 영화를 찾아보세요.")}</p><Link className={styles.primary} prefetch={false} href="/app">{t("영화 둘러보기 ↗")}</Link></section>
      <section className={styles.faq} aria-labelledby="faq-title"><h2 id="faq-title">{t("시작하기 전에")}</h2>
        <details><summary>{t("로그인 없이 어디까지 볼 수 있나요?")}</summary><p>{t("영화를 검색하고 상세 정보를 볼 수 있어요. 관람일지와 컬렉션 화면도 둘러볼 수 있습니다. 별점·감상 작성과 저장은 로그인이 필요해요.")}</p></details>
        <details><summary>{t("내 기록이 모두 공개되나요?")}</summary><p>{t("기록의 공개 범위는 프로필 설정에서 선택합니다.")}</p></details>
        <details><summary>{t("영화를 다시 봤을 때도 기록할 수 있나요?")}</summary><p>{t("재관람 기록을 추가해 날짜마다 달라진 별점과 감상을 남길 수 있어요. 나의 컬렉션에서 지난 기록을 함께 확인하세요.")}</p></details>
      </section>
      <MovieLinks
        heading={t("추천 영화")}
        movies={[
          { id: "157336", title: t("인터스텔라") },
          { id: "120467", title: t("그랜드 부다페스트 호텔") },
          { id: "496243", title: t("기생충") },
        ]}
      />
    </main>
  </PublicLayout>;
}
