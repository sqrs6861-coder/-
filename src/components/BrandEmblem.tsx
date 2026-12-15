import React from 'react';

interface BrandEmblemProps {
  size?: number;
  variant?: 'default' | 'inverse';
}

export const SalimBrandEmblem: React.FC<BrandEmblemProps> = ({size = 48, variant = 'default'}) => {
  const isInverse = variant === 'inverse';
  return (
    <div
      style={{width: size, height: size}}
      className={`shrink-0 rounded-xl bg-white overflow-hidden flex items-center justify-center p-1 border ${
        isInverse ? 'border-slate-300 shadow-sm' : 'border-red-200/80 shadow-sm'
      }`}
      aria-label="شعار سليم للنقل — لخدمات النقل"
    >
      <img
        src="/salim-logo.png"
        alt="شعار سليم لخدمات النقل"
        className="w-full h-full object-contain"
      />
    </div>
  );
};
