"use client";

import { formatReleaseDate } from "@moviemo/i18n/region";
import { RegionPicker } from "@/components/appearance/region-picker";
import { useI18n } from "@moviemo/i18n/client";
import { RefreshCw, Search } from "lucide-react";
import Image from "next/image";
import { useMovieWatchAvailability } from "@/hooks/use-watch-availability";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { formatKoreanInteger } from "@/lib/korean-format";
import { WATCHMODE_ATTRIBUTION_URL, type WatchProvider } from "@/types/watch-providers";
import styles from "./watch-providers.module.css";

function ProviderOffer({ provider, sourceUrl }: {
  provider: WatchProvider;
  sourceUrl: string | null;
}) {
  const { t } = useI18n();
  const price = provider.priceKrw !== undefined ? t("{price}원", { price: formatKoreanInteger(provider.priceKrw) }) : null;
  const accessibleName = price ? `${provider.name} ${price}` : provider.name;
  const offerUrl = provider.url ?? sourceUrl;
  const badge = (
    <>
      <span className={styles.providerLogo} aria-hidden="true">
        {provider.logoUrl
          ? <Image src={provider.logoUrl} width={34} height={34} alt="" />
          : <span className={styles.providerInitials}>{provider.name.slice(0, 2)}</span>}
      </span>
      {price && <span className={styles.price}>{price}</span>}
    </>
  );

  return offerUrl ? (
    <a
      className={styles.provider}
      href={offerUrl}
      target="_blank"
      rel="noreferrer"
      title={provider.url ? accessibleName : t("{accessibleName} 시청처 확인", { accessibleName })}
      aria-label={accessibleName}
    >
      {badge}
    </a>
  ) : (
    <span className={styles.provider} title={provider.name}>
      <span className={styles.visuallyHidden}>{provider.name}</span>
      {badge}
    </span>
  );
}

function ProviderRow({ label, providers, sourceUrl }: {
  label: string;
  providers: WatchProvider[];
  sourceUrl: string | null;
}) {
  if (providers.length === 0) {
    return null;
  }
  return (
    <div className={styles.offer}>
      <dt>{label}</dt>
      <dd>
        {providers.map((provider) => <ProviderOffer key={provider.id} provider={provider} sourceUrl={sourceUrl} />)}
      </dd>
    </div>
  );
}

export function WatchAvailabilitySkeleton() {
  const { t } = useI18n();
  return (
    <section className={styles.availability} aria-hidden="true">
      <div className={styles.titleRow}>
        <h2>{t("OTT 시청처")}</h2>
        <span className={styles.refresh} />
      </div>
      <p className={styles.pendingLine} />
    </section>
  );
}

export function MovieWatchAvailability({ movieId, title }: { movieId: string; title: string }) {
  const { locale, region, t } = useI18n();
  const { availability, isLoading, recheck } = useMovieWatchAvailability(movieId);
  const offerGroups = availability ? [
    { label: t("구독"), providers: availability.subscriptions },
    { label: t("대여"), providers: availability.rentals },
    { label: t("구매"), providers: availability.purchases },
    { label: t("무료"), providers: availability.free },
    { label: t("광고형"), providers: availability.withAds },
  ] : [];
  const hasOffers = offerGroups.some(({ providers }) => providers.length > 0);
  const hasYouTubeOffer = [...(availability?.rentals ?? []), ...(availability?.purchases ?? [])]
    .some((provider) => provider.id === 192 || /youtube|유튜브/i.test(provider.name));
  const youtubeSearch = new URLSearchParams({ search_query: title, gl: region, hl: locale });
  const releaseDate = availability?.theatricalReleaseDate;

  return (
    <section className={styles.availability} aria-label={t("OTT 시청처")}>
      <div className={styles.titleRow}>
        <h2>{t("OTT 시청처")}</h2>
        <div className={styles.titleActions}>
          {!isLoading && !hasYouTubeOffer && (
            <a
              className={styles.searchLink}
              href={`https://www.youtube.com/results?${youtubeSearch}`}
              target="_blank"
              rel="noreferrer"
              aria-label={t("YouTube 영화 검색")}
            >
              <Search size={14} aria-hidden="true" />
              {t("YouTube 검색")}
            </a>
          )}
          <button
            aria-label={t("시청처 다시 확인")}
            title={t("시청처 다시 확인")}
            className={styles.refresh}
            type="button"
            onClick={recheck}
            disabled={isLoading}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className={styles.regionRow}>
        <RegionPicker />
        {releaseDate !== undefined && (
          <span>
            {releaseDate ? t("극장 개봉일 · {date}", { date: formatReleaseDate(releaseDate, locale) }) : t("극장 개봉일 정보 없음")}
          </span>
        )}
      </div>
      {isLoading && <p><LoadingIndicator size="small" label={t("시청처를 확인하고 있어요.")} /></p>}
      {!isLoading && !availability && (
        <p role="status">{t("시청처를 확인할 수 없어요. 잠시 후 다시 확인해 주세요.")}</p>
      )}
      {availability && (hasOffers ? (
        <>
          <dl className={styles.offers}>
            {offerGroups.map(({ label, providers }) => (
              <ProviderRow
                key={label}
                label={label}
                providers={providers}
                sourceUrl={availability.sourceUrl}
              />
            ))}
          </dl>
          <div className={styles.attributions}>
            {availability.justWatchUrl && (
              <a className={styles.attribution} href={availability.justWatchUrl} target="_blank" rel="noreferrer">
                <Image src="/images/justwatch.svg" width={61} height={10} alt="JustWatch" unoptimized />
              </a>
            )}
            {availability.usesWatchmode && (
              <a className={styles.attribution} href={WATCHMODE_ATTRIBUTION_URL} target="_blank" rel="noreferrer">
                Watchmode
              </a>
            )}
          </div>
        </>
      ) : <p>{t("이 지역에서 확인된 시청처가 없어요.")}</p>)}
    </section>
  );
}
