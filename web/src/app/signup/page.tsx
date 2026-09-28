'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Lock, Mail, User, Phone, ArrowRight, Eye, EyeOff, CheckCircle2 } from 'lucide-react';

const signupSchema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Please enter a valid email address'),
  phone: z.string().min(10, 'Valid 10-11 digit mobile number is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  terms: z.boolean().refine((val) => val === true, {
    message: 'You must accept the terms & privacy policy',
  }),
});

type SignupFormValues = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [signupSuccess, setSignupSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      terms: true,
    },
  });

  const onSubmit = async (data: SignupFormValues) => {
    setIsSubmitting(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 800));
      setSignupSuccess(true);
      setTimeout(() => {
        router.push('/shop');
      }, 1000);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-[#FAF8F5] min-h-screen py-10 px-4 sm:px-6 flex items-center justify-center pb-28 md:pb-16">
      <div className="w-full max-w-md bg-white rounded-3xl border border-stone-200 p-6 sm:p-9 shadow-xs">
        {/* Brand header */}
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
            Join the ATG Family
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Enjoy 10% off your inaugural order, priority event access & order tracking.
          </p>
        </div>

        {signupSuccess ? (
          <div className="text-center py-6 space-y-3">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 size={28} />
            </div>
            <h3 className="text-sm font-semibold text-stone-900">Welcome to ATG Kids</h3>
            <p className="text-xs text-stone-500">Creating your profile and redirecting...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Full Name
              </label>
              <div className="relative">
                <input
                  {...register('fullName')}
                  type="text"
                  placeholder="Ayesha Malik"
                  className="w-full text-xs pl-9 pr-3.5 py-3 rounded-xl border border-stone-200 bg-stone-50/60 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-stone-900"
                />
                <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              </div>
              {errors.fullName && (
                <p className="text-[11px] text-rose-600 mt-1">{errors.fullName.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Email Address
              </label>
              <div className="relative">
                <input
                  {...register('email')}
                  type="email"
                  placeholder="ayesha@example.com"
                  className="w-full text-xs pl-9 pr-3.5 py-3 rounded-xl border border-stone-200 bg-stone-50/60 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-stone-900"
                />
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              </div>
              {errors.email && (
                <p className="text-[11px] text-rose-600 mt-1">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Mobile Number
              </label>
              <div className="relative">
                <input
                  {...register('phone')}
                  type="tel"
                  placeholder="0300 1234567"
                  className="w-full text-xs pl-9 pr-3.5 py-3 rounded-xl border border-stone-200 bg-stone-50/60 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-stone-900"
                />
                <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              </div>
              {errors.phone && (
                <p className="text-[11px] text-rose-600 mt-1">{errors.phone.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Create Password
              </label>
              <div className="relative">
                <input
                  {...register('password')}
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 6 characters"
                  className="w-full text-xs pl-9 pr-10 py-3 rounded-xl border border-stone-200 bg-stone-50/60 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-stone-900"
                />
                <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {errors.password && (
                <p className="text-[11px] text-rose-600 mt-1">{errors.password.message}</p>
              )}
            </div>

            <div className="pt-1">
              <label className="flex items-start gap-2 text-xs text-stone-600 cursor-pointer">
                <input
                  type="checkbox"
                  {...register('terms')}
                  className="w-4 h-4 mt-0.5 rounded-sm border-stone-300 accent-stone-900"
                />
                <span className="leading-snug">
                  I agree to the{' '}
                  <span className="text-stone-900 underline">Terms of Service</span> and{' '}
                  <span className="text-stone-900 underline">Privacy Policy</span>.
                </span>
              </label>
              {errors.terms && (
                <p className="text-[11px] text-rose-600 mt-1">{errors.terms.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 px-6 rounded-xl bg-stone-900 text-white text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-stone-800 transition-colors shadow-sm disabled:opacity-50 cursor-pointer mt-3"
            >
              {isSubmitting ? (
                <span>Registering...</span>
              ) : (
                <>
                  <span>Create Account</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-stone-100 text-center text-xs text-stone-600">
          <span>Already have an account? </span>
          <Link href="/login" className="font-semibold text-stone-900 hover:underline">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
