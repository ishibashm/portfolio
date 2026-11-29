# 市区町村座標と家賃分析記事の修正（2026-11-29）

- `municipalityCoords.json` から廃止済みの浜松市旧7区（22131〜22137）を除き、中央区・浜名区・天竜区（22138〜22140）、利島村（13362）、球磨郡湯前町（43506）を追加。既存分は町丁目平均、追加5地点は国土地理院の役所・区役所地点。
- GSI 住所検索（`dataSource: 3`、団体コード付き）を再取得。全件、提示されていた座標値と一致。
  - [中央区役所](https://msearch.gsi.go.jp/address-search/AddressSearch?q=%E6%B5%9C%E6%9D%BE%E5%B8%82%E4%B8%AD%E5%A4%AE%E5%8C%BA%E5%BD%B9%E6%89%80)
  - [浜名区役所](https://msearch.gsi.go.jp/address-search/AddressSearch?q=%E6%B5%9C%E6%9D%BE%E5%B8%82%E6%B5%9C%E5%90%8D%E5%8C%BA%E5%BD%B9%E6%89%80)
  - [天竜区役所](https://msearch.gsi.go.jp/address-search/AddressSearch?q=%E6%B5%9C%E6%9D%BE%E5%B8%82%E5%A4%A9%E7%AB%9C%E5%8C%BA%E5%BD%B9%E6%89%80)
  - [利島村役場](https://msearch.gsi.go.jp/address-search/AddressSearch?q=%E5%88%A9%E5%B3%B6%E6%9D%91%E5%BD%B9%E5%A0%B4)
  - [湯前町役場](https://msearch.gsi.go.jp/address-search/AddressSearch?q=%E6%B9%AF%E5%89%8D%E7%94%BA%E5%BD%B9%E5%A0%B4)
- 役所の住所（確認用）:
  - 中央区役所: 浜松市中央区元城町103-2（[市公式](https://www.city.hamamatsu.shizuoka.jp/maps/c-ward.html)）
  - 浜名区役所: 浜松市浜名区貴布祢3000（[市公式](https://www.city.hamamatsu.shizuoka.jp/maps/hk-ward.html)）
  - 天竜区役所: 浜松市天竜区二俣町二俣481（[市公式](https://www.city.hamamatsu.shizuoka.jp/maps/t-ward.html)）
  - 利島村役場: 東京都利島村248番地（[東京都公式 官公署一覧](https://www.metro.tokyo.lg.jp/tosei/iken-sodan/sodan/ichiran)）
  - 湯前町役場: 熊本県球磨郡湯前町1989番地1（[町公式](https://www.town.yunomae.lg.jp/list00907.html)）
- 旧コード影響: `areaDirections.json` に旧7区コードは無く、新区の掲載データを維持。`housingStats.json` には2023年調査時点の旧7区が残るため変更なし。`marketStats.json`、`yieldStats.json`、`stations.json` に旧コード参照なし。
- 家賃分析記事の題名と description に「2026年8月時点」を明記。標本数や分析値は変更なし。
- 確認: `vitest run __tests__/municipalityCoords.test.ts __tests__/areaEmptyDirections.test.ts`（2ファイル・12テスト成功）、`tsc --noEmit` 成功、変更した TS/JSON/Markdown を Prettier、変更した TS を ESLint で確認。
