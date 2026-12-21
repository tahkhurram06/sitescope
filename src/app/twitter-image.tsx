import { renderShareImage, SHARE_SIZE } from "@/lib/share-image";

export const alt = "SiteScope: a free website audit";
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return renderShareImage("");
}
