"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, AudioWaveform, LayoutDashboard, Radio } from "lucide-react";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/live", label: "Live Detection", icon: Radio },
  { href: "/analysis", label: "Analysis", icon: Activity },
];

export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="border-b border-line bg-panel/60 lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
      <div className="flex items-center justify-between gap-4 px-4 py-3 lg:block lg:px-5 lg:py-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-line bg-raised text-speech">
            <AudioWaveform className="h-4 w-4" />
          </span>
          <span>
            <span className="block text-base font-semibold leading-none tracking-wide">VAD</span>
            <span className="mt-1 block text-[10px] leading-none tracking-[0.18em] text-mute">VOICE ACTIVITY DETECTION</span>
          </span>
        </Link>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:px-3 lg:pb-0" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2.5 whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors ${
                active ? "bg-raised text-ink" : "text-mute hover:bg-raised/60 hover:text-ink"
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? "text-signal" : ""}`} />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
