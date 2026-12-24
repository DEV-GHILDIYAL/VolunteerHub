import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

// The same three columns in every row: what it is, how it is now, what you can do.
const row = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 py-4 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:gap-x-8 sm:py-5";
const label = "text-xl leading-tight tracking-tight";
const value = "col-span-2 row-start-2 min-w-0 wrap-anywhere text-muted sm:col-span-1 sm:col-start-2 sm:row-start-1";
const action = "inline-flex min-h-11 items-center justify-end gap-2 text-right font-semibold sm:col-start-3";

type Props = { title: string; now: ReactNode; children: ReactNode };

/** A setting that opens in place, also without script. */
export const Setting = ({ id, title, now, does, open, children }: Props & { id?: string; does: string; open?: boolean }) => (
  <details id={id} open={open} className="group/row border-t border-line">
    <summary className={`${row} cursor-pointer list-none rounded-lg [&::-webkit-details-marker]:hidden`}>
      <h3 className={label}>{title}</h3>
      <div className={value}>{now}</div>
      <span className={`${action} underline-offset-4 group-hover/row:underline`}>
        <span className="group-open/row:hidden">{does}</span>
        <span className="hidden group-open/row:inline">Close</span>
        <ChevronDown className="size-5 shrink-0 group-open/row:rotate-180 motion-safe:transition-transform" aria-hidden="true" />
      </span>
    </summary>
    <div className="max-w-md pt-2 pb-10 sm:ml-[13rem]">{children}</div>
  </details>
);

/** A setting that is only a link. */
export const SettingLink = ({ title, now, children }: Props) => (
  <div className={`${row} border-t border-line`}>
    <h3 className={label}>{title}</h3>
    <p className={value}>{now}</p>
    <div className={action}>{children}</div>
  </div>
);
