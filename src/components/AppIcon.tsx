interface AppIconProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  spin?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppIconProps['size']>, string> = {
  sm: 'h-8 w-8',
  md: 'h-11 w-11',
  lg: 'h-16 w-16',
  xl: 'h-20 w-20',
};

export function AppIcon({ size = 'sm', spin = false, className = '' }: AppIconProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 overflow-hidden rounded-full ${SIZE_CLASSES[size]} ${className}`}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        role="img"
        aria-label="Veltrix"
        className={`pointer-events-none h-full w-full select-none ${
          spin ? 'transition-transform duration-300' : ''
        }`}
      >
        <circle cx="32" cy="32" r="32" fill="#2563EB" />
        <path
          d="M32 16C34.3 19.2 35.6 21.3 35.6 23.1C35.6 25.09 33.99 26.7 32 26.7C30.01 26.7 28.4 25.09 28.4 23.1C28.4 21.3 29.7 19.2 32 16Z"
          fill="#FFFFFF"
        />
        <path
          d="M18.5 23.5L32 47.5L45.5 23.5H37.8L32 34.4L26.2 23.5H18.5Z"
          fill="#FFFFFF"
        />
      </svg>
    </span>
  );
}
