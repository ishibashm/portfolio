import { YOUTUBE_CHANNELS } from "@/lib/siteChannels";
import { SITE_URL } from "@/lib/siteUrl";

/**
 * 記事の著者。個人名は出さない。すでにサイトが指している
 * YouTube・X だけを sameAs にする。
 */
export const SITE_AUTHOR_ID = `${SITE_URL}/#author`;

export const SITE_AUTHOR = {
  name: "Cloud Palette 編集部",
  url: `${SITE_URL}/about`,
  sameAs: [
    ...YOUTUBE_CHANNELS.map((channel) => channel.url),
    "https://x.com/cloud8wq",
  ],
  knowsAbout: ["九星気学", "方位", "暦", "Web"],
} as const;
