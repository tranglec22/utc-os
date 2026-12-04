"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { navigateWithTransition } from "@/lib/navigate";

export function RoomLink({
  href,
  children,
  className,
  "data-active": dataActive,
  onNavigate,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  "data-active"?: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <Link
      href={href}
      className={className}
      data-active={dataActive}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
          return;
        }
        event.preventDefault();
        onNavigate?.();
        void navigateWithTransition(router, href, pathname);
      }}
    >
      {children}
    </Link>
  );
}
