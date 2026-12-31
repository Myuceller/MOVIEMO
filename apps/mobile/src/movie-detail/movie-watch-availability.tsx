import { RegionPicker } from "../region-picker";
import { formatReleaseDate } from "@moviemo/i18n/region";
import { getTranslator } from "@moviemo/i18n";
import { getClientLocale, useI18n } from "@moviemo/i18n/client";
import { createThemedStyles } from "../appearance";
import { useEffect, useState } from "react";
import {
  
  AppState,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../typography";
import { SkeletonBlock } from "../archive/components";
import {
  WATCHMODE_ATTRIBUTION_URL,
  type MovieWatchAvailability as RegionalAvailability,
  type WatchProvider,
} from "@moviemo/types";
import {
  fetchWatchAvailability,
  getHttpsUrl,
  getOfferGroups,
  hasYouTubeOffer,
} from "./watch-providers";
import { showAlert } from "../app-alert";

const won = new Intl.NumberFormat("ko-KR");

interface AvailabilityResult {
  key: string;
  availability: RegionalAvailability | null;
}

export function useWatchAvailability(baseUrl: string, movieId: string | undefined) {
  const [requestId, setRequestId] = useState(0);
  const [result, setResult] = useState<AvailabilityResult | null>(null);
  const { region } = useI18n();
  const key = JSON.stringify([baseUrl, movieId, region, requestId]);
  const current = result?.key === key ? result : null;

  useEffect(() => {
    if (!movieId) return;
    const controller = new AbortController();

    async function loadAvailability(id: string) {
      try {
        const availability = await fetchWatchAvailability(baseUrl, id, controller.signal, region);
        if (!controller.signal.aborted) {
          setResult({ key, availability });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({ key, availability: null });
        }
      }
    }

    void loadAvailability(movieId);
    return () => controller.abort();
  }, [baseUrl, movieId, region, key]);

  const expiresAt = current?.availability?.expiresAt;
  useEffect(() => {
    if (!expiresAt) {
      return;
    }
    const expiresAtMs = Date.parse(expiresAt);
    function refreshIfExpired() {
      if (Date.now() >= expiresAtMs) {
        setRequestId((activeId) => activeId === requestId ? activeId + 1 : activeId);
      }
    }

    // 앱이 백그라운드에 있는 동안 타이머가 멈춰도 복귀 시 만료된 편성을 갱신한다.
    const timer = setTimeout(refreshIfExpired, Math.max(0, expiresAtMs - Date.now()));
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        refreshIfExpired();
      }
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [expiresAt, requestId]);

  return {
    availability: current?.availability ?? null,
    isLoading: current === null,
    recheck: () => setRequestId((activeId) => activeId + 1),
  };
}

async function openExternalLink(url: string) {
  const t = getTranslator(getClientLocale());
  const safeUrl = getHttpsUrl(url);
  if (!safeUrl) {
    return;
  }
  try {
    await Linking.openURL(safeUrl);
  } catch {
    showAlert(t("링크를 열 수 없어요."), t("잠시 후 다시 시도해 주세요."));
  }
}

function ProviderOffer({ provider, sourceUrl }: { provider: WatchProvider; sourceUrl: string | null }) {
  const { t } = useI18n();
  const styles = useStyles();
  const [hasLogoError, setHasLogoError] = useState(false);
  const logoUrl = getHttpsUrl(provider.logoUrl);
  const offerUrl = getHttpsUrl(provider.url) ?? getHttpsUrl(sourceUrl);
  const price = provider.priceKrw === undefined ? null : t("{value}원", { value: won.format(provider.priceKrw) });
  const accessibleName = price ? `${provider.name} ${price}` : provider.name;
  const badge = (
    <>
      <View style={styles.logo}>
        {logoUrl && !hasLogoError ? (
          <Image
            source={{ uri: logoUrl }}
            style={styles.logoImage}
            resizeMode="contain"
            onError={() => setHasLogoError(true)}
          />
        ) : (
          <Text style={styles.initials}>{provider.name.slice(0, 2)}</Text>
        )}
      </View>
      {price && <Text style={styles.price}>{price}</Text>}
    </>
  );

  if (!offerUrl) {
    return (
      <View accessible accessibilityLabel={accessibleName} style={styles.offer}>
        {badge}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={accessibleName}
      onPress={() => openExternalLink(offerUrl)}
      style={({ pressed }) => [styles.offer, pressed && styles.pressed]}
    >
      {badge}
    </Pressable>
  );
}

function OfferList({ availability }: { availability: RegionalAvailability }) {
  const { t, locale } = useI18n();
  const styles = useStyles();
  const groups = getOfferGroups(availability);
  const justWatchUrl = getHttpsUrl(availability.justWatchUrl);
  if (groups.length === 0) {
    return <Text style={styles.message}>{t("이 지역에서 확인된 시청처가 없어요.")}</Text>;
  }
  return (
    <>
      <View style={styles.groups}>
        {groups.map(({ label, providers }) => (
          <View key={label} style={styles.row}>
            <Text style={[styles.groupLabel, locale === "en" && styles.englishLabel]}>{t(label)}</Text>
            <View style={styles.providers}>
              {providers.map((provider) => (
                <ProviderOffer
                  key={provider.id}
                  provider={provider}
                  sourceUrl={availability.sourceUrl}
                />
              ))}
            </View>
          </View>
        ))}
      </View>
      <View style={styles.attributions}>
        {justWatchUrl && (
          <Pressable
            accessibilityRole="link"
            onPress={() => openExternalLink(justWatchUrl)}
            style={styles.sourceLink}
          >
            <Text style={styles.justWatch}>JustWatch</Text>
          </Pressable>
        )}
        {availability.usesWatchmode && (
          <Pressable
            accessibilityRole="link"
            onPress={() => openExternalLink(WATCHMODE_ATTRIBUTION_URL)}
            style={styles.sourceLink}
          >
            <Text style={styles.sourceName}>Watchmode</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}

interface MovieWatchAvailabilityProps {
  offers: ReturnType<typeof useWatchAvailability>;
  title: string;
}

export function MovieWatchAvailability({ offers, title }: MovieWatchAvailabilityProps) {
  const { t, locale, region } = useI18n();
  const styles = useStyles();
  const { availability, isLoading, recheck } = offers;
  const country = availability?.region ?? (region === "auto" ? undefined : region);
  const releaseDate = availability?.theatricalReleaseDate;
  const canSearchYouTube = !isLoading && (!availability || !hasYouTubeOffer(availability));
  const youtubeSearch = new URLSearchParams({ search_query: title, hl: locale });
  if (country) youtubeSearch.set("gl", country);

  return (
    <View style={styles.availability}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={styles.title}>{t("OTT 시청처")}</Text>
        <View style={styles.actions}>
          {canSearchYouTube && (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("YouTube 영화 검색")}
              onPress={() => openExternalLink(`https://www.youtube.com/results?${youtubeSearch}`)}
              style={({ pressed }) => [styles.searchLink, pressed && styles.pressed]}
            >
              <View style={styles.searchIcon}>
                <View style={styles.searchHandle} />
              </View>
              <Text style={styles.searchLabel}>{t("YouTube 검색")}</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("시청처 다시 확인")}
            accessibilityState={{ disabled: isLoading, busy: isLoading }}
            disabled={isLoading}
            hitSlop={4}
            onPress={recheck}
            style={({ pressed }) => [styles.refresh, (pressed || isLoading) && styles.pressed]}
          >
            <Text style={styles.refreshIcon}>↻</Text>
          </Pressable>
        </View>
      </View>
      <RegionPicker detectedRegion={availability?.region} />
      {releaseDate !== undefined && (
        <Text style={styles.message}>
          {releaseDate ? t("극장 개봉일 · {date}", { date: formatReleaseDate(releaseDate, locale) }) : t("극장 개봉일 정보 없음")}
        </Text>
      )}
      {isLoading && (
        <View style={styles.groups} accessible accessibilityRole="progressbar" accessibilityLabel={t("시청처 확인 중")}>
          <View style={styles.row}>
            <SkeletonBlock style={{ width: 46, height: 17, marginVertical: 13 }} />
            <View style={styles.providers}>
              {[0, 1, 2].map(index => (
                <View key={index} style={styles.offer}><SkeletonBlock style={styles.logo} /></View>
              ))}
            </View>
          </View>
        </View>
      )}
      {!isLoading && !availability && (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {t("시청처를 확인할 수 없어요. 잠시 후 다시 확인해 주세요.")}</Text>
      )}
      {availability && <OfferList availability={availability} />}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  availability: {
    marginVertical: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.card,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  title: { fontSize: 16, fontWeight: "700", letterSpacing: -0.2, color: colors.text },
  actions: { flexDirection: "row", alignItems: "center", gap: 6 },
  searchLink: {
    flexDirection: "row",
    minHeight: 40,
    alignItems: "center",
    paddingHorizontal: 6,
    gap: 6,
  },
  searchIcon: { width: 11, height: 11, borderRadius: 6, borderWidth: 1.5, borderColor: colors.muted },
  searchHandle: {
    position: "absolute",
    bottom: -2,
    right: -4,
    width: 5,
    height: 1.5,
    backgroundColor: colors.action,
    transform: [{ rotate: "45deg" }],
  },
  searchLabel: { color: colors.muted, fontSize: 12 },
  refresh: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.subtle,
  },
  refreshIcon: { color: colors.text, fontSize: 21 },
  pressed: { opacity: 0.55 },
  message: { fontSize: 13, lineHeight: 20, color: colors.text, marginVertical: 6, flexShrink: 1 },
  groups: { gap: 8, marginVertical: 6 },
  row: { flexDirection: "row", gap: 8 },
  groupLabel: { width: 46, paddingVertical: 13, color: colors.muted, fontWeight: "600", fontSize: 13 },
  englishLabel: { width: 94 },
  providers: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 8 },
  offer: { minWidth: 44, minHeight: 44, alignItems: "center", gap: 3, padding: 5 },
  logo: {
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    borderRadius: 7,
    backgroundColor: colors.subtle,
    overflow: "hidden",
  },
  logoImage: { width: 34, height: 34 },
  initials: { fontSize: 12, fontWeight: "600", color: colors.text },
  price: { fontSize: 12, color: colors.muted, fontWeight: "600", fontVariant: ["tabular-nums"] },
  attributions: { flexDirection: "row", justifyContent: "flex-end", gap: 4, marginBottom: -4 },
  sourceLink: { minHeight: 32, justifyContent: "center", paddingHorizontal: 4 },
  sourceName: { fontSize: 11, color: colors.muted },
  justWatch: { fontSize: 11, fontWeight: "900", color: colors.muted, textTransform: "uppercase" },
}));
