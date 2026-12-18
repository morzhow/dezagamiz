import type {
  AdminProfileRole,
  AppView,
  CardNetwork,
  DezagamizPersonalCard,
  DriverUser,
  DriverVehicle,
  FuelCode,
  FuelOrder,
  FuelPriceSnapshot,
  FuelStation,
  LatLngPoint,
  LinkedCard,
  MarketPricingMode,
  MarketPricingState,
  NearbyPlaceItem,
  OperationFilterType,
  OrderStage,
  PersonalCardTier,
  PersonalCardTransaction,
  RankedStation,
  StationCity,
  StationCityFilter,
  StationQueueLevel,
  StationSearchMatchReason,
  StationSearchMatchTier,
  StationSortMode,
  UnifiedOperationItem,
} from '../types/dezagamiz';

export const ALL_FUEL_CODES: readonly FuelCode[] = [
  'ai80',
  'ai92',
  'ai95',
  'dt',
  'metan',
  'propan',
];

export const FUEL_META: Record<
  FuelCode,
  { label: string; shortLabel: string; unit: 'м³' | 'л'; pressureLabel?: string }
> = {
  metan: {
    label: 'Метан (CNG)',
    shortLabel: 'Метан',
    unit: 'м³',
    pressureLabel: '200 бар',
  },
  propan: {
    label: 'Пропан (LPG)',
    shortLabel: 'Пропан',
    unit: 'л',
    pressureLabel: '16 бар',
  },
  ai80: {
    label: 'Бензин АИ-80',
    shortLabel: 'АИ-80',
    unit: 'л',
  },
  ai92: {
    label: 'Бензин АИ-92',
    shortLabel: 'АИ-92',
    unit: 'л',
  },
  ai95: {
    label: 'Бензин АИ-95',
    shortLabel: 'АИ-95',
    unit: 'л',
  },
  dt: {
    label: 'Дизельное топливо (ДТ)',
    shortLabel: 'ДТ',
    unit: 'л',
  },
};

export const ORDER_STAGE_SEQUENCE: OrderStage[] = [
  'paid',
  'attendant_approaching',
  'fueling',
  'completed',
];

export function normalizeDigits(input: string): string {
  return input.replace(/\D/g, '');
}

export function formatUzbekPhone(input: string): string {
  let digits = normalizeDigits(input);
  if (digits.startsWith('998')) {
    digits = digits.slice(3);
  } else if (digits.startsWith('8') && digits.length > 9) {
    digits = digits.slice(1);
  }
  digits = digits.slice(0, 9);

  if (digits.length === 0) return '+998 ';
  const p1 = digits.slice(0, 2);
  const p2 = digits.slice(2, 5);
  const p3 = digits.slice(5, 7);
  const p4 = digits.slice(7, 9);

  let out = `+998 ${p1}`;
  if (p2) out += ` ${p2}`;
  if (p3) out += ` ${p3}`;
  if (p4) out += ` ${p4}`;
  return out;
}

export function validateUzbekPhone(phone: string): boolean {
  const digits = normalizeDigits(phone);
  return /^998\d{9}$/.test(digits);
}

export function generateSmsVerificationCode(): string {
  return Math.floor(1000 + Math.random() * 9000).toString();
}

export function verifySmsCode(
  sentCode: string | null | undefined,
  smsInput: string,
): boolean {
  if (!sentCode) return false;
  return smsInput.replace(/\D/g, '') === sentCode.trim();
}

export function normalizeUzbekPlate(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateUzbekPlate(plate: string): boolean {
  const compact = plate.toUpperCase().replace(/[^0-9A-Z]/g, '');
  // Standard Uzbekistan private/commercial plates:
  // 01A777AA (2 digits + 1 letter + 3 digits + 2 letters)
  // 01777AAA (2 digits + 3 digits + 3 letters)
  return /^(0[1-9]|[1-9][0-9])([A-Z]\d{3}[A-Z]{2}|\d{3}[A-Z]{3})$/.test(compact);
}

export function detectCardNetwork(cardInput: string): CardNetwork | null {
  const digits = normalizeDigits(cardInput);
  if (digits.length < 4) return null;
  if (digits.startsWith('8600') || digits.startsWith('5614')) return 'Uzcard';
  if (digits.startsWith('9860')) return 'Humo';
  if (digits.startsWith('4')) return 'Visa';
  const firstTwo = Number(digits.slice(0, 2));
  const firstFour = Number(digits.slice(0, 4));
  if (
    (firstTwo >= 51 && firstTwo <= 55) ||
    (firstFour >= 2221 && firstFour <= 2720)
  ) {
    return 'Mastercard';
  }
  return null;
}

export function displayCardNetwork(network: CardNetwork): string {
  if (network === 'dezagamiz' || network === 'GazPay' || network === 'Veltrix') return 'Veltrix';
  return network;
}

export function formatCardNumberInput(input: string): string {
  const digits = normalizeDigits(input).slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function passesLuhn(digits: string): boolean {
  if (!/^\d{16}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let val = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      val *= 2;
      if (val > 9) val -= 9;
    }
    sum += val;
  }
  return sum % 10 === 0;
}

export function validateCardNumber(cardInput: string): {
  valid: boolean;
  network: CardNetwork | null;
  error?: string;
} {
  const digits = normalizeDigits(cardInput);
  if (digits.length !== 16) {
    return {
      valid: false,
      network: detectCardNetwork(digits),
      error: 'Введите 16 цифр номера карты',
    };
  }
  const network = detectCardNetwork(digits);
  if (!network) {
    return {
      valid: false,
      network: null,
      error: 'Поддерживаются карты Uzcard (8600), Humo (9860), Visa и Mastercard',
    };
  }
  if (!passesLuhn(digits)) {
    return {
      valid: false,
      network,
      error: 'Некорректный контрольный номер карты',
    };
  }
  return { valid: true, network };
}

export function formatExpiryInput(input: string): string {
  const digits = normalizeDigits(input).slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function validateCardExpiry(
  expiry: string,
  referenceDate: Date = new Date('2026-11-14T00:00:00Z'),
): boolean {
  const match = /^(\d{2})\/(\d{2})$/.exec(expiry.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  if (year < refYear) return false;
  if (year === refYear && month < refMonth) return false;
  return true;
}

export function maskCardNumber(cardInput: string): string {
  const digits = normalizeDigits(cardInput);
  const last4 = digits.slice(-4);
  const first4 = digits.slice(0, 4);
  if (digits.length < 8) return `•••• ${last4}`;
  return `${first4} •••• •••• ${last4}`;
}

export function calculateFuelVolume(
  amountUzs: number,
  pricePerUnit: number,
): number {
  if (amountUzs <= 0 || pricePerUnit <= 0) return 0;
  return Math.round((amountUzs / pricePerUnit) * 100) / 100;
}

export function formatUzs(amount: number): string {
  const rounded = Math.round(amount);
  const formatted = rounded
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${formatted} сум`;
}

export function getNextOrderStage(current: OrderStage): OrderStage {
  const idx = ORDER_STAGE_SEQUENCE.indexOf(current);
  if (idx === -1 || idx >= ORDER_STAGE_SEQUENCE.length - 1) {
    return 'completed';
  }
  return ORDER_STAGE_SEQUENCE[idx + 1];
}

export function canAccessApp(user: DriverUser | null): boolean {
  if (!user) return false;
  return Boolean(user.isRegistered && Array.isArray(user.cards) && user.cards.length > 0);
}

export const CREATOR_ACCESS_CODE = 'DezagamizBoss88';

export const CREATOR_ROLE_CODES: Record<AdminProfileRole, string> = {
  boss: 'DezagamizBoss88',
  admin: 'MorzhowichKittisiwich88',
  operator: 'OperatorAGNKC77',
  moderator: 'JuryDemo2026',
};

export function normalizeAdminProfileRole(raw: unknown): AdminProfileRole | null {
  switch (raw) {
    case 'boss':
    case 'super_admin':
      return 'boss';
    case 'admin':
    case 'network_director':
      return 'admin';
    case 'operator':
    case 'senior_operator':
      return 'operator';
    case 'moderator':
    case 'jury_demo':
      return 'moderator';
    default:
      return null;
  }
}

export function resolveAvailableAdminRolesByCode(
  code: string,
): AdminProfileRole[] {
  const normalized = code.trim();
  if (!normalized) return [];
  if (normalized === CREATOR_ROLE_CODES.boss) {
    return ['boss'];
  }
  if (normalized === CREATOR_ROLE_CODES.admin) {
    return ['admin'];
  }
  if (normalized === CREATOR_ROLE_CODES.operator) {
    return ['operator'];
  }
  if (normalized === CREATOR_ROLE_CODES.moderator) {
    return ['moderator'];
  }
  return [];
}

export function getAvailableRolesForProfile(
  role: AdminProfileRole | null | undefined,
): AdminProfileRole[] {
  if (!role) return [];
  return [role];
}

export function resolveCreatorRoleByCode(
  code: string,
  preferredRole?: AdminProfileRole | null,
): AdminProfileRole | null {
  const available = resolveAvailableAdminRolesByCode(code);
  if (available.length === 0) return null;
  if (preferredRole && available.includes(preferredRole)) {
    return preferredRole;
  }
  return available[0];
}

export function verifyCreatorCode(code: string): boolean {
  return resolveCreatorRoleByCode(code) !== null;
}

export const GUEST_MAX_DAYS = 3;
export const GUEST_DURATION_MS = GUEST_MAX_DAYS * 24 * 60 * 60 * 1000;

export function computeGuestExpiresAt(startedAtMs: number = Date.now()): string {
  return new Date(startedAtMs + GUEST_DURATION_MS).toISOString();
}

export function isGuestExpired(
  expiresAtIso: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!expiresAtIso) return true;
  const expiresMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresMs)) return true;
  return expiresMs <= nowMs;
}

export function getGuestRemainingMs(
  expiresAtIso: string | null | undefined,
  nowMs: number = Date.now(),
): number {
  if (!expiresAtIso) return 0;
  const expiresMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresMs)) return 0;
  const diff = expiresMs - nowMs;
  if (diff <= 0) return 0;
  return Math.min(GUEST_DURATION_MS, diff);
}

export function formatGuestRemaining(
  expiresAtIso: string | null | undefined,
  lang: 'ru' | 'uz' | 'en' | 'kk' | 'tr' = 'ru',
  nowMs: number = Date.now(),
): string {
  const remaining = getGuestRemainingMs(expiresAtIso, nowMs);
  if (remaining <= 0) return '0';
  const totalMinutes = Math.floor(remaining / 60000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  const labels = {
    ru: { d: 'дн.', h: 'ч.', m: 'мин.' },
    uz: { d: 'kun', h: 'soat', m: 'daq.' },
    en: { d: 'd', h: 'h', m: 'm' },
    kk: { d: 'күн', h: 'сағ', m: 'мин' },
    tr: { d: 'g', h: 'sa', m: 'dk' },
  }[lang];

  if (days > 0) {
    return `${days} ${labels.d} ${hours} ${labels.h}`;
  }
  if (hours > 0) {
    return `${hours} ${labels.h} ${minutes} ${labels.m}`;
  }
  return `${Math.max(1, minutes)} ${labels.m}`;
}

export function haversineDistanceKm(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const km = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return km < 1 ? Math.round(km * 1000) / 1000 : Math.round(km * 100) / 100;
}

export function isFuelEnabledOnStation(
  station: FuelStation,
  fuelCode: FuelCode,
): boolean {
  if (!station.prices[fuelCode]) return false;
  if (station.disabledFuels && station.disabledFuels.includes(fuelCode)) {
    return false;
  }
  return station.bays.some((b) => b.supportedFuels.includes(fuelCode));
}

export function getEffectiveQueueLevel(station: FuelStation): StationQueueLevel {
  if (station.queueLevel) return station.queueLevel;
  const total = Math.max(1, station.bays.length);
  const free = station.bays.filter((b) => b.available).length;
  const ratio = free / total;
  if (ratio >= 0.55) return 'low';
  if (ratio >= 0.25) return 'medium';
  return 'high';
}

export function countAvailableBaysForFuel(
  station: FuelStation,
  fuelFilter: FuelCode | 'all',
): number {
  if (station.operationalStatus === 'maintenance') {
    return 0;
  }
  if (fuelFilter === 'all') {
    return station.bays.filter((b) => b.available).length;
  }
  if (!isFuelEnabledOnStation(station, fuelFilter)) return 0;
  return station.bays.filter(
    (b) => b.available && b.supportedFuels.includes(fuelFilter),
  ).length;
}

export function stationSupportsFuel(
  station: FuelStation,
  fuelFilter: FuelCode | 'all',
  requireAvailableBay: boolean = false,
): boolean {
  if (fuelFilter === 'all') {
    if (station.operationalStatus === 'maintenance' && requireAvailableBay) {
      return false;
    }
    return requireAvailableBay
      ? station.bays.some((b) => b.available)
      : station.bays.length > 0;
  }
  if (!isFuelEnabledOnStation(station, fuelFilter)) return false;
  if (!requireAvailableBay) return true;
  return countAvailableBaysForFuel(station, fuelFilter) > 0;
}

export function computeStationBestScore(
  station: RankedStation,
  vehicleProfile?: VehicleFuelProfile | null,
): number {
  let score = 0;

  // 1. Operational status
  const op = station.operationalStatus || 'open';
  if (op === 'open') score += 100;
  else if (op === 'busy') score += 55;
  else score -= 250;

  // 2. Fuel filter support & free bay
  if (station.supportsSelectedFuel) score += 40;
  if (station.hasAvailableBayForFuel) score += 30;

  // 3. Compatibility with driver's car model
  if (vehicleProfile && vehicleProfile.powertrain !== 'ev_only') {
    const hasCarFuel = vehicleProfile.supportedFuels.some((code) =>
      isFuelEnabledOnStation(station, code),
    );
    score += hasCarFuel ? 35 : -55;
  }

  // 4. Queue load & bay freedom ratio
  const queue = getEffectiveQueueLevel(station);
  if (queue === 'low') score += 28;
  else if (queue === 'medium') score += 12;
  else score -= 18;

  const totalBays = Math.max(1, station.bays.length);
  const freeBays =
    station.operationalStatus === 'maintenance'
      ? 0
      : station.bays.filter((b) => b.available).length;
  score += Math.round((freeBays / totalBays) * 16);

  // 5. Distance penalty (closer is better)
  const distKm = station.straightDistanceKm ?? station.distanceKm;
  score -= Math.min(80, Math.round(distKm * 2.4));

  return score;
}

export function rankStationsByProximity(
  origin: LatLngPoint | null,
  stations: FuelStation[],
  fuelFilter: FuelCode | 'all' = 'all',
  vehicleCarModel?: string | null,
): RankedStation[] {
  const vehicleProfile = vehicleCarModel
    ? getVehicleFuelProfile(vehicleCarModel)
    : null;

  const ranked: RankedStation[] = stations.map((station) => {
    const hasCoords =
      typeof station.lat === 'number' &&
      Number.isFinite(station.lat) &&
      typeof station.lng === 'number' &&
      Number.isFinite(station.lng);
    let straightDistanceKm: number | null = null;
    if (origin && hasCoords) {
      straightDistanceKm = haversineDistanceKm(origin, {
        lat: station.lat as number,
        lng: station.lng as number,
      });
    } else if (origin) {
      const cityCenter = UZBEKISTAN_CITY_CENTERS[station.city];
      if (cityCenter) {
        const cityDist = haversineDistanceKm(origin, cityCenter);
        straightDistanceKm = cityDist < 15 ? station.distanceKm : cityDist;
      }
    }
    const supportsSelectedFuel = stationSupportsFuel(station, fuelFilter, false);
    const freeBaysForFuel = countAvailableBaysForFuel(station, fuelFilter);
    const hasAvailableBayForFuel = freeBaysForFuel > 0;
    const vehicleCompatible =
      !vehicleProfile || vehicleProfile.powertrain === 'ev_only'
        ? true
        : vehicleProfile.supportedFuels.some((code) =>
            isFuelEnabledOnStation(station, code),
          );

    const base: RankedStation = {
      ...station,
      straightDistanceKm,
      supportsSelectedFuel,
      hasAvailableBayForFuel,
      freeBaysForFuel,
      vehicleCompatible,
    };
    base.bestScore = computeStationBestScore(base, vehicleProfile);
    return base;
  });

  ranked.sort((a, b) => {
    // 1. Matching fuel first
    if (a.supportsSelectedFuel !== b.supportsSelectedFuel) {
      return a.supportsSelectedFuel ? -1 : 1;
    }
    // 2. Available bay for selected fuel preferred
    if (a.hasAvailableBayForFuel !== b.hasAvailableBayForFuel) {
      return a.hasAvailableBayForFuel ? -1 : 1;
    }
    // 3. Nearest computed distance (straight-line km) when coordinates or city anchor are known
    const distA = a.straightDistanceKm ?? Number.POSITIVE_INFINITY;
    const distB = b.straightDistanceKm ?? Number.POSITIVE_INFINITY;
    if (distA !== distB) {
      return distA - distB;
    }
    // 4. Fallback to catalog distanceKm
    return a.distanceKm - b.distanceKm;
  });

  return ranked;
}

export function rankStationsBestNearby(
  origin: LatLngPoint | null,
  stations: FuelStation[],
  fuelFilter: FuelCode | 'all' = 'all',
  vehicleCarModel?: string | null,
): RankedStation[] {
  const ranked = rankStationsByProximity(
    origin,
    stations,
    fuelFilter,
    vehicleCarModel,
  );
  ranked.sort((a, b) => {
    const aMaint = a.operationalStatus === 'maintenance' ? 1 : 0;
    const bMaint = b.operationalStatus === 'maintenance' ? 1 : 0;
    if (aMaint !== bMaint) return aMaint - bMaint;
    if (a.supportsSelectedFuel !== b.supportsSelectedFuel) {
      return a.supportsSelectedFuel ? -1 : 1;
    }
    if (a.hasAvailableBayForFuel !== b.hasAvailableBayForFuel) {
      return a.hasAvailableBayForFuel ? -1 : 1;
    }
    const scoreDiff = (b.bestScore ?? 0) - (a.bestScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const distA = a.straightDistanceKm ?? a.distanceKm;
    const distB = b.straightDistanceKm ?? b.distanceKm;
    return distA - distB;
  });
  return ranked;
}

export function getStationMinPrice(
  station: FuelStation,
  fuelFilter: FuelCode | 'all' = 'all',
): number {
  if (fuelFilter !== 'all') {
    const p = station.prices[fuelFilter];
    return typeof p === 'number' && isFuelEnabledOnStation(station, fuelFilter)
      ? p
      : Number.POSITIVE_INFINITY;
  }
  const enabledPrices = ALL_FUEL_CODES
    .filter((code) => isFuelEnabledOnStation(station, code) && typeof station.prices[code] === 'number')
    .map((code) => station.prices[code] as number);
  return enabledPrices.length > 0 ? Math.min(...enabledPrices) : Number.POSITIVE_INFINITY;
}

export function getStationMaxPrice(
  station: FuelStation,
  fuelFilter: FuelCode | 'all' = 'all',
): number {
  if (fuelFilter !== 'all') {
    const p = station.prices[fuelFilter];
    return typeof p === 'number' && isFuelEnabledOnStation(station, fuelFilter)
      ? p
      : 0;
  }
  const enabledPrices = ALL_FUEL_CODES
    .filter((code) => isFuelEnabledOnStation(station, code) && typeof station.prices[code] === 'number')
    .map((code) => station.prices[code] as number);
  return enabledPrices.length > 0 ? Math.max(...enabledPrices) : 0;
}

export function getStationPopularityValue(station: FuelStation): number {
  const base = typeof station.popularityScore === 'number' ? station.popularityScore : 80;
  const maxRating =
    station.attendants.length > 0
      ? Math.max(...station.attendants.map((a) => a.rating || 4.8))
      : 4.8;
  const freeBays = station.bays.filter((b) => b.available).length;
  return base * 10 + Math.round(maxRating * 20) + freeBays * 3;
}

const CYR_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ғ: 'g', д: 'd', е: 'e', ё: 'e',
  ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', қ: 'q', л: 'l', м: 'm',
  н: 'n', о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
  ү: 'u', ў: 'o', ф: 'f', х: 'x', ҳ: 'h', ц: 's', ч: 'ch', ш: 'sh',
  щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
  і: 'i', ә: 'a', ң: 'n', һ: 'h',
};

export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[’'`ʻʼ]/g, '')
    .replace(/o['’`ʻ]?/gi, (m) => (m.length > 1 ? 'o' : m))
    .replace(/g['’`ʻ]?/gi, (m) => (m.length > 1 ? 'g' : m))
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function toSearchLatin(input: string): string {
  const norm = normalizeSearchText(input);
  let out = '';
  for (const ch of norm) {
    out += CYR_TO_LATIN[ch] ?? ch;
  }
  return out
    .replace(/kh/g, 'x')
    .replace(/ph/g, 'f')
    .replace(/ts/g, 's')
    .replace(/ya/g, 'a')
    .replace(/\s+/g, ' ')
    .trim();
}

const CITY_SEARCH_ALIASES: Record<StationCity, string[]> = {
  Ташкент: ['ташкент', 'toshkent', 'tashkent', 'taskent'],
  Самарканд: ['самарканд', 'samarqand', 'samarkand', 'semarkand'],
  Бухара: ['бухара', 'buxoro', 'bukhara', 'buhara'],
  Фергана: ['фергана', 'фаргона', 'fargona', 'fergana', 'fergan'],
};

const FUEL_SEARCH_ALIASES: Record<FuelCode, string[]> = {
  metan: ['метан', 'metan', 'cng', 'agnks', 'агнкс', 'агткш', 'газ', 'gaz'],
  propan: ['пропан', 'propan', 'lpg', 'газ', 'gaz'],
  ai80: ['аи80', 'аи 80', 'ai80', 'ai 80', '80', 'бензин', 'benzin', 'petrol'],
  ai92: ['аи92', 'аи 92', 'ai92', 'ai 92', '92', 'бензин', 'benzin', 'petrol'],
  ai95: ['аи95', 'аи 95', 'ai95', 'ai 95', '95', 'бензин', 'benzin', 'petrol'],
  dt: ['дт', 'дизель', 'дизел', 'dt', 'diesel', 'dizel', 'солярка', 'solyarka'],
};

export function detectQueryFuelHints(query: string): FuelCode[] {
  const qNorm = normalizeSearchText(query);
  const qLat = toSearchLatin(query);
  const matched: FuelCode[] = [];
  for (const code of ALL_FUEL_CODES) {
    const hit = FUEL_SEARCH_ALIASES[code].some(
      (alias) => qNorm.includes(alias) || qLat.includes(toSearchLatin(alias)),
    );
    if (hit) matched.push(code);
  }
  return matched;
}

export function detectQueryCityHints(query: string): StationCity[] {
  const qNorm = normalizeSearchText(query);
  const qLat = toSearchLatin(query);
  const matched: StationCity[] = [];
  for (const city of Object.keys(CITY_SEARCH_ALIASES) as StationCity[]) {
    const hit = CITY_SEARCH_ALIASES[city].some(
      (alias) =>
        qNorm.includes(alias) ||
        qLat.includes(toSearchLatin(alias)) ||
        (alias.length >= 4 && qLat.length >= 4 && alias.startsWith(qLat)),
    );
    if (hit) matched.push(city);
  }
  return matched;
}

export function evaluateStationSearchMatch(
  station: FuelStation,
  query: string,
  extraLocalizedText?: string,
  queryCitiesHint?: readonly StationCity[],
): {
  tier: StationSearchMatchTier | 'none';
  score: number;
  reason: StationSearchMatchReason | null;
} {
  const qNorm = normalizeSearchText(query);
  const qLat = toSearchLatin(query);
  if (!qNorm) return { tier: 'none', score: 0, reason: null };

  const tokensNorm = qNorm.split(' ').filter(Boolean);
  const tokensLat = qLat.split(' ').filter(Boolean);

  const nameNorm = normalizeSearchText(station.name);
  const nameLat = toSearchLatin(station.name);
  const cityAliases = CITY_SEARCH_ALIASES[station.city] || [];
  const cityNorm = `${normalizeSearchText(station.city)} ${cityAliases.join(' ')}`;
  const cityLat = `${toSearchLatin(station.city)} ${cityAliases.map(toSearchLatin).join(' ')}`;
  const addrNorm = normalizeSearchText(
    `${station.address} ${station.formattedAddress || ''} ${station.geocodeQuery || ''} ${extraLocalizedText || ''}`,
  );
  const addrLat = toSearchLatin(
    `${station.address} ${station.formattedAddress || ''} ${station.geocodeQuery || ''} ${extraLocalizedText || ''}`,
  );

  const enabledFuelCodes = ALL_FUEL_CODES.filter(
    (code) => typeof station.prices[code] === 'number' && isFuelEnabledOnStation(station, code),
  );
  const fuelTokensNorm = enabledFuelCodes.flatMap((c) => FUEL_SEARCH_ALIASES[c]).join(' ');
  const fuelTokensLat = toSearchLatin(fuelTokensNorm);

  const combinedNorm = `${nameNorm} ${cityNorm} ${addrNorm} ${fuelTokensNorm}`;
  const combinedLat = `${nameLat} ${cityLat} ${addrLat} ${fuelTokensLat}`;

  const tokenMatchesExact = (tN: string, tL: string): boolean => {
    if (combinedNorm.includes(tN)) return true;
    if (tL.length >= 2 && combinedLat.includes(tL)) return true;
    return false;
  };

  // 1. Exact full phrase matches (highest precedence)
  if (nameNorm.includes(qNorm) || (qLat.length >= 2 && nameLat.includes(qLat))) {
    const startsBonus = nameNorm.startsWith(qNorm) || nameLat.startsWith(qLat) ? 35 : 0;
    return { tier: 'exact', score: 300 + startsBonus, reason: 'exact_name' };
  }
  if (cityNorm.includes(qNorm) || (qLat.length >= 2 && cityLat.includes(qLat))) {
    return { tier: 'exact', score: 260, reason: 'exact_city' };
  }
  if (addrNorm.includes(qNorm) || (qLat.length >= 2 && addrLat.includes(qLat))) {
    return { tier: 'exact', score: 240, reason: 'exact_address' };
  }

  // 2. All query tokens match across name/city/address/enabled fuel
  const allTokensMatch =
    tokensNorm.length > 0 &&
    tokensNorm.every((tN, idx) => tokenMatchesExact(tN, tokensLat[idx] || tN));
  if (allTokensMatch) {
    const queryFuels = detectQueryFuelHints(query);
    const fuelOnlyExact =
      queryFuels.length > 0 &&
      queryFuels.every((f) => enabledFuelCodes.includes(f));
    return {
      tier: 'exact',
      score: fuelOnlyExact ? 225 : 230,
      reason: fuelOnlyExact ? 'exact_fuel' : 'exact_address',
    };
  }

  // 3. Similar matches: partial token overlap, prefix stems (>=3 chars), same city, or similar fuel
  let partialTokenHits = 0;
  for (let i = 0; i < tokensNorm.length; i++) {
    const tN = tokensNorm[i];
    const tL = tokensLat[i] || tN;
    if (tokenMatchesExact(tN, tL)) {
      partialTokenHits += 2;
      continue;
    }
    const stem = tL.length >= 4 ? tL.slice(0, Math.max(3, tL.length - 1)) : tL;
    if (stem.length >= 3 && combinedLat.includes(stem)) {
      partialTokenHits += 1;
    }
  }
  if (partialTokenHits > 0) {
    return {
      tier: 'similar',
      score: 140 + partialTokenHits * 15,
      reason: 'similar_text',
    };
  }

  if (queryCitiesHint && queryCitiesHint.includes(station.city)) {
    return { tier: 'similar', score: 120, reason: 'similar_city' };
  }

  const queryFuels = detectQueryFuelHints(query);
  if (queryFuels.length > 0 && queryFuels.some((f) => enabledFuelCodes.includes(f))) {
    return { tier: 'similar', score: 110, reason: 'similar_fuel' };
  }

  return { tier: 'none', score: 0, reason: null };
}

export function filterStationsByQuery(
  stations: FuelStation[],
  query: string,
  extraLocalizedById?: Record<string, string>,
): FuelStation[] {
  const q = normalizeSearchText(query);
  if (!q) return stations;

  // Identify cities of exact hits so similar stations in the same city stay visible right behind exact hits
  const exactCities = new Set<StationCity>(detectQueryCityHints(query));
  const preliminary = stations.map((st) => {
    const res = evaluateStationSearchMatch(st, query, extraLocalizedById?.[st.id]);
    if (res.tier === 'exact') exactCities.add(st.city);
    return { st, res };
  });

  const hintCities = Array.from(exactCities);
  const matched = preliminary
    .map(({ st, res }) => {
      if (res.tier !== 'none') return { st, res };
      if (hintCities.includes(st.city)) {
        return {
          st,
          res: { tier: 'similar' as const, score: 100, reason: 'similar_city' as const },
        };
      }
      return { st, res };
    })
    .filter(({ res }) => res.tier !== 'none');

  matched.sort((a, b) => {
    const tierA = a.res.tier === 'exact' ? 2 : 1;
    const tierB = b.res.tier === 'exact' ? 2 : 1;
    if (tierA !== tierB) return tierB - tierA;
    if (a.res.score !== b.res.score) return b.res.score - a.res.score;
    return 0;
  });

  return matched.map(({ st }) => st);
}

export function rankStationsWithMode(
  origin: LatLngPoint | null,
  stations: FuelStation[],
  fuelFilter: FuelCode | 'all' = 'all',
  sortMode: StationSortMode = 'nearest',
  vehicleCarModel?: string | null,
  favoriteStationIds: readonly string[] = [],
): RankedStation[] {
  if (sortMode === 'best_nearby') {
    return rankStationsBestNearby(origin, stations, fuelFilter, vehicleCarModel);
  }
  if (sortMode === 'cheapest') {
    const ranked = rankStationsByProximity(origin, stations, fuelFilter, vehicleCarModel);
    ranked.sort((a, b) => {
      const aMaint = a.operationalStatus === 'maintenance' ? 1 : 0;
      const bMaint = b.operationalStatus === 'maintenance' ? 1 : 0;
      if (aMaint !== bMaint) return aMaint - bMaint;
      if (a.supportsSelectedFuel !== b.supportsSelectedFuel) {
        return a.supportsSelectedFuel ? -1 : 1;
      }
      const priceA = getStationMinPrice(a, fuelFilter);
      const priceB = getStationMinPrice(b, fuelFilter);
      if (priceA !== priceB) return priceA - priceB;
      const distA = a.straightDistanceKm ?? a.distanceKm;
      const distB = b.straightDistanceKm ?? b.distanceKm;
      return distA - distB;
    });
    return ranked;
  }
  if (sortMode === 'most_expensive') {
    const ranked = rankStationsByProximity(origin, stations, fuelFilter, vehicleCarModel);
    ranked.sort((a, b) => {
      const aMaint = a.operationalStatus === 'maintenance' ? 1 : 0;
      const bMaint = b.operationalStatus === 'maintenance' ? 1 : 0;
      if (aMaint !== bMaint) return aMaint - bMaint;
      if (a.supportsSelectedFuel !== b.supportsSelectedFuel) {
        return a.supportsSelectedFuel ? -1 : 1;
      }
      const priceA = getStationMaxPrice(a, fuelFilter);
      const priceB = getStationMaxPrice(b, fuelFilter);
      if (priceA !== priceB) return priceB - priceA;
      const distA = a.straightDistanceKm ?? a.distanceKm;
      const distB = b.straightDistanceKm ?? b.distanceKm;
      return distA - distB;
    });
    return ranked;
  }
  if (sortMode === 'popular') {
    const ranked = rankStationsByProximity(origin, stations, fuelFilter, vehicleCarModel);
    ranked.sort((a, b) => {
      const aMaint = a.operationalStatus === 'maintenance' ? 1 : 0;
      const bMaint = b.operationalStatus === 'maintenance' ? 1 : 0;
      if (aMaint !== bMaint) return aMaint - bMaint;
      if (a.supportsSelectedFuel !== b.supportsSelectedFuel) {
        return a.supportsSelectedFuel ? -1 : 1;
      }
      const popDiff = getStationPopularityValue(b) - getStationPopularityValue(a);
      if (popDiff !== 0) return popDiff;
      const distA = a.straightDistanceKm ?? a.distanceKm;
      const distB = b.straightDistanceKm ?? b.distanceKm;
      return distA - distB;
    });
    return ranked;
  }
  if (sortMode === 'favorites') {
    const favSet = new Set(favoriteStationIds);
    const ranked = rankStationsBestNearby(origin, stations, fuelFilter, vehicleCarModel);
    ranked.sort((a, b) => {
      const aFav = favSet.has(a.id) ? 1 : 0;
      const bFav = favSet.has(b.id) ? 1 : 0;
      if (aFav !== bFav) return bFav - aFav;
      const aMaint = a.operationalStatus === 'maintenance' ? 1 : 0;
      const bMaint = b.operationalStatus === 'maintenance' ? 1 : 0;
      if (aMaint !== bMaint) return aMaint - bMaint;
      if (a.supportsSelectedFuel !== b.supportsSelectedFuel) {
        return a.supportsSelectedFuel ? -1 : 1;
      }
      const scoreDiff = (b.bestScore ?? 0) - (a.bestScore ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      const distA = a.straightDistanceKm ?? a.distanceKm;
      const distB = b.straightDistanceKm ?? b.distanceKm;
      return distA - distB;
    });
    return ranked;
  }
  return rankStationsByProximity(origin, stations, fuelFilter, vehicleCarModel);
}

export function searchAndRankStations(params: {
  origin: LatLngPoint | null;
  stations: FuelStation[];
  query?: string;
  fuelFilter?: FuelCode | 'all';
  sortMode?: StationSortMode;
  vehicleCarModel?: string | null;
  favoriteStationIds?: readonly string[];
  onlyOpenNow?: boolean;
  onlyNoQueue?: boolean;
  onlyFreeBays?: boolean;
  onlyFavorites?: boolean;
  localizedTextById?: Record<string, string>;
}): RankedStation[] {
  const {
    origin,
    stations,
    query = '',
    fuelFilter = 'all',
    sortMode = 'best_nearby',
    vehicleCarModel = null,
    favoriteStationIds = [],
    onlyOpenNow = false,
    onlyNoQueue = false,
    onlyFreeBays = false,
    onlyFavorites = false,
    localizedTextById,
  } = params;

  const baseRanked = rankStationsWithMode(
    origin,
    stations,
    fuelFilter,
    sortMode,
    vehicleCarModel,
    favoriteStationIds,
  );

  const favSet = new Set(favoriteStationIds);
  const filtered = baseRanked.filter((st) => {
    if (fuelFilter !== 'all' && !isFuelEnabledOnStation(st, fuelFilter)) {
      return false;
    }
    if (onlyFavorites && !favSet.has(st.id)) {
      return false;
    }
    if (onlyOpenNow) {
      if (st.operationalStatus === 'maintenance') {
        return false;
      }
    }
    if (onlyNoQueue) {
      const opStatus = st.operationalStatus || 'open';
      if (opStatus !== 'open' || getEffectiveQueueLevel(st) !== 'low') {
        return false;
      }
    }
    if (onlyFreeBays) {
      if (st.operationalStatus === 'maintenance' || st.freeBaysForFuel <= 0) {
        return false;
      }
    }
    return true;
  });

  const qNorm = normalizeSearchText(query);
  if (!qNorm) return filtered;

  const exactCities = new Set<StationCity>(detectQueryCityHints(query));
  const preliminary = filtered.map((st, baseIdx) => {
    const match = evaluateStationSearchMatch(st, query, localizedTextById?.[st.id]);
    if (match.tier === 'exact') exactCities.add(st.city);
    return { st, baseIdx, match };
  });

  const hintCities = Array.from(exactCities);
  const scored = preliminary
    .map(({ st, baseIdx, match }) => {
      let resolved = match;
      if (resolved.tier === 'none' && hintCities.includes(st.city)) {
        resolved = { tier: 'similar', score: 100, reason: 'similar_city' };
      }
      if (resolved.tier === 'none') return null;
      return {
        baseIdx,
        station: {
          ...st,
          searchMatchTier: resolved.tier,
          searchMatchReason: resolved.reason || undefined,
          searchMatchScore: resolved.score,
        } as RankedStation,
      };
    })
    .filter((item): item is { baseIdx: number; station: RankedStation } => item !== null);

  // Strict top-first ordering: exact > similar -> relevance tier -> active sort order (distance / bestScore / price)
  scored.sort((a, b) => {
    const aExact = a.station.searchMatchTier === 'exact' ? 1 : 0;
    const bExact = b.station.searchMatchTier === 'exact' ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;

    const scoreBucketA = Math.floor((a.station.searchMatchScore ?? 0) / 20);
    const scoreBucketB = Math.floor((b.station.searchMatchScore ?? 0) / 20);
    if (scoreBucketA !== scoreBucketB) return scoreBucketB - scoreBucketA;

    return a.baseIdx - b.baseIdx;
  });

  return scored.map((item) => item.station);
}

export function prioritizeNearbyPlaces(
  places: NearbyPlaceItem[],
  query: string = '',
  fuelFilter: FuelCode | 'all' = 'all',
): NearbyPlaceItem[] {
  const qNorm = normalizeSearchText(query);
  const qLat = toSearchLatin(query);
  if (!qNorm && fuelFilter === 'all') return places;

  return [...places].sort((a, b) => {
    if (qNorm) {
      const hayA = `${normalizeSearchText(`${a.name} ${a.primaryTypeLabel} ${a.address}`)} ${toSearchLatin(`${a.name} ${a.primaryTypeLabel} ${a.address}`)}`;
      const hayB = `${normalizeSearchText(`${b.name} ${b.primaryTypeLabel} ${b.address}`)} ${toSearchLatin(`${b.name} ${b.primaryTypeLabel} ${b.address}`)}`;
      const hitA = hayA.includes(qNorm) || (qLat.length >= 2 && hayA.includes(qLat)) ? 1 : 0;
      const hitB = hayB.includes(qNorm) || (qLat.length >= 2 && hayB.includes(qLat)) ? 1 : 0;
      if (hitA !== hitB) return hitB - hitA;
    }
    if (fuelFilter !== 'all') {
      const gasA = a.category === 'gas_station' ? 1 : 0;
      const gasB = b.category === 'gas_station' ? 1 : 0;
      if (gasA !== gasB) return gasB - gasA;
    }
    return a.distanceKm - b.distanceKm;
  });
}

export function findNearestStationForFuel(
  origin: LatLngPoint | null,
  stations: FuelStation[],
  fuelFilter: FuelCode | 'all' = 'all',
  sortMode: StationSortMode = 'nearest',
  vehicleCarModel?: string | null,
): RankedStation | null {
  const ranked = rankStationsWithMode(
    origin,
    stations,
    fuelFilter,
    sortMode,
    vehicleCarModel,
  );
  const matching = ranked.filter(
    (s) => s.supportsSelectedFuel && s.operationalStatus !== 'maintenance',
  );
  if (matching.length > 0) return matching[0];
  const anyMatching = ranked.filter((s) => s.supportsSelectedFuel);
  return anyMatching[0] || null;
}

export function formatCoordinates(lat?: number, lng?: number): string {
  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    typeof lng !== 'number' ||
    !Number.isFinite(lng)
  ) {
    return '—';
  }
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function formatRouteDuration(
  durationMillis: number | null | undefined,
  lang: 'ru' | 'uz' | 'en' | 'kk' | 'tr' = 'ru',
): string {
  if (!durationMillis || !Number.isFinite(durationMillis) || durationMillis <= 0) {
    return '—';
  }
  const totalMinutes = Math.max(1, Math.round(durationMillis / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const labels = {
    ru: { h: 'ч', m: 'мин' },
    uz: { h: 'soat', m: 'daq' },
    en: { h: 'h', m: 'min' },
    kk: { h: 'сағ', m: 'мин' },
    tr: { h: 'sa', m: 'dk' },
  }[lang];
  if (hours > 0) {
    return `${hours} ${labels.h} ${mins} ${labels.m}`;
  }
  return `${mins} ${labels.m}`;
}

export function buildGoogleMapsDirectionsUrl(
  origin: LatLngPoint | null,
  destination: LatLngPoint,
): string {
  const params = new URLSearchParams({
    api: '1',
    destination: `${destination.lat},${destination.lng}`,
    travelmode: 'driving',
  });
  if (origin) {
    params.set('origin', `${origin.lat},${origin.lng}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function getDriverVehicles(user: DriverUser): DriverVehicle[] {
  if (Array.isArray(user.vehicles) && user.vehicles.length > 0) {
    const hasDefault = user.vehicles.some((v) => v.isDefault);
    if (hasDefault) return user.vehicles;
    return user.vehicles.map((v, idx) => ({ ...v, isDefault: idx === 0 }));
  }
  return [
    {
      id: `veh-primary-${user.id}`,
      carModel: user.carModel,
      plateNumber: user.plateNumber,
      preferredFuel: user.preferredFuel || 'metan',
      isDefault: true,
      addedAt: user.createdAt,
    },
  ];
}

export function formatDistanceShort(
  distanceKm: number | null | undefined,
  lang: 'ru' | 'uz' | 'en' | 'kk' | 'tr' = 'ru',
): string {
  if (distanceKm === null || distanceKm === undefined || !Number.isFinite(distanceKm)) {
    return '—';
  }
  const units = {
    ru: { m: 'м', km: 'км' },
    uz: { m: 'm', km: 'km' },
    en: { m: 'm', km: 'km' },
    kk: { m: 'м', km: 'км' },
    tr: { m: 'm', km: 'km' },
  }[lang];
  if (distanceKm < 1) {
    return `${Math.max(10, Math.round(distanceKm * 1000))} ${units.m}`;
  }
  return `${Math.round(distanceKm * 10) / 10} ${units.km}`;
}

export function classifyNearbyPlaceCategory(
  primaryType?: string | null,
  types?: string[] | null,
): 'gas_station' | 'cafe' | 'store' | 'service' | 'other' {
  const all = [primaryType || '', ...(types || [])]
    .map((t) => t.toLowerCase())
    .filter(Boolean);

  if (all.some((t) => t.includes('gas_station') || t.includes('electric_vehicle_charging'))) {
    return 'gas_station';
  }
  if (
    all.some(
      (t) =>
        t.includes('cafe') ||
        t.includes('restaurant') ||
        t.includes('bakery') ||
        t.includes('coffee') ||
        t.includes('fast_food') ||
        t.includes('meal_'),
    )
  ) {
    return 'cafe';
  }
  if (
    all.some(
      (t) =>
        t.includes('car_wash') ||
        t.includes('car_repair') ||
        t.includes('auto_') ||
        t.includes('tire') ||
        t.includes('parking'),
    )
  ) {
    return 'service';
  }
  if (
    all.some(
      (t) =>
        t.includes('store') ||
        t.includes('supermarket') ||
        t.includes('grocery') ||
        t.includes('market') ||
        t.includes('pharmacy') ||
        t.includes('shopping_mall') ||
        t.includes('atm') ||
        t.includes('bank'),
    )
  ) {
    return 'store';
  }
  return 'other';
}

export function shouldRefreshOrigin(
  prev: LatLngPoint | null | undefined,
  next: LatLngPoint,
  thresholdMeters: number = 60,
): boolean {
  if (!prev) return true;
  const distKm = haversineDistanceKm(prev, next);
  return distKm * 1000 >= thresholdMeters;
}

export const DEZAGAMIZ_CARD_BIN = '7788';

export const PERSONAL_CARD_CASHBACK_RATE: Record<PersonalCardTier, number> = {
  standard: 0.03,
  prime: 0.05,
};

export function generateDezagamizCardNumber(randomBodyDigits?: string): string {
  let body11 = (randomBodyDigits || '').replace(/\D/g, '').slice(0, 11);
  while (body11.length < 11) {
    body11 += Math.floor(Math.random() * 10).toString();
  }
  const partial15 = `${DEZAGAMIZ_CARD_BIN}${body11}`;

  // Compute exact Luhn check digit for the 16th position
  let sum = 0;
  for (let i = 0; i < partial15.length; i++) {
    let val = Number(partial15[partial15.length - 1 - i]);
    if (i % 2 === 0) {
      val *= 2;
      if (val > 9) val -= 9;
    }
    sum += val;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${partial15}${checkDigit}`;
}

export function formatDezagamizCardGroups(cardNumber: string): string {
  const digits = normalizeDigits(cardNumber).slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function calculatePersonalCardCashback(
  amountUzs: number,
  tier: PersonalCardTier,
): number {
  if (!Number.isFinite(amountUzs) || amountUzs <= 0) return 0;
  const rate = PERSONAL_CARD_CASHBACK_RATE[tier] ?? 0.03;
  return Math.round(amountUzs * rate);
}

export function validatePersonalCardTopUp(amountUzs: number): {
  valid: boolean;
  error?: string;
} {
  if (!Number.isFinite(amountUzs) || amountUzs < 10000) {
    return {
      valid: false,
      error: 'Минимальная сумма пополнения — 10 000 сум',
    };
  }
  if (amountUzs > 5000000) {
    return {
      valid: false,
      error: 'Максимальная сумма одного пополнения — 5 000 000 сум',
    };
  }
  return { valid: true };
}

export type ThemeMode = 'light' | 'dark';

export const THEME_SWITCH_DURATION_MS = 520;

export function normalizeThemeMode(value: unknown): ThemeMode {
  return value === 'dark' ? 'dark' : 'light';
}

export function getNextThemeMode(current: ThemeMode): ThemeMode {
  return current === 'dark' ? 'light' : 'dark';
}

export type SlideDirection = 'forward' | 'backward';

export const DRIVER_VIEW_ORDER: readonly AppView[] = [
  'fuel',
  'stations',
  'assistant',
  'showcase',
  'history',
  'profile',
  'creator',
];

export const ADMIN_VIEW_ORDER: readonly AppView[] = ['creator', 'stations'];

export const GATE_MODE_ORDER = ['register', 'login', 'guest', 'creator'] as const;

export function getIndexedSlideDirection<T>(
  order: readonly T[],
  prev: T,
  next: T,
): SlideDirection {
  const prevIndex = order.indexOf(prev);
  const nextIndex = order.indexOf(next);
  if (prevIndex === -1 || nextIndex === -1 || nextIndex >= prevIndex) {
    return 'forward';
  }
  return 'backward';
}

export function getPageSlideDirection(
  prevView: AppView,
  nextView: AppView,
  isAdminView: boolean,
): SlideDirection {
  const order = isAdminView ? ADMIN_VIEW_ORDER : DRIVER_VIEW_ORDER;
  return getIndexedSlideDirection(order, prevView, nextView);
}

export const STATION_CITIES: readonly StationCity[] = [
  'Ташкент',
  'Самарканд',
  'Бухара',
  'Фергана',
];

export const UZBEKISTAN_CITY_CENTERS: Record<
  StationCity,
  { lat: number; lng: number; geocodeQuery: string }
> = {
  Ташкент: {
    lat: 41.3111,
    lng: 69.2797,
    geocodeQuery: 'Amir Temur Square, Tashkent, Uzbekistan',
  },
  Самарканд: {
    lat: 39.6542,
    lng: 66.9597,
    geocodeQuery: 'Registan Square, Samarkand, Uzbekistan',
  },
  Бухара: {
    lat: 39.7747,
    lng: 64.4286,
    geocodeQuery: 'Bukhara, Uzbekistan',
  },
  Фергана: {
    lat: 40.3864,
    lng: 71.7864,
    geocodeQuery: 'Fergana, Uzbekistan',
  },
};

export function detectClosestCity(point: LatLngPoint): StationCity {
  let closest: StationCity = 'Ташкент';
  let minDistance = Number.POSITIVE_INFINITY;
  for (const city of STATION_CITIES) {
    const center = UZBEKISTAN_CITY_CENTERS[city];
    const d = haversineDistanceKm(point, center);
    if (d < minDistance) {
      minDistance = d;
      closest = city;
    }
  }
  return closest;
}

export function filterStationsByCity(
  stations: FuelStation[],
  cityFilter: StationCityFilter,
): FuelStation[] {
  if (cityFilter === 'all') return stations;
  return stations.filter((station) => station.city === cityFilter);
}

export const SELECTED_CITY_STORAGE_KEY = 'veltrix_selected_city_v1';

export function isStationCity(value: unknown): value is StationCity {
  return (
    value === 'Ташкент' ||
    value === 'Самарканд' ||
    value === 'Бухара' ||
    value === 'Фергана'
  );
}

export function loadSavedSelectedCity(): StationCity | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SELECTED_CITY_STORAGE_KEY);
    return isStationCity(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveSelectedCity(city: StationCity | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (city && isStationCity(city)) {
      window.localStorage.setItem(SELECTED_CITY_STORAGE_KEY, city);
    } else {
      window.localStorage.removeItem(SELECTED_CITY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function matchIpGeoToCity(payload: {
  city?: unknown;
  region?: unknown;
  countryCode?: unknown;
  lat?: unknown;
  lng?: unknown;
}): StationCity | null {
  const cityText = `${typeof payload.city === 'string' ? payload.city : ''} ${
    typeof payload.region === 'string' ? payload.region : ''
  }`
    .trim()
    .toLowerCase();

  if (
    cityText.includes('fergana') ||
    cityText.includes('fargona') ||
    cityText.includes("farg'ona") ||
    cityText.includes('ферган') ||
    cityText.includes('margilan') ||
    cityText.includes('маргилан') ||
    cityText.includes('kokand') ||
    cityText.includes('коканд')
  ) {
    return 'Фергана';
  }
  if (
    cityText.includes('samarkand') ||
    cityText.includes('samarqand') ||
    cityText.includes('самарканд')
  ) {
    return 'Самарканд';
  }
  if (
    cityText.includes('bukhara') ||
    cityText.includes('buxoro') ||
    cityText.includes('бухар')
  ) {
    return 'Бухара';
  }
  if (
    cityText.includes('tashkent') ||
    cityText.includes('toshkent') ||
    cityText.includes('ташкент')
  ) {
    return 'Ташкент';
  }

  const lat = Number(payload.lat);
  const lng = Number(payload.lng);
  const countryCode =
    typeof payload.countryCode === 'string'
      ? payload.countryCode.trim().toUpperCase()
      : '';
  const inUzbekistanBox =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 37 &&
    lat <= 46 &&
    lng >= 55 &&
    lng <= 74;

  if (countryCode === 'UZ' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return detectClosestCity({ lat, lng });
  }
  if (inUzbekistanBox) {
    return detectClosestCity({ lat, lng });
  }
  return null;
}

export async function detectCityByIp(
  timeoutMs: number = 2500,
): Promise<{ city: StationCity | null; source: 'ipwho' | 'ipapi' | 'none' }> {
  const tryFetchJson = async (url: string): Promise<Record<string, unknown> | null> => {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      ctrl && typeof setTimeout !== 'undefined'
        ? setTimeout(() => ctrl.abort(), timeoutMs)
        : null;
    try {
      const res = await fetch(url, {
        signal: ctrl?.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const json = (await res.json()) as Record<string, unknown>;
      return json && typeof json === 'object' ? json : null;
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  };

  // 1. ipwho.is
  const ipwho = await tryFetchJson('https://ipwho.is/');
  if (ipwho && ipwho.success !== false) {
    const matched = matchIpGeoToCity({
      city: ipwho.city,
      region: ipwho.region,
      countryCode: ipwho.country_code,
      lat: ipwho.latitude,
      lng: ipwho.longitude,
    });
    if (matched) {
      return { city: matched, source: 'ipwho' };
    }
  }

  // 2. ipapi.co fallback
  const ipapi = await tryFetchJson('https://ipapi.co/json/');
  if (ipapi && !ipapi.error) {
    const matched = matchIpGeoToCity({
      city: ipapi.city,
      region: ipapi.region,
      countryCode: ipapi.country_code,
      lat: ipapi.latitude,
      lng: ipapi.longitude,
    });
    if (matched) {
      return { city: matched, source: 'ipapi' };
    }
  }

  return { city: null, source: 'none' };
}

export function mergeStationsPreservingCoords(
  incoming: FuelStation[],
  existing: FuelStation[],
): FuelStation[] {
  if (!existing.length) return incoming;
  const byId = new Map(existing.map((s) => [s.id, s]));
  return incoming.map((st) => {
    const prev = byId.get(st.id);
    if (!prev) return st;
    return {
      ...st,
      lat: typeof st.lat === 'number' ? st.lat : prev.lat,
      lng: typeof st.lng === 'number' ? st.lng : prev.lng,
      placeId: st.placeId ?? prev.placeId,
      formattedAddress: st.formattedAddress ?? prev.formattedAddress,
    };
  });
}

const MAX_MERCATOR_LAT = 85.05112878;

export function clampMercatorLat(lat: number): number {
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
}

export function latLngToWorldPoint(
  lat: number,
  lng: number,
  zoom: number,
): { x: number; y: number } {
  const scale = 256 * Math.pow(2, zoom);
  const clampedLat = clampMercatorLat(lat);
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function worldPointToLatLng(
  x: number,
  y: number,
  zoom: number,
): { lat: number; lng: number } {
  const scale = 256 * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat: clampMercatorLat(lat), lng };
}

export function computeFitBoundsViewport(
  points: Array<{ lat: number; lng: number }>,
  width: number,
  height: number,
  paddingPx: number = 56,
  minZoom: number = 5,
  maxZoom: number = 16,
): { lat: number; lng: number; zoom: number } {
  if (points.length === 0) {
    return { lat: 41.3111, lng: 69.2797, zoom: 12 };
  }
  if (points.length === 1) {
    return { lat: points[0].lat, lng: points[0].lng, zoom: Math.min(14, maxZoom) };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  const usableW = Math.max(120, width - paddingPx * 2);
  const usableH = Math.max(120, height - paddingPx * 2);

  let chosenZoom = minZoom;
  for (let z = maxZoom; z >= minZoom; z -= 0.25) {
    const nw = latLngToWorldPoint(maxLat, minLng, z);
    const se = latLngToWorldPoint(minLat, maxLng, z);
    const spanW = Math.abs(se.x - nw.x);
    const spanH = Math.abs(se.y - nw.y);
    if (spanW <= usableW && spanH <= usableH) {
      chosenZoom = Math.round(z * 100) / 100;
      break;
    }
  }

  return { lat: centerLat, lng: centerLng, zoom: chosenZoom };
}

export function decodeEncodedPolyline(
  encoded: string,
): Array<{ lat: number; lng: number }> {
  if (!encoded || typeof encoded !== 'string') return [];
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      if (index >= encoded.length) break;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) break;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}

export function normalizeHeadingDegrees(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const wrapped = ((deg % 360) + 360) % 360;
  return Math.round(wrapped * 10) / 10;
}

export function clampPitchDegrees(
  pitch: number,
  min: number = -45,
  max: number = 65,
): number {
  if (!Number.isFinite(pitch)) return 0;
  return Math.max(min, Math.min(max, Math.round(pitch * 10) / 10));
}

export function computeBearingDegrees(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  if (y === 0 && x === 0) return 0;
  const bearing = (Math.atan2(y, x) * 180) / Math.PI;
  return normalizeHeadingDegrees(bearing);
}

export function getCompassDirectionLabel(
  headingDeg: number,
  lang: 'ru' | 'uz' | 'en' | 'kk' | 'tr' = 'ru',
): string {
  const normalized = normalizeHeadingDegrees(headingDeg);
  const index = Math.round(normalized / 45) % 8;
  const labels: Record<'ru' | 'uz' | 'en' | 'kk' | 'tr', readonly string[]> = {
    ru: ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'],
    uz: ['Sh', 'ShShq', 'Shq', 'JShq', 'J', 'JGʻ', 'Gʻ', 'ShGʻ'],
    en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    kk: ['С', 'СШ', 'Ш', 'ОШ', 'О', 'ОБ', 'Б', 'СБ'],
    tr: ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'],
  };
  return labels[lang][index] ?? labels.ru[index];
}

export function buildGoogleMapsStreetViewUrl(
  point: { lat: number; lng: number },
  headingDeg?: number,
): string {
  const params = new URLSearchParams({
    api: '1',
    map_action: 'pano',
    viewpoint: `${point.lat},${point.lng}`,
  });
  if (typeof headingDeg === 'number' && Number.isFinite(headingDeg)) {
    params.set('heading', String(Math.round(normalizeHeadingDegrees(headingDeg))));
  }
  return `https://www.google.com/maps/@?${params.toString()}`;
}

export function pixelOffsetToLatLng(
  centerLat: number,
  centerLng: number,
  zoom: number,
  dxFromCenter: number,
  dyFromCenter: number,
): { lat: number; lng: number } {
  const centerWorld = latLngToWorldPoint(centerLat, centerLng, zoom);
  return worldPointToLatLng(
    centerWorld.x + dxFromCenter,
    centerWorld.y + dyFromCenter,
    zoom,
  );
}

export function computePegmanTiltDegrees(deltaX: number): number {
  if (!Number.isFinite(deltaX)) return 0;
  return Math.max(-24, Math.min(24, Math.round(deltaX * 0.9)));
}

export function findNearestSnapStation<
  T extends { id: string; lat?: number; lng?: number; name: string },
>(
  dropX: number,
  dropY: number,
  centerLat: number,
  centerLng: number,
  zoom: number,
  viewportWidth: number,
  viewportHeight: number,
  stations: readonly T[],
  maxSnapPx: number = 44,
): T | null {
  const centerWorld = latLngToWorldPoint(centerLat, centerLng, zoom);
  let best: T | null = null;
  let bestDist = maxSnapPx;

  for (const station of stations) {
    if (typeof station.lat !== 'number' || typeof station.lng !== 'number') {
      continue;
    }
    const world = latLngToWorldPoint(station.lat, station.lng, zoom);
    const px = viewportWidth / 2 + (world.x - centerWorld.x);
    const py = viewportHeight / 2 + (world.y - centerWorld.y);
    // Pin tip sits around (px, py - 14) since marker is -translate-y-full with ~34px height
    const dist = Math.hypot(dropX - px, dropY - (py - 14));
    if (dist <= bestDist) {
      bestDist = dist;
      best = station;
    }
  }
  return best;
}

export function formatLocationAge(
  updatedAt: number | undefined,
  nowMs: number = Date.now(),
  lang: 'ru' | 'uz' | 'en' | 'kk' | 'tr' = 'ru',
): string {
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) {
    return '—';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAt) / 1000));
  if (diffSec < 5) {
    return {
      ru: 'только что',
      uz: 'hozirgina',
      en: 'just now',
      kk: 'жаңа ғана',
      tr: 'az önce',
    }[lang];
  }
  if (diffSec < 60) {
    return {
      ru: `${diffSec} с назад`,
      uz: `${diffSec} s oldin`,
      en: `${diffSec}s ago`,
      kk: `${diffSec} с бұрын`,
      tr: `${diffSec} sn önce`,
    }[lang];
  }
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return {
      ru: `${mins} мин назад`,
      uz: `${mins} daq oldin`,
      en: `${mins}m ago`,
      kk: `${mins} мин бұрын`,
      tr: `${mins} dk önce`,
    }[lang];
  }
  const hours = Math.floor(diffSec / 3600);
  return {
    ru: `${hours} ч назад`,
    uz: `${hours} soat oldin`,
    en: `${hours}h ago`,
    kk: `${hours} сағ бұрын`,
    tr: `${hours} sa önce`,
  }[lang];
}

export function formatExactClockTime(
  updatedAt: number | undefined,
  lang: 'ru' | 'uz' | 'en' | 'kk' | 'tr' = 'ru',
): string {
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) {
    return '—';
  }
  const locale =
    lang === 'uz'
      ? 'uz-UZ'
      : lang === 'en'
        ? 'en-GB'
        : lang === 'kk'
          ? 'kk-KZ'
          : lang === 'tr'
            ? 'tr-TR'
            : 'ru-RU';
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(updatedAt));
  } catch {
    const d = new Date(updatedAt);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }
}

export function formatSpeedKmh(
  speedMps: number | null | undefined,
  lang: 'ru' | 'uz' | 'en' | 'kk' | 'tr' = 'ru',
): string | null {
  if (typeof speedMps !== 'number' || !Number.isFinite(speedMps) || speedMps < 0) {
    return null;
  }
  const kmh = Math.round(speedMps * 3.6);
  const unit = {
    ru: 'км/ч',
    uz: 'km/soat',
    en: 'km/h',
    kk: 'км/сағ',
    tr: 'km/sa',
  }[lang];
  return `${kmh} ${unit}`;
}

export function accuracyMetersToPixels(
  accuracyMeters: number | null | undefined,
  lat: number,
  zoom: number,
): number {
  if (
    typeof accuracyMeters !== 'number' ||
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters <= 0 ||
    !Number.isFinite(lat) ||
    !Number.isFinite(zoom)
  ) {
    return 0;
  }
  const clampedLat = clampMercatorLat(lat);
  const metersPerPixel =
    (156543.03392 * Math.cos((clampedLat * Math.PI) / 180)) /
    Math.pow(2, zoom);
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) {
    return 0;
  }
  const px = accuracyMeters / metersPerPixel;
  return Math.min(400, Math.round(px * 10) / 10);
}

export function computeBayDisplayCode(
  stationId: string,
  bayNumber: number,
  fuelCode?: FuelCode,
): string {
  const seed = `${stationId}#${bayNumber}${fuelCode ? `#${fuelCode}` : ''}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  if (fuelCode === 'ai80') {
    const suffix = String((hash >>> 0) % 100).padStart(2, '0');
    return `80${suffix}`;
  }
  if (fuelCode === 'ai92') {
    const suffix = String((hash >>> 0) % 100).padStart(2, '0');
    return `92${suffix}`;
  }
  if (fuelCode === 'ai95') {
    const suffix = String((hash >>> 0) % 100).padStart(2, '0');
    return `95${suffix}`;
  }
  if (fuelCode === 'dt') {
    const suffix = String((hash >>> 0) % 100).padStart(2, '0');
    return `40${suffix}`;
  }
  const codeNum = 1000 + ((hash >>> 0) % 9000);
  return String(codeNum);
}

export function formatBayQrPayload(bayNumber: number, code: string): string {
  return `VELTRIX:COL-${bayNumber}:${code}`;
}

export interface ParsedBayConfirmation {
  raw: string;
  source: 'qr' | 'digits' | 'partial' | 'invalid';
  extractedCode: string;
  qrBayNumber: number | null;
  matchesBay: boolean;
}

export function parseBayConfirmationInput(
  rawInput: string,
  expectedBayNumber?: number,
): ParsedBayConfirmation {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      raw: rawInput,
      source: 'partial',
      extractedCode: '',
      qrBayNumber: null,
      matchesBay: true,
    };
  }

  const qrMatch = trimmed.match(/^(?:DEZAGAMIZ|GAZPAY|VELTRIX):COL-(\d+):(\d{4})$/i);
  if (qrMatch) {
    const qrBayNumber = Number(qrMatch[1]);
    const extractedCode = qrMatch[2];
    const matchesBay =
      expectedBayNumber === undefined || qrBayNumber === expectedBayNumber;
    return {
      raw: rawInput,
      source: 'qr',
      extractedCode,
      qrBayNumber,
      matchesBay,
    };
  }

  const qrPrefixLegacy = 'DEZAGAMIZ:COL-';
  const qrPrefixPrevious = 'GAZPAY:COL-';
  const qrPrefixBrand = 'VELTRIX:COL-';
  if (
    qrPrefixLegacy.startsWith(trimmed.toUpperCase()) ||
    qrPrefixPrevious.startsWith(trimmed.toUpperCase()) ||
    qrPrefixBrand.startsWith(trimmed.toUpperCase()) ||
    /^(?:DEZAGAMIZ|GAZPAY|VELTRIX):COL-\d*:?\d{0,4}$/i.test(trimmed)
  ) {
    return {
      raw: rawInput,
      source: 'partial',
      extractedCode: '',
      qrBayNumber: null,
      matchesBay: true,
    };
  }

  if (/^\d{1,4}$/.test(trimmed)) {
    return {
      raw: rawInput,
      source: trimmed.length === 4 ? 'digits' : 'partial',
      extractedCode: trimmed.length === 4 ? trimmed : '',
      qrBayNumber: null,
      matchesBay: true,
    };
  }

  return {
    raw: rawInput,
    source: 'invalid',
    extractedCode: '',
    qrBayNumber: null,
    matchesBay: false,
  };
}

export type VehiclePowertrain = 'ice_gbo_ready' | 'hybrid_petrol' | 'ev_only';

export interface VehicleFuelProfile {
  powertrain: VehiclePowertrain;
  supportedFuels: FuelCode[];
  recommendedFuel: FuelCode;
  supportsGas: boolean;
}

export const CAR_MODEL_SUGGESTIONS: string[] = [
  'Chevrolet Cobalt',
  'Chevrolet Lacetti',
  'Chevrolet Gentra',
  'Chevrolet Nexia 3',
  'Chevrolet Damas',
  'Chevrolet Spark',
  'Chevrolet Onix',
  'Chevrolet Malibu',
  'BYD Song Plus',
  'BYD Chazor',
  'BYD Atto 3',
  'Kia K5',
  'Tesla Model 3',
  'Zeekr 001',
];

export function getVehicleFuelProfile(carModel: string | null | undefined): VehicleFuelProfile {
  const raw = (carModel || '').trim().toLowerCase();
  if (!raw) {
    return {
      powertrain: 'ice_gbo_ready',
      supportedFuels: ['metan', 'propan', 'ai80', 'ai92', 'ai95', 'dt'],
      recommendedFuel: 'metan',
      supportsGas: true,
    };
  }

  // Explicit gas retrofit marker overrides hybrid/petrol defaults
  const explicitGasMarker =
    raw.includes('гбо') ||
    raw.includes('gbo') ||
    raw.includes('cng') ||
    raw.includes('lpg') ||
    raw.includes('метан') ||
    raw.includes('metan') ||
    raw.includes('пропан') ||
    raw.includes('propan');

  if (explicitGasMarker) {
    return {
      powertrain: 'ice_gbo_ready',
      supportedFuels: ['metan', 'propan', 'ai80', 'ai92', 'ai95'],
      recommendedFuel: raw.includes('пропан') || raw.includes('propan') ? 'propan' : 'metan',
      supportsGas: true,
    };
  }

  const dieselPatterns = ['diesel', 'дизель', 'дизел', 'dizel', 'tdi', 'crdi', 'isuzu', 'kamaz', 'man tgx'];
  if (dieselPatterns.some((p) => raw.includes(p))) {
    return {
      powertrain: 'ice_gbo_ready',
      supportedFuels: ['dt'],
      recommendedFuel: 'dt',
      supportsGas: false,
    };
  }

  // Pure electric vehicles (BEV)
  const evPatterns = [
    'tesla',
    'zeekr',
    'byd dolphin',
    'byd atto',
    'byd yuan',
    'byd seal',
    'byd seagull',
    'byd e2',
    'volkswagen id',
    'vw id',
    'id.3',
    'id.4',
    'id.6',
    'nissan leaf',
    'ioniq 5',
    'ioniq 6',
    'kia ev6',
    'kia ev9',
    'taycan',
    'bmw i3',
    'bmw i4',
    'bmw ix',
    'avatr',
    'hongqi e-hs9',
    'leapmotor',
    'электро',
    'electro',
  ];
  if (evPatterns.some((p) => raw.includes(p)) || /\bev\b/i.test(raw)) {
    return {
      powertrain: 'ev_only',
      supportedFuels: [],
      recommendedFuel: 'ai95',
      supportsGas: false,
    };
  }

  // Hybrids and modern petrol-only vehicles without GBO
  const hybridOrPetrolOnlyPatterns = [
    'byd song',
    'byd chazor',
    'byd destroyer',
    'byd han',
    'byd tang',
    'byd qin',
    'lixiang',
    'li auto',
    'li l7',
    'li l8',
    'li l9',
    'chery tiggo',
    'toyota prius',
    'camry hybrid',
    'corolla hybrid',
    'rav4 hybrid',
    'chevrolet equinox',
    'chevrolet malibu',
    'chevrolet tahoe',
    'chevrolet trailblazer',
    'chevrolet traverse',
    'kia k5',
    'kia k8',
    'kia sportage',
    'kia sorento',
    'hyundai sonata',
    'hyundai tucson',
    'hyundai santa fe',
    'hyundai elantra',
    'geely',
    'haval',
    'jetour',
    'changan',
    'hybrid',
    'гибрид',
  ];
  if (hybridOrPetrolOnlyPatterns.some((p) => raw.includes(p))) {
    return {
      powertrain: 'hybrid_petrol',
      supportedFuels: ['ai92', 'ai95'],
      recommendedFuel: 'ai95',
      supportsGas: false,
    };
  }

  // Popular mass-market UZ cars commonly run Metan / Propan / AI-92
  const classicUzGboPatterns = [
    'lacetti',
    'лачетти',
    'cobalt',
    'кобальт',
    'gentra',
    'джентра',
    'nexia',
    'нексия',
    'damas',
    'дамас',
    'labo',
    'spark',
    'спарк',
    'matiz',
    'матиз',
  ];
  if (classicUzGboPatterns.some((p) => raw.includes(p))) {
    return {
      powertrain: 'ice_gbo_ready',
      supportedFuels: ['metan', 'propan', 'ai92'],
      recommendedFuel: 'metan',
      supportsGas: true,
    };
  }

  return {
    powertrain: 'ice_gbo_ready',
    supportedFuels: ['metan', 'propan', 'ai80', 'ai92', 'ai95', 'dt'],
    recommendedFuel: 'metan',
    supportsGas: true,
  };
}

export type FuelCalcMode = 'amount' | 'volume';

export const FULL_TANK_VOLUME_BY_FUEL: Record<FuelCode, number> = {
  metan: 45,
  propan: 50,
  ai80: 45,
  ai92: 45,
  ai95: 45,
  dt: 55,
};

export function calculateFullTankAmount(
  fuelCode: FuelCode,
  pricePerUnit: number,
): { amountUzs: number; volume: number } {
  const tankUnits = FULL_TANK_VOLUME_BY_FUEL[fuelCode] ?? 45;
  if (!Number.isFinite(pricePerUnit) || pricePerUnit <= 0) {
    return { amountUzs: 260000, volume: tankUnits };
  }
  const raw = tankUnits * pricePerUnit;
  const rounded = Math.round(raw / 1000) * 1000;
  const amountUzs = Math.max(10000, Math.min(2000000, rounded));
  return {
    amountUzs,
    volume: calculateFuelVolume(amountUzs, pricePerUnit),
  };
}

export function calculateFuelOrderQuote(params: {
  mode: FuelCalcMode;
  amountUzs: number;
  volumeUnits: number;
  pricePerUnit: number;
  cashbackTier?: PersonalCardTier | null;
}): {
  amountUzs: number;
  volume: number;
  cashbackUzsStandard: number;
  cashbackUzsPrime: number;
  activeCashbackUzs: number;
} {
  const { mode, amountUzs, volumeUnits, pricePerUnit, cashbackTier } = params;
  const safePrice =
    Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 0;

  let resolvedAmount = 0;
  let resolvedVolume = 0;

  if (mode === 'volume') {
    resolvedVolume =
      Number.isFinite(volumeUnits) && volumeUnits > 0
        ? Math.round(volumeUnits * 100) / 100
        : 0;
    resolvedAmount =
      safePrice > 0
        ? Math.max(0, Math.round(resolvedVolume * safePrice))
        : Math.max(0, Math.round(amountUzs));
  } else {
    resolvedAmount =
      Number.isFinite(amountUzs) && amountUzs > 0 ? Math.round(amountUzs) : 0;
    resolvedVolume =
      safePrice > 0 ? calculateFuelVolume(resolvedAmount, safePrice) : 0;
  }

  const cashbackUzsStandard = calculatePersonalCardCashback(
    resolvedAmount,
    'standard',
  );
  const cashbackUzsPrime = calculatePersonalCardCashback(
    resolvedAmount,
    'prime',
  );
  const activeCashbackUzs =
    cashbackTier === 'standard' ? cashbackUzsStandard : cashbackUzsPrime;

  return {
    amountUzs: resolvedAmount,
    volume: resolvedVolume,
    cashbackUzsStandard,
    cashbackUzsPrime,
    activeCashbackUzs,
  };
}

export interface StationSavingsComparison {
  bestStation: RankedStation;
  busyStation: RankedStation;
  savedMinutes: number;
  savedUzs: number;
  fuelCode: FuelCode;
}

function estimateStationWaitMinutes(station: FuelStation): number {
  if (
    typeof station.estimatedWaitMinutes === 'number' &&
    Number.isFinite(station.estimatedWaitMinutes) &&
    station.estimatedWaitMinutes >= 0
  ) {
    return station.estimatedWaitMinutes;
  }
  const q = getEffectiveQueueLevel(station);
  if (q === 'high') return 18;
  if (q === 'medium') return 9;
  return station.operationalStatus === 'busy' ? 12 : 1;
}

export function compareBestVsBusyNearest(params: {
  stations: RankedStation[];
  fuelCode: FuelCode | 'all';
  fillUnits?: number;
}): StationSavingsComparison | null {
  const { stations, fuelCode, fillUnits = 30 } = params;
  const openStations = stations.filter(
    (s) => s.operationalStatus !== 'maintenance',
  );
  if (openStations.length < 2) return null;

  const bestCandidate =
    openStations.find(
      (s) =>
        (fuelCode === 'all' || s.supportsSelectedFuel) &&
        getEffectiveQueueLevel(s) !== 'high',
    ) || openStations[0];

  const others = openStations
    .filter((s) => s.id !== bestCandidate.id)
    .sort((a, b) => {
      const waitDiff =
        estimateStationWaitMinutes(b) - estimateStationWaitMinutes(a);
      if (waitDiff !== 0) return waitDiff;
      const distA = a.straightDistanceKm ?? a.distanceKm;
      const distB = b.straightDistanceKm ?? b.distanceKm;
      return distA - distB;
    });

  const bestDist = bestCandidate.straightDistanceKm ?? bestCandidate.distanceKm;
  const bestWait = estimateStationWaitMinutes(bestCandidate);
  const bestTotalMin = bestWait + Math.round(bestDist * 2);

  let bestComparison: StationSavingsComparison | null = null;
  for (const busyCandidate of others) {
    const targetFuel: FuelCode =
      fuelCode !== 'all' &&
      bestCandidate.prices[fuelCode] &&
      busyCandidate.prices[fuelCode]
        ? fuelCode
        : (['metan', 'propan', 'ai92', 'ai95'] as FuelCode[]).find(
            (c) =>
              Boolean(bestCandidate.prices[c]) &&
              Boolean(busyCandidate.prices[c]),
          ) || 'metan';

    const busyDist = busyCandidate.straightDistanceKm ?? busyCandidate.distanceKm;
    const busyWait = estimateStationWaitMinutes(busyCandidate);
    const busyTotalMin = busyWait + Math.round(busyDist * 2);
    const savedMinutes = Math.max(0, busyTotalMin - bestTotalMin);

    const bestPrice = bestCandidate.prices[targetFuel] || 0;
    const busyPrice = busyCandidate.prices[targetFuel] || 0;
    const savedUzs =
      bestPrice > 0 && busyPrice > bestPrice
        ? Math.round((busyPrice - bestPrice) * fillUnits)
        : 0;

    if (savedMinutes > 0 || savedUzs > 0) {
      if (
        !bestComparison ||
        savedMinutes + savedUzs / 500 >
          bestComparison.savedMinutes + bestComparison.savedUzs / 500
      ) {
        bestComparison = {
          bestStation: bestCandidate,
          busyStation: busyCandidate,
          savedMinutes,
          savedUzs,
          fuelCode: targetFuel,
        };
      }
    }
  }

  return bestComparison;
}

export function computeSoliqFiscalId(
  receiptCode: string,
  stationId: string,
): string {
  const seed = `${receiptCode}|${stationId}|SOLIQ-UZ`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = String(hash >>> 0).padStart(10, '0').slice(0, 10);
  return `FM-${num}`;
}

export function generateDeterministicQrMatrix(
  payload: string,
  size: number = 25,
): boolean[][] {
  const n = Math.max(21, Math.min(33, size));
  const grid: boolean[][] = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => false),
  );
  const reserved: boolean[][] = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => false),
  );

  const placeFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        reserved[r][c] = true;
        if (dr === -1 || dr === 7 || dc === -1 || dc === 7) {
          grid[r][c] = false;
        } else {
          const isOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const isInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          grid[r][c] = isOuter || isInner;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i += 1) {
    reserved[6][i] = true;
    grid[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    grid[i][6] = i % 2 === 0;
  }

  // Alignment box near bottom-right
  const ar0 = n - 9;
  const ac0 = n - 9;
  for (let dr = 0; dr < 5; dr += 1) {
    for (let dc = 0; dc < 5; dc += 1) {
      const r = ar0 + dr;
      const c = ac0 + dc;
      reserved[r][c] = true;
      grid[r][c] =
        dr === 0 ||
        dr === 4 ||
        dc === 0 ||
        dc === 4 ||
        (dr === 2 && dc === 2);
    }
  }

  // Seed xorshift32 from FNV-1a of payload
  let state = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    state ^= payload.charCodeAt(i);
    state = Math.imul(state, 16777619);
  }
  if (state === 0) state = 0x9e3779b9;

  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (reserved[r][c]) continue;
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      grid[r][c] = (state & 1) === 1;
    }
  }

  return grid;
}

export function estimateDriveTimeMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 1;
  // Realistic urban average speed ~34 km/h across Uzbekistan city centers
  return Math.max(1, Math.round((distanceKm / 34) * 60));
}

export const RECENT_ORDERS_STORAGE_KEY = 'dezagamiz_recent_orders_v1';
const MAX_LOCAL_RECENT_ORDERS = 20;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

export function loadRecentOrdersFromStorage(
  storage: StorageLike | null = getDefaultStorage(),
): FuelOrder[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FuelOrder =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.stationId === 'string' &&
              typeof item.amountUzs === 'number',
          ),
      )
      .slice(0, MAX_LOCAL_RECENT_ORDERS);
  } catch {
    return [];
  }
}

export function saveRecentOrdersToStorage(
  orders: FuelOrder[],
  storage: StorageLike | null = getDefaultStorage(),
): FuelOrder[] {
  const deduped: FuelOrder[] = [];
  const seen = new Set<string>();
  const sorted = [...orders].sort(
    (a, b) =>
      new Date(b.completedAt || b.createdAt).getTime() -
      new Date(a.completedAt || a.createdAt).getTime(),
  );
  for (const order of sorted) {
    if (!order || typeof order.id !== 'string' || seen.has(order.id)) continue;
    seen.add(order.id);
    deduped.push(order);
    if (deduped.length >= MAX_LOCAL_RECENT_ORDERS) break;
  }
  if (storage) {
    try {
      storage.setItem(RECENT_ORDERS_STORAGE_KEY, JSON.stringify(deduped));
    } catch {
      // Ignore quota exceeded / private mode errors
    }
  }
  return deduped;
}

export function mergeOrdersWithLocalHistory(
  serverOrders: FuelOrder[],
  localOrders: FuelOrder[],
): FuelOrder[] {
  const byId = new Map<string, FuelOrder>();
  for (const order of localOrders) {
    if (order?.id) byId.set(order.id, order);
  }
  for (const order of serverOrders) {
    if (order?.id) byId.set(order.id, order);
  }
  return Array.from(byId.values())
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, MAX_LOCAL_RECENT_ORDERS);
}

export interface RepeatOrderDraft {
  stationId: string;
  stationName: string;
  bayNumber: number;
  fuelCode: FuelCode;
  amountUzs: number;
  nonce: number;
}

export function buildRepeatOrderDraft(
  order: FuelOrder,
  nonce: number = Date.now(),
): RepeatOrderDraft {
  return {
    stationId: order.stationId,
    stationName: order.stationName,
    bayNumber: order.bayNumber,
    fuelCode: order.fuelCode,
    amountUzs: Math.max(10000, Math.round(order.amountUzs)),
    nonce,
  };
}

export const FAVORITE_STATIONS_STORAGE_KEY = 'dezagamiz_favorite_stations_v1';

export function loadFavoriteStationIds(
  storage: StorageLike | null = getDefaultStorage(),
): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FAVORITE_STATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)),
    );
  } catch {
    return [];
  }
}

export function saveFavoriteStationIds(
  ids: readonly string[],
  storage: StorageLike | null = getDefaultStorage(),
): string[] {
  const unique = Array.from(
    new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0)),
  );
  if (storage) {
    try {
      storage.setItem(FAVORITE_STATIONS_STORAGE_KEY, JSON.stringify(unique));
    } catch {
      // Ignore storage write errors
    }
  }
  return unique;
}

export function toggleFavoriteStationId(
  currentIds: readonly string[],
  stationId: string,
  storage: StorageLike | null = getDefaultStorage(),
): string[] {
  const exists = currentIds.includes(stationId);
  const next = exists
    ? currentIds.filter((id) => id !== stationId)
    : [...currentIds, stationId];
  return saveFavoriteStationIds(next, storage);
}

export function canDeleteLinkedCard(cards: readonly LinkedCard[]): boolean {
  return cards.length > 1;
}

export function buildUnifiedOperations(
  orders: readonly FuelOrder[],
  personalCard?: DezagamizPersonalCard | null,
): UnifiedOperationItem[] {
  const txs = Array.isArray(personalCard?.transactions)
    ? personalCard.transactions
    : [];
  const paymentByReceipt = new Map<string, PersonalCardTransaction>();
  for (const tx of txs) {
    if (tx.type === 'payment' && tx.receiptCode) {
      paymentByReceipt.set(tx.receiptCode, tx);
    }
  }

  const orderReceipts = new Set<string>();
  const items: UnifiedOperationItem[] = [];

  for (const order of orders) {
    if (order.receiptCode) orderReceipts.add(order.receiptCode);
    const matchingPaymentTx = order.receiptCode
      ? paymentByReceipt.get(order.receiptCode)
      : undefined;
    items.push({
      id: order.id,
      kind: 'refuel',
      direction: 'out',
      title: order.stationName,
      subtitle: `${order.fuelLabel} · №${order.bayNumber}`,
      amountUzs: order.amountUzs,
      cashbackUzs: order.cashbackUzs,
      balanceAfterUzs: matchingPaymentTx?.balanceAfterUzs,
      receiptCode: order.receiptCode,
      stationId: order.stationId,
      stationName: order.stationName,
      carModel: order.carModel,
      plateNumber: order.plateNumber,
      fuelCode: order.fuelCode,
      createdAt: order.createdAt,
      order,
      transaction: matchingPaymentTx,
    });
  }

  for (const tx of txs) {
    if (tx.type === 'payment' && tx.receiptCode && orderReceipts.has(tx.receiptCode)) {
      continue;
    }
    const kind: UnifiedOperationItem['kind'] =
      tx.type === 'topup' || tx.type === 'issue_topup'
        ? 'topup'
        : tx.type === 'cashback'
          ? 'cashback'
          : 'refuel';
    items.push({
      id: tx.id,
      kind,
      direction: tx.amountUzs >= 0 ? 'in' : 'out',
      title: tx.stationName || tx.description,
      subtitle: tx.description,
      amountUzs: Math.abs(tx.amountUzs),
      balanceAfterUzs: tx.balanceAfterUzs,
      receiptCode: tx.receiptCode,
      stationName: tx.stationName,
      createdAt: tx.createdAt,
      transaction: tx,
    });
  }

  return items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function filterUnifiedOperations(
  items: readonly UnifiedOperationItem[],
  filter: OperationFilterType,
  query: string,
): UnifiedOperationItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === 'refuels' && item.kind !== 'refuel') return false;
    if (filter === 'topups' && item.kind !== 'topup') return false;
    if (filter === 'cashback' && item.kind !== 'cashback') return false;
    if (!q) return true;
    const haystack = [
      item.receiptCode || '',
      item.id,
      item.stationName || '',
      item.title,
      item.subtitle,
      item.carModel || '',
      item.plateNumber || '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function filterPersonalCardTransactions(
  transactions: readonly PersonalCardTransaction[],
  filter: OperationFilterType,
  query: string,
): PersonalCardTransaction[] {
  const q = query.trim().toLowerCase();
  return transactions.filter((tx) => {
    if (filter === 'refuels' && tx.type !== 'payment') return false;
    if (filter === 'topups' && tx.type !== 'topup' && tx.type !== 'issue_topup') {
      return false;
    }
    if (filter === 'cashback' && tx.type !== 'cashback') return false;
    if (!q) return true;
    const haystack = `${tx.receiptCode || ''} ${tx.id} ${tx.stationName || ''} ${tx.description}`.toLowerCase();
    return haystack.includes(q);
  });
}

export const LIVE_PRICE_TICK_MS = 5000;

export const MARKET_PRICING_MODES: readonly MarketPricingMode[] = [
  'standard',
  'winter_peak',
  'night_tariff',
  'discount',
];

export const UZBEKISTAN_FUEL_BOUNDS: Record<
  FuelCode,
  { min: number; max: number }
> = {
  metan: { min: 4800, max: 7200 },
  propan: { min: 7400, max: 10800 },
  ai80: { min: 6800, max: 9600 },
  ai92: { min: 11000, max: 14900 },
  ai95: { min: 15800, max: 20800 },
  dt: { min: 12800, max: 17500 },
};

export const MARKET_MODE_FUEL_MULTIPLIERS: Record<
  MarketPricingMode,
  Record<FuelCode, number>
> = {
  standard: {
    metan: 1.0,
    propan: 1.0,
    ai80: 1.0,
    ai92: 1.0,
    ai95: 1.0,
    dt: 1.0,
  },
  winter_peak: {
    metan: 1.075,
    propan: 1.055,
    ai80: 1.02,
    ai92: 1.02,
    ai95: 1.025,
    dt: 1.045,
  },
  night_tariff: {
    metan: 0.955,
    propan: 0.965,
    ai80: 0.98,
    ai92: 0.98,
    ai95: 0.98,
    dt: 0.975,
  },
  discount: {
    metan: 0.94,
    propan: 0.95,
    ai80: 0.96,
    ai92: 0.96,
    ai95: 0.965,
    dt: 0.955,
  },
};

export function createDefaultMarketPricingState(
  nowIso: string = new Date().toISOString(),
): MarketPricingState {
  return {
    mode: 'standard',
    adjustments: {},
    tickOffset: 0,
    updatedAt: nowIso,
  };
}

export function roundToNearest50(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value / 50) * 50;
}

export function getPriceTickBucket(
  nowMs: number = Date.now(),
  tickOffset: number = 0,
): number {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeOffset = Number.isFinite(tickOffset) ? Math.trunc(tickOffset) : 0;
  return Math.floor(safeNow / LIVE_PRICE_TICK_MS) + safeOffset;
}

function hashPricingSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const LIVE_WAVE_STEPS = [-2, -1, 1, 2, 1, -1] as const;

export function computeDynamicFuelSnapshot(params: {
  stationId: string;
  fuelCode: FuelCode;
  basePrice: number;
  marketPricing?: MarketPricingState | null;
  nowMs?: number;
}): FuelPriceSnapshot {
  const {
    stationId,
    fuelCode,
    basePrice,
    marketPricing,
    nowMs = Date.now(),
  } = params;
  const cleanBase = Math.max(0, roundToNearest50(basePrice));
  const mode: MarketPricingMode =
    marketPricing?.mode &&
    MARKET_PRICING_MODES.includes(marketPricing.mode)
      ? marketPricing.mode
      : 'standard';

  const bounds = UZBEKISTAN_FUEL_BOUNDS[fuelCode];
  const multiplier = MARKET_MODE_FUEL_MULTIPLIERS[mode][fuelCode];
  const manualAdj = roundToNearest50(
    Number(marketPricing?.adjustments?.[fuelCode] ?? 0),
  );
  const bucket = getPriceTickBucket(nowMs, marketPricing?.tickOffset ?? 0);
  const phase = hashPricingSeed(`${stationId}:${fuelCode}`) % LIVE_WAVE_STEPS.length;
  const waveIndex =
    ((bucket + phase) % LIVE_WAVE_STEPS.length + LIVE_WAVE_STEPS.length) %
    LIVE_WAVE_STEPS.length;
  const waveStep = LIVE_WAVE_STEPS[waveIndex];
  const waveUnit = fuelCode === 'metan' || fuelCode === 'propan' ? 50 : 100;
  const liveWaveDelta = waveStep * waveUnit;

  const rawComputed = roundToNearest50(
    cleanBase * multiplier + manualAdj + liveWaveDelta,
  );
  const price = Math.max(bounds.min, Math.min(bounds.max, rawComputed));
  const deltaUzs = price - cleanBase;
  const deltaPct =
    cleanBase > 0 ? Math.round((deltaUzs / cleanBase) * 1000) / 10 : 0;
  const trend: FuelPriceSnapshot['trend'] =
    deltaUzs > 0 ? 'up' : deltaUzs < 0 ? 'down' : 'flat';

  return {
    price,
    basePrice: cleanBase,
    deltaUzs,
    deltaPct,
    trend,
  };
}

export function applyDynamicPricingToStations(
  stations: readonly FuelStation[],
  marketPricing?: MarketPricingState | null,
  nowMs: number = Date.now(),
): FuelStation[] {
  return stations.map((station) => {
    const baselineSource = station.basePrices ?? station.prices;
    const basePrices: Partial<Record<FuelCode, number>> = {};
    const livePrices: Partial<Record<FuelCode, number>> = {};
    const priceSnapshots: Partial<Record<FuelCode, FuelPriceSnapshot>> = {};

    ALL_FUEL_CODES.forEach((code) => {
      const base = baselineSource[code];
      if (typeof base !== 'number' || !Number.isFinite(base) || base <= 0) {
        return;
      }
      basePrices[code] = base;
      const snap = computeDynamicFuelSnapshot({
        stationId: station.id,
        fuelCode: code,
        basePrice: base,
        marketPricing,
        nowMs,
      });
      livePrices[code] = snap.price;
      priceSnapshots[code] = snap;
    });

    return {
      ...station,
      basePrices,
      prices: livePrices,
      priceSnapshots,
    };
  });
}

export function clampMarketAdjustmentUzs(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1500, Math.min(1500, roundToNearest50(value)));
}
