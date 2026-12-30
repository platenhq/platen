/** Image types documents accept as uploads. SVG is left out: it can carry scripts. */
export const IMAGE_UPLOAD_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Every image of a document is stored under its own folder. */
export const imageUploadFolder = (roomId: string) => `documents/${roomId}/`;

export function isUploadableImage(file: File): boolean {
  return (IMAGE_UPLOAD_TYPES as readonly string[]).includes(file.type);
}

/** Why an image cannot be uploaded, as a notice for the user, or null when it can. */
export function imageUploadProblem(file: File): string | null {
  const label = file.name || "The image";
  if (!isUploadableImage(file)) return `${label} is not a PNG, JPEG, GIF or WebP image.`;
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) return `${label} is larger than 10 MB.`;
  return null;
}
