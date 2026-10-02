'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence, useDragControls, useReducedMotion, type PanInfo } from 'framer-motion';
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

// Critically damped: quick, settles without overshoot (feels native rather than bouncy)
const SPRING = { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 } as const;
const CLOSE_DISTANCE = 110; // px dragged before release closes the drawer
const CLOSE_VELOCITY = 500; // or a quick flick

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
  const dragControls = useDragControls();
  const reduceMotion = useReducedMotion();

  // Lock page scroll while open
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

  const isBottom = position === 'bottom';
  const offscreen = isBottom ? { y: '100%' } : position === 'left' ? { x: '-100%' } : { x: '100%' };
  const onscreen = isBottom ? { y: 0 } : { x: 0 };

  // Swipe-to-dismiss, started only from the handle/header so inner lists still scroll normally
  const dragProps = isBottom
    ? { drag: 'y' as const, dragElastic: { top: 0, bottom: 0.7 } }
    : position === 'left'
      ? { drag: 'x' as const, dragElastic: { left: 0.7, right: 0 } }
      : { drag: 'x' as const, dragElastic: { left: 0, right: 0.7 } };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    const d = isBottom ? info.offset.y : position === 'left' ? -info.offset.x : info.offset.x;
    const v = isBottom ? info.velocity.y : position === 'left' ? -info.velocity.x : info.velocity.x;
    if (d > CLOSE_DISTANCE || v > CLOSE_VELOCITY) onClose();
  };

  const startDrag = (e: React.PointerEvent) => dragControls.start(e);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.25, ease: 'easeOut' }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40"
            aria-hidden="true"
          />

          <motion.div
            initial={offscreen}
            animate={onscreen}
            exit={offscreen}
            transition={reduceMotion ? { duration: 0 } : SPRING}
            {...dragProps}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0, left: 0, right: 0 }}
            dragMomentum={false}
            onDragEnd={handleDragEnd}
            className={cn(
              'relative z-10 bg-canvas flex flex-col will-change-transform',
              isBottom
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
            {isBottom && (
              <div onPointerDown={startDrag} className="pt-2.5 pb-1 flex justify-center cursor-grab touch-none" aria-hidden="true">
                <div className="w-10 h-1 bg-line-strong rounded-full" />
              </div>
            )}

            {(title || showCloseButton) && (
              <div
                onPointerDown={startDrag}
                className="pl-5 pr-3 h-14 shrink-0 flex items-center justify-between border-b border-line touch-none select-none"
              >
                <div className="min-w-0">
                  {title && <h2 className="text-[16px] font-semibold truncate">{title}</h2>}
                  {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
                </div>
                {showCloseButton && (
                  <button
                    onClick={onClose}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="w-11 h-11 flex items-center justify-center text-ink-soft"
                    aria-label="Close"
                  >
                    <X size={20} strokeWidth={1.7} />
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
