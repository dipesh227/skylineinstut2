"use client";

import { usePathname } from "next/navigation";
import { AdminDataProvider } from "@/components/admin/AdminDataContext";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  // Login page should not load AdminDataProvider.
  // The server-side proxy protects all other /admin routes.
  const isLoginPage =
    pathname === "/admin/login" ||
    pathname.startsWith("/admin/login/");

  if (isLoginPage) {
    return <>{children}</>;
  }

  return (
    <AdminDataProvider>
      {children}
    </AdminDataProvider>
  );
}
