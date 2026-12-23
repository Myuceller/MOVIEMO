import { createWithdrawalHandler } from "@/server/account-cleanup/withdraw";

export const runtime = "nodejs";
export const DELETE = createWithdrawalHandler();
