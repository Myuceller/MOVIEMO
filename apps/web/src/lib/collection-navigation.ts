export function readCollectionViewFromUrl(url: URL, availableViews: readonly string[]) {
  const requestedView = url.searchParams.get("collection");
  return availableViews.find(view => view === requestedView) ?? "vhs";
}

export function buildCollectionViewUrl(currentUrl: URL, collectionView: string) {
  const nextUrl = new URL(currentUrl);
  if (collectionView === "vhs") {
    nextUrl.searchParams.delete("collection");
  } else {
    nextUrl.searchParams.set("collection", collectionView);
  }
  return nextUrl;
}
