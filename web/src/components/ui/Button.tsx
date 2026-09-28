import React, { ButtonHTMLAttributes, forwardRef } from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'whatsapp' | 'accent';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  isLoading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', isLoading, children, disabled, ...props }, ref) => {
    const baseStyles = 'inline-flex items-center justify-center font-medium rounded-full transition-all duration-200 select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2';

    const variants = {
      primary: 'bg-slate-900 text-white hover:bg-slate-800 shadow-sm hover:shadow',
      secondary: 'bg-[#F3EFE8] text-slate-900 hover:bg-[#EAE4DC]',
      outline: 'border border-[#E5E0D8] text-slate-800 hover:bg-[#F9F7F3] hover:border-slate-300',
      ghost: 'text-slate-700 hover:bg-black/5',
      accent: 'bg-[#B36B4F] text-white hover:bg-[#9E5B41] shadow-sm',
      whatsapp: 'bg-[#25D366] text-white hover:bg-[#20BA5A] shadow-sm',
    };

    const sizes = {
      sm: 'text-xs px-3.5 py-1.5 min-h-[34px] gap-1.5',
      md: 'text-sm px-5 py-2.5 min-h-[44px] gap-2', // minimum 44px for thumb friendliness
      lg: 'text-base px-7 py-3.5 min-h-[50px] gap-2.5',
      icon: 'w-10 h-10 min-w-[40px] min-h-[40px] p-0 rounded-full',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        {...props}
      >
        {isLoading ? (
          <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
        ) : null}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
