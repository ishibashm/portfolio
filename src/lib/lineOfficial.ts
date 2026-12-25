/** 公式LINEのベーシックID。画面に出すときもここを読む。 */
export const LINE_OFFICIAL_ID = "@345fwcgj";

/**
 * 友だち追加のURL。LINE の仕様では ID を %40 に符号化する。
 * 「@」のままでも今は開くが、公式に非推奨とされている。
 * https://developers.line.biz/en/docs/messaging-api/using-line-url-scheme/
 */
export const LINE_OFFICIAL_URL = `https://line.me/R/ti/p/${encodeURIComponent(LINE_OFFICIAL_ID)}`;
