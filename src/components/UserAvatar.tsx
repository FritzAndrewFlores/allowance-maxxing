interface UserAvatarProps {
  photoURL?: string | null
  name?: string | null
  email?: string | null
  size?: 'sm' | 'md' | 'lg'
  bordered?: boolean
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
}

export function UserAvatar({
  photoURL,
  name,
  email,
  size = 'sm',
  bordered = true,
}: UserAvatarProps) {
  const sizeCls = SIZE_CLASSES[size]
  const borderCls = bordered ? 'border border-zinc-700' : ''
  const initial = (name || email || 'U')[0]?.toUpperCase() || 'U'

  if (photoURL) {
    return (
      <img
        src={photoURL}
        alt={name || 'Account'}
        className={`${sizeCls} rounded-full ${borderCls} object-cover shrink-0`}
        referrerPolicy="no-referrer"
      />
    )
  }

  return (
    <div
      className={`${sizeCls} rounded-full bg-zinc-800 ${borderCls} flex items-center justify-center font-semibold text-zinc-200 shrink-0`}
    >
      {initial}
    </div>
  )
}
