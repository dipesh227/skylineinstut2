"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";

export default function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [authorized, setAuthorized] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let active = true;

    if (pathname === "/student/login") {
      setAuthorized(true);
      return () => {
        active = false;
      };
    }

    setAuthorized(false);

    async function verifyStudentSession() {
      try {
        const response = await fetch("/api/auth/me", {
          method: "GET",
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok || result.user?.role !== "student") {
          router.replace("/student/login");
          return;
        }

        if (active) setAuthorized(true);
      } catch {
        router.replace("/student/login");
      }
    }

    verifyStudentSession();

    return () => {
      active = false;
    };
  }, [pathname, router]);

  if (pathname === "/student/login") return <>{children}</>;
  if (!authorized) return null;

  return <>{children}</>;
}