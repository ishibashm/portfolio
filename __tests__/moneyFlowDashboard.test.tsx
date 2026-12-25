import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  MONEY_FLOW_EVENTS,
  MoneyFlowDashboard,
  MoneyFlowHomeMini,
  moneyFlowEventWindow,
  transformMoneyFlowPoints,
} from "@/components/bunseki/MoneyFlowDashboard";
import { JAPAN_MONEY_FLOW } from "@/data/japanMoneyFlow";
import {
  burdenRatio,
  futureCost,
  monthlyMortgagePayment,
  priceIncomeRatio,
  totalRentCost,
} from "@/lib/bunseki/lifeCalculators";
import {
  corporateLaborSharePct,
  corporatePersonnelCost,
  privateBusinessLoans100MYen,
} from "@/lib/bunseki/officialMacroCalculations";

describe("日本のお金の流れ", () => {
  it("公的系列を表示し、占いと統計を混ぜない", () => {
    render(<MoneyFlowDashboard />);
    expect(
      screen.getByRole("heading", { name: "日本のお金の流れ" }),
    ).toBeInTheDocument();
    expect(screen.getByText("民間企業向け貸出")).toBeInTheDocument();
    expect(screen.queryByText("欠測（補完なし）")).not.toBeInTheDocument();
    expect(screen.getByText(/因果関係とは限りません/)).toBeInTheDocument();
    expect(
      screen.getByText(/融資・投資の個別助言ではありません/),
    ).toBeInTheDocument();
  });

  it("実額・前年比・基準年100を実測点から変換する", () => {
    const cpi = JAPAN_MONEY_FLOW.find((series) => series.id === "cpi")!;
    const index = transformMoneyFlowPoints(cpi, "5", "index");
    const yoy = transformMoneyFlowPoints(cpi, "5", "yoy");
    expect(index[0].value).toBe(100);
    expect(yoy.length).toBeGreaterThan(0);
    expect(yoy.every((point) => Number.isFinite(point.value))).toBe(true);
  });

  it("前年比は前年の同じ観測期間がある点だけを使う", () => {
    const m2 = JAPAN_MONEY_FLOW.find((series) => series.id === "m2")!;
    const cash = JAPAN_MONEY_FLOW.find(
      (series) => series.id === "cash-deposits",
    )!;
    const assets = JAPAN_MONEY_FLOW.find(
      (series) => series.id === "household-assets",
    )!;

    const m2Yoy = transformMoneyFlowPoints(m2, "5", "yoy");
    expect(m2Yoy.at(-1)?.date).toBe("2026-03");
    expect(m2Yoy.at(-1)?.value).toBeCloseTo(
      (1279.5037 / 1254.6086 - 1) * 100,
      8,
    );
    expect(m2Yoy.some((point) => point.date === "2026-11")).toBe(false);

    for (const series of [cash, assets]) {
      const yoy = transformMoneyFlowPoints(series, "5", "yoy");
      expect(yoy.at(-1)?.date).toBe("2025-12");
      expect(yoy.some((point) => point.date === "2026-09")).toBe(false);
    }
  });

  it("単位が合わない系列をGDP比にしない", () => {
    const income = JAPAN_MONEY_FLOW.find(
      (series) => series.id === "disposable-income",
    )!;
    expect(transformMoneyFlowPoints(income, "all", "gdp")).toEqual([]);
  });

  it("日銀の公表内訳から民間企業向け貸出を再現する", () => {
    const hundredMillionYen = privateBusinessLoans100MYen({
      total: 6_663_897,
      localGovernment: 305_951,
      personalNonBusiness: 1_731_997,
      overseasYenLoans: 163_297,
    });
    expect(hundredMillionYen).toBe(4_462_652);
    expect(hundredMillionYen / 10_000).toBe(446.2652);

    const loans = JAPAN_MONEY_FLOW.find(
      (series) => series.id === "private-loans",
    )!;
    expect(loans.unit).toBe("兆円（期末残高）");
    expect(loans.points).toHaveLength(31);
    expect(loans.points[0]).toEqual({ date: "1996-03", value: 407.714 });
    expect(loans.points.at(-1)).toEqual({
      date: "2026-03",
      value: 446.2652,
    });
    expect(loans.sourceUrl).toContain("boj.or.jp");
  });

  it("法人企業統計の人件費と労働分配率を公表実額から再現する", () => {
    const personnelCost = corporatePersonnelCost({
      directorsPay: 28_161_837,
      directorsBonus: 1_499_208,
      employeesPay: 151_670_820,
      employeesBonus: 28_948_435,
      welfareCost: 25_006_562,
    });
    expect(personnelCost).toBe(235_286_862);
    expect(corporateLaborSharePct(personnelCost, 373_670_064)).toBeCloseTo(
      62.9664735,
      7,
    );
  });

  it("法人企業統計4系列の最新値・範囲・単位を保持する", () => {
    const expected = {
      "ordinary-profit": 124.831342,
      "personnel-cost": 235.286862,
      "retained-earnings": 738.91805,
      "labor-share": 62.966,
    } as const;

    for (const [id, latest] of Object.entries(expected)) {
      const series = JAPAN_MONEY_FLOW.find((item) => item.id === id)!;
      expect(series.missing).toBeNull();
      expect(series.points.at(-1)?.date).toBe("2025");
      expect(series.points.at(-1)?.value).toBe(latest);
      expect(series.source).toContain("財務省・法人企業統計");
    }
    expect(
      JAPAN_MONEY_FLOW.find((item) => item.id === "retained-earnings")?.kind,
    ).toBe("stock");
    expect(
      JAPAN_MONEY_FLOW.find((item) => item.id === "labor-share")?.updateMethod,
    ).toContain("人件費 ÷ 付加価値額 × 100");
  });

  it("30年比較と基準年100を実測企業系列だけで計算する", () => {
    const profit = JAPAN_MONEY_FLOW.find(
      (series) => series.id === "ordinary-profit",
    )!;
    const actual = transformMoneyFlowPoints(profit, "30", "actual");
    const indexed = transformMoneyFlowPoints(profit, "30", "index");
    expect(actual[0]).toEqual({ date: "1995", value: 26.269255 });
    expect(actual.at(-1)).toEqual({ date: "2025", value: 124.831342 });
    expect(indexed[0].value).toBe(100);
    expect(indexed.at(-1)?.value).toBeCloseTo(475.1994, 3);
  });

  it("優先マクロ系列に比較可能な公式時系列を保持する", () => {
    const expectedCounts = {
      m2: 24,
      "cash-deposits": 30,
      "private-loans": 31,
      jgb: 31,
      "nominal-gdp": 32,
      "real-gdp": 32,
      tax: 31,
      pb: 21,
      "real-wage": 35,
      cpi: 31,
      "disposable-income": 26,
      "household-assets": 30,
    } as const;
    for (const [id, count] of Object.entries(expectedCounts)) {
      const series = JAPAN_MONEY_FLOW.find((item) => item.id === id)!;
      expect(series.points).toHaveLength(count);
      if (series.kind === "ratio") continue;
      expect(
        transformMoneyFlowPoints(series, "30", "yoy").length,
      ).toBeGreaterThan(0);
      expect(transformMoneyFlowPoints(series, "30", "index")[0]?.value).toBe(
        100,
      );
    }
    expect(JAPAN_MONEY_FLOW.some((series) => series.points.length === 1)).toBe(
      false,
    );
  });

  it("各系列に出典URL・単位・対象範囲・取得日を持ち、日付は昇順で重複しない", () => {
    for (const series of JAPAN_MONEY_FLOW) {
      expect(series.sourceUrl).toMatch(
        /^https:\/\/www\.(boj|stat-search\.boj|mof|esri\.cao|stat|e-stat|mhlw)\./,
      );
      expect(series.unit.length).toBeGreaterThan(0);
      expect(series.coverage.length).toBeGreaterThan(0);
      expect(series.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const dates = series.points.map((point) => point.date);
      expect([...dates].sort()).toEqual(dates);
      expect(new Set(dates).size).toBe(dates.length);
      expect(series.points.every((p) => Number.isFinite(p.value))).toBe(true);
    }
  });

  it("CPIと可処分所得は公表原表の長期値を保持する", () => {
    const cpi = JAPAN_MONEY_FLOW.find((series) => series.id === "cpi")!;
    expect(cpi.points[0]).toEqual({ date: "1995", value: 95.9 });
    expect(cpi.points.find((p) => p.date === "2008")?.value).toBe(96.8);
    expect(cpi.points.find((p) => p.date === "2020")?.value).toBe(100);
    expect(cpi.points.at(-1)).toEqual({ date: "2025", value: 111.9 });

    const income = JAPAN_MONEY_FLOW.find(
      (series) => series.id === "disposable-income",
    )!;
    expect(income.coverage).toContain("二人以上の世帯のうち勤労者世帯");
    expect(income.points[0]).toEqual({ date: "2000", value: 474411 });
    expect(income.points.at(-1)).toEqual({ date: "2025", value: 532408 });
  });

  it("比率の系列には前年比・期間初=100・GDP比の変換を掛けない", () => {
    for (const id of ["real-wage", "labor-share"]) {
      const series = JAPAN_MONEY_FLOW.find((item) => item.id === id)!;
      expect(transformMoneyFlowPoints(series, "all", "yoy")).toEqual([]);
      expect(transformMoneyFlowPoints(series, "all", "index")).toEqual([]);
      expect(transformMoneyFlowPoints(series, "all", "gdp")).toEqual([]);
      expect(transformMoneyFlowPoints(series, "all", "actual")).toEqual(
        series.points,
      );
    }
    const pb = JAPAN_MONEY_FLOW.find((item) => item.id === "pb")!;
    expect(transformMoneyFlowPoints(pb, "all", "gdp")).toEqual(pb.points);
    expect(transformMoneyFlowPoints(pb, "all", "index")).toEqual([]);
  });

  it("指定の経済イベントすべてで主要系列の前後を実データで比べられる", () => {
    expect(MONEY_FLOW_EVENTS.map((event) => event.year)).toEqual([
      1997, 2008, 2011, 2013, 2019, 2020, 2024,
    ]);
    const core = ["m2", "private-loans", "nominal-gdp", "real-gdp", "cpi"];
    for (const { year } of MONEY_FLOW_EVENTS) {
      for (const id of core) {
        const series = JAPAN_MONEY_FLOW.find((item) => item.id === id)!;
        const window = moneyFlowEventWindow(series, year);
        // M2の水準系列は2004年3月から（旧マネーサプライとは接続しない）。
        if (id === "m2" && year < 2005) {
          expect(window.before).toBeNull();
          expect(window.diff).toBeNull();
          continue;
        }
        expect(window.before, `${id} ${year}`).not.toBeNull();
        expect(window.after, `${id} ${year}`).not.toBeNull();
        expect(Number(window.before!.date.slice(0, 4))).toBeLessThan(year);
        expect(Number(window.after!.date.slice(0, 4))).toBeGreaterThan(year);
        expect(Number.isFinite(window.diff)).toBe(true);
      }
    }
  });

  it("イベント前後の差と変化率を実測値から計算し、比率は変化率を出さない", () => {
    const gdp = JAPAN_MONEY_FLOW.find((item) => item.id === "nominal-gdp")!;
    const lehman = moneyFlowEventWindow(gdp, 2008);
    expect(lehman.before).toEqual({ date: "2007", value: 543.816 });
    expect(lehman.after).toEqual({ date: "2009", value: 500.842 });
    expect(lehman.diff).toBeCloseTo(-42.974, 6);
    expect(lehman.changePct).toBeCloseTo((500.842 / 543.816 - 1) * 100, 6);

    const cpi = JAPAN_MONEY_FLOW.find((item) => item.id === "cpi")!;
    const tax1997 = moneyFlowEventWindow(cpi, 1997);
    expect(tax1997.before).toEqual({ date: "1996", value: 96 });
    expect(tax1997.after).toEqual({ date: "1998", value: 98.3 });

    const wage = JAPAN_MONEY_FLOW.find((item) => item.id === "real-wage")!;
    const covid = moneyFlowEventWindow(wage, 2020);
    expect(covid.before).toEqual({ date: "2019", value: -1.0 });
    expect(covid.after).toEqual({ date: "2021", value: 0.6 });
    expect(covid.changePct).toBeNull();

    // 国債は2025年度末の実績が公表済みなので、2024年の後を比べられる。
    const debt = JAPAN_MONEY_FLOW.find((item) => item.id === "jgb")!;
    const end = moneyFlowEventWindow(debt, 2024);
    expect(end.before).toEqual({ date: "2023", value: 1053.6526 });
    expect(end.after).toEqual({ date: "2025", value: 1104.2984 });

    // PBの2025年度実績が公表済みなので、2024年の後を比べられる。
    const pb = JAPAN_MONEY_FLOW.find((item) => item.id === "pb")!;
    const pbEnd = moneyFlowEventWindow(pb, 2024);
    expect(pbEnd.after).toEqual({ date: "2025", value: -0.1 });
    expect(pbEnd.diff).toBeCloseTo(1.6, 8);
    expect(pb.points.at(-1)?.date).toBe("2025");
    expect(pb.unpublished).toBeUndefined();
    expect(pb.sourceUrl).toContain("point_flow20261222.pdf");
    expect(pb.note).toContain("実額-1.0兆円");
  });

  it("普通国債残高と一般会計税収は財務省の原表（億円）と一致する", () => {
    // 原表：理財局 zandaka01（2007〜2025年度末）と財政関係基礎データ sy202604f（〜2006年度末）。
    const debtOku: Record<string, number> = {
      "1995": 2_251_847,
      "2006": 5_317_015,
      "2007": 5_414_584,
      "2014": 7_740_831, // 旧転記は780兆円だった
      "2020": 9_466_468,
      "2024": 10_797_344, // 旧転記は1105.4兆円（2024年度末の実績ではない）だった
      "2025": 11_042_984,
    };
    const debt = JAPAN_MONEY_FLOW.find((item) => item.id === "jgb")!;
    expect(debt.points).toHaveLength(31);
    for (const [year, oku] of Object.entries(debtOku)) {
      expect(debt.points.find((p) => p.date === year)?.value, year).toBe(
        oku / 10_000,
      );
    }
    // 税収の決算額：sy202604c（〜2024年度）と令和7年度予算決算比較表（2025年度）。
    const taxOku: Record<string, number> = {
      "1995": 519_308,
      "2009": 387_331,
      "2020": 608_216,
      "2024": 752_321,
      "2025": 842_226,
    };
    const tax = JAPAN_MONEY_FLOW.find((item) => item.id === "tax")!;
    expect(tax.points).toHaveLength(31);
    for (const [year, oku] of Object.entries(taxOku)) {
      expect(tax.points.find((p) => p.date === year)?.value, year).toBe(
        oku / 10_000,
      );
    }
    expect(debt.sourceUrl).toContain("mof.go.jp");
    expect(tax.sourceUrl).toContain("mof.go.jp");
    expect(tax.updateMethod).toContain("予算額・補正後予算は含めない");
  });

  it("残高系列の対GDP比とイベント前後を実データで表示する", () => {
    const debt = JAPAN_MONEY_FLOW.find((series) => series.id === "jgb")!;
    const debtToGdp = transformMoneyFlowPoints(debt, "30", "gdp");
    expect(debtToGdp[0]).toEqual({
      date: "1995",
      value: (225.1847 / 534.7062) * 100,
    });
    expect(debtToGdp.at(-1)?.date).toBe("2025");

    const m2 = JAPAN_MONEY_FLOW.find((series) => series.id === "m2")!;
    const m2ToGdp = transformMoneyFlowPoints(m2, "5", "gdp");
    expect(
      m2ToGdp.find((point) => point.date === "2025-03")?.value,
    ).toBeCloseTo((1254.6086 / 649.3197) * 100, 8);
    expect(m2ToGdp.some((point) => point.date === "2026-11")).toBe(false);

    const loans = JAPAN_MONEY_FLOW.find(
      (series) => series.id === "private-loans",
    )!;
    expect(transformMoneyFlowPoints(loans, "5", "gdp").at(-1)).toEqual({
      date: "2026-03",
      value: (446.2652 / 679.4595) * 100,
    });

    for (const id of ["cash-deposits", "household-assets", "real-gdp"]) {
      const series = JAPAN_MONEY_FLOW.find((item) => item.id === id)!;
      expect(transformMoneyFlowPoints(series, "all", "gdp"), id).toEqual([]);
    }

    render(<MoneyFlowDashboard />);
    fireEvent.click(screen.getByRole("button", { name: /普通国債残高/ }));
    fireEvent.change(screen.getByLabelText("比較する経済イベント"), {
      target: { value: "2020" },
    });
    expect(
      screen.getByText(/直前：2019 886.69 ／ 直後：2021 991.41（差 \+104.72 /),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/残高（期末などある時点の量）/),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("比較する経済イベント"), {
      target: { value: "2024" },
    });
    expect(
      screen.getByText(/直前：2023 1,053.7 ／ 直後：2025 1,104.3/),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /プライマリーバランス/ }),
    );
    expect(
      screen.getByText(/直後：2025 -0.1（差 \+1.6 名目GDP比 %/),
    ).toBeInTheDocument();
  });

  it("ホーム用カードに保存時系列の動きを表示する", () => {
    render(<MoneyFlowHomeMini />);
    expect(screen.getByRole("img", { name: "M2の推移" })).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "普通国債残高の推移" }),
    ).toBeInTheDocument();
    Object.defineProperty(window, "scrollY", {
      value: 2768,
      configurable: true,
    });
    const link = screen.getByRole("link", { name: "長期比較と試算 →" });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(window.history.state.__cloudPaletteHomeScrollY).toBe(2768);
    window.history.replaceState({}, "");
  });

  it("しるべが目的ごとに異なる試算・指標へ案内する", () => {
    render(<MoneyFlowDashboard />);
    const links = [
      ["毎月返済と購入支出を試算する →", "#life-housing"],
      ["賃貸支出を同じ期間で比べる →", "#life-rent-result"],
      ["将来の生活費と購買力を試算する →", "#life-purchasing-power"],
      ["実質賃金の推移を見る →", "#money-flow-series-real-wage"],
      ["家計金融資産の推移を見る →", "#money-flow-series-household-assets"],
      ["民間企業向け貸出の推移を見る →", "#money-flow-series-private-loans"],
    ] as const;
    for (const [name, href] of links) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    fireEvent.click(
      screen.getByRole("link", { name: "実質賃金の推移を見る →" }),
    );
    expect(screen.getByRole("button", { name: /実質賃金/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("暮らしの試算", () => {
  it("住宅ローンの金利上昇ストレスを再現する", () => {
    const base = monthlyMortgagePayment(40_000_000, 1.2, 35);
    const stressed = monthlyMortgagePayment(40_000_000, 2.2, 35);
    expect(base).toBeGreaterThan(0);
    expect(stressed).toBeGreaterThan(base);
    expect(monthlyMortgagePayment(12_000_000, 0, 10)).toBe(100_000);
  });

  it("負担率・価格所得比・賃貸総額・購買力を計算する", () => {
    expect(burdenRatio(100_000, 6_000_000)).toBe(20);
    expect(priceIncomeRatio(45_000_000, 6_000_000)).toBe(7.5);
    expect(totalRentCost(100_000, 4)).toBe(5_000_000);
    expect(futureCost(100, 2, 10)).toBeCloseTo(121.899, 2);
  });

  it("比較期間の変更を購入・賃貸の結果と内訳へ反映する", () => {
    render(<MoneyFlowDashboard />);
    fireEvent.change(
      screen.getByText("比較期間").closest("label")!.querySelector("input")!,
      {
        target: { value: "30" },
      },
    );
    expect(screen.getByText("購入と賃貸の比較期間：30年")).toBeInTheDocument();
    expect(screen.getByText("購入の現金支出概算（30年）")).toBeInTheDocument();
    expect(screen.getByText("賃貸の支出概算（30年）")).toBeInTheDocument();
    expect(
      screen.getByText(/2年ごとに家賃1か月分の更新費（15回）/),
    ).toBeInTheDocument();
  });
});
