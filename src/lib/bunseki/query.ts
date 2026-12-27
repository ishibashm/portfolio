export interface CanonicalBunsekiQuery {
  readonly search: string;
  readonly changed: boolean;
}

/**
 * /bunseki の公開URLを一意にする。
 * Phase 2-A で /bunseki はクエリ条件による動的切り替えを廃止したため、
 * クエリ文字列が付いたアクセスは描画前に正規 URL（/bunseki）へ 301 で寄せる。
 * middleware から呼べるように、外部APIや認証には依存させない。
 */
export function canonicalizeBunsekiQuery(
  input: URLSearchParams,
): CanonicalBunsekiQuery {
  const hasParams = Array.from(input.keys()).length > 0;
  return {
    search: "",
    changed: hasParams,
  };
}
