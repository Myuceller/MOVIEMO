import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Archive, Users, UserRoundMinus, HardDrive } from "lucide-react";
import { AccountDeletionPanel } from "@/components/account-deletion/account-deletion-panel";
import { PolicyLinks } from "@/components/policies/policy-links";
import { PolicyMain } from "@/components/policies/policy-main";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "회원 탈퇴",
  description: "무비모 계정과 영화 기록을 삭제하고, 탈퇴 후 남는 자료를 확인할 수 있어요.",
  robots: { index: false, follow: true },
};

export default function DeleteAccountPage() {
  return (
    <PolicyMain className={styles.page}>
      <Link href="/" prefetch={false} className={styles.back}>
        <ArrowLeft size={17} aria-hidden="true" /> 무비모 홈
      </Link>
      <header className={styles.heading}>
        <h1>회원 탈퇴</h1>
        <p>무비모 계정과 영화 기록을 삭제하면 복구할 수 없어요.</p>
      </header>
      <div className={styles.layout}>
        <section aria-labelledby="deletion-guide">
          <h2 id="deletion-guide">탈퇴 전 확인해 주세요</h2>
          <dl className={styles.guide}>
            <dt><Archive aria-hidden="true" />기록 백업</dt>
            <dd>
              <Link href="/app" prefetch={false}>무비모 화면</Link> 맨 아래 ‘기록 백업’으로
              관람 기록, 찜, 이 브라우저의 꾸민 다이어리와 사진을 저장할 수 있어요.
              리스트와 티어표는 따로 보관해 주세요.
            </dd>
            <dt><UserRoundMinus aria-hidden="true" />삭제되는 자료</dt>
            <dd>
              계정, 프로필과 사진, 관람 기록, 리뷰, 찜, 리스트, 티어표와 공유 링크를 삭제해요.
              카카오를 연결했다면 탈퇴 시 연결도 해제돼요. 구글 연결은 구글 계정에서 직접 관리해 주세요.
              두 서비스의 계정은 그대로 유지돼요.
            </dd>
            <dt><Users aria-hidden="true" />함께 쓰는 그룹</dt>
            <dd>
              방장은 먼저 가입한 활성 멤버에게 넘어가고, 넘겨받을 사람이 없으면 그룹이 닫혀요.
              그룹이 유지되면 다른 멤버의 기록과 투표 제목·후보는 남아요.
            </dd>
            <dt><HardDrive aria-hidden="true" />탈퇴 후 남는 자료</dt>
            <dd>
              기기에 저장된 다이어리, 사진과 백업 파일은 직접 지워 주세요.
              접속 기록과 통계는 <Link href="/privacy#retention" prefetch={false}>개인정보 처리방침</Link>에
              안내한 기간 동안 남을 수 있어요.
            </dd>
          </dl>
        </section>
        <div>
          <AccountDeletionPanel />
          <p className={styles.help}>
            로그인할 수 없거나 삭제에 도움이 필요하면{" "}
            <Link href="/support#account" prefetch={false}>계정 문의</Link>에서 탈퇴를 요청해 주세요.
          </p>
        </div>
      </div>
      <PolicyLinks />
    </PolicyMain>
  );
}
