import React, { useState, useEffect } from 'react';
import { toast, ToastItem } from '../lib/toast';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const unsubscribe = toast.subscribe((updated) => {
      setToasts(updated);
    });
    return unsubscribe;
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div 
      aria-live="polite"
      className="fixed top-[max(0.875rem,env(safe-area-inset-top))] sm:top-[max(1.25rem,env(safe-area-inset-top))] inset-x-0 z-[9999] flex flex-col items-center pointer-events-none px-3.5 sm:px-4 gap-2.5 max-w-md mx-auto"
    >
      {toasts.map((item) => {
        const isSuccess = item.type === 'success';
        const isError = item.type === 'error';
        const isWarning = item.type === 'warning';

        return (
          <div
            key={item.id}
            role="alert"
            className={`lg-toast-card pointer-events-auto w-full rounded-[22px] p-3.5 sm:p-4 flex items-start gap-3 text-white ${
              isSuccess
                ? 'border-emerald-400/50'
                : isError
                ? 'border-rose-400/55'
                : isWarning
                ? 'border-amber-400/50'
                : 'border-sky-400/45'
            }`}
          >
            {/* Status Icon with crisp contrast */}
            <div className="shrink-0 mt-0.5">
              {isSuccess && (
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              )}
              {isError && (
                <div className="w-6 h-6 rounded-full bg-rose-500/20 border border-rose-400/50 flex items-center justify-center text-rose-200">
                  <AlertCircle className="w-4 h-4" />
                </div>
              )}
              {isWarning && (
                <div className="w-6 h-6 rounded-full bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-200">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              )}
              {!isSuccess && !isError && !isWarning && (
                <div className="w-6 h-6 rounded-full bg-sky-500/20 border border-sky-400/50 flex items-center justify-center text-sky-200">
                  <Info className="w-4 h-4" />
                </div>
              )}
            </div>

            {/* Content Text */}
            <div className="flex-1 min-w-0 pr-1">
              {item.title && (
                <div className="text-xs font-bold text-white tracking-tight mb-0.5">
                  {item.title}
                </div>
              )}
              <div className="text-xs font-medium text-white/95 leading-relaxed break-words">
                {item.message}
              </div>
            </div>

            {/* Close Button */}
            <button
              type="button"
              onClick={() => toast.dismiss(item.id)}
              className="app-close-btn w-6 h-6 rounded-lg border border-white/15 bg-white/10 text-white/80 hover:text-white hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0 -mr-1 -mt-0.5"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
