'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  position?: 'right' | 'left' | 'bottom';
  children: React.ReactNode;
  className?: string;
  showCloseButton?: boolean;
}

export function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  position = 'right',
  children,
  className,
  showCloseButton = true,
}: DrawerProps) {
  // Lock body scroll while open
  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const offscreen =
    position === 'bottom' ? { y: '100%' } : position === 'left' ? { x: '-100%' } : { x: '100%' };
  const onscreen = position === 'bottom' ? { y: 0 } : { x: 0 };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40"
            aria-hidden="true"
          />

          <motion.div
            initial={offscreen}
            animate={onscreen}
            exit={offscreen}
            transition={{ type: 'tween', ease: [0.2, 0.8, 0.2, 1], duration: 0.28 }}
            className={cn(
              'relative z-10 bg-canvas flex flex-col',
              position === 'bottom'
                ? 'mt-auto w-full max-h-[88vh] rounded-t-2xl overflow-hidden pb-safe'
                : position === 'left'
                  ? 'mr-auto w-[86%] max-w-sm h-full'
                  : 'ml-auto w-full max-w-md h-full',
              className
            )}
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            {position === 'bottom' && (
              <div className="pt-2.5 flex justify-center">
                <div className="w-9 h-1 bg-line-strong rounded-full" />
              </div>
            )}

            {(title || showCloseButton) && (
              <div className="pl-5 pr-3 h-14 shrink-0 flex items-center justify-between border-b border-line">
                <div className="min-w-0">
                  {title && <h2 className="text-[15px] font-semibold truncate">{title}</h2>}
                  {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
                </div>
                {showCloseButton && (
                  <button onClick={onClose} className="w-11 h-11 flex items-center justify-center text-ink-soft" aria-label="Close">
                    <X size={20} strokeWidth={1.6} />
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
