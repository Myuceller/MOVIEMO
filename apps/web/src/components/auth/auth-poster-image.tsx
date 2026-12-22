"use client";

import Image from "next/image";
import { useState } from "react";
import type { AuthPoster } from "./auth-posters";

export function AuthPosterImage({ poster, width, height, sizes }: {
  poster: AuthPoster;
  width: number;
  height: number;
  sizes: string;
}) {
  const [isImageUnavailable, setImageUnavailable] = useState(false);

  return (
    <Image
      src={isImageUnavailable ? poster.fallbackSrc : poster.src}
      width={width}
      height={height}
      sizes={sizes}
      alt=""
      onError={() => setImageUnavailable(true)}
    />
  );
}
