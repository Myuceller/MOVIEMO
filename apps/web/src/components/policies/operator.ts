import "server-only";
import { z } from "zod";

const operatorName = process.env.POLICY_OPERATOR_NAME?.trim();
export const contactEmail = z.email().safeParse(process.env.POLICY_CONTACT_EMAIL?.trim()).data;

export const policyContact =
  operatorName && contactEmail
    ? `${operatorName} · ${contactEmail}`
    : "운영자 정보와 문의처를 확인하고 있습니다.";
