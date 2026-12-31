import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: ''
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error'
    };
  }

  public componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Keep failure visible in DevTools while forwarding to the rotating file logger
    console.error('[ErrorBoundary]', error);
    try {
      window.gameModeApi?.logRendererError?.({
        message: error?.message || 'Unexpected rendering error',
        stack: error?.stack,
        componentStack: info?.componentStack ?? undefined
      });
    } catch {
      // Never throw inside ErrorBoundary
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#131317] border border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="font-mono text-xs uppercase tracking-wider text-red-400">
              UI Recovery
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              Something went wrong
            </h1>
            <p className="text-sm text-zinc-400 break-words">{this.state.message}</p>
            <button
              onClick={this.handleReload}
              className="rounded-xl bg-[#38bdf8] text-[#09090b] font-semibold text-sm px-5 py-2.5 cursor-pointer hover:brightness-110 transition"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
