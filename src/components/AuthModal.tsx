import React, { useEffect, useState } from 'react';
import {
  X,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Package,
  Shield,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  ensureUserProfile,
  fetchUserOrders,
  type User,
  type OrderRecordDoc,
} from '../lib/firebase';
import { apiFetch } from '../lib/api';

interface AuthModalProps {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onOpenAdmin: () => void;
  onAuthMessage?: (msg: string) => void;
}

type AuthTab = 'login' | 'signup';

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

// Neutral error copy prevents account enumeration
function mapAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid credentials. Please verify your email and password.';
    case 'auth/weak-password':
      return 'Password does not meet security requirements.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled yet in Firebase Console. Please use Google Sign-In.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before trying again.';
    default:
      return 'Could not complete authentication. Please check your details and try again.';
  }
}

export function AuthModal({ isOpen, user, onClose, onOpenAdmin, onAuthMessage }: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [role, setRole] = useState<'admin' | 'store_manager' | 'customer'>('customer');

  const [orders, setOrders] = useState<OrderRecordDoc[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const hasLength = password.length >= 8;
  const isStrongPassword = hasUpper && hasLower && hasNumber && hasSymbol && hasLength;

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setNotice(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !user) {
      setRole('customer');
      setOrders([]);
      return;
    }
    apiFetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { role?: 'admin' | 'store_manager' | 'customer' } | null) => {
        setRole(data?.role || 'customer');
      })
      .catch(() => setRole('customer'));

    if (!user.emailVerified) return;
    let active = true;
    setLoadingOrders(true);
    fetchUserOrders(user)
      .then((list) => {
        if (active) setOrders(list);
      })
      .catch(() => {
        if (active) setOrders([]);
      })
      .finally(() => {
        if (active) setLoadingOrders(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, user, refreshTick]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserProfile(cred.user);
      onAuthMessage?.('Signed in with Google');
      onClose();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 160) {
      setError('Please enter a valid email address.');
      return;
    }
    if (tab === 'signup' && fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (tab === 'signup' && !isStrongPassword) {
      setError('Please satisfy all password security rules below.');
      return;
    }
    if (tab === 'login' && password.length < 8) {
      setError('Enter your password (at least 8 characters).');
      return;
    }

    setBusy(true);
    try {
      if (tab === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: fullName.trim().slice(0, 80) });
        await sendEmailVerification(cred.user);
        setNotice('If this email is eligible, a verification link has been sent to your inbox.');
        onAuthMessage?.('Account created');
      } else {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        if (cred.user.emailVerified) {
          await ensureUserProfile(cred.user);
          onAuthMessage?.('Signed in');
          onClose();
        } else {
          setNotice('Please verify your email address to unlock saved order history.');
        }
      }
      setPassword('');
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address first to receive reset instructions.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
    } catch {
      // Intentionally suppress user-existence hints
    } finally {
      setBusy(false);
      setNotice('If an account matches that email, password reset instructions have been sent.');
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await sendEmailVerification(user);
      setNotice('Verification link re-sent. Check your inbox.');
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshUser = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await user.reload();
      if (auth.currentUser?.emailVerified) {
        await ensureUserProfile(auth.currentUser);
        setNotice('Email verified. Order history unlocked.');
        setRefreshTick((t) => t + 1);
      } else {
        setNotice('Email is not verified yet.');
      }
    } catch {
      setError('Could not refresh account status.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOut(auth);
      onAuthMessage?.('Signed out');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const avatarSrc = user?.photoURL && user.photoURL.startsWith('https://') ? user.photoURL : null;
  const isStaff = role === 'admin' || role === 'store_manager';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f1114]/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[460px] bg-[#fcfcfc] border border-[#eaeaea] rounded-2xl shadow-[0_24px_60px_rgba(15,17,20,0.22)] max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close account modal"
          className="absolute top-5 right-5 w-9 h-9 rounded-full flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {user ? (
          <div className="p-7 sm:p-8">
            <p className="font-mono-tabular text-[11px] uppercase tracking-[0.08em] text-[#5d5e69]">
              BOTCAP Account · {role === 'admin' ? 'Administrator' : role === 'store_manager' ? 'Store Manager' : 'Customer'}
            </p>
            <div className="mt-4 flex items-center gap-4">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={user.displayName || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover border border-[#eaeaea]"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-[#17191b] text-white flex items-center justify-center text-[16px] font-semibold">
                  {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h2 id="auth-modal-title" className="text-[20px] font-bold tracking-[-0.02em] text-[#17191b] truncate">
                  {user.displayName || 'BOTCAP Member'}
                </h2>
                <p className="text-[13px] text-[#5d5e69] truncate">{user.email}</p>
              </div>
            </div>

            {isStaff && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="mt-5 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#17191b] text-white text-[13px] font-semibold hover:bg-[#315cff] transition-colors cursor-pointer"
              >
                <Shield className="w-4 h-4" aria-hidden="true" />
                <span>Open Admin Console (MFA Required)</span>
              </button>
            )}

            {!user.emailVerified ? (
              <div className="mt-6 p-4 rounded-xl bg-[#f7f7f7] border border-[#e3e5e8] text-[13px]">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-[#315cff] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#17191b]">Verify your email</p>
                    <p className="mt-1 text-[#5d5e69]">Confirm your email to access encrypted order receipts.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleResendVerification}
                        className="px-3 py-1.5 rounded-full bg-[#17191b] text-white text-[12px] font-semibold hover:bg-[#315cff] cursor-pointer"
                      >
                        Resend Email
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleRefreshUser}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#d4d4d4] text-[#17191b] text-[12px] font-semibold hover:bg-[#f2f2f2] cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Refresh
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-5 flex items-center gap-1.5 text-[12px] text-[#1f7a4c] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Verified account</span>
              </div>
            )}

            {error && <p className="mt-4 text-[13px] text-[#ba1a1a]" role="alert">{error}</p>}
            {notice && <p className="mt-4 text-[13px] text-[#1f7a4c]" role="status">{notice}</p>}

            <div className="mt-7 pt-6 border-t border-[#eaeaea]">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-[#17191b]">Order History</h3>
                {user.emailVerified && (
                  <span className="font-mono-tabular text-[11px] text-[#5d5e69]">{orders.length} order(s)</span>
                )}
              </div>

              {loadingOrders ? (
                <p className="mt-4 text-[13px] text-[#5d5e69]">Loading orders...</p>
              ) : orders.length === 0 ? (
                <div className="mt-4 p-5 rounded-xl bg-[#f7f7f7] text-center">
                  <Package className="w-5 h-5 text-[#777777] mx-auto mb-2" aria-hidden="true" />
                  <p className="text-[13px] text-[#5d5e69]">No completed orders yet.</p>
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {orders.map((ord) => (
                    <li key={ord.id} className="p-4 rounded-xl bg-[#f7f7f7] border border-[#eaeaea] text-[13px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-[12px] text-[#17191b] font-medium truncate">
                          {ord.paymentRef}
                        </span>
                        <span className="font-mono-tabular font-semibold text-[#17191b]">₹{ord.totalInr}</span>
                      </div>
                      <p className="mt-1 text-[#5d5e69] text-[12px] truncate">{ord.itemsSummary}</p>
                      <p className="mt-1.5 font-mono-tabular text-[11px] text-[#777777] uppercase">
                        {ord.paymentMethod} · {ord.paymentStatus === 'paid' ? 'Paid' : 'Test Paid'} · {ord.shippingCity}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-7 pt-5 border-t border-[#eaeaea]">
              <button
                type="button"
                disabled={busy}
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-full border border-[#d4d4d4] text-[13px] font-semibold text-[#17191b] hover:bg-[#f2f2f2] transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-7 sm:p-8">
            <p className="font-mono-tabular text-[11px] uppercase tracking-[0.08em] text-[#5d5e69]">
              BOTCAP Account
            </p>
            <h2 id="auth-modal-title" className="mt-2 text-[26px] font-bold tracking-[-0.03em] text-[#17191b]">
              {tab === 'login' ? 'Sign in to your account' : 'Create your account'}
            </h2>
            <p className="mt-1 text-[14px] text-[#5d5e69]">
              Manage orders, security settings, and faster checkout.
            </p>

            <div className="mt-6 grid grid-cols-2 p-1 rounded-full bg-[#f2f2f2]">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`py-2 text-[13px] font-semibold rounded-full transition-colors cursor-pointer ${
                  tab === 'login' ? 'bg-white text-[#17191b] shadow-sm' : 'text-[#5d5e69]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('signup');
                  setError(null);
                  setNotice(null);
                }}
                className={`py-2 text-[13px] font-semibold rounded-full transition-colors cursor-pointer ${
                  tab === 'signup' ? 'bg-white text-[#17191b] shadow-sm' : 'text-[#5d5e69]'
                }`}
              >
                Sign Up
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="mt-6 w-full inline-flex items-center justify-center gap-2.5 py-3 px-5 rounded-full bg-white border border-[#d4d4d4] text-[14px] font-semibold text-[#17191b] hover:bg-[#f7f7f7] transition-colors cursor-pointer disabled:opacity-60"
            >
              <GoogleMark />
              <span>Continue with Google</span>
            </button>

            <div className="my-5 flex items-center gap-3 text-[12px] text-[#777777]">
              <span className="flex-1 h-px bg-[#eaeaea]" />
              <span>or with email</span>
              <span className="flex-1 h-px bg-[#eaeaea]" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
              {tab === 'signup' && (
                <div>
                  <label htmlFor="auth-name" className="block text-[12px] font-semibold text-[#17191b] mb-1.5">
                    Full Name <span className="text-[#ba1a1a]">*</span>
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    maxLength={80}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Arshdeep Singh"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#d4d4d4] bg-white text-[14px] text-[#17191b] focus:outline-none focus:ring-2 focus:ring-[#315cff]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-[12px] font-semibold text-[#17191b] mb-1.5">
                  Email Address <span className="text-[#ba1a1a]">*</span>
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  maxLength={160}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#d4d4d4] bg-white text-[14px] text-[#17191b] focus:outline-none focus:ring-2 focus:ring-[#315cff]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="text-[12px] font-semibold text-[#17191b]">
                    Password <span className="text-[#ba1a1a]">*</span>
                  </label>
                  {tab === 'login' && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      className="text-[12px] font-medium text-[#315cff] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    maxLength={128}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === 'signup' ? 'Strong password (8+ chars)' : 'Enter password'}
                    className="w-full pl-4 pr-11 py-2.5 rounded-xl border border-[#d4d4d4] bg-white text-[14px] text-[#17191b] focus:outline-none focus:ring-2 focus:ring-[#315cff]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5d5e69] hover:text-[#17191b] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {tab === 'signup' && (
                  <ul className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                    {[
                      { ok: hasLength, label: '8+ characters' },
                      { ok: hasUpper, label: 'Uppercase letter' },
                      { ok: hasLower, label: 'Lowercase letter' },
                      { ok: hasNumber, label: 'Number (0–9)' },
                      { ok: hasSymbol, label: 'Symbol (!@#$...)' },
                    ].map((req) => (
                      <li key={req.label} className={req.ok ? 'text-[#1f7a4c]' : 'text-[#777777]'}>
                        {req.ok ? '✓' : '·'} {req.label}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {error && <p className="text-[13px] text-[#ba1a1a] leading-[1.45]" role="alert">{error}</p>}
              {notice && <p className="text-[13px] text-[#1f7a4c] leading-[1.45]" role="status">{notice}</p>}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-full bg-[#315cff] text-white text-[14px] font-semibold hover:bg-[#2449db] transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Please wait...' : tab === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#777777]">
              <Lock className="w-3 h-3" aria-hidden="true" />
              <span>Protected against enumeration · TLS & Firebase Auth</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
