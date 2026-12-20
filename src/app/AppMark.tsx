export default function AppMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="var(--action)" />
      <path
        d="M21.5 14.2 14.6 21a3.2 3.2 0 0 1-4.5-4.5l7.2-7.2a2.1 2.1 0 0 1 3 3l-7.1 7.1a1.1 1.1 0 0 1-1.5-1.5l6.3-6.3"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
