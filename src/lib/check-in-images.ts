export type CheckInImages = Record<string, string>;

export const CHECK_IN_IMAGE_LIMIT = 180_000;
export const CHECK_IN_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const CHECK_IN_IMAGE_MIN_WIDTH = 32;
export const CHECK_IN_IMAGE_MAX_WIDTH = 1440;
const alignments = ["left", "center", "right"] as const;
export type CheckInImageLayout = {
  width?: number;
  align?: typeof alignments[number];
};
const imagePrefix = "#check-in-image-";
const imageId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const imageDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function checkInImageReference(source: unknown): ({ id: string } & CheckInImageLayout) | undefined {
  if (typeof source !== "string" || !source.startsWith(imagePrefix)) return;
  const [id, query, extra] = source.slice(imagePrefix.length).split("?");
  if (!imageId.test(id) || extra !== undefined) return;
  if (query === undefined) return { id };
  const options = new URLSearchParams(query);
  const rawWidth = options.get("width");
  const rawAlign = options.get("align");
  if (options.size === 0 || options.size !== Number(rawWidth !== null) + Number(rawAlign !== null)) return;
  const width = rawWidth === null ? undefined : Number(rawWidth);
  if (width !== undefined && (!/^[0-9]{2,4}$/.test(rawWidth ?? "")
    || width < CHECK_IN_IMAGE_MIN_WIDTH || width > CHECK_IN_IMAGE_MAX_WIDTH)) return;
  const align = alignments.find(option => option === rawAlign);
  if (rawAlign !== null && !align) return;
  return { id, width, align };
}

export function checkInImageId(source: unknown) {
  return checkInImageReference(source)?.id;
}

export function checkInImageSource(id: string, { width, align }: CheckInImageLayout = {}) {
  const options = new URLSearchParams();
  if (width !== undefined) options.set("width", String(width));
  if (align) options.set("align", align);
  return imagePrefix + id + (options.size ? `?${options}` : "");
}

export function isCheckInImage(id: string, value: unknown): value is string {
  return imageId.test(id) && typeof value === "string"
    && value.length <= CHECK_IN_IMAGE_LIMIT && imageDataUrl.test(value);
}

export function sameCheckInImages(a?: CheckInImages, b?: CheckInImages) {
  if (a === b) return true;
  const entries = Object.entries(a ?? {});
  return entries.length === Object.keys(b ?? {}).length && entries.every(([id, data]) => b?.[id] === data);
}
