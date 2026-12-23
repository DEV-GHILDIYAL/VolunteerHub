import sharp from "sharp";
import { InputError } from "./ngo";
import type { PictureKind } from "./pictures";

// The server is small: one core for a picture, and nothing kept in memory afterwards.
sharp.concurrency(1);
sharp.cache(false);

const starts = (file: Buffer, bytes: number[], at = 0) => bytes.every((byte, i) => file[at + i] === byte);
/** Only these three ever reach the picture library, which could read many more. */
const isPicture = (file: Buffer) =>
  starts(file, [0xff, 0xd8, 0xff]) ||
  starts(file, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ||
  (starts(file, [0x52, 0x49, 0x46, 0x46]) && starts(file, [0x57, 0x45, 0x42, 0x50], 8));

async function make(kind: PictureKind, file: Buffer) {
  if (!isPicture(file)) throw new InputError("This is not a JPG, PNG or WebP picture. Choose another one.");
  const open = (input: Buffer) => sharp(input, { limitInputPixels: 50_000_000, failOn: "error" }).timeout({ seconds: 15 });
  try {
    const { autoOrient } = await open(file).metadata();
    const [least, high] = kind === "logo" ? [100, 100] : [600, 300];
    if (autoOrient.width < least! || autoOrient.height < high!) {
      throw new InputError(`This picture is too small. It needs at least ${least} by ${high} pixels.`);
    }
    // Made anew from the pixels, so the place where a photo was taken, and anything else hidden in the file, is gone.
    if (kind === "logo") {
      const logo = (size: number) =>
        open(file).autoOrient().resize(size, size, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).webp({ quality: 88 }).toBuffer();
      return { data: await logo(320), small: await logo(96) };
    }
    const data = await open(file)
      .autoOrient()
      .resize(1600, 1200, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      // JPEG, because it is also the preview in WhatsApp.
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
    return { data, small: await open(data).resize(800, 800, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 74, mozjpeg: true }).toBuffer() };
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError("We could not read this picture. It may be damaged or far too large. Choose another one.");
  }
}

let last: Promise<unknown> = Promise.resolve();
/** One after the other, so ten uploads at once cannot use up the memory. */
export function makePicture(kind: PictureKind, file: Buffer) {
  const mine = last.then(() => make(kind, file));
  last = mine.catch(() => {});
  return mine;
}
