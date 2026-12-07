/** Znak: dwie linie napisów (długa i krótsza) i kropka "kontekstu" na niebieskim polu. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#285DF5" />
      <circle cx="23.5" cy="9.5" r="2.5" fill="#BCD7FF" />
      <rect x="6.5" y="15" width="19" height="3.6" rx="1.8" fill="#fff" />
      <rect x="6.5" y="21.2" width="11.5" height="3.6" rx="1.8" fill="#fff" fillOpacity="0.72" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-[-0.03em]">subcontext</span>
    </span>
  );
}
