/** Photos from a phone are often larger than we take, and slow to send. */
export async function shrink(file: File): Promise<Blob> {
  if (file.size < 1_000_000) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2000 / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    // Only a PNG can be see-through.
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, file.type === "image/png" ? "image/png" : "image/jpeg", 0.9));
    return small && small.size < file.size ? small : file;
  } catch {
    return file;
  }
}
