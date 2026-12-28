import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Code2,
  Download,
  FolderSync,
  Headphones,
  Menu,
  Sparkles,
  Users,
  X,
} from 'lucide-react';

interface LandingWebsiteProps {
  onOpenSignIn: () => void;
  onOpenInstallGuide: () => void;
  onOpenPrivacy: () => void;
  isInstallable: boolean;
  onTriggerInstall: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'Does DDCSAS work on both Android phones and Windows PCs?',
    a: 'Yes. Open it in Chrome on Android or Edge/Chrome on Windows to install it like a regular app. On Windows you can also link a local Unity Assets/Scripts folder to sync C# files directly.',
  },
  {
    q: 'What happens if someone refreshes or leaves the voice call unexpectedly?',
    a: 'DDCSAS automatically clears their voice slot when the tab refreshes, closes, or goes silent in the background, so teammates never get stuck seeing ghost users or muted controls.',
  },
  {
    q: 'Can our scripts stay private to our team?',
    a: 'Yes. Each team server uses a private invite code. Only people who join your server can view its C# scripts, channels, and voice room. You only share scripts to Community Code when you choose to publish them.',
  },
  {
    q: 'How are accounts, emails, and voice audio protected?',
    a: 'Sign-in runs on Google Firebase Authentication. Your email is kept private and never displayed publicly. Voice audio streams peer-to-peer through WebRTC and is never recorded or saved.',
  },
  {
    q: 'Can I turn it into a downloadable Android .APK file?',
    a: 'Yes. Once your app link is published, click Install / Share inside DDCSAS to open the ready-to-use PWABuilder APK packager and download a signed Android installer.',
  },
];

export const LandingWebsite: React.FC<LandingWebsiteProps> = ({
  onOpenSignIn,
  onOpenInstallGuide,
  onOpenPrivacy,
  isInstallable,
  onTriggerInstall,
}) => {
  const [platformTab, setPlatformTab] = useState<'android' | 'windows'>('android');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handleInstallAction = () => {
    if (isInstallable) {
      onTriggerInstall();
    } else {
      onOpenInstallGuide();
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#0D1117] text-[#E6EDF3]">
      {/* Sticky Top Bar Contract: Brand wordmark — 4 nav links — 1 primary action */}
      <header className="sticky top-0 z-40 border-b border-[#263040] bg-[#0D1117]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-5 sm:px-8">
          <a
            href="#top"
            className="whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight text-[#E6EDF3]"
          >
            DDCSAS
          </a>

          <nav
            aria-label="Website navigation"
            className="hidden items-center gap-7 text-sm font-medium text-[#9BA8B8] md:flex"
          >
            <a
              href="#features"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#E6EDF3]"
            >
              Features
            </a>
            <a
              href="#servers"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#E6EDF3]"
            >
              Servers
            </a>
            <a
              href="#download"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#E6EDF3]"
            >
              Download
            </a>
            <a
              href="#faq"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#E6EDF3]"
            >
              FAQ
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenSignIn}
              className="inline-flex h-10 items-center justify-center whitespace-nowrap shrink-0 rounded-lg bg-[#4B8BF5] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#60A0FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B8BF5]"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#263040] text-[#E6EDF3] md:hidden"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-[#263040] bg-[#11161F] px-5 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {[
                { href: '#features', label: 'Features' },
                { href: '#servers', label: 'Servers' },
                { href: '#download', label: 'Download' },
                { href: '#faq', label: 'FAQ' },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileNavOpen(false)}
                  className="flex min-h-[44px] items-center text-sm font-medium text-[#CBD5E1] hover:text-white"
                >
                  {link.label}
                </a>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main id="top">
        {/* Hero Section: Asymmetric Split */}
        <section className="mx-auto max-w-[1200px] px-5 pb-12 pt-10 sm:px-8 sm:pt-14 lg:pb-16 lg:pt-16">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-medium tracking-wide text-[#79B8FF]">
                Unity Code · Team Servers · Live Voice
              </p>
              <h1 className="mt-4 font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-[#E6EDF3] [text-wrap:balance]">
                One studio for your Unity team to code and talk.
              </h1>
              <p className="mt-5 max-w-[54ch] text-base leading-relaxed text-[#9BA8B8]">
                DDCSAS keeps your C# scripts, private team channels, live voice calls, and Unity coding assistant together in one fast app built for Android phones and Windows PCs.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenSignIn}
                  className="inline-flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#4B8BF5] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#60A0FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B8BF5]"
                >
                  Open DDCSAS
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleInstallAction}
                  className="inline-flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-lg border border-[#263040] bg-[#141A23] px-5 py-2.5 text-sm font-medium text-[#E6EDF3] transition-colors hover:bg-[#1A222E]"
                >
                  <Download className="h-4 w-4 text-[#79B8FF]" />
                  Install App
                </button>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-[#263040] bg-[#141A23] lg:col-span-6">
              <div className="aspect-[16/10] h-full w-full lg:aspect-auto lg:min-h-[380px]">
                <img
                  src="/src/assets/images/scenebridge_studio_hero_1798451200325.jpg"
                  alt="Dark developer studio desk displaying a 3D wireframe game scene"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D1117]/65 via-transparent to-transparent" />
              </div>
            </div>
          </div>

          {/* Grounded 4-column overview strip below hero split */}
          <div className="mt-12 grid grid-cols-2 gap-6 border-t border-[#263040] pt-8 lg:grid-cols-4">
            <div>
              <p className="font-mono text-lg font-semibold text-[#E6EDF3] tabular-nums">
                4 Channels
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#9BA8B8]">
                Built-in #general, #scripts, #bugs, and #showcase per server.
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-[#E6EDF3] tabular-nums">
                6 Avatar Frames
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#9BA8B8]">
                Animated rings and live presence status synced to your profile.
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-[#E6EDF3] tabular-nums">
                2 AI Speeds
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#9BA8B8]">
                Switch between Fast and Smart streaming Unity C# generation.
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-[#E6EDF3] tabular-nums">
                Android &amp; PC
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#9BA8B8]">
                Installs directly from Chrome or Edge with optional .APK packaging.
              </p>
            </div>
          </div>
        </section>

        {/* Core Capabilities: Asymmetric Bento Grid */}
        <section
          id="features"
          className="border-t border-[#263040] bg-[#11161F]/60 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#79B8FF]">Core Capabilities</p>
              <h2 className="mt-2 font-display text-[clamp(1.65rem,3vw,2.4rem)] font-bold leading-tight tracking-tight text-[#E6EDF3] [text-wrap:balance]">
                Everything small game teams actually use while building.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* 01 Wide Feature with Image */}
              <article className="overflow-hidden rounded-2xl border border-[#263040] bg-[#141A23] lg:col-span-7">
                <div className="grid h-full grid-cols-1 sm:grid-cols-12">
                  <div className="flex flex-col justify-between p-6 sm:col-span-6">
                    <div>
                      <p className="font-mono text-xs text-[#79B8FF] tabular-nums">01.</p>
                      <h3 className="mt-2 font-display text-xl font-semibold text-[#E6EDF3]">
                        Shared Unity Code Studio
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-[#9BA8B8]">
                        Create, edit, import, and export C#, shader, and JSON files together in real time. Link your local Windows Assets/Scripts folder to write changes straight into Unity.
                      </p>
                    </div>
                    <div className="mt-6 flex items-center gap-2 text-xs text-[#CBD5E1]">
                      <FolderSync className="h-4 w-4 shrink-0 text-[#4B8BF5]" />
                      <span>Direct local folder sync on Edge &amp; Chrome</span>
                    </div>
                  </div>
                  <div className="relative bg-[#0D1117] sm:col-span-6">
                    <div className="aspect-[4/3] h-full w-full sm:aspect-auto">
                      <img
                        src="/src/assets/images/website_unity_collab_1798471387783.jpg"
                        alt="Laptop and Android smartphone showing dark code workspace"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>
                </div>
              </article>

              {/* 02 Tall Feature: AI Assistant */}
              <article className="flex flex-col justify-between rounded-2xl border border-[#263040] bg-[#141A23] p-6 lg:col-span-5">
                <div>
                  <p className="font-mono text-xs text-[#79B8FF] tabular-nums">02.</p>
                  <h3 className="mt-2 font-display text-xl font-semibold text-[#E6EDF3]">
                    Streaming Unity C# Assistant
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#9BA8B8]">
                    Ask for player controllers, inventory logic, or console bug fixes. Responses stream live with your project files as context and save into your room in one tap.
                  </p>
                </div>
                <div className="mt-6 flex items-center gap-2 border-t border-[#263040] pt-4 text-xs text-[#CBD5E1]">
                  <Sparkles className="h-4 w-4 shrink-0 text-[#4B8BF5]" />
                  <span>One-click Save to Project · Copy · Send to Unity</span>
                </div>
              </article>

              {/* 03 Community Code */}
              <article className="flex flex-col justify-between rounded-2xl border border-[#263040] bg-[#141A23] p-6 lg:col-span-5">
                <div>
                  <p className="font-mono text-xs text-[#79B8FF] tabular-nums">03.</p>
                  <h3 className="mt-2 font-display text-xl font-semibold text-[#E6EDF3]">
                    Public Community Code Library
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#9BA8B8]">
                    Publish reusable Unity scripts, filter by category, sort by Top or New, bookmark favorites, and fork any script directly into your own active team server.
                  </p>
                </div>
                <div className="mt-6 flex items-center gap-2 border-t border-[#263040] pt-4 text-xs text-[#CBD5E1]">
                  <Code2 className="h-4 w-4 shrink-0 text-[#4B8BF5]" />
                  <span>Browse · Like · Download .cs · Fork to Server</span>
                </div>
              </article>

              {/* 04 Wide Feature: Voice Room with Image */}
              <article className="overflow-hidden rounded-2xl border border-[#263040] bg-[#141A23] lg:col-span-7">
                <div className="grid h-full grid-cols-1 sm:grid-cols-12">
                  <div className="relative order-2 bg-[#0D1117] sm:order-1 sm:col-span-6">
                    <div className="aspect-[16/9] h-full w-full sm:aspect-auto">
                      <img
                        src="/src/assets/images/website_team_voice_1798471387594.jpg"
                        alt="Indie game developer wearing headphones at a dark workstation"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>
                  <div className="order-1 flex flex-col justify-between p-6 sm:order-2 sm:col-span-6">
                    <div>
                      <p className="font-mono text-xs text-[#79B8FF] tabular-nums">04.</p>
                      <h3 className="mt-2 font-display text-xl font-semibold text-[#E6EDF3]">
                        Auto-Clean Live Voice Rooms
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-[#9BA8B8]">
                        Peer-to-peer WebRTC voice chat built for unreliable mobile connections. Refreshing or closing the app removes your slot automatically, and Fix Audio resets your mic in one tap.
                      </p>
                    </div>
                    <div className="mt-6 flex items-center gap-2 text-xs text-[#CBD5E1]">
                      <Headphones className="h-4 w-4 shrink-0 text-[#4B8BF5]" />
                      <span>Mute · Deafen · Auto-disconnect cleanup</span>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Team Servers & Animated Avatars Spotlight */}
        <section id="servers" className="mx-auto max-w-[1200px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <p className="text-xs font-medium text-[#79B8FF]">Servers &amp; Profiles</p>
              <h2 className="mt-2 font-display text-[clamp(1.65rem,3vw,2.4rem)] font-bold leading-tight tracking-tight text-[#E6EDF3] [text-wrap:balance]">
                Create private servers with channels and animated avatars.
              </h2>
              <p className="mt-4 max-w-[54ch] text-sm leading-relaxed text-[#9BA8B8]">
                Every project doubles as a Discord-style team server. Share one invite code to bring teammates into organized text channels, live voice status, and a member roster where owners can update details or remove members anytime.
              </p>
              <div className="mt-6 space-y-3 border-t border-[#263040] pt-6 text-sm text-[#CBD5E1]">
                <div className="flex items-start gap-3">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#4B8BF5]" />
                  <span>Edit your display name, presence status, and pick from 6 animated avatar frames.</span>
                </div>
                <div className="flex items-start gap-3">
                  <Code2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4B8BF5]" />
                  <span>Owner Server Settings for renaming projects, setting Unity version, and moderation.</span>
                </div>
              </div>
            </div>

            {/* Clean Typographic Server Layout Preview */}
            <div className="overflow-hidden rounded-2xl border border-[#263040] bg-[#141A23] lg:col-span-6">
              <div className="flex items-center justify-between border-b border-[#263040] bg-[#11161F] px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/src/assets/images/ddcsas_app_logo_1798458991224.jpg"
                    alt="DDCSAS Logo"
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-lg object-cover"
                  />
                  <span className="font-display text-sm font-semibold text-[#E6EDF3]">
                    Skyfall Co-op
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#79B8FF]">Unity 6 (6000.0)</span>
              </div>
              <div className="grid grid-cols-1 divide-y divide-[#263040] sm:grid-cols-12 sm:divide-x sm:divide-y-0">
                <div className="space-y-1 p-4 text-xs sm:col-span-5">
                  <p className="px-2 pb-1 text-[11px] font-medium text-[#6E7D90]">Channels</p>
                  <p className="rounded-md bg-[#212E42] px-2.5 py-1.5 font-medium text-[#E6EDF3]">
                    # general
                  </p>
                  <p className="px-2.5 py-1.5 text-[#9BA8B8]"># scripts</p>
                  <p className="px-2.5 py-1.5 text-[#9BA8B8]"># bugs</p>
                  <p className="px-2.5 py-1.5 text-[#9BA8B8]"># showcase</p>
                  <p className="px-2 pt-3 pb-1 text-[11px] font-medium text-[#6E7D90]">Voice</p>
                  <p className="px-2.5 py-1.5 text-[#86EFAC]">Main Voice Room</p>
                </div>
                <div className="space-y-3 p-4 text-xs sm:col-span-7">
                  <div>
                    <p className="font-semibold text-[#E6EDF3]">Alex</p>
                    <p className="mt-0.5 leading-relaxed text-[#9BA8B8]">
                      Uploaded the updated PlayerMovement.cs into Assets/Scripts. Ready to test in voice!
                    </p>
                  </div>
                  <div className="border-t border-[#263040] pt-3">
                    <p className="font-semibold text-[#E6EDF3]">Maya</p>
                    <p className="mt-0.5 leading-relaxed text-[#9BA8B8]">
                      Synced straight into my Unity folder — jumping feels way smoother now.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Download / Install Section */}
        <section
          id="download"
          className="border-t border-[#263040] bg-[#11161F]/60 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-xl">
                <p className="text-xs font-medium text-[#79B8FF]">Get Started</p>
                <h2 className="mt-2 font-display text-[clamp(1.65rem,3vw,2.4rem)] font-bold leading-tight tracking-tight text-[#E6EDF3] [text-wrap:balance]">
                  Install on Android or Windows in under a minute.
                </h2>
              </div>

              <div className="inline-flex rounded-lg border border-[#263040] bg-[#0D1117] p-1">
                <button
                  type="button"
                  onClick={() => setPlatformTab('android')}
                  className={`min-h-[38px] rounded-md px-4 text-xs font-medium transition-colors ${
                    platformTab === 'android'
                      ? 'bg-[#212E42] text-[#E6EDF3]'
                      : 'text-[#9BA8B8] hover:text-[#E6EDF3]'
                  }`}
                >
                  Android / APK
                </button>
                <button
                  type="button"
                  onClick={() => setPlatformTab('windows')}
                  className={`min-h-[38px] rounded-md px-4 text-xs font-medium transition-colors ${
                    platformTab === 'windows'
                      ? 'bg-[#212E42] text-[#E6EDF3]'
                      : 'text-[#9BA8B8] hover:text-[#E6EDF3]'
                  }`}
                >
                  Windows PC
                </button>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
              {platformTab === 'android' ? (
                <>
                  <div className="rounded-xl border border-[#263040] bg-[#141A23] p-6">
                    <p className="font-mono text-xs text-[#79B8FF] tabular-nums">01.</p>
                    <h3 className="mt-2 text-base font-semibold text-[#E6EDF3]">
                      Open in Chrome
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#9BA8B8]">
                      Visit your published DDCSAS URL on any Android phone using Google Chrome.
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#263040] bg-[#141A23] p-6">
                    <p className="font-mono text-xs text-[#79B8FF] tabular-nums">02.</p>
                    <h3 className="mt-2 text-base font-semibold text-[#E6EDF3]">
                      Tap Install App
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#9BA8B8]">
                      Open the browser menu (⋮) and choose Install app. It opens full-screen right next to your other apps.
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#263040] bg-[#141A23] p-6">
                    <p className="font-mono text-xs text-[#79B8FF] tabular-nums">03.</p>
                    <h3 className="mt-2 text-base font-semibold text-[#E6EDF3]">
                      Optional .APK File
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#9BA8B8]">
                      Need a shareable APK for WhatsApp? Open Install / Share inside the app for the PWABuilder packager link.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-[#263040] bg-[#141A23] p-6">
                    <p className="font-mono text-xs text-[#79B8FF] tabular-nums">01.</p>
                    <h3 className="mt-2 text-base font-semibold text-[#E6EDF3]">
                      Open in Edge or Chrome
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#9BA8B8]">
                      Launch DDCSAS in Microsoft Edge or Google Chrome on Windows 10 or Windows 11.
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#263040] bg-[#141A23] p-6">
                    <p className="font-mono text-xs text-[#79B8FF] tabular-nums">02.</p>
                    <h3 className="mt-2 text-base font-semibold text-[#E6EDF3]">
                      Pin as Desktop App
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#9BA8B8]">
                      Click the Install icon inside the address bar to give DDCSAS its own taskbar window.
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#263040] bg-[#141A23] p-6">
                    <p className="font-mono text-xs text-[#79B8FF] tabular-nums">03.</p>
                    <h3 className="mt-2 text-base font-semibold text-[#E6EDF3]">
                      Link Your Unity Folder
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#9BA8B8]">
                      Connect Assets/Scripts inside the Studio to push and pull C# files directly with your team.
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenSignIn}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#4B8BF5] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#60A0FF]"
              >
                Create Account or Sign In
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleInstallAction}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#263040] bg-[#141A23] px-5 py-2.5 text-sm font-medium text-[#E6EDF3] transition-colors hover:bg-[#1A222E]"
              >
                <Download className="h-4 w-4 text-[#79B8FF]" />
                Install &amp; Share Guide
              </button>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-[900px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="text-center">
            <p className="text-xs font-medium text-[#79B8FF]">Common Questions</p>
            <h2 className="mt-2 font-display text-[clamp(1.65rem,3vw,2.25rem)] font-bold tracking-tight text-[#E6EDF3]">
              Before you launch your first server
            </h2>
          </div>

          <div className="mt-10 divide-y divide-[#263040] border-y border-[#263040]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex min-h-[58px] w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-[#E6EDF3] transition-colors hover:text-[#79B8FF]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#6E7D90] transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#79B8FF]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 pr-8 text-sm leading-relaxed text-[#9BA8B8]">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#263040] bg-[#0B0F15] py-10">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/ddcsas_app_logo_1798458991224.jpg"
              alt="DDCSAS"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg object-cover"
            />
            <div>
              <p className="font-display text-sm font-semibold text-[#E6EDF3]">DDCSAS</p>
              <p className="text-xs text-[#6E7D90]">
                Developer Development Assistant Repository
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#9BA8B8]">
            <a href="#features" className="hover:text-[#E6EDF3]">
              Features
            </a>
            <a href="#servers" className="hover:text-[#E6EDF3]">
              Servers
            </a>
            <a href="#download" className="hover:text-[#E6EDF3]">
              Download
            </a>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="hover:text-[#E6EDF3]"
            >
              Privacy &amp; Terms
            </button>
            <button
              type="button"
              onClick={onOpenSignIn}
              className="font-medium text-[#79B8FF] hover:text-white"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
