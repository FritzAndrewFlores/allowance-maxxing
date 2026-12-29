import type { User } from 'firebase/auth'
import { createContext, useContext } from 'react'
import type { UserProfile } from '../types'

export interface AuthContextValue {
  user: User | null
  profile: UserProfile | null
  authLoading: boolean
  profileLoading: boolean
  profileError: string | null
  error: string | null
  retryProfile: () => void
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
