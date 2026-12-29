"use client";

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
  const price = provider.priceKrw !== undefined ? `${formatKoreanInteger(provider.priceKrw)}원` : null;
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
      title={provider.url ? accessibleName : `${accessibleName} 시청처 확인`}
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
  return (
    <section className={styles.availability} aria-hidden="true">
      <div className={styles.titleRow}>
        <h2>국내 OTT 시청처</h2>
        <span className={styles.refresh} />
      </div>
      <p className={styles.pendingLine} />
    </section>
  );
}

export function MovieWatchAvailability({ movieId, title }: { movieId: string; title: string }) {
  const { availability, isLoading, recheck } = useMovieWatchAvailability(movieId);
  const offerGroups = availability ? [
    { label: "구독", providers: availability.subscriptions },
    { label: "대여", providers: availability.rentals },
    { label: "구매", providers: availability.purchases },
    { label: "무료", providers: availability.free },
    { label: "광고형", providers: availability.withAds },
  ] : [];
  const hasOffers = offerGroups.some(({ providers }) => providers.length > 0);
  const hasYouTubeOffer = [...(availability?.rentals ?? []), ...(availability?.purchases ?? [])]
    .some((provider) => provider.id === 192 || /youtube|유튜브/i.test(provider.name));
  const youtubeSearch = new URLSearchParams({ search_query: title, gl: "KR", hl: "ko" });

  return (
    <section className={styles.availability} aria-label="국내 OTT 시청처">
      <div className={styles.titleRow}>
        <h2>국내 OTT 시청처</h2>
        <div className={styles.titleActions}>
          {!isLoading && !hasYouTubeOffer && (
            <a
              className={styles.searchLink}
              href={`https://www.youtube.com/results?${youtubeSearch}`}
              target="_blank"
              rel="noreferrer"
              aria-label="YouTube 영화 검색"
            >
              <Search size={14} aria-hidden="true" />
              YouTube 검색
            </a>
          )}
          <button
            aria-label="시청처 다시 확인"
            title="시청처 다시 확인"
            className={styles.refresh}
            type="button"
            onClick={recheck}
            disabled={isLoading}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      {isLoading && <p><LoadingIndicator size="small" label="시청처를 확인하고 있어요." /></p>}
      {!isLoading && !availability && (
        <p role="status">시청처를 확인할 수 없어요. 잠시 후 다시 확인해 주세요.</p>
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
      ) : <p>확인된 국내 시청처가 없어요.</p>)}
    </section>
  );
}
