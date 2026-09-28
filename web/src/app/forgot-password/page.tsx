'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Mail, ArrowRight, ArrowLeft, CheckCircle2 } from 'lucide-react';

const forgotSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

type ForgotFormValues = z.infer<typeof forgotSchema>;

export default function ForgotPasswordPage() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotFormValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (data: ForgotFormValues) => {
    setIsSubmitting(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 800));
      setIsSent(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-[#FAF8F5] min-h-screen py-10 px-4 sm:px-6 flex items-center justify-center pb-28 md:pb-16">
      <div className="w-full max-w-md bg-white rounded-3xl border border-stone-200 p-6 sm:p-9 shadow-xs">
        <div className="text-center mb-6">
          <Link href="/" className="inline-block">
            <span className="font-serif tracking-widest text-2xl font-bold text-slate-900 block">
              ATG <span className="text-xs font-sans tracking-widest text-[#B36B4F] align-super">KIDS</span>
            </span>
            <span className="text-[10px] tracking-widest uppercase text-stone-400 font-medium">
              Al-Touheed Garments
            </span>
          </Link>
          <h1 className="text-xl sm:text-2xl font-serif text-stone-900 font-semibold mt-4">
            Reset Password
          </h1>
          <p className="text-xs text-stone-500 mt-1 leading-relaxed">
            Enter your email address and we'll send a secure link to reset your account password.
          </p>
        </div>

        {isSent ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 size={28} />
            </div>
            <h3 className="text-sm font-semibold text-stone-900">Recovery Link Sent</h3>
            <p className="text-xs text-stone-500 leading-relaxed max-w-xs mx-auto">
              If an account exists with that email, a password reset link has been dispatched. Please inspect your inbox and spam folder.
            </p>
            <div className="pt-3">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 hover:underline"
              >
                <ArrowLeft size={13} />
                <span>Return to Sign In</span>
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Registered Email Address
              </label>
              <div className="relative">
                <input
                  {...register('email')}
                  type="email"
                  placeholder="parent@example.com"
                  className="w-full text-xs pl-9 pr-3.5 py-3 rounded-xl border border-stone-200 bg-stone-50/60 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-stone-900"
                />
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              </div>
              {errors.email && (
                <p className="text-[11px] text-rose-600 mt-1">{errors.email.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 px-6 rounded-xl bg-stone-900 text-white text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-stone-800 transition-colors shadow-sm disabled:opacity-50 cursor-pointer mt-2"
            >
              {isSubmitting ? (
                <span>Sending link...</span>
              ) : (
                <>
                  <span>Send Reset Link</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-stone-100 text-center text-xs text-stone-600">
          <Link href="/login" className="inline-flex items-center gap-1 font-semibold text-stone-900 hover:underline">
            <ArrowLeft size={12} />
            <span>Back to Sign In</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
