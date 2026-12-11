export const MAX_PROFILE_PHOTO_BYTES = 2 * 1024 * 1024;

const PROFILE_PHOTO_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export interface UploadedProfilePhoto {
  buffer: Buffer;
  mimetype: string;
}

export function isSupportedProfilePhotoMediaType(value: string): boolean {
  return PROFILE_PHOTO_MEDIA_TYPES.has(value);
}

export function detectProfilePhotoMediaType(
  bytes: Uint8Array,
): string | undefined {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    bytes.length >= 12 &&
    Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "RIFF" &&
    Buffer.from(bytes.subarray(8, 12)).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return undefined;
}
