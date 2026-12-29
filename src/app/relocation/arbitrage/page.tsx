"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { OriginLinks } from "@/components/home/OriginLinks";
import {
  cityOrigin,
  coordinateOrigin,
  TOKYO_ORIGIN,
} from "@/lib/todayWeather/origin";
import { Compass } from "lucide-react";
import { ArbitrageMap } from "@/components/ArbitrageMap";
import { MetaphysicalConfigBar } from "@/components/layout/MetaphysicalConfigBar";
import { ArbitrageSidebarSection } from "@/components/relocation/ArbitrageSidebarSection";
import { TransactionsPanel } from "@/components/relocation/TransactionsPanel";
import { LandPriceByDirection } from "@/components/relocation/LandPriceByDirection";
import {
  HousingStatsByDirection,
  type HousingStatsData,
} from "@/components/relocation/HousingStatsByDirection";
import { UserSpotLimitNote } from "@/components/map/UserSpotLimitNote";
import { SpotVerdict } from "@/components/relocation/SpotVerdict";
import { readDestination, writeDestination } from "@/lib/destinationSetting";
import type { GeocodeSource } from "@/lib/geocodeSource";
import {
  OriginChooser,
  type PickedOrigin,
} from "@/components/inputs/QuickChoices";
import { PlaceInput } from "@/components/relocation/PlaceInput";
import { ActiveProfileBadge } from "@/components/profile/ActiveProfileBadge";
import type { DirectionTierRow } from "@/components/relocation/DirectionTierOverview";
import {
  loadSettings,
  readSettingsSync,
  saveSettings,
  settingBoolean,
  settingNumber,
  settingString,
  writeLocalSettings,
} from "@/lib/userSettings";
import { savePlacePoint } from "@/lib/placePoint";
import { nearestMunicipality, nearestPlaceLabel } from "@/lib/nearestPlace";
import { countByDirection } from "@/lib/directionTowns";
import { readPageQuery } from "@/lib/privateQuery";
import { coreRouteLabel } from "@/lib/siteStructure";
import { saveWorkingDate } from "@/lib/workingDate";
import type { DayKigaku } from "@/lib/dayKigakuClient";
import {
  COMPASS_DIRECTIONS as ALL_DIRECTIONS,
  DIRECTION_LABELS,
  nodeMappingForBoard,
} from "@/utils/directionGeo";
import {
  parseDirectionFilterMode,
  type DirectionFilterMode,
} from "@/utils/directionFilterMode";
import {
  DEFAULT_TENCHUSATSU_MODE,
  TENCHUSATSU_MODES,
  isTenchusatsuMode,
} from "@/utils/tenchusatsuPolicy";
import { OVERVIEW_CENTER } from "@/utils/arbitrageSearchArea";
import { AffiliatePlacement } from "@/components/ads/AffiliateLink";
import { hakobuOfferForPref } from "@/lib/affiliateOffers";

/*
  暦エンジンをこのファイルから値で import しない。

  ephemerisEngine を値で読むと lunar-javascript と astronomy-engine
  （gzip 約 135 KB）が初回の読み込みに乗る（backlog 17 節）。方位の一覧と
  ラベルは directionGeo（葉）から取り、判定そのものは lib/dayKigakuClient
  を import() で遅延して呼ぶ。見張りは arbitrageBundleLeaf。
*/

/* 方位別の段階の一覧は本命卦（立春基準の年）を引くのでエンジンを
   読む。初回の描画に要らないので、判定と同じく遅延して読む。 */
const DirectionTierOverview = dynamic(
  () =>
    import("@/components/relocation/DirectionTierOverview").then(
      (m) => m.DirectionTierOverview,
    ),
  { ssr: false },
);

/**
 * 方位で街を探す。
 *
 * **2026-09-20 に「物件を方位で探す」から組み替えた。**掲載（スクレイプした
 * 物件）の取り込みは規約に従って止めたので（backlog 29 節）、物件の一覧・
 * ピン・家賃や間取りの絞り込み・お気に入り・スマート検索は全部外した。
 * 残したのは**出発地から見た方位の吉凶**と、**その方位にある市区町村の
 * 水準（e-Stat）**の 2 つ。同行者の判定は時期ツール（2 年ぶん）に寄せ、
 * こちらからは繋ぐだけにする。
 *
 * 判定の入力（生年月日・出発地・対象日・盤・絞り込みの見方）は他の頁と
 * 同じ設定（lib/userSettings）から読む。**画面の初期値を保存に流さない**
 * （CLAUDE.md 3 節。出発地は利用者が入れたときだけ書く）。
 */

/** 「出発地から何 km までの街を見るか」。null は全国（API の上限で切る）。 */
const RADIUS_OPTIONS: { value: number | null; label: string }[] = [
  { value: 50, label: "50km" },
  { value: 100, label: "100km" },
  { value: 200, label: "200km" },
  { value: 500, label: "500km" },
  { value: null, label: "全国" },
];
const DEFAULT_RADIUS_KM = 100;

/**
 * 頁の状態。**マウント時に 1 回で読む**ので 1 つの object にしてある
 * （項目ごとに setState を並べると、読み込みの effect が項目の数だけ
 * set-state-in-effect に掛かる）。
 */
interface PageState {
  birthDate: string;
  baseLat: string;
  baseLon: string;
  targetDate: string;
  useClassical: boolean;
  useTrueNorth: boolean;
  layerMode: string;
  directionFilterMode: DirectionFilterMode;
  tenchusatsuMode: string;
  involuntaryMove: boolean;
  radiusKm: number | null;
  /** "ALL" なら絞り込んでいない */
  selectedDirection: string;
  mapCenter: [number, number];
  /** mapCenter の意味。area=出発地 / spot=調べている地点 */
  mapFocusKind: "area" | "spot";
  /** 全国を俯瞰して開くか（時期ツールから来たとき） */
  openOverview: boolean;
  detailsOpen: boolean;
}

/** 設定の座標を文字列にする。数でなければ「無い」ことにする（#1426）。 */
function coordText(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : "";
}

function radiusFromText(raw: string | null): number | null | undefined {
  if (raw === null) return undefined;
  if (raw === "all") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * 保存済み設定より URL を優先。出発地がなければ閲覧用の東京を使い、保存しない。
 * 生年月日には既定値を置かず、未入力では街と家賃だけを出す。
 */
function readInitialState(): PageState {
  const config = readSettingsSync();
  const ls = (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };

  const state: PageState = {
    birthDate: "",
    baseLat: "",
    baseLon: "",
    targetDate: "",
    useClassical: true,
    useTrueNorth: true,
    layerMode: "year",
    directionFilterMode: "composite",
    tenchusatsuMode: DEFAULT_TENCHUSATSU_MODE,
    involuntaryMove: false,
    radiusKm: DEFAULT_RADIUS_KM,
    selectedDirection: "ALL",
    mapCenter: OVERVIEW_CENTER,
    mapFocusKind: "area",
    openOverview: false,
    detailsOpen: false,
  };

  state.birthDate = settingString(config, "birth_date") ?? "";
  state.baseLat = coordText(settingNumber(config, "base_lat"));
  state.baseLon = coordText(settingNumber(config, "base_lon"));
  const classical = settingBoolean(config, "use_classical_board");
  if (classical !== undefined) state.useClassical = classical;
  const trueNorth = settingBoolean(config, "use_true_north");
  if (trueNorth !== undefined) state.useTrueNorth = trueNorth;
  const layer = settingString(config, "layer_mode") ?? ls("arb_layerMode");
  if (layer) state.layerMode = layer;
  const target = settingString(config, "target_date") ?? ls("arb_targetDate");
  if (target) state.targetDate = target;
  const filter = settingString(config, "direction_filter_mode");
  if (filter) state.directionFilterMode = parseDirectionFilterMode(filter);
  const radiusNum = settingNumber(config, "radius_km");
  const radius = radiusFromText(
    settingString(config, "radius_km") ??
      (radiusNum === undefined ? null : String(radiusNum)),
  );
  if (radius !== undefined) state.radiusKm = radius;

  /*
    天中殺の扱いと「やむを得ない移動」も正の設定から読む。以前はこの頁
    だけが旧い塊（arb_axis_prefs_v1）を直に読み書きしていて、**時期
    ツールへ伝わっていなかった**（あちらは tenchusatsu_mode を読むが、
    どこも書いていないので常に既定で走っていた。2026-09-20 に判明）。
    旧い塊しか持っていない端末は readSettingsSync の引き上げが拾う。
  */
  const mode = settingString(config, "tenchusatsu_mode");
  if (mode && isTenchusatsuMode(mode)) state.tenchusatsuMode = mode;
  const involuntary = settingBoolean(config, "involuntary_move");
  if (involuntary !== undefined) state.involuntaryMove = involuntary;

  /*
    URL の値を最優先にする。/houi/area/* の「この街を出発地にして探す」と、
    時期ツールの「この日・この方位で街を見る」から来る。保存済みの設定に
    上書きされて別の場所・別の日の結果を見ることがないようにする。
    座標は開いた直後に URL から外してあるので readPageQuery で読む
    （lib/privateQuery。広告へ渡さないため）。
  */
  try {
    const qs = readPageQuery();
    const origin =
      coordinateOrigin(qs.get("baseLat"), qs.get("baseLon")) ??
      cityOrigin(qs.get("from") ?? undefined);
    if (origin) {
      state.baseLat = String(origin.lat);
      state.baseLon = String(origin.lon);
    }
    const qDate = qs.get("targetDate");
    if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate)) {
      state.targetDate = qDate;
      /* MetaphysicalConfigBar がマウント時に保存済みの日付で
         onConfigChange を投げるので、保存側にも書いておく。 */
      saveWorkingDate(qDate);
    }
    if (qs.get("view") === "overview") state.openOverview = true;
    const qDir = qs.get("direction");
    if (qDir && ALL_DIRECTIONS.some((d) => d === qDir))
      state.selectedDirection = qDir;
    const qTenchu = qs.get("tenchusatsuMode");
    if (qTenchu && isTenchusatsuMode(qTenchu)) state.tenchusatsuMode = qTenchu;
    if (qs.get("involuntaryMove") === "true") state.involuntaryMove = true;
    const qRadius = radiusFromText(qs.get("radiusKm"));
    if (qRadius !== undefined) state.radiusKm = qRadius;
  } catch {
    /* URL の解釈に失敗しても保存済みの設定で動かす */
  }

  const qs = readPageQuery();
  state.detailsOpen =
    state.radiusKm !== DEFAULT_RADIUS_KM ||
    state.tenchusatsuMode !== DEFAULT_TENCHUSATSU_MODE ||
    state.involuntaryMove ||
    ["radiusKm", "tenchusatsuMode", "involuntaryMove"].some((key) =>
      qs.has(key),
    );

  if (!coordinateOrigin(state.baseLat, state.baseLon)) {
    state.baseLat = String(TOKYO_ORIGIN.lat);
    state.baseLon = String(TOKYO_ORIGIN.lon);
  }
  const lat = parseFloat(state.baseLat);
  const lon = parseFloat(state.baseLon);
  if (state.openOverview) {
    state.mapCenter = OVERVIEW_CENTER;
  } else if (!isNaN(lat) && !isNaN(lon)) {
    state.mapCenter = [lat, lon];
  }
  return state;
}

export default function DirectionTownsPage() {
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [originError, setOriginError] = useState("");
  const [originBusy, setOriginBusy] = useState(false);
  const [state, setState] = useState<PageState | null>(null);
  const patch = useCallback((p: Partial<PageState>) => {
    setState((prev) => (prev ? { ...prev, ...p } : prev));
  }, []);

  /* ブラウザの保存値をマウント後に読み、URLの起点を最優先する。 */
  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(async () => {
      const initial = readInitialState();
      if (!alive) return;
      setState(initial);
      const qs = readPageQuery();
      const explicitOrigin =
        coordinateOrigin(qs.get("baseLat"), qs.get("baseLon")) ??
        cityOrigin(qs.get("from") ?? undefined);
      const saved = readSettingsSync();
      if (
        !explicitOrigin &&
        !coordinateOrigin(
          coordText(settingNumber(saved, "base_lat")),
          coordText(settingNumber(saved, "base_lon")),
        )
      ) {
        try {
          const { settings: cfg } = await loadSettings();
          const lat = settingNumber(cfg, "base_lat");
          const lon = settingNumber(cfg, "base_lon");
          if (alive && coordinateOrigin(coordText(lat), coordText(lon))) {
            setState((prev) =>
              prev &&
              prev.baseLat === initial.baseLat &&
              prev.baseLon === initial.baseLon
                ? {
                    ...prev,
                    baseLat: String(lat),
                    baseLon: String(lon),
                    mapCenter: prev.openOverview
                      ? prev.mapCenter
                      : [Number(lat), Number(lon)],
                    mapFocusKind: "area",
                  }
                : prev,
            );
          }
        } catch {
          /* 取得できなくても閲覧用の起点で街を表示する。 */
        }
      }
      if (alive) setSettingsLoaded(true);
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  const birthDate = state?.birthDate ?? "";
  const baseLat = state?.baseLat ?? "";
  const baseLon = state?.baseLon ?? "";
  const targetDate = state?.targetDate ?? "";
  const useClassical = state?.useClassical ?? true;
  const useTrueNorth = state?.useTrueNorth ?? true;
  const layerMode = state?.layerMode ?? "year";
  const directionFilterMode: DirectionFilterMode =
    state?.directionFilterMode ?? "composite";
  const tenchusatsuMode = state?.tenchusatsuMode ?? DEFAULT_TENCHUSATSU_MODE;
  const involuntaryMove = state?.involuntaryMove ?? false;
  const radiusKm = state === null ? DEFAULT_RADIUS_KM : state.radiusKm;
  const selectedDirection = state?.selectedDirection ?? "ALL";
  const mapCenter = state?.mapCenter ?? OVERVIEW_CENTER;
  const mapFocusKind = state?.mapFocusKind ?? "area";

  const hasBaseLocation =
    baseLat !== "" &&
    baseLon !== "" &&
    !isNaN(parseFloat(baseLat)) &&
    !isNaN(parseFloat(baseLon));
  const baseLatNum = hasBaseLocation ? parseFloat(baseLat) : 0;
  const baseLonNum = hasBaseLocation ? parseFloat(baseLon) : 0;

  /*
    天中殺の扱いは正の設定に残す。時期ツールがここを読んで走査するので、
    **この 2 行が書かれないと、あちらは何を選んでも既定のまま**になる。
    クラウドには送らない（SYNCED_FIELDS に入れていないので _savedAt も
    進まない）。
  */
  useEffect(() => {
    if (!state) return;
    writeLocalSettings({
      tenchusatsu_mode: tenchusatsuMode,
      involuntary_move: involuntaryMove,
    });
  }, [state, tenchusatsuMode, involuntaryMove]);

  /**
   * 出発地を決める。利用者が入れたときだけ保存に流す。
   *
   * **`name` を落とさない。**地名で選んだときの名前を捨てると、前に
   * 登録した地名が `base_label` に残り、同じ画面の帯が別の街の名前を
   * 出し続ける（`lib/placePoint` の冒頭に経緯）。名前が無いとき
   * （現在地ボタン・緯度経度の直接入力）は、向こうで欄ごと消える。
   */
  const setBase = useCallback(
    (lat: number, lon: number, name?: string) => {
      patch({
        baseLat: String(lat),
        baseLon: String(lon),
        mapCenter: [lat, lon],
        mapFocusKind: "area",
        openOverview: false,
      });
      void savePlacePoint("base", lat, lon, name);
      window.dispatchEvent(
        new CustomEvent("metaphysical-config-updated", {
          detail: { baseLat: lat, baseLon: lon },
        }),
      );
    },
    [patch],
  );

  const pickOrigin = async (origin: PickedOrigin) => {
    setOriginError("");
    if (origin.lat !== undefined && origin.lon !== undefined) {
      setBase(origin.lat, origin.lon, origin.name);
      return;
    }
    setOriginBusy(true);
    try {
      const res = await fetch(
        `/api/geocode?q=${encodeURIComponent(origin.name)}`,
      );
      const body = await res.json();
      if (
        !res.ok ||
        typeof body.lat !== "number" ||
        typeof body.lon !== "number" ||
        !Number.isFinite(body.lat) ||
        !Number.isFinite(body.lon)
      ) {
        setOriginError(
          "出発地が見つかりませんでした。もう一度選んでください。",
        );
        return;
      }
      setBase(
        body.lat,
        body.lon,
        typeof body.name === "string" ? body.name : origin.name,
      );
    } catch {
      setOriginError("出発地を調べられませんでした。通信を確かめてください。");
    } finally {
      setOriginBusy(false);
    }
  };

  const useCurrentLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setBase(pos.coords.latitude, pos.coords.longitude),
      () => {
        /* 断られたら欄から入れてもらう */
      },
      { enableHighAccuracy: false, timeout: 10000 },
    );
  }, [setBase]);

  const canJudgeDirections = Boolean(
    hasBaseLocation && birthDate && targetDate,
  );

  /** 出せない理由。地図の凡例と街の一覧にそのまま出す。 */
  const kigakuUnavailableReason = useMemo(() => {
    if (canJudgeDirections) return undefined;
    const missing: string[] = [];
    if (!hasBaseLocation) missing.push("出発地");
    if (!birthDate) missing.push("生年月日");
    if (!targetDate) missing.push("対象日");
    return `${missing.join("と")}を入れると方位の吉凶で塗り分けます`;
  }, [canJudgeDirections, hasBaseLocation, birthDate, targetDate]);

  /*
    選択日の盤を 1 回だけ組み、方位別と県別の両方を切り出す。地図の
    扇形・俯瞰の県塗り・街の一覧の並び・地点の判定がすべてこの結果を
    読む。判定に要る入力を 1 つの鍵にまとめ、状態は「どの鍵で出した
    答えか」と一緒に持つ。鍵が変わった瞬間に古い答えを出さない。
  */
  const dayKigakuKey = canJudgeDirections
    ? JSON.stringify([
        birthDate,
        targetDate,
        baseLat,
        baseLon,
        tenchusatsuMode,
        involuntaryMove,
        directionFilterMode,
        useClassical,
      ])
    : "";
  const [dayKigakuState, setDayKigakuState] = useState<{
    key: string;
    value: DayKigaku | undefined;
  }>({ key: "", value: undefined });
  useEffect(() => {
    if (!dayKigakuKey) return;
    let alive = true;
    /* 暦エンジンはここで初めて読む。判定に要る値が揃った人にだけ、
       揃った時点で読み込む。 */
    import("@/lib/dayKigakuClient").then(({ computeDayKigaku }) => {
      if (!alive) return;
      setDayKigakuState({
        key: dayKigakuKey,
        value: computeDayKigaku({
          birthDate,
          targetDate,
          baseLat,
          baseLon,
          tenchusatsuMode,
          involuntaryMove,
          directionFilterMode,
          useClassical,
        }),
      });
    });
    return () => {
      alive = false;
    };
  }, [
    dayKigakuKey,
    birthDate,
    targetDate,
    baseLat,
    baseLon,
    tenchusatsuMode,
    involuntaryMove,
    directionFilterMode,
    useClassical,
  ]);
  const dayKigaku =
    dayKigakuKey !== "" && dayKigakuState.key === dayKigakuKey
      ? dayKigakuState.value
      : undefined;

  /** 方位ごとの街の統計（e-Stat）。届いたら方位の一覧に街の数を入れる。 */
  const [housing, setHousing] = useState<HousingStatsData | null>(null);
  const townCounts = useMemo(
    () => countByDirection(housing?.directions ?? []),
    [housing],
  );

  /**
   * 方位ごとの「その日の段階」と「その方位にある街の数」。判定を出せない
   * ときは空（置くだけで暦エンジンを読む部品なので、行が無ければ置かない）。
   */
  const directionTierRows = useMemo<DirectionTierRow[]>(() => {
    if (!dayKigaku) return [];
    return ALL_DIRECTIONS.map((d) => {
      const cell = dayKigaku.byDirection[d];
      return {
        direction: d,
        directionLabel: cell?.directionLabel ?? DIRECTION_LABELS[d],
        tier: cell?.tier ?? "",
        blocked: cell?.blocked ?? false,
        count: townCounts[d],
      };
    });
  }, [dayKigaku, townCounts]);

  /**
   * 調べている地点（SpotVerdict が決めた点）。地図のピンに使う。
   * 住所を入れて「調べる」を押した時点で立つ。
   */
  const [spotPin, setSpotPin] = useState<{
    lat: number;
    lon: number;
    name: string;
  } | null>(null);
  /* ?candidate= で開いた直後か。地図を候補へ 1 度寄せるための印 */
  const openedCandidate = useRef(false);
  const onSpotTargetChange = useCallback(
    (
      target: { lat: number; lon: number; name: string } | null,
      fromMap: boolean,
    ) => {
      setSpotPin(target);
      /*
        調べた地点は目的地として端末に覚える（lib/destinationSetting。
        クラウドには送らない）。/profile・今日の方位と時刻と同じ置き場
        なので、ここで住所を調べれば他の頁の目的地にもなり、開き直しても
        消えない（利用者の「再設定しなくてもいいように」）。消したときは
        目的地を消さない（入力欄を直しただけで目的地が飛ばないように）。
      */
      if (target) {
        writeDestination({
          lat: target.lat,
          lon: target.lon,
          label: target.name,
        });
      }
      /* 入力欄から決めた点は地図をそこへ寄せる（寄せないと、畳まれた
         地図の外にピンが立って見えない）。地図のクリックは寄せ直さない */
      /* 保存した候補を開いたときは、地図のクリックではなくても寄せる
         （候補は inputSource が "pin" で fromMap になる）。1 度だけ */
      if (target && (!fromMap || openedCandidate.current)) {
        openedCandidate.current = false;
        patch({
          mapCenter: [target.lat, target.lon],
          mapFocusKind: "spot",
          openOverview: false,
        });
      }
    },
    [patch],
  );
  /** 地図でクリックされた地点。seq は同じ場所の押し直しを区別する。 */
  const [spotRequest, setSpotRequest] = useState<{
    lat: number;
    lon: number;
    seq: number;
    name?: string;
    source?: GeocodeSource | null;
    note?: string;
  } | null>(null);
  /*
    開いたとき、覚えていた目的地があれば調べる地点として戻す。
    保存済み候補（?candidate=）を開いているときは、そちらが勝つので戻さない。
  */
  useEffect(() => {
    if (readPageQuery().has("candidate")) {
      /* 保存した候補の「現在の条件で再判定」から来た人。札は左の列の
         4 番目にあり、頁の頭に着地すると何も起きていないように見える
         （狭い画面では 1 画面以上下）。札まで送る。地図は候補が読めた
         ときに onSpotTargetChange が寄せる */
      openedCandidate.current = true;
      requestAnimationFrame(() =>
        document
          .getElementById("arb-spot-section")
          ?.scrollIntoView?.({ behavior: "smooth", block: "start" }),
      );
      return;
    }
    const dest = readDestination();
    if (dest.lat === null || dest.lon === null) return;
    const { lat, lon } = dest;
    const timer = window.setTimeout(
      () =>
        setSpotRequest({
          lat,
          lon,
          seq: 1,
          name: dest.label || undefined,
          source: null,
          note: "前回調べた地点を戻しました。別の場所は入力欄か地図から。",
        }),
      0,
    );
    return () => window.clearTimeout(timer);
  }, []);

  const basePlace = useMemo(
    () =>
      hasBaseLocation ? nearestMunicipality(baseLatNum, baseLonNum) : null,
    [hasBaseLocation, baseLatNum, baseLonNum],
  );
  const basePlaceLabel = nearestPlaceLabel(basePlace);
  /* 出発地が1都3県で、かつ全国検索（radiusKm === null）でないときだけハコブを出す */
  const hakobuOffer =
    radiusKm !== null ? hakobuOfferForPref(basePlace?.pref) : undefined;

  const selectedDirectionLabel = ALL_DIRECTIONS.some(
    (d) => d === selectedDirection,
  )
    ? DIRECTION_LABELS[selectedDirection as (typeof ALL_DIRECTIONS)[number]]
    : null;

  const tenchusatsuEntry = TENCHUSATSU_MODES.find(
    (m) => m.id === tenchusatsuMode,
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-theme-accent-soft via-background to-theme-gold-soft text-ink p-4 md:p-8 font-sans">
      {/* 地図と一覧を左右に並べる画面なので、余った幅はそのまま地図の
          描画面積になる（CLAUDE.md 3 節「頁の横幅」）。 */}
      <div className="max-w-[2560px] mx-auto space-y-6">
        <div className="bg-theme-surface backdrop-blur-xl border border-theme-border p-6 rounded-3xl shadow-xl shadow-accent/12 dark:shadow-black/20">
          <h1 className="text-xl font-bold font-serif text-ink flex items-center gap-2">
            <Compass className="w-6 h-6 text-amber-500 dark:text-theme-gold dark:text-theme-gold" />
            {coreRouteLabel("/relocation/arbitrage")}
          </h1>
          <p className="text-ink-muted mt-1 text-xs max-w-[70ch] leading-relaxed">
            いま住んでいる場所から見た八方位の吉凶と、それぞれの方位にある市区町村の家賃の水準・空き家率を並べます。物件の掲載は出しません。
          </p>
          {state !== null ? (
            <dl
              aria-label="選択中の街探し条件"
              aria-live="polite"
              className="mt-3 flex flex-wrap gap-2 text-xs"
            >
              <div className="rounded-full border border-theme-gold/60 bg-theme-gold-soft/30 px-3 py-1.5">
                <dt className="inline text-ink-muted">起点：</dt>
                <dd className="inline font-bold text-ink">
                  {basePlaceLabel || "地域を確認中"}
                </dd>
              </div>
              <div className="rounded-full border border-theme-gold/60 bg-theme-gold-soft/30 px-3 py-1.5">
                <dt className="inline text-ink-muted">方位：</dt>
                <dd className="inline font-bold text-ink">
                  {selectedDirectionLabel || "全方位"}
                </dd>
              </div>
              <div className="rounded-full border border-theme-gold/60 bg-theme-gold-soft/30 px-3 py-1.5">
                <dt className="inline text-ink-muted">対象日：</dt>
                <dd className="inline font-bold text-ink">
                  {targetDate || "未設定"}
                </dd>
              </div>
            </dl>
          ) : null}
          <div className="mt-3 space-y-2">
            <OriginLinks
              arbitrage
              origin={coordinateOrigin(baseLat, baseLon) ?? TOKYO_ORIGIN}
            />
            <p className="text-xs text-ink-muted">
              閲覧用の起点を切り替えます。未設定時は東京からの街と家賃を表示します。
              {!birthDate ? "生年月日を入れると吉凶が付きます。" : ""}
            </p>
          </div>
          {/* どのプロフィールで方位を出しているかを頭に 1 行 */}
          <ActiveProfileBadge purpose="方位の吉凶と街の並び" className="mt-3" />
          <p className="mt-3 text-xs leading-relaxed text-ink-muted max-w-[70ch]">
            {"日を決めるのが先です。いつなら動けるかは "}
            <Link
              href="/calendar"
              className="inline-flex min-h-[24px] items-center font-bold underline text-accent hover:text-accent"
            >
              引越しの日取りを選ぶ
            </Link>
            {" や "}
            <Link
              href="/houi/planner"
              className="inline-flex min-h-[24px] items-center font-bold underline text-accent hover:text-accent"
            >
              吉方位取りを計画する
            </Link>
            {" で見て、その日に開いている方位の街をここで見ます。"}
          </p>
          {/* 頁の中の行き先。住所の欄は左の列の 4 番目で、狭い画面では
              設定・方位の一覧・街の一覧を全部通り過ぎないと届かない
              （利用者の依頼 2026-10-05。住所から調べる人が最初に探す
              のはこの欄）。器の id は各節に元からある */}
          <nav
            aria-label="この頁の中"
            className="mt-3 flex flex-wrap gap-2 text-xs"
          >
            {(
              [
                ["#arb-spot-section", "住所・物件URLから調べる"],
                ["#arb-towns-section", "方位ごとの街"],
                ["#candidate-location-map", "地図"],
              ] as const
            ).map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="inline-flex min-h-[24px] items-center rounded-full border border-theme-border dark:border-theme-border dark:border-theme-border bg-theme-surface px-3 font-bold text-ink hover:bg-stone-100 dark:hover:bg-theme-subtle dark:hover:bg-theme-subtle"
              >
                {label}
              </a>
            ))}
          </nav>
        </div>

        {/* 対象日・盤・絞り込みの見方・目的。他の頁と同じ設定バー。 */}
        <div id="arb-config">
          <MetaphysicalConfigBar
            onConfigChange={(c) => {
              patch({
                targetDate: c.targetDate,
                useClassical: c.useClassicalBoard,
                directionFilterMode: c.directionFilterMode,
                ...(c.birthDate ? { birthDate: c.birthDate } : {}),
              });
            }}
          />
        </div>

        {/* 細かな出発地の登録は任意。閲覧用の都市リンクとは分ける。 */}
        {settingsLoaded && state !== null && (
          <div className="rounded-3xl border border-amber-200 dark:border-theme-border dark:border-theme-border bg-amber-50 dark:bg-theme-gold-soft dark:bg-theme-gold-soft p-5 space-y-3">
            <h2 className="text-sm font-bold text-amber-900 dark:text-theme-gold dark:text-theme-gold">
              出発地を詳しく選ぶ（プロフィールに保存）
            </h2>
            <p className="text-xs text-amber-800 dark:text-theme-gold dark:text-theme-gold leading-relaxed max-w-[70ch]">
              市区町村を選ぶと、登録済みの出発地も更新します。閲覧だけなら上の都市ボタンを使えます。
            </p>
            <fieldset disabled={originBusy}>
              <OriginChooser onPick={(origin) => void pickOrigin(origin)} />
            </fieldset>
            {originBusy && <p role="status">出発地を調べています…</p>}
            {originError && <p role="alert">{originError}</p>}
            {!birthDate && (
              <p className="text-xs text-amber-800 dark:text-theme-gold dark:text-theme-gold">
                生年月日は未設定です。
                <a
                  href="#arb-config"
                  className="underline"
                  onClick={() => {
                    window.dispatchEvent(new Event("metaphysical-config-open"));
                  }}
                >
                  設定バーを開く
                </a>
              </p>
            )}
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-5 items-stretch">
          {/* 左: 条件と街の一覧 */}
          <div className="w-full lg:w-[36%] xl:w-[32%] space-y-4">
            {hasBaseLocation && (
              <ArbitrageSidebarSection
                title="出発地と範囲"
                summary={
                  basePlaceLabel
                    ? `${basePlaceLabel} / ${radiusKm === null ? "全国" : `${radiusKm}km`}`
                    : "未設定"
                }
              >
                <PlaceInput
                  label="いま住んでいるところ"
                  lat={baseLatNum}
                  lon={baseLonNum}
                  onChange={setBase}
                  onUseCurrentLocation={useCurrentLocation}
                  help="方位はここから測ります。"
                />
                {basePlace && (
                  <p className="text-xs leading-relaxed text-ink-muted">
                    <Link
                      href={`/houi/area/${basePlace.code}`}
                      className="inline-flex min-h-[24px] items-center font-bold underline text-accent hover:text-accent"
                    >
                      {`${basePlace.pref}${basePlace.city}のページ`}
                    </Link>
                    {
                      " には、方位ごとの街と募集を見に行く導線（各社のサイト）があります。"
                    }
                  </p>
                )}
              </ArbitrageSidebarSection>
            )}

            {hakobuOffer ? (
              <AffiliatePlacement offer={hakobuOffer} variant="compact" />
            ) : null}

            {/* 天中殺の扱い。年天中殺は 2 年続くため、厳格な扱いだと
                その間はどの方位・どの日も動けない判定になる（既定は弱める）。流派で違うので
                選べるようにしてある（時期ツールと同じ選択肢）。 */}
            {hasBaseLocation && (
              <details
                open={state?.detailsOpen}
                onToggle={(event) => {
                  const open = event.currentTarget.open;
                  if (open !== state?.detailsOpen) patch({ detailsOpen: open });
                }}
                className="rounded-3xl border border-theme-border dark:border-theme-border dark:border-theme-border bg-theme-surface p-4 space-y-3"
              >
                <summary className="cursor-pointer text-sm font-bold">
                  詳しい条件
                </summary>
                <div className="space-y-1">
                  <label
                    htmlFor="towns-radius"
                    className="text-xs font-semibold text-ink-muted block"
                  >
                    どこまでの街を見るか
                  </label>
                  <select
                    id="towns-radius"
                    value={radiusKm === null ? "all" : String(radiusKm)}
                    onChange={(e) => {
                      const v = radiusFromText(e.target.value);
                      if (v === undefined) return;
                      patch({ radiusKm: v });
                      void saveSettings({
                        radius_km: v === null ? "all" : String(v),
                      });
                    }}
                    className="w-full min-h-[36px] px-3 py-2 bg-theme-surface border border-theme-border dark:border-theme-border rounded-xl text-xs outline-none focus:border-accent"
                  >
                    {RADIUS_OPTIONS.map((o) => (
                      <option
                        key={o.label}
                        value={o.value === null ? "all" : String(o.value)}
                      >
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <select
                  aria-label="天中殺の扱い"
                  value={tenchusatsuMode}
                  onChange={(e) => {
                    if (isTenchusatsuMode(e.target.value))
                      patch({ tenchusatsuMode: e.target.value });
                  }}
                  className="w-full min-h-[36px] px-3 py-2 bg-theme-surface border border-theme-border dark:border-theme-border rounded-xl text-xs outline-none focus:border-accent"
                >
                  {TENCHUSATSU_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {tenchusatsuEntry?.description ?? ""}
                </p>
                <label className="flex min-h-[24px] items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={involuntaryMove}
                    onChange={(e) =>
                      patch({ involuntaryMove: e.target.checked })
                    }
                  />
                  転勤などやむを得ない移動（天中殺の影響を受けないとする立場）
                </label>
              </details>
            )}

            {/* どの方位が動ける方位で、そこに街がいくつあるか。
                行が空（判定を出せない）のときは置かない。置くだけで
                その塊（honmeiYear → 暦エンジン）を取りに行く（#883）。 */}
            {directionTierRows.length > 0 && (
              <DirectionTierOverview
                rows={directionTierRows}
                selectedDirection={selectedDirection}
                onSelectDirection={(dir) => patch({ selectedDirection: dir })}
                birthDate={birthDate}
              />
            )}

            {/* 方位ごとの街（e-Stat の市区町村の統計）。判定があれば開いている
                方位の順に並び、段階の札が付く。方位の切り方は地図と同じ
                （#1297・#1298）。 */}
            <div
              id="arb-towns-section"
              className="scroll-mt-4 rounded-3xl border border-theme-border dark:border-theme-border dark:border-theme-border bg-theme-surface p-4 space-y-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-bold text-ink">方位ごとの街</h2>
                {selectedDirectionLabel && (
                  <button
                    type="button"
                    onClick={() => patch({ selectedDirection: "ALL" })}
                    className="min-h-[24px] text-xs font-bold text-accent underline"
                  >
                    {`${selectedDirectionLabel}だけ表示中 — 全方位に戻す`}
                  </button>
                )}
              </div>
              {kigakuUnavailableReason && hasBaseLocation && (
                <p className="text-xs leading-relaxed text-amber-800 dark:text-theme-gold dark:text-theme-gold">
                  {`${kigakuUnavailableReason}。それまでは八方位の順に並べます。`}
                </p>
              )}
              <HousingStatsByDirection
                lat={baseLatNum}
                lon={baseLonNum}
                radiusKm={radiusKm}
                hasBase={hasBaseLocation}
                nodeMapping={nodeMappingForBoard(useClassical)}
                verdicts={dayKigaku?.byDirection}
                selectedDirection={selectedDirection}
                onData={setHousing}
                /* 街の名前は「出発地から見たこの街」を調べる口。市区町村
                   ページへ飛ぶと起点がその街に入れ替わる（2026-09-24 の
                   指摘）。地図も寄せ、結果の札まで画面を送る */
                onInspectTown={(town) => {
                  setSpotRequest((prev) => ({
                    lat: town.lat,
                    lon: town.lon,
                    name: town.name,
                    seq: (prev?.seq ?? 0) + 1,
                  }));
                  patch({
                    mapCenter: [town.lat, town.lon],
                    mapFocusKind: "spot",
                  });
                  requestAnimationFrame(() =>
                    document
                      .getElementById("arb-spot-section")
                      ?.scrollIntoView?.({
                        behavior: "smooth",
                        block: "start",
                      }),
                  );
                }}
              />
            </div>

            {/* 一覧に無い場所の判定。これから内見に行く先などを、画面を
                移らずに確かめる。判定は dayKigaku の段階をそのまま使う。
                地図のクリックがここへ届くので、畳める札には入れない
                （畳んだままだと押した結果が見えない）。 */}
            <div
              id="arb-spot-section"
              className="scroll-mt-4 rounded-3xl border border-theme-border dark:border-theme-border dark:border-theme-border bg-theme-surface p-4 space-y-3"
            >
              <h2 className="text-sm font-bold text-ink">
                物件URL・住所から候補を検討
              </h2>
              <SpotVerdict
                candidateContext={{
                  birthDate,
                  targetDate,
                  baseLat,
                  baseLon,
                  tenchusatsuMode,
                  involuntaryMove,
                  directionFilterMode,
                  useClassical,
                }}
                baseLat={baseLatNum}
                baseLon={baseLonNum}
                useClassical={useClassical}
                dirKigaku={dayKigaku?.byDirection}
                kigakuUnavailableReason={kigakuUnavailableReason}
                requestedPoint={spotRequest}
                onTargetChange={onSpotTargetChange}
                onOpenMap={() =>
                  document
                    .getElementById("candidate-location-map")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
                /* 調べた地点と同じ方位に絞って「方位ごとの街」へ。住所を
                   1 つ調べた人が、同じ方位で他の街を見比べる口 */
                onBrowseDirection={(dir) => {
                  patch({ selectedDirection: dir });
                  document
                    .getElementById("arb-towns-section")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                /* 「× この地点を消す」は覚えていた目的地も消す。次に開いた
                   とき同じ点が戻ってこないように */
                onClearTarget={() =>
                  writeDestination({ lat: null, lon: null, label: "" })
                }
                onFocus={(lat, lon) => {
                  patch({
                    mapCenter: [lat, lon],
                    mapFocusKind: "spot",
                    openOverview: false,
                  });
                  document
                    .getElementById("candidate-location-map")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
              />
            </div>

            {/* 買う人向け。国交省の成約価格と地価公示を方位別に。 */}
            {hasBaseLocation && (
              <ArbitrageSidebarSection
                title="買うときの水準（成約価格・地価）"
                summary="国土交通省の公開データ"
              >
                {/* 方位の札は頁全体の絞り込みと同じ状態を使う（街の一覧・
                    方位ごとの内訳と揃える）。段階も同じ盤から借りる */}
                <TransactionsPanel
                  lat={baseLatNum}
                  lon={baseLonNum}
                  radiusKm={radiusKm}
                  hasBase={hasBaseLocation}
                  nodeMapping={nodeMappingForBoard(useClassical)}
                  verdicts={dayKigaku?.byDirection}
                  selectedDirection={selectedDirection}
                  onSelectDirection={(dir) => patch({ selectedDirection: dir })}
                />
                <LandPriceByDirection
                  lat={baseLatNum}
                  lon={baseLonNum}
                  radiusKm={radiusKm}
                  hasBase={hasBaseLocation}
                  nodeMapping={nodeMappingForBoard(useClassical)}
                />
              </ArbitrageSidebarSection>
            )}
          </div>

          {/* 右: 地図。扇形と県塗りは dayKigaku から。物件は描かない。 */}
          <div className="w-full lg:w-[64%] xl:w-[68%] shrink-0">
            <div
              id="candidate-location-map"
              className="scroll-mt-4 w-full h-[60vh] lg:h-[calc(100vh-220px)] min-h-[420px] lg:min-h-[600px] rounded-3xl overflow-hidden shadow-lg border border-theme-border dark:border-theme-border dark:border-theme-border relative bg-theme-subtle dark:bg-theme-subtle dark:bg-theme-subtle"
            >
              <ArbitrageMap
                baseLat={hasBaseLocation ? baseLatNum : mapCenter[0]}
                baseLon={hasBaseLocation ? baseLonNum : mapCenter[1]}
                mapCenter={mapCenter}
                useTrueNorth={useTrueNorth}
                layerMode={layerMode}
                radiusKm={radiusKm === null ? "all" : String(radiusKm)}
                keepWideView={state?.openOverview ?? false}
                prefKigaku={dayKigaku?.byPrefecture}
                dirKigaku={dayKigaku?.byDirection}
                kigakuUnavailableReason={kigakuUnavailableReason}
                onInspectSpot={(lat, lon) =>
                  setSpotRequest((prev) => ({
                    lat,
                    lon,
                    seq: (prev?.seq ?? 0) + 1,
                  }))
                }
                targetDate={targetDate}
                hasBase={hasBaseLocation}
                focusKind={mapFocusKind}
                spotPin={spotPin}
                useClassical={useClassical}
              />
            </div>
            <UserSpotLimitNote />
          </div>
        </div>
      </div>
    </div>
  );
}
