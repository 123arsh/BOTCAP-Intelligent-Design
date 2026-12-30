import React, { useEffect } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import type { ProductItem } from '../data/products';

export interface BagLineItem {
  product: ProductItem;
  quantity: number;
}

interface BagDrawerProps {
  isOpen: boolean;
  items: BagLineItem[];
  priceById: Record<string, number>;
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onProceedToCheckout: () => void;
}

const FREE_SHIPPING_THRESHOLD = 600;
const FLAT_SHIPPING_INR = 49;

export function BagDrawer({
  isOpen,
  items,
  priceById,
  onClose,
  onUpdateQty,
  onRemove,
  onProceedToCheckout,
}: BagDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const subtotal = items.reduce(
    (sum, item) => sum + (priceById[item.product.id] ?? item.product.priceInr) * item.quantity,
    0
  );
  const shipping = subtotal === 0 || subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_INR;
  const total = subtotal + shipping;
  const remainingForFreeShip = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0f1114]/55"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Cart"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-[420px] h-full bg-[#fcfcfc] border-l border-[#eaeaea] flex flex-col shadow-[-16px_0_48px_rgba(15,17,20,0.14)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-[#eaeaea] flex items-center justify-between">
          <div>
            <h2 className="text-[18px] font-semibold text-[#17191b]">Your Cart</h2>
            <p className="text-[12px] font-mono-tabular text-[#5d5e69]">
              {items.reduce((a, i) => a + i.quantity, 0)} item(s) · INR
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <p className="text-[16px] font-semibold text-[#17191b]">Your cart is empty</p>
              <p className="mt-2 text-[14px] text-[#5d5e69] max-w-[240px]">
                Choose a precision stainless-steel finish from the store to begin.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 px-5 py-2.5 rounded-full border border-[#d4d4d4] text-[#17191b] text-[13px] font-semibold hover:bg-[#f2f2f2] transition-colors cursor-pointer"
              >
                Browse Store
              </button>
            </div>
          ) : (
            <>
              {remainingForFreeShip > 0 ? (
                <p className="mb-4 px-3.5 py-2 rounded-lg bg-[#f2f4f8] text-[12px] text-[#424a5e]">
                  Add <span className="font-mono-tabular font-semibold">₹{remainingForFreeShip}</span> more for free shipping.
                </p>
              ) : (
                <p className="mb-4 px-3.5 py-2 rounded-lg bg-[#f0f7f3] text-[12px] text-[#1f5e3b]">
                  Complimentary shipping unlocked.
                </p>
              )}

              <ul className="divide-y divide-[#eaeaea]">
                {items.map(({ product, quantity }) => {
                  const unitPrice = priceById[product.id] ?? product.priceInr;
                  return (
                    <li key={product.id} className="py-5 flex gap-4">
                      <div className="w-20 h-24 rounded-xl overflow-hidden bg-[#eef0f3] shrink-0">
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full ${product.imageObjectClass}`}
                        />
                      </div>
                      <div className="flex-1 flex flex-col justify-between min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[15px] font-semibold text-[#17191b] truncate">
                              {product.name}
                            </p>
                            <p className="text-[12px] text-[#5d5e69]">
                              {product.colorName} · {product.edition}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemove(product.id)}
                            aria-label={`Remove ${product.name}`}
                            className="text-[#8a8d96] hover:text-[#ba1a1a] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between pt-3">
                          <div className="inline-flex items-center border border-[#eaeaea] rounded-full">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, -1)}
                              aria-label="Decrease quantity"
                              className="w-8 h-8 flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] rounded-l-full cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center font-mono-tabular text-[13px]">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, 1)}
                              aria-label="Increase quantity"
                              className="w-8 h-8 flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] rounded-r-full cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="font-mono-tabular text-[14px] font-medium text-[#17191b]">
                            ₹{unitPrice * quantity}
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {items.length > 0 && (
          <div className="p-6 border-t border-[#eaeaea] bg-[#f7f7f7]">
            <div className="space-y-1.5 text-[13px] mb-4">
              <div className="flex items-center justify-between">
                <span className="text-[#5d5e69]">Subtotal</span>
                <span className="font-mono-tabular text-[#17191b]">₹{subtotal}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5d5e69]">Shipping</span>
                <span className="font-mono-tabular text-[#17191b]">
                  {shipping === 0 ? 'Free' : `₹${shipping}`}
                </span>
              </div>
              <div className="pt-2 border-t border-[#e3e5e8] flex items-center justify-between text-[16px] font-semibold">
                <span className="text-[#17191b]">Estimated Total</span>
                <span className="font-mono-tabular text-[#17191b]">₹{total}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onProceedToCheckout}
              className="w-full py-3.5 rounded-full bg-[#315cff] text-white text-[14px] font-semibold hover:bg-[#2449db] transition-colors cursor-pointer"
            >
              Checkout (Guest or Account) — ₹{total}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
