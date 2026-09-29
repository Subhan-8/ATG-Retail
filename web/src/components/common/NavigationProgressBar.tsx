'use client';

import React, { useEffect, useState, useRef, useTransition } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

export function NavigationProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const timersRef = useRef<NodeJS.Timeout[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  };

  const startProgress = () => {
    clearTimers();
    setVisible(true);
    setProgress(20);

    const t1 = setTimeout(() => {
      setProgress(50);
    }, 120);

    const t2 = setTimeout(() => {
      setProgress(75);
    }, 350);

    const t3 = setTimeout(() => {
      setProgress(88);
    }, 800);

    timersRef.current = [t1, t2, t3];
  };

  const completeProgress = () => {
    clearTimers();
    setProgress(100);

    const t1 = setTimeout(() => {
      setVisible(false);
      const t2 = setTimeout(() => {
        setProgress(0);
      }, 200);
      timersRef.current.push(t2);
    }, 250);

    timersRef.current.push(t1);
  };

  // Complete progress whenever the route or search params change
  useEffect(() => {
    completeProgress();
    return () => clearTimers();
  }, [pathname, searchParams]);

  // Intercept all link clicks and history popstates
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      // Ignore right clicks or clicks with modifier keys
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
        return;
      }

      const target = (e.target as HTMLElement).closest('a');
      if (!target) return;

      const href = target.getAttribute('href');
      const targetAttr = target.getAttribute('target');

      // Ignore external or target="_blank"
      if (!href || targetAttr === '_blank' || href.startsWith('mailto:') || href.startsWith('tel:')) {
        return;
      }

      // Ignore anchor links on the same page
      if (href.startsWith('#')) return;

      try {
        const url = new URL(href, window.location.href);
        const currentUrl = new URL(window.location.href);

        // Check if internal origin
        if (url.origin === currentUrl.origin) {
          // If navigating to different page or different search params, start progress bar
          if (url.pathname !== currentUrl.pathname || url.search !== currentUrl.search) {
            startProgress();
          }
        }
      } catch {
        // Fallback for relative paths
        if (href.startsWith('/')) {
          startProgress();
        }
      }
    };

    const handlePopState = () => {
      startProgress();
    };

    const handleCustomStart = () => {
      startProgress();
    };

    const handleCustomComplete = () => {
      completeProgress();
    };

    document.addEventListener('click', handleDocumentClick, true);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('atg:nav-start', handleCustomStart);
    window.addEventListener('atg:nav-complete', handleCustomComplete);

    return () => {
      document.removeEventListener('click', handleDocumentClick, true);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('atg:nav-start', handleCustomStart);
      window.removeEventListener('atg:nav-complete', handleCustomComplete);
      clearTimers();
    };
  }, []);

  if (!visible && progress === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 z-[99999] pointer-events-none transition-opacity duration-200"
      style={{ opacity: visible ? 1 : 0 }}
    >
      <div
        className="h-[3px] bg-gradient-to-r from-[#B36B4F] via-[#D97706] to-[#B36B4F] shadow-[0_0_10px_rgba(179,107,79,0.7),0_0_5px_rgba(217,119,6,0.5)] transition-all ease-out"
        style={{
          width: `${progress}%`,
          transitionDuration: progress === 100 ? '150ms' : progress === 0 ? '0ms' : '300ms',
        }}
      >
        {/* Glowing tip */}
        <div className="absolute right-0 top-0 bottom-0 w-20 bg-white/40 blur-[2px]" />
      </div>
    </div>
  );
}
