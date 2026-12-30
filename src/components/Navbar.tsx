import React from 'react';
import { ShoppingBag, User as UserIcon } from 'lucide-react';
import type { User } from '../lib/firebase';

interface NavbarProps {
  isDarkTheme: boolean;
  bagCount: number;
  user: User | null;
  onOpenBag: () => void;
  onOpenAuth: () => void;
  onNavigate: (sectionId: string) => void;
}

export function Navbar({
  isDarkTheme,
  bagCount,
  user,
  onOpenBag,
  onOpenAuth,
  onNavigate,
}: NavbarProps) {
  const accountLabel = user
    ? (user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Account').slice(0, 12)
    : 'Sign In';

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 transition-colors duration-300 border-b ${
        isDarkTheme
          ? 'bg-[#0f1114]/92 border-white/10 text-[#f5f6f8]'
          : 'bg-[#fcfcfc]/94 border-[#eaeaea] text-[#17191b]'
      }`}
    >
      <div className="max-w-[1280px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('home');
          }}
          className="text-[17px] font-bold tracking-[0.14em] uppercase whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#315cff] rounded-sm"
        >
          BOTCAP
        </a>

        {/* Zone 2: Home · Shop · Cart */}
        <nav
          aria-label="Primary navigation"
          className={`flex items-center gap-5 md:gap-8 text-[13px] font-medium ${
            isDarkTheme ? 'text-[#c9cdd6]' : 'text-[#5d5e69]'
          }`}
        >
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('home');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors duration-150 hover:underline underline-offset-4 ${
              isDarkTheme ? 'hover:text-white' : 'hover:text-[#17191b]'
            }`}
          >
            Home
          </a>
          <a
            href="#store"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('store');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors duration-150 hover:underline underline-offset-4 ${
              isDarkTheme ? 'hover:text-white' : 'hover:text-[#17191b]'
            }`}
          >
            Shop
          </a>
          <button
            type="button"
            onClick={onOpenBag}
            aria-label={bagCount > 0 ? `Open Cart, ${bagCount} items` : 'Open Cart'}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 hover:underline underline-offset-4 cursor-pointer ${
              isDarkTheme ? 'hover:text-white' : 'hover:text-[#17191b]'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cart</span>
            {bagCount > 0 && (
              <span className="font-mono-tabular text-[12px] text-[#315cff] font-semibold">
                ({bagCount})
              </span>
            )}
          </button>
        </nav>

        {/* Zone 3: Single primary action (Sign In / Account) */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenAuth}
            aria-label={user ? `Account: ${accountLabel}` : 'Sign In or Create Account'}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#315cff] focus-visible:ring-offset-2 ${
              isDarkTheme
                ? 'bg-white text-[#111316] hover:bg-[#e8ebf2]'
                : 'bg-[#17191b] text-white hover:bg-[#315cff]'
            }`}
          >
            <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="truncate max-w-[96px]">{accountLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
