import "server-only";
import { blobHost } from "@/lib/blob-host";

// Both must be widths Next's image route allows (its default image and device sizes)
const SMALL_WIDTH = 384;
// Wider than any page's text area, so an image with no saved size still fills the line
const UNSIZED_WIDTH = 828;

/**
 * Points a thumbnail's uploaded images at small copies: a photo can be megabytes, and a card
 * shows it at under 200 pixels. Images from anywhere else are left as they are.
 */
export function withSmallImages(html: string): string {
  const host = blobHost();
  if (!host) return html;
  return html.replace(/<img\b[^>]*>/g, (tag) =>
    tag.replace(/\ssrc="([^"]*)"/, (attribute, src: string) => {
      const url = src.replaceAll("&amp;", "&");
      if (!url.startsWith(`https://${host}/`)) return attribute;
      const width = /\swidth="\d/.test(tag) ? SMALL_WIDTH : UNSIZED_WIDTH;
      const small = `/_next/image?url=${encodeURIComponent(url)}&amp;w=${width}&amp;q=75`;
      return ` loading="lazy" decoding="async" src="${small}"`;
    }),
  );
}
