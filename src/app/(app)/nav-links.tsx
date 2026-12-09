"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type NavLink = { href: string; label: string };

const linkClass = (active: boolean) =>
  cn(
    "rounded-md px-2.5 py-1.5 whitespace-nowrap transition-colors hover:bg-muted",
    active ? "bg-muted font-medium text-foreground" : "text-muted-foreground",
  );

export function NavLinks({ links, settings }: { links: NavLink[]; settings: NavLink[] }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <nav className="flex items-center gap-1 overflow-x-auto text-sm">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className={linkClass(isActive(l.href))}>
          {l.label}
        </Link>
      ))}
      {settings.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger className={cn(linkClass(pathname.startsWith("/settings")), "inline-flex items-center gap-1 outline-none")}>
            Configuración <ChevronDownIcon className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {settings.map((l) => (
              <DropdownMenuItem key={l.href} asChild>
                <Link href={l.href} className={isActive(l.href) ? "font-medium" : undefined}>
                  {l.label}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  );
}
