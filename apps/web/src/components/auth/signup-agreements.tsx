"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useId } from "react";
import { ArrowUpRight } from "lucide-react";
import { signupPolicy, type SignupConsent } from "@/lib/signup-policy";
import styles from "./signup-agreements.module.css";

export function emptySignupConsent(): SignupConsent {
  return {
    termsVersion: signupPolicy.termsVersion,
    privacyVersion: signupPolicy.privacyVersion,
    ageConfirmed: false,
    termsAccepted: false,
    privacyAcknowledged: false,
  };
}

const items = [
  { key: "ageConfirmed", label: defineMessage("만 14세 이상입니다"), href: null },
  { key: "termsAccepted", label: defineMessage("이용약관에 동의합니다"), href: "/terms" },
  { key: "privacyAcknowledged", label: defineMessage("개인정보 처리방침을 확인했습니다"), href: "/privacy" },
] as const;

interface AgreementProps {
  value: SignupConsent;
  onChange: (consent: SignupConsent) => void;
  disabled: boolean;
  showError: boolean;
}

export function SignupAgreements({ value, onChange, disabled, showError }: AgreementProps) {
  const { t } = useI18n();
  const id = useId();
  return (
    <fieldset className={styles.agreements} disabled={disabled} aria-describedby={showError ? id : undefined}>
      <legend>{t("가입 전 필수 확인")}</legend>
      {items.map(({ key, label, href }) => (
        <div className={styles.row} key={key}>
          <label>
            <input
              name={key}
              type="checkbox"
              required
              checked={value[key]}
              onChange={event => onChange({ ...value, [key]: event.target.checked })}
            />
            {t(label)}
          </label>
          {href && (
            <a href={href} target="_blank" rel="noopener noreferrer"
              aria-label={href === "/terms" ? t("이용약관 전문 보기 (새 창)") : t("개인정보 처리방침 전문 보기 (새 창)")}>
              {t("보기")}<ArrowUpRight size={14} aria-hidden="true" />
            </a>
          )}
        </div>
      ))}
      {showError && <p id={id} role="alert">{t("필수 항목을 모두 확인해 주세요.")}</p>}
    </fieldset>
  );
}
