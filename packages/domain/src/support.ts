export const supportTopics = [
  {
    id: "account",
    title: "로그인과 회원 탈퇴",
    description: "로그인이 어렵거나 가입을 마치지 못한 경우에도 계정 삭제를 요청할 수 있어요. 카카오 연결을 해제할 수 없다면 계정 문의 메일에 어떤 단계에서 막혔는지 적어 주세요.",
    link: { href: "/account/delete", label: "직접 회원 탈퇴하기" },
    action: "계정 문의",
    prompts: ["로그인 방법", "겪고 있는 문제나 요청할 작업"],
  },
  {
    id: "privacy",
    title: "개인정보 열람과 삭제",
    description: "어떤 정보의 열람, 정정, 삭제, 처리정지 또는 동의 철회를 원하는지 알려 주세요. 필요한 경우 본인이나 대리인 확인 방법을 안내해 드려요.",
    link: { href: "/privacy#protection", label: "개인정보 권리 안내" },
    action: "개인정보 요청",
    prompts: ["대상 정보의 종류", "원하는 조치"],
  },
  {
    id: "reports",
    title: "게시물·회원 신고",
    description: "괴롭힘, 사칭, 개인정보 노출이나 저작권 침해를 신고할 수 있어요. 게시물 주소나 닉네임과 신고 사유를 알려 주세요. 저작권 신고라면 원작과 본인의 권리도 설명해 주세요.",
    link: { href: "/terms#reports", label: "권리침해 신고 절차" },
    action: "신고",
    prompts: ["게시물 주소 또는 닉네임", "신고 사유와 근거", "원하는 조치"],
  },
  {
    id: "appeals",
    title: "이의신청",
    description: "게시 중단이나 이용 제한에 이의가 있다면 안내받은 조치와 재검토가 필요한 이유를 적어 주세요. 검토 후 이메일로 결과를 알려 드려요.",
    link: { href: "/terms#conduct", label: "이용 제한 기준" },
    action: "이의신청",
    prompts: ["조치 내용과 안내받은 날짜", "재검토를 요청하는 이유"],
  },
];

export function buildSupportMailto(email: string, topic: typeof supportTopics[number]) {
  const recipient = encodeURIComponent(email).replace("%40", "@");
  const subject = encodeURIComponent(`[무비모] ${topic.action}`);
  const body = topic.prompts.map(prompt => `• ${prompt}\r\n`).join("\r\n");
  return `mailto:${recipient}?subject=${subject}&body=${encodeURIComponent(body)}`;
}
