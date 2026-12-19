export const metadata = { robots: { index: false, follow: false } };
import { AuthReturn } from "@/components/auth/auth-return";

export default function ResetPasswordPage() {
  return <AuthReturn resetPassword />;
}
