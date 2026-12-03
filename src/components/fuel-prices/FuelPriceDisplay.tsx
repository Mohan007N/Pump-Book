import React from 'react';
import { Fuel, ShieldCheck, AlertCircle, Clock, Info, CheckCircle2 } from 'lucide-react';
import { FuelPriceItem } from '../../types';
import { formatPriceSource, formatVerificationTime } from '../../utils/fuelPriceHelpers';

interface FuelPriceDisplayProps {
  prices?: FuelPriceItem[];
  pumpName?: string;
  brand?: string;
  isLoading?: boolean;
  onSelectStation?: () => void;
  variant?: 'card' | 'compact' | 'selector';
  selectedFuelId?: string;
  onSelectFuel?: (priceItem: FuelPriceItem) => void;
}

function resolveUnitPrice(item: Partial<FuelPriceItem> & { pricePerUnit?: number }): number | null {
  const raw = item?.pricePerLitre ?? item?.pricePerUnit;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export const FuelPriceDisplay: React.FC<FuelPriceDisplayProps> = ({
  prices,
  pumpName,
  brand,
  isLoading,
  onSelectStation,
  variant = 'card',
  selectedFuelId,
  onSelectFuel,
}) => {
  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-center items-center py-10 space-y-3">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs text-slate-500 font-medium">Fetching verified station prices...</span>
      </div>
    );
  }

  // If no pump is selected
  if (!pumpName && (!prices || prices.length === 0)) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-xs flex flex-col justify-between space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Station Pricing
            </span>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
              <Fuel className="w-4 h-4 text-blue-600" />
              <span>Fuel Prices</span>
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">
            No Station Selected
          </span>
        </div>

        <div className="py-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
            <Fuel className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-800">Select a station to view fuel prices</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
              Fuel rates vary by outlet and are verified directly per petrol pump.
            </p>
          </div>
          {onSelectStation && (
            <button
              onClick={onSelectStation}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3.5 py-1.5 rounded-xl transition-colors cursor-pointer"
            >
              Browse Nearby Stations
            </button>
          )}
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center gap-3 text-xs text-slate-600">
          <Info className="w-4 h-4 text-slate-500 shrink-0" />
          <span>FuelSlot verifies prices for each individual station. No hard-coded rates.</span>
        </div>
      </div>
    );
  }

  const hasPrices = prices && prices.length > 0;

  // Selector mode (for PumpDetailsScreen / BookingFlow)
  if (variant === 'selector') {
    if (!hasPrices) {
      return (
        <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/70 text-center text-amber-800 text-xs">
          <AlertCircle className="w-4 h-4 mx-auto mb-1 text-amber-600" />
          <span className="font-semibold block">Price unavailable for this station</span>
          <span className="text-[11px] text-amber-700">Verification in progress with pump operator.</span>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {prices.map((item) => {
          const unitPrice = resolveUnitPrice(item);
          const isSelected = selectedFuelId === item.priceId || selectedFuelId === (item.fuelType || '').toLowerCase();
          const isUnavailable = unitPrice === null;

          return (
            <button
              key={item.priceId || `${item.fuelProductId}-${item.fuelType}`}
              type="button"
              disabled={isUnavailable}
              onClick={() => onSelectFuel && onSelectFuel(item)}
              className={`p-3.5 sm:p-4 rounded-xl border text-left transition-all cursor-pointer ${
                isSelected
                  ? 'bg-blue-50 border-blue-600 text-blue-900 ring-2 ring-blue-600 shadow-xs'
                  : isUnavailable
                  ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed opacity-60'
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800 hover:shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold block truncate">{item.productName || item.fuelType}</span>
                {isSelected && <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />}
              </div>

              {isUnavailable ? (
                <div className="mt-2 text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 inline-block">
                  Price unavailable
                </div>
              ) : (
                <>
                  <div className="text-lg sm:text-xl font-extrabold font-mono-nums text-slate-900 mt-1 block">
                    ₹{unitPrice.toFixed(2)}
                  </div>
                  <span className="text-[10px] text-slate-400 block">per {item.unit || 'Litre'}</span>
                </>
              )}

              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                <span className={`font-semibold ${item.isIndicative ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {item.isIndicative ? 'Indicative' : formatPriceSource(item.source)}
                </span>
                {item.isStale && (
                  <span className="text-amber-600 font-medium">Update pending</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  // Compact badge mode (for list cards)
  if (variant === 'compact') {
    if (!hasPrices) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
          <AlertCircle className="w-3 h-3 text-amber-500" />
          Price unavailable
        </span>
      );
    }

    const primaryPrice = prices.find((p) => p.fuelType === 'PETROL') || prices[0];
    const primaryUnitPrice = primaryPrice ? resolveUnitPrice(primaryPrice) : null;
    if (primaryUnitPrice === null) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
          <AlertCircle className="w-3 h-3 text-amber-500" />
          Price unavailable
        </span>
      );
    }
    const label = (primaryPrice.productName || primaryPrice.fuelType || 'Fuel').split(' ')[0];
    return (
      <div className="text-xs font-mono-nums">
        <span className="text-slate-400 mr-1">{label}:</span>
        <strong className="text-slate-900 font-bold">₹{primaryUnitPrice.toFixed(2)}/{primaryPrice.unit || 'L'}</strong>
        {primaryPrice.isIndicative && (
          <span className="ml-1 text-[10px] text-amber-600 font-medium">(Indicative)</span>
        )}
      </div>
    );
  }

  // Standard Card mode (for HomeScreen selected station)
  const latestVerifiedAt = prices && prices.length > 0 ? prices[0].verifiedAt : undefined;
  const primarySource = prices && prices.length > 0 ? prices[0].source : undefined;
  const isAnyStale = prices?.some((p) => p.isStale);
  const isAnyIndicative = prices?.some((p) => p.isIndicative);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-xs flex flex-col justify-between space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Station Fuel Prices
          </span>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5 truncate max-w-[220px] sm:max-w-xs" title={pumpName}>
            <Fuel className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="truncate">{pumpName || 'Selected Station'}</span>
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          {brand && (
            <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-200">
              {brand}
            </span>
          )}
          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
            isAnyIndicative
              ? 'text-amber-800 bg-amber-50 border-amber-200'
              : 'text-emerald-700 bg-emerald-50 border-emerald-200'
          }`}>
            {isAnyIndicative ? 'Indicative' : 'Verified'}
          </span>
        </div>
      </div>

      {/* Price Grid */}
      {!hasPrices ? (
        <div className="py-6 text-center space-y-2">
          <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800">Price unavailable</h3>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            No verified price is currently published for this station.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          {prices.slice(0, 3).map((item) => {
            const unitPrice = resolveUnitPrice(item);
            return (
              <div
                key={item.priceId || `${item.fuelProductId}-${item.fuelType}`}
                className={`p-3 sm:p-3.5 rounded-xl border text-center transition-all ${
                  item.fuelType === 'PREMIUM_PETROL'
                    ? 'bg-blue-50/60 border-blue-100'
                    : 'bg-slate-50 border-slate-100'
                }`}
              >
                <span className="text-[11px] sm:text-xs font-semibold text-slate-600 block truncate" title={item.productName}>
                  {item.productName || item.fuelType}
                </span>
                <span className="text-base sm:text-lg lg:text-xl font-extrabold text-slate-900 font-mono-nums mt-1 block">
                  {unitPrice !== null ? `₹${unitPrice.toFixed(2)}` : 'N/A'}
                </span>
                <span className="text-[10px] text-slate-400">/{item.unit || 'L'}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Verification footer info */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs text-slate-600">
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 text-slate-600">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>{formatVerificationTime(latestVerifiedAt)}</span>
          </span>
          <span className="font-semibold text-slate-700">
            Source: {formatPriceSource(primarySource)}
          </span>
        </div>

        {isAnyStale ? (
          <div className="text-[11px] text-amber-700 flex items-center gap-1 font-medium">
            <AlertCircle className="w-3 h-3 text-amber-600 shrink-0" />
            <span>Price update pending from station manager.</span>
          </div>
        ) : isAnyIndicative ? (
          <div className="text-[11px] text-amber-700 flex items-center gap-1">
            <Info className="w-3 h-3 text-amber-600 shrink-0" />
            <span>Prices may vary slightly by outlet. Indicative rate displayed.</span>
          </div>
        ) : (
          <div className="text-[11px] text-emerald-700 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
            <span>Verified station rate directly associated with this pump.</span>
          </div>
        )}
      </div>
    </div>
  );
};
