"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Radio,
  Zap,
  Activity,
  Clock,
} from "lucide-react";
import { getRokuyo, getLuckyDays, isJapaneseHoliday } from "@/utils/lunar";
import { AstroEngine, getPersonalVoidZodiac } from "@/utils/ephemerisEngine";
import { baziEngine } from "@/utils/baziEngine";
import { useJapanToday } from "@/components/JapanToday";
import { KanshiDayDetails } from "@/components/widgets/KanshiDayDetails";
import { Solar } from "lunar-javascript";
import { getZonedDateTimeFields } from "@/utils/solarTime";
import { parseJapanDateTime, todayInJapan } from "@/utils/japanDate";
import {
  readSettingsSync,
  saveSettings,
  settingNumber,
  settingString,
} from "@/lib/userSettings";

export interface DayData {
  date: Date;
  dayOfMonth: number;
  isCurrentMonth: boolean;
  rokuyo: string;
  luckyDays: {
    isIchiryumanbai: boolean;
    isTensho: boolean;
    labels: string[];
  };
  holiday: {
    isHoliday: boolean;
    name: string;
  };
  lunarPhase: {
    name: string;
    symbol: string;
    desc: string;
  };
  solarLongitude: number;
  sekki: string;
  retrogrades: {
    mercury: boolean;
    venus: boolean;
    mars: boolean;
    jupiter: boolean;
    saturn: boolean;
  };
  score: number;
  personalFortune?: {
    isVoid: boolean;
    isClash: boolean;
    isHarmony: boolean;
    dayZhi: string;
  };
}

// 24 seasonal nodes (24節気) mapping
const SEKKI = [
  "春分 (Shunbun)",
  "清明 (Seimei)",
  "穀雨 (Kokuu)",
  "立夏 (Rikka)",
  "小満 (Shoman)",
  "芒種 (Boshu)",
  "夏至 (Geshi)",
  "小暑 (Shosho)",
  "大暑 (Taisho)",
  "立秋 (Risshu)",
  "処暑 (Shosho)",
  "白露 (Hakuro)",
  "秋分 (Shubun)",
  "寒露 (Kanro)",
  "霜降 (Soko)",
  "立冬 (Ritto)",
  "小雪 (Shosetsu)",
  "大雪 (Taisetsu)",
  "冬至 (Toji)",
  "小寒 (Shokan)",
  "大寒 (Daikan)",
  "立春 (Risshun)",
  "雨水 (Usui)",
  "啓蟄 (Keichitsu)",
];

function getSekki(solarLong: number): string {
  const idx = Math.floor((solarLong + 7.5) / 15) % 24;
  return SEKKI[idx];
}

// Retrograde helper
function isPlanetRetrograde(
  planetGetter: (d: Date) => number,
  date: Date,
): boolean {
  try {
    const today = planetGetter(date);
    const yesterdayDate = new Date(date.getTime() - 24 * 60 * 60 * 1000);
    const yesterday = planetGetter(yesterdayDate);
    let diff = today - yesterday;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    return diff < 0;
  } catch (err) {
    console.error("Retrograde check failed:", err);
    return false;
  }
}

// Lunar phase helper
function getLunarPhase(date: Date) {
  try {
    const sun = AstroEngine.getSolarLongitude(date);
    const moon = AstroEngine.getLunarLongitude(date);
    const diff = (moon - sun + 360) % 360;

    if (diff < 15 || diff >= 345)
      return {
        name: "新月",
        symbol: "🌑",
        desc: "新月: 物事をスタートするのに最適な時期。計画の種まきに吉。",
      };
    if (diff >= 15 && diff < 75)
      return {
        name: "三日月",
        symbol: "🌒",
        desc: "三日月: 計画を育て始めるのに良い時期。ゆっくりと行動へ。",
      };
    if (diff >= 75 && diff < 105)
      return {
        name: "上弦の月",
        symbol: "🌓",
        desc: "上弦の月: 積極的な行動を起こし、課題に向き合うべき時期。",
      };
    if (diff >= 105 && diff < 165)
      return {
        name: "十三夜月",
        symbol: "🌔",
        desc: "十三夜月: 満月に向けた最終調整を行うのに適した時期。",
      };
    if (diff >= 165 && diff < 195)
      return {
        name: "満月",
        symbol: "🌕",
        desc: "満月: 成果の収穫、感謝を示す時期。気が満ちており吉兆。",
      };
    if (diff >= 195 && diff < 255)
      return {
        name: "寝待月",
        symbol: "🌖",
        desc: "寝待月: 内省と不要なものの整理・手放しを始める時期。",
      };
    if (diff >= 255 && diff < 285)
      return {
        name: "下弦の月",
        symbol: "🌗",
        desc: "下弦の月: 断捨離や片付け、過去のリセットに適した整理期。",
      };
    return {
      name: "有明の月",
      symbol: "🌘",
      desc: "有明の月: 心身の回復を最優先し、次のサイクルに備える時期。",
    };
  } catch (err) {
    console.error("Lunar phase computation failed:", err);
    return {
      name: "中高月",
      symbol: "🌓",
      desc: "月相データの算出に一時的な障害があります。",
    };
  }
}

const CLASH_MAP: Record<string, string> = {
  子: "午",
  午: "子",
  丑: "未",
  未: "丑",
  寅: "申",
  申: "寅",
  卯: "酉",
  酉: "卯",
  辰: "戌",
  戌: "辰",
  巳: "亥",
  亥: "巳",
};

const HARMONY_MAP: Record<string, string> = {
  子: "丑",
  丑: "子",
  寅: "亥",
  亥: "寅",
  卯: "戌",
  戌: "卯",
  辰: "酉",
  酉: "辰",
  巳: "申",
  申: "巳",
  午: "未",
  未: "午",
};

const ZHI_ELEMENTS: Record<string, string> = {
  子: "水 (Water)",
  丑: "土 (Earth)",
  寅: "木 (Wood)",
  卯: "木 (Wood)",
  辰: "土 (Earth)",
  巳: "火 (Fire)",
  午: "火 (Fire)",
  未: "土 (Earth)",
  申: "金 (Metal)",
  酉: "金 (Metal)",
  戌: "土 (Earth)",
  亥: "水 (Water)",
};

/**
 * 「暦の日取り」の点数。**誰にでも共通**の要素だけで出す。
 *
 * 見るのは六曜・暦注（天赦日・一粒万倍日）・月相の 3 つ。どれも日その
 * ものの性質で、誰が見ても同じ値になる。
 *
 * 以前はここに 2 種類の別物が混ざっていた。
 *
 *   水星・金星・火星の逆行  最大 −22 点。西洋占星術で、九星気学とは
 *                           別の伝統（運営者に確認して外した）
 *   天中殺・日破・支合      −15 / −10 / +10。生年月日で変わるので、
 *                           そもそも「誰にでも共通」ではない
 *
 * 後者が入ったままだと、同じ日でも人によって点が違うのに「暦の日取り」と
 * 名乗ることになる。個人の要素は点に混ぜず、隣に別枠で出す。
 * 「このページではこの評価、別のページでは違う評価」を潰す作業の一環。
 */
function calculateAlignmentScore(
  rokuyo: string,
  luckyDays: { isIchiryumanbai: boolean; isTensho: boolean },
  lunarPhase: string,
): number {
  let score = 60;

  // Rokuyo adjustments
  if (rokuyo.includes("大安")) score += 15;
  else if (rokuyo.includes("友引")) score += 10;
  else if (rokuyo.includes("先勝") || rokuyo.includes("先負")) score += 2;
  else if (rokuyo.includes("赤口")) score -= 10;
  else if (rokuyo.includes("仏滅")) score -= 15;

  // Lucky days adjustments
  if (luckyDays.isIchiryumanbai) score += 15;
  if (luckyDays.isTensho) score += 25;

  // Lunar adjustments
  if (lunarPhase === "満月" || lunarPhase === "新月") score += 5;

  return Math.max(0, Math.min(100, score));
}

// Actionable advice logic
function getActionableAdvice(day: DayData): string {
  // Personal Fortune overrides
  if (day.personalFortune) {
    if (day.personalFortune.isVoid) {
      return "🌀 [天中殺/VOID] 本日はあなたの天中殺（宿命の空亡）に当たる日です。伝統的に、新しい契約や高額な買い物は避け、内省や身の回りの整理に充てるのが良いとされます。";
    }
    if (day.personalFortune.isClash) {
      return "⚡ [日破/CLASH] 本日はあなたの日支と対沖（日破）する日です。伝統的に、衝突や突発的な障害が生じやすいとされます。大事な交渉や契約は別の日に回すのが無難です。";
    }
    if (day.personalFortune.isHarmony) {
      return "🤝 [支合/HARMONY] 本日はあなたの日支と支合する日です。伝統的に、交渉や契約、協力関係づくりに良いとされます。重要な打ち合わせを入れるならこうした日が候補になります。";
    }
  }

  if (day.score >= 80) {
    return "🪐 [大吉日] 暦の吉が重なる日です。伝統的に、新規事業・大きな契約・引っ越し・旅立ちに良いとされます。";
  }
  if (day.score >= 65) {
    return "✨ [吉日] 暦の上では安定した日です。伝統的に、一粒万倍日などを活かした自己投資や買い物に向くとされます。";
  }
  if (day.score < 45) {
    return "🛑 [注意日] 暦の凶が重なる日です。伝統的に、大きな決断や新規の取り組みは避け、いつもの作業や休息に充てるのが良いとされます。";
  }
  return "🌐 [平穏日] 吉凶のどちらにも大きく傾かない日です。新しい動きを起こすよりは、進捗確認や整理整頓に向いています。";
}

// The birth config is edited in the calendar card but consumed by every
// CosmicCalendar on the page (the top page mounts calendar/telemetry as two
// separate instances), so edits are broadcast instead of only living in state.
const BIRTH_CONFIG_EVENT = "cosmic-birth-config";

/** 直せる欄。正の設定（tactical_config_v1）の欄名をそのまま使う。 */
type BirthConfigKey = "birth_date" | "birth_lon";

/**
 * 生年月日と出生地の経度を読む。**設定（tactical_config_v1）が正。**
 *
 * 以前は旧 wealth_birthDate / wealth_birthLon だけを読んでいた。設定は
 * /profile・設定バー・ホームの簡易プロフィールが tactical_config_v1 と
 * クラウドに書くので、そこで登録した人が /calendar を開くと
 * 「未設定」で設定欄が開き、ここで入れ直した値は他の画面に伝わらず、
 * 同じ人が画面ごとに違う生年月日で判定されていた。
 *
 * **旧キーを直に読むのはやめた。**`readSettingsSync` が正の設定へ
 * 引き上げたうえで返すので、写しの場所をこの部品が知る必要が無い。
 * 直に読んでいると、別の端末で消した生年月日をこの画面だけが拾い直す。
 */
export function readBirthConfig(): { birthDate: string; birthLon: string } {
  if (typeof window === "undefined") return { birthDate: "", birthLon: "" };
  const s = readSettingsSync();
  const birthDate = settingString(s, "birth_date") || "";
  const lon = settingNumber(s, "birth_lon");
  const birthLon = lon !== undefined ? String(lon) : "";
  return { birthDate, birthLon };
}

/**
 * 欄で直した値を保存する。設定（tactical_config_v1 とクラウド）へ書き、
 * 同じ頁の他の暦にも知らせる。
 * 空や数値でない値は設定には書かない（消す操作はプロフィールで行う）。
 *
 * 旧キー（wealth_birthDate / wealth_birthLon）には**もう書かない**
 * （2026-09-21）。読む側は上の readBirthConfig が引き上げ経由で読むので、
 * 書き続けると同じ値が 2 か所にある状態を新しい端末でも再生産する。
 */
export function persistBirthConfig(key: BirthConfigKey, value: string) {
  if (typeof window === "undefined") return;
  if (key === "birth_date" && value) {
    void saveSettings({ birth_date: value });
  } else if (key === "birth_lon") {
    const n = Number(value);
    if (value !== "" && Number.isFinite(n)) void saveSettings({ birth_lon: n });
  }
  window.dispatchEvent(
    new CustomEvent(BIRTH_CONFIG_EVENT, { detail: { key, value } }),
  );
}

// Marker badges rendered inside each day cell, mirrored in the calendar legend
const LEGEND_MARKS = [
  {
    mark: "赦",
    label: "天赦日",
    className: "text-theme-gold bg-theme-gold-soft",
  },
  {
    mark: "万",
    label: "一粒万倍日",
    className: "text-theme-good bg-theme-good-soft",
  },
  {
    mark: "殺",
    label: "あなたの天中殺（宿命の空亡）",
    className: "text-theme-gold bg-theme-gold-soft border border-theme-border",
  },
  {
    mark: "破",
    label: "日破",
    className: "text-theme-bad bg-theme-bad-soft border border-theme-border",
  },
  {
    mark: "合",
    label: "支合",
    className: "text-accent bg-theme-accent-soft border border-theme-border",
  },
];

// Thresholds mirror getScoreColor()
const LEGEND_SCORES = [
  { label: "75+", className: "bg-theme-good" },
  { label: "60+", className: "bg-accent" },
  { label: "45+", className: "bg-ink-muted" },
  { label: "<45", className: "bg-theme-bad" },
];

export function CosmicCalendar({
  compact = false,
  view = "both",
  selectedDayState,
  setSelectedDayState,
  renderedOn = todayInJapan(),
}: {
  compact?: boolean;
  view?: "both" | "calendar" | "telemetry";
  selectedDayState?: DayData | null;
  setSelectedDayState?: (day: DayData | null) => void;
  /** 頁を描いた日（日本時間）。静的な頁に置くときは必ずサーバー側から渡す。 */
  renderedOn?: string;
}) {
  /* 月を送るまでは今月。年月しか使わないので、日が替わっただけでは作り直さない。 */
  const thisMonth = useJapanToday(renderedOn).slice(0, 7);
  const [pickedMonth, setCurrentDate] = useState<Date | null>(null);
  const currentDate = useMemo(() => {
    const [year, month] = thisMonth.split("-").map(Number);
    return pickedMonth ?? new Date(year, month - 1, 1);
  }, [pickedMonth, thisMonth]);
  const [internalSelectedDay, setInternalSelectedDay] =
    useState<DayData | null>(null);

  const selectedDay =
    selectedDayState !== undefined ? selectedDayState : internalSelectedDay;
  const setSelectedDay =
    setSelectedDayState !== undefined
      ? setSelectedDayState
      : setInternalSelectedDay;

  const [days, setDays] = useState<DayData[]>([]);

  // Birthdate settings for personal calculations
  const [birthDate, setBirthDate] = useState<string>("");
  const [birthLon, setBirthLon] = useState<string>("139.6917");
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  // Load on mount. 設定が正。旧キーは読み替え（readBirthConfig）
  useEffect(() => {
    const load = () => {
      const stored = readBirthConfig();
      if (stored.birthDate) {
        setBirthDate(stored.birthDate);
        setIsSettingsOpen(false);
      } else {
        setIsSettingsOpen(true); // Default open if not configured
      }
      if (stored.birthLon) setBirthLon(stored.birthLon);
    };
    load();
    // 同じ頁の簡易プロフィールなどで保存されたら読み直す
    window.addEventListener("metaphysical-config-updated", load);
    return () =>
      window.removeEventListener("metaphysical-config-updated", load);
  }, []);

  // Keep sibling instances in sync when the config is edited in one of them
  useEffect(() => {
    const handler = (event: Event) => {
      const { key, value } = (
        event as CustomEvent<{ key: BirthConfigKey; value: string }>
      ).detail;
      if (key === "birth_date") setBirthDate(value);
      if (key === "birth_lon") setBirthLon(value);
    };
    window.addEventListener(BIRTH_CONFIG_EVENT, handler);
    return () => window.removeEventListener(BIRTH_CONFIG_EVENT, handler);
  }, []);

  // Compute user's natal day branch and void zodiacs
  let userDayZhi = "";
  let userVoidZodiacs: string[] = [];
  if (birthDate) {
    try {
      const bDate = parseJapanDateTime(birthDate);
      if (!isNaN(bDate.getTime())) {
        const bLonVal = parseFloat(birthLon) || 139.6917;
        const bazi = baziEngine.calculate(bDate, bLonVal);
        userDayZhi = bazi.pillars.day.zhi;
        userVoidZodiacs = getPersonalVoidZodiac(bDate);
      }
    } catch (e) {
      console.error("Failed to parse birthdate or calculate Bazi:", e);
    }
  }

  // JST weekday titles
  const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

  // Compute days in grid when month or birthdate config changes
  useEffect(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    const startOffset = firstDayOfMonth.getDay(); // index of weekday
    const daysInMonth = lastDayOfMonth.getDate();

    const result: DayData[] = [];

    // 1. Previous month padding days
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const prevDate = new Date(year, month - 1, prevMonthLastDay - i);
      result.push(generateDayData(prevDate, false));
    }

    // 2. Current month days
    for (let i = 1; i <= daysInMonth; i++) {
      const date = new Date(year, month, i);
      result.push(generateDayData(date, true));
    }

    // 3. Next month padding days to complete grid (multiples of 7)
    const currentGridSize = result.length;
    const endOffset = currentGridSize % 7 === 0 ? 0 : 7 - (currentGridSize % 7);
    for (let i = 1; i <= endOffset; i++) {
      const nextDate = new Date(year, month + 1, i);
      result.push(generateDayData(nextDate, false));
    }

    setDays(result);

    // Auto-select today or first day
    const todayStr = new Date().toDateString();
    const matchedToday = result.find(
      (d) => d.isCurrentMonth && d.date.toDateString() === todayStr,
    );
    setSelectedDay(
      matchedToday || result.find((d) => d.isCurrentMonth) || null,
    );
  }, [currentDate, birthDate, birthLon]);

  const generateDayData = (date: Date, isCurrentMonth: boolean): DayData => {
    const rokuyo = getRokuyo(date);
    const luckyDays = getLuckyDays(date);
    const holiday = isJapaneseHoliday(date);
    const lunarPhase = getLunarPhase(date);
    const solarLong = AstroEngine.getSolarLongitude(date);
    const sekki = getSekki(solarLong);

    // Planet retrogrades
    const retrogrades = {
      mercury: isPlanetRetrograde(AstroEngine.getMercuryLongitude, date),
      venus: isPlanetRetrograde(AstroEngine.getVenusLongitude, date),
      mars: isPlanetRetrograde(AstroEngine.getMarsLongitude, date),
      jupiter: isPlanetRetrograde(AstroEngine.getJupiterLongitude, date),
      saturn: isPlanetRetrograde(AstroEngine.getSaturnLongitude, date),
    };

    // Calculate personal transit fortunes
    let personalFortune = undefined;
    if (userDayZhi && userVoidZodiacs.length > 0) {
      try {
        const fields = getZonedDateTimeFields(date, 9);
        const solar = Solar.fromYmdHms(
          fields.year,
          fields.month,
          fields.day,
          12, // Standardize to noon to avoid boundary issues
          0,
          0,
        );
        const lunar = solar.getLunar();
        const dayZhi = lunar.getEightChar().getDayZhi();

        const isVoid = userVoidZodiacs.includes(dayZhi);
        const isClash = dayZhi === CLASH_MAP[userDayZhi];
        const isHarmony = dayZhi === HARMONY_MAP[userDayZhi];

        personalFortune = {
          isVoid,
          isClash,
          isHarmony,
          dayZhi,
        };
      } catch (e) {
        console.error("Personal fortune calculation failed:", e);
      }
    }

    const score = calculateAlignmentScore(rokuyo, luckyDays, lunarPhase.name);

    return {
      date,
      dayOfMonth: date.getDate(),
      isCurrentMonth,
      rokuyo,
      luckyDays,
      holiday,
      lunarPhase,
      solarLongitude: solarLong,
      sekki,
      retrogrades,
      score,
      personalFortune,
    };
  };

  const handlePrevMonth = () => {
    setCurrentDate(
      new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1),
    );
  };

  const handleNextMonth = () => {
    setCurrentDate(
      new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1),
    );
  };

  // Month-level aggregate shown in the calendar footer
  const monthSummary = useMemo(() => {
    const current = days.filter((d) => d.isCurrentMonth);
    if (current.length === 0) {
      return {
        lucky: 0,
        voidDays: 0,
        avgScore: 0,
        best: null as DayData | null,
      };
    }
    return {
      lucky: current.filter(
        (d) => d.luckyDays.isIchiryumanbai || d.luckyDays.isTensho,
      ).length,
      voidDays: current.filter((d) => d.personalFortune?.isVoid).length,
      avgScore: Math.round(
        current.reduce((sum, d) => sum + d.score, 0) / current.length,
      ),
      best: current.reduce((a, b) => (b.score > a.score ? b : a)),
    };
  }, [days]);

  const getScoreColor = (score: number) => {
    if (score >= 75) return "bg-theme-good";
    if (score >= 60) return "bg-accent";
    if (score >= 45) return "bg-ink-muted shadow-none";
    return "bg-theme-bad";
  };

  const getScoreBorder = (day: DayData) => {
    if (day.luckyDays.isTensho) return "border-theme-gold";
    if (day.luckyDays.isIchiryumanbai) return "border-theme-good";
    return "border-theme-border";
  };

  const renderCalendar = (wrapperClassName: string) => (
    <div
      className={`${wrapperClassName} p-5 rounded-2xl bg-theme-surface border border-theme-border backdrop-blur-md relative overflow-hidden flex flex-col`}
    >
      {/* Decorative Grid Lightbar */}
      <div
        className="absolute top-0 left-0 w-full h-[1px] opacity-50"
        style={{
          background:
            "linear-gradient(90deg, transparent, var(--wg-accent), transparent)",
        }}
      />

      {/*
        Calendar Navigation
        日本語は文字ごとに改行できるため min-content が実質 1 文字になり、
        justify-between で右のボタン群と並べると左のラベルが潰される
        （375px 幅の実測で幅 22px、1 文字ずつの縦並びになっていた）。
        ラベルは折り返さず、狭いときは右側を次の行へ回す。
      */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span
            className="w-1.5 h-1.5 rounded-full animate-ping shrink-0"
            style={{ backgroundColor: "var(--wg-accent)" }}
          />
          <span className="text-xs font-mono text-ink-muted tracking-widest">
            {"// 暦カレンダー"}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={handlePrevMonth}
            className="p-1.5 rounded-lg bg-theme-subtle border border-theme-border text-ink-muted hover:text-ink hover:bg-theme-accent-soft"
          >
            <ChevronLeft size={16} />
          </button>
          <h2 className="text-lg font-bold font-mono tracking-wider text-ink select-none">
            {currentDate.getFullYear()}.
            {String(currentDate.getMonth() + 1).padStart(2, "0")}
          </h2>
          <button
            onClick={handleNextMonth}
            className="p-1.5 rounded-lg bg-theme-subtle border border-theme-border text-ink-muted hover:text-ink hover:bg-theme-accent-soft"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-1.5 text-center mb-2">
        {WEEKDAYS.map((w, i) => (
          <div
            key={w}
            className={`text-[10px] font-mono font-bold tracking-wider py-1 select-none ${
              i === 0
                ? "text-theme-gold"
                : i === 6
                  ? "text-accent"
                  : "text-ink-muted"
            }`}
          >
            {w}
          </div>
        ))}
      </div>

      {/* Day Grid */}
      <div className="grid grid-cols-7 auto-rows-fr gap-1.5">
        {days.map((day, idx) => {
          const isToday = new Date().toDateString() === day.date.toDateString();
          const isSelected =
            selectedDay?.date.toDateString() === day.date.toDateString();

          return (
            <button
              key={idx}
              onClick={() => setSelectedDay(day)}
              className={`p-1.5 min-h-[80px] h-full rounded-xl border flex flex-col justify-between items-start relative group cursor-pointer ${
                day.isCurrentMonth
                  ? "bg-theme-subtle hover:bg-theme-accent-soft"
                  : "bg-transparent opacity-20 pointer-events-none"
              } ${getScoreBorder(day)}`}
              style={{
                borderColor: isSelected ? "var(--wg-accent)" : undefined,
                boxShadow: isSelected
                  ? "0 0 12px color-mix(in srgb, var(--wg-accent) 15%, transparent)"
                  : undefined,
              }}
            >
              {/* Visual Indicators */}
              <div className="flex justify-between items-center w-full leading-none">
                {/* Date number */}
                <span
                  className={`text-xs font-mono font-bold ${
                    day.holiday.isHoliday || day.date.getDay() === 0
                      ? "text-theme-gold"
                      : day.date.getDay() === 6
                        ? "text-accent"
                        : "text-ink-muted"
                  }`}
                >
                  {day.dayOfMonth}
                </span>

                {/* Moon icon */}
                <span className="text-[10px] select-none text-ink-muted leading-none">
                  {day.lunarPhase.symbol}
                </span>
              </div>

              {/* Score LED indicator */}
              <div className="w-full flex items-center justify-between mt-2">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${getScoreColor(day.score)}`}
                />

                <div className="flex gap-0.5 items-center leading-none">
                  {/* Tiny label for major days */}
                  {day.luckyDays.isTensho && (
                    <span
                      className="text-[10px] font-bold text-theme-gold font-mono scale-90 select-none bg-theme-gold-soft px-0.5 rounded"
                      title="天赦日"
                    >
                      赦
                    </span>
                  )}
                  {!day.luckyDays.isTensho && day.luckyDays.isIchiryumanbai && (
                    <span
                      className="text-[10px] font-bold text-theme-good font-mono scale-90 select-none bg-theme-good-soft px-0.5 rounded"
                      title="一粒万倍日"
                    >
                      万
                    </span>
                  )}

                  {/* Personal Astro Fortunes */}
                  {day.personalFortune?.isVoid && (
                    <span
                      className="text-[10px] font-bold text-theme-gold font-mono scale-90 select-none bg-theme-gold-soft border border-theme-border px-0.5 rounded animate-pulse"
                      title="あなたの天中殺（宿命の空亡）"
                    >
                      殺
                    </span>
                  )}
                  {day.personalFortune?.isClash && (
                    <span
                      className="text-[10px] font-bold text-theme-bad font-mono scale-90 select-none bg-theme-bad-soft border border-theme-border px-0.5 rounded"
                      title="日破 (Clash)"
                    >
                      破
                    </span>
                  )}
                  {day.personalFortune?.isHarmony && (
                    <span
                      className="text-[10px] font-bold text-accent font-mono scale-90 select-none bg-theme-accent-soft border border-theme-border px-0.5 rounded"
                      title="支合 (Harmony)"
                    >
                      合
                    </span>
                  )}
                </div>
              </div>

              {/* Cyber decoration dot */}
              {isToday && (
                <span
                  className="absolute -top-[1.5px] -left-[1.5px] w-2 h-2 border-t-2 border-l-2 rounded-tl-sm"
                  style={{ borderColor: "var(--wg-accent)" }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Legend & Monthly Summary */}
      <div className="mt-5 pt-4 border-t border-theme-border space-y-4">
        <div>
          <span className="text-[10px] font-mono text-ink-muted uppercase tracking-wider block mb-2">
            {"// 凡例"}
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {LEGEND_MARKS.map((item) => (
              <div key={item.mark} className="flex items-center gap-1">
                <span
                  className={`text-[10px] font-bold font-mono px-0.5 rounded select-none ${item.className}`}
                >
                  {item.mark}
                </span>
                <span className="text-[10px] font-mono text-ink-muted">
                  {item.label}
                </span>
              </div>
            ))}
            <span className="w-[1px] h-3 bg-theme-subtle" />
            {LEGEND_SCORES.map((item) => (
              <div key={item.label} className="flex items-center gap-1">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${item.className}`}
                />
                <span className="text-[10px] font-mono text-ink-muted">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <span className="text-[10px] font-mono text-ink-muted uppercase tracking-wider block mb-2">
            {"// 月間集計"}
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              {
                label: "吉日",
                value: `${monthSummary.lucky}`,
                unit: "日",
              },
              {
                label: "あなたの天中殺（宿命の空亡）",
                value: `${monthSummary.voidDays}`,
                unit: "日",
              },
              {
                label: "平均",
                value: `${monthSummary.avgScore}`,
                unit: "指数",
              },
              {
                label: "最良",
                value: monthSummary.best
                  ? `${monthSummary.best.dayOfMonth}`
                  : "--",
                unit: monthSummary.best
                  ? `/ ${monthSummary.best.score}`
                  : "指数",
              },
            ].map((tile) => (
              <div
                key={tile.label}
                className="rounded-xl border border-theme-border bg-theme-surface px-3 py-2"
              >
                <div className="text-[10px] font-mono text-ink-muted truncate">
                  {tile.label}
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-base font-bold font-mono text-ink">
                    {tile.value}
                  </span>
                  <span className="text-[10px] font-mono text-ink-muted">
                    {tile.unit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Personal Setup / Info Settings */}
        <div className="pt-1 font-mono text-[11px]">
          <button
            onClick={() => setIsSettingsOpen(!isSettingsOpen)}
            className="w-full flex justify-between items-center text-ink-muted hover:text-ink py-1"
          >
            <span className="flex items-center gap-1.5">⚙️ 暦・占術設定</span>
            <span>{isSettingsOpen ? "▲" : "▼"}</span>
          </button>

          {isSettingsOpen && (
            <div className="mt-2 p-3 bg-theme-surface border border-theme-border rounded-xl space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="cosmic-birth"
                    className="block text-[10px] text-ink-muted uppercase mb-1"
                  >
                    生年月日・時刻 (JST)
                  </label>
                  <input
                    id="cosmic-birth"
                    type="datetime-local"
                    value={birthDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBirthDate(val);
                      persistBirthConfig("birth_date", val);
                    }}
                    className="w-full bg-theme-surface border border-ink-muted rounded px-2 py-1 text-ink text-[11px] focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-ink-muted uppercase mb-1">
                    出生地の経度
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    value={birthLon}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBirthLon(val);
                      persistBirthConfig("birth_lon", val);
                    }}
                    className="w-full bg-theme-surface border border-ink-muted rounded px-2 py-1 text-ink text-[11px] focus:outline-none focus:border-accent"
                    placeholder="139.6917"
                  />
                </div>
              </div>
              <p className="text-xs text-ink-muted leading-normal">
                ※生年月日と経度を設定すると、あなたの宿命干支（日柱地支）と宿命の空亡（あなたの天中殺）を自動算出し、吉凶日と補正指数をカレンダーへ動的に投影します。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderTelemetry = (wrapperClassName: string) => {
    return (
      <div className={wrapperClassName}>
        {selectedDay ? (
          <div className="p-5 rounded-2xl bg-theme-surface border border-theme-border backdrop-blur-md relative overflow-hidden">
            {/* Top Light Accent bar */}
            <div
              className="absolute top-0 left-0 w-full h-[2px]"
              style={{
                background: `linear-gradient(90deg, transparent, ${getScoreColor(selectedDay.score).includes("theme-good") ? "var(--theme-good)" : getScoreColor(selectedDay.score).includes("accent") ? "var(--wg-accent)" : "var(--theme-border)"}, transparent)`,
              }}
            />

            {/* Title & Date */}
            <div className="border-b border-theme-border pb-4 mb-4">
              <span className="text-[10px] font-mono text-ink-muted uppercase tracking-wider block">
                {"// 選択日の詳細"}
              </span>
              <h3 className="text-lg font-bold font-mono text-ink mt-1">
                {selectedDay.date.getFullYear()}.
                {String(selectedDay.date.getMonth() + 1).padStart(2, "0")}.
                {String(selectedDay.date.getDate()).padStart(2, "0")}{" "}
                <span className="text-xs text-ink-muted font-normal">
                  ({WEEKDAYS[selectedDay.date.getDay()]})
                </span>
              </h3>
              {selectedDay.holiday.isHoliday && (
                <span className="inline-block text-[10px] font-bold text-theme-gold bg-theme-gold-soft border border-theme-border px-2 py-0.5 rounded-md mt-1 font-mono">
                  {selectedDay.holiday.name}
                </span>
              )}
            </div>

            <KanshiDayDetails
              date={`${selectedDay.date.getFullYear()}-${String(selectedDay.date.getMonth() + 1).padStart(2, "0")}-${String(selectedDay.date.getDate()).padStart(2, "0")}`}
            />

            {/* Score & Gauge */}
            <div className="mb-6">
              {/* 「適合度」だけでは何の適合か分からず、隣の個人判定とも
                  区別が付かない。何で決まる点なのかを名前に出す。 */}
              <div className="flex justify-between items-baseline mb-1.5">
                <span className="text-[10px] font-mono text-ink-muted tracking-wider">
                  暦の日取り
                  <span className="ml-1 text-[10px] text-ink-muted">
                    誰にでも共通
                  </span>
                </span>
                <span
                  className="text-lg font-mono font-bold"
                  style={{
                    color:
                      selectedDay.score >= 75
                        ? "var(--theme-good)"
                        : selectedDay.score >= 60
                          ? "var(--wg-accent)"
                          : selectedDay.score >= 45
                            ? "var(--wg-ink-muted)"
                            : "var(--theme-bad)",
                  }}
                >
                  {selectedDay.score} 指数
                </span>
              </div>
              <div className="w-full h-1.5 bg-theme-subtle rounded-full overflow-hidden border border-theme-border">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${selectedDay.score}%`,
                    backgroundColor:
                      selectedDay.score >= 75
                        ? "var(--theme-good)"
                        : selectedDay.score >= 60
                          ? "var(--wg-accent)"
                          : selectedDay.score >= 45
                            ? "var(--wg-ink-muted)"
                            : "var(--theme-bad)",
                  }}
                />
              </div>

              {/*
                個人の判定を隣に並べる。上の点数は誰にでも共通の暦、
                こちらは生年月日で変わるもの。同じ枠に混ぜると
                「同じ日なのに人によって点が違う」の理由が分からなくなる。

                生年月日が無いときは、無いと言う。黙って共通の点だけ
                見せると、それが個人の判定だと読まれる。
              */}
              <div className="mt-3 border-t border-theme-border pt-3">
                <div className="mb-1.5 text-[10px] font-mono tracking-wider text-ink-muted">
                  あなたの日
                  <span className="ml-1 text-[10px] text-ink-muted">
                    生年月日から
                  </span>
                </div>
                {selectedDay.personalFortune ? (
                  <div className="space-y-1 text-[11px] leading-relaxed text-ink">
                    {selectedDay.personalFortune.isVoid && (
                      <p>あなたの天中殺（宿命の空亡）に当たる日です。</p>
                    )}
                    {selectedDay.personalFortune.isClash && (
                      <p>日破（あなたの日支と対沖）の日です。</p>
                    )}
                    {selectedDay.personalFortune.isHarmony && (
                      <p>支合（あなたの日支と調和）の日です。</p>
                    )}
                    {!selectedDay.personalFortune.isVoid &&
                      !selectedDay.personalFortune.isClash &&
                      !selectedDay.personalFortune.isHarmony && (
                        <p className="text-ink-muted">
                          この日はとくに当たりも障りもありません。
                        </p>
                      )}
                    <p className="text-xs text-ink-muted">
                      方位ごとの吉凶は出発地も要ります。
                      <Link
                        href="/houi/planner"
                        className="ml-1 underline underline-offset-2"
                      >
                        吉方位取りプランナーで見る
                      </Link>
                    </p>
                  </div>
                ) : (
                  <p className="text-xs leading-relaxed text-ink-muted">
                    生年月日を入れると、この日があなたにとって天中殺・日破・支合のどれに当たるかが出ます。
                  </p>
                )}
              </div>
            </div>

            {/* Telemetry Grid */}
            <div className="space-y-4 font-mono text-xs">
              {/* Moon phase info */}
              <div className="p-3 bg-theme-surface border border-theme-border rounded-xl">
                <div className="flex items-center gap-2 mb-1.5 text-[10px] text-ink-muted uppercase tracking-wider">
                  <Moon className="w-3.5 h-3.5 text-ink-muted" />
                  月相
                </div>
                <div className="flex items-center gap-2 font-bold text-ink mb-1">
                  <span className="text-lg leading-none">
                    {selectedDay.lunarPhase.symbol}
                  </span>
                  <span>{selectedDay.lunarPhase.name}</span>
                </div>
                <p className="text-[10.5px] text-ink-muted leading-relaxed">
                  {selectedDay.lunarPhase.desc}
                </p>
              </div>

              {/* Solar seasonal node */}
              <div className="p-3 bg-theme-surface border border-theme-border rounded-xl">
                <div className="flex items-center gap-2 mb-1.5 text-[10px] text-ink-muted uppercase tracking-wider">
                  <Sun className="w-3.5 h-3.5 text-ink-muted" />
                  二十四節気
                </div>
                <div className="text-ink font-bold mb-1">
                  節気: {selectedDay.sekki}
                </div>
                <div className="text-[10px] text-ink-muted">
                  太陽黄経: {selectedDay.solarLongitude.toFixed(2)}°
                </div>
              </div>

              {/* Rokuyo & Lucky calendar fortunes */}
              <div className="p-3 bg-theme-surface border border-theme-border rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-[10px] text-ink-muted uppercase tracking-wider">
                  <Clock className="w-3.5 h-3.5 text-ink-muted" />
                  暦の吉凶
                </div>
                <div className="flex justify-between border-b border-theme-border pb-1.5">
                  <span className="text-ink-muted">六曜:</span>
                  <span className="text-ink font-bold">
                    {selectedDay.rokuyo}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">吉兆:</span>
                  <span className="text-ink font-bold text-right">
                    {selectedDay.luckyDays.labels.join(" / ") || "特になし"}
                  </span>
                </div>
              </div>

              {/* Personal Fortune Telemetry */}
              {selectedDay.personalFortune && (
                <div className="p-3 bg-theme-surface border border-theme-border rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-[10px] text-ink-muted uppercase tracking-wider">
                    <Zap className="w-3.5 h-3.5 text-theme-gold" />
                    個人運
                  </div>
                  <div className="flex justify-between border-b border-theme-border pb-1.5 text-[11px] font-mono">
                    <span className="text-ink-muted">本日の地支:</span>
                    <span className="text-ink font-bold">
                      {selectedDay.personalFortune.dayZhi} (
                      {ZHI_ELEMENTS[selectedDay.personalFortune.dayZhi]})
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-theme-border pb-1.5 text-[11px] font-mono">
                    <span className="text-ink-muted">宿命の日支:</span>
                    <span className="text-ink font-bold">
                      {userDayZhi} ({ZHI_ELEMENTS[userDayZhi]})
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-theme-border pb-1.5 text-[11px] font-mono">
                    <span className="text-ink-muted">
                      あなたの天中殺（宿命の空亡）:
                    </span>
                    <span className="text-theme-gold font-bold">
                      {userVoidZodiacs.join("")}天中殺
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-ink-muted">個人相性:</span>
                    <span className="font-bold">
                      {selectedDay.personalFortune.isVoid && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-theme-gold-soft text-theme-gold border border-theme-border">
                          あなたの天中殺（宿命の空亡）
                        </span>
                      )}
                      {selectedDay.personalFortune.isClash && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-theme-bad-soft text-theme-bad border border-theme-border">
                          対沖 (Clash / 日破)
                        </span>
                      )}
                      {selectedDay.personalFortune.isHarmony && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-theme-accent-soft text-accent border border-theme-border">
                          支合 (Harmony / 合運)
                        </span>
                      )}
                      {!selectedDay.personalFortune.isVoid &&
                        !selectedDay.personalFortune.isClash &&
                        !selectedDay.personalFortune.isHarmony && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-theme-subtle text-ink-muted border border-theme-border">
                            平常 (Neutral Day)
                          </span>
                        )}
                    </span>
                  </div>
                </div>
              )}

              {/* 逆行は参考として出すだけ。点数には効かせない（西洋占星術の
                  要素で、このサイトが拠って立つ九星気学とは別の伝統）。
                  何に効いているかを書かないと、点数の根拠だと読まれる。 */}
              <div className="p-3 bg-theme-surface border border-theme-border rounded-xl">
                <div className="flex items-center gap-2 mb-2 text-[10px] text-ink-muted uppercase tracking-wider">
                  <Radio className="w-3.5 h-3.5 text-ink-muted" />
                  Planetary Retrogrades
                </div>
                <p className="mb-2 text-xs leading-relaxed text-ink-muted">
                  参考情報です。日の点数には使っていません。
                </p>
                <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                  <div className="flex justify-between items-center bg-theme-surface p-1.5 rounded-lg border border-theme-border">
                    <span className="text-ink-muted">水星 (Mercury)</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        selectedDay.retrogrades.mercury
                          ? "bg-theme-bad-soft text-theme-bad border border-theme-border"
                          : "bg-theme-good-soft text-theme-good border border-theme-border"
                      }`}
                    >
                      {selectedDay.retrogrades.mercury ? "逆行" : "順行"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center bg-theme-surface p-1.5 rounded-lg border border-theme-border">
                    <span className="text-ink-muted">金星 (Venus)</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        selectedDay.retrogrades.venus
                          ? "bg-theme-bad-soft text-theme-bad border border-theme-border"
                          : "bg-theme-good-soft text-theme-good border border-theme-border"
                      }`}
                    >
                      {selectedDay.retrogrades.venus ? "逆行" : "順行"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center bg-theme-surface p-1.5 rounded-lg border border-theme-border">
                    <span className="text-ink-muted">火星 (Mars)</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        selectedDay.retrogrades.mars
                          ? "bg-theme-bad-soft text-theme-bad border border-theme-border"
                          : "bg-theme-good-soft text-theme-good border border-theme-border"
                      }`}
                    >
                      {selectedDay.retrogrades.mars ? "逆行" : "順行"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center bg-theme-surface p-1.5 rounded-lg border border-theme-border">
                    <span className="text-ink-muted">木星 (Jupiter)</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        selectedDay.retrogrades.jupiter
                          ? "bg-theme-bad-soft text-theme-bad border border-theme-border"
                          : "bg-theme-good-soft text-theme-good border border-theme-border"
                      }`}
                    >
                      {selectedDay.retrogrades.jupiter ? "逆行" : "順行"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Monospaced actionable advice (NBA) */}
              <div className="p-3 bg-theme-surface border border-theme-border rounded-xl">
                <div className="flex items-center gap-2 mb-1.5 text-[10px] text-ink-muted uppercase tracking-wider font-bold">
                  <Activity className="w-3.5 h-3.5 text-ink-muted" />
                  Next Best Action Recommendation
                </div>
                <p className="text-xs text-ink-muted leading-relaxed font-mono font-medium">
                  {getActionAdvice(selectedDay)}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-8 rounded-2xl bg-theme-surface border border-theme-border text-center text-ink-muted font-mono text-xs">
            {"// SELECT_NODE_TO_INSPECT"}
          </div>
        )}
      </div>
    );
  };

  if (view === "calendar") {
    return renderCalendar("w-full");
  }

  if (view === "telemetry") {
    return renderTelemetry("w-full space-y-6");
  }

  return (
    <div
      className={`w-full grid gap-6 items-start ${compact ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-1 2xl:grid-cols-3"}`}
    >
      {renderCalendar(compact ? "" : "2xl:col-span-2")}
      {renderTelemetry("space-y-6")}
    </div>
  );

  function getActionAdvice(day: DayData): string {
    return getActionableAdvice(day);
  }
}
