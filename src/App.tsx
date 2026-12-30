import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDown, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import {
  BOTTLE_FINISHES,
  ENGINEERING_CALLOUTS,
  PRODUCTS,
  type BottleFinishId,
  type InfoModalTopic,
  type ProductItem,
} from './data/products';
import { auth, onAuthStateChanged, type User } from './lib/firebase';
import { apiFetch } from './lib/api';
import { BotCapHeroScene } from './components/BotCapScene';
import { FinalCtaBottle3D } from './components/FinalCtaBottle3D';
import { Navbar } from './components/Navbar';
import { ProductCard } from './components/ProductCard';
import { QuickViewModal } from './components/QuickViewModal';
import { BagDrawer, type BagLineItem } from './components/BagDrawer';
import { AuthModal } from './components/AuthModal';
import { CheckoutModal } from './components/CheckoutModal';
import { AdminModal } from './components/AdminModal';
import { InfoModal } from './components/InfoModal';

gsap.registerPlugin(ScrollTrigger);

const BAG_STORAGE_KEY = 'botcap_bag_v1';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function bandOpacity(p: number, start: number, fadeIn: number, fadeOut: number, end: number): number {
  if (p <= start || p >= end) return 0;
  if (p < fadeIn) return clamp01((p - start) / Math.max(0.0001, fadeIn - start));
  if (p > fadeOut) return clamp01((end - p) / Math.max(0.0001, end - fadeOut));
  return 1;
}

export default function App() {
  const stageTrackRef = useRef<HTMLDivElement>(null);
  const scrollProgressRef = useRef<number>(0);

  const [uiProgress, setUiProgress] = useState(0);
  const [finishId, setFinishId] = useState<BottleFinishId>('steel');
  const [dockExpanded, setDockExpanded] = useState(true);
  const [isDarkNav, setIsDarkNav] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Firebase Auth state
  const [user, setUser] = useState<User | null>(null);

  // Interactive commerce modals/drawers
  const [quickViewProduct, setQuickViewProduct] = useState<ProductItem | null>(null);
  const [infoTopic, setInfoTopic] = useState<InfoModalTopic | null>(null);
  const [isBagOpen, setIsBagOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Live server-authoritative pricing & stock
  const [stockById, setStockById] = useState<Record<string, number>>(() =>
    Object.fromEntries(PRODUCTS.map((p) => [p.id, p.defaultStock]))
  );
  const [priceById, setPriceById] = useState<Record<string, number>>(() =>
    Object.fromEntries(PRODUCTS.map((p) => [p.id, p.priceInr]))
  );

  const [bagItems, setBagItems] = useState<BagLineItem[]>(() => {
    try {
      const raw = localStorage.getItem(BAG_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Array<{ id: string; quantity: number }>;
      return parsed
        .map((entry) => {
          const product = PRODUCTS.find((p) => p.id === entry.id);
          return product ? { product, quantity: Math.max(1, Math.min(10, entry.quantity)) } : null;
        })
        .filter((x): x is BagLineItem => x !== null);
    } catch {
      return [];
    }
  });

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await apiFetch('/api/catalog');
      if (!res.ok) return;
      const data = (await res.json()) as {
        products?: Array<{ id: string; priceInr: number; stock: number }>;
      };
      if (!Array.isArray(data.products)) return;
      const nextStock: Record<string, number> = {};
      const nextPrice: Record<string, number> = {};
      for (const row of data.products) {
        if (typeof row.id === 'string') {
          nextStock[row.id] = Number.isFinite(row.stock) ? row.stock : 0;
          nextPrice[row.id] = Number.isFinite(row.priceInr) ? row.priceInr : 0;
        }
      }
      setStockById((prev) => ({ ...prev, ...nextStock }));
      setPriceById((prev) => ({ ...prev, ...nextPrice }));
    } catch {
      // Keep fallback client catalog display values if offline
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return unsub;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        BAG_STORAGE_KEY,
        JSON.stringify(bagItems.map((i) => ({ id: i.product.id, quantity: i.quantity })))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [bagItems]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Keyboard shortcut H to toggle 3D control dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockExpanded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // GSAP ScrollTrigger choreography for the Home 3D bottle & cap unscrewing sequence
  useEffect(() => {
    const ctx = gsap.context(() => {
      if (stageTrackRef.current) {
        ScrollTrigger.create({
          trigger: stageTrackRef.current,
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
          onUpdate: (self) => {
            scrollProgressRef.current = self.progress;
          },
        });
      }

      if (!prefersReducedMotion) {
        gsap.utils.toArray<HTMLElement>('.reveal-on-scroll').forEach((el) => {
          gsap.fromTo(
            el,
            { opacity: 0, y: 24 },
            {
              opacity: 1,
              y: 0,
              duration: 0.72,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: el,
                start: 'top 86%',
                once: true,
              },
            }
          );
        });
      }
    });

    return () => ctx.revert();
  }, [prefersReducedMotion]);

  // Adaptive top bar contrast across light & dark page sections
  useEffect(() => {
    const onScroll = () => {
      const ctaEl = document.getElementById('cta');
      let inDark = uiProgress > 0.34 && uiProgress < 0.96;
      const probeY = 40;
      if (ctaEl) {
        const rect = ctaEl.getBoundingClientRect();
        if (rect.top <= probeY && rect.bottom >= probeY) {
          inDark = true;
        }
      }
      setIsDarkNav(inDark);
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [uiProgress]);

  const handleSmoothedProgress = useCallback((p: number) => {
    setUiProgress(p);
  }, []);

  const scrollToStageProgress = useCallback((fraction: number) => {
    const track = stageTrackRef.current;
    if (!track) return;
    const trackTop = track.offsetTop;
    const scrollable = Math.max(0, track.offsetHeight - window.innerHeight);
    window.scrollTo({
      top: trackTop + scrollable * clamp01(fraction),
      behavior: 'smooth',
    });
  }, []);

  const handleNavigate = useCallback((sectionId: string) => {
    if (sectionId === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === message ? null : curr));
    }, 2400);
  }, []);

  const handleAddToBag = useCallback(
    (product: ProductItem, quantity = 1) => {
      const available = stockById[product.id] ?? product.defaultStock;
      if (available <= 0) {
        showToast(`${product.name} is currently out of stock`);
        return;
      }
      const maxAllowed = Math.min(10, available);
      const safeQty = Math.max(1, Math.min(maxAllowed, quantity));
      let capped = false;
      setBagItems((prev) => {
        const existing = prev.find((i) => i.product.id === product.id);
        if (existing) {
          const nextQty = Math.min(maxAllowed, existing.quantity + safeQty);
          capped = nextQty === existing.quantity;
          return prev.map((i) =>
            i.product.id === product.id ? { ...i, quantity: nextQty } : i
          );
        }
        return [...prev, { product, quantity: safeQty }];
      });
      showToast(
        capped
          ? `Maximum available stock (${maxAllowed}) already in cart`
          : safeQty > 1
          ? `${safeQty} × ${product.name} added to cart`
          : `${product.name} added to cart`
      );
    },
    [showToast, stockById]
  );

  const handleUpdateQty = useCallback(
    (productId: string, delta: number) => {
      const maxAllowed = Math.min(10, stockById[productId] ?? 10);
      setBagItems((prev) =>
        prev
          .map((item) => {
            if (item.product.id !== productId) return item;
            const nextQty = Math.min(maxAllowed, item.quantity + delta);
            return { ...item, quantity: nextQty };
          })
          .filter((item) => item.quantity > 0)
      );
    },
    [stockById]
  );

  const handleRemoveItem = useCallback((productId: string) => {
    setBagItems((prev) => prev.filter((item) => item.product.id !== productId));
  }, []);

  const handlePaymentComplete = useCallback(() => {
    setBagItems([]);
    void fetchCatalog();
  }, [fetchCatalog]);

  const bagCount = bagItems.reduce((sum, item) => sum + item.quantity, 0);

  // Derived visual transitions strictly synchronized to smoothed scroll progress
  const darkBgOpacity = clamp01((uiProgress - 0.22) / 0.28);
  const heroTextOpacity = 1 - clamp01((uiProgress - 0.05) / 0.16);
  const heroTextTranslate = -uiProgress * 120;
  const engHeaderOpacity = bandOpacity(uiProgress, 0.36, 0.46, 0.85, 0.96);

  const activeMobileCallout =
    ENGINEERING_CALLOUTS.reduce(
      (best, curr) => {
        const dist = Math.abs(uiProgress - (curr.revealStart + curr.revealEnd) / 2);
        return dist < best.dist ? { item: curr, dist } : best;
      },
      { item: ENGINEERING_CALLOUTS[0], dist: Infinity }
    ).item;

  return (
    <div className="min-h-screen bg-[#fcfcfc] text-[#17191b]">
      <Navbar
        isDarkTheme={isDarkNav}
        bagCount={bagCount}
        user={user}
        onOpenBag={() => setIsBagOpen(true)}
        onOpenAuth={() => setIsAuthOpen(true)}
        onNavigate={handleNavigate}
      />

      <main>
        {/* ================================================================
            HOME: PINNED 3D BOTTLE & SCROLL-CONTROLLED UNSCREWING STAGE
           ================================================================ */}
        <section
          id="home"
          ref={stageTrackRef}
          aria-label="BOTCAP 3D Product Showcase"
          className="relative h-[320vh]"
        >
          <div className="sticky top-0 h-screen w-full overflow-hidden">
            {/* Base light studio radial cyclorama */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 75% 70% at 50% 48%, #ffffff 0%, #f3f4f6 52%, #e6e8ec 100%)',
              }}
            />

            {/* Smooth scroll-synchronized transition to dark reveal stage */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                opacity: darkBgOpacity,
                background:
                  'radial-gradient(ellipse 70% 65% at 50% 46%, #1b1f27 0%, #111317 55%, #0b0d10 100%)',
              }}
            />

            {/* Center 3D WebGL Stainless-Steel Bottle Stage */}
            <div className="absolute inset-0 z-10 pointer-events-none">
              <BotCapHeroScene
                finishId={finishId}
                scrollProgressRef={scrollProgressRef}
                prefersReducedMotion={prefersReducedMotion}
                onSmoothedProgress={handleSmoothedProgress}
              />
            </div>

            {/* Subtle top-left heading during cap unscrewing reveal */}
            <div
              className="absolute top-22 left-5 md:left-10 z-20 pointer-events-none transition-transform duration-300"
              style={{
                opacity: engHeaderOpacity,
                transform: `translateY(${(1 - engHeaderOpacity) * 14}px)`,
              }}
            >
              <p className="text-[12px] font-mono-tabular tracking-[0.08em] uppercase text-[#8ea5ff]">
                Internal Architecture
              </p>
              <h2 className="mt-1.5 text-[clamp(1.6rem,2.6vw,2.35rem)] font-bold tracking-[-0.03em] text-white leading-[1.1] max-w-[300px] text-balance">
                Engineered down to the last thread.
              </h2>
            </div>

            {/* Hero Editorial Overlay */}
            <div
              className="absolute inset-x-0 top-[11%] md:top-[12.5%] z-20 flex flex-col items-center text-center px-5 pointer-events-none"
              style={{
                opacity: heroTextOpacity,
                transform: `translate3d(0, ${heroTextTranslate}px, 0)`,
                visibility: heroTextOpacity <= 0.01 ? 'hidden' : 'visible',
              }}
            >
              <h1 className="text-[clamp(2.35rem,5.4vw,4.6rem)] font-bold tracking-[-0.035em] leading-[1.02] text-[#17191b] text-balance max-w-[920px]">
                HYDRATION, REDEFINED.
              </h1>
              <p className="mt-4 text-[clamp(1rem,1.45vw,1.22rem)] font-normal text-[#5d5e69] tracking-[-0.01em] max-w-[480px] text-balance">
                Designed to move with you. Engineered to last.
              </p>
            </div>

            {/* Desktop Bottle Feature Callouts */}
            <div className="hidden md:block absolute inset-0 z-20 pointer-events-none">
              {ENGINEERING_CALLOUTS.map((callout) => {
                const op = bandOpacity(
                  uiProgress,
                  callout.revealStart - 0.06,
                  callout.revealStart + 0.04,
                  callout.revealEnd,
                  callout.revealEnd + 0.09
                );
                return (
                  <div
                    key={callout.id}
                    className={`absolute ${callout.positionClass} max-w-[260px] ${
                      callout.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                    style={{
                      opacity: op,
                      transform: `translate3d(0, ${(1 - op) * 18}px, 0)`,
                      visibility: op <= 0.01 ? 'hidden' : 'visible',
                    }}
                  >
                    <div
                      className={`flex items-center gap-2.5 mb-2 ${
                        callout.align === 'right' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {callout.align === 'left' && (
                        <span className="inline-block w-8 h-px bg-[#315cff]" aria-hidden="true" />
                      )}
                      <span className="font-mono-tabular text-[11px] tracking-[0.06em] text-[#9fb2ff]">
                        {callout.index} · {callout.spec}
                      </span>
                      {callout.align === 'right' && (
                        <span className="inline-block w-8 h-px bg-[#315cff]" aria-hidden="true" />
                      )}
                    </div>
                    <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-white">
                      {callout.title}
                    </h3>
                    <p className="mt-1 text-[13px] leading-[1.55] text-[#b4b9c4]">
                      {callout.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Mobile Single Active Callout Card */}
            <div
              className="md:hidden absolute inset-x-4 bottom-24 z-20 pointer-events-none"
              style={{
                opacity: engHeaderOpacity,
                visibility: engHeaderOpacity <= 0.01 ? 'hidden' : 'visible',
              }}
            >
              <div className="bg-[#12151a]/92 border border-white/12 rounded-xl px-4 py-3 text-left">
                <p className="font-mono-tabular text-[11px] text-[#9fb2ff]">
                  {activeMobileCallout.index} · {activeMobileCallout.spec}
                </p>
                <p className="mt-0.5 text-[15px] font-semibold text-white">
                  {activeMobileCallout.title}
                </p>
                <p className="mt-0.5 text-[12px] leading-[1.45] text-[#b4b9c4]">
                  {activeMobileCallout.description}
                </p>
              </div>
            </div>

            {/* Scroll prompt indicator on Hero */}
            <div
              className="absolute right-6 md:right-10 bottom-24 md:bottom-7 z-20 flex items-center gap-2 text-[12px] font-medium text-[#5d5e69] pointer-events-none"
              style={{
                opacity: heroTextOpacity * 0.9,
              }}
            >
              <span className="hidden sm:inline">Scroll to unscrew</span>
              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </div>

            {/* Unified Collapsible Bottom Control Dock */}
            <div
              className="absolute bottom-4 md:bottom-5 left-1/2 z-30 flex flex-col items-center transition-transform duration-300"
              style={{
                width: 'min(580px, 92vw)',
                transform: `translate(-50%, ${dockExpanded ? '0px' : '56px'})`,
                opacity: uiProgress > 0.97 ? 0 : 1,
                pointerEvents: uiProgress > 0.97 ? 'none' : 'auto',
              }}
            >
              <button
                type="button"
                onClick={() => setDockExpanded((prev) => !prev)}
                aria-expanded={dockExpanded}
                className={`mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  darkBgOpacity > 0.45
                    ? 'bg-[#171a21]/92 border-white/14 text-[#d6dae2] hover:bg-[#22262f]'
                    : 'bg-white/92 border-[#e0e2e6] text-[#454852] hover:bg-[#f2f3f5]'
                }`}
              >
                {dockExpanded ? (
                  <>
                    <ChevronDown className="w-3 h-3" aria-hidden="true" />
                    <span>Hide Controls</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="w-3 h-3" aria-hidden="true" />
                    <span>Show Controls</span>
                  </>
                )}
              </button>

              <div
                className={`w-full rounded-full border px-4 py-2.5 flex items-center justify-between gap-4 transition-colors duration-300 ${
                  darkBgOpacity > 0.45
                    ? 'bg-[#15181f]/94 border-white/14 text-white'
                    : 'bg-white/94 border-[#e3e5e8] text-[#17191b]'
                }`}
                style={{
                  boxShadow: '0 12px 32px rgba(15, 17, 20, 0.12)',
                }}
              >
                {/* Live 3D Finish Switcher */}
                <div className="flex items-center gap-2 shrink-0" role="group" aria-label="Bottle finish">
                  {(Object.keys(BOTTLE_FINISHES) as BottleFinishId[]).map((id) => {
                    const f = BOTTLE_FINISHES[id];
                    const active = finishId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setFinishId(id)}
                        title={`${f.name} — ${f.label}`}
                        aria-label={`Select ${f.name} finish`}
                        aria-pressed={active}
                        className={`w-6 h-6 rounded-full border transition-transform duration-150 cursor-pointer flex items-center justify-center ${
                          active
                            ? 'scale-110 ring-2 ring-[#315cff] ring-offset-2 border-transparent'
                            : 'border-black/20 hover:scale-105'
                        } ${darkBgOpacity > 0.45 ? 'ring-offset-[#15181f]' : 'ring-offset-white'}`}
                        style={{ backgroundColor: f.swatchHex }}
                      />
                    );
                  })}
                </div>

                {/* Live Scroll / Unscrew Scrubber */}
                <div className="flex-1 flex items-center gap-2.5 min-w-0">
                  <span
                    className={`hidden sm:inline font-mono-tabular text-[11px] whitespace-nowrap ${
                      darkBgOpacity > 0.45 ? 'text-[#aeb4c2]' : 'text-[#5d5e69]'
                    }`}
                  >
                    Cap
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(uiProgress * 100)}
                    aria-label="Scrub bottle unscrew animation"
                    onChange={(e) => scrollToStageProgress(Number(e.target.value) / 100)}
                    className="botcap-scrubber flex-1 min-w-[60px]"
                    style={{
                      background: `linear-gradient(to right, #315cff ${
                        uiProgress * 100
                      }%, ${darkBgOpacity > 0.45 ? 'rgba(255,255,255,0.2)' : 'rgba(23,25,27,0.16)'} ${
                        uiProgress * 100
                      }%)`,
                    }}
                  />
                  <span className="font-mono-tabular text-[11px] w-9 text-right shrink-0">
                    {Math.round(uiProgress * 100)}%
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => scrollToStageProgress(uiProgress > 0.45 ? 0 : 0.66)}
                  className={`text-[12px] font-semibold whitespace-nowrap shrink-0 px-3 py-1 rounded-full transition-colors cursor-pointer ${
                    darkBgOpacity > 0.45
                      ? 'bg-white/10 hover:bg-white/20 text-white'
                      : 'bg-[#f2f3f5] hover:bg-[#e5e7eb] text-[#17191b]'
                  }`}
                >
                  {uiProgress > 0.45 ? 'Seal' : 'Unscrew'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            STORE: PRODUCT COLLECTION (₹499 – ₹799)
           ================================================================ */}
        <section id="store" className="relative z-20 bg-[#fcfcfc] py-24 md:py-32 px-5 md:px-8">
          <div className="max-w-[1280px] mx-auto">
            <div className="reveal-on-scroll flex flex-col md:flex-row md:items-end justify-between gap-6 pb-12 border-b border-[#eaeaea]">
              <div>
                <p className="font-mono-tabular text-[12px] tracking-[0.06em] uppercase text-[#5d5e69]">
                  BOTCAP Shop · INR 499 — 799
                </p>
                <h2 className="mt-3 text-[clamp(2rem,3.6vw,3.1rem)] font-bold tracking-[-0.03em] leading-[1.08] text-[#17191b] text-balance">
                  Three finishes. One standard.
                </h2>
              </div>
              <p className="text-[15px] leading-[1.6] text-[#5d5e69] max-w-[360px]">
                Double-wall vacuum insulated 304 stainless steel with precision helical caps. Free delivery on orders of ₹600 and above.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-7 lg:gap-8">
              {PRODUCTS.map((product) => (
                <div key={product.id} className="reveal-on-scroll h-full">
                  <ProductCard
                    product={product}
                    price={priceById[product.id]}
                    stock={stockById[product.id]}
                    onQuickView={setQuickViewProduct}
                    onAddToBag={(p) => handleAddToBag(p, 1)}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================================================================
            FINAL CTA ("MAKE EVERY SIP COUNT")
           ================================================================ */}
        <section
          id="cta"
          className="relative z-20 bg-[#111317] text-white border-t border-white/10 py-24 md:py-32 px-5 md:px-8 overflow-hidden"
        >
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 68% 50%, rgba(49,92,255,0.16) 0%, rgba(17,19,23,0) 52%)',
            }}
          />

          <div className="relative z-10 max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 items-center gap-10">
            <div className="lg:col-span-6 reveal-on-scroll text-center lg:text-left">
              <p className="font-mono-tabular text-[12px] tracking-[0.08em] uppercase text-[#9fb2ff]">
                Ready for everyday carry
              </p>
              <h2 className="mt-4 text-[clamp(2.5rem,5vw,4.3rem)] font-bold tracking-[-0.035em] leading-[1.03] text-balance">
                MAKE EVERY SIP COUNT.
              </h2>
              <p className="mt-5 text-[16px] leading-[1.65] text-[#b4b9c4] max-w-[44ch] mx-auto lg:mx-0">
                Choose your finish and capacity. Complimentary shipping across India on orders of ₹600 and above.
              </p>
              <div className="mt-9 flex flex-wrap items-center justify-center lg:justify-start gap-4">
                <button
                  type="button"
                  onClick={() => handleNavigate('store')}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-white text-[#111316] text-[14px] font-semibold hover:bg-[#315cff] hover:text-white transition-colors duration-200 cursor-pointer"
                >
                  <span>Explore Shop</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <FinalCtaBottle3D
                finishId={finishId}
                prefersReducedMotion={prefersReducedMotion}
              />
            </div>
          </div>
        </section>
      </main>

      {/* ================================================================
          FOOTER
         ================================================================ */}
      <footer className="relative z-20 bg-[#fcfcfc] border-t border-[#eaeaea] px-5 md:px-8 py-16">
        <div className="max-w-[1280px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-10">
          <div>
            <p className="text-[18px] font-bold tracking-[0.14em] uppercase text-[#17191b]">
              BOTCAP
            </p>
            <p className="mt-2 text-[13px] text-[#5d5e69]">
              Precision stainless-steel hydration. Designed in Bengaluru.
            </p>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-7 gap-y-3 text-[13px] font-medium text-[#5d5e69]">
            <button
              type="button"
              onClick={() => handleNavigate('store')}
              className="hover:text-[#17191b] transition-colors cursor-pointer"
            >
              Shop
            </button>
            <button
              type="button"
              onClick={() => setInfoTopic('about')}
              className="hover:text-[#17191b] transition-colors cursor-pointer"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => setInfoTopic('contact')}
              className="hover:text-[#17191b] transition-colors cursor-pointer"
            >
              Contact
            </button>
            <a
              href="https://instagram.com"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#17191b] transition-colors"
            >
              Instagram
            </a>
            <button
              type="button"
              onClick={() => setInfoTopic('privacy')}
              className="hover:text-[#17191b] transition-colors cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setInfoTopic('terms')}
              className="hover:text-[#17191b] transition-colors cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => setInfoTopic('warranty')}
              className="hover:text-[#17191b] transition-colors cursor-pointer"
            >
              Warranty
            </button>
          </nav>
        </div>

        <div className="max-w-[1280px] mx-auto mt-10 pt-6 border-t border-[#eaeaea] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[12px] text-[#777777]">
          <p>© {new Date().getFullYear()} BOTCAP. All rights reserved.</p>
          <p className="font-mono-tabular">304 Stainless Steel · BPA Free</p>
        </div>
      </footer>

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-full bg-[#17191b] text-white text-[13px] font-medium shadow-[0_12px_28px_rgba(15,17,20,0.22)]"
        >
          {toastMsg}
        </div>
      )}

      <QuickViewModal
        product={quickViewProduct}
        stockById={stockById}
        priceById={priceById}
        onClose={() => setQuickViewProduct(null)}
        onSelectProduct={setQuickViewProduct}
        onAddToCart={(p, q) => handleAddToBag(p, q)}
      />

      <BagDrawer
        isOpen={isBagOpen}
        items={bagItems}
        priceById={priceById}
        onClose={() => setIsBagOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemove={handleRemoveItem}
        onProceedToCheckout={() => {
          setIsBagOpen(false);
          setIsCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        items={bagItems}
        priceById={priceById}
        user={user}
        onClose={() => setIsCheckoutOpen(false)}
        onOpenAuth={() => setIsAuthOpen(true)}
        onPaymentComplete={handlePaymentComplete}
      />

      <AuthModal
        isOpen={isAuthOpen}
        user={user}
        onClose={() => setIsAuthOpen(false)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onAuthMessage={showToast}
      />

      <AdminModal
        isOpen={isAdminOpen}
        user={user}
        onClose={() => setIsAdminOpen(false)}
        onCatalogUpdated={() => {
          void fetchCatalog();
        }}
      />

      <InfoModal topic={infoTopic} onClose={() => setInfoTopic(null)} />
    </div>
  );
}
