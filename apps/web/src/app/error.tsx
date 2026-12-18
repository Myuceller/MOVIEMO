"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main id="main" style={{ maxWidth: 720, margin: "80px auto", padding: 24 }}><h1>잠시 정보를 불러오지 못했어요.</h1><p>연결을 확인한 뒤 다시 시도해 주세요.</p><button onClick={reset}>다시 시도</button><p><Link href="/">SceneLog 홈으로</Link></p></main>; }
