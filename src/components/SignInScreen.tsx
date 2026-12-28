import React, { useState } from 'react';
import { ArrowLeft, Code2, Download, ExternalLink, Headphones, Lock, Mail, User as UserIcon, Users } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { useAuth } from '../hooks/useAuth';

interface SignInScreenProps {
  onOpenInstallGuide: () => void;
  onOpenPrivacy: () => void;
  onBackToWebsite?: () => void;
  isInstallable: boolean;
  onTriggerInstall: () => void;
}

export const SignInScreen: React.FC<SignInScreenProps> = ({
  onOpenInstallGuide,
  onOpenPrivacy,
  onBackToWebsite,
  isInstallable,
  onTriggerInstall,
}) => {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signingIn,
    authError,
    authNotice,
    clearAuthMessages,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next);
    clearAuthMessages();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    if (mode === 'signup') {
      await signUpWithEmail(displayName, email, password);
    } else {
      await signInWithEmail(email, password);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#0D1117] text-[#E6EDF3]">
      <div className="mx-auto grid min-h-[100dvh] max-w-[1440px] grid-cols-1 items-stretch lg:grid-cols-12">
        {/* Left Auth Column */}
        <div className="flex flex-col justify-between px-5 py-7 sm:px-12 sm:py-10 lg:col-span-5 lg:px-14 lg:py-12">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src="/src/assets/images/ddcsas_app_logo_1798458991224.jpg"
                alt="DDCSAS"
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-xl object-cover"
              />
              <div className="min-w-0">
                <span className="block font-display text-base font-semibold leading-tight tracking-tight text-[#E6EDF3]">
                  DDCSAS
                </span>
                <span className="block text-[11px] leading-tight text-[#9BA8B8]">
                  Unity Code & Voice Studio
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {onBackToWebsite && (
                <button
                  type="button"
                  onClick={onBackToWebsite}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[#263040] bg-[#0D1117] px-3 text-xs font-medium text-[#9BA8B8] transition-colors hover:bg-[#1A222E] hover:text-[#E6EDF3]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Website</span>
                </button>
              )}
              <button
                type="button"
                onClick={isInstallable ? onTriggerInstall : onOpenInstallGuide}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[#263040] bg-[#141A23] px-3 text-xs font-medium text-[#E6EDF3] transition-colors hover:bg-[#1A222E]"
              >
                <Download className="h-3.5 w-3.5 text-[#4B8BF5]" />
                Install
              </button>
            </div>
          </div>

          <div className="my-8 max-w-md lg:my-10">
            <h1 className="font-display text-[clamp(1.75rem,3.1vw,2.65rem)] font-semibold leading-[1.15] tracking-tight text-[#E6EDF3] [text-wrap:balance]">
              Build Unity games together from anywhere.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#9BA8B8]">
              Sign in once on Android or Windows—your session stays saved automatically while you share scripts, talk on voice, and generate Unity C# with the assistant.
            </p>

            {/* Sign-in / Create account segmented switcher */}
            <div className="mt-6 rounded-xl border border-[#263040] bg-[#141A23] p-4">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0D1117] p-1">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className={`h-9 rounded-md text-xs font-medium transition-colors ${
                    mode === 'signin'
                      ? 'bg-[#1A222E] text-[#E6EDF3]'
                      : 'text-[#6E7D90] hover:text-[#E6EDF3]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`h-9 rounded-md text-xs font-medium transition-colors ${
                    mode === 'signup'
                      ? 'bg-[#1A222E] text-[#E6EDF3]'
                      : 'text-[#6E7D90] hover:text-[#E6EDF3]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {authError && (
                <div className="mt-3 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs leading-relaxed text-[#FCA5A5]">
                  <p>{authError}</p>
                  {authError.includes('not enabled yet') && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <a
                        href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#FCA5A5]/40 bg-[#0D1117]/60 px-2.5 py-1 text-[11px] font-medium text-[#FEE2E2] hover:bg-[#0D1117]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Open Firebase Console
                      </a>
                      <button
                        type="button"
                        disabled={signingIn}
                        onClick={() => void signInWithGoogle()}
                        className="inline-flex min-h-[34px] items-center rounded-md bg-[#4B8BF5] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#60A0FF] disabled:opacity-60"
                      >
                        Use Google Now
                      </button>
                    </div>
                  )}
                </div>
              )}

              {authNotice && (
                <div className="mt-3 rounded-lg border border-[#4B8BF5]/40 bg-[#4B8BF5]/10 p-2.5 text-xs leading-relaxed text-[#BFDBFE]">
                  {authNotice}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="mt-3.5 space-y-3">
                {mode === 'signup' && (
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7D90]" />
                    <input
                      type="text"
                      required
                      maxLength={80}
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your gamer / dev name"
                      className="h-11 w-full rounded-lg border border-[#263040] bg-[#0D1117] pl-9 pr-3 text-sm text-[#E6EDF3] outline-none placeholder:text-[#6E7D90] focus:border-[#4B8BF5]"
                    />
                  </div>
                )}

                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7D90]" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="h-11 w-full rounded-lg border border-[#263040] bg-[#0D1117] pl-9 pr-3 text-sm text-[#E6EDF3] outline-none placeholder:text-[#6E7D90] focus:border-[#4B8BF5]"
                  />
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7D90]" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Password (min 6 chars)' : 'Password'}
                    className="h-11 w-full rounded-lg border border-[#263040] bg-[#0D1117] pl-9 pr-3 text-sm text-[#E6EDF3] outline-none placeholder:text-[#6E7D90] focus:border-[#4B8BF5]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#4B8BF5] px-4 text-sm font-medium text-white transition-colors hover:bg-[#60A0FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B8BF5] disabled:opacity-60"
                >
                  {signingIn
                    ? mode === 'signup'
                      ? 'Creating account...'
                      : 'Signing in...'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Sign In'}
                </button>

                {mode === 'signin' && (
                  <div className="text-right">
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void sendPasswordReset(email)}
                      className="text-xs text-[#79B8FF] hover:text-[#BFDBFE] disabled:opacity-50"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
              </form>

              <div className="my-3.5 flex items-center gap-3 text-[11px] text-[#6E7D90]">
                <span className="h-px flex-1 bg-[#263040]" />
                <span>or</span>
                <span className="h-px flex-1 bg-[#263040]" />
              </div>

              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={signingIn}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#263040] bg-[#0D1117] px-4 text-sm font-medium text-[#E6EDF3] transition-colors hover:bg-[#1A222E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B8BF5] disabled:opacity-60"
              >
                Continue with Google
              </button>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-3 border-t border-[#263040] pt-6 sm:grid-cols-3 lg:grid-cols-1">
              <div className="flex items-start gap-2.5">
                <Code2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4B8BF5]" />
                <p className="text-xs leading-relaxed text-[#9BA8B8]">
                  <span className="font-medium text-[#E6EDF3]">Shared Unity Scripts</span> — Edit C# together and sync to Windows folders.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-[#4B8BF5]" />
                <p className="text-xs leading-relaxed text-[#9BA8B8]">
                  <span className="font-medium text-[#E6EDF3]">Auto-Clean Voice Chat</span> — Live audio with fast disconnect recovery.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#4B8BF5]" />
                <p className="text-xs leading-relaxed text-[#9BA8B8]">
                  <span className="font-medium text-[#E6EDF3]">Fast Unity Assistant</span> — Streaming C# script generator and bug helper.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E7D90]">
            <span>DDCSAS v1.2 · Android & Windows installable web app</span>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="underline decoration-[#263040] underline-offset-4 transition-colors hover:text-[#E6EDF3]"
            >
              Privacy &amp; Terms
            </button>
          </div>
        </div>

        {/* Right Hero Artwork */}
        <div className="relative hidden overflow-hidden border-l border-[#263040] bg-[#0B0F15] lg:col-span-7 lg:block">
          <img
            src="/src/assets/images/scenebridge_studio_hero_1798451200325.jpg"
            alt="Dark developer desk with translucent 3D wireframe game environment"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0D1117]/75 via-transparent to-[#0D1117]/20" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D1117]/80 via-transparent to-transparent" />
        </div>
      </div>
    </div>
  );
};
