"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="bg-sidebar hover:bg-sidebar-hover text-white text-sm font-medium px-4 py-2 rounded cursor-pointer"
    >
      Print / Save PDF
    </button>
  );
}
