import React, { useEffect, useState } from 'react';
import {
  X,
  Lock,
  Check,
  Smartphone,
  CreditCard,
  Landmark,
  ShieldCheck,
  AlertCircle,
  Tag,
} from 'lucide-react';
import type { BagLineItem } from './BagDrawer';
import { saveOrderReceipt, type User } from '../lib/firebase';
import { apiFetch } from '../lib/api';

interface CheckoutModalProps {
  isOpen: boolean;
  items: BagLineItem[];
  priceById: Record<string, number>;
  user: User | null;
  onClose: () => void;
  onOpenAuth: () => void;
  onPaymentComplete: () => void;
}

type PaymentMethod = 'upi' | 'card' | 'netbanking';

interface GatewayConfig {
  mode: 'live' | 'sandbox';
  keyId: string | null;
  currency: string;
}

interface QuoteResult {
  subtotalInr: number;
  discountInr: number;
  appliedPromo: string | null;
  shippingInr: number;
  totalInr: number;
}

interface FieldErrors {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  pincode?: string;
  upi?: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CheckoutModal({
  isOpen,
  items,
  priceById,
  user,
  onClose,
  onOpenAuth,
  onPaymentComplete,
}: CheckoutModalProps) {
  const [config, setConfig] = useState<GatewayConfig>({
    mode: 'sandbox',
    keyId: null,
    currency: 'INR',
  });

  // Preserve all form state across validation or payment failures
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [upiId, setUpiId] = useState('');

  // Promo code state (server-verified)
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [quote, setQuote] = useState<QuoteResult | null>(null);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{
    orderId: string;
    paymentRef: string;
    paymentStatus: string;
    totalInr: number;
    mode: 'live' | 'sandbox';
    savedToAccount: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (user?.displayName && !name) setName(user.displayName);
    if (user?.email && !email) setEmail(user.email);

    apiFetch('/api/payments/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: GatewayConfig | null) => {
        if (data && (data.mode === 'live' || data.mode === 'sandbox')) {
          setConfig(data);
        }
      })
      .catch(() => {});

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, user, onClose, name, email]);

  // Fetch authoritative server quote whenever cart or promo changes
  useEffect(() => {
    if (!isOpen || items.length === 0) return;
    apiFetch('/api/cart/quote', {
      method: 'POST',
      body: JSON.stringify({
        items: items.map((i) => ({ id: i.product.id, quantity: i.quantity })),
        promoCode: appliedPromo,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (res.ok) {
          setQuote(data as QuoteResult);
          setPromoError(null);
        } else if (appliedPromo) {
          setPromoError(data?.error || 'Promo code could not be applied.');
          setAppliedPromo('');
        }
      })
      .catch(() => {});
  }, [isOpen, items, appliedPromo]);

  if (!isOpen) return null;

  const fallbackSubtotal = items.reduce(
    (sum, i) => sum + (priceById[i.product.id] ?? i.product.priceInr) * i.quantity,
    0
  );
  const displaySubtotal = quote?.subtotalInr ?? fallbackSubtotal;
  const displayDiscount = quote?.discountInr ?? 0;
  const displayShipping =
    quote?.shippingInr ?? (fallbackSubtotal >= 600 || fallbackSubtotal === 0 ? 0 : 49);
  const displayTotal = quote?.totalInr ?? displaySubtotal - displayDiscount + displayShipping;

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setPromoError('Enter a promo code (e.g., BOTCAP10 or FIRST50).');
      return;
    }
    setPromoError(null);
    const res = await apiFetch('/api/cart/quote', {
      method: 'POST',
      body: JSON.stringify({
        items: items.map((i) => ({ id: i.product.id, quantity: i.quantity })),
        promoCode: code,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setPromoError(data?.error || 'Invalid promo code.');
      return;
    }
    setAppliedPromo(code);
    setQuote(data as QuoteResult);
  };

  const validateFields = (): boolean => {
    const errs: FieldErrors = {};
    if (name.trim().length < 2) errs.name = 'Enter your full name (at least 2 characters).';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Enter a valid email address.';
    if (!/^[6-9][0-9]{9}$/.test(phone.trim())) errs.phone = 'Enter a valid 10-digit Indian mobile number.';
    if (address.trim().length < 5) errs.address = 'Enter your street address, flat, or landmark.';
    if (city.trim().length < 2) errs.city = 'Enter your delivery city.';
    if (!/^[0-9]{6}$/.test(pincode.trim())) errs.pincode = 'Enter a valid 6-digit pincode.';
    if (config.mode === 'sandbox' && method === 'upi' && upiId.trim() && !upiId.includes('@')) {
      errs.upi = 'Enter a valid UPI ID (e.g., name@upi) or leave blank for test mode.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError(null);
    if (!validateFields()) return;

    setBusy(true);
    try {
      const orderRes = await apiFetch('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({ id: i.product.id, quantity: i.quantity })),
          promoCode: appliedPromo,
          shipping: {
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim(),
            address: address.trim(),
            city: city.trim(),
            pincode: pincode.trim(),
          },
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        setPaymentError(orderData?.error || 'Could not initialize payment order.');
        setBusy(false);
        return;
      }

      if (orderData.mode === 'live' && orderData.keyId) {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          setPaymentError('Unable to load Razorpay gateway. Please check your connection.');
          setBusy(false);
          return;
        }
        const rz = new window.Razorpay({
          key: orderData.keyId,
          amount: orderData.amountPaise,
          currency: 'INR',
          name: 'BOTCAP',
          description: orderData.itemsSummary,
          order_id: orderData.orderId,
          prefill: { name: name.trim(), email: email.trim(), contact: phone.trim() },
          theme: { color: '#315CFF' },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verifyRes = await apiFetch('/api/payments/verify', {
                method: 'POST',
                body: JSON.stringify({ mode: 'live', ...response }),
              });
              const verifyData = await verifyRes.json();
              if (!verifyRes.ok || !verifyData.verified) {
                setPaymentError(verifyData?.error || 'Payment signature verification failed.');
                return;
              }
              let saved = false;
              if (user?.emailVerified) {
                try {
                  await saveOrderReceipt(user, {
                    paymentRef: verifyData.paymentRef,
                    paymentMode: 'live',
                    paymentMethod: 'razorpay',
                    paymentStatus: 'paid',
                    totalInr: orderData.totalInr,
                    itemCount: orderData.itemCount,
                    itemsSummary: orderData.itemsSummary,
                    shippingName: name.trim(),
                    shippingCity: city.trim(),
                    shippingPincode: pincode.trim(),
                  });
                  saved = true;
                } catch {
                  saved = false;
                }
              }
              setReceipt({
                orderId: verifyData.orderId,
                paymentRef: verifyData.paymentRef,
                paymentStatus: 'PAID',
                totalInr: orderData.totalInr,
                mode: 'live',
                savedToAccount: saved,
              });
              onPaymentComplete();
            } finally {
              setBusy(false);
            }
          },
          modal: { ondismiss: () => setBusy(false) },
        });
        rz.open();
        return;
      }

      // Sandbox HMAC-verified test flow (no raw card details ever collected)
      const verifyRes = await apiFetch('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'sandbox',
          orderId: orderData.orderId,
          serverToken: orderData.serverToken,
          method,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.verified) {
        setPaymentError(verifyData?.error || 'Payment verification failed.');
        setBusy(false);
        return;
      }

      let saved = false;
      if (user?.emailVerified) {
        try {
          await saveOrderReceipt(user, {
            paymentRef: verifyData.paymentRef,
            paymentMode: 'sandbox',
            paymentMethod: verifyData.paymentMethod || method,
            paymentStatus: 'test_paid',
            totalInr: orderData.totalInr,
            itemCount: orderData.itemCount,
            itemsSummary: orderData.itemsSummary,
            shippingName: name.trim(),
            shippingCity: city.trim(),
            shippingPincode: pincode.trim(),
          });
          saved = true;
        } catch {
          saved = false;
        }
      }

      setReceipt({
        orderId: verifyData.orderId,
        paymentRef: verifyData.paymentRef,
        paymentStatus: 'TEST_PAID',
        totalInr: orderData.totalInr,
        mode: 'sandbox',
        savedToAccount: saved,
      });
      onPaymentComplete();
    } catch {
      setPaymentError('Network error while contacting payment server. Your entries were preserved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0f1114]/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[600px] bg-[#fcfcfc] border border-[#eaeaea] rounded-2xl p-6 sm:p-8 shadow-[0_24px_60px_rgba(15,17,20,0.22)] max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close checkout"
          className="absolute top-5 right-5 w-9 h-9 rounded-full flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {receipt ? (
          <div className="py-6 text-center">
            <div className="w-12 h-12 rounded-full bg-[#1f7a4c] text-white flex items-center justify-center mx-auto mb-5">
              <Check className="w-6 h-6" />
            </div>
            <h2 id="checkout-modal-title" className="text-[24px] font-bold text-[#17191b]">
              {receipt.mode === 'live' ? 'Order Confirmed' : 'Test Order Confirmed'}
            </h2>
            <dl className="mt-5 p-4 rounded-xl bg-[#f7f7f7] border border-[#eaeaea] text-[13px] space-y-2 max-w-[400px] mx-auto text-left">
              <div className="flex justify-between gap-2">
                <dt className="text-[#5d5e69]">Order ID</dt>
                <dd className="font-mono-tabular text-[#17191b] font-medium truncate">{receipt.orderId}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#5d5e69]">Payment Ref</dt>
                <dd className="font-mono-tabular text-[#17191b] truncate">{receipt.paymentRef}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#5d5e69]">Status</dt>
                <dd className="font-mono-tabular text-[#1f7a4c] font-semibold">{receipt.paymentStatus}</dd>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[#e3e5e8]">
                <dt className="font-semibold text-[#17191b]">Total Paid</dt>
                <dd className="font-mono-tabular font-semibold text-[#17191b]">₹{receipt.totalInr}</dd>
              </div>
            </dl>
            {receipt.savedToAccount ? (
              <p className="mt-4 text-[13px] text-[#1f7a4c]">Saved securely to your BOTCAP account.</p>
            ) : (
              <div className="mt-4 text-[13px] text-[#5d5e69]">
                Checked out as guest.{' '}
                {!user && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuth();
                    }}
                    className="text-[#315cff] font-semibold hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                )}{' '}
                to keep future receipts in your account.
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setReceipt(null);
                onClose();
              }}
              className="mt-7 px-7 py-2.5 rounded-full bg-[#17191b] text-white text-[13px] font-semibold hover:bg-[#315cff] transition-colors cursor-pointer"
            >
              Continue Shopping
            </button>
          </div>
        ) : (
          <form onSubmit={handlePay} noValidate>
            <p className="font-mono-tabular text-[11px] uppercase tracking-[0.08em] text-[#5d5e69]">
              {user ? 'Signed-in Checkout' : 'Guest Checkout'} · INR
            </p>
            <h2
              id="checkout-modal-title"
              className="mt-1.5 text-[26px] font-bold tracking-[-0.03em] text-[#17191b]"
            >
              Complete your order
            </h2>

            {config.mode === 'sandbox' ? (
              <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#f2f4f8] border border-[#dce2f0] text-[12px] text-[#424a5e] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#315cff] shrink-0" aria-hidden="true" />
                <span>
                  Test mode active: no real money is charged. Configure Razorpay keys in Secrets for live payments.
                </span>
              </div>
            ) : (
              <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#f4f8f5] border border-[#cfe5d7] text-[12px] text-[#1f5e3b] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Live Razorpay gateway with HMAC-SHA256 verification.</span>
              </div>
            )}

            {/* Promo code + Authoritative Price Breakdown */}
            <div className="mt-5 p-4 rounded-xl bg-[#f7f7f7] border border-[#eaeaea] space-y-2 text-[13px]">
              {items.map(({ product, quantity }) => (
                <div key={product.id} className="flex items-center justify-between gap-2">
                  <span className="text-[#17191b] truncate">
                    {quantity}× {product.name} ({product.edition})
                  </span>
                  <span className="font-mono-tabular text-[#17191b] shrink-0">
                    ₹{(priceById[product.id] ?? product.priceInr) * quantity}
                  </span>
                </div>
              ))}

              <div className="pt-2.5 flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="Promo code (BOTCAP10 / FIRST50)"
                    aria-label="Promo code"
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#d4d4d4] bg-white text-[12px] font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#315cff]"
                  />
                </div>
                {appliedPromo ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedPromo('');
                      setPromoInput('');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#d4d4d4] bg-white text-[12px] font-semibold text-[#17191b] cursor-pointer"
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="px-3.5 py-1.5 rounded-lg bg-[#17191b] text-white text-[12px] font-semibold hover:bg-[#315cff] cursor-pointer"
                  >
                    Apply
                  </button>
                )}
              </div>
              {promoError && <p className="text-[12px] text-[#ba1a1a]">{promoError}</p>}

              <div className="pt-2.5 border-t border-[#e3e5e8] space-y-1 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-[#5d5e69]">Subtotal</span>
                  <span className="font-mono-tabular text-[#17191b]">₹{displaySubtotal}</span>
                </div>
                {displayDiscount > 0 && (
                  <div className="flex justify-between text-[#1f7a4c]">
                    <span>Discount ({appliedPromo})</span>
                    <span className="font-mono-tabular">−₹{displayDiscount}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#5d5e69]">Shipping</span>
                  <span className="font-mono-tabular text-[#17191b]">
                    {displayShipping === 0 ? 'Free' : `₹${displayShipping}`}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#e3e5e8] flex justify-between font-semibold text-[15px]">
                  <span>Final Payable (Incl. GST)</span>
                  <span className="font-mono-tabular">₹{displayTotal}</span>
                </div>
              </div>
            </div>

            {/* Delivery Details with inline field-specific validation */}
            <div className="mt-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ship-name" className="block text-[12px] font-semibold text-[#17191b] mb-1">
                    Full Name <span className="text-[#ba1a1a]">*</span>
                  </label>
                  <input
                    id="ship-name"
                    type="text"
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                    }}
                    className={`w-full px-3.5 py-2 rounded-xl border bg-white text-[14px] focus:outline-none focus:ring-2 focus:ring-[#315cff] ${
                      fieldErrors.name ? 'border-[#ba1a1a]' : 'border-[#d4d4d4]'
                    }`}
                  />
                  {fieldErrors.name && <p className="mt-1 text-[11px] text-[#ba1a1a]">{fieldErrors.name}</p>}
                </div>

                <div>
                  <label htmlFor="ship-phone" className="block text-[12px] font-semibold text-[#17191b] mb-1">
                    Mobile Number <span className="text-[#ba1a1a]">*</span>
                  </label>
                  <input
                    id="ship-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                      if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: undefined }));
                    }}
                    placeholder="9876543210"
                    className={`w-full px-3.5 py-2 rounded-xl border bg-white text-[14px] font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#315cff] ${
                      fieldErrors.phone ? 'border-[#ba1a1a]' : 'border-[#d4d4d4]'
                    }`}
                  />
                  {fieldErrors.phone && <p className="mt-1 text-[11px] text-[#ba1a1a]">{fieldErrors.phone}</p>}
                </div>
              </div>

              <div>
                <label htmlFor="ship-email" className="block text-[12px] font-semibold text-[#17191b] mb-1">
                  Email Address <span className="text-[#ba1a1a]">*</span>
                </label>
                <input
                  id="ship-email"
                  type="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                  }}
                  placeholder="you@example.com"
                  className={`w-full px-3.5 py-2 rounded-xl border bg-white text-[14px] focus:outline-none focus:ring-2 focus:ring-[#315cff] ${
                    fieldErrors.email ? 'border-[#ba1a1a]' : 'border-[#d4d4d4]'
                  }`}
                />
                {fieldErrors.email && <p className="mt-1 text-[11px] text-[#ba1a1a]">{fieldErrors.email}</p>}
              </div>

              <div>
                <label htmlFor="ship-address" className="block text-[12px] font-semibold text-[#17191b] mb-1">
                  Delivery Address <span className="text-[#ba1a1a]">*</span>
                </label>
                <input
                  id="ship-address"
                  type="text"
                  required
                  maxLength={200}
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (fieldErrors.address) setFieldErrors((p) => ({ ...p, address: undefined }));
                  }}
                  placeholder="House/Flat no., Street, Locality"
                  className={`w-full px-3.5 py-2 rounded-xl border bg-white text-[14px] focus:outline-none focus:ring-2 focus:ring-[#315cff] ${
                    fieldErrors.address ? 'border-[#ba1a1a]' : 'border-[#d4d4d4]'
                  }`}
                />
                {fieldErrors.address && <p className="mt-1 text-[11px] text-[#ba1a1a]">{fieldErrors.address}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ship-city" className="block text-[12px] font-semibold text-[#17191b] mb-1">
                    City <span className="text-[#ba1a1a]">*</span>
                  </label>
                  <input
                    id="ship-city"
                    type="text"
                    required
                    maxLength={80}
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      if (fieldErrors.city) setFieldErrors((p) => ({ ...p, city: undefined }));
                    }}
                    placeholder="Bengaluru"
                    className={`w-full px-3.5 py-2 rounded-xl border bg-white text-[14px] focus:outline-none focus:ring-2 focus:ring-[#315cff] ${
                      fieldErrors.city ? 'border-[#ba1a1a]' : 'border-[#d4d4d4]'
                    }`}
                  />
                  {fieldErrors.city && <p className="mt-1 text-[11px] text-[#ba1a1a]">{fieldErrors.city}</p>}
                </div>
                <div>
                  <label htmlFor="ship-pin" className="block text-[12px] font-semibold text-[#17191b] mb-1">
                    Pincode <span className="text-[#ba1a1a]">*</span>
                  </label>
                  <input
                    id="ship-pin"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={pincode}
                    onChange={(e) => {
                      setPincode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (fieldErrors.pincode) setFieldErrors((p) => ({ ...p, pincode: undefined }));
                    }}
                    placeholder="560038"
                    className={`w-full px-3.5 py-2 rounded-xl border bg-white text-[14px] font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#315cff] ${
                      fieldErrors.pincode ? 'border-[#ba1a1a]' : 'border-[#d4d4d4]'
                    }`}
                  />
                  {fieldErrors.pincode && <p className="mt-1 text-[11px] text-[#ba1a1a]">{fieldErrors.pincode}</p>}
                </div>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="mt-5">
              <p className="text-[12px] font-semibold text-[#17191b] mb-2">Payment Method</p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'upi' as const, label: 'UPI', Icon: Smartphone },
                  { id: 'card' as const, label: 'Card', Icon: CreditCard },
                  { id: 'netbanking' as const, label: 'NetBanking', Icon: Landmark },
                ].map(({ id, label, Icon }) => {
                  const active = method === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMethod(id)}
                      aria-pressed={active}
                      className={`py-2.5 px-3 rounded-xl border flex flex-col items-center gap-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-[#315cff] bg-[#eff3ff] text-[#17191b]'
                          : 'border-[#e3e5e8] bg-white text-[#5d5e69] hover:border-[#c9cdd6]'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {config.mode === 'sandbox' && method === 'upi' && (
                <div className="mt-3">
                  <label htmlFor="upi-id" className="sr-only">
                    Test UPI ID
                  </label>
                  <input
                    id="upi-id"
                    type="text"
                    value={upiId}
                    onChange={(e) => {
                      setUpiId(e.target.value);
                      if (fieldErrors.upi) setFieldErrors((p) => ({ ...p, upi: undefined }));
                    }}
                    placeholder="Optional test UPI ID (e.g. demo@upi)"
                    className="w-full px-3.5 py-2 rounded-xl border border-[#e3e5e8] bg-white text-[13px] focus:outline-none focus:ring-2 focus:ring-[#315cff]"
                  />
                  {fieldErrors.upi && <p className="mt-1 text-[11px] text-[#ba1a1a]">{fieldErrors.upi}</p>}
                </div>
              )}
              {config.mode === 'sandbox' && method === 'card' && (
                <p className="mt-2.5 text-[12px] text-[#5d5e69]">
                  Raw card numbers and CVV are never entered on this form or stored on our servers.
                </p>
              )}
            </div>

            {paymentError && (
              <div
                role="alert"
                className="mt-4 p-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[12px] text-[#991b1b] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{paymentError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || items.length === 0}
              className="mt-6 w-full py-3.5 rounded-full bg-[#315cff] text-white text-[14px] font-semibold hover:bg-[#2449db] transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy
                ? 'Verifying payment...'
                : config.mode === 'live'
                ? `Pay ₹${displayTotal} Securely`
                : `Verify Test Payment — ₹${displayTotal}`}
            </button>

            <p className="mt-3.5 flex items-center justify-center gap-1.5 text-[11px] text-[#777777]">
              <Lock className="w-3 h-3" aria-hidden="true" />
              <span>Backend pricing · CSRF protected · HMAC-SHA256 verified</span>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
