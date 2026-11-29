/** Two switches, one on and one off. */
export function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
      <rect width="26" height="26" rx="7" fill="var(--color-ink)" />
      <rect x="5" y="7.5" width="16" height="4" rx="2" fill="var(--color-on)" />
      <circle cx="18.5" cy="9.5" r="2.6" fill="#fff" />
      <rect x="5" y="14.5" width="16" height="4" rx="2" fill="#5b5e6b" />
      <circle cx="7.5" cy="16.5" r="2.6" fill="#fff" />
    </svg>
  );
}
