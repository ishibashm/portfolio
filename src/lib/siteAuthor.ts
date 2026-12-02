import { YOUTUBE_CHANNELS } from "@/lib/siteChannels";
import { SITE_URL } from "@/lib/siteUrl";

/**
 * 運営者。/about に書いてある事実と、すでにサイトが指している
 * YouTube・X だけ。資格や経歴は足さない。
 */
export const SITE_AUTHOR_ID = `${SITE_URL}/#author`;

export const SITE_AUTHOR = {
  name: "石橋 真",
  alternateName: ["Makoto Ishibashi", "M. Ishibashi"],
  url: `${SITE_URL}/about`,
  sameAs: [
    ...YOUTUBE_CHANNELS.map((channel) => channel.url),
    "https://x.com/cloud8wq",
  ],
  knowsAbout: ["九星気学", "方位", "暦", "Web"],
} as const;
