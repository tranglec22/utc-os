export function NavIcon({ id }: { id: string }) {
  const common = { viewBox: "0 0 24 24", "aria-hidden": true, focusable: false } as const;
  switch (id) {
    case "command":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="1.6" className="fill" />
        </svg>
      );
    case "bot-city":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.2" />
          <path d="M5.5 19c.8-3.4 3.4-5.2 6.5-5.2s5.7 1.8 6.5 5.2" />
          <circle cx="4.6" cy="10" r="1.6" />
          <circle cx="19.4" cy="10" r="1.6" />
        </svg>
      );
    case "today":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M5.6 18.4l1.7-1.7M16.7 7.3l1.7-1.7" />
        </svg>
      );
    case "up2code":
      return (
        <svg {...common}>
          <path d="M12 3l8 9-8 9-8-9z" />
          <path d="M8 12h8" />
        </svg>
      );
    case "music":
      return (
        <svg {...common}>
          <path d="M9 17V6l10-2v11" />
          <circle cx="7" cy="17" r="2.2" />
          <circle cx="17" cy="15" r="2.2" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.4" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4" />
        </svg>
      );
  }
}
