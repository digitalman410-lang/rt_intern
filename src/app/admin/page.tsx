import type { Metadata } from "next";

import { AdminApp } from "@/components/admin/AdminApp";
import { getBrandLogo } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Admin",
  description: "Private admin area for HSW-2027 registrations.",
  robots: { index: false, follow: false },
};

/**
 * Private admin area (`/admin`). Never linked from any public page; every
 * admin API call requires a valid server-side session cookie.
 */
export default function AdminPage() {
  return <AdminApp logoSrc={getBrandLogo()?.src ?? null} />;
}
