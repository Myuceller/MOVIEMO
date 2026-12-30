"use client";

import { useEffect, useEffectEvent } from "react";
import { loginActionReady, takeLoginAction, type LoginAction } from "@/lib/login-action";

// 회원 화면은 인증 직후 다시 마운트된다. 목적지의 데이터까지 준비된 뒤 한 번만 이어간다.
export function useLoginAction<Kind extends LoginAction["kind"]>(
  userId: string | undefined | null,
  kind: Kind,
  resume: (action: Extract<LoginAction, { kind: Kind }>) => void,
) {
  const resumeAction = useEffectEvent(resume);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    function checkRequest() {
      if (!active || !userId) return;
      const action = takeLoginAction(userId, new URL(window.location.href), kind);
      if (action) resumeAction(action as Extract<LoginAction, { kind: Kind }>);
    }
    queueMicrotask(checkRequest);
    window.addEventListener(loginActionReady, checkRequest);
    return () => {
      active = false;
      window.removeEventListener(loginActionReady, checkRequest);
    };
  }, [userId, kind]);
}
