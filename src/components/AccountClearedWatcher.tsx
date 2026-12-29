"use client";

import { useEffect } from "react";
import { watchAccountCleared } from "@/lib/accountCleared";

/** 別のタブで一括削除されたら、このページを開き直す（lib/accountCleared）。 */
export function AccountClearedWatcher() {
  useEffect(() => watchAccountCleared(), []);
  return null;
}
