import {
  ALL_FUEL_CODES,
  buildGoogleMapsDirectionsUrl,
  filterStationsByCity,
  formatCoordinates,
  formatDistanceShort,
  formatExactClockTime,
  getDriverVehicles,
  haversineDistanceKm,
  isFuelEnabledOnStation,
  UZBEKISTAN_CITY_CENTERS,
} from './dezagamiz';
import {
  formatLocalizedCurrency,
  translateCarModel,
  translateCityName,
  translateStationAddress,
  translateStationName,
  TRANSLATIONS,
  type AppLanguage,
} from './i18n';
import type {
  AssistantAction,
  DriverUser,
  FuelCode,
  FuelOrder,
  FuelStation,
  GeoPermissionState,
  GpsErrorCode,
  LatLngPoint,
  LocationSourceMode,
  StationCityFilter,
} from '../types/dezagamiz';

export type LocalAssistantIntent =
  | 'spending_period'
  | 'last_refuel'
  | 'cheapest_nearby'
  | 'volume_for_budget'
  | 'linked_cards'
  | 'vehicle_profile'
  | 'safety_rules'
  | 'gps_status';

export interface LocalAssistantInput {
  query: string;
  lang: AppLanguage;
  user: DriverUser | null;
  orders: FuelOrder[];
  activeOrder?: FuelOrder | null;
  stations: FuelStation[];
  driverLocation: LatLngPoint | null;
  locationMode?: LocationSourceMode;
  selectedCity: StationCityFilter;
  selectedStationId?: string;
  geoPermission?: GeoPermissionState;
  gpsErrorCode?: GpsErrorCode | null;
  nowMs?: number;
}

export interface LocalAssistantResult {
  intent: LocalAssistantIntent;
  reply: string;
  actions: AssistantAction[];
}

type PeriodKey = 'today' | 'week' | 'month';

interface EngineCopy {
  periodToday: string;
  periodWeek: string;
  periodMonth: string;
  spendingHeader: (periodLabel: string) => string;
  spendingEmpty: (periodLabel: string) => string;
  spendingTotalLine: (amount: string, count: number) => string;
  spendingVolumesLine: (m3: string, liters: string) => string;
  spendingBreakdownHeader: string;
  noOrdersYet: string;
  lastRefuelHeader: string;
  lastRefuelDate: string;
  lastRefuelStation: string;
  lastRefuelFuel: string;
  lastRefuelVolume: string;
  lastRefuelTariff: string;
  lastRefuelTotal: string;
  lastRefuelReceipt: string;
  cheapestHeader: (fuelLabel: string) => string;
  cheapestGpsBlockedNote: string;
  cheapestCityBasisNote: (city: string) => string;
  cheapestLiveGpsNote: string;
  cheapestPickLabel: string;
  closestAlternativeLabel: string;
  freeBaysWord: string;
  showOnMapBtn: string;
  buildRouteBtn: string;
  openHistoryBtn: string;
  openCardsBtn: string;
  budgetHeader: (amount: string, stationName: string) => string;
  budgetResultLine: (fuelLabel: string, volume: string, unit: string, price: string) => string;
  budgetOtherFuelsHeader: string;
  cardsHeader: string;
  noLinkedCards: string;
  defaultCardTag: string;
  personalCardLine: (tier: string, balance: string, bonus: string, rate: number) => string;
  personalCardMissing: string;
  vehicleHeader: string;
  vehicleModelLabel: string;
  vehiclePlateLabel: string;
  vehicleFuelLabel: string;
  vehicleExtraLabel: string;
  noProfileInfo: string;
  safetyHeader: string;
  safetyMethaneTitle: string;
  safetyLiquidTitle: string;
  safetyExtraTip: string;
}

const ENGINE_COPY: Record<AppLanguage, EngineCopy> = {
  ru: {
    periodToday: 'сегодня',
    periodWeek: 'последние 7 дней',
    periodMonth: 'последние 30 дней',
    spendingHeader: (p) => `Финансовая аналитика за ${p}:`,
    spendingEmpty: (p) => `За ${p} подтверждённых заправок пока нет (0 сум).`,
    spendingTotalLine: (amount, count) => `Итого: ${amount} (${count} запр.)`,
    spendingVolumesLine: (m3, liters) => `Объём: ${m3} м³ газа и ${liters} л жидкого топлива`,
    spendingBreakdownHeader: 'Разбивка по видам топлива:',
    noOrdersYet: 'История заправок пока пуста — оформите первую заправку на вкладке «Заправка».',
    lastRefuelHeader: 'Последняя заправка:',
    lastRefuelDate: 'Дата',
    lastRefuelStation: 'Станция',
    lastRefuelFuel: 'Топливо',
    lastRefuelVolume: 'Объём',
    lastRefuelTariff: 'Тариф',
    lastRefuelTotal: 'Итого чек',
    lastRefuelReceipt: 'Чек',
    cheapestHeader: (f) => `Выгодная станция рядом (${f}):`,
    cheapestGpsBlockedNote: 'GPS не активен — показаны лучшие живые тарифы по сети.',
    cheapestCityBasisNote: (c) => `Расчёт от выбранного города: ${c}.`,
    cheapestLiveGpsNote: 'Расчёт по вашим live-координатам GPS.',
    cheapestPickLabel: 'Лучшая цена/близость',
    closestAlternativeLabel: 'Самая близкая',
    freeBaysWord: 'свободных колонок',
    showOnMapBtn: 'Показать на карте',
    buildRouteBtn: 'Построить маршрут',
    openHistoryBtn: 'Открыть историю',
    openCardsBtn: 'Карты и кошелёк',
    budgetHeader: (amt, st) => `На ${amt} по живому тарифу (${st}):`,
    budgetResultLine: (fuel, vol, unit, price) => `• ${fuel}: ${vol} ${unit} (по ${price}/${unit})`,
    budgetOtherFuelsHeader: 'По другим видам топлива на этой станции:',
    cardsHeader: 'Привязанные карты и топливный кошелёк:',
    noLinkedCards: 'Банковские карты пока не привязаны.',
    defaultCardTag: 'основная',
    personalCardLine: (tier, bal, bonus, rate) =>
      `Карта Veltrix (${tier}): баланс ${bal}, бонусы ${bonus}, кэшбэк ${rate}%`,
    personalCardMissing: 'Топливная карта Veltrix ещё не выпущена — можно оформить во вкладке «Карты».',
    vehicleHeader: 'Профиль автомобиля:',
    vehicleModelLabel: 'Автомобиль',
    vehiclePlateLabel: 'Госномер',
    vehicleFuelLabel: 'Предпочитаемое топливо',
    vehicleExtraLabel: 'Дополнительные авто в гараже',
    noProfileInfo: 'Данные автомобиля пока не заполнены.',
    safetyHeader: 'Правила безопасности Veltrix на станциях:',
    safetyMethaneTitle: 'Метан (АГНКС / АГТКШ)',
    safetyLiquidTitle: 'Пропан (LPG) и Бензин (АИ-92 / АИ-95)',
    safetyExtraTip: 'Глушите двигатель перед заправкой, не пользуйтесь открытым огнём и следуйте указаниям оператора колонки.',
  },
  uz: {
    periodToday: 'bugun',
    periodWeek: 'so‘nggi 7 kun',
    periodMonth: 'so‘nggi 30 kun',
    spendingHeader: (p) => `${p} uchun moliyaviy tahlil:`,
    spendingEmpty: (p) => `${p} davrida tasdiqlangan zapravkalar hali yo‘q (0 so‘m).`,
    spendingTotalLine: (amount, count) => `Jami: ${amount} (${count} ta zapravka)`,
    spendingVolumesLine: (m3, liters) => `Hajm: ${m3} m³ gaz va ${liters} l suyuq yoqilg‘i`,
    spendingBreakdownHeader: 'Yoqilg‘i turlari bo‘yicha:',
    noOrdersYet: 'Zapravka tarixi hali bo‘sh — birinchi zapravkani «Zapravka» bo‘limida amalga oshiring.',
    lastRefuelHeader: 'Oxirgi zapravka:',
    lastRefuelDate: 'Sana',
    lastRefuelStation: 'Bekat',
    lastRefuelFuel: 'Yoqilg‘i',
    lastRefuelVolume: 'Hajm',
    lastRefuelTariff: 'Tarif',
    lastRefuelTotal: 'Jami chek',
    lastRefuelReceipt: 'Chek',
    cheapestHeader: (f) => `Yaqindagi eng arzon bekat (${f}):`,
    cheapestGpsBlockedNote: 'GPS faol emas — tarmoq bo‘yicha eng yaxshi jonli tariflar ko‘rsatildi.',
    cheapestCityBasisNote: (c) => `Tanlangan shahardan hisob: ${c}.`,
    cheapestLiveGpsNote: 'Jonli GPS koordinatalaringiz bo‘yicha hisob.',
    cheapestPickLabel: 'Narx va masofa bo‘yicha eng yaxshi',
    closestAlternativeLabel: 'Eng yaqin bekat',
    freeBaysWord: 'bo‘sh kalonka',
    showOnMapBtn: 'Xaritada ko‘rsatish',
    buildRouteBtn: 'Marshrut tuzish',
    openHistoryBtn: 'Tarixni ochish',
    openCardsBtn: 'Kartalar va hamyon',
    budgetHeader: (amt, st) => `${amt} ga jonli tarif bo‘yicha (${st}):`,
    budgetResultLine: (fuel, vol, unit, price) => `• ${fuel}: ${vol} ${unit} (${price}/${unit} dan)`,
    budgetOtherFuelsHeader: 'Ushbu bekatdagi boshqa yoqilg‘i turlari:',
    cardsHeader: 'Ulangan kartalar va yoqilg‘i hamyoni:',
    noLinkedCards: 'Bank kartalari hali ulanmagan.',
    defaultCardTag: 'asosiy',
    personalCardLine: (tier, bal, bonus, rate) =>
      `Veltrix karta (${tier}): balans ${bal}, bonus ${bonus}, keshbek ${rate}%`,
    personalCardMissing: 'Veltrix yoqilg‘i kartasi hali chiqarilmagan — «Kartalar» bo‘limida ochish mumkin.',
    vehicleHeader: 'Avtomobil profili:',
    vehicleModelLabel: 'Avtomobil',
    vehiclePlateLabel: 'Davlat raqami',
    vehicleFuelLabel: 'Asosiy yoqilg‘i turi',
    vehicleExtraLabel: 'Garajdagi qo‘shimcha mashinalar',
    noProfileInfo: 'Avtomobil ma’lumotlari hali kiritilmagan.',
    safetyHeader: 'Veltrix bekatlarida xavfsizlik qoidalari:',
    safetyMethaneTitle: 'Metan (AGTKSh / AGNKS)',
    safetyLiquidTitle: 'Propan (LPG) va Benzin (AI-92 / AI-95)',
    safetyExtraTip: 'Zapravkadan oldin dvigatelni o‘chiring, ochiq olovdan foydalanmang va operator ko‘rsatmalariga amal qiling.',
  },
  en: {
    periodToday: 'today',
    periodWeek: 'the last 7 days',
    periodMonth: 'the last 30 days',
    spendingHeader: (p) => `Fuel spending analytics for ${p}:`,
    spendingEmpty: (p) => `No confirmed refuels recorded for ${p} (0 UZS).`,
    spendingTotalLine: (amount, count) => `Total: ${amount} (${count} sessions)`,
    spendingVolumesLine: (m3, liters) => `Volume: ${m3} m³ CNG and ${liters} L liquid fuel`,
    spendingBreakdownHeader: 'Breakdown by fuel type:',
    noOrdersYet: 'Your refuel history is empty — complete your first session in the Fuel tab.',
    lastRefuelHeader: 'Last refuel session:',
    lastRefuelDate: 'Date',
    lastRefuelStation: 'Station',
    lastRefuelFuel: 'Fuel',
    lastRefuelVolume: 'Volume',
    lastRefuelTariff: 'Tariff',
    lastRefuelTotal: 'Receipt total',
    lastRefuelReceipt: 'Receipt',
    cheapestHeader: (f) => `Best value station nearby (${f}):`,
    cheapestGpsBlockedNote: 'GPS is inactive — showing best live tariffs across stations.',
    cheapestCityBasisNote: (c) => `Calculated from selected city: ${c}.`,
    cheapestLiveGpsNote: 'Calculated from your live GPS coordinates.',
    cheapestPickLabel: 'Best price & distance',
    closestAlternativeLabel: 'Closest station',
    freeBaysWord: 'free bays',
    showOnMapBtn: 'Show on map',
    buildRouteBtn: 'Build route',
    openHistoryBtn: 'Open history',
    openCardsBtn: 'Cards & wallet',
    budgetHeader: (amt, st) => `For ${amt} at live tariff (${st}):`,
    budgetResultLine: (fuel, vol, unit, price) => `• ${fuel}: ${vol} ${unit} (at ${price}/${unit})`,
    budgetOtherFuelsHeader: 'Other fuels at this station:',
    cardsHeader: 'Linked cards & fuel wallet:',
    noLinkedCards: 'No bank cards linked yet.',
    defaultCardTag: 'default',
    personalCardLine: (tier, bal, bonus, rate) =>
      `Veltrix Card (${tier}): balance ${bal}, bonus ${bonus}, cashback ${rate}%`,
    personalCardMissing: 'Veltrix Fuel Card is not issued yet — issue it in the Cards tab.',
    vehicleHeader: 'Vehicle profile:',
    vehicleModelLabel: 'Vehicle',
    vehiclePlateLabel: 'Plate number',
    vehicleFuelLabel: 'Preferred fuel',
    vehicleExtraLabel: 'Additional garage vehicles',
    noProfileInfo: 'Vehicle profile details are not filled yet.',
    safetyHeader: 'Veltrix station safety rules:',
    safetyMethaneTitle: 'Methane (CNG)',
    safetyLiquidTitle: 'Propane (LPG) & Petrol (AI-92 / AI-95)',
    safetyExtraTip: 'Turn off your engine before fueling, keep away from open flames, and follow bay attendant instructions.',
  },
  kk: {
    periodToday: 'бүгін',
    periodWeek: 'соңғы 7 күн',
    periodMonth: 'соңғы 30 күн',
    spendingHeader: (p) => `${p} бойынша қаржылық талдау:`,
    spendingEmpty: (p) => `${p} ішінде расталған құюлар жоқ (0 сум).`,
    spendingTotalLine: (amount, count) => `Барлығы: ${amount} (${count} құю)`,
    spendingVolumesLine: (m3, liters) => `Көлемі: ${m3} м³ газ және ${liters} л сұйық отын`,
    spendingBreakdownHeader: 'Отын түрлері бойынша:',
    noOrdersYet: 'Құю тарихы бос — алғашқы құюды «Құю» бөлімінде жасаңыз.',
    lastRefuelHeader: 'Соңғы құю:',
    lastRefuelDate: 'Күні',
    lastRefuelStation: 'Бекет',
    lastRefuelFuel: 'Отын',
    lastRefuelVolume: 'Көлем',
    lastRefuelTariff: 'Тариф',
    lastRefuelTotal: 'Чек сомасы',
    lastRefuelReceipt: 'Чек',
    cheapestHeader: (f) => `Маңайдағы тиімді бекет (${f}):`,
    cheapestGpsBlockedNote: 'GPS белсенді емес — желі бойынша ең тиімді тірі тарифтер көрсетілді.',
    cheapestCityBasisNote: (c) => `Таңдалған қала бойынша есеп: ${c}.`,
    cheapestLiveGpsNote: 'Нақты GPS координаттарыңыз бойынша есептелді.',
    cheapestPickLabel: 'Ең тиімді баға/қашықтық',
    closestAlternativeLabel: 'Ең жақын бекет',
    freeBaysWord: 'бос колонка',
    showOnMapBtn: 'Картада көрсету',
    buildRouteBtn: 'Маршрут құру',
    openHistoryBtn: 'Тарихты ашу',
    openCardsBtn: 'Карталар мен әмиян',
    budgetHeader: (amt, st) => `${amt} сомаға тірі тарифпен (${st}):`,
    budgetResultLine: (fuel, vol, unit, price) => `• ${fuel}: ${vol} ${unit} (${price}/${unit})`,
    budgetOtherFuelsHeader: 'Осы бекеттегі басқа отын түрлері:',
    cardsHeader: 'Байланған карталар және отын әмияны:',
    noLinkedCards: 'Банк карталары әлі байланбаған.',
    defaultCardTag: 'негізгі',
    personalCardLine: (tier, bal, bonus, rate) =>
      `Veltrix картасы (${tier}): теңгерім ${bal}, бонус ${bonus}, кэшбэк ${rate}%`,
    personalCardMissing: 'Veltrix отын картасы әлі ашылмаған — «Карталар» бөлімінде рәсімдеуге болады.',
    vehicleHeader: 'Автокөлік профилі:',
    vehicleModelLabel: 'Көлік',
    vehiclePlateLabel: 'Мемлекеттік нөмір',
    vehicleFuelLabel: 'Негізгі отын түрі',
    vehicleExtraLabel: 'Гараждағы қосымша көліктер',
    noProfileInfo: 'Көлік деректері әлі толтырылмаған.',
    safetyHeader: 'Veltrix бекеттеріндегі қауіпсіздік ережелері:',
    safetyMethaneTitle: 'Метан (АГНКС / АГТКШ)',
    safetyLiquidTitle: 'Пропан (LPG) және Бензин (АИ-92 / АИ-95)',
    safetyExtraTip: 'Құю алдында қозғалтқышты өшіріңіз, ашық отты қолданбаңыз және оператор нұсқауларын орындаңыз.',
  },
  tr: {
    periodToday: 'bugün',
    periodWeek: 'son 7 gün',
    periodMonth: 'son 30 gün',
    spendingHeader: (p) => `${p} yakıt harcama analizi:`,
    spendingEmpty: (p) => `${p} içinde onaylı dolum bulunmuyor (0 som).`,
    spendingTotalLine: (amount, count) => `Toplam: ${amount} (${count} dolum)`,
    spendingVolumesLine: (m3, liters) => `Hacim: ${m3} m³ gaz ve ${liters} L sıvı yakıt`,
    spendingBreakdownHeader: 'Yakıt türüne göre dağılım:',
    noOrdersYet: 'Dolum geçmişiniz boş — ilk dolumu «Dolum» sekmesinden başlatabilirsiniz.',
    lastRefuelHeader: 'Son dolum işlemi:',
    lastRefuelDate: 'Tarih',
    lastRefuelStation: 'İstasyon',
    lastRefuelFuel: 'Yakıt',
    lastRefuelVolume: 'Hacim',
    lastRefuelTariff: 'Tarife',
    lastRefuelTotal: 'Fiş tutarı',
    lastRefuelReceipt: 'Fiş',
    cheapestHeader: (f) => `Yakındaki en uygun istasyon (${f}):`,
    cheapestGpsBlockedNote: 'GPS aktif değil — ağdaki en düşük canlı tarifeler gösteriliyor.',
    cheapestCityBasisNote: (c) => `Seçili şehre göre hesaplandı: ${c}.`,
    cheapestLiveGpsNote: 'Canlı GPS konumunuza göre hesaplandı.',
    cheapestPickLabel: 'En iyi fiyat/mesafe',
    closestAlternativeLabel: 'En yakın istasyon',
    freeBaysWord: 'boş pompa',
    showOnMapBtn: 'Haritada göster',
    buildRouteBtn: 'Rota oluştur',
    openHistoryBtn: 'Geçmişi aç',
    openCardsBtn: 'Kartlar ve cüzdan',
    budgetHeader: (amt, st) => `Canlı tarife ile ${amt} tutarına (${st}):`,
    budgetResultLine: (fuel, vol, unit, price) => `• ${fuel}: ${vol} ${unit} (${price}/${unit})`,
    budgetOtherFuelsHeader: 'Bu istasyondaki diğer yakıtlar:',
    cardsHeader: 'Bağlı kartlar ve yakıt cüzdanı:',
    noLinkedCards: 'Henüz bağlı banka kartı yok.',
    defaultCardTag: 'varsayılan',
    personalCardLine: (tier, bal, bonus, rate) =>
      `Veltrix Kart (${tier}): bakiye ${bal}, bonus ${bonus}, nakit iade %${rate}`,
    personalCardMissing: 'Veltrix Yakıt Kartı henüz çıkarılmadı — «Kartlar» sekmesinden açabilirsiniz.',
    vehicleHeader: 'Araç profili:',
    vehicleModelLabel: 'Araç',
    vehiclePlateLabel: 'Plaka',
    vehicleFuelLabel: 'Tercih edilen yakıt',
    vehicleExtraLabel: 'Garajdaki diğer araçlar',
    noProfileInfo: 'Araç bilgileri henüz doldurulmadı.',
    safetyHeader: 'Veltrix istasyon güvenlik kuralları:',
    safetyMethaneTitle: 'Metan (CNG)',
    safetyLiquidTitle: 'Propan (LPG) ve Benzin (AI-92 / AI-95)',
    safetyExtraTip: 'Dolum öncesi motoru durdurun, açık ateş kullanmayın ve pompa görevlisinin yönlendirmelerine uyun.',
  },
};

function fuelDisplayName(fuel: FuelCode, lang: AppLanguage): string {
  const b = TRANSLATIONS[lang];
  if (fuel === 'metan') return b.fuelMetan;
  if (fuel === 'propan') return b.fuelPropan;
  if (fuel === 'ai80') return b.fuelAi80;
  if (fuel === 'ai92') return b.fuelAi92;
  if (fuel === 'dt') return b.fuelDt;
  return b.fuelAi95;
}

function fuelUnitLabel(fuel: FuelCode, lang: AppLanguage): string {
  const b = TRANSLATIONS[lang];
  return fuel === 'metan' ? b.unitM3 : b.unitLiter;
}

function detectFuelMention(normalized: string): FuelCode | null {
  if (/метан|metan|cng|газ\b|gaz\b/i.test(normalized)) return 'metan';
  if (/пропан|propan|lpg/i.test(normalized)) return 'propan';
  if (/дизел|дт\b|diesel|dizel|солярк/i.test(normalized)) return 'dt';
  if (/80|аи-80|ai-80|ai80/i.test(normalized)) return 'ai80';
  if (/95|аи-95|ai-95|ai95/i.test(normalized)) return 'ai95';
  if (/92|аи-92|ai-92|ai92|бензин|benzin|petrol/i.test(normalized)) return 'ai92';
  return null;
}

function parseBudgetAmountUzs(query: string): number | null {
  const compact = query
    .replace(/(\d)[\s\u00A0.,'_](\d{3})/g, '$1$2')
    .replace(/(\d)[\s\u00A0.,'_](\d{3})/g, '$1$2');
  const kMatch = compact.match(/(\d+(?:[.,]\d+)?)\s*(тыс|ming|k|к)\b/i);
  if (kMatch) {
    const val = Number(kMatch[1].replace(',', '.')) * 1000;
    if (Number.isFinite(val) && val >= 1000) return Math.round(val);
  }
  const numMatches = compact.match(/\d{4,9}/g);
  if (numMatches && numMatches.length > 0) {
    for (const raw of numMatches) {
      if (raw === '80' || raw === '92' || raw === '95') continue;
      const val = Number(raw);
      if (Number.isFinite(val) && val >= 1000) return val;
    }
  }
  return null;
}

function formatDateTimeShort(iso: string, lang: AppLanguage): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const locale =
    lang === 'uz'
      ? 'uz-UZ'
      : lang === 'en'
        ? 'en-US'
        : lang === 'kk'
          ? 'kk-KZ'
          : lang === 'tr'
            ? 'tr-TR'
            : 'ru-RU';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function combineUniqueOrders(
  orders: FuelOrder[],
  activeOrder?: FuelOrder | null,
): FuelOrder[] {
  const map = new Map<string, FuelOrder>();
  if (activeOrder) {
    map.set(activeOrder.id, activeOrder);
  }
  for (const o of orders) {
    if (!map.has(o.id)) {
      map.set(o.id, o);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const ta = Date.parse(a.completedAt || a.createdAt) || 0;
    const tb = Date.parse(b.completedAt || b.createdAt) || 0;
    return tb - ta;
  });
}

function resolveEffectiveOrigin(
  driverLocation: LatLngPoint | null,
  selectedCity: StationCityFilter,
  locationMode?: LocationSourceMode,
): { point: LatLngPoint | null; source: 'gps' | 'custom' | 'city' | 'none' } {
  if (driverLocation) {
    if (driverLocation.isLive) {
      return { point: driverLocation, source: 'gps' };
    }
    if (locationMode === 'custom') {
      return { point: driverLocation, source: 'custom' };
    }
    return { point: driverLocation, source: 'city' };
  }
  if (selectedCity !== 'all') {
    const c = UZBEKISTAN_CITY_CENTERS[selectedCity];
    return {
      point: { lat: c.lat, lng: c.lng, label: selectedCity, isLive: false },
      source: 'city',
    };
  }
  return { point: null, source: 'none' };
}

export function evaluateLocalAssistantQuery(
  input: LocalAssistantInput,
): LocalAssistantResult | null {
  const raw = input.query.trim();
  if (!raw) return null;
  const q = raw.toLowerCase();

  // Never intercept music composition/playback or theme/language control commands
  if (
    /мелод|музык|трек|песн|компози|сочини|бит|melody|music|song|track|compose|kuy|musiqa|әуен|müzik|beste|т[её]мн|светл.*тем|dark mode|light mode|переключи язык|switch language/i.test(
      q,
    )
  ) {
    return null;
  }

  const copy = ENGINE_COPY[input.lang];
  const bundle = TRANSLATIONS[input.lang];
  const nowMs = input.nowMs ?? Date.now();
  const allOrders = combineUniqueOrders(input.orders, input.activeOrder);

  // 0. Live GPS & active origin status query
  if (
    /где\s+я|мо[яи]\s*(?:позиц|геопоз|координат)|статус\s*(?:gps|геолок)|точность\s*gps|men\s+qayer|mening\s+(?:joylashuv|koordinat)|gps\s+holat|where\s+am\s+i|my\s+(?:location|coordinates)|gps\s+status|мен\s+қайда|қайдамын|координат|neredeyim|konumum|gps\s+durum/i.test(
      q,
    )
  ) {
    const { point, source } = resolveEffectiveOrigin(
      input.driverLocation,
      input.selectedCity,
      input.locationMode,
    );
    const errCode =
      input.gpsErrorCode ||
      (input.geoPermission === 'denied'
        ? 'PERMISSION_DENIED'
        : input.geoPermission === 'unsupported'
          ? 'UNSUPPORTED'
          : null);
    const errReason =
      errCode === 'PERMISSION_DENIED'
        ? bundle.gpsErrorPermissionDenied
        : errCode === 'POSITION_UNAVAILABLE'
          ? bundle.gpsErrorPositionUnavailable
          : errCode === 'TIMEOUT'
            ? bundle.gpsErrorTimeout
            : errCode === 'UNSUPPORTED'
              ? bundle.gpsErrorUnsupported
              : null;

    const lines: string[] = [];
    if (source === 'gps' && point) {
      lines.push(
        `${bundle.gpsSourceLiveLabel}: ${formatCoordinates(point.lat, point.lng)}`,
        ...(typeof point.accuracy === 'number'
          ? [`• ${bundle.routeDistanceLabel}: ±${point.accuracy} ${bundle.meterUnit}`]
          : []),
        ...(point.updatedAt
          ? [`• ${bundle.gpsUpdatedAtTimeLabel}: ${formatExactClockTime(point.updatedAt, input.lang)}`]
          : []),
      );
    } else if (source === 'custom' && point) {
      lines.push(
        `${bundle.gpsSourceMapPointLabel}: ${formatCoordinates(point.lat, point.lng)}`,
        ...(errReason ? [`• GPS: ${errReason}`] : []),
      );
    } else if (source === 'city' && point) {
      const cityLabel =
        input.selectedCity !== 'all'
          ? translateCityName(input.selectedCity, input.lang)
          : point.label
            ? translateCityName(point.label, input.lang)
            : '';
      lines.push(
        `${bundle.gpsSourceCityLabel}: ${cityLabel} (${formatCoordinates(point.lat, point.lng)})`,
        ...(errReason ? [`• GPS: ${errReason}`] : []),
      );
    } else {
      lines.push(
        bundle.gpsStatusNoCoords,
        ...(errReason ? [`• GPS: ${errReason}`] : []),
        `• ${bundle.gpsUnavailableNoFakeStatus}`,
      );
    }

    return {
      intent: 'gps_status',
      reply: lines.join('\n'),
      actions: [
        {
          type: 'navigate',
          view: 'stations',
          autoNavigate: false,
          label: bundle.navStations,
        },
      ],
    };
  }

  // 1. Methane & station safety rules
  if (
    /безопасност|правил|регламент|выйти из|салон[еа]?|агткш|агнкс|xavfsiz|qoida|safety|rule|қауіпсіз|ереже|güvenlik|kural/i.test(
      q,
    )
  ) {
    return {
      intent: 'safety_rules',
      reply: [
        copy.safetyHeader,
        '',
        `• ${copy.safetyMethaneTitle}: ${bundle.safetyMetanRule}`,
        `• ${copy.safetyLiquidTitle}: ${bundle.heroSafetyCabinBadge}`,
        '',
        copy.safetyExtraTip,
      ].join('\n'),
      actions: [
        {
          type: 'navigate',
          view: 'fuel',
          autoNavigate: false,
          label: bundle.navFuel,
        },
      ],
    };
  }

  // 2. Last refuel session
  if (
    /последн.*заправ|прошл.*заправ|последн.*чек|недавн.*заправ|oxirgi.*zaprav|so['‘’]nggi.*zaprav|oxirgi.*chek|last refuel|recent refuel|latest refuel|соңғы.*құю|соңғы.*чек|son dolum|son yakıt/i.test(
      q,
    )
  ) {
    const last = allOrders[0];
    if (!last) {
      return {
        intent: 'last_refuel',
        reply: `${copy.lastRefuelHeader}\n${copy.noOrdersYet}`,
        actions: [
          {
            type: 'navigate',
            view: 'fuel',
            autoNavigate: false,
            label: bundle.navFuel,
          },
        ],
      };
    }

    const vol = last.dispensedVolume > 0 ? last.dispensedVolume : last.targetVolume;
    const unit = fuelUnitLabel(last.fuelCode, input.lang);
    const stName = translateStationName(last.stationId, input.lang, last.stationName);
    const lines = [
      copy.lastRefuelHeader,
      `• ${copy.lastRefuelDate}: ${formatDateTimeShort(last.completedAt || last.createdAt, input.lang)}`,
      `• ${copy.lastRefuelStation}: ${stName}`,
      `• ${copy.lastRefuelFuel}: ${fuelDisplayName(last.fuelCode, input.lang)}`,
      `• ${copy.lastRefuelVolume}: ${vol.toFixed(2)} ${unit}`,
      `• ${copy.lastRefuelTariff}: ${formatLocalizedCurrency(last.pricePerUnit, input.lang)}/${unit}`,
      `• ${copy.lastRefuelTotal}: ${formatLocalizedCurrency(last.amountUzs, input.lang)}`,
      `• ${copy.lastRefuelReceipt}: ${last.receiptCode}`,
    ];
    const matchedStation = input.stations.find((s) => s.id === last.stationId);
    const actions: AssistantAction[] = [];
    if (matchedStation) {
      actions.push({
        type: 'select_station',
        stationId: matchedStation.id,
        stationName: stName,
        fuelCode: last.fuelCode,
        navigateTo: 'stations',
        actionKind: 'map',
        label: copy.showOnMapBtn,
        lat: matchedStation.lat,
        lng: matchedStation.lng,
      });
    }
    actions.push({
      type: 'navigate',
      view: 'history',
      autoNavigate: false,
      label: copy.openHistoryBtn,
    });
    return {
      intent: 'last_refuel',
      reply: lines.join('\n'),
      actions,
    };
  }

  // 3. Volume for budget calculation ("Сколько литров/м3 на 100 000 сумов?")
  const mentionedBudget = parseBudgetAmountUzs(raw);
  if (
    /сколько.*(?:литр|м³|м3|куб)|на\s*\d+[\s\d]*(?:сум|so['‘’]?m|uzs|сом)|qancha.*(?:litr|m3|m³)|how many.*(?:liter|litre|m3|m³|cubic)|неше.*(?:литр|м3|м³)|kaç.*(?:litre|m3|m³)/i.test(
      q,
    ) ||
    (mentionedBudget !== null &&
      /сумм?|so['‘’]?m|uzs|сом|som|литр|м³|м3|куб|заправ|refuel|yoqil|құю|dolum/i.test(
        q,
      ))
  ) {
    const budget = mentionedBudget ?? 100_000;
    const targetFuel =
      detectFuelMention(q) || input.user?.preferredFuel || 'metan';
    const { point } = resolveEffectiveOrigin(
      input.driverLocation,
      input.selectedCity,
      input.locationMode,
    );
    const cityScoped = filterStationsByCity(input.stations, input.selectedCity);
    const pool = (cityScoped.length > 0 ? cityScoped : input.stations).filter(
      (s) => s.operationalStatus !== 'maintenance',
    );
    const activePool = pool.length > 0 ? pool : input.stations;

    const sorted = [...activePool].sort((a, b) => {
      const aHas =
        typeof a.prices[targetFuel] === 'number' &&
        isFuelEnabledOnStation(a, targetFuel);
      const bHas =
        typeof b.prices[targetFuel] === 'number' &&
        isFuelEnabledOnStation(b, targetFuel);
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (
        point &&
        typeof a.lat === 'number' &&
        typeof a.lng === 'number' &&
        typeof b.lat === 'number' &&
        typeof b.lng === 'number'
      ) {
        return (
          haversineDistanceKm(point, { lat: a.lat, lng: a.lng }) -
          haversineDistanceKm(point, { lat: b.lat, lng: b.lng })
        );
      }
      return (a.prices[targetFuel] ?? 999999) - (b.prices[targetFuel] ?? 999999);
    });

    const refStation =
      sorted.find((s) => s.id === input.selectedStationId) ||
      sorted[0] ||
      input.stations[0];
    const stationTitle = translateStationName(
      refStation.id,
      input.lang,
      refStation.name,
    );
    const lines = [
      copy.budgetHeader(formatLocalizedCurrency(budget, input.lang), stationTitle),
    ];

    const primaryPrice = refStation.prices[targetFuel];
    if (typeof primaryPrice === 'number' && primaryPrice > 0) {
      const vol = budget / primaryPrice;
      const unit = fuelUnitLabel(targetFuel, input.lang);
      lines.push(
        copy.budgetResultLine(
          fuelDisplayName(targetFuel, input.lang),
          vol.toFixed(2),
          unit,
          formatLocalizedCurrency(primaryPrice, input.lang),
        ),
      );
    }

    const otherFuels = ALL_FUEL_CODES.filter(
      (c) =>
        c !== targetFuel &&
        typeof refStation.prices[c] === 'number' &&
        (refStation.prices[c] ?? 0) > 0 &&
        isFuelEnabledOnStation(refStation, c),
    );
    if (otherFuels.length > 0) {
      lines.push('', copy.budgetOtherFuelsHeader);
      for (const code of otherFuels) {
        const p = refStation.prices[code] as number;
        const unit = fuelUnitLabel(code, input.lang);
        lines.push(
          copy.budgetResultLine(
            fuelDisplayName(code, input.lang),
            (budget / p).toFixed(2),
            unit,
            formatLocalizedCurrency(p, input.lang),
          ),
        );
      }
    }

    return {
      intent: 'volume_for_budget',
      reply: lines.join('\n'),
      actions: [
        {
          type: 'select_station',
          stationId: refStation.id,
          stationName: stationTitle,
          fuelCode: targetFuel,
          navigateTo: 'stations',
          actionKind: 'map',
          label: copy.showOnMapBtn,
          lat: refStation.lat,
          lng: refStation.lng,
        },
        {
          type: 'select_station',
          stationId: refStation.id,
          stationName: stationTitle,
          fuelCode: targetFuel,
          navigateTo: 'fuel',
          actionKind: 'route',
          label: copy.buildRouteBtn,
          lat: refStation.lat,
          lng: refStation.lng,
        },
      ],
    };
  }

  // 4. Period financial analytics (day / week / month)
  if (
    /потрат|расход|трат|статистик|сколько.*заправ|за день|за сегодня|за неделю|за месяц|sarfla|xarajat|statistika|bugun.*qancha|oylik|haftalik|how much.*spent|spent|spending|expense|statistics|stats|жұмса|шығын|harcad|harcama|istatistik/i.test(
      q,
    )
  ) {
    let period: PeriodKey = 'month';
    if (/сегодн|за день|сутки|bugun|today|бүгін|bugün/i.test(q)) {
      period = 'today';
    } else if (/недел|7\s*дн|hafta|week|апта/i.test(q)) {
      period = 'week';
    } else if (/месяц|30\s*дн|oy|month|ай|ay/i.test(q)) {
      period = 'month';
    }

    const periodLabel =
      period === 'today'
        ? copy.periodToday
        : period === 'week'
          ? copy.periodWeek
          : copy.periodMonth;

    const nowDate = new Date(nowMs);
    const startOfTodayMs = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate(),
    ).getTime();
    const minTs =
      period === 'today'
        ? startOfTodayMs
        : period === 'week'
          ? nowMs - 7 * 24 * 60 * 60 * 1000
          : nowMs - 30 * 24 * 60 * 60 * 1000;

    const matching = allOrders.filter((o) => {
      const ts = Date.parse(o.completedAt || o.createdAt);
      return Number.isFinite(ts) && ts >= minTs && ts <= nowMs + 60_000;
    });

    if (matching.length === 0) {
      return {
        intent: 'spending_period',
        reply: `${copy.spendingHeader(periodLabel)}\n${copy.spendingEmpty(periodLabel)}`,
        actions: [
          {
            type: 'navigate',
            view: 'history',
            autoNavigate: false,
            label: copy.openHistoryBtn,
          },
        ],
      };
    }

    let totalUzs = 0;
    let totalM3 = 0;
    let totalLiters = 0;
    const byFuel: Record<FuelCode, { amountUzs: number; volume: number; count: number }> = {
      metan: { amountUzs: 0, volume: 0, count: 0 },
      propan: { amountUzs: 0, volume: 0, count: 0 },
      ai80: { amountUzs: 0, volume: 0, count: 0 },
      ai92: { amountUzs: 0, volume: 0, count: 0 },
      ai95: { amountUzs: 0, volume: 0, count: 0 },
      dt: { amountUzs: 0, volume: 0, count: 0 },
    };

    for (const o of matching) {
      const vol = o.dispensedVolume > 0 ? o.dispensedVolume : o.targetVolume;
      totalUzs += o.amountUzs;
      if (o.fuelCode === 'metan') {
        totalM3 += vol;
      } else {
        totalLiters += vol;
      }
      if (byFuel[o.fuelCode]) {
        byFuel[o.fuelCode].amountUzs += o.amountUzs;
        byFuel[o.fuelCode].volume += vol;
        byFuel[o.fuelCode].count += 1;
      }
    }

    const lines = [
      copy.spendingHeader(periodLabel),
      copy.spendingTotalLine(
        formatLocalizedCurrency(totalUzs, input.lang),
        matching.length,
      ),
      copy.spendingVolumesLine(totalM3.toFixed(1), totalLiters.toFixed(1)),
      '',
      copy.spendingBreakdownHeader,
    ];

    ALL_FUEL_CODES.forEach((code) => {
      const entry = byFuel[code];
      if (entry.count > 0) {
        const unit = fuelUnitLabel(code, input.lang);
        lines.push(
          `• ${fuelDisplayName(code, input.lang)}: ${formatLocalizedCurrency(entry.amountUzs, input.lang)} · ${entry.volume.toFixed(1)} ${unit} (${entry.count})`,
        );
      }
    });

    return {
      intent: 'spending_period',
      reply: lines.join('\n'),
      actions: [
        {
          type: 'navigate',
          view: 'history',
          autoNavigate: false,
          label: copy.openHistoryBtn,
        },
      ],
    };
  }

  // 5. Cheapest & nearest station nearby
  if (
    /дешев|выгодн|где.*заправ|ближайш|рядом.*заправ|рядом.*агнкс|рядом.*азс|arzon|eng yaqin|qayerda.*zaprav|cheap|nearest|closest|where.*refuel|арзан|жақын|ucuz|en yakın/i.test(
      q,
    )
  ) {
    const targetFuel =
      detectFuelMention(q) || input.user?.preferredFuel || 'metan';
    const { point, source } = resolveEffectiveOrigin(
      input.driverLocation,
      input.selectedCity,
      input.locationMode,
    );
    const scoped = filterStationsByCity(input.stations, input.selectedCity);
    const basePool = scoped.length > 0 ? scoped : input.stations;
    const candidates = basePool.filter(
      (s) =>
        s.operationalStatus !== 'maintenance' &&
        typeof s.prices[targetFuel] === 'number' &&
        isFuelEnabledOnStation(s, targetFuel),
    );
    const effectiveList = candidates.length > 0 ? candidates : basePool;

    const withStats = effectiveList.map((st) => {
      const distKm =
        point && typeof st.lat === 'number' && typeof st.lng === 'number'
          ? haversineDistanceKm(point, { lat: st.lat, lng: st.lng })
          : null;
      const price = st.prices[targetFuel] ?? Number.POSITIVE_INFINITY;
      const freeBays = st.bays.filter(
        (b) => b.available && b.supportedFuels.includes(targetFuel),
      ).length;
      return { st, distKm, price, freeBays };
    });

    // Value score: combine normalized price & distance so we suggest an actually nearby cheap station
    const minPrice = Math.min(...withStats.map((x) => x.price));
    const bestValue = [...withStats].sort((a, b) => {
      const aPenalty =
        (a.price - minPrice) / 100 + (a.distKm !== null ? a.distKm * 0.45 : 0);
      const bPenalty =
        (b.price - minPrice) / 100 + (b.distKm !== null ? b.distKm * 0.45 : 0);
      if (Math.abs(aPenalty - bPenalty) > 0.01) return aPenalty - bPenalty;
      return a.price - b.price;
    })[0];

    const closest = point
      ? [...withStats].sort(
          (a, b) => (a.distKm ?? 9999) - (b.distKm ?? 9999),
        )[0]
      : null;

    if (!bestValue) {
      return null;
    }

    const bestName = translateStationName(
      bestValue.st.id,
      input.lang,
      bestValue.st.name,
    );
    const bestAddr = translateStationAddress(
      bestValue.st.id,
      input.lang,
      bestValue.st.address,
    );
    const unit = fuelUnitLabel(targetFuel, input.lang);
    const originNote =
      source === 'gps' && point
        ? `${copy.cheapestLiveGpsNote} (${formatCoordinates(point.lat, point.lng)}${typeof point.accuracy === 'number' ? ` · ±${point.accuracy} ${bundle.meterUnit}` : ''})`
        : source === 'custom' && point
          ? `${bundle.gpsSourceMapPointLabel}: ${formatCoordinates(point.lat, point.lng)}`
          : source === 'city'
            ? copy.cheapestCityBasisNote(
                translateCityName(
                  input.selectedCity !== 'all'
                    ? input.selectedCity
                    : bestValue.st.city,
                  input.lang,
                ),
              )
            : copy.cheapestGpsBlockedNote;

    const lines = [
      copy.cheapestHeader(fuelDisplayName(targetFuel, input.lang)),
      originNote,
      '',
      `• ${copy.cheapestPickLabel}: ${bestName}`,
      `  ${formatLocalizedCurrency(bestValue.price, input.lang)}/${unit}${
        bestValue.distKm !== null
          ? ` · ${formatDistanceShort(bestValue.distKm, input.lang)}`
          : ''
      } · ${bestValue.freeBays} ${copy.freeBaysWord}`,
      `  ${bestAddr}`,
    ];

    if (closest && closest.st.id !== bestValue.st.id) {
      const closeName = translateStationName(
        closest.st.id,
        input.lang,
        closest.st.name,
      );
      lines.push(
        '',
        `• ${copy.closestAlternativeLabel}: ${closeName} — ${formatLocalizedCurrency(closest.price, input.lang)}/${unit}${
          closest.distKm !== null
            ? ` · ${formatDistanceShort(closest.distKm, input.lang)}`
            : ''
        }`,
      );
    }

    return {
      intent: 'cheapest_nearby',
      reply: lines.join('\n'),
      actions: [
        {
          type: 'select_station',
          stationId: bestValue.st.id,
          stationName: bestName,
          fuelCode: targetFuel,
          navigateTo: 'stations',
          actionKind: 'map',
          label: copy.showOnMapBtn,
          lat: bestValue.st.lat,
          lng: bestValue.st.lng,
        },
        {
          type: 'select_station',
          stationId: bestValue.st.id,
          stationName: bestName,
          fuelCode: targetFuel,
          navigateTo: 'fuel',
          actionKind: 'route',
          label: copy.buildRouteBtn,
          lat: bestValue.st.lat,
          lng: bestValue.st.lng,
        },
      ],
    };
  }

  // 6. Linked cards & Veltrix wallet
  if (
    !/(?:на|по|к)\s*карт[еу]/i.test(q) &&
    /какая\s+карт|привязан.*карт|мо[яи]\s+карт|баланс|кошел|кэшбэк|кешбэк|karta|balans|keshbek|linked card|my card|wallet|balance|картам|теңгерім|kartım|bakiye/i.test(
      q,
    )
  ) {
    const lines = [copy.cardsHeader];
    const cards = input.user?.cards || [];
    if (cards.length > 0) {
      for (const c of cards) {
        lines.push(
          `• ${c.network} ${c.maskedNumber} (${c.expiry})${c.isDefault ? ` — ${copy.defaultCardTag}` : ''}`,
        );
      }
    } else {
      lines.push(`• ${copy.noLinkedCards}`);
    }

    const pc = input.user?.personalCard;
    if (pc) {
      lines.push(
        `• ${copy.personalCardLine(
          pc.tier.toUpperCase(),
          formatLocalizedCurrency(pc.balanceUzs, input.lang),
          formatLocalizedCurrency(pc.bonusUzs, input.lang),
          pc.cashbackRate,
        )}`,
      );
    } else {
      lines.push(`• ${copy.personalCardMissing}`);
    }

    return {
      intent: 'linked_cards',
      reply: lines.join('\n'),
      actions: [
        {
          type: 'navigate',
          view: 'profile',
          autoNavigate: false,
          label: copy.openCardsBtn,
        },
      ],
    };
  }

  // 7. Vehicle profile, plate number, and fuel type
  if (
    /госномер|номер\s*авто|мо[еёй]\s*(авто|машин)|тип\s*топлива|какое\s*топливо|модель\s*(авто|машин)|davlat\s*raqam|mashina|yoqilg['‘’]?i\s*turi|plate\s*number|my\s*car|vehicle|fuel\s*type|көлік|нөмір|plaka|aracım|araç/i.test(
      q,
    )
  ) {
    if (!input.user) {
      return {
        intent: 'vehicle_profile',
        reply: `${copy.vehicleHeader}\n${copy.noProfileInfo}`,
        actions: [],
      };
    }

    const vehicles = getDriverVehicles(input.user);
    const lines = [
      copy.vehicleHeader,
      `• ${copy.vehicleModelLabel}: ${translateCarModel(input.user.carModel, input.lang)}`,
      `• ${copy.vehiclePlateLabel}: ${input.user.plateNumber}`,
      `• ${copy.vehicleFuelLabel}: ${fuelDisplayName(input.user.preferredFuel, input.lang)}`,
    ];
    const extras = vehicles.filter((v) => !v.isDefault);
    if (extras.length > 0) {
      lines.push(
        `• ${copy.vehicleExtraLabel}: ${extras
          .map(
            (v) =>
              `${translateCarModel(v.carModel, input.lang)} (${v.plateNumber}, ${fuelDisplayName(v.preferredFuel, input.lang)})`,
          )
          .join('; ')}`,
      );
    }

    return {
      intent: 'vehicle_profile',
      reply: lines.join('\n'),
      actions: [
        {
          type: 'navigate',
          view: 'profile',
          autoNavigate: false,
          label: copy.openCardsBtn,
        },
      ],
    };
  }

  return null;
}

export function getDirectionsUrlForStation(
  driverLocation: LatLngPoint | null,
  station: { lat?: number; lng?: number },
): string | null {
  if (typeof station.lat !== 'number' || typeof station.lng !== 'number') {
    return null;
  }
  return buildGoogleMapsDirectionsUrl(driverLocation, {
    lat: station.lat,
    lng: station.lng,
  });
}
