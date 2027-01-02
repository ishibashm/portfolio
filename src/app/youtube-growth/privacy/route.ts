import { youtubeGrowthResponse } from "@/lib/youtubeGrowthPages";

export const dynamic = "force-static";

export function GET() {
  return youtubeGrowthResponse("privacy");
}
