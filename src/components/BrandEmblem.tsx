import React from 'react';

interface BrandEmblemProps {
  size?: number;
  variant?: 'default' | 'inverse';
}

export const SalimBrandEmblem: React.FC<BrandEmblemProps> = ({size = 48, variant = 'default'}) => {
  const isInverse = variant === 'inverse';
  return (
    <div
      className={`shrink-0 rounded-xl bg-white overflow-hidden inline-flex items-center justify-center p-0.5 border ${
        isInverse ? 'border-slate-300 shadow-sm' : 'border-red-200/80 shadow-sm'
      }`}
      aria-label="شعار سليم للنقل — لخدمات النقل"
    >
      <img
        src="/salim-emblem.jpg"
        alt="شعار سليم لخدمات النقل"
        width={size}
        height={size}
        className="object-contain rounded-lg block"
      />
    </div>
  );
};
