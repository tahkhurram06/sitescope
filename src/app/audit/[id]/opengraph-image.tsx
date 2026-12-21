import { renderShareImage, SHARE_SIZE } from "@/lib/share-image";

export const alt = "SiteScope website audit report";
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  return renderShareImage((await params).id);
}
