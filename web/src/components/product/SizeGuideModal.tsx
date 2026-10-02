'use client';

import React, { useState } from 'react';
import { X, Ruler } from 'lucide-react';

interface SizeGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SizeGuideModal({ isOpen, onClose }: SizeGuideModalProps) {
  const [unit, setUnit] = useState<'cm' | 'inches'>('inches');

  if (!isOpen) return null;

  const chartData = [
    { size: '0–3M', age: '0–3 Months', heightCm: '56–62', heightIn: '22–24.5', chestCm: '40–43', chestIn: '16–17', weight: '3.5–5.5 kg' },
    { size: '3–6M', age: '3–6 Months', heightCm: '62–68', heightIn: '24.5–27', chestCm: '43–45', chestIn: '17–18', weight: '5.5–7.5 kg' },
    { size: '6–12M', age: '6–12 Months', heightCm: '68–80', heightIn: '27–31.5', chestCm: '45–48', chestIn: '18–19', weight: '7.5–10 kg' },
    { size: '1–2Y', age: '1–2 Years', heightCm: '80–92', heightIn: '31.5–36', chestCm: '48–51', chestIn: '19–20', weight: '10–13 kg' },
    { size: '2–3Y', age: '2–3 Years', heightCm: '92–98', heightIn: '36–38.5', chestCm: '51–54', chestIn: '20–21.5', weight: '13–15 kg' },
    { size: '3–4Y', age: '3–4 Years', heightCm: '98–104', heightIn: '38.5–41', chestCm: '54–56', chestIn: '21.5–22', weight: '15–17 kg' },
    { size: '4–5Y', age: '4–5 Years', heightCm: '104–110', heightIn: '41–43.5', chestCm: '56–58', chestIn: '22–23', weight: '17–20 kg' },
    { size: '6–7Y', age: '6–7 Years', heightCm: '116–122', heightIn: '45.5–48', chestCm: '60–63', chestIn: '23.5–25', weight: '22–26 kg' },
    { size: '8–9Y', age: '8–9 Years', heightCm: '128–134', heightIn: '50.5–53', chestCm: '65–68', chestIn: '25.5–27', weight: '27–32 kg' },
    { size: '10–11Y', age: '10–11 Years', heightCm: '140–146', heightIn: '55–57.5', chestCm: '71–74', chestIn: '28–29', weight: '33–38 kg' },
    { size: '12–13Y', age: '12–13 Years', heightCm: '152–158', heightIn: '60–62', chestCm: '77–80', chestIn: '30.5–31.5', weight: '40–46 kg' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-scale-in">
        {/* Header */}
        <div className="p-5 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Ruler size={20} className="text-accent" />
            <h3 className="text-lg font-semibold text-neutral-900">Kids Sizing Guide</h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Unit Toggle & Instructions */}
        <div className="px-5 py-3 bg-surface border-b border-line flex items-center justify-between">
          <p className="text-xs text-neutral-600">
            Select child’s height and chest for optimal tailored fit.
          </p>
          <div className="flex border border-line rounded-full p-0.5 bg-white">
            <button
              onClick={() => setUnit('inches')}
              className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                unit === 'inches' ? 'bg-neutral-900 text-white' : 'text-neutral-600'
              }`}
            >
              Inches
            </button>
            <button
              onClick={() => setUnit('cm')}
              className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                unit === 'cm' ? 'bg-neutral-900 text-white' : 'text-neutral-600'
              }`}
            >
              CM
            </button>
          </div>
        </div>

        {/* Scrollable Table */}
        <div className="flex-1 overflow-y-auto p-5">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-neutral-500 uppercase tracking-wider text-[10px]">
                <th className="pb-2 font-semibold">Size</th>
                <th className="pb-2 font-semibold">Age Range</th>
                <th className="pb-2 font-semibold">Height</th>
                <th className="pb-2 font-semibold">Chest</th>
                <th className="pb-2 font-semibold">Weight</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-neutral-700">
              {chartData.map((row) => (
                <tr key={row.size} className="hover:bg-surface">
                  <td className="py-2.5 font-bold text-neutral-900">{row.size}</td>
                  <td className="py-2.5 text-neutral-500">{row.age}</td>
                  <td className="py-2.5">{unit === 'inches' ? `${row.heightIn} in` : `${row.heightCm} cm`}</td>
                  <td className="py-2.5">{unit === 'inches' ? `${row.chestIn} in` : `${row.chestCm} cm`}</td>
                  <td className="py-2.5 text-neutral-500">{row.weight}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-6 p-4 rounded-2xl bg-surface text-xs text-neutral-600 space-y-1">
            <p className="font-semibold text-neutral-900">💡 Fit Recommendation:</p>
            <p>If your child is between sizes, we recommend sizing up for comfortable room to grow.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
