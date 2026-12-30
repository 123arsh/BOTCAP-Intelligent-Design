import React, { useCallback, useEffect, useState } from 'react';
import { X, ShieldCheck, KeyRound, Package, ClipboardList, RotateCcw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { recordFirestoreAuditLog, type User } from '../lib/firebase';

interface AdminModalProps {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onCatalogUpdated: () => void;
}

interface InventoryRow {
  id: string;
  name: string;
  priceInr: number;
  stock: number;
}

interface AdminOrderRow {
  orderId: string;
  status: string;
  mode: string;
  totalInr: number;
  itemCount: number;
  itemsSummary: string;
  shippingCity: string;
  paymentRef: string | null;
}

interface AuditRow {
  id: string;
  timestamp: string;
  actorEmail: string;
  role: string;
  action: string;
  target: string;
  detail: string;
}

export function AdminModal({ isOpen, user, onClose, onCatalogUpdated }: AdminModalProps) {
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [role, setRole] = useState<string>('');
  const [tab, setTab] = useState<'inventory' | 'orders' | 'audit'>('inventory');

  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadOverview = useCallback(async (token: string) => {
    const res = await apiFetch('/api/admin/overview', { requireAuth: true, mfaToken: token });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 403) setMfaToken(null);
      setMfaError(data?.error || 'Could not load admin dashboard.');
      return;
    }
    setInventory(data.inventory || []);
    setOrders(data.orders || []);
    setAuditLogs(data.auditLogs || []);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setMfaError(null);
    setStatusMsg(null);
    if (!mfaToken && user) {
      apiFetch('/api/admin/mfa/enroll', { method: 'POST', requireAuth: true })
        .then(async (res) => {
          const data = await res.json();
          if (res.ok) {
            setMfaSecret(data.secret);
          } else {
            setMfaError(data?.error || 'Unauthorized.');
          }
        })
        .catch(() => setMfaError('Could not initialize two-factor setup.'));
    } else if (mfaToken) {
      void loadOverview(mfaToken);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, mfaToken, user, loadOverview, onClose]);

  if (!isOpen) return null;

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError(null);
    if (!/^[0-9]{6}$/.test(mfaCode.trim())) {
      setMfaError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/mfa/verify', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ code: mfaCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMfaError(data?.error || 'Invalid 6-digit code.');
        return;
      }
      setMfaToken(data.mfaToken);
      setRole(data.role || 'admin');
      setMfaCode('');
      if (user) {
        recordFirestoreAuditLog(user, 'MFA_VERIFIED', user.uid, 'Admin verified 6-digit TOTP session.').catch(() => {});
      }
      await loadOverview(data.mfaToken);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveInventory = async (row: InventoryRow) => {
    if (!mfaToken) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch('/api/admin/inventory', {
        method: 'PATCH',
        requireAuth: true,
        mfaToken,
        body: JSON.stringify({
          productId: row.id,
          stock: Math.max(0, Math.round(row.stock)),
          priceInr: Math.max(100, Math.round(row.priceInr)),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data?.error || 'Update failed.');
        return;
      }
      if (user) {
        recordFirestoreAuditLog(
          user,
          'INVENTORY_UPDATE',
          row.id,
          `Stock set to ${row.stock}, price set to INR ${row.priceInr}`
        ).catch(() => {});
      }
      setStatusMsg(`${row.name} updated.`);
      onCatalogUpdated();
      await loadOverview(mfaToken);
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async (orderId: string) => {
    if (!mfaToken) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch('/api/admin/refund', {
        method: 'POST',
        requireAuth: true,
        mfaToken,
        body: JSON.stringify({ orderId, reason: 'Admin authorized refund' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data?.error || 'Refund failed.');
        return;
      }
      if (user) {
        recordFirestoreAuditLog(user, 'ORDER_REFUNDED', orderId, 'Refund authorized by Admin.').catch(() => {});
      }
      setStatusMsg(`Order ${orderId} marked refunded.`);
      await loadOverview(mfaToken);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0f1114]/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[820px] bg-[#fcfcfc] border border-[#eaeaea] rounded-2xl p-7 sm:p-8 shadow-[0_24px_60px_rgba(15,17,20,0.28)] max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close admin console"
          className="absolute top-5 right-5 w-9 h-9 rounded-full flex items-center justify-center text-[#17191b] hover:bg-[#f2f2f2] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <p className="font-mono-tabular text-[11px] uppercase tracking-[0.08em] text-[#315cff]">
          Protected Operations · RBAC + TOTP MFA
        </p>
        <h2 id="admin-modal-title" className="mt-1.5 text-[26px] font-bold tracking-[-0.03em] text-[#17191b]">
          Admin Console
        </h2>

        {!mfaToken ? (
          <form onSubmit={handleVerifyMfa} className="mt-6 max-w-[440px]">
            <div className="p-4 rounded-xl bg-[#f5f6f8] border border-[#e2e4ea] text-[13px] text-[#3f4451] space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#17191b]">
                <KeyRound className="w-4 h-4 text-[#315cff]" aria-hidden="true" />
                <span>Two-Factor Verification Required</span>
              </div>
              <p>
                Add this Base32 key to Google Authenticator / Authy, then enter the live 6-digit code to unlock inventory, refunds, and audit logs for 15 minutes.
              </p>
              {mfaSecret && (
                <p className="px-3 py-2 rounded-lg bg-white border border-[#dcdde2] font-mono-tabular text-[13px] tracking-[0.1em] text-[#17191b] select-all break-all">
                  {mfaSecret}
                </p>
              )}
            </div>

            <div className="mt-5">
              <label htmlFor="mfa-code" className="block text-[12px] font-semibold text-[#17191b] mb-1.5">
                6-Digit Authenticator Code
              </label>
              <input
                id="mfa-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full px-4 py-2.5 rounded-xl border border-[#d4d4d4] bg-white font-mono-tabular text-[18px] tracking-[0.25em] focus:outline-none focus:ring-2 focus:ring-[#315cff]"
              />
            </div>

            {mfaError && <p className="mt-3 text-[13px] text-[#ba1a1a]" role="alert">{mfaError}</p>}

            <button
              type="submit"
              disabled={busy}
              className="mt-5 px-6 py-3 rounded-full bg-[#315cff] text-white text-[14px] font-semibold hover:bg-[#2449db] cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Verifying...' : 'Verify & Unlock Console'}
            </button>
          </form>
        ) : (
          <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#eaeaea]">
              <div className="flex items-center gap-2 text-[12px] text-[#1f7a4c] font-medium">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>MFA active (15 min) · Role: {role}</span>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-full bg-[#f2f2f2]">
                {[
                  { id: 'inventory' as const, label: 'Inventory', Icon: Package },
                  { id: 'orders' as const, label: 'Orders', Icon: RotateCcw },
                  { id: 'audit' as const, label: 'Audit Log', Icon: ClipboardList },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
                      tab === id ? 'bg-white text-[#17191b] shadow-sm' : 'text-[#5d5e69]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {statusMsg && <p className="mt-4 text-[13px] text-[#1f7a4c]" role="status">{statusMsg}</p>}

            {tab === 'inventory' && (
              <div className="mt-5 space-y-3">
                {inventory.map((row) => (
                  <div
                    key={row.id}
                    className="p-4 rounded-xl bg-[#f7f7f7] border border-[#eaeaea] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-[14px] font-semibold text-[#17191b]">{row.name}</p>
                      <p className="font-mono-tabular text-[11px] text-[#777777]">{row.id}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="text-[11px] text-[#5d5e69] flex flex-col">
                        <span>Stock</span>
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          value={row.stock}
                          onChange={(e) =>
                            setInventory((prev) =>
                              prev.map((i) =>
                                i.id === row.id ? { ...i, stock: Number(e.target.value) } : i
                              )
                            )
                          }
                          className="mt-0.5 w-20 px-2.5 py-1.5 rounded-lg border border-[#d4d4d4] bg-white font-mono-tabular text-[13px]"
                        />
                      </label>
                      <label className="text-[11px] text-[#5d5e69] flex flex-col">
                        <span>Price (₹)</span>
                        <input
                          type="number"
                          min={100}
                          max={50000}
                          value={row.priceInr}
                          onChange={(e) =>
                            setInventory((prev) =>
                              prev.map((i) =>
                                i.id === row.id ? { ...i, priceInr: Number(e.target.value) } : i
                              )
                            )
                          }
                          className="mt-0.5 w-24 px-2.5 py-1.5 rounded-lg border border-[#d4d4d4] bg-white font-mono-tabular text-[13px]"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveInventory(row)}
                        className="mt-4 px-4 py-1.5 rounded-full bg-[#17191b] text-white text-[12px] font-semibold hover:bg-[#315cff] cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'orders' && (
              <div className="mt-5">
                {orders.length === 0 ? (
                  <p className="text-[13px] text-[#5d5e69] py-6 text-center">No recent orders in current session.</p>
                ) : (
                  <div className="space-y-3">
                    {orders.map((ord) => (
                      <div
                        key={ord.orderId}
                        className="p-4 rounded-xl bg-[#f7f7f7] border border-[#eaeaea] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px]"
                      >
                        <div className="min-w-0">
                          <p className="font-mono-tabular font-semibold text-[#17191b] truncate">{ord.orderId}</p>
                          <p className="text-[12px] text-[#5d5e69] truncate">{ord.itemsSummary} · {ord.shippingCity}</p>
                          <p className="mt-1 font-mono-tabular text-[11px] text-[#777777] uppercase">
                            {ord.status} · ₹{ord.totalInr}
                          </p>
                        </div>
                        {role === 'admin' && ord.status !== 'REFUNDED' && ord.status !== 'PENDING' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRefund(ord.orderId)}
                            className="px-4 py-1.5 rounded-full border border-[#ba1a1a] text-[#ba1a1a] text-[12px] font-semibold hover:bg-[#fef2f2] cursor-pointer shrink-0"
                          >
                            Refund
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'audit' && (
              <div className="mt-5 space-y-2">
                {auditLogs.length === 0 ? (
                  <p className="text-[13px] text-[#5d5e69] py-6 text-center">No audit entries yet.</p>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="p-3.5 rounded-xl bg-[#f7f7f7] border border-[#eaeaea] text-[12px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono-tabular font-semibold text-[#17191b]">{log.action}</span>
                        <span className="font-mono-tabular text-[#777777]">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="mt-1 text-[#5d5e69]">{log.detail}</p>
                      <p className="mt-0.5 font-mono-tabular text-[11px] text-[#777777]">
                        {log.actorEmail} ({log.role}) · {log.target}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
