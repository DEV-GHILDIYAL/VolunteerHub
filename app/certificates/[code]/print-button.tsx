"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-14 cursor-pointer rounded-full bg-primary px-6 text-lg font-semibold text-on-primary hover:bg-primary-hover"
    >
      Print or save as PDF
    </button>
  );
}
