// The build points this at the real Privy sign-in, or at a stand-in when its packages are not installed.
declare module 'virtual:sign-in' {
  export const PrivySession: import('react').ComponentType<import('./session.tsx').Backstage>
}
