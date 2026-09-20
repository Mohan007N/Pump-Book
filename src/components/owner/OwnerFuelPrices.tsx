import React, { useState, useEffect, useCallback } from 'react';
import {
  Fuel,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Edit3,
  History,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { wsClient } from '../../services/websocket';
import { FuelPriceItem, FuelPriceHistoryItem, FuelProduct } from '../../types';
import { formatPriceSource, formatVerificationTime } from '../../utils/fuelPriceHelpers';

interface OwnerFuelPricesProps {
  pumpId: string;
  pumpName: string;
}

export const OwnerFuelPrices: React.FC<OwnerFuelPricesProps> = ({ pumpId, pumpName }) => {
  const [prices, setPrices] = useState<FuelPriceItem[]>([]);
  const [history, setHistory] = useState<FuelPriceHistoryItem[]>([]);
  const [products, setProducts] = useState<FuelProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Edit/Update Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<{
    priceId?: string;
    fuelProductId: string;
    productName: string;
    currentPrice: number;
    unit: string;
  } | null>(null);
  const [newPriceInput, setNewPriceInput] = useState<string>('');
  const [newSource, setNewSource] = useState<string>('PUMP_VERIFIED');
  const [sourceRef, setSourceRef] = useState<string>('');

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setIsLoading(true);
    setErrorMsg(null);
    try {
      const [priceRes, histRes, prodRes] = await Promise.all([
        api.getPumpFuelPrices(pumpId),
        api.getPumpFuelPriceHistory(pumpId),
        api.getFuelProducts(),
      ]);
      if (priceRes && Array.isArray(priceRes.prices)) {
        setPrices(priceRes.prices);
      } else {
        setPrices([]);
      }
      if (Array.isArray(histRes)) {
        setHistory(histRes);
      }
      if (Array.isArray(prodRes)) {
        setProducts(prodRes);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load fuel prices');
    } finally {
      setIsLoading(false);
    }
  }, [pumpId]);

  useEffect(() => {
    let isMounted = true;
    const fetchInitial = async () => {
      try {
        const [priceRes, histRes, prodRes] = await Promise.all([
          api.getPumpFuelPrices(pumpId),
          api.getPumpFuelPriceHistory(pumpId),
          api.getFuelProducts(),
        ]);
        if (isMounted) {
          if (priceRes && Array.isArray(priceRes.prices)) setPrices(priceRes.prices);
          if (Array.isArray(histRes)) setHistory(histRes);
          if (Array.isArray(prodRes)) setProducts(prodRes);
        }
      } catch (err: any) {
        if (isMounted) setErrorMsg(err.message || 'Failed to load fuel prices');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchInitial();

    // Subscribe to live price updates for this pump
    const unsub = wsClient.subscribe(`pump:${pumpId}`, (msg: any) => {
      if (msg?.type === 'fuel-price.updated' || msg?.type === 'fuel-price.batch-updated') {
        loadData(false);
      }
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [loadData, pumpId]);

  const handleOpenUpdateModal = (item?: FuelPriceItem) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (item) {
      setEditingItem({
        priceId: item.priceId,
        fuelProductId: item.fuelProductId,
        productName: item.productName,
        currentPrice: item.pricePerLitre,
        unit: item.unit,
      });
      setNewPriceInput(item.pricePerLitre.toString());
      setNewSource(item.source || 'PUMP_VERIFIED');
      setSourceRef(item.sourceReference || 'Daily Morning Dipstick Calibration');
    } else {
      // New product addition
      const availableProd = products[0];
      if (availableProd) {
        setEditingItem({
          fuelProductId: availableProd.id,
          productName: availableProd.name,
          currentPrice: 0,
          unit: availableProd.unit || 'L',
        });
        setNewPriceInput('');
        setNewSource('PUMP_VERIFIED');
        setSourceRef('Forecourt Price Notice Board');
      }
    }
    setShowModal(true);
  };

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    const priceNum = parseFloat(newPriceInput);
    if (isNaN(priceNum) || priceNum <= 0) {
      setErrorMsg('Please enter a valid price strictly greater than 0.00');
      return;
    }

    if (priceNum > 500) {
      setErrorMsg('Price exceeds maximum allowed limit of ₹500.00 / unit');
      return;
    }

    setIsUpdating(true);
    try {
      if (editingItem.priceId) {
        // Update existing price
        await api.updatePumpFuelPrice(pumpId, editingItem.priceId, {
          pricePerUnit: priceNum,
          source: newSource,
          sourceReference: sourceRef || 'Pump Owner Terminal',
        });
      } else {
        // Create new price
        await api.createPumpFuelPrice(pumpId, {
          fuelProductId: editingItem.fuelProductId,
          pricePerUnit: priceNum,
          source: newSource,
          sourceReference: sourceRef || 'Pump Owner Terminal',
        });
      }

      setSuccessMsg(`Price updated successfully for ${editingItem.productName}`);
      setShowModal(false);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update fuel price');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Notice */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Fuel className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">Station Fuel Price Management</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Publish verified retail fuel rates for <span className="font-semibold text-slate-700">{pumpName}</span>. Prices update live on customer mobile screens.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => { loadData(); }}
            disabled={isLoading}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
            title="Refresh prices"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            onClick={() => handleOpenUpdateModal()}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Edit3 className="w-4 h-4" />
            <span>Update / Add Price</span>
          </button>
        </div>
      </div>

      {/* Messages */}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between animate-in fade-in duration-200">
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
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center justify-between animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-red-600 hover:text-red-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Current Active Prices Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs uppercase font-bold tracking-wider text-slate-500">
            Current Published Prices
          </h3>
          <span className="text-xs text-slate-400">
            {prices.length} fuel products active
          </span>
        </div>

        {prices.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
            <h4 className="text-sm font-bold text-slate-800">No prices configured for this station</h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Please publish verified prices so drivers searching nearby can view and book fuel slots.
            </p>
            <button
              onClick={() => handleOpenUpdateModal()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              Add Initial Price
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {prices.map((item) => (
              <div
                key={item.priceId}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-200 transition-all flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        {item.fuelType}
                      </span>
                      <h4 className="text-base font-bold text-slate-900 mt-0.5">{item.productName}</h4>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                        item.isIndicative
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {item.isIndicative ? 'Indicative' : 'Verified'}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline gap-1.5 font-mono-nums">
                    <span className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                      ₹{item.pricePerLitre.toFixed(2)}
                    </span>
                    <span className="text-xs text-slate-400 font-normal">/ {item.unit || 'L'}</span>
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-500">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Source:</span>
                      <span className="font-semibold text-slate-700">{formatPriceSource(item.source)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Last Verified:</span>
                      <span className="font-mono-nums text-slate-700">{formatVerificationTime(item.verifiedAt)}</span>
                    </div>
                    {item.isStale && (
                      <div className="text-[11px] text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        Price update pending
                      </div>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => handleOpenUpdateModal(item)}
                  className="w-full py-2.5 px-3 bg-slate-50 hover:bg-blue-50 text-blue-700 font-bold rounded-xl border border-slate-200 hover:border-blue-200 text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Update Price</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Price Change Audit History */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">Immutable Price Change History</h3>
          </div>
          <span className="text-xs text-slate-500 font-mono-nums">
            {history.length} auditable events recorded
          </span>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">No price changes recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Date & Time</th>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">Previous</th>
                  <th className="py-2.5 px-3">New Price</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3">Changed By</th>
                  <th className="py-2.5 px-3">Reference / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-3 font-mono-nums text-slate-600 whitespace-nowrap">
                      {new Date(record.changedAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-900">{record.productName}</td>
                    <td className="py-3 px-3 font-mono-nums text-slate-400">
                      {record.oldPrice !== null ? `₹${record.oldPrice.toFixed(2)}` : 'Initial'}
                    </td>
                    <td className="py-3 px-3 font-mono-nums font-bold text-slate-900">
                      ₹{record.newPrice.toFixed(2)}
                    </td>
                    <td className="py-3 px-3">
                      <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[10px] font-medium border border-slate-200">
                        {formatPriceSource(record.source)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600">{record.changedBy || 'Owner'}</td>
                    <td className="py-3 px-3 text-slate-500 max-w-xs truncate" title={record.sourceReference}>
                      {record.sourceReference || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Update Modal */}
      {showModal && editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Fuel className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">
                  {editingItem.priceId ? `Update ${editingItem.productName}` : 'Add Fuel Product Price'}
                </h3>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePrice} className="space-y-4">
              {/* Product Selection if adding new */}
              {!editingItem.priceId && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Select Fuel Product
                  </label>
                  <select
                    value={editingItem.fuelProductId}
                    onChange={(e) => {
                      const sel = products.find((p) => p.id === e.target.value);
                      if (sel) {
                        setEditingItem({
                          ...editingItem,
                          fuelProductId: sel.id,
                          productName: sel.name,
                          unit: sel.unit || 'L',
                        });
                      }
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 font-medium focus:outline-none focus:border-blue-600"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.category})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Price input */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Retail Price per Litre / Unit (₹)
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
                    value={newPriceInput}
                    onChange={(e) => setNewPriceInput(e.target.value)}
                    placeholder="e.g. 100.75"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-4 py-2.5 text-base font-extrabold font-mono-nums text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>
                {editingItem.currentPrice > 0 && (
                  <span className="text-[11px] text-slate-400 mt-1 block">
                    Current price: ₹{editingItem.currentPrice.toFixed(2)}
                  </span>
                )}
              </div>

              {/* Source Verification */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Verification Source
                </label>
                <select
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 font-medium focus:outline-none focus:border-blue-600"
                >
                  <option value="PUMP_VERIFIED">Pump Verified (Owner Daily Calibration)</option>
                  <option value="ADMIN_VERIFIED">Admin Verified</option>
                  <option value="AREA_INDICATIVE">Indicative Area Price</option>
                </select>
              </div>

              {/* Reference / Reason */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Audit Reference / Notice Details
                </label>
                <input
                  type="text"
                  value={sourceRef}
                  onChange={(e) => setSourceRef(e.target.value)}
                  placeholder="e.g. Daily Forecourt Price Totem display check"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs transition-colors flex items-center gap-1.5"
                >
                  {isUpdating ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Publish Price</span>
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
