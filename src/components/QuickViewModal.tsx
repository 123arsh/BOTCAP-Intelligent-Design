import React, { useEffect, useState } from 'react';
import { X, Plus, Minus, ZoomIn, ZoomOut, Truck, CheckCircle2, AlertTriangle } from 'lucide-react';
import { PRODUCTS, type ProductItem } from '../data/products';

interface QuickViewModalProps {
  product: ProductItem | null;
  stockById: Record<string, number>;
  priceById: Record<string, number>;
  onClose: () => void;
  onSelectProduct: (product: ProductItem) => void;
  onAddToCart: (product: ProductItem, quantity: number) => void;
}

export function QuickViewModal({
  product,
  stockById,
  priceById,
  onClose,
  onSelectProduct,
  onAddToCart,
}: QuickViewModalProps) {
  const [angleIdx, setAngleIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [qty, setQty] = useState(1);
  const [pinInput, setPinInput] = useState('');
  const [deliveryMsg, setDeliveryMsg] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    setAngleIdx(0);
    setZoomed(false);
    setQty(1);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const livePrice = priceById[product.id] ?? product.priceInr;
  const stock = stockById[product.id] ?? product.defaultStock;
  const savings = Math.max(0, product.mrpInr - livePrice);
  const savingsPct = Math.round((savings / product.mrpInr) * 100);
  const activeAngle = product.angles[angleIdx] || product.angles[0];

  const handlePincodeCheck = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim();
    if (!/^[0-9]{6}$/.test(clean)) {
      setPinError('Enter a valid 6-digit Indian pincode.');
      setDeliveryMsg(null);
      return;
    }
    setPinError(null);
    const metro = clean.startsWith('56') || clean.startsWith('40') || clean.startsWith('11') || clean.startsWith('60');
    setDeliveryMsg(
      metro
        ? `Estimated delivery in 2–3 business days to ${clean}.`
        : `Estimated delivery in 4–6 business days to ${clean}.`
    );
  };

  const specs = [
    { label: 'Capacity', value: `${product.capacityMl} ml` },
    { label: 'Material', value: '304 (18/8) Stainless Steel' },
    { label: 'Cold Retention', value: `${product.coldHours} hours` },
    { label: 'Hot Retention', value: `${product.hotHours} hours` },
    { label: 'Dimensions', value: `${product.diameterMm} × ${product.heightMm} mm` },
    { label: 'Weight', value: `${product.weightGrams} g` },
    { label: 'Seal', value: 'Dual-lip silicone ring' },
    { label: 'Warranty', value: '5 years structural' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0f1114]/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quickview-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[1000px] bg-[#fcfcfc] border border-[#eaeaea] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-[0_24px_60px_rgba(15,17,20,0.24)] max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-white/95 border border-[#eaeaea] flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Left: Multi-angle Gallery + Interactive Zoom */}
        <div className="lg:col-span-6 bg-[#eef0f3] flex flex-col">
          <div
            className="relative aspect-[4/5] lg:aspect-auto lg:flex-1 overflow-hidden cursor-zoom-in select-none"
            onClick={() => setZoomed((z) => !z)}
            onMouseMove={(e) => {
              if (!zoomed) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setZoomOrigin({
                x: ((e.clientX - rect.left) / rect.width) * 100,
                y: ((e.clientY - rect.top) / rect.height) * 100,
              });
            }}
            onMouseLeave={() => setZoomed(false)}
          >
            <img
              src={activeAngle.src}
              alt={`${product.name} ${activeAngle.label} view`}
              referrerPolicy="no-referrer"
              className={`w-full h-full transition-transform duration-200 ${activeAngle.objectClass}`}
              style={{
                transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                transform: zoomed ? 'scale(2)' : undefined,
              }}
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomed((z) => !z);
              }}
              aria-label={zoomed ? 'Zoom out image' : 'Zoom in image'}
              className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/92 border border-[#dedfe4] text-[12px] font-medium text-[#17191b] cursor-pointer"
            >
              {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
              <span>{zoomed ? 'Reset' : 'Zoom'}</span>
            </button>
          </div>

          {/* Angle selector thumbnails */}
          <div className="p-4 bg-[#f5f6f8] border-t border-[#e4e6eb] flex items-center gap-2.5">
            {product.angles.map((angle, idx) => (
              <button
                key={angle.label}
                type="button"
                onClick={() => {
                  setAngleIdx(idx);
                  setZoomed(false);
                }}
                className={`flex-1 py-2 px-3 rounded-lg text-[12px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  idx === angleIdx
                    ? 'bg-white border-[#315cff] text-[#17191b]'
                    : 'bg-transparent border-[#dcdde2] text-[#5d5e69] hover:bg-white'
                }`}
              >
                {angle.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Product Info, Colour Switcher, Stock, Delivery & Specs */}
        <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-[12px] font-mono-tabular text-[#5d5e69] uppercase tracking-[0.06em]">
              {product.capacityMl} ml · 304 Stainless Steel
            </p>
            <h2
              id="quickview-title"
              className="mt-1.5 text-[28px] font-bold tracking-[-0.03em] text-[#17191b]"
            >
              {product.name}
            </h2>

            {/* Price & discount */}
            <div className="mt-3 flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono-tabular text-[24px] font-semibold text-[#17191b]">
                ₹{livePrice}
              </span>
              {savings > 0 && (
                <>
                  <span className="font-mono-tabular text-[15px] text-[#777777] line-through">
                    ₹{product.mrpInr}
                  </span>
                  <span className="text-[12px] font-semibold text-[#1f7a4c]">
                    Save ₹{savings} ({savingsPct}% off)
                  </span>
                </>
              )}
            </div>
            <p className="mt-1 text-[12px] text-[#5d5e69]">
              Inclusive of GST · Use code <span className="font-mono-tabular font-semibold text-[#17191b]">BOTCAP10</span> for 10% off
            </p>

            {/* Stock availability */}
            <div className="mt-4 flex items-center gap-1.5 text-[13px] font-medium">
              {stock === 0 ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-[#ba1a1a]" aria-hidden="true" />
                  <span className="text-[#ba1a1a]">Currently out of stock</span>
                </>
              ) : stock <= 10 ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-[#b45309]" aria-hidden="true" />
                  <span className="text-[#92400e]">Low stock · {stock} left</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#1f7a4c]" aria-hidden="true" />
                  <span className="text-[#1f7a4c]">In stock · {stock} available</span>
                </>
              )}
            </div>

            <p className="mt-4 text-[14px] leading-[1.6] text-[#5d5e69]">
              {product.description}
            </p>

            {/* Available colours switcher */}
            <div className="mt-5">
              <p className="text-[12px] font-semibold text-[#17191b] mb-2">
                Colour: <span className="font-normal text-[#5d5e69]">{product.colorName}</span>
              </p>
              <div className="flex items-center gap-2.5">
                {PRODUCTS.map((p) => {
                  const active = p.id === product.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectProduct(p)}
                      aria-label={`View ${p.name} in ${p.colorName}`}
                      aria-pressed={active}
                      className={`w-8 h-8 rounded-full border cursor-pointer transition-transform ${
                        active
                          ? 'ring-2 ring-[#315cff] ring-offset-2 border-transparent scale-105'
                          : 'border-black/20 hover:scale-105'
                      }`}
                      style={{ backgroundColor: p.swatchHex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Delivery estimator */}
            <form onSubmit={handlePincodeCheck} className="mt-5 pt-5 border-t border-[#eaeaea]">
              <label
                htmlFor="pincode-check"
                className="flex items-center gap-1.5 text-[12px] font-semibold text-[#17191b] mb-2"
              >
                <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delivery availability (Free over ₹600)</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="pincode-check"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit pincode"
                  className="flex-1 px-3.5 py-2 rounded-lg border border-[#d4d4d4] bg-white text-[13px] font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#315cff]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg border border-[#d4d4d4] text-[12px] font-semibold text-[#17191b] hover:bg-[#f2f2f2] cursor-pointer whitespace-nowrap"
                >
                  Check
                </button>
              </div>
              {pinError && <p className="mt-1.5 text-[12px] text-[#ba1a1a]">{pinError}</p>}
              {deliveryMsg && <p className="mt-1.5 text-[12px] text-[#1f7a4c]">{deliveryMsg}</p>}
            </form>

            {/* Specifications */}
            <dl className="mt-5 divide-y divide-[#eaeaea] border-t border-b border-[#eaeaea]">
              {specs.map((row) => (
                <div key={row.label} className="py-2 flex items-center justify-between gap-4 text-[12px]">
                  <dt className="text-[#5d5e69]">{row.label}</dt>
                  <dd className="font-mono-tabular text-[#17191b] text-right">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Quantity + Add to Cart */}
          <div className="mt-6 flex items-center gap-3">
            <div className="inline-flex items-center border border-[#d4d4d4] rounded-full bg-white">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-10 h-11 flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] rounded-l-full cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-8 text-center font-mono-tabular text-[14px] font-medium">
                {qty}
              </span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(Math.max(1, stock), q + 1))}
                aria-label="Increase quantity"
                className="w-10 h-11 flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] rounded-r-full cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              disabled={stock === 0}
              onClick={() => {
                onAddToCart(product, qty);
                onClose();
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-6 rounded-full bg-[#315cff] text-white text-[14px] font-semibold hover:bg-[#2449db] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{stock === 0 ? 'Out of Stock' : `Add to Cart — ₹${livePrice * qty}`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
