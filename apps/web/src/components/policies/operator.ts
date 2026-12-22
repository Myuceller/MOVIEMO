import "server-only";

const operatorName = process.env.POLICY_OPERATOR_NAME?.trim();
const contactEmail = process.env.POLICY_CONTACT_EMAIL?.trim();
const contactPhone = process.env.POLICY_CONTACT_PHONE?.trim();

export const policyContact =
  operatorName && contactEmail && contactPhone
    ? [operatorName, contactEmail, contactPhone].join(" · ")
    : "운영자 정보와 문의처를 확인하고 있습니다.";
