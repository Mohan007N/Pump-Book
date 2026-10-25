import { FuelType, VehicleCategory } from '../types';

export interface VehicleConfig {
  id: VehicleCategory;
  title: string;
  badge: string;
  subTitle: string;
  allocatedBay: string;
  bayShort: string;
  avgTurnaround: string;
  compatibleFuels: FuelType[];
  defaultFuel: FuelType;
  defaultAmount: number;
  presetAmounts: number[];
  sampleNumber: string;
  sampleModel: string;
}

export const VEHICLE_CONFIGS: Record<VehicleCategory, VehicleConfig> = {
  two_wheeler: {
    id: 'two_wheeler',
    title: 'Two Wheeler',
    badge: 'Bike / Scooter',
    subTitle: 'Motorcycle, Scooter, EV 2W',
    allocatedBay: 'Bay 2W-1 (Rapid Bike Lane)',
    bayShort: 'Bay 2W-1',
    avgTurnaround: '< 2 mins wait',
    compatibleFuels: ['petrol', 'premium'],
    defaultFuel: 'petrol',
    defaultAmount: 300,
    presetAmounts: [150, 300, 500, 800, 1000],
    sampleNumber: 'TN 07 AQ 2190',
    sampleModel: 'Royal Enfield Classic 350',
  },
  four_wheeler: {
    id: 'four_wheeler',
    title: '4-Wheeler / Car',
    badge: 'Car / SUV',
    subTitle: 'Sedan, Hatchback, SUV, Taxi',
    allocatedBay: 'Bay 1 (Express Car Bay)',
    bayShort: 'Bay 1',
    avgTurnaround: '~3-5 mins wait',
    compatibleFuels: ['petrol', 'diesel', 'premium', 'cng'],
    defaultFuel: 'petrol',
    defaultAmount: 1000,
    presetAmounts: [500, 1000, 1500, 2000, 2500],
    sampleNumber: 'TN 09 BX 4589',
    sampleModel: 'Hyundai Creta SX',
  },
  auto_gas: {
    id: 'auto_gas',
    title: 'Auto / Gas (CNG)',
    badge: '3-Wheeler / Auto',
    subTitle: 'Auto Rickshaw, Commercial 3W, CNG',
    allocatedBay: 'Bay G-1 (CNG Auto Dispenser)',
    bayShort: 'Bay G-1',
    avgTurnaround: '~3-4 mins wait',
    compatibleFuels: ['cng', 'petrol'],
    defaultFuel: 'cng',
    defaultAmount: 400,
    presetAmounts: [200, 300, 400, 500, 700],
    sampleNumber: 'TN 04 AA 1234',
    sampleModel: 'Bajaj Compact 4S Auto',
  },
  lorry_heavy: {
    id: 'lorry_heavy',
    title: 'Lorry / Heavy',
    badge: 'Truck / Bus / Heavy',
    subTitle: 'Lorries, Commercial Trucks, Buses',
    allocatedBay: 'Bay H-1 (Commercial Heavy Lane)',
    bayShort: 'Bay H-1',
    avgTurnaround: '~8-10 mins wait (High-Flow 80L/min)',
    compatibleFuels: ['diesel'],
    defaultFuel: 'diesel',
    defaultAmount: 5000,
    presetAmounts: [2000, 5000, 10000, 15000, 25000],
    sampleNumber: 'TN 21 TT 9801',
    sampleModel: 'Tata Prima 4028.S Truck',
  },
};
