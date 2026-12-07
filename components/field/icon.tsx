import type { CSSProperties } from "react";
const paths: Record<string, React.ReactNode> = {
  leaf: (
    <>
      <path d="M20 4c0 10-3 16-10 16a6 6 0 0 1-6-6C4 7 10 4 20 4Z" />
      <path d="m4 21 11-11" />
    </>
  ),
  today: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7 3v4m10-4v4M3 11h18" />
      <circle cx="12" cy="16" r="1" />
    </>
  ),
  finca: (
    <>
      <path d="m3 11 9-7 9 7v9H3zM8 20v-6h8v6M5 4v5" />
    </>
  ),
  plan: (
    <>
      <rect x="5" y="4" width="15" height="17" rx="2" />
      <path d="M9 2v4m-6 2h4m-4 5h4m-4 5h4m3-7h6m-6 5h6" />
    </>
  ),
  tractor: (
    <>
      <path d="M3 15V8h9l3 7h6v-4h-5M8 8V4h5M6 4h8" />
      <circle cx="7" cy="17" r="4" />
      <circle cx="19" cy="18" r="2" />
    </>
  ),
  drop: <path d="M12 3C9 8 5 11 5 15a7 7 0 0 0 14 0c0-4-4-7-7-12Z" />,
  bag: (
    <>
      <path d="m8 3 4 2 4-2-1 5v8H5v-8l4-5Z" />
      <path d="M8 8h8m-7 7 3 2 3-2" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 6 6" />
    </>
  ),
  root: (
    <>
      <path d="M12 9V3m0 6L7 4m5 5 5-5M8 10c-3 2-2 8 4 12 6-4 7-10 4-12Z" />
      <path d="m8 14 4 2m4 1-4 2" />
    </>
  ),
  check: <path d="m5 12 4 4L20 5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="m14 5-7 7 7 7M7 12h14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  alert: (
    <>
      <path d="m12 3 10 18H2Z" />
      <path d="M12 9v4m0 4h.01" />
    </>
  ),
  bottle: (
    <>
      <path d="M9 3h6v5l3 3v10H6V11l3-3Zm0 12h6" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="13" height="13" rx="2" />
      <path d="M16 5V3H3v13h2" />
    </>
  ),
  edit: (
    <>
      <path d="m4 16 12-12 4 4L8 20H4Zm10-10 4 4" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M8 6V3h8v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
    </>
  ),
  cloud: (
    <>
      <path d="M7 18H5a4 4 0 0 1-.5-8 7 7 0 0 1 13-2 5 5 0 0 1 1 10h-2" />
      <path d="M12 12v9m-3-3 3 3 3-3" />
    </>
  ),
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
};
export function Icon({
  name,
  className,
  style,
}: {
  name: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={`icon ${className ?? ""}`}
      style={style}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] ?? paths.leaf}
    </svg>
  );
}
export function activityIcon(name: string) {
  return /rastr|terreno|subsol|encama|arado/i.test(name)
    ? "tractor"
    : /fertil|enmienda/i.test(name)
      ? "bag"
      : /atom|drench|aplica|riego/i.test(name)
        ? "drop"
        : /monit|evalu|muestr|análisis/i.test(name)
          ? "search"
          : /cosecha|raí/i.test(name)
            ? "root"
            : "leaf";
}
