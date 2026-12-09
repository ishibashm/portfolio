"use client";

import React, { useState, useRef } from "react";
import dynamic from "next/dynamic";
import { Crosshair, Download, Box } from "lucide-react";
import { MagneticSpatialHUD } from "./MagneticSpatialHUD";
import { downloadKML } from "../utils/kmlExport";
import { nodeMappingForBoard } from "@/utils/directionGeo";
import {
  layerModeLabel,
  vectorsForLayerMode,
  type LayerMode,
} from "@/utils/directionStatus";
import { HIWA_EXPLANATION } from "@/utils/compatibleStars";

// Because Leaflet needs the window object, we must dynamically import it with ssr: false
const MagneticMapInner = dynamic(() => import("./MagneticMapInner"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-96 bg-theme-subtle border border-theme-border flex items-center justify-center font-mono text-xs text-ink-muted md:animate-pulse">
      地図を読み込んでいます…
    </div>
  ),
});

interface MapProps {
  lat: number;
  lon: number;
  declination: number | null;
  inclination: number | null;
  intensity: number | null;
  physicalLayers?: {
    yearLayer: Partial<Record<string, string>>;
    monthLayer: Partial<Record<string, string>>;
    dayLayer: Partial<Record<string, string>>;
    finalVectors: Record<string, string>;
    /** 土用殺の方位。札の語を「土用殺」に差し替えるためだけに使う。 */
    doyouSatsuDirection?: string | null;
  } | null;
  classicalLayers?: {
    yearLayer: Partial<Record<string, string>>;
    monthLayer: Partial<Record<string, string>>;
    dayLayer: Partial<Record<string, string>>;
    finalVectors: Record<string, string>;
    doyouSatsuDirection?: string | null;
  } | null;
  honmeiStar?: { physical: number; classical: number } | null;
  kpIndex?: number | null;
  ansLoad?: number;
  shieldCapacity?: number;
  hudLayers?: {
    terrain: boolean;
    weather: boolean;
    bio: boolean;
    hazard?: boolean;
  };
  toggleLayer?: (layer: "terrain" | "weather" | "bio" | "hazard") => void;
  activeLayerMode?: LayerMode;
  setActiveLayerMode?: (mode: LayerMode) => void;
  activeModel?: "physical" | "classical";
  useTrueNorth?: boolean;
  setUseTrueNorth?: (val: boolean) => void;
  targetLat?: number | null;
  targetLon?: number | null;
  onSelectTarget?: (lat: number, lon: number) => void;
  /** 強調表示する方位。ヒートマップで選んだ方位や目的地の方位を渡す。 */
  highlightDirection?: string | null;
}

export function TacticalMagneticMapComponent({
  lat,
  lon,
  declination,
  inclination,
  intensity,
  physicalLayers,
  classicalLayers,
  honmeiStar,
  kpIndex,
  ansLoad,
  shieldCapacity = 100,
  hudLayers = { terrain: true, weather: true, bio: true, hazard: false },
  toggleLayer,
  activeLayerMode = "final",
  setActiveLayerMode,
  activeModel = "physical",
  useTrueNorth: propsUseTrueNorth,
  setUseTrueNorth: propsSetUseTrueNorth,
  targetLat,
  targetLon,
  onSelectTarget,
  highlightDirection = null,
}: MapProps) {
  const [showHUD, setShowHUD] = useState(true);
  /** 帯の押し口（時間軸・層・基準・立体表示・KML・出発地）を開いているか。 */
  const [controlsOpen, setControlsOpen] = useState(false);
  const [localUseTrueNorth, localSetUseTrueNorth] = useState(false);
  const useTrueNorth =
    propsUseTrueNorth !== undefined ? propsUseTrueNorth : localUseTrueNorth;
  const setUseTrueNorth =
    propsSetUseTrueNorth !== undefined
      ? propsSetUseTrueNorth
      : localSetUseTrueNorth;
  const mapContainerRef = useRef<HTMLDivElement>(null);

  const isPhysical = activeModel === "physical";
  const activeLayers = isPhysical ? physicalLayers : classicalLayers;
  /* 時間軸の畳み方は directionStatus と共有する。以前はここに if の
     連鎖があり、年+月 などの組み合わせでは `{}` を返していた（HUD が
     空になる）。地図本体（MagneticMapInner）は statusForLayerMode で
     合成していたので、同じ部品の中で地図と HUD が食い違っていた。 */
  const activeVectors = React.useMemo(
    () =>
      activeLayers ? vectorsForLayerMode(activeLayers, activeLayerMode) : {},
    [activeLayers, activeLayerMode],
  );

  const borderColor = isPhysical
    ? "border-emerald-200 shadow-[0_0_15px_rgba(16,185,129,0.2)]"
    : "border-zinc-500/50 shadow-[0_0_15px_rgba(113,113,122,0.2)]";

  return (
    <div className={`w-full max-w-6xl mt-8 flex flex-col gap-4`}>
      {/* Map Container */}
      <div
        ref={mapContainerRef}
        className={`relative border ${borderColor} transition-all duration-500 shadow-2xl w-full flex flex-col h-[480px] md:h-[600px] lg:h-[700px]`}
      >
        <div className="absolute top-0 left-0 w-full p-2 z-10 bg-linear-to-b from-black/80 to-transparent pointer-events-none flex flex-col items-start gap-1">
          <div className="flex items-start gap-2 w-full">
            <Crosshair
              size={14}
              className="text-blue-700 md:animate-pulse mt-1"
            />
            {/* 右上の「地図」（MagneticMapInner）のぶん、lg 未満は右を空ける */}
            <div className="flex flex-col w-full min-w-0 pr-20 lg:pr-0">
              {/*
                見出しは**この地図が実際に出しているもの**を言う。

                以前は「[稼働環境] 地磁気・太陽風ベクター観測」だった。
                **地磁気も太陽風も、この地図は表示していない**（出している
                のは出発地から見た八方位の扇形と、その吉凶）。何ができる
                地図なのか読んでも分からず、疑似物理の言い方を増やさない
                という決め（CLAUDE.md 4 節）にも触れていた。

                `uppercase` と `font-mono` も外す。日本語に効かないうえ、
                計器の表示めいた見た目が「測っている」という誤解を足す。
              */}
              <h2 className="text-xs font-bold tracking-wide text-ink drop-shadow-md">
                目的地の方位
              </h2>

              {/*
                既定は 1 行。いま選んでいる時間軸と基準だけを出し、押し口は
                「設定」で開く。

                以前は時間軸 7 つ・層 4 つ・基準・立体表示・KML・出発地の札を
                常に全部並べていて、400px では **4 段**に折れ、地図の上
                4 分の 1 を帯が占めていた（docs/improvement-backlog.md 28 節
                の実測）。押す回数で言えば、時間軸を変える人より地図を見る
                人のほうが多い。**機能は 1 つも削っていない**（KML も残す）。
                開いたときの中身は以前と同じボタン。
              */}
              <div className="pointer-events-auto mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink">
                <span>
                  時間軸: <b>{layerModeLabel(activeLayerMode)}</b>
                </span>
                <span>
                  基準: <b>{useTrueNorth ? "真北" : "磁北"}</b>
                </span>
                <button
                  type="button"
                  onClick={() => setControlsOpen((v) => !v)}
                  aria-expanded={controlsOpen}
                  className="inline-flex min-h-[24px] items-center px-2 rounded-sm border border-theme-border bg-theme-surface hover:bg-stone-100 text-ink font-bold"
                >
                  {controlsOpen ? "設定を閉じる ▴" : "設定 ▾"}
                </button>
              </div>

              {controlsOpen && (
                <div className="flex flex-col items-start gap-1.5 mt-1.5 w-full">
                  {/* Layer Mode Switcher with Combinations */}
                  <div className="pointer-events-auto flex items-center mt-1.5 bg-theme-surface border border-theme-border rounded-sm overflow-hidden text-[10px] font-mono flex-wrap max-w-full">
                    <span className="px-1.5 py-1 text-[10px] text-ink-muted bg-theme-surface border-r border-theme-border">
                      時間軸:
                    </span>
                    <button
                      onClick={() =>
                        setActiveLayerMode && setActiveLayerMode("final")
                      }
                      className={`inline-flex min-h-[24px] items-center justify-center px-2 py-1 transition-colors ${activeLayerMode === "final" || !activeLayerMode ? "bg-emerald-50 text-emerald-700 font-bold" : "text-ink-muted hover:text-ink"} border-r border-theme-border cursor-pointer`}
                    >
                      🪐 全統合(年+月+日)
                    </button>
                    <button
                      onClick={() =>
                        setActiveLayerMode && setActiveLayerMode("year_month")
                      }
                      className={`inline-flex min-h-[24px] items-center justify-center px-2 py-1 transition-colors ${activeLayerMode === "year_month" ? "bg-purple-50 text-purple-700 font-bold" : "text-ink-muted hover:text-ink"} border-r border-theme-border cursor-pointer`}
                    >
                      📅 年+月
                    </button>
                    <button
                      onClick={() =>
                        setActiveLayerMode && setActiveLayerMode("month_day")
                      }
                      className={`inline-flex min-h-[24px] items-center justify-center px-2 py-1 transition-colors ${activeLayerMode === "month_day" ? "bg-blue-50 text-blue-700 font-bold" : "text-ink-muted hover:text-ink"} border-r border-theme-border cursor-pointer`}
                    >
                      🌓 月+日
                    </button>
                    <button
                      onClick={() =>
                        setActiveLayerMode && setActiveLayerMode("year_day")
                      }
                      className={`inline-flex min-h-[24px] items-center justify-center px-2 py-1 transition-colors ${activeLayerMode === "year_day" ? "bg-amber-50 text-amber-700 font-bold" : "text-ink-muted hover:text-ink"} border-r border-theme-border cursor-pointer`}
                    >
                      ☀️ 年+日
                    </button>
                    <button
                      onClick={() =>
                        setActiveLayerMode && setActiveLayerMode("year")
                      }
                      className={`inline-flex min-h-[24px] items-center justify-center px-2 py-1 transition-colors ${activeLayerMode === "year" ? "bg-indigo-50 text-accent font-bold" : "text-ink-muted hover:text-ink"} border-r border-theme-border cursor-pointer`}
                    >
                      年
                    </button>
                    <button
                      onClick={() =>
                        setActiveLayerMode && setActiveLayerMode("month")
                      }
                      className={`inline-flex min-h-[24px] items-center justify-center px-2 py-1 transition-colors ${activeLayerMode === "month" ? "bg-purple-50 text-purple-700 font-bold" : "text-ink-muted hover:text-ink"} border-r border-theme-border cursor-pointer`}
                    >
                      月
                    </button>
                    <button
                      onClick={() =>
                        setActiveLayerMode && setActiveLayerMode("day")
                      }
                      className={`inline-flex min-h-[24px] items-center justify-center px-2 py-1 transition-colors ${activeLayerMode === "day" ? "bg-cyan-50 text-cyan-700 font-bold" : "text-ink-muted hover:text-ink"} cursor-pointer`}
                    >
                      日
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {/*
                      層の切り替え（地形・宇宙天気・本命星・災害域）。

                      以前は `hidden lg:flex` で、**携帯では押せなかった**。
                      帯が常時表示だった頃の幅の都合で、理由はどこにも
                      書かれていない。#1338 で帯を「設定」に畳んだので幅の
                      都合は無くなった。災害域（洪水・土砂）は携帯で現地を
                      見ながら使う層なので、全幅で出す。
                    */}
                    <div className="pointer-events-auto flex items-center bg-theme-surface border border-theme-border p-0.5 rounded-sm mr-2">
                      <button
                        onClick={() => toggleLayer?.("terrain")}
                        className={`px-1.5 py-0.5 text-[10px] font-mono border-r border-theme-border transition-colors ${hudLayers.terrain ? "text-blue-700 bg-blue-500/10" : "text-ink-muted"}`}
                        title="地形の陰影を重ねる"
                      >
                        地形
                      </button>
                      <button
                        onClick={() => toggleLayer?.("weather")}
                        className={`px-1.5 py-0.5 text-[10px] font-mono border-r border-theme-border transition-colors ${hudLayers.weather ? "text-amber-700 bg-amber-500/10" : "text-ink-muted"}`}
                        title="宇宙天気（Kp 指数）の注意帯を重ねる"
                      >
                        宇宙天気
                      </button>
                      <button
                        onClick={() => toggleLayer?.("bio")}
                        className={`px-1.5 py-0.5 text-[10px] font-mono transition-colors ${hudLayers.bio ? "text-purple-700 bg-purple-500/10" : "text-ink-muted"}`}
                        title="本命星から見た個人の吉凶の線を重ねる"
                      >
                        本命星
                      </button>
                      <button
                        onClick={() => toggleLayer?.("hazard")}
                        className={`px-1.5 py-0.5 text-[10px] font-mono transition-colors border-l border-theme-border ${hudLayers.hazard ? "text-red-700 bg-red-500/10 font-bold" : "text-ink-muted"}`}
                        title="洪水と土砂災害の想定区域を重ねる（出典: ハザードマップポータルサイト）"
                      >
                        災害域
                      </button>
                    </div>
                    <button
                      onClick={() => setUseTrueNorth(!useTrueNorth)}
                      className={`pointer-events-auto bg-theme-surface hover:bg-stone-100 text-ink-muted px-2 py-1 flex items-center gap-1 text-[11px] font-bold font-mono tracking-wider border rounded-sm transition-colors ${useTrueNorth ? "border-emerald-500 text-emerald-700" : "border-blue-500 text-blue-700"}`}
                      title="Toggle True/Magnetic North Base"
                    >
                      基準: {useTrueNorth ? "真北" : "磁北"}
                    </button>
                    <button
                      onClick={() => setShowHUD(!showHUD)}
                      className={`pointer-events-auto bg-theme-surface hover:bg-stone-100 text-ink-muted px-2 py-1 hidden sm:flex items-center gap-1 text-[11px] uppercase font-mono tracking-wider border rounded-sm transition-colors ${showHUD ? "border-blue-500 text-blue-700" : "border-theme-border"}`}
                      title="磁力線の立体表示を出す・しまう"
                    >
                      <Box size={10} />
                      立体表示: {showHUD ? "出す" : "しまう"}
                    </button>
                    <button
                      onClick={() =>
                        downloadKML(
                          lat,
                          lon,
                          declination || 0,
                          useTrueNorth,
                          activeVectors as Record<string, string>,
                          nodeMappingForBoard(!isPhysical),
                          hudLayers,
                        )
                      }
                      className="pointer-events-auto bg-theme-surface hover:bg-stone-100 text-ink-muted px-2 py-1 flex items-center gap-1 text-[11px] uppercase font-mono tracking-wider border border-theme-border rounded-sm transition-colors"
                    >
                      <Download size={10} />
                      KML で書き出す
                    </button>
                  </div>
                  <div className="text-[10px] font-mono text-ink-muted text-right bg-theme-surface/70 px-1 py-0.5 border border-theme-border">
                    出発地: {lat.toFixed(4)}N, {lon.toFixed(4)}E<br />
                    出発地の偏角: {declination ? declination.toFixed(2) : "--"}°
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="w-full h-full relative z-0 flex grow min-h-0 overflow-hidden bg-theme-surface">
          {/* Model Indicator Watermark */}
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10 opacity-[0.03]">
            <div
              className={`text-6xl md:text-8xl font-black uppercase tracking-tighter -rotate-12 ${isPhysical ? "text-emerald-700" : "text-ink-muted"}`}
            >
              {isPhysical ? "物理モデル" : "古典暦モデル"}
            </div>
          </div>

          {/* HUD Label Top Left */}
          <div className="absolute top-16 left-2 pointer-events-none z-10">
            <div
              className={`px-2 py-1 text-[10px] font-mono font-bold tracking-widest uppercase border backdrop-blur-sm shadow-lg ${isPhysical ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-theme-surface text-ink-muted border-zinc-500/50"}`}
            >
              {isPhysical ? "▶ 物理モデル" : "▶ 古典暦モデル"}
            </div>
          </div>
          <MagneticMapInner
            lat={lat}
            lon={lon}
            declination={declination || 0}
            intensity={intensity || 50000}
            vectors={
              isPhysical
                ? physicalLayers?.finalVectors
                : classicalLayers?.finalVectors
            }
            layers={isPhysical ? physicalLayers : classicalLayers}
            doyouSatsuDirection={activeLayers?.doyouSatsuDirection ?? null}
            honmeiStar={honmeiStar}
            kpIndex={kpIndex}
            ansLoad={ansLoad}
            hudLayers={hudLayers}
            activeLayerMode={activeLayerMode}
            useTrueNorth={useTrueNorth}
            onSelectTarget={onSelectTarget}
            targetLat={targetLat}
            targetLon={targetLon}
            nodeMapping={nodeMappingForBoard(!isPhysical)}
            highlightDirection={highlightDirection}
          />
        </div>

        {/* 3D HUD Overlay */}
        <div
          className={`hidden sm:block absolute bottom-2 left-2 z-20 pointer-events-auto transition-all duration-500 translate-y-0 ${showHUD ? "opacity-100 scale-100" : "opacity-0 scale-90 translate-y-4 pointer-events-none"}`}
        >
          <MagneticSpatialHUD
            declination={declination || 0}
            inclination={inclination || 0}
            kpIndex={kpIndex || 0}
            shieldCapacity={shieldCapacity}
            size={180}
          />
        </div>
      </div>
      {/* Theoretical Info Panel -> Compact Algorithm Info */}
      <details className="mt-4 bg-theme-surface border border-theme-border text-[10px] font-mono text-ink-muted w-full group">
        <summary className="p-3 cursor-pointer hover:bg-theme-surface list-none flex items-center justify-between uppercase tracking-widest font-bold">
          <div className="flex items-center gap-2">
            <span className="text-red-700 blur-[0.5px]">◆</span>
            吉凶方位の分析ロジック（空間ベクトル）
          </div>
          <span className="group-open:rotate-180 transition-transform text-ink-muted">
            ▼
          </span>
        </summary>
        <div className="p-3 sm:p-4 border-t border-theme-border grid grid-cols-1 md:grid-cols-4 gap-3 bg-theme-surface/70 text-xs leading-relaxed font-sans">
          <div className="p-2 sm:p-3 border border-red-200 rounded-sm">
            <strong className="text-red-600 block mb-1 font-mono uppercase">
              ◆ 1. 凶殺ベクトル (NOISE)
            </strong>
            <p className="text-ink-muted text-justify mt-1">
              地図上の
              <strong className="text-red-700 font-bold">赤い破線</strong>や
              <strong className="text-fuchsia-700 font-bold">紫の複破線</strong>
              は、凶方位（五黄殺・暗剣殺などの環境の凶と、本命殺などあなたの本命星から見た凶）です。九星気学では引越しや長期滞在で避けるべき方位とされます。
            </p>
          </div>
          <div className="p-2 sm:p-3 border border-yellow-900/30 rounded-sm">
            <strong className="text-yellow-700 block mb-1 font-mono uppercase">
              ◆ 2. 天中殺 (VOID)
            </strong>
            <p className="text-ink-muted text-justify mt-1">
              <strong className="text-yellow-700 font-bold">黄色の点線</strong>
              は、あなたの天中殺（空亡）の十二支に当たる方向です。伝統的に、この期間・方位での大きな決断は避けるとされるため、当サイトでは保留を勧める表示にしています。
            </p>
          </div>
          <div className="p-2 sm:p-3 border border-emerald-200 rounded-sm">
            <strong className="text-emerald-700 block mb-1 font-mono uppercase">
              ◆ 3. 最適化ゾーン (OPTIMAL)
            </strong>
            <p className="text-ink-muted text-justify mt-1">
              <strong className="text-emerald-700 font-bold">緑の実線</strong>
              は、年・月・日のどの盤でも凶が無く、あなたの本命星と相生・比和になる「大吉方位」です。九星気学で最も良いとされる組み合わせで、条件が厳しいため表示されない日も多くあります。
              {HIWA_EXPLANATION}
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}

export const TacticalMagneticMap = React.memo(TacticalMagneticMapComponent);
