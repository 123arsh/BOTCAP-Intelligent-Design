import React, { useState } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import type { ProductItem } from '../data/products';

interface ProductCardProps {
  product: ProductItem;
  price?: number;
  stock?: number;
  onQuickView: (product: ProductItem) => void;
  onAddToBag: (product: ProductItem) => void;
}

export function ProductCard({
  product,
  price,
  stock,
  onQuickView,
  onAddToBag,
}: ProductCardProps) {
  const [tilt, setTilt] = useState({ rotateX: 0, rotateY: 0, imgShiftX: 0 });
  const [imgError, setImgError] = useState(false);

  const livePrice = price ?? product.priceInr;
  const liveStock = stock ?? product.defaultStock;
  const savings = Math.max(0, product.mrpInr - livePrice);
  const savingsPct = Math.round((savings / product.mrpInr) * 100);
  const outOfStock = liveStock <= 0;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rotateX: -py * 8,
      rotateY: px * 10,
      imgShiftX: px * 8,
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rotateX: 0, rotateY: 0, imgShiftX: 0 });
  };

  return (
    <article
      className="group flex flex-col h-full bg-[#fcfcfc] border border-[#eaeaea] rounded-2xl overflow-hidden transition-colors duration-200 hover:border-[#cfd2d8]"
      style={{ perspective: '1000px' }}
    >
      {/* Visual Frame with subtle 3D rotation on hover */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onQuickView(product)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onQuickView(product);
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        aria-label={`Inspect ${product.name} ${product.edition}`}
        className="relative aspect-[3/4] bg-[#eef0f3] overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#315cff]"
      >
        <div
          className="w-full h-full transition-transform duration-200 ease-out"
          style={{
            transform: `rotateX(${tilt.rotateX}deg) rotateY(${tilt.rotateY}deg) scale(${
              tilt.rotateY !== 0 || tilt.rotateX !== 0 ? 1.03 : 1
            })`,
            transformStyle: 'preserve-3d',
          }}
        >
          {!imgError ? (
            <img
              src={product.imageUrl}
              alt={`${product.name} stainless steel bottle in ${product.colorName}`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className={`w-full h-full transition-transform duration-500 ease-out ${product.imageObjectClass}`}
              style={{
                transform: `translateX(${tilt.imgShiftX}px)`,
              }}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#f3f4f6] to-[#e5e7eb] text-[#5d5e69] p-8 text-center">
              <div
                className="w-16 h-40 rounded-full mb-4 shadow-inner"
                style={{ backgroundColor: product.swatchHex }}
              />
              <p className="text-sm font-semibold text-[#17191b]">{product.name}</p>
            </div>
          )}
        </div>

        {/* Subtle corner quick-inspect icon on hover */}
        <span
          aria-hidden="true"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 border border-[#eaeaea] flex items-center justify-center text-[#17191b] opacity-0 translate-y-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-y-0"
        >
          <ArrowUpRight className="w-4 h-4" />
        </span>
      </div>

      {/* Content zone */}
      <div className="flex flex-col flex-1 p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-[#17191b]">
              {product.name}
            </h3>
            <p className="mt-1 text-[13px] text-[#5d5e69] flex items-center gap-2">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                style={{ backgroundColor: product.swatchHex }}
                aria-hidden="true"
              />
              <span>{product.colorName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{product.edition}</span>
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="font-mono-tabular text-[17px] font-semibold text-[#17191b] whitespace-nowrap">
              ₹{livePrice}
            </p>
            {savings > 0 && (
              <p className="font-mono-tabular text-[11px] text-[#5d5e69] whitespace-nowrap">
                <span className="line-through">₹{product.mrpInr}</span>{' '}
                <span className="text-[#1f7a4c] font-semibold">{savingsPct}% off</span>
              </p>
            )}
          </div>
        </div>

        <p className="mt-4 text-[14px] leading-[1.6] text-[#5d5e69] flex-1">
          {product.tagline}
        </p>

        <p
          className={`mt-4 text-[12px] font-medium ${
            outOfStock
              ? 'text-[#ba1a1a]'
              : liveStock <= 10
              ? 'text-[#b45309]'
              : 'text-[#1f7a4c]'
          }`}
        >
          {outOfStock
            ? 'Currently out of stock'
            : liveStock <= 10
            ? `Low stock — ${liveStock} left`
            : 'In stock · Ready to ship'}
        </p>

        <div className="mt-3 pt-4 border-t border-[#eaeaea] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onQuickView(product)}
            className="text-[13px] font-medium text-[#5d5e69] hover:text-[#17191b] transition-colors cursor-pointer whitespace-nowrap"
          >
            View details
          </button>
          <button
            type="button"
            disabled={outOfStock}
            onClick={() => onAddToBag(product)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#315cff] focus-visible:ring-offset-2 ${
              outOfStock
                ? 'bg-[#e5e7eb] text-[#777777] cursor-not-allowed'
                : 'bg-[#17191b] text-white hover:bg-[#315cff] cursor-pointer'
            }`}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{outOfStock ? 'Sold out' : 'Add to cart'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
