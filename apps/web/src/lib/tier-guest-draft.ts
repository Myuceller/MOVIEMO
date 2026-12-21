import { z } from "zod";
import { readStoredValue, removeStoredValue } from "./browser-storage";
import type { TierList, TierListContent } from "@/types/tier-list";

type GuestDraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const guestDraftPrefix = "moviemo:tier-guest-draft:";
const uuidV4Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Drafts may have blank titles or tier names while the user is still editing.
const guestDraftSchema = z.object({
  title: z.string(),
  visibility: z.enum(["private", "friends", "public"]),
  ranks: z.array(z.object({ id: z.string(), name: z.string() })),
  items: z.array(z.object({
    rankId: z.string().nullable(),
    movie: z.object({
      id: z.string(),
      title: z.string(),
      originalTitle: z.string(),
      year: z.number().nullable(),
      genres: z.array(z.string()),
      rating: z.number().nullable(),
      poster: z.string(),
      description: z.string(),
      source: z.enum(["tmdb", "sample"]),
      director: z.string().nullable(),
      runtime: z.number().nullable(),
      detailLoaded: z.boolean(),
    }).passthrough(),
  })),
});

export function isGuestTierDraftId(value: string | null | undefined): boolean {
  return typeof value === "string" && uuidV4Pattern.test(value);
}

export function guestTierDraftReturnPath(draftId: string): string | null {
  if (!isGuestTierDraftId(draftId)) return null;
  const query = new URLSearchParams({ collection: "tier", guestDraft: draftId });
  return `/app?${query}#collection`;
}

/** A concurrent default-list creation must not silently discard the guest's work. */
export function defaultListContainsGuestDraft(list: TierList, draft: TierListContent): boolean {
  if (list.title !== draft.title.trim() || list.visibility !== draft.visibility) return false;
  if (list.ranks.length !== draft.ranks.length || list.ranks.some((rank, index) => rank.id !== draft.ranks[index].id || rank.name !== draft.ranks[index].name.trim())) return false;
  const storedRanksByMovieId = new Map(list.items.map((item) => [item.movie.id, item.rankId]));
  return draft.items.every((item) => storedRanksByMovieId.has(item.movie.id) && storedRanksByMovieId.get(item.movie.id) === item.rankId);
}

function guestDraftKey(draftId: string): string | null {
  return isGuestTierDraftId(draftId) ? `${guestDraftPrefix}${draftId}` : null;
}

/** Persist in the same browser across redirects and email links opened in another tab. */
export function saveGuestTierDraft(storage: GuestDraftStorage, draftId: string, draft: TierListContent): boolean {
  const key = guestDraftKey(draftId);
  if (!key) return false;
  try {
    storage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Return null for missing, inaccessible or damaged draft data without deleting it. */
export function readGuestTierDraft(storage: GuestDraftStorage, draftId: string): TierListContent | null {
  const key = guestDraftKey(draftId);
  if (!key) return null;
  try {
    const storedDraft = readStoredValue(storage, key);
    if (storedDraft === null) return null;
    const parsed = guestDraftSchema.safeParse(JSON.parse(storedDraft));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function removeGuestTierDraft(storage: GuestDraftStorage, draftId: string): boolean {
  const key = guestDraftKey(draftId);
  if (!key) return false;
  try {
    removeStoredValue(storage, key);
    return true;
  } catch {
    return false;
  }
}
