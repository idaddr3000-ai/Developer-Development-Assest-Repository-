import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { extractErrorMessage } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: extractErrorMessage(error),
    };
  }

  componentDidCatch(error: unknown): void {
    console.error('Unhandled application error:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0D1117] p-6 text-[#E6EDF3]">
        <div className="w-full max-w-md rounded-xl border border-[#263040] bg-[#141A23] p-6">
          <div className="flex items-center gap-3 text-[#E5A00D]">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h1 className="font-display text-lg font-semibold text-[#E6EDF3]">
              Something interrupted DDCSAS
            </h1>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[#9BA8B8]">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#4B8BF5] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#60A0FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B8BF5]"
          >
            <RotateCcw className="h-4 w-4" />
            Reload Studio
          </button>
        </div>
      </div>
    );
  }
}
