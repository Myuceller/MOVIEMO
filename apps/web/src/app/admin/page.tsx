import type { Metadata } from "next";
import { AdminSession } from "@/components/admin/admin-session";

export const metadata: Metadata = {
  title: "운영 관리",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminSession />;
}
