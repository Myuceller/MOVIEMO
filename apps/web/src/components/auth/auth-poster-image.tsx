"use client";

import Image from "next/image";
import { useState } from "react";
import type { AuthPoster } from "./auth-posters";

export function AuthPosterImage({ poster, width, height, sizes, isLeadingPoster = false }: {
  poster: AuthPoster;
  width: number;
  height: number;
  sizes: string;
  isLeadingPoster?: boolean;
}) {
  const [unavailableSrc, setUnavailableSrc] = useState<string | null>(null);

  return (
    <Image
      src={unavailableSrc === poster.src ? poster.fallbackSrc : poster.src}
      width={width}
      height={height}
      sizes={sizes}
      loading={isLeadingPoster ? "eager" : "lazy"}
      fetchPriority={isLeadingPoster ? "high" : "auto"}
      alt=""
      onError={() => setUnavailableSrc(poster.src)}
    />
  );
}
