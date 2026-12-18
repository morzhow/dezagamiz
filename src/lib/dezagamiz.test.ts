import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRepeatOrderDraft,
  calculateFuelVolume,
  calculatePersonalCardCashback,
  canAccessApp,
  DRIVER_VIEW_ORDER,
  detectCardNetwork,
  detectClosestCity,
  displayCardNetwork,
  DEZAGAMIZ_CARD_BIN,
  estimateDriveTimeMinutes,
  filterStationsByCity,
  formatDezagamizCardGroups,
  formatUzbekPhone,
  formatUzs,
  generateDezagamizCardNumber,
  generateSmsVerificationCode,
  getNextOrderStage,
  getNextThemeMode,
  loadRecentOrdersFromStorage,
  maskCardNumber,
  mergeOrdersWithLocalHistory,
  normalizeThemeMode,
  parseBayConfirmationInput,
  passesLuhn,
  RECENT_ORDERS_STORAGE_KEY,
  resolveAvailableAdminRolesByCode,
  resolveCreatorRoleByCode,
  saveRecentOrdersToStorage,
  type StorageLike,
  THEME_SWITCH_DURATION_MS,
  UZBEKISTAN_CITY_CENTERS,
  validateCardExpiry,
  validateCardNumber,
  validatePersonalCardTopUp,
  validateUzbekPhone,
  validateUzbekPlate,
  verifyCreatorCode,
  verifySmsCode,
} from './dezagamiz';
import { evaluateLocalAssistantQuery } from './assistantEngine';
import {
  createSmsOtpRecord,
  generateServerSmsOtpCode,
  hashSmsOtpCode,
  maskPhoneForServerLog,
  SMS_OTP_MAX_ATTEMPTS,
  SMS_OTP_TTL_MS,
  verifySmsOtpRecord,
} from '../../server/smsService';
import {
  computeMelodyDurationSeconds,
  exportMelodyWavBytes,
  formatAudioTime,
  MELODY_SCALE_NOTES,
  midiToFreqHz,
  PRESET_MELODIES,
  sanitizeMelodyNotes,
} from './melodyEngine';
import type { DriverUser, FuelOrder } from '../types/dezagamiz';

test('Uzbekistan phone formatting and validation', () => {
  assert.equal(formatUzbekPhone('901234567'), '+998 90 123 45 67');
  assert.equal(validateUzbekPhone('+998 90 123 45 67'), true);
  assert.equal(validateUzbekPhone('+998 90 123'), false);
  assert.equal(validateUzbekPhone('+7 900 123 45 67'), false);
});

test('Uzbekistan license plate validation', () => {
  assert.equal(validateUzbekPlate('01 A 777 AA'), true);
  assert.equal(validateUzbekPlate('10 555 SBA'), true);
  assert.equal(validateUzbekPlate('00 A 123 AA'), false);
  assert.equal(validateUzbekPlate('INVALID'), false);
});

test('Card network detection and Luhn validation for Uzcard, Humo, Visa, Mastercard', () => {
  assert.equal(detectCardNetwork('8600 0609 1234 5676'), 'Uzcard');
  assert.equal(detectCardNetwork('9860 0102 3456 7898'), 'Humo');
  assert.equal(detectCardNetwork('4111 1111 1111 1111'), 'Visa');
  assert.equal(detectCardNetwork('5500 0000 0000 0004'), 'Mastercard');

  assert.equal(validateCardNumber('8600 0609 1234 5676').valid, true);
  assert.equal(validateCardNumber('9860 0102 3456 7898').valid, true);
  // Bad Luhn checksum rejected
  assert.equal(validateCardNumber('8600 0609 1234 5670').valid, false);
  // Unsupported prefix rejected
  assert.equal(validateCardNumber('6011 0000 0000 0004').valid, false);
});

test('Card expiry and masking', () => {
  const ref = new Date('2026-11-14T00:00:00Z');
  assert.equal(validateCardExpiry('11/26', ref), true);
  assert.equal(validateCardExpiry('05/29', ref), true);
  assert.equal(validateCardExpiry('10/26', ref), false);
  assert.equal(validateCardExpiry('13/28', ref), false);
  assert.equal(maskCardNumber('8600060912345676'), '8600 •••• •••• 5676');
});

import { UZBEKISTAN_STATIONS } from '../data/stations';

test('Fuel volume and UZS formatting math', () => {
  // 115,000 UZS at 5,750 UZS/m3 = 20 m3
  assert.equal(calculateFuelVolume(115000, 5750), 20);
  assert.equal(calculateFuelVolume(100000, 5750), 17.39);
  assert.equal(calculateFuelVolume(0, 5750), 0);
  assert.equal(formatUzs(100000), '100 000 сум');
});

test('Order stage progression', () => {
  assert.equal(getNextOrderStage('paid'), 'attendant_approaching');
  assert.equal(getNextOrderStage('attendant_approaching'), 'fueling');
  assert.equal(getNextOrderStage('fueling'), 'completed');
  assert.equal(getNextOrderStage('completed'), 'completed');
});

test('Entry gate enforces both registration and at least one linked card', () => {
  const baseUser: DriverUser = {
    id: 'usr-1',
    fullName: 'Азизбек Каримов',
    phone: '+998 90 123 45 67',
    carModel: 'Chevrolet Cobalt',
    plateNumber: '01 A 777 AA',
    preferredFuel: 'metan',
    isRegistered: true,
    cards: [],
    createdAt: '2026-11-14T00:00:00Z',
  };

  assert.equal(canAccessApp(null), false);
  assert.equal(canAccessApp(baseUser), false);

  const verifiedUser: DriverUser = {
    ...baseUser,
    cards: [
      {
        id: 'card-1',
        network: 'Uzcard',
        maskedNumber: '8600 •••• •••• 5676',
        last4: '5676',
        expiry: '08/29',
        holderName: 'AZIZBEK KARIMOV',
        isDefault: true,
        addedAt: '2026-11-14T00:00:00Z',
      },
    ],
  };

  assert.equal(canAccessApp(verifiedUser), true);
  assert.equal(canAccessApp({ ...verifiedUser, isRegistered: false }), false);
});

test('Creator access code verification maps each of the 4 passwords strictly 1-to-1 to Boss, Admin, Operator, and Moderator and rejects invalid codes', () => {
  assert.equal(verifyCreatorCode('DezagamizBoss88'), true);
  assert.equal(verifyCreatorCode(' DezagamizBoss88 '), true);
  assert.equal(verifyCreatorCode('MorzhowichKittisiwich88'), true);
  assert.equal(verifyCreatorCode(' MorzhowichKittisiwich88 '), true);
  assert.equal(verifyCreatorCode('OperatorAGNKC77'), true);
  assert.equal(verifyCreatorCode('JuryDemo2026'), true);

  assert.deepEqual(resolveAvailableAdminRolesByCode('DezagamizBoss88'), ['boss']);
  assert.deepEqual(resolveAvailableAdminRolesByCode('MorzhowichKittisiwich88'), ['admin']);
  assert.deepEqual(resolveAvailableAdminRolesByCode('OperatorAGNKC77'), ['operator']);
  assert.deepEqual(resolveAvailableAdminRolesByCode('JuryDemo2026'), ['moderator']);

  assert.equal(resolveCreatorRoleByCode('DezagamizBoss88'), 'boss');
  assert.equal(resolveCreatorRoleByCode('DezagamizBoss88', 'admin'), 'boss');
  assert.equal(resolveCreatorRoleByCode('MorzhowichKittisiwich88'), 'admin');
  assert.equal(resolveCreatorRoleByCode('MorzhowichKittisiwich88', 'boss'), 'admin');
  assert.equal(resolveCreatorRoleByCode('OperatorAGNKC77'), 'operator');
  assert.equal(resolveCreatorRoleByCode('OperatorAGNKC77', 'boss'), 'operator');
  assert.equal(resolveCreatorRoleByCode('JuryDemo2026'), 'moderator');
  assert.equal(resolveCreatorRoleByCode('JuryDemo2026', 'admin'), 'moderator');

  // Legacy / wrong case / invalid passwords rejected
  assert.equal(resolveCreatorRoleByCode('DezagamizBoss2026'), null);
  assert.equal(resolveCreatorRoleByCode('dezagamizboss88'), null);
  assert.equal(resolveCreatorRoleByCode('morzhowichkittisiwich88'), null);
  assert.equal(resolveCreatorRoleByCode('operatoragnkc77'), null);
  assert.equal(resolveCreatorRoleByCode('jurydemo2026'), null);
  assert.equal(verifyCreatorCode('DezagamizBoss2026'), false);
  assert.equal(verifyCreatorCode('dezagamizboss88'), false);
  assert.equal(verifyCreatorCode('morzhowichkittisiwich88'), false);
  assert.equal(verifyCreatorCode('operatoragnkc77'), false);
  assert.equal(verifyCreatorCode(''), false);
});

import {
  buildGoogleMapsDirectionsUrl,
  classifyNearbyPlaceCategory,
  computeBayDisplayCode,
  computeGuestExpiresAt,
  findNearestStationForFuel,
  formatBayQrPayload,
  formatCoordinates,
  formatDistanceShort,
  formatGuestRemaining,
  formatRouteDuration,
  getDriverVehicles,
  getGuestRemainingMs,
  getIndexedSlideDirection,
  getPageSlideDirection,
  getVehicleFuelProfile,
  GATE_MODE_ORDER,
  GUEST_DURATION_MS,
  GUEST_MAX_DAYS,
  haversineDistanceKm,
  isGuestExpired,
  rankStationsByProximity,
  shouldRefreshOrigin,
  stationSupportsFuel,
} from './dezagamiz';
import {
  formatLocalizedCurrency,
  formatLocalizedDistance,
  localizePresetTrackText,
  SUPPORTED_LANGUAGES,
  translateAttendantName,
  translateCarModel,
  translateCityName,
  translatePersonName,
  translateShiftBadge,
  translateStationAddress,
  translateStationName,
  TRANSLATIONS,
} from './i18n';

test('Uzbekistan station fuel prices reflect accurate market ranges', () => {
  for (const station of UZBEKISTAN_STATIONS) {
    if (station.prices.metan !== undefined) {
      assert.ok(station.prices.metan >= 5500 && station.prices.metan <= 6200);
    }
    if (station.prices.propan !== undefined) {
      assert.ok(station.prices.propan >= 8200 && station.prices.propan <= 10500);
    }
    if (station.prices.ai92 !== undefined) {
      assert.ok(station.prices.ai92 >= 11500 && station.prices.ai92 <= 15500);
    }
    if (station.prices.ai95 !== undefined) {
      assert.ok(station.prices.ai95 >= 16800 && station.prices.ai95 <= 20000);
    }
  }
});

test('Guest mode is strictly capped at 3 days (72 hours) and expires at or after 3 days', () => {
  assert.equal(GUEST_MAX_DAYS, 3);
  assert.equal(GUEST_DURATION_MS, 3 * 24 * 60 * 60 * 1000);

  const startMs = Date.parse('2026-11-15T00:00:00Z');
  const expiresIso = computeGuestExpiresAt(startMs);
  assert.equal(expiresIso, '2026-11-18T00:00:00.000Z');

  // Active within 3 days
  assert.equal(isGuestExpired(expiresIso, startMs + 1000), false);
  assert.equal(
    isGuestExpired(expiresIso, startMs + GUEST_DURATION_MS - 1000),
    false,
  );
  // Strictly expired at 3 days and beyond 3 days
  assert.equal(isGuestExpired(expiresIso, startMs + GUEST_DURATION_MS), true);
  assert.equal(
    isGuestExpired(expiresIso, startMs + GUEST_DURATION_MS + 60000),
    true,
  );

  // Remaining time never exceeds 3 days even if expiry were tampered forward
  const futureTampered = new Date(startMs + 10 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(getGuestRemainingMs(futureTampered, startMs), GUEST_DURATION_MS);

  assert.match(formatGuestRemaining(expiresIso, 'ru', startMs + 60 * 60 * 1000), /2 дн\. 23 ч\./);
  assert.match(formatGuestRemaining(expiresIso, 'uz', startMs + 60 * 60 * 1000), /2 kun 23 soat/);
  assert.match(formatGuestRemaining(expiresIso, 'en', startMs + 60 * 60 * 1000), /2 d 23 h/);
});

test('Multi-language translations cover ru, uz, en, kk, tr completely', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 5);
  for (const lang of SUPPORTED_LANGUAGES) {
    const bundle = TRANSLATIONS[lang.code];
    assert.ok(bundle, `Missing bundle for ${lang.code}`);
    assert.ok(bundle.heroTitle.length > 5);
    assert.ok(bundle.guestStartButton.length > 3);
    assert.ok(bundle.payFromCarBtn.length > 3);
    assert.ok(bundle.enterAppBtn.length > 3);
    assert.ok(bundle.loadingReadySubtitle.length > 5);
  }
});

test('Haversine distance and fuel-filtered nearest station selection work accurately', () => {
  const origin = { lat: 41.22, lng: 69.21 };
  assert.equal(haversineDistanceKm(origin, origin), 0);

  // Synthetic test stations with distinct fuel support and coordinates
  const sampleStations = UZBEKISTAN_STATIONS.slice(0, 3).map((s, idx) => {
    const coords = [
      { lat: 41.285, lng: 69.205 }, // Chilonzor (~7.2 km from origin)
      { lat: 41.365, lng: 69.285 }, // Yunusobod (~17.3 km from origin)
      { lat: 41.225, lng: 69.215 }, // Sergeli (~0.7 km from origin, NO ai95)
    ][idx];
    return { ...s, ...coords };
  });

  // Sergeli supports propan & metan, not ai95
  assert.equal(stationSupportsFuel(sampleStations[2], 'propan', true), true);
  assert.equal(stationSupportsFuel(sampleStations[2], 'ai95', false), false);

  // Nearest propane station from origin should be Sergeli
  const nearestPropan = findNearestStationForFuel(origin, sampleStations, 'propan');
  assert.ok(nearestPropan);
  assert.equal(nearestPropan.id, 'st-tashkent-sergeli');
  assert.ok((nearestPropan.straightDistanceKm ?? 99) < 2);

  // Nearest AI-95 station from same origin skips Sergeli and selects Chilonzor
  const nearestAi95 = findNearestStationForFuel(origin, sampleStations, 'ai95');
  assert.ok(nearestAi95);
  assert.equal(nearestAi95.id, 'st-tashkent-chilonzor');

  // Ranking lists matching stations sorted nearest-first before non-matching stations
  const rankedAi95 = rankStationsByProximity(origin, sampleStations, 'ai95');
  assert.equal(rankedAi95[0].id, 'st-tashkent-chilonzor');
  assert.equal(rankedAi95[1].id, 'st-tashkent-yunusobod');
  assert.equal(rankedAi95[2].id, 'st-tashkent-sergeli');
  assert.equal(rankedAi95[2].supportsSelectedFuel, false);

  assert.equal(formatCoordinates(41.2858312, 69.2036149), '41.285831, 69.203615');
  assert.equal(formatCoordinates(undefined, 69.2), '—');
  assert.equal(formatRouteDuration(14 * 60000, 'ru'), '14 мин');
  assert.equal(formatRouteDuration(75 * 60000, 'uz'), '1 soat 15 daq');
  const mapsUrl = buildGoogleMapsDirectionsUrl(origin, { lat: 41.285, lng: 69.205 });
  assert.match(mapsUrl, /https:\/\/www\.google\.com\/maps\/dir\/\?/);
  assert.match(mapsUrl, /destination=41\.285%2C69\.205/);
});

test('getDriverVehicles returns legacy primary car or multi-car garage with active default', () => {
  const legacyUser: DriverUser = {
    id: 'usr-legacy',
    fullName: 'Отабек Мирзаев',
    phone: '+998 90 555 11 22',
    carModel: 'Chevrolet Onix',
    plateNumber: '01 C 404 AB',
    preferredFuel: 'ai92',
    isRegistered: true,
    cards: [],
    createdAt: '2026-11-14T00:00:00Z',
  };

  const fallbackVehicles = getDriverVehicles(legacyUser);
  assert.equal(fallbackVehicles.length, 1);
  assert.equal(fallbackVehicles[0].carModel, 'Chevrolet Onix');
  assert.equal(fallbackVehicles[0].isDefault, true);

  const garageUser: DriverUser = {
    ...legacyUser,
    vehicles: [
      {
        id: 'v-1',
        carModel: 'Chevrolet Onix',
        plateNumber: '01 C 404 AB',
        preferredFuel: 'ai92',
        isDefault: false,
        addedAt: '2026-11-14T00:00:00Z',
      },
      {
        id: 'v-2',
        carModel: 'BYD Song Plus',
        plateNumber: '01 B 909 AA',
        preferredFuel: 'propan',
        isDefault: true,
        addedAt: '2026-11-15T00:00:00Z',
      },
    ],
  };

  const multi = getDriverVehicles(garageUser);
  assert.equal(multi.length, 2);
  assert.equal(multi.find((v) => v.isDefault)?.id, 'v-2');

  const noDefaultUser: DriverUser = {
    ...legacyUser,
    vehicles: multi.map((v) => ({ ...v, isDefault: false })),
  };
  assert.equal(getDriverVehicles(noDefaultUser)[0].isDefault, true);
});

test('Nearby places categorization, short distance formatting, and GPS refresh threshold', () => {
  assert.equal(formatDistanceShort(0.35, 'ru'), '350 м');
  assert.equal(formatDistanceShort(0.002, 'ru'), '10 м');
  assert.equal(formatDistanceShort(1.84, 'ru'), '1.8 км');
  assert.equal(formatDistanceShort(1.84, 'en'), '1.8 km');
  assert.equal(formatDistanceShort(null, 'ru'), '—');

  assert.equal(classifyNearbyPlaceCategory('gas_station', []), 'gas_station');
  assert.equal(classifyNearbyPlaceCategory('restaurant', ['food']), 'cafe');
  assert.equal(classifyNearbyPlaceCategory('coffee_shop', []), 'cafe');
  assert.equal(classifyNearbyPlaceCategory('supermarket', []), 'store');
  assert.equal(classifyNearbyPlaceCategory('pharmacy', []), 'store');
  assert.equal(classifyNearbyPlaceCategory('car_wash', []), 'service');
  assert.equal(classifyNearbyPlaceCategory('car_repair', []), 'service');
  assert.equal(classifyNearbyPlaceCategory('park', ['tourist_attraction']), 'other');

  const basePoint = { lat: 41.2995, lng: 69.2401 };
  // ~20m shift should NOT trigger a 60m refresh
  const smallShift = { lat: 41.29965, lng: 69.2402 };
  // ~150m shift SHOULD trigger a 60m refresh, NOT a 250m refresh
  const mediumShift = { lat: 41.30085, lng: 69.2401 };
  // ~400m shift SHOULD trigger a 250m refresh
  const largeShift = { lat: 41.3032, lng: 69.2401 };

  assert.equal(shouldRefreshOrigin(null, basePoint, 60), true);
  assert.equal(shouldRefreshOrigin(basePoint, smallShift, 60), false);
  assert.equal(shouldRefreshOrigin(basePoint, mediumShift, 60), true);
  assert.equal(shouldRefreshOrigin(basePoint, mediumShift, 250), false);
  assert.equal(shouldRefreshOrigin(basePoint, largeShift, 250), true);
});

test('Personal dezagamiz card number generation, cashback tiers, and top-up validation', () => {
  const deterministic = generateDezagamizCardNumber('12345678901');
  assert.equal(deterministic.length, 16);
  assert.ok(deterministic.startsWith(DEZAGAMIZ_CARD_BIN));
  assert.equal(passesLuhn(deterministic), true);
  assert.equal(
    formatDezagamizCardGroups(deterministic),
    `${deterministic.slice(0, 4)} ${deterministic.slice(4, 8)} ${deterministic.slice(8, 12)} ${deterministic.slice(12, 16)}`,
  );

  // Random generation also always passes Luhn
  for (let i = 0; i < 5; i++) {
    const pan = generateDezagamizCardNumber();
    assert.ok(pan.startsWith('7788'));
    assert.equal(passesLuhn(pan), true);
  }

  // Cashback: Standard 3%, Prime 5%
  assert.equal(calculatePersonalCardCashback(100000, 'standard'), 3000);
  assert.equal(calculatePersonalCardCashback(100000, 'prime'), 5000);
  assert.equal(calculatePersonalCardCashback(0, 'prime'), 0);

  // Top-up bounds: 10 000 .. 5 000 000 UZS
  assert.equal(validatePersonalCardTopUp(5000).valid, false);
  assert.equal(validatePersonalCardTopUp(10000).valid, true);
  assert.equal(validatePersonalCardTopUp(250000).valid, true);
  assert.equal(validatePersonalCardTopUp(5000001).valid, false);
});

test('Theme mode normalization, toggle transitions, and multilingual theme labels', () => {
  assert.equal(normalizeThemeMode(null), 'light');
  assert.equal(normalizeThemeMode('light'), 'light');
  assert.equal(normalizeThemeMode('dark'), 'dark');
  assert.equal(normalizeThemeMode('unexpected'), 'light');

  assert.equal(getNextThemeMode('light'), 'dark');
  assert.equal(getNextThemeMode('dark'), 'light');
  assert.ok(THEME_SWITCH_DURATION_MS >= 200 && THEME_SWITCH_DURATION_MS <= 600);

  for (const lang of SUPPORTED_LANGUAGES) {
    const bundle = TRANSLATIONS[lang.code];
    assert.ok(bundle.themeLight.length > 1);
    assert.ok(bundle.themeDark.length > 1);
    assert.ok(bundle.themeSwitchAria.length > 5);
  }
});

test('Directional page slide transitions return forward left-bound or backward right-bound motion', () => {
  assert.equal(getPageSlideDirection('fuel', 'stations', false), 'forward');
  assert.equal(getPageSlideDirection('fuel', 'profile', false), 'forward');
  assert.equal(getPageSlideDirection('stations', 'creator', false), 'forward');
  assert.equal(getPageSlideDirection('profile', 'fuel', false), 'backward');
  assert.equal(getPageSlideDirection('history', 'stations', false), 'backward');
  assert.equal(getPageSlideDirection('creator', 'stations', true), 'forward');
  assert.equal(getPageSlideDirection('stations', 'creator', true), 'backward');

  assert.equal(getIndexedSlideDirection(GATE_MODE_ORDER, 'register', 'guest'), 'forward');
  assert.equal(getIndexedSlideDirection(GATE_MODE_ORDER, 'creator', 'login'), 'backward');
});

test('City center coordinates, closest city detection, and city filtering work accurately', () => {
  assert.equal(detectClosestCity({ lat: 41.31, lng: 69.28 }), 'Ташкент');
  assert.equal(detectClosestCity({ lat: 39.65, lng: 66.96 }), 'Самарканд');
  assert.equal(detectClosestCity({ lat: 39.77, lng: 64.43 }), 'Бухара');
  assert.equal(detectClosestCity({ lat: 40.38, lng: 71.78 }), 'Фергана');

  assert.ok(UZBEKISTAN_CITY_CENTERS['Самарканд'].lat > 39);
  assert.equal(filterStationsByCity(UZBEKISTAN_STATIONS, 'all').length, UZBEKISTAN_STATIONS.length);
  const samarkandOnly = filterStationsByCity(UZBEKISTAN_STATIONS, 'Самарканд');
  assert.ok(samarkandOnly.length >= 1);
  assert.ok(samarkandOnly.every((s) => s.city === 'Самарканд'));

  // Even before Google Places resolves exact street coords, Bukhara GPS ranks Bukhara station #1
  const bukharaNearest = findNearestStationForFuel(
    { lat: 39.7747, lng: 64.4286 },
    UZBEKISTAN_STATIONS,
    'all',
  );
  assert.equal(bukharaNearest?.id, 'st-bukhara-center');
});

import {
  accuracyMetersToPixels,
  buildGoogleMapsStreetViewUrl,
  clampPitchDegrees,
  computeBearingDegrees,
  computeFitBoundsViewport,
  computePegmanTiltDegrees,
  decodeEncodedPolyline,
  findNearestSnapStation,
  formatExactClockTime,
  formatLocationAge,
  formatSpeedKmh,
  getCompassDirectionLabel,
  latLngToWorldPoint,
  normalizeHeadingDegrees,
  pixelOffsetToLatLng,
  worldPointToLatLng,
} from './dezagamiz';

test('Web Mercator projection round-trips coordinates and fits viewport bounds', () => {
  const tashkent = { lat: 41.3111, lng: 69.2797 };
  const world = latLngToWorldPoint(tashkent.lat, tashkent.lng, 12);
  const back = worldPointToLatLng(world.x, world.y, 12);
  assert.ok(Math.abs(back.lat - tashkent.lat) < 1e-6);
  assert.ok(Math.abs(back.lng - tashkent.lng) < 1e-6);

  const fitNearby = computeFitBoundsViewport(
    [
      { lat: 41.3111, lng: 69.2797 },
      { lat: 41.285, lng: 69.205 },
    ],
    640,
    400,
  );
  assert.ok(fitNearby.zoom >= 11 && fitNearby.zoom <= 14);
  assert.ok(fitNearby.lat > 41.28 && fitNearby.lat < 41.32);

  const fitCountry = computeFitBoundsViewport(
    [
      { lat: 41.3111, lng: 69.2797 },
      { lat: 39.7747, lng: 64.4286 },
    ],
    640,
    400,
  );
  assert.ok(fitCountry.zoom < fitNearby.zoom);
});

test('decodeEncodedPolyline decodes standard Google polyline strings accurately', () => {
  const decoded = decodeEncodedPolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.equal(decoded.length, 3);
  assert.ok(Math.abs(decoded[0].lat - 38.5) < 1e-4);
  assert.ok(Math.abs(decoded[0].lng - -120.2) < 1e-4);
  assert.ok(Math.abs(decoded[1].lat - 40.7) < 1e-4);
  assert.ok(Math.abs(decoded[1].lng - -120.95) < 1e-4);
  assert.ok(Math.abs(decoded[2].lat - 43.252) < 1e-4);
  assert.ok(Math.abs(decoded[2].lng - -126.453) < 1e-4);
  assert.deepEqual(decodeEncodedPolyline(''), []);
});

test('360° panorama heading, pitch, bearing, compass labels, and Street View URLs work accurately', () => {
  assert.equal(normalizeHeadingDegrees(365), 5);
  assert.equal(normalizeHeadingDegrees(-45), 315);
  assert.equal(normalizeHeadingDegrees(720), 0);
  assert.equal(normalizeHeadingDegrees(Number.NaN), 0);

  assert.equal(clampPitchDegrees(100), 65);
  assert.equal(clampPitchDegrees(-80), -45);
  assert.equal(clampPitchDegrees(12.34), 12.3);

  // Bearing north (~0°), east (~90°), south (~180°), west (~270°)
  const tashkent = { lat: 41.3111, lng: 69.2797 };
  assert.ok(computeBearingDegrees(tashkent, { lat: 41.4, lng: 69.2797 }) < 5);
  const east = computeBearingDegrees(tashkent, { lat: 41.3111, lng: 69.4 });
  assert.ok(east > 85 && east < 95);
  const south = computeBearingDegrees(tashkent, { lat: 41.2, lng: 69.2797 });
  assert.ok(south > 175 && south < 185);
  const west = computeBearingDegrees(tashkent, { lat: 41.3111, lng: 69.15 });
  assert.ok(west > 265 && west < 275);

  assert.equal(getCompassDirectionLabel(0, 'ru'), 'С');
  assert.equal(getCompassDirectionLabel(90, 'ru'), 'В');
  assert.equal(getCompassDirectionLabel(225, 'en'), 'SW');
  assert.equal(getCompassDirectionLabel(180, 'uz'), 'J');

  const svUrl = buildGoogleMapsStreetViewUrl(tashkent, 405);
  assert.match(svUrl, /https:\/\/www\.google\.com\/maps\/@\?/);
  assert.match(svUrl, /map_action=pano/);
  assert.match(svUrl, /viewpoint=41\.3111%2C69\.2797/);
  assert.match(svUrl, /heading=45/);

  for (const lang of SUPPORTED_LANGUAGES) {
    const bundle = TRANSLATIONS[lang.code];
    assert.ok(bundle.mapLayerRoadmap.length > 1);
    assert.ok(bundle.mapLayerSatellite.length > 1);
    assert.ok(bundle.mapSatelliteLabels.length > 1);
    assert.ok(bundle.mapView360Btn.length > 2);
    assert.ok(bundle.mapExit360Btn.length > 2);
    assert.ok(bundle.streetViewOpenExternal.length > 3);
    assert.ok(bundle.streetViewDragHint.length > 3);
    assert.ok(bundle.streetViewSatelliteOrbitLabel.length > 3);
    assert.ok(bundle.streetViewStreetModeLabel.length > 3);
    assert.ok(bundle.streetViewUnavailableHint.length > 5);
    assert.ok(bundle.streetViewLoading.length > 3);
    assert.ok(bundle.pegmanAriaLabel.length > 5);
    assert.ok(bundle.pegmanDragTooltip.length > 5);
    assert.ok(bundle.pegmanDropAction.length > 5);
    assert.ok(bundle.pegmanDroppedPointLabel.length > 5);
  }
});

test('Pegman pixel-to-coordinate drop projection, swing tilt, and station snap work accurately', () => {
  const center = { lat: 41.3111, lng: 69.2797 };
  const exactCenter = pixelOffsetToLatLng(center.lat, center.lng, 12, 0, 0);
  assert.ok(Math.abs(exactCenter.lat - center.lat) < 1e-6);
  assert.ok(Math.abs(exactCenter.lng - center.lng) < 1e-6);

  const eastPoint = pixelOffsetToLatLng(center.lat, center.lng, 12, 120, 0);
  assert.ok(eastPoint.lng > center.lng);
  const northPoint = pixelOffsetToLatLng(center.lat, center.lng, 12, 0, -120);
  assert.ok(northPoint.lat > center.lat);

  assert.equal(computePegmanTiltDegrees(0), 0);
  assert.equal(computePegmanTiltDegrees(100), 24);
  assert.equal(computePegmanTiltDegrees(-100), -24);
  assert.equal(computePegmanTiltDegrees(Number.NaN), 0);

  const mockStations = [
    { id: 's1', name: 'Center Station', lat: 41.3111, lng: 69.2797 },
    { id: 's2', name: 'Far Station', lat: 41.201, lng: 69.15 },
  ];
  // Viewport 600x400 centered on s1 -> s1 pin center sits at (300, 186)
  const snapped = findNearestSnapStation(310, 190, 41.3111, 69.2797, 12, 600, 400, mockStations, 44);
  assert.equal(snapped?.id, 's1');

  const miss = findNearestSnapStation(50, 50, 41.3111, 69.2797, 12, 600, 400, mockStations, 44);
  assert.equal(miss, null);
});

test('Real-time GPS telemetry helpers (age, speed, accuracy circle scaling) and translations work accurately', () => {
  const baseNow = 1_760_000_000_000;
  assert.equal(formatLocationAge(undefined, baseNow, 'ru'), '—');
  assert.equal(formatLocationAge(baseNow - 2000, baseNow, 'ru'), 'только что');
  assert.equal(formatLocationAge(baseNow - 2000, baseNow, 'en'), 'just now');
  assert.equal(formatLocationAge(baseNow - 18_000, baseNow, 'ru'), '18 с назад');
  assert.equal(formatLocationAge(baseNow - 125_000, baseNow, 'uz'), '2 daq oldin');
  assert.equal(formatLocationAge(baseNow - 7_200_000, baseNow, 'tr'), '2 sa önce');

  assert.equal(formatSpeedKmh(null, 'ru'), null);
  assert.equal(formatSpeedKmh(-1, 'ru'), null);
  assert.equal(formatSpeedKmh(10, 'ru'), '36 км/ч');
  assert.equal(formatSpeedKmh(10, 'uz'), '36 km/soat');
  assert.equal(formatSpeedKmh(10, 'en'), '36 km/h');

  assert.equal(accuracyMetersToPixels(undefined, 41.3, 14), 0);
  assert.equal(accuracyMetersToPixels(0, 41.3, 14), 0);
  const px14 = accuracyMetersToPixels(100, 41.3111, 14);
  const px15 = accuracyMetersToPixels(100, 41.3111, 15);
  assert.ok(px14 > 5 && px14 < 30);
  assert.ok(Math.abs(px15 - px14 * 2) < 0.5);
  assert.equal(accuracyMetersToPixels(500000, 41.3111, 17), 400);

  for (const lang of SUPPORTED_LANGUAGES) {
    const bundle = TRANSLATIONS[lang.code];
    assert.ok(bundle.gpsSignalTimeout.length > 5);
    assert.ok(bundle.gpsSignalUnavailable.length > 5);
    assert.ok(bundle.mapFollowDriverBtn.length > 2);
    assert.ok(bundle.mapFollowingDriver.length > 2);
    assert.ok(bundle.liveTelemetryUpdated.length > 2);
  }
});

test('Personal melody engine math, sanitization, WAV export, and presets work properly', () => {
  assert.ok(PRESET_MELODIES.length >= 3);
  assert.equal(MELODY_SCALE_NOTES.length, 6);
  assert.ok(Math.abs(midiToFreqHz(69) - 440) < 0.01);
  assert.ok(Math.abs(midiToFreqHz(60) - 261.63) < 0.05);

  const sanitized = sanitizeMelodyNotes([
    { freqHz: 440, offsetBeats: 0, durationBeats: 1, velocity: 0.8 },
    { freqHz: 10, offsetBeats: -2, durationBeats: 0.01, velocity: 4 },
    { freqHz: Number.NaN, offsetBeats: 1, durationBeats: 1 },
  ]);
  assert.equal(sanitized.length, 2);
  assert.equal(sanitized[0].offsetBeats, 0);
  assert.ok(sanitized[1].freqHz >= 65);
  assert.ok(sanitized[1].durationBeats >= 0.125);
  assert.ok(sanitized[1].velocity! <= 1);

  const dur = computeMelodyDurationSeconds(sanitized, 120);
  assert.ok(dur > 0.5 && dur <= 30);

  assert.equal(formatAudioTime(0), '0:00');
  assert.equal(formatAudioTime(65), '1:05');

  const wavBytes = exportMelodyWavBytes(PRESET_MELODIES[0]);
  assert.ok(wavBytes.byteLength > 100);
  // Check RIFF / WAVE header signatures
  assert.equal(wavBytes[0], 82); // R
  assert.equal(wavBytes[1], 73); // I
  assert.equal(wavBytes[2], 70); // F
  assert.equal(wavBytes[3], 70); // F
  assert.equal(wavBytes[8], 87); // W
  assert.equal(wavBytes[9], 65); // A
  assert.equal(wavBytes[10], 86); // V
  assert.equal(wavBytes[11], 69); // E
});

test('Driver navigation includes assistant, theme transition duration is tuned, and assistant/music translations exist across all languages', () => {
  assert.ok(DRIVER_VIEW_ORDER.includes('assistant'));
  assert.ok(THEME_SWITCH_DURATION_MS >= 450 && THEME_SWITCH_DURATION_MS <= 700);

  for (const lang of SUPPORTED_LANGUAGES) {
    const bundle = TRANSLATIONS[lang.code];
    assert.ok(bundle.navAssistant.length > 2);
    assert.ok(bundle.assistantTitle.length > 4);
    assert.ok(bundle.assistantSendBtn.length > 2);
    assert.ok(bundle.musicStudioTitle.length > 4);
    assert.ok(bundle.musicComposeBtn.length > 4);
    assert.ok(bundle.musicUploadBtn.length > 4);
    assert.ok(bundle.musicSaveCustomBtn.length > 4);
  }
});

test('Complete 5-language localization parity, city/district names, units, and preset tracks work across ru/uz/en/kk/tr', () => {
  const baseKeys = Object.keys(TRANSLATIONS.ru).sort();
  assert.ok(baseKeys.length > 300);

  for (const lang of SUPPORTED_LANGUAGES) {
    const bundle = TRANSLATIONS[lang.code];
    const keys = Object.keys(bundle).sort();
    assert.deepEqual(
      keys,
      baseKeys,
      `Language "${lang.code}" must match exact key set of RU`,
    );
    for (const key of keys) {
      const val = bundle[key as keyof typeof bundle];
      assert.equal(typeof val, 'string', `${lang.code}.${key} must be a string`);
      assert.ok(val.trim().length > 0, `${lang.code}.${key} must not be empty`);
    }
  }

  const expectedPlaces = [
    'Ташкент',
    'Самарканд',
    'Бухара',
    'Фергана',
    'Ташкент · Центр',
    'Чиланзар',
    'Юнусабад',
    'Сергели',
  ];
  for (const place of expectedPlaces) {
    assert.equal(translateCityName(place, 'ru'), place);
    assert.notEqual(translateCityName(place, 'en'), place);
    assert.notEqual(translateCityName(place, 'uz'), place);
  }

  assert.match(formatLocalizedCurrency(12500, 'ru'), /сум/);
  assert.match(formatLocalizedCurrency(12500, 'uz'), /so'm/);
  assert.match(formatLocalizedCurrency(12500, 'en'), /UZS/);
  assert.match(formatLocalizedCurrency(12500, 'kk'), /сум/);
  assert.match(formatLocalizedCurrency(12500, 'tr'), /som/);

  assert.match(formatLocalizedDistance(3.4, 'ru'), /км/);
  assert.match(formatLocalizedDistance(3.4, 'uz'), /km/);
  assert.match(formatLocalizedDistance(3.4, 'en'), /km/);
  assert.match(formatLocalizedDistance(3.4, 'kk'), /км/);
  assert.match(formatLocalizedDistance(3.4, 'tr'), /km/);

  const firstPreset = PRESET_MELODIES[0];
  const enTrack = localizePresetTrackText(firstPreset, 'en');
  const uzTrack = localizePresetTrackText(firstPreset, 'uz');
  const ruTrack = localizePresetTrackText(firstPreset, 'ru');
  assert.notEqual(enTrack.title, ruTrack.title);
  assert.notEqual(uzTrack.title, ruTrack.title);
});

test('All station names, addresses, attendants, shift badges, person names, and guest car tags translate across all 5 languages', () => {
  for (const station of UZBEKISTAN_STATIONS) {
    const ruName = translateStationName(station.id, 'ru', station.name);
    const uzName = translateStationName(station.id, 'uz', station.name);
    const enName = translateStationName(station.id, 'en', station.name);
    const kkName = translateStationName(station.id, 'kk', station.name);
    const trName = translateStationName(station.id, 'tr', station.name);
    assert.equal(ruName, station.name);
    assert.notEqual(uzName, ruName);
    assert.notEqual(enName, ruName);
    assert.ok(kkName.length > 5 && trName.length > 5);

    const ruAddr = translateStationAddress(station.id, 'ru', station.address);
    const enAddr = translateStationAddress(station.id, 'en', station.address);
    const uzAddr = translateStationAddress(station.id, 'uz', station.address);
    const kkAddr = translateStationAddress(station.id, 'kk', station.address);
    const trAddr = translateStationAddress(station.id, 'tr', station.address);
    assert.equal(ruAddr, station.address);
    assert.notEqual(enAddr, ruAddr);
    assert.notEqual(uzAddr, ruAddr);
    assert.ok(kkAddr.length > 5 && trAddr.length > 5);

    for (const att of station.attendants) {
      assert.equal(translateAttendantName(att.id, 'ru', att.name), att.name);
      assert.notEqual(translateAttendantName(att.id, 'en', att.name), att.name);
      assert.notEqual(translateAttendantName(att.id, 'uz', att.name), att.name);
      assert.ok(translateAttendantName(att.id, 'tr', att.name).length > 3);

      assert.equal(translateShiftBadge(att.id, 'ru', att.shiftBadge), att.shiftBadge);
      assert.notEqual(translateShiftBadge(att.id, 'en', att.shiftBadge), att.shiftBadge);
      assert.notEqual(translateShiftBadge(att.id, 'uz', att.shiftBadge), att.shiftBadge);
      assert.notEqual(translateShiftBadge(att.id, 'tr', att.shiftBadge), att.shiftBadge);
    }
  }

  assert.equal(translatePersonName('Гость dezagamiz', 'ru'), 'Гость dezagamiz');
  assert.equal(translatePersonName('Гость dezagamiz', 'en'), 'dezagamiz Guest');
  assert.equal(translatePersonName('Гость dezagamiz', 'uz'), 'dezagamiz mehmoni');
  assert.equal(translatePersonName('Гость dezagamiz', 'kk'), 'dezagamiz қонағы');
  assert.equal(translatePersonName('Гость dezagamiz', 'tr'), 'dezagamiz Misafiri');

  assert.equal(translatePersonName('Гость GazPay', 'ru'), 'Гость GazPay');
  assert.equal(translatePersonName('Гость GazPay', 'en'), 'GazPay Guest');
  assert.equal(translatePersonName('Гость GazPay', 'uz'), 'GazPay mehmoni');
  assert.equal(translatePersonName('Гость GazPay', 'kk'), 'GazPay қонағы');
  assert.equal(translatePersonName('Гость GazPay', 'tr'), 'GazPay Misafiri');
  assert.equal(translatePersonName('Гость Veltrix', 'ru'), 'Гость Veltrix');
  assert.equal(translatePersonName('Гость Veltrix', 'en'), 'Veltrix Guest');
  assert.equal(translatePersonName('Гость Veltrix', 'uz'), 'Veltrix mehmoni');
  assert.equal(translatePersonName('Гость Veltrix', 'kk'), 'Veltrix қонағы');
  assert.equal(translatePersonName('Гость Veltrix', 'tr'), 'Veltrix Misafiri');

  assert.equal(translatePersonName('Азизбек Каримов', 'en'), 'Azizbek Karimov');
  assert.equal(translatePersonName('Азизбек Каримов', 'kk'), 'Әзізбек Кәрімов');
  // Transliteration fallback for arbitrary Cyrillic driver name in Latin UI languages
  assert.equal(translatePersonName('Отабек Мирзаев', 'en'), 'Otabek Mirzaev');

  assert.equal(translateCarModel('Chevrolet Cobalt (Гость)', 'ru'), 'Chevrolet Cobalt (Гость)');
  assert.equal(translateCarModel('Chevrolet Cobalt (Гость)', 'en'), 'Chevrolet Cobalt (Guest)');
  assert.equal(translateCarModel('Chevrolet Cobalt (Гость)', 'uz'), 'Chevrolet Cobalt (Mehmon)');
  assert.equal(translateCarModel('Chevrolet Cobalt (Гость)', 'kk'), 'Chevrolet Cobalt (Қонақ)');
  assert.equal(translateCarModel('Chevrolet Cobalt (Гость)', 'tr'), 'Chevrolet Cobalt (Misafir)');
});

import {
  calculateFamilyFuelSavings,
  calculateSimpleStationRevenue,
  getShowcaseContent,
} from './showcaseData';

test('Showcase presentation content, calculators, view order, and 4th upgraded melody preset work across all 5 languages', () => {
  assert.ok(DRIVER_VIEW_ORDER.includes('showcase'));
  assert.equal(PRESET_MELODIES.length, 4);
  assert.ok((PRESET_MELODIES[0].notes?.length ?? 0) >= 24);

  const silkDrive = PRESET_MELODIES[3];
  assert.equal(silkDrive.id, 'preset-silk-road-drive');
  for (const lang of SUPPORTED_LANGUAGES) {
    const loc = localizePresetTrackText(silkDrive, lang.code);
    assert.ok(loc.title.length > 4);
    assert.ok(loc.subtitle.length > 6);
  }

  const family = calculateFamilyFuelSavings({
    monthlyKm: 1500,
    consumptionLPer100Km: 10,
  });
  assert.ok(family.monthlyPetrolCostUzs > family.monthlyMetanCostUzs);
  assert.ok(family.monthlySavingsUzs > 0);
  assert.equal(family.yearlySavingsUzs, family.monthlySavingsUzs * 12);
  assert.ok(family.totalYearlyBenefitUzs > family.yearlySavingsUzs);
  assert.ok(family.yearlyCo2SavedKg > 0);
  assert.ok(family.yearlyQueueMinutesSaved > 0);

  const zeroKm = calculateFamilyFuelSavings({
    monthlyKm: -100,
    consumptionLPer100Km: 10,
  });
  assert.equal(zeroKm.monthlyKm, 0);
  assert.equal(zeroKm.monthlySavingsUzs, 0);

  const revenue = calculateSimpleStationRevenue({
    partnerStations: 5,
    carsPerStationPerDay: 40,
  });
  assert.equal(revenue.monthlyOrders, 6000);
  assert.ok(revenue.subscriptionIncomeUzs > 0);
  assert.ok(revenue.partnerFeeIncomeUzs > 0);
  assert.ok(revenue.sponsorMapIncomeUzs > 0);
  assert.equal(revenue.yearlyTotalUzs, revenue.monthlyTotalUzs * 12);

  for (const lang of SUPPORTED_LANGUAGES) {
    const content = getShowcaseContent(lang.code);
    assert.equal(content.slides.length, 5);
    assert.equal(content.qaItems.length, 8);
    assert.equal(content.checklist.length, 5);
    assert.equal(content.monetizationPaths.length, 4);
  }
});

test('Vehicle fuel compatibility profiles bind car models and flag hybrids/EVs without GBO', () => {
  const bydSong = getVehicleFuelProfile('BYD Song Plus');
  assert.equal(bydSong.powertrain, 'hybrid_petrol');
  assert.equal(bydSong.supportsGas, false);
  assert.deepEqual(bydSong.supportedFuels, ['ai92', 'ai95']);
  assert.equal(bydSong.recommendedFuel, 'ai95');

  const lacetti = getVehicleFuelProfile('Chevrolet Lacetti');
  assert.equal(lacetti.powertrain, 'ice_gbo_ready');
  assert.equal(lacetti.supportsGas, true);
  assert.deepEqual(lacetti.supportedFuels, ['metan', 'propan', 'ai92']);

  const cobalt = getVehicleFuelProfile('Chevrolet Cobalt');
  assert.equal(cobalt.supportsGas, true);
  assert.deepEqual(cobalt.supportedFuels, ['metan', 'propan', 'ai92']);

  const tesla = getVehicleFuelProfile('Tesla Model 3');
  assert.equal(tesla.powertrain, 'ev_only');
  assert.equal(tesla.supportsGas, false);
  assert.deepEqual(tesla.supportedFuels, []);

  const zeekr = getVehicleFuelProfile('Zeekr 001');
  assert.equal(zeekr.powertrain, 'ev_only');
  assert.equal(zeekr.supportsGas, false);

  const customGbo = getVehicleFuelProfile('BYD Song Plus (ГБО)');
  assert.equal(customGbo.supportsGas, true);
});

test('Pump bay display confirmation codes, petrol AI-92/AI-95 codes, and QR string parser work accurately', () => {
  const code1 = computeBayDisplayCode('st-tashkent-chilonzor', 1);
  const code1Repeat = computeBayDisplayCode('st-tashkent-chilonzor', 1);
  const code2 = computeBayDisplayCode('st-tashkent-chilonzor', 2);
  const otherStation = computeBayDisplayCode('st-samarkand-registan', 1);

  assert.match(code1, /^\d{4}$/);
  assert.equal(code1, code1Repeat);
  assert.notEqual(code1, code2);
  assert.notEqual(code1, otherStation);

  // Petrol bays (AI-92 / AI-95) get deterministic 92xx / 95xx 4-digit codes
  const ai92Code = computeBayDisplayCode('st-tashkent-chilonzor', 4, 'ai92');
  const ai95Code = computeBayDisplayCode('st-tashkent-chilonzor', 4, 'ai95');
  const ai95OtherStation = computeBayDisplayCode('st-samarkand-m39', 3, 'ai95');
  assert.match(ai92Code, /^92\d{2}$/);
  assert.match(ai95Code, /^95\d{2}$/);
  assert.match(ai95OtherStation, /^95\d{2}$/);
  assert.notEqual(ai92Code, ai95Code);

  // QR formatting & parsing
  const qrPayload = formatBayQrPayload(4, ai95Code);
  assert.equal(qrPayload, `VELTRIX:COL-4:${ai95Code}`);

  const parsedQrMatch = parseBayConfirmationInput(qrPayload, 4);
  assert.equal(parsedQrMatch.source, 'qr');
  assert.equal(parsedQrMatch.qrBayNumber, 4);
  assert.equal(parsedQrMatch.extractedCode, ai95Code);
  assert.equal(parsedQrMatch.matchesBay, true);

  const parsedLowerQr = parseBayConfirmationInput(' dezagamiz:col-2:9502 ', 2);
  assert.equal(parsedLowerQr.source, 'qr');
  assert.equal(parsedLowerQr.extractedCode, '9502');
  assert.equal(parsedLowerQr.matchesBay, true);

  const parsedWrongBayQr = parseBayConfirmationInput('DEZAGAMIZ:COL-2:9502', 4);
  assert.equal(parsedWrongBayQr.source, 'qr');
  assert.equal(parsedWrongBayQr.qrBayNumber, 2);
  assert.equal(parsedWrongBayQr.extractedCode, '9502');
  assert.equal(parsedWrongBayQr.matchesBay, false);

  const parsedDigits = parseBayConfirmationInput(` ${ai92Code} `, 4);
  assert.equal(parsedDigits.source, 'digits');
  assert.equal(parsedDigits.extractedCode, ai92Code);
  assert.equal(parsedDigits.matchesBay, true);

  const parsedPrefix = parseBayConfirmationInput('VELTRIX:COL-4:', 4);
  assert.equal(parsedPrefix.source, 'partial');

  const parsedInvalid = parseBayConfirmationInput('dogs', 4);
  assert.equal(parsedInvalid.source, 'invalid');
  assert.equal(parsedInvalid.matchesBay, false);

  const parsedGazPayQr = parseBayConfirmationInput('GAZPAY:COL-4:9502', 4);
  assert.equal(parsedGazPayQr.source, 'qr');
  assert.equal(parsedGazPayQr.qrBayNumber, 4);
  assert.equal(parsedGazPayQr.extractedCode, '9502');
  assert.equal(parsedGazPayQr.matchesBay, true);

  assert.equal(displayCardNetwork('dezagamiz'), 'Veltrix');
  assert.equal(displayCardNetwork('GazPay'), 'Veltrix');
  assert.equal(displayCardNetwork('Veltrix'), 'Veltrix');
  assert.equal(displayCardNetwork('Uzcard'), 'Uzcard');
});

import {
  getEffectiveQueueLevel,
  isFuelEnabledOnStation,
  rankStationsBestNearby,
} from './dezagamiz';

test('Best Nearby station ranking respects operational status, disabled fuels, queue load, and car compatibility', () => {
  const sample = UZBEKISTAN_STATIONS.slice(0, 3).map((st, idx) => ({
    ...st,
    operationalStatus: idx === 0 ? ('maintenance' as const) : ('open' as const),
    queueLevel: idx === 1 ? ('low' as const) : ('high' as const),
    disabledFuels: idx === 2 ? (['metan'] as ('metan')[]) : [],
  }));

  assert.equal(isFuelEnabledOnStation(sample[2], 'metan'), false);
  assert.equal(isFuelEnabledOnStation(sample[1], 'metan'), true);
  assert.equal(getEffectiveQueueLevel(sample[1]), 'low');

  const ranked = rankStationsBestNearby(
    { lat: 41.2995, lng: 69.2401 },
    sample,
    'metan',
    'Chevrolet Cobalt',
  );

  // Station 1 is open with low queue & methane enabled -> should outrank Station 0 (maintenance) and Station 2 (methane disabled)
  assert.equal(ranked[0].id, sample[1].id);
  assert.equal(ranked[0].vehicleCompatible, true);
  assert.equal(ranked[ranked.length - 1].operationalStatus, 'maintenance');
  assert.equal(ranked[ranked.length - 1].freeBaysForFuel, 0);
});

import {
  buildUnifiedOperations,
  calculateFuelOrderQuote,
  calculateFullTankAmount,
  canDeleteLinkedCard,
  compareBestVsBusyNearest,
  computeSoliqFiscalId,
  filterPersonalCardTransactions,
  filterStationsByQuery,
  filterUnifiedOperations,
  generateDeterministicQrMatrix,
  getStationMinPrice,
  loadFavoriteStationIds,
  rankStationsWithMode,
  toggleFavoriteStationId,
} from './dezagamiz';

test('Dual fuel calculator, full-tank volume math, and live Standard/Prime cashback quotes work accurately', () => {
  // Full tank methane: 45 m3 * 5750 = 258,750 -> 259,000 UZS
  const fullMetan = calculateFullTankAmount('metan', 5750);
  assert.equal(fullMetan.amountUzs, 259000);
  assert.equal(fullMetan.volume, 45.04);
  // Full tank AI-92: 45 L * 12500 = 562,500 -> 563,000 UZS
  const fullAi92 = calculateFullTankAmount('ai92', 12500);
  assert.equal(fullAi92.amountUzs, 563000);
  assert.equal(fullAi92.volume, 45.04);

  const amountMode = calculateFuelOrderQuote({
    mode: 'amount',
    amountUzs: 100000,
    volumeUnits: 10,
    pricePerUnit: 5750,
    cashbackTier: 'prime',
  });
  assert.equal(amountMode.amountUzs, 100000);
  assert.equal(amountMode.volume, 17.39);
  assert.equal(amountMode.cashbackUzsStandard, 3000);
  assert.equal(amountMode.cashbackUzsPrime, 5000);
  assert.equal(amountMode.activeCashbackUzs, 5000);

  const volumeMode = calculateFuelOrderQuote({
    mode: 'volume',
    amountUzs: 100000,
    volumeUnits: 20,
    pricePerUnit: 5750,
    cashbackTier: 'standard',
  });
  assert.equal(volumeMode.volume, 20);
  assert.equal(volumeMode.amountUzs, 115000);
  assert.equal(volumeMode.cashbackUzsStandard, 3450);
  assert.equal(volumeMode.cashbackUzsPrime, 5750);
  assert.equal(volumeMode.activeCashbackUzs, 3450);
});

test('Best vs Busy station comparison computes saved minutes and UZS savings', () => {
  const sample = UZBEKISTAN_STATIONS.slice(0, 3).map((st, idx) => ({
    ...st,
    operationalStatus: idx === 0 ? ('open' as const) : ('busy' as const),
    queueLevel: idx === 0 ? ('low' as const) : ('high' as const),
    estimatedWaitMinutes: idx === 0 ? 1 : 20,
    prices:
      idx === 0
        ? { ...st.prices, metan: 5700 }
        : { ...st.prices, metan: 6000 },
  }));

  const ranked = rankStationsWithMode(
    { lat: 41.2995, lng: 69.2401 },
    sample,
    'metan',
    'best_nearby',
    'Chevrolet Cobalt',
  );
  const comparison = compareBestVsBusyNearest({
    stations: ranked,
    fuelCode: 'metan',
    fillUnits: 30,
  });

  assert.ok(comparison);
  assert.equal(comparison.bestStation.id, sample[0].id);
  assert.ok(comparison.savedMinutes > 0);
  assert.equal(comparison.savedUzs, 9000);
});

test('Soliq fiscal ID and deterministic 25x25 QR matrix match finder geometry across calls', () => {
  const f1 = computeSoliqFiscalId('DZ-1048', 'st-tashkent-chilonzor');
  const f2 = computeSoliqFiscalId('DZ-1048', 'st-tashkent-chilonzor');
  const f3 = computeSoliqFiscalId('DZ-9999', 'st-tashkent-chilonzor');
  assert.match(f1, /^FM-\d{10}$/);
  assert.equal(f1, f2);
  assert.notEqual(f1, f3);

  const m1 = generateDeterministicQrMatrix('https://dezagamiz.uz/check/DZ-1048', 25);
  const m2 = generateDeterministicQrMatrix('https://dezagamiz.uz/check/DZ-1048', 25);
  assert.equal(m1.length, 25);
  assert.equal(m1[0].length, 25);
  assert.deepEqual(m1, m2);
  // Top-left, top-right, bottom-left finder corners are dark modules
  assert.equal(m1[0][0], true);
  assert.equal(m1[3][3], true);
  assert.equal(m1[0][24], true);
  assert.equal(m1[24][0], true);
});

test('Drive ETA estimation, localStorage recent orders persistence, merge, and 1-click repeat draft work accurately', () => {
  assert.equal(estimateDriveTimeMinutes(0), 1);
  assert.equal(estimateDriveTimeMinutes(3.4), 6);
  assert.equal(estimateDriveTimeMinutes(17), 30);

  const memoryMap = new Map<string, string>();
  const memoryStorage: StorageLike = {
    getItem: (k) => memoryMap.get(k) ?? null,
    setItem: (k, v) => {
      memoryMap.set(k, v);
    },
  };

  assert.deepEqual(loadRecentOrdersFromStorage(memoryStorage), []);

  const orderA: FuelOrder = {
    id: 'ord-a',
    userId: 'usr-1',
    stationId: 'st-tashkent-chilonzor',
    stationName: 'dezagamiz · Чиланзар',
    stationAddress: 'ул. Бунёдкор, 44',
    city: 'Ташкент',
    bayNumber: 2,
    fuelCode: 'metan',
    fuelLabel: 'Метан (CNG)',
    amountUzs: 115000,
    targetVolume: 20,
    dispensedVolume: 20,
    unit: 'м³',
    pricePerUnit: 5750,
    stage: 'completed',
    etaSeconds: 0,
    attendant: {
      id: 'att-1',
      name: 'Бахтиёр Рустамов',
      experienceYears: 5,
      rating: 4.9,
      shiftBadge: 'Дневная смена',
    },
    carModel: 'Chevrolet Cobalt',
    plateNumber: '01 A 777 AA',
    cardId: 'card-1',
    cardMasked: '8600 •••• •••• 5676',
    cardNetwork: 'Uzcard',
    receiptCode: 'DZ-1001',
    createdAt: '2026-11-20T10:00:00Z',
    updatedAt: '2026-11-20T10:05:00Z',
    completedAt: '2026-11-20T10:05:00Z',
  };
  const orderB: FuelOrder = {
    ...orderA,
    id: 'ord-b',
    stationId: 'st-tashkent-yunusobod',
    stationName: 'dezagamiz · Юнусабад',
    bayNumber: 4,
    fuelCode: 'ai95',
    fuelLabel: 'Бензин АИ-95',
    amountUzs: 200000,
    targetVolume: 11.4,
    dispensedVolume: 11.4,
    unit: 'л',
    pricePerUnit: 17500,
    receiptCode: 'DZ-1002',
    createdAt: '2026-11-21T12:00:00Z',
    completedAt: '2026-11-21T12:04:00Z',
  };

  saveRecentOrdersToStorage([orderA, orderB, orderA], memoryStorage);
  assert.ok(memoryMap.has(RECENT_ORDERS_STORAGE_KEY));

  const reloaded = loadRecentOrdersFromStorage(memoryStorage);
  assert.equal(reloaded.length, 2);
  assert.equal(reloaded[0].id, 'ord-b');
  assert.equal(reloaded[1].id, 'ord-a');

  const updatedOrderB: FuelOrder = { ...orderB, amountUzs: 250000 };
  const merged = mergeOrdersWithLocalHistory([updatedOrderB], reloaded);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((o) => o.id === 'ord-b')?.amountUzs, 250000);

  const draft = buildRepeatOrderDraft(orderB, 123456);
  assert.deepEqual(draft, {
    stationId: 'st-tashkent-yunusobod',
    stationName: 'dezagamiz · Юнусабад',
    bayNumber: 4,
    fuelCode: 'ai95',
    amountUzs: 200000,
    nonce: 123456,
  });
});

test('SMS verification code generation and verification reject empty/wrong codes and match exact 4-digit codes', () => {
  const code = generateSmsVerificationCode();
  assert.match(code, /^\d{4}$/);
  assert.equal(verifySmsCode(code, code), true);
  assert.equal(verifySmsCode(code, ` ${code} `), true);
  assert.equal(verifySmsCode(code, '0000'), false);
  assert.equal(verifySmsCode(null, code), false);
  assert.equal(verifySmsCode(code, ''), false);
});

test('Server SMS OTP hashes codes, enforces expiry and attempt limits, consumes OTP once, and masks phone logs', () => {
  const phoneDigits = '998901234567';
  const now = 1_700_000_000_000;
  const code = generateServerSmsOtpCode();
  assert.match(code, /^\d{4}$/);

  const record = createSmsOtpRecord(phoneDigits, code, now, 'test-secret');
  assert.notEqual(record.codeHash, code);
  assert.equal(record.codeHash, hashSmsOtpCode(phoneDigits, code, 'test-secret'));
  assert.equal(maskPhoneForServerLog('+998 90 123 45 67'), '+99890*****67');

  // Wrong code increments attempts and rejects
  let current = record;
  const wrongCode = code === '9999' ? '1111' : '9999';
  const mismatch = verifySmsOtpRecord(current, phoneDigits, wrongCode, now + 5000, 'test-secret');
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.errorCode, 'OTP_INVALID');
  assert.equal(mismatch.updatedRecord?.attempts, 1);

  // Correct code succeeds and consumes codeHash one-time
  const success = verifySmsOtpRecord(
    mismatch.updatedRecord,
    phoneDigits,
    code,
    now + 10_000,
    'test-secret',
  );
  assert.equal(success.ok, true);
  assert.equal(success.updatedRecord?.codeHash, '');
  assert.equal(success.updatedRecord?.verifiedAt, now + 10_000);

  // Replay of same OTP after verification is rejected
  const replay = verifySmsOtpRecord(
    success.updatedRecord,
    phoneDigits,
    code,
    now + 12_000,
    'test-secret',
  );
  assert.equal(replay.ok, false);
  assert.equal(replay.errorCode, 'OTP_NOT_FOUND');

  // Expired OTP rejected
  const expired = verifySmsOtpRecord(
    record,
    phoneDigits,
    code,
    now + SMS_OTP_TTL_MS + 1,
    'test-secret',
  );
  assert.equal(expired.ok, false);
  assert.equal(expired.errorCode, 'OTP_EXPIRED');

  // Too many attempts locked
  let locked = record;
  for (let i = 0; i < SMS_OTP_MAX_ATTEMPTS; i++) {
    const res = verifySmsOtpRecord(locked, phoneDigits, wrongCode, now + 1000 + i, 'test-secret');
    locked = res.updatedRecord!;
  }
  const blocked = verifySmsOtpRecord(locked, phoneDigits, code, now + 2000, 'test-secret');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, 'OTP_TOO_MANY_ATTEMPTS');
});

test('All 5 languages share identical translation keys and expose no demo OTP hint', () => {
  const baseKeys = Object.keys(TRANSLATIONS.ru).sort();
  for (const lang of SUPPORTED_LANGUAGES) {
    const bundle = TRANSLATIONS[lang.code];
    assert.deepEqual(Object.keys(bundle).sort(), baseKeys, `Key mismatch in ${lang.code}`);
    assert.equal(
      /Тестовый|Demo code|Test kod|Тест коды/i.test(bundle.smsSentHintPrefix),
      false,
      `smsSentHintPrefix in ${lang.code} must not expose demo code wording`,
    );
    assert.ok(bundle.heroSafetyMetanBadge.length > 10);
    assert.ok(bundle.heroSafetyCabinBadge.length > 10);
    assert.ok(bundle.metanProfileSafetyWarning.length > 10);
    assert.ok(bundle.metanExitCheckboxLabel.length > 5);
    assert.ok(bundle.trackerMetanPaidStatus.length > 10);
  }
});

test('Station search, favorites persistence, cheapest/favorites sort, last-card guard, and unified operations filter work accurately', () => {
  const memoryMap = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (k) => memoryMap.get(k) ?? null,
    setItem: (k, v) => {
      memoryMap.set(k, v);
    },
  };

  // Favorites toggle & persistence
  assert.deepEqual(loadFavoriteStationIds(storage), []);
  const fav1 = toggleFavoriteStationId([], 'st-samarkand-registan', storage);
  assert.deepEqual(fav1, ['st-samarkand-registan']);
  assert.deepEqual(loadFavoriteStationIds(storage), ['st-samarkand-registan']);
  const fav2 = toggleFavoriteStationId(fav1, 'st-samarkand-registan', storage);
  assert.deepEqual(fav2, []);

  // Search by station name / city / address
  const foundSamarkand = filterStationsByQuery(UZBEKISTAN_STATIONS, 'Самарканд');
  assert.ok(foundSamarkand.length >= 1);
  assert.ok(foundSamarkand.every((s) => s.city === 'Самарканд'));
  assert.equal(filterStationsByQuery(UZBEKISTAN_STATIONS, '   ').length, UZBEKISTAN_STATIONS.length);

  // Cheapest & favorites sorting
  const cheapestRanked = rankStationsWithMode(
    { lat: 41.2995, lng: 69.2401 },
    UZBEKISTAN_STATIONS,
    'metan',
    'cheapest',
    'Chevrolet Cobalt',
  );
  const firstPrice = getStationMinPrice(cheapestRanked[0], 'metan');
  const secondPrice = getStationMinPrice(cheapestRanked[1], 'metan');
  assert.ok(firstPrice <= secondPrice);

  const favRanked = rankStationsWithMode(
    { lat: 41.2995, lng: 69.2401 },
    UZBEKISTAN_STATIONS,
    'metan',
    'favorites',
    'Chevrolet Cobalt',
    ['st-bukhara-center'],
  );
  assert.equal(favRanked[0].id, 'st-bukhara-center');

  // Linked card guard: cannot delete if <= 1 card
  const oneCard = [
    {
      id: 'c1',
      network: 'Uzcard' as const,
      maskedNumber: '8600 •••• •••• 5676',
      last4: '5676',
      expiry: '08/29',
      holderName: 'DRIVER',
      isDefault: true,
      addedAt: '2026-11-20T10:00:00Z',
    },
  ];
  assert.equal(canDeleteLinkedCard(oneCard), false);
  assert.equal(canDeleteLinkedCard([...oneCard, { ...oneCard[0], id: 'c2', isDefault: false }]), true);

  // Unified operations builder & filtering
  const sampleOrder: FuelOrder = {
    id: 'ord-1',
    receiptCode: 'DZ-4041',
    userId: 'u1',
    stationId: 'st-tashkent-chilonzor',
    stationName: 'dezagamiz · Чиланзар',
    stationAddress: 'ул. Бунёдкор, 44',
    city: 'Ташкент',
    bayNumber: 1,
    fuelCode: 'metan',
    fuelLabel: 'Метан (CNG)',
    unit: 'м³',
    pricePerUnit: 5750,
    amountUzs: 100000,
    targetVolume: 17.39,
    dispensedVolume: 17.39,
    cardId: 'dzc-1',
    cardMasked: '7788 •••• •••• 1122',
    cardNetwork: 'dezagamiz',
    cashbackUzs: 5000,
    carModel: 'Chevrolet Cobalt',
    plateNumber: '01 A 777 AA',
    attendant: {
      id: 'att-1',
      name: 'Бахтиёр Рустамов',
      experienceYears: 5,
      rating: 4.9,
      shiftBadge: 'Дневная смена',
    },
    stage: 'completed',
    etaSeconds: 0,
    createdAt: '2026-11-22T10:00:00Z',
    updatedAt: '2026-11-22T10:05:00Z',
  };
  const personalCard = {
    id: 'dzc-1',
    cardNumber: '7788000000001122',
    maskedNumber: '7788 •••• •••• 1122',
    last4: '1122',
    holderName: 'DRIVER',
    expiry: '11/30',
    tier: 'prime' as const,
    style: 'cobalt' as const,
    balanceUzs: 250000,
    bonusUzs: 5000,
    cashbackRate: 0.05,
    isFrozen: false,
    carModel: 'Chevrolet Cobalt',
    plateNumber: '01 A 777 AA',
    issuedAt: '2026-11-20T09:00:00Z',
    transactions: [
      {
        id: 'tx-cb',
        type: 'cashback' as const,
        amountUzs: 5000,
        balanceAfterUzs: 250000,
        description: 'Кэшбэк 5% (DZ-4041)',
        stationName: 'dezagamiz · Чиланзар',
        receiptCode: 'DZ-4041',
        createdAt: '2026-11-22T10:00:01Z',
      },
      {
        id: 'tx-pay',
        type: 'payment' as const,
        amountUzs: -100000,
        balanceAfterUzs: 250000,
        description: 'Метан · №1',
        stationName: 'dezagamiz · Чиланзар',
        receiptCode: 'DZ-4041',
        createdAt: '2026-11-22T10:00:00Z',
      },
      {
        id: 'tx-topup',
        type: 'topup' as const,
        amountUzs: 350000,
        balanceAfterUzs: 350000,
        description: 'Пополнение баланса карты dezagamiz',
        createdAt: '2026-11-22T09:00:00Z',
      },
    ],
  };

  const unified = buildUnifiedOperations([sampleOrder], personalCard);
  // Deduplicates matching payment tx against order while preserving balanceAfterUzs, plus cashback and topup
  assert.equal(unified.length, 3);
  const refuelRow = unified.find((i) => i.kind === 'refuel');
  assert.equal(refuelRow?.balanceAfterUzs, 250000);
  assert.equal(filterUnifiedOperations(unified, 'topups', '').length, 1);
  assert.equal(filterUnifiedOperations(unified, 'cashback', '').length, 1);
  assert.equal(filterUnifiedOperations(unified, 'all', 'DZ-4041').length, 2);
  assert.equal(filterPersonalCardTransactions(personalCard.transactions, 'topups', '').length, 1);
});

import {
  applyDynamicPricingToStations,
  clampMarketAdjustmentUzs,
  computeDynamicFuelSnapshot,
  createDefaultMarketPricingState,
  LIVE_PRICE_TICK_MS,
  UZBEKISTAN_FUEL_BOUNDS,
} from './dezagamiz';

test('Dynamic fuel pricing engine responds to seasonal modes, live ticks, manual adjustments, and keeps Uzbekistan bounds', () => {
  const baseStation = UZBEKISTAN_STATIONS[0];
  const baseMetan = baseStation.prices.metan!;
  const fixedTime = 1_760_000_000_000;

  const standardSnap = computeDynamicFuelSnapshot({
    stationId: baseStation.id,
    fuelCode: 'metan',
    basePrice: baseMetan,
    marketPricing: createDefaultMarketPricingState(),
    nowMs: fixedTime,
  });
  const winterSnap = computeDynamicFuelSnapshot({
    stationId: baseStation.id,
    fuelCode: 'metan',
    basePrice: baseMetan,
    marketPricing: {
      mode: 'winter_peak',
      adjustments: {},
      updatedAt: '2026-12-13T12:00:00Z',
    },
    nowMs: fixedTime,
  });
  const nightSnap = computeDynamicFuelSnapshot({
    stationId: baseStation.id,
    fuelCode: 'metan',
    basePrice: baseMetan,
    marketPricing: {
      mode: 'night_tariff',
      adjustments: {},
      updatedAt: '2026-12-13T12:00:00Z',
    },
    nowMs: fixedTime,
  });
  const discountSnap = computeDynamicFuelSnapshot({
    stationId: baseStation.id,
    fuelCode: 'metan',
    basePrice: baseMetan,
    marketPricing: {
      mode: 'discount',
      adjustments: {},
      updatedAt: '2026-12-13T12:00:00Z',
    },
    nowMs: fixedTime,
  });

  // Winter peak rises above standard; night & discount drop below standard
  assert.ok(winterSnap.price > standardSnap.price);
  assert.ok(winterSnap.deltaUzs > 0);
  assert.equal(winterSnap.trend, 'up');
  assert.ok(nightSnap.price < standardSnap.price);
  assert.ok(discountSnap.price < standardSnap.price);
  assert.equal(discountSnap.trend, 'down');

  // Advancing by 1 tick changes the live wave snapshot cleanly
  const nextTickSnap = computeDynamicFuelSnapshot({
    stationId: baseStation.id,
    fuelCode: 'metan',
    basePrice: baseMetan,
    marketPricing: createDefaultMarketPricingState(),
    nowMs: fixedTime + LIVE_PRICE_TICK_MS,
  });
  assert.notEqual(nextTickSnap.price, standardSnap.price);

  // Manual adjustments apply and clamp safely
  assert.equal(clampMarketAdjustmentUzs(320), 300);
  assert.equal(clampMarketAdjustmentUzs(5000), 1500);
  assert.equal(clampMarketAdjustmentUzs(-5000), -1500);

  // Re-applying dynamic pricing multiple times never compounds on already-adjusted prices
  const pass1 = applyDynamicPricingToStations(
    UZBEKISTAN_STATIONS,
    { mode: 'winter_peak', adjustments: { metan: 150 }, updatedAt: '2026-12-13T12:00:00Z' },
    fixedTime,
  );
  const pass2 = applyDynamicPricingToStations(
    pass1,
    { mode: 'winter_peak', adjustments: { metan: 150 }, updatedAt: '2026-12-13T12:00:00Z' },
    fixedTime,
  );
  assert.equal(pass1[0].prices.metan, pass2[0].prices.metan);
  assert.equal(pass1[0].basePrices?.metan, UZBEKISTAN_STATIONS[0].prices.metan);

  // All Uzbekistan fuel prices remain in realistic 50-UZS rounded bounds
  for (const st of pass1) {
    for (const code of ['metan', 'propan', 'ai92', 'ai95'] as const) {
      const p = st.prices[code];
      if (p !== undefined) {
        assert.equal(p % 50, 0);
        assert.ok(
          p >= UZBEKISTAN_FUEL_BOUNDS[code].min &&
            p <= UZBEKISTAN_FUEL_BOUNDS[code].max,
        );
      }
    }
  }
});

import {
  isStationCity,
  matchIpGeoToCity,
  mergeStationsPreservingCoords,
} from './dezagamiz';

test('All stations include valid numeric coordinates, Fergana has >= 4 stations, IP matching & coord preservation work accurately', () => {
  for (const st of UZBEKISTAN_STATIONS) {
    assert.equal(typeof st.lat, 'number', `${st.id} must have numeric lat`);
    assert.equal(typeof st.lng, 'number', `${st.id} must have numeric lng`);
    assert.ok(Number.isFinite(st.lat) && Number.isFinite(st.lng));
  }

  const ferganaStations = filterStationsByCity(UZBEKISTAN_STATIONS, 'Фергана');
  assert.ok(ferganaStations.length >= 4);

  const rankedFromFergana = rankStationsByProximity(
    UZBEKISTAN_CITY_CENTERS['Фергана'],
    UZBEKISTAN_STATIONS,
    'all',
  );
  assert.equal(rankedFromFergana[0].city, 'Фергана');
  assert.equal(rankedFromFergana[0].id, 'st-fergana-center');
  assert.ok((rankedFromFergana[0].straightDistanceKm ?? 99) < 3);

  assert.equal(isStationCity('Фергана'), true);
  assert.equal(isStationCity('all'), false);

  assert.equal(matchIpGeoToCity({ city: 'Fergana', countryCode: 'UZ' }), 'Фергана');
  assert.equal(matchIpGeoToCity({ city: "Farg'ona", region: 'Fergana', countryCode: 'UZ' }), 'Фергана');
  assert.equal(matchIpGeoToCity({ city: 'Samarkand', countryCode: 'UZ' }), 'Самарканд');
  assert.equal(matchIpGeoToCity({ city: 'Bukhara', countryCode: 'UZ' }), 'Бухара');
  assert.equal(matchIpGeoToCity({ city: 'Tashkent', countryCode: 'UZ' }), 'Ташкент');
  assert.equal(matchIpGeoToCity({ city: 'Margilan', countryCode: 'UZ', lat: 40.47, lng: 71.72 }), 'Фергана');
  assert.equal(matchIpGeoToCity({ city: 'Mountain View', countryCode: 'US', lat: 37.38, lng: -122.08 }), null);

  const incomingWithoutCoords = UZBEKISTAN_STATIONS.map((s) => ({
    ...s,
    lat: undefined,
    lng: undefined,
  }));
  const merged = mergeStationsPreservingCoords(incomingWithoutCoords, UZBEKISTAN_STATIONS);
  assert.equal(merged.length, UZBEKISTAN_STATIONS.length);
  for (const st of merged) {
    assert.equal(typeof st.lat, 'number');
    assert.equal(typeof st.lng, 'number');
  }
});

test('Veltrix AI local analytics engine accurately computes period spending, last refuel, cheapest station + map/route actions, budget volume, cards, vehicle, and safety rules across 5 languages', () => {
  const fixedNow = new Date(2026, 11, 16, 15, 30, 0).getTime();
  const twoHoursAgoIso = new Date(fixedNow - 2 * 60 * 60 * 1000).toISOString();
  const fiveDaysAgoIso = new Date(fixedNow - 5 * 24 * 60 * 60 * 1000).toISOString();
  const twentyDaysAgoIso = new Date(fixedNow - 20 * 24 * 60 * 60 * 1000).toISOString();

  const mockUser: DriverUser = {
    id: 'usr-test-1',
    fullName: 'Тест Водитель',
    phone: '+998901112233',
    carModel: 'Chevrolet Cobalt',
    plateNumber: '01 A 777 AA',
    preferredFuel: 'metan',
    isRegistered: true,
    createdAt: twentyDaysAgoIso,
    cards: [
      {
        id: 'card-1',
        network: 'Uzcard',
        maskedNumber: '8600 •••• •••• 4242',
        last4: '4242',
        expiry: '12/28',
        holderName: 'TEST DRIVER',
        isDefault: true,
        addedAt: twentyDaysAgoIso,
      },
    ],
    personalCard: {
      id: 'pc-1',
      cardNumber: '7788000011112222',
      maskedNumber: '7788 •••• •••• 2222',
      last4: '2222',
      holderName: 'TEST DRIVER',
      expiry: '12/29',
      tier: 'prime',
      style: 'cobalt',
      balanceUzs: 450000,
      bonusUzs: 18500,
      cashbackRate: 3,
      isFrozen: false,
      carModel: 'Chevrolet Cobalt',
      plateNumber: '01 A 777 AA',
      issuedAt: twentyDaysAgoIso,
    },
  };

  const mockOrders: FuelOrder[] = [
    {
      id: 'ord-today',
      receiptCode: 'VLT-101',
      userId: mockUser.id,
      stationId: 'st-fergana-center',
      stationName: 'Veltrix Фергана Центр',
      stationAddress: 'ул. Аль-Фергани, 28, Фергана',
      city: 'Фергана',
      bayNumber: 1,
      fuelCode: 'metan',
      fuelLabel: 'Метан',
      unit: 'м³',
      pricePerUnit: 5650,
      amountUzs: 113000,
      targetVolume: 20,
      dispensedVolume: 20,
      cardId: 'card-1',
      cardMasked: '8600 •••• 4242',
      cardNetwork: 'Uzcard',
      carModel: 'Chevrolet Cobalt',
      plateNumber: '01 A 777 AA',
      attendant: UZBEKISTAN_STATIONS[0].attendants[0],
      stage: 'completed',
      etaSeconds: 0,
      createdAt: twoHoursAgoIso,
      updatedAt: twoHoursAgoIso,
      completedAt: twoHoursAgoIso,
    },
    {
      id: 'ord-week',
      receiptCode: 'VLT-099',
      userId: mockUser.id,
      stationId: 'st-tashkent-chilonzor',
      stationName: 'Veltrix АГНКС Чиланзар-14',
      stationAddress: 'ул. Бунёдкор, 42',
      city: 'Ташкент',
      bayNumber: 2,
      fuelCode: 'ai92',
      fuelLabel: 'АИ-92',
      unit: 'л',
      pricePerUnit: 12800,
      amountUzs: 128000,
      targetVolume: 10,
      dispensedVolume: 10,
      cardId: 'card-1',
      cardMasked: '8600 •••• 4242',
      cardNetwork: 'Uzcard',
      carModel: 'Chevrolet Cobalt',
      plateNumber: '01 A 777 AA',
      attendant: UZBEKISTAN_STATIONS[0].attendants[0],
      stage: 'completed',
      etaSeconds: 0,
      createdAt: fiveDaysAgoIso,
      updatedAt: fiveDaysAgoIso,
      completedAt: fiveDaysAgoIso,
    },
    {
      id: 'ord-month',
      receiptCode: 'VLT-088',
      userId: mockUser.id,
      stationId: 'st-tashkent-sergeli',
      stationName: 'Veltrix Сергели-Авто',
      stationAddress: 'ул. Янги Сергели, 19',
      city: 'Ташкент',
      bayNumber: 1,
      fuelCode: 'propan',
      fuelLabel: 'Пропан',
      unit: 'л',
      pricePerUnit: 8600,
      amountUzs: 86000,
      targetVolume: 10,
      dispensedVolume: 10,
      cardId: 'card-1',
      cardMasked: '8600 •••• 4242',
      cardNetwork: 'Uzcard',
      carModel: 'Chevrolet Cobalt',
      plateNumber: '01 A 777 AA',
      attendant: UZBEKISTAN_STATIONS[0].attendants[0],
      stage: 'completed',
      etaSeconds: 0,
      createdAt: twentyDaysAgoIso,
      updatedAt: twentyDaysAgoIso,
      completedAt: twentyDaysAgoIso,
    },
  ];

  const baseCtx = {
    lang: 'ru' as const,
    user: mockUser,
    orders: mockOrders,
    stations: UZBEKISTAN_STATIONS,
    driverLocation: { ...UZBEKISTAN_CITY_CENTERS['Фергана'], isLive: true },
    selectedCity: 'Фергана' as const,
    selectedStationId: 'st-fergana-center',
    geoPermission: 'granted' as const,
    nowMs: fixedNow,
  };

  // Today / week / month spending
  const todayRes = evaluateLocalAssistantQuery({ ...baseCtx, query: 'Сколько я потратил за сегодня?' });
  assert.equal(todayRes?.intent, 'spending_period');
  assert.ok(todayRes?.reply.includes('113'));
  assert.ok(todayRes?.reply.includes('20.0 м³'));

  const weekRes = evaluateLocalAssistantQuery({ ...baseCtx, query: 'Сколько я потратил за неделю?' });
  assert.equal(weekRes?.intent, 'spending_period');
  assert.ok(weekRes?.reply.includes('241'));

  const monthRes = evaluateLocalAssistantQuery({ ...baseCtx, query: 'Статистика за месяц' });
  assert.equal(monthRes?.intent, 'spending_period');
  assert.ok(monthRes?.reply.includes('327'));

  // Last refuel
  const lastRes = evaluateLocalAssistantQuery({ ...baseCtx, query: 'Какая была последняя заправка?' });
  assert.equal(lastRes?.intent, 'last_refuel');
  assert.ok(lastRes?.reply.includes('VLT-101'));
  assert.ok(lastRes?.reply.includes('5 650') || lastRes?.reply.includes('5\u00A0650'));

  // Cheapest nearby includes both Show on Map and Build Route actions
  const cheapRes = evaluateLocalAssistantQuery({ ...baseCtx, query: 'Где сейчас дешевле заправиться рядом?' });
  assert.equal(cheapRes?.intent, 'cheapest_nearby');
  assert.ok(cheapRes?.actions.some((a) => a.type === 'select_station' && a.actionKind === 'map'));
  assert.ok(cheapRes?.actions.some((a) => a.type === 'select_station' && a.actionKind === 'route'));

  // Budget calculation
  const budgetRes = evaluateLocalAssistantQuery({ ...baseCtx, query: 'Сколько м3 метана я смогу заправить на 100 000 сумов?' });
  assert.equal(budgetRes?.intent, 'volume_for_budget');
  assert.ok(budgetRes?.reply.includes((100000 / 5650).toFixed(2)));

  // Linked cards & personal card
  const cardsRes = evaluateLocalAssistantQuery({ ...baseCtx, query: 'Какая карта привязана?' });
  assert.equal(cardsRes?.intent, 'linked_cards');
  assert.ok(cardsRes?.reply.includes('4242'));
  assert.ok(cardsRes?.reply.includes('450'));

  // Vehicle profile
  const vehRes = evaluateLocalAssistantQuery({ ...baseCtx, query: 'Какой госномер и тип топлива у моего авто?' });
  assert.equal(vehRes?.intent, 'vehicle_profile');
  assert.ok(vehRes?.reply.includes('01 A 777 AA'));

  // Safety rules across all 5 languages
  for (const lang of ['ru', 'uz', 'en', 'kk', 'tr'] as const) {
    const safeRes = evaluateLocalAssistantQuery({
      ...baseCtx,
      lang,
      query: TRANSLATIONS[lang].aiChipSafetyRules,
    });
    assert.equal(safeRes?.intent, 'safety_rules');
    assert.ok(safeRes?.reply.includes(TRANSLATIONS[lang].safetyMetanRule));
  }
});

test('Honest GPS telemetry formatting and gps_status assistant queries handle Live GPS, City, Map Point, and error codes transparently', () => {
  const updatedMs = new Date(2026, 11, 16, 14, 5, 9).getTime();
  assert.equal(formatExactClockTime(updatedMs, 'ru'), '14:05:09');
  assert.equal(formatExactClockTime(undefined, 'ru'), '—');

  assert.equal(formatDistanceShort(0.45, 'ru'), '450 м');
  assert.equal(formatDistanceShort(2.4, 'ru'), '2.4 км');

  const liveRes = evaluateLocalAssistantQuery({
    lang: 'ru',
    user: null,
    orders: [],
    stations: UZBEKISTAN_STATIONS,
    driverLocation: {
      lat: 41.311155,
      lng: 69.279711,
      accuracy: 18,
      isLive: true,
      updatedAt: updatedMs,
    },
    locationMode: 'gps',
    selectedCity: 'all',
    geoPermission: 'granted',
    query: 'Где я сейчас и какие мои координаты?',
  });
  assert.equal(liveRes?.intent, 'gps_status');
  assert.ok(liveRes?.reply.includes('41.311155, 69.279711'));
  assert.ok(liveRes?.reply.includes('±18'));
  assert.ok(liveRes?.reply.includes('14:05:09'));

  const deniedRes = evaluateLocalAssistantQuery({
    lang: 'ru',
    user: null,
    orders: [],
    stations: UZBEKISTAN_STATIONS,
    driverLocation: null,
    locationMode: 'city',
    selectedCity: 'all',
    geoPermission: 'denied',
    gpsErrorCode: 'PERMISSION_DENIED',
    query: 'Статус GPS',
  });
  assert.equal(deniedRes?.intent, 'gps_status');
  assert.ok(deniedRes?.reply.includes('PERMISSION_DENIED'));

  const cityRes = evaluateLocalAssistantQuery({
    lang: 'ru',
    user: null,
    orders: [],
    stations: UZBEKISTAN_STATIONS,
    driverLocation: {
      lat: 40.3864,
      lng: 71.7864,
      label: 'Фергана',
      isLive: false,
    },
    locationMode: 'city',
    selectedCity: 'Фергана',
    geoPermission: 'denied',
    gpsErrorCode: 'PERMISSION_DENIED',
    query: 'Где я?',
  });
  assert.equal(cityRes?.intent, 'gps_status');
  assert.ok(cityRes?.reply.includes('PERMISSION_DENIED'));
  assert.ok(cityRes?.reply.includes('40.386400, 71.786400'));
});

import {
  prioritizeNearbyPlaces,
  searchAndRankStations,
} from './dezagamiz';
import type { FuelStation, NearbyPlaceItem } from '../types/dezagamiz';

test('Search and filter priority places exact matches strictly first, similar matches second, and enforces fuel/status priority', () => {
  // 1. Exact text hit comes strictly first, followed by same-city similar hits
  const chilonzorResults = searchAndRankStations({
    origin: UZBEKISTAN_CITY_CENTERS['Ташкент'],
    stations: UZBEKISTAN_STATIONS,
    query: 'Чиланзар',
    sortMode: 'best_nearby',
  });
  assert.ok(chilonzorResults.length >= 2);
  assert.equal(chilonzorResults[0].id, 'st-tashkent-chilonzor');
  assert.equal(chilonzorResults[0].searchMatchTier, 'exact');
  assert.ok(
    chilonzorResults.slice(1).every((s) => s.city === 'Ташкент'),
  );
  const firstSimilarIdx = chilonzorResults.findIndex(
    (s) => s.searchMatchTier === 'similar',
  );
  if (firstSimilarIdx !== -1) {
    assert.ok(firstSimilarIdx > 0);
  }

  // 2. Cross-script Latin/apostrophe query matches Fergana immediately at top
  const ferganaLatinResults = searchAndRankStations({
    origin: UZBEKISTAN_CITY_CENTERS['Ташкент'],
    stations: UZBEKISTAN_STATIONS,
    query: "Farg'ona",
    sortMode: 'nearest',
  });
  assert.ok(ferganaLatinResults.length >= 4);
  assert.equal(ferganaLatinResults[0].searchMatchTier, 'exact');
  assert.ok(ferganaLatinResults.every((s) => s.city === 'Фергана'));

  // 3. Exact sub-district match ("Маргилан") precedes other Fergana stations
  const margilanRes = filterStationsByQuery(UZBEKISTAN_STATIONS, 'Маргилан');
  assert.ok(margilanRes.length >= 2);
  assert.equal(margilanRes[0].id, 'st-fergana-margilan');

  // 4. Fuel filter in best_nearby strictly puts supporting non-maintenance stations first
  const ai95Best = rankStationsBestNearby(
    UZBEKISTAN_CITY_CENTERS['Ташкент'],
    UZBEKISTAN_STATIONS,
    'ai95',
  );
  const firstUnsupportedIdx = ai95Best.findIndex((s) => !s.supportsSelectedFuel);
  if (firstUnsupportedIdx !== -1) {
    assert.ok(
      ai95Best.slice(0, firstUnsupportedIdx).every((s) => s.supportsSelectedFuel),
      'All AI-95 supporting stations must precede non-supporting ones',
    );
  }

  const filteredAi95 = searchAndRankStations({
    origin: UZBEKISTAN_CITY_CENTERS['Ташкент'],
    stations: UZBEKISTAN_STATIONS,
    fuelFilter: 'ai95',
    sortMode: 'best_nearby',
  });
  assert.ok(filteredAi95.length >= 1);
  assert.ok(filteredAi95.every((s) => s.supportsSelectedFuel));

  // 5. Status filters (onlyNoQueue, onlyFreeBays) exclude maintenance and high-queue stations
  const stationBusy: FuelStation = {
    ...UZBEKISTAN_STATIONS[0],
    id: 'st-test-busy',
    operationalStatus: 'busy',
    queueLevel: 'high',
    bays: UZBEKISTAN_STATIONS[0].bays.map((b) => ({ ...b, available: false })),
  };
  const stationOpen: FuelStation = {
    ...UZBEKISTAN_STATIONS[1],
    id: 'st-test-open',
    operationalStatus: 'open',
    queueLevel: 'low',
    bays: UZBEKISTAN_STATIONS[1].bays.map((b) => ({ ...b, available: true })),
  };
  const statusFiltered = searchAndRankStations({
    origin: UZBEKISTAN_CITY_CENTERS['Ташкент'],
    stations: [stationBusy, stationOpen],
    onlyNoQueue: true,
    onlyFreeBays: true,
  });
  assert.deepEqual(
    statusFiltered.map((s) => s.id),
    ['st-test-open'],
  );

  // 6. Localized text matching works even when query matches translated display text
  const localizedHits = searchAndRankStations({
    origin: null,
    stations: UZBEKISTAN_STATIONS,
    query: 'Registan Gate',
    localizedTextById: {
      'st-samarkand-m39': 'Veltrix Registan Gate Samarkand',
    },
  });
  assert.equal(localizedHits[0]?.id, 'st-samarkand-m39');
  assert.equal(localizedHits[0]?.searchMatchTier, 'exact');

  // 7. Nearby places prioritization puts text matches & gas_station items at the front
  const samplePlaces: NearbyPlaceItem[] = [
    {
      id: 'pl-cafe',
      name: 'Central Coffee',
      address: 'Tashkent',
      category: 'cafe',
      primaryTypeLabel: 'Cafe',
      lat: 41.31,
      lng: 69.28,
      distanceKm: 0.2,
    },
    {
      id: 'pl-gas',
      name: 'Chilonzor Gas Point',
      address: 'Bunyodkor',
      category: 'gas_station',
      primaryTypeLabel: 'Gas Station',
      lat: 41.29,
      lng: 69.22,
      distanceKm: 1.5,
    },
  ];
  const prioritizedByQuery = prioritizeNearbyPlaces(samplePlaces, 'Chilonzor', 'all');
  assert.equal(prioritizedByQuery[0].id, 'pl-gas');

  const prioritizedByFuel = prioritizeNearbyPlaces(samplePlaces, '', 'metan');
  assert.equal(prioritizedByFuel[0].id, 'pl-gas');
});

import {
  ALL_FUEL_CODES,
  getStationMaxPrice,
  getStationPopularityValue,
} from './dezagamiz';

test('All 6 fuel grades (AI-80, AI-92, AI-95, DT, Metan, Propan), sorting modes, open-now filter, and diesel vehicle profile work cleanly', () => {
  assert.deepEqual([...ALL_FUEL_CODES], ['ai80', 'ai92', 'ai95', 'dt', 'metan', 'propan']);

  // Dynamic pricing maintains AI-80 and DT inside Uzbekistan regulatory/market bounds
  const dynamic = applyDynamicPricingToStations(
    UZBEKISTAN_STATIONS,
    createDefaultMarketPricingState(),
    Date.now(),
  );
  assert.ok(dynamic.length >= 12);
  for (const st of dynamic) {
    if (typeof st.prices.ai80 === 'number') {
      assert.ok(
        st.prices.ai80 >= UZBEKISTAN_FUEL_BOUNDS.ai80.min &&
          st.prices.ai80 <= UZBEKISTAN_FUEL_BOUNDS.ai80.max,
      );
    }
    if (typeof st.prices.dt === 'number') {
      assert.ok(
        st.prices.dt >= UZBEKISTAN_FUEL_BOUNDS.dt.min &&
          st.prices.dt <= UZBEKISTAN_FUEL_BOUNDS.dt.max,
      );
    }
  }

  // Most expensive sort orders by descending price for the selected fuel
  const expensiveAi95 = rankStationsWithMode(
    UZBEKISTAN_CITY_CENTERS['Ташкент'],
    UZBEKISTAN_STATIONS,
    'ai95',
    'most_expensive',
  );
  for (let i = 1; i < expensiveAi95.length; i += 1) {
    if (
      expensiveAi95[i - 1].supportsSelectedFuel &&
      expensiveAi95[i].supportsSelectedFuel
    ) {
      assert.ok(
        getStationMaxPrice(expensiveAi95[i - 1], 'ai95') >=
          getStationMaxPrice(expensiveAi95[i], 'ai95'),
      );
    }
  }

  // Popular sort orders by descending popularityScore
  const popularSorted = rankStationsWithMode(
    UZBEKISTAN_CITY_CENTERS['Ташкент'],
    UZBEKISTAN_STATIONS,
    'all',
    'popular',
  );
  for (let i = 1; i < popularSorted.length; i += 1) {
    assert.ok(
      getStationPopularityValue(popularSorted[i - 1]) >=
        getStationPopularityValue(popularSorted[i]),
    );
  }

  // onlyOpenNow excludes maintenance stations while keeping open/busy stations
  const maintStation: FuelStation = {
    ...UZBEKISTAN_STATIONS[0],
    id: 'st-test-maint',
    operationalStatus: 'maintenance',
  };
  const openStation: FuelStation = {
    ...UZBEKISTAN_STATIONS[1],
    id: 'st-test-active',
    operationalStatus: 'open',
  };
  const openOnlyResults = searchAndRankStations({
    origin: UZBEKISTAN_CITY_CENTERS['Ташкент'],
    stations: [maintStation, openStation],
    onlyOpenNow: true,
  });
  assert.deepEqual(
    openOnlyResults.map((s) => s.id),
    ['st-test-active'],
  );

  // Diesel truck recommends DT while Lacetti keeps Gas+AI-92 profile
  const dieselTruck = getVehicleFuelProfile('Isuzu NPR Diesel');
  assert.equal(dieselTruck.recommendedFuel, 'dt');
  assert.ok(dieselTruck.supportedFuels.includes('dt'));

  const lacettiProfile = getVehicleFuelProfile('Chevrolet Lacetti');
  assert.deepEqual(lacettiProfile.supportedFuels, ['metan', 'propan', 'ai92']);
});

