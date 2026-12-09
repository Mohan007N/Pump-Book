import React, { useState, useEffect, useCallback } from 'react';
import {
  Fuel,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  FileText,
  AlertTriangle,
  Search,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { wsClient } from '../../services/websocket';
import { PriceAuditLog } from '../../types';
import { formatPriceSource, formatVerificationTime } from '../../utils/fuelPriceHelpers';

export const AdminFuelPrices: React.FC = () => {
  const [prices, setPrices] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<PriceAuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<'prices' | 'audit'>('prices');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [selectedCity, setSelectedCity] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedSource, setSelectedSource] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Override Modal
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [selectedPriceForOverride, setSelectedPriceForOverride] = useState<any | null>(null);
  const [overridePriceInput, setOverridePriceInput] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const getPriceId = (item: any): string => String(item?.priceId || item?.id || '');

  // Dynamic filter options discovered from live DB records & product catalog
  const [cityOptions, setCityOptions] = useState<string[]>([]);
  const [brandOptions, setBrandOptions] = useState<string[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [sourceOptions, setSourceOptions] = useState<string[]>([]);

  const syncFilterOptions = useCallback((rows: any[], products: any[] = []) => {
    setCityOptions((prev) =>
      Array.from(new Set([...prev, ...rows.map((p) => p.city).filter(Boolean)])).sort()
    );
    setBrandOptions((prev) =>
      Array.from(new Set([...prev, ...rows.map((p) => p.pumpBrand || p.brand).filter(Boolean)])).sort()
    );
    setCategoryOptions((prev) =>
      Array.from(
        new Set([
          ...prev,
          ...rows.map((p) => p.fuelCategory).filter(Boolean),
          ...products.map((prod) => prod.category).filter(Boolean),
        ])
      ).sort()
    );
    setSourceOptions((prev) =>
      Array.from(new Set([...prev, ...rows.map((p) => p.source).filter(Boolean)])).sort()
    );
  }, []);

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setIsLoading(true);
    setErrorMsg(null);
    try {
      const [pricesRes, logsRes, productsRes] = await Promise.all([
        api.adminGetFuelPrices({
          city: selectedCity || undefined,
          brand: selectedBrand || undefined,
          category: selectedCategory || undefined,
          source: selectedSource || undefined,
        }),
        api.adminGetPriceAuditLogs(),
        api.getFuelProducts().catch(() => []),
      ]);
      if (Array.isArray(pricesRes)) {
        setPrices(pricesRes);
        syncFilterOptions(pricesRes, Array.isArray(productsRes) ? productsRes : []);
      } else {
        setPrices([]);
        syncFilterOptions([], Array.isArray(productsRes) ? productsRes : []);
      }
      if (Array.isArray(logsRes)) {
        setAuditLogs(logsRes);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load administrative fuel prices');
    } finally {
      setIsLoading(false);
    }
  }, [selectedCity, selectedBrand, selectedCategory, selectedSource, syncFilterOptions]);

  useEffect(() => {
    let isMounted = true;
    const fetchInitial = async () => {
      try {
        const [pricesRes, logsRes, productsRes] = await Promise.all([
          api.adminGetFuelPrices({
            city: selectedCity || undefined,
            brand: selectedBrand || undefined,
            category: selectedCategory || undefined,
            source: selectedSource || undefined,
          }),
          api.adminGetPriceAuditLogs(),
          api.getFuelProducts().catch(() => []),
        ]);
        if (isMounted) {
          const rows = Array.isArray(pricesRes) ? pricesRes : [];
          setPrices(rows);
          syncFilterOptions(rows, Array.isArray(productsRes) ? productsRes : []);
          if (Array.isArray(logsRes)) setAuditLogs(logsRes);
        }
      } catch (err: any) {
        if (isMounted) setErrorMsg(err.message || 'Failed to load administrative fuel prices');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchInitial();

    // Subscribe to live price updates across all stations
    const unsub = wsClient.subscribe('prices:all', () => {
      loadData(false);
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [loadData, selectedCity, selectedBrand, selectedCategory, selectedSource, syncFilterOptions]);

  const handleVerify = async (priceId: string) => {
    if (!priceId) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setProcessingId(priceId);
    try {
      await api.adminVerifyFuelPrice(priceId, true);
      setSuccessMsg('Price successfully verified and stamped by Admin.');
      await loadData(false);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to verify price');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (priceId: string) => {
    if (!priceId) return;
    if (!window.confirm('Are you sure you want to reject this fuel price? It will be marked as unverified.')) {
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setProcessingId(priceId);
    try {
      await api.adminVerifyFuelPrice(priceId, false);
      setSuccessMsg('Price change rejected and flagged.');
      await loadData(false);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to reject price');
    } finally {
      setProcessingId(null);
    }
  };

  const handleOpenOverride = (item: any) => {
    setSelectedPriceForOverride(item);
    setOverridePriceInput(item.pricePerUnit?.toString() || '');
    setOverrideReason('');
    setShowOverrideModal(true);
  };

  const handleSubmitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPriceForOverride) return;

    const val = parseFloat(overridePriceInput);
    if (isNaN(val) || val <= 0) {
      setErrorMsg('Please enter a valid price greater than 0');
      return;
    }

    const priceId = getPriceId(selectedPriceForOverride);
    if (!priceId) {
      setErrorMsg('Fuel price identifier missing for selected record');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await api.adminOverrideFuelPrice(priceId, val, overrideReason);
      setSuccessMsg(`Admin override applied to ${selectedPriceForOverride.productName}. Audit log recorded.`);
      setShowOverrideModal(false);
      await loadData(false);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to apply admin override');
    } finally {
      setIsSubmitting(false);
    }
  };

  const availableCities = cityOptions;
  const availableBrands = brandOptions;

  const filteredPrices = prices.filter((p) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.pumpName?.toLowerCase().includes(q) ||
      p.productName?.toLowerCase().includes(q) ||
      p.city?.toLowerCase().includes(q) ||
      (p.pumpBrand || p.brand)?.toLowerCase().includes(q)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredPrices.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedPrices = filteredPrices.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Fuel className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">National Retail Fuel Pricing Console</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Centrally monitor, verify, and audit retail fuel prices published across all regional partner petrol pumps.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 text-xs font-semibold">
            <button
              onClick={() => setActiveSubTab('prices')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                activeSubTab === 'prices'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Prices & Verification ({prices.length})
            </button>
            <button
              onClick={() => setActiveSubTab('audit')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                activeSubTab === 'audit'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Audit Logs ({auditLogs.length})
            </button>
          </div>

          <button
            onClick={() => { loadData(); }}
            disabled={isLoading}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
        </div>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-600 hover:text-emerald-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-red-600 hover:text-red-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeSubTab === 'prices' ? (
        <>
          {/* Filters Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            {/* Search */}
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search station, brand, city, or fuel..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-blue-600"
              />
            </div>

            {/* City Filter */}
            <div>
              <select
                value={selectedCity}
                onChange={(e) => {
                  setSelectedCity(e.target.value);
                  setPage(1);
                }}
                className="w-full py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:border-blue-600"
              >
                <option value="">All Cities</option>
                {availableCities.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Brand Filter */}
            <div>
              <select
                value={selectedBrand}
                onChange={(e) => {
                  setSelectedBrand(e.target.value);
                  setPage(1);
                }}
                className="w-full py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:border-blue-600"
              >
                <option value="">All Brands</option>
                {availableBrands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            {/* Category Filter */}
            <div>
              <select
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setPage(1);
                }}
                className="w-full py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:border-blue-600"
              >
                <option value="">All Fuel Types</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            {/* Source Filter */}
            <div>
              <select
                value={selectedSource}
                onChange={(e) => {
                  setSelectedSource(e.target.value);
                  setPage(1);
                }}
                className="w-full py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:border-blue-600"
              >
                <option value="">All Sources</option>
                {sourceOptions.map((src) => (
                  <option key={src} value={src}>
                    {formatPriceSource(src)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Master Prices Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Published Fuel Rates ({filteredPrices.length} records)
              </h3>
              <span className="text-xs text-slate-400">Live Database Ledger</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Station & Location</th>
                    <th className="py-3 px-4">Fuel Product</th>
                    <th className="py-3 px-4">Price / Unit</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Last Verified</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Loading fuel pricing ledger...
                      </td>
                    </tr>
                  ) : paginatedPrices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No fuel prices match the specified filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedPrices.map((item) => {
                      const pid = getPriceId(item);
                      const isRowBusy = processingId === pid;
                      return (
                      <tr key={pid} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{item.pumpName}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <span className="font-semibold text-blue-600">{item.pumpBrand || item.brand}</span>
                            <span>•</span>
                            <span>{item.city}{item.area ? `, ${item.area}` : ''}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-semibold text-slate-800">{item.productName}</span>
                          <span className="block text-[10px] text-slate-400 uppercase">{item.fuelCategory}</span>
                        </td>
                        <td className="py-3.5 px-4 font-mono-nums">
                          <strong className="text-sm font-extrabold text-slate-900">
                            ₹{item.pricePerUnit?.toFixed(2)}
                          </strong>
                          <span className="text-[10px] text-slate-400 ml-1">/{item.unit || 'L'}</span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[10px] font-semibold border border-slate-200">
                            {formatPriceSource(item.source)}
                          </span>
                          {item.sourceReference && (
                            <span className="block text-[10px] text-slate-400 truncate max-w-[140px]" title={item.sourceReference}>
                              {item.sourceReference}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono-nums text-slate-600">
                          {formatVerificationTime(item.verifiedAt)}
                        </td>
                        <td className="py-3.5 px-4">
                          {item.source === 'ADMIN_VERIFIED' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              <ShieldCheck className="w-3 h-3" /> Admin Verified
                            </span>
                          ) : item.source === 'AREA_INDICATIVE' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                              Indicative
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleVerify(pid)}
                              disabled={isRowBusy}
                              className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-700 font-bold rounded-lg border border-emerald-200 text-[11px] transition-colors cursor-pointer"
                              title="Stamp Admin Verification"
                            >
                              {isRowBusy ? '...' : 'Verify'}
                            </button>
                            <button
                              onClick={() => handleOpenOverride(item)}
                              disabled={isRowBusy}
                              className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-blue-700 font-bold rounded-lg border border-blue-200 text-[11px] transition-colors cursor-pointer"
                              title="Override Price with Audit Trail"
                            >
                              Override
                            </button>
                            <button
                              onClick={() => handleReject(pid)}
                              disabled={isRowBusy}
                              className="px-2.5 py-1 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 font-bold rounded-lg border border-red-200 text-[11px] transition-colors cursor-pointer"
                              title="Reject price"
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {filteredPrices.length > pageSize && (
              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/50">
                <span>
                  Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredPrices.length)} of {filteredPrices.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
                  >
                    Prev
                  </button>
                  <span className="px-2 font-semibold text-slate-700">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage >= totalPages}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Audit Logs Tab */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs space-y-4 p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">Official Price Audit Trail</h3>
            </div>
            <span className="text-xs text-slate-500 font-mono-nums">
              {auditLogs.length} immutable records
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Pump ID</th>
                  <th className="py-2.5 px-3">Product ID</th>
                  <th className="py-2.5 px-3">Previous Value</th>
                  <th className="py-2.5 px-3">New Value</th>
                  <th className="py-2.5 px-3">User / Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      No administrative price audit logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-3 font-mono-nums text-slate-600 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-3 font-bold">
                        <span className={`px-2 py-0.5 rounded text-[10px] ${
                          log.action.includes('OVERRIDE')
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : log.action.includes('VERIFY')
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}>
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono-nums text-slate-600">{log.pumpId}</td>
                      <td className="py-3 px-3 font-mono-nums text-slate-500">{log.fuelProductId || '—'}</td>
                      <td className="py-3 px-3 text-slate-400 font-mono-nums">{log.oldValue || '—'}</td>
                      <td className="py-3 px-3 text-slate-900 font-bold font-mono-nums">{log.newValue || '—'}</td>
                      <td className="py-3 px-3 text-slate-600">
                        {log.userId || log.source || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Override Modal */}
      {showOverrideModal && selectedPriceForOverride && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-purple-600" />
                <h3 className="text-base font-bold text-slate-900">Admin Price Override</h3>
              </div>
              <button
                onClick={() => setShowOverrideModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 text-xs text-purple-900">
              <strong>Audit Notice:</strong> Every administrative override is logged with your Administrator identity, previous rate, and justification notes.
            </div>

            <form onSubmit={handleSubmitOverride} className="space-y-4">
              <div>
                <span className="text-xs text-slate-500 block">Target Station</span>
                <strong className="text-sm font-bold text-slate-900 block">
                  {selectedPriceForOverride.pumpName} ({selectedPriceForOverride.brand})
                </strong>
                <span className="text-xs text-slate-600">
                  Product: {selectedPriceForOverride.productName}
                </span>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Mandated Price per Unit (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="500.00"
                    required
                    value={overridePriceInput}
                    onChange={(e) => setOverridePriceInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-4 py-2.5 text-base font-extrabold font-mono-nums text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Reason for Override (Recorded in Audit Log)
                </label>
                <textarea
                  required
                  rows={2}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Enter regulatory or verification reason for this price override..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-800 focus:outline-none focus:border-purple-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowOverrideModal(false)}
                  className="px-4 py-2.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs transition-colors flex items-center gap-1.5"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Applying...</span>
                    </>
                  ) : (
                    <span>Confirm Override</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
