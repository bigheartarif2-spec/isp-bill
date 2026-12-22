interface CustomerAvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

const AVATAR_TONES = [
  'bg-blue-100 text-blue-800 border-blue-200',
  'bg-emerald-100 text-emerald-800 border-emerald-200',
  'bg-violet-100 text-violet-800 border-violet-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-rose-100 text-rose-800 border-rose-200',
  'bg-cyan-100 text-cyan-800 border-cyan-200',
  'bg-indigo-100 text-indigo-800 border-indigo-200',
  'bg-teal-100 text-teal-800 border-teal-200',
];

function getInitial(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return '?';
  const chars = Array.from(cleaned);
  return (chars[0] || '?').toUpperCase();
}

function getToneClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export function CustomerAvatar({ name, size = 'md' }: CustomerAvatarProps) {
  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
      ? 'w-11 h-11 text-base'
      : 'w-9 h-9 text-sm';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full border font-bold shrink-0 select-none ${sizeClass} ${getToneClass(
        name
      )}`}
    >
      {getInitial(name)}
    </span>
  );
}
