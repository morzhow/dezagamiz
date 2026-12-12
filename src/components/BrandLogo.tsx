import { AppIcon } from './AppIcon';

interface BrandLogoProps {
  inverted?: boolean;
  spin?: boolean;
}

export function BrandLogo({ inverted = false, spin = false }: BrandLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <AppIcon
        size="sm"
        spin={spin}
        className={inverted ? 'ring-1 ring-white/25' : ''}
      />
      <span
        className={`text-lg font-bold tracking-tight ${
          inverted ? 'text-white' : 'text-[var(--dz-ink)]'
        }`}
      >
        Veltrix
      </span>
    </span>
  );
}
