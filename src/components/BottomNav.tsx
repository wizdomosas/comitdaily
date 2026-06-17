import { Link, useRouterState } from "@tanstack/react-router";

const TABS = [
  { to: "/home", label: "Home", icon: "home" },
  { to: "/checkin", label: "Check-in", icon: "check" },
  { to: "/feed", label: "Feed", icon: "feed" },
  { to: "/profile", label: "Profile", icon: "profile" },
] as const;

export function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <nav className="sticky bottom-0 left-0 right-0 z-30 bg-background/85 backdrop-blur-md border-t border-border">
      <div className="mx-auto max-w-md grid grid-cols-4 px-2 py-2">
        {TABS.map((t) => {
          const active = pathname === t.to;
          return (
            <Link
              key={t.to}
              to={t.to as "/home"}
              className="flex flex-col items-center justify-center gap-1 py-2 min-h-[48px] min-w-[48px] transition"
            >
              <TabIcon name={t.icon} active={active} />
              <span
                className={`text-[11px] font-medium tracking-tight transition ${
                  active ? "text-accent" : "text-muted-foreground"
                }`}
              >
                {t.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function TabIcon({ name, active }: { name: string; active: boolean }) {
  const color = active ? "var(--color-accent)" : "var(--color-muted-foreground)";
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color,
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (name) {
    case "home":
      return (
        <svg {...common}>
          <path d="M3 11l9-7 9 7v9a2 2 0 0 1-2 2h-4v-6h-6v6H5a2 2 0 0 1-2-2z" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 12.5l2.5 2.5L16 9.5" />
        </svg>
      );
    case "feed":
      return (
        <svg {...common}>
          <path d="M4 6h16M4 12h16M4 18h10" />
        </svg>
      );
    case "profile":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" />
        </svg>
      );
    default:
      return null;
  }
}
