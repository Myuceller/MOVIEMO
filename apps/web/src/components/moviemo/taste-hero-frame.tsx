import Image from "next/image";
import { useRef, type ReactNode, type Ref } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { getTodayInSeoul } from "@/lib/scene-model";
import { MIN_RATINGS_FOR_INSIGHTS, type DiscoveryHero } from "@/types/discovery";
import { GlassFigure } from "./glass-figure";
import { RecordHint } from "./record-guide";
import styles from "./taste-hero.module.css";

interface HeroActions {
  onRecord: () => void;
  onDiary: (month: string) => void;
}

interface TasteHeroFrameProps extends HeroActions {
  children: ReactNode;
  heroRef?: Ref<HTMLElement>;
  onDismissGuide?: () => void;
  cardCount: number;
  ratedCount: number;
  monthlyCount: number;
  monthPosters: DiscoveryHero["monthPosters"];
}

export function TasteHeroFrame({
  children, heroRef, onDismissGuide, cardCount, ratedCount, monthlyCount, monthPosters, onRecord, onDiary,
}: TasteHeroFrameProps) {
  const recordButton = useRef<HTMLButtonElement>(null);
  const month = getTodayInSeoul().slice(0, 7);
  return (
    <section ref={heroRef} className={styles.hero} aria-label="나의 영화 취향 분석">
      <div className={styles.title}>
        {cardCount ? (
          <>
            <p className={styles.eyebrow}>{ratedCount}편의 별점으로 분석했어요</p>
            <h1>내가 몰랐던 내 취향<br /><em>{cardCount}가지</em>를 찾았어요</h1>
          </>
        ) : (
          <>
            <p className={styles.eyebrow}>나의 취향 분석</p>
            <h1>기록이 쌓이면,<br /><em>내 취향</em>이 보여요</h1>
          </>
        )}
      </div>
      {children}
      <div className={styles.actions}>
        <button ref={recordButton} className={styles.primary} onClick={onRecord}><Plus size={20} />영화 기록하기</button>
        {onDismissGuide && <RecordHint step="start" target={recordButton} onDismiss={onDismissGuide} />}
        <button className={styles.monthLink} onClick={() => onDiary(month)}>
          <span>{Number(month.slice(5))}월의 장면 <strong>{monthlyCount}회</strong></span>
          <span className={styles.miniShelf}>
            {monthPosters.map(movie => <Image key={movie.id} src={movie.poster} width={40} height={60} sizes="24px" alt="" />)}
          </span>
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}

export function SampleTasteCard({ onRecord, hint, isGuest = false }: {
  onRecord: () => void;
  hint?: string;
  isGuest?: boolean;
}) {
  return (
    <article className={styles.sampleCard} aria-label="취향 카드 예시">
      <p className={styles.sampleLabel}>취향 카드 예시</p>
      <h2>SF 영화에 별점을<br />더 후하게 줬어요</h2>
      <dl className={styles.sampleRatings}>
        <div><dt>SF 평균</dt><dd>★ 4.7</dd></div>
        <div><dt>전체 평균</dt><dd>★ 4.1</dd></div>
      </dl>
      <p className={styles.sampleHint}>{hint ?? `영화 ${MIN_RATINGS_FOR_INSIGHTS}편에 별점을 남기면 내 취향을 분석해요.`}</p>
      <button type="button" className={styles.primary} onClick={onRecord}>
        {isGuest ? "로그인하고 별점 남기기" : "영화에 별점 남기기"}<ArrowRight size={16} />
      </button>
    </article>
  );
}

// 비회원은 취향 분석과 추천, 개인 카드 상세 코드를 받지 않고 같은 캐릭터와 예시를 본다.
export function GuestTasteHero({ onRecord, onDiary }: HeroActions) {
  return (
    <TasteHeroFrame cardCount={0} ratedCount={0} monthlyCount={0} monthPosters={[]} onRecord={onRecord} onDiary={onDiary}>
      <GlassFigure
        userId={null}
        cards={[]}
        isSessionChecking={false}
        preview={<SampleTasteCard isGuest onRecord={onRecord} />}
      />
    </TasteHeroFrame>
  );
}
