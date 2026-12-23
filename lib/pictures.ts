// Shared by the pages, the upload and the tests.
export const pictureKinds = {
  logo: { label: "Logo", hint: "Square works best. On a white or plain background." },
  cover: { label: "Cover picture", hint: "A wide picture of your work, for the top of your page." },
  event: { label: "Event picture", hint: "A wide picture that shows the place or the work. It stands on the card and at the top of the event page." },
} as const;
export type PictureKind = keyof typeof pictureKinds;
export type Picture = {
  id: string;
  kind: PictureKind;
  event_id: string | null;
  state: "waiting" | "live" | "refused";
  reason: string | null;
};
export type WaitingPicture = Picture & { ngo_id: string; ngo_name: string; event_title: string | null };

/** `small` is 800 pixels wide, or 96 for a logo. */
export const pictureUrl = (id: string, small = false) => `/api/pictures/${id}${small ? "?small" : ""}`;

/** For a logo that is missing: the first letters of the first two real words. */
export function initials(name: string) {
  const words = name.split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word && !/^(the|of|and|for|a|an)$/i.test(word));
  return words.slice(0, 2).map((word) => [...new Intl.Segmenter("en").segment(word)][0]!.segment.toUpperCase()).join("");
}
