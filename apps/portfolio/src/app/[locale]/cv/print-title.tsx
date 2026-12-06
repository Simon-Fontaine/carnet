"use client";

import { useEffect } from "react";

/**
 * While the page prints, its title is the PDF's file name
 * ("Prenom_Nom_CV_FR"): the browser offers it when saving as PDF.
 */
export function PrintTitle({ title }: { title: string }) {
  useEffect(() => {
    let previous = document.title;
    const before = () => {
      previous = document.title;
      document.title = title;
    };
    const after = () => {
      document.title = previous;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [title]);
  return null;
}

export function PrintButton({
  label,
  className,
}: {
  label: string;
  className: string;
}) {
  return (
    <button type="button" onClick={() => window.print()} className={className}>
      {label}
    </button>
  );
}
