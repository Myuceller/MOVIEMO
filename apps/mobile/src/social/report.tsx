import { useState } from "react";
import { PolicyReader } from "../settings/policy-reader";
import { Action } from "./ui";

// 회원 ID와 감상 내용은 신고 안내 화면으로 넘기지 않는다.
export function ReportAction({ label, quiet }: { label: string; quiet?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Action label={label} quiet={quiet} onPress={() => setOpen(true)} />
      {open && <PolicyReader document="support" initialSection="reports" onClose={() => setOpen(false)} />}
    </>
  );
}
