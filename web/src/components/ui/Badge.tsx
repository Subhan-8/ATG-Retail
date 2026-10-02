import React from 'react';
import { cn } from '@/lib/utils';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'new' | 'sale' | 'low-stock' | 'sold-out' | 'neutral' | 'accent';
  children: React.ReactNode;
}

export function Badge({ variant = 'neutral', className, children, ...props }: BadgeProps) {
  const variants = {
    new: 'bg-white/95 text-neutral-900 border border-neutral-200/80 shadow-xs',
    sale: 'bg-ink text-white font-semibold',
    'low-stock': 'bg-[#FFF2EE] text-accent border border-[#FCDDD5]',
    'sold-out': 'bg-[#E5E7EB] text-[#6B7280]',
    neutral: 'bg-surface text-neutral-700',
    accent: 'bg-[#E8EFF5] text-[#2C5282]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center text-[10px] tracking-wider uppercase font-semibold px-2.5 py-0.5 rounded-full',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
