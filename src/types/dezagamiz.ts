export type CardNetwork = 'Uzcard' | 'Humo' | 'Visa' | 'Mastercard' | 'Veltrix' | 'GazPay' | 'dezagamiz';

export type PersonalCardTier = 'standard' | 'prime';

export type PersonalCardStyle = 'cobalt' | 'arctic' | 'night';

export type PersonalCardTxType = 'issue_topup' | 'topup' | 'payment' | 'cashback';

export interface PersonalCardTransaction {
  id: string;
  type: PersonalCardTxType;
  amountUzs: number;
  balanceAfterUzs: number;
  description: string;
  stationName?: string;
  receiptCode?: string;
  createdAt: string;
}

export interface DezagamizPersonalCard {
  id: string;
  cardNumber: string;
  maskedNumber: string;
  last4: string;
  holderName: string;
  expiry: string;
  tier: PersonalCardTier;
  style: PersonalCardStyle;
  balanceUzs: number;
  bonusUzs: number;
  cashbackRate: number;
  isFrozen: boolean;
  carModel: string;
  plateNumber: string;
  issuedAt: string;
  transactions?: PersonalCardTransaction[];
}

export type FuelCode = 'metan' | 'propan' | 'ai80' | 'ai92' | 'ai95' | 'dt';

export type OrderStage =
  | 'paid'
  | 'attendant_approaching'
  | 'fueling'
  | 'completed';

export type AppView =
  | 'fuel'
  | 'stations'
  | 'assistant'
  | 'showcase'
  | 'history'
  | 'profile'
  | 'creator';

export type AccessRole = 'admin' | 'driver';

export type AdminProfileRole =
  | 'boss'
  | 'admin'
  | 'operator'
  | 'moderator';

export type StationCity = 'Ташкент' | 'Самарканд' | 'Бухара' | 'Фергана';

export type StationCityFilter = 'all' | StationCity;

export type LocationSourceMode = 'gps' | 'city' | 'custom';

export type GeoPermissionState =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported';

export type GpsErrorCode =
  | 'PERMISSION_DENIED'
  | 'POSITION_UNAVAILABLE'
  | 'TIMEOUT'
  | 'UNSUPPORTED';

export interface LinkedCard {
  id: string;
  network: CardNetwork;
  maskedNumber: string;
  last4: string;
  expiry: string;
  holderName: string;
  isDefault: boolean;
  addedAt: string;
}

export interface DriverVehicle {
  id: string;
  carModel: string;
  plateNumber: string;
  preferredFuel: FuelCode;
  isDefault: boolean;
  addedAt: string;
}

export interface DriverUser {
  id: string;
  fullName: string;
  phone: string;
  avatarUrl?: string | null;
  carModel: string;
  plateNumber: string;
  preferredFuel: FuelCode;
  vehicles?: DriverVehicle[];
  isRegistered: boolean;
  cards: LinkedCard[];
  personalCard?: DezagamizPersonalCard | null;
  createdAt: string;
}

export interface AttendantInfo {
  id: string;
  name: string;
  experienceYears: number;
  rating: number;
  shiftBadge: string;
}

export interface StationBay {
  number: number;
  available: boolean;
  supportedFuels: FuelCode[];
}

export type NearbyPlaceCategory = 'all' | 'gas_station' | 'cafe' | 'store' | 'service' | 'other';

export interface LatLngPoint {
  lat: number;
  lng: number;
  label?: string;
  accuracy?: number;
  heading?: number | null;
  speed?: number | null;
  isLive?: boolean;
  updatedAt?: number;
}

export interface NearbyPlaceItem {
  id: string;
  name: string;
  address: string;
  category: Exclude<NearbyPlaceCategory, 'all'>;
  primaryTypeLabel: string;
  lat: number;
  lng: number;
  distanceKm: number;
  googleMapsURI?: string;
}

export type StationOperationalStatus = 'open' | 'busy' | 'maintenance';
export type StationQueueLevel = 'low' | 'medium' | 'high';
export type StationSortMode =
  | 'nearest'
  | 'best_nearby'
  | 'cheapest'
  | 'most_expensive'
  | 'popular'
  | 'favorites';

export type OperationFilterType = 'all' | 'refuels' | 'topups' | 'cashback';

export interface UnifiedOperationItem {
  id: string;
  kind: 'refuel' | 'topup' | 'cashback';
  direction: 'in' | 'out';
  title: string;
  subtitle: string;
  amountUzs: number;
  cashbackUzs?: number;
  balanceAfterUzs?: number;
  receiptCode?: string;
  stationId?: string;
  stationName?: string;
  carModel?: string;
  plateNumber?: string;
  fuelCode?: FuelCode;
  createdAt: string;
  order?: FuelOrder;
  transaction?: PersonalCardTransaction;
}

export type MarketPricingMode =
  | 'standard'
  | 'winter_peak'
  | 'night_tariff'
  | 'discount';

export interface FuelPriceSnapshot {
  price: number;
  basePrice: number;
  deltaUzs: number;
  deltaPct: number;
  trend: 'up' | 'down' | 'flat';
}

export interface MarketPricingState {
  mode: MarketPricingMode;
  adjustments: Partial<Record<FuelCode, number>>;
  tickOffset?: number;
  updatedAt: string;
}

export interface FuelStation {
  id: string;
  name: string;
  city: 'Ташкент' | 'Самарканд' | 'Бухара' | 'Фергана';
  address: string;
  geocodeQuery: string;
  lat?: number;
  lng?: number;
  placeId?: string;
  formattedAddress?: string;
  distanceKm: number;
  isOpen24h: boolean;
  operationalStatus?: StationOperationalStatus;
  queueLevel?: StationQueueLevel;
  estimatedWaitMinutes?: number;
  popularityScore?: number;
  disabledFuels?: FuelCode[];
  prices: Partial<Record<FuelCode, number>>;
  basePrices?: Partial<Record<FuelCode, number>>;
  priceSnapshots?: Partial<Record<FuelCode, FuelPriceSnapshot>>;
  bays: StationBay[];
  attendants: AttendantInfo[];
}

export type StationSearchMatchTier = 'exact' | 'similar';

export type StationSearchMatchReason =
  | 'exact_name'
  | 'exact_city'
  | 'exact_address'
  | 'exact_fuel'
  | 'similar_city'
  | 'similar_fuel'
  | 'similar_text';

export interface RankedStation extends FuelStation {
  straightDistanceKm: number | null;
  supportsSelectedFuel: boolean;
  hasAvailableBayForFuel: boolean;
  freeBaysForFuel: number;
  bestScore?: number;
  vehicleCompatible?: boolean;
  searchMatchTier?: StationSearchMatchTier;
  searchMatchReason?: StationSearchMatchReason;
  searchMatchScore?: number;
}

export interface FuelOrder {
  id: string;
  receiptCode: string;
  userId: string;
  stationId: string;
  stationName: string;
  stationAddress: string;
  city: string;
  bayNumber: number;
  fuelCode: FuelCode;
  fuelLabel: string;
  unit: 'м³' | 'л';
  pricePerUnit: number;
  amountUzs: number;
  targetVolume: number;
  dispensedVolume: number;
  cardId: string;
  cardMasked: string;
  cardNetwork: CardNetwork;
  cashbackUzs?: number;
  carModel: string;
  plateNumber: string;
  attendant: AttendantInfo;
  stage: OrderStage;
  etaSeconds: number;
  rating?: number;
  marketModeAtOrder?: MarketPricingMode;
  priceLockedAt?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface GuestRecord {
  id: string;
  deviceToken: string;
  startedAt: string;
  expiresAt: string;
  userId: string;
}

export interface SessionPayload {
  authenticated: boolean;
  isCreator: boolean;
  creatorRole: AccessRole | null;
  adminProfileRole?: AdminProfileRole | null;
  availableAdminRoles?: AdminProfileRole[];
  isGuest: boolean;
  guestExpiresAt: string | null;
  guestExpired?: boolean;
  user: DriverUser | null;
  activeOrder: FuelOrder | null;
  orders: FuelOrder[];
}

export interface CreatorDriverSummary {
  id: string;
  fullName: string;
  phone: string;
  carModel: string;
  plateNumber: string;
  preferredFuel: FuelCode;
  cardsCount: number;
  primaryCardMasked: string;
  createdAt: string;
}

export interface CreatorDemoEvent {
  id: string;
  timestamp: string;
  type: 'order' | 'station_update' | 'safety_check' | 'security';
  title: string;
  detail: string;
}

export interface CreatorOverview {
  stats: {
    totalDrivers: number;
    totalOrders: number;
    activeOrdersCount: number;
    totalRevenueUzs: number;
    totalGasM3: number;
  };
  drivers: CreatorDriverSummary[];
  orders: FuelOrder[];
  stations: FuelStation[];
  events?: CreatorDemoEvent[];
  marketPricing?: MarketPricingState;
}

export type MelodySynthPreset =
  | 'rhodes'
  | 'warm_pad'
  | 'pluck'
  | 'chime'
  | 'bass_groove';

export interface MelodyNote {
  freqHz: number;
  offsetBeats: number;
  durationBeats: number;
  velocity?: number;
}

export interface PersonalTrack {
  id: string;
  title: string;
  subtitle: string;
  kind: 'melody' | 'audio';
  source: 'preset' | 'gemini' | 'custom' | 'upload';
  bpm?: number;
  keySignature?: string;
  synthPreset?: MelodySynthPreset;
  notes?: MelodyNote[];
  durationSeconds: number;
  audioUrl?: string;
  mimeType?: string;
  createdAt: string;
}

export interface MusicPreferences {
  activeTrackId: string | null;
  fuelingChimeTrackId: string | null;
  autoPlayOnFueling: boolean;
  volume: number;
}

export type AssistantAction =
  | {
      type: 'select_station';
      stationId: string;
      stationName?: string;
      fuelCode?: FuelCode;
      navigateTo?: 'fuel' | 'stations';
      actionKind?: 'map' | 'route';
      label?: string;
      lat?: number;
      lng?: number;
    }
  | {
      type: 'navigate';
      view: AppView;
      autoNavigate?: boolean;
      label?: string;
    }
  | {
      type: 'app_control';
      theme?: 'light' | 'dark' | 'toggle';
      language?: 'ru' | 'uz' | 'en' | 'kk' | 'tr';
      liveGps?: 'on' | 'off';
    }
  | {
      type: 'melody_created';
      track: PersonalTrack;
      setAsFuelingChime?: boolean;
    }
  | {
      type: 'music_control';
      action: 'play' | 'pause' | 'next' | 'play_station_alert';
    };

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  actions?: AssistantAction[];
}
