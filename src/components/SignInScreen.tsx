import { ArrowRight, BookOpen, Cloud, FolderKanban, RefreshCw } from 'lucide-react';
import { useState } from 'react';

interface SignInScreenProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
}

export function SignInScreen({ onSignIn, authError }: SignInScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [pending, setPending] = useState(false);

  const handleSignIn = async () => {
    setPending(true);
    try {
      await onSignIn();
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#0B0E14] dark:text-zinc-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="w-full border-b border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-[#0B0E14]/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-serif text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0"
          >
            Draftline
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            <a
              href="#tracking"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Word Tracking
            </a>
            <a
              href="#resources"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Resources
            </a>
            <a
              href="#backups"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Cloud Backups
            </a>
          </nav>

          <button
            type="button"
            onClick={handleSignIn}
            disabled={pending}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {pending ? 'Connecting...' : 'Sign In'}
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Split-Screen Editorial Hero */}
        <section className="max-w-6xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center py-2">
              <p className="text-xs font-medium tracking-wide text-zinc-500 dark:text-zinc-400">
                Personal Writing Studio · Word Analytics · Cloud Archive
              </p>
              <h1
                className="mt-4 font-serif text-4xl sm:text-5xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Measure every page, keep every draft within reach.
              </h1>
              <p className="mt-5 text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
                Track daily word output against custom goals, organize online links and offline
                source notes beside your manuscript, and sync timestamped cloud backups across
                every device in real time.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={pending}
                  className="inline-flex items-center gap-3 px-5 py-2.5 text-sm font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#131720] text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors whitespace-nowrap shadow-xs"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="w-4 h-4 shrink-0"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.05 1.15-3.11 0-5.75-2.1-6.69-4.93H1.3v3.1A12 12 0 0 0 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.31 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4.01-3.1Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.6l4.01 3.1C6.25 6.87 8.89 4.77 12 4.77Z"
                    />
                  </svg>
                  <span>{pending ? 'Signing in...' : 'Sign in with Google'}</span>
                  <ArrowRight className="w-4 h-4 text-zinc-400" />
                </button>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Private to your Google account · Syncs drafts &amp; Google Docs
                </span>
              </div>

              {authError && (
                <p className="mt-4 text-sm text-red-600 dark:text-red-400">
                  Sign-in notice: {authError}
                </p>
              )}
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-200 dark:bg-zinc-900">
                {!imgFailed ? (
                  <img
                    src="/src/assets/images/editorial_writing_desk_1796620187156.jpg"
                    alt="Writer's desk with open linen notebook, brass pen, hardcover book, and laptop by natural window light"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full lg:h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-zinc-100 to-zinc-200 dark:from-zinc-900 dark:to-zinc-800 text-center">
                    <BookOpen className="w-10 h-10 text-zinc-500 dark:text-zinc-400 mb-3" />
                    <p className="font-serif text-lg text-zinc-700 dark:text-zinc-200">
                      Draftline Writing Workspace
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Full-Width 3-Column Feature Row Below Hero Split */}
        <section className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#131720]">
          <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div id="tracking" className="space-y-2.5">
              <div className="flex items-center gap-2 text-zinc-900 dark:text-zinc-100 font-semibold text-sm">
                <FolderKanban className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Daily Goals & Visual Progress</span>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Set daily word targets and custom active writing days. Review 7-to-90 day output
                charts, rolling averages, and a 16-week consistency calendar.
              </p>
            </div>

            <div id="resources" className="space-y-2.5">
              <div className="flex items-center gap-2 text-zinc-900 dark:text-zinc-100 font-semibold text-sm">
                <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Online, Offline & Multi-Device Sync</span>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Store web citations alongside physical book shelf locations, local file paths, and
                research notes—updated live across desktop, tablet, and phone.
              </p>
            </div>

            <div id="backups" className="space-y-2.5">
              <div className="flex items-center gap-2 text-zinc-900 dark:text-zinc-100 font-semibold text-sm">
                <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Cloud Document Backups</span>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Draft directly in the manuscript editor with automatic word logging, immutable cloud
                version snapshots, one-click restore, and full Markdown/JSON export.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
