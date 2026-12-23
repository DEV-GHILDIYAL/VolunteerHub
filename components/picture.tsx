import {
  Accessibility, BookOpen, Hammer, HandHeart, HeartPulse, LifeBuoy, Palette, PawPrint, Smile, Soup, Sprout, Users, type LucideIcon,
} from "lucide-react";
import { initials, pictureUrl } from "@/lib/pictures";

/* eslint-disable @next/next/no-img-element -- next/image writes inline styles, which our security rules refuse. We make the sizes ourselves. */

const art: Record<string, [Icon: LucideIcon, look: string]> = {
  Animals: [PawPrint, "art-steel"],
  "Arts and culture": [Palette, "art-coral"],
  Children: [Smile, "art-coral"],
  Disability: [Accessibility, "art-steel"],
  "Disaster relief": [LifeBuoy, "art-dark"],
  Education: [BookOpen, "art-steel"],
  "Elderly care": [HandHeart, "art-dark"],
  Environment: [Sprout, "art-dark"],
  "Food and hunger": [Soup, "art-coral"],
  Health: [HeartPulse, "art-dark"],
  Livelihoods: [Hammer, "art-steel"],
  Women: [Users, "art-coral"],
};

/** Fills the box around it. Without a picture it draws the cause, so no event looks unfinished. The text next to it says it all, so it has no name of its own. */
export function EventPicture({ id, cause, large }: { id: string | null | undefined; cause: string; large?: boolean }) {
  if (id) {
    return (
      <img
        src={pictureUrl(id, !large)}
        srcSet={large ? `${pictureUrl(id, true)} 800w, ${pictureUrl(id)} 1600w` : undefined}
        sizes={large ? "(min-width: 1024px) 560px, 100vw" : undefined}
        alt=""
        loading={large ? "eager" : "lazy"}
        decoding="async"
        className="absolute inset-0 size-full object-cover"
      />
    );
  }
  const [Icon, look] = art[cause] ?? [Sprout, "art-dark"];
  return (
    <div className={`absolute inset-0 overflow-hidden ${look}`} aria-hidden="true">
      <Icon className="absolute -right-[6%] -bottom-[22%] h-[125%] w-auto opacity-90" strokeWidth={0.9} />
    </div>
  );
}

const sizes = { sm: "size-9 rounded-lg text-sm", md: "size-14 rounded-xl text-xl", lg: "size-24 rounded-3xl text-4xl sm:size-28" };

/** The logo, or the first letters of the name. The name always stands next to it. */
export function NgoLogo({ id, name, size = "sm" }: { id: string | null | undefined; name: string; size?: keyof typeof sizes }) {
  const box = `${sizes[size]} shrink-0 border border-line bg-surface`;
  return id ? (
    <img src={pictureUrl(id, size === "sm")} alt="" loading={size === "lg" ? "eager" : "lazy"} decoding="async" className={`${box} object-contain`} />
  ) : (
    <span aria-hidden="true" className={`${box} inline-flex items-center justify-center font-bold tracking-tight text-ink`}>
      {initials(name)}
    </span>
  );
}

/** For the NGO and the admins, who look at one picture. */
export const PictureView = ({ id, kind }: { id: string; kind: string }) => (
  <img src={pictureUrl(id)} alt={kind === "logo" ? "The logo" : "The picture"} className={kind === "logo" ? "size-28 rounded-3xl border border-line bg-surface object-contain" : "aspect-2/1 w-full rounded-3xl bg-subtle object-cover"} />
);
