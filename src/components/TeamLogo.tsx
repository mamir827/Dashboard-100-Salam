import { useState } from 'react';

interface TeamLogoProps {
  logoUrl?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

const FALLBACK_TONES = [
  'bg-slate-900 text-white border-slate-800',
  'bg-orange-600 text-white border-orange-500',
  'bg-sky-900 text-white border-sky-800',
  'bg-emerald-900 text-white border-emerald-800',
  'bg-amber-900 text-white border-amber-800',
];

function getToneForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_TONES[hash % FALLBACK_TONES.length];
}

export function TeamLogo({ logoUrl, name, size = 'md' }: TeamLogoProps) {
  const [failed, setFailed] = useState(false);

  const sizeClasses =
    size === 'sm'
      ? 'w-8 h-8 text-[11px] rounded-lg'
      : size === 'lg'
      ? 'w-16 h-16 text-xl rounded-2xl'
      : 'w-10 h-10 text-xs rounded-xl';

  const initials = (name || 'ت')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('');

  if (!logoUrl || failed) {
    const tone = getToneForName(name || '');
    return (
      <div
        aria-label={name}
        className={`${sizeClasses} ${tone} shrink-0 flex items-center justify-center font-extrabold tracking-tight select-none border shadow-2xs`}
      >
        {initials || '۱۰۰'}
      </div>
    );
  }

  return (
    <img
      src={logoUrl}
      alt={`لوگوی ${name}`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClasses} shrink-0 object-cover bg-white border border-slate-200/90 ring-1 ring-slate-900/5`}
    />
  );
}
