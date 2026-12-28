import { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { loginPosters, postersPerColumn, selectLoginPosters, type AuthPoster } from "@moviemo/domain/login-posters";
import { serverOrigin } from "../server-origin";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro가 번들에 포함할 이미지 경로 */
const bundledPosters: Record<string, number> = {
  "/images/interstellar.jpg": require("../../../web/public/images/interstellar.jpg"),
  "/images/past-lives.jpg": require("../../../web/public/images/past-lives.jpg"),
  "/images/perfect-days.jpg": require("../../../web/public/images/perfect-days.jpg"),
  "/images/whiplash.jpg": require("../../../web/public/images/whiplash.jpg"),
  "/images/lalaland-backdrop.jpg": require("../../../web/public/images/lalaland-backdrop.jpg"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

function Poster({ poster, live }: { poster: AuthPoster; live: boolean }) {
  const remote = live && poster.src.startsWith("https://");
  return (
    <View style={styles.poster}>
      <Image source={bundledPosters[poster.fallbackSrc]} style={styles.image} />
      {remote && <Image source={{ uri: poster.src }} style={styles.image} />}
    </View>
  );
}

export function LoginPosters({ compact }: { compact: boolean }) {
  const [selection, setSelection] = useState<AuthPoster[]>();
  useEffect(() => {
    if (!serverOrigin) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    async function refresh() {
      try {
        const response = await fetch(serverOrigin + "/api/movies/login-posters", { signal: controller.signal });
        if (!response.ok) return;
        const posters = selectLoginPosters(await response.json());
        if (!controller.signal.aborted) setSelection(posters);
      } catch {
        // 포스터 요청이 실패해도 기기에 포함한 이미지로 로그인 화면을 유지한다.
      } finally {
        clearTimeout(timer);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  const posters = selection ?? loginPosters;
  return (
    <>
      {[0, -38, -14, -38].slice(0, compact ? 3 : 4).map((offset, index) => {
        const start = index * postersPerColumn;
        return (
          <View style={{ marginTop: offset, gap: 10 }} key={index}>
            {posters.slice(start, start + 2).map(poster => (
              <Poster key={poster.movieId} poster={poster} live={!!selection} />
            ))}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  poster: { width: 112, height: 168, borderRadius: 4, overflow: "hidden" },
  image: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
});
