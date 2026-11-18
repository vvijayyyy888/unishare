import { notFound } from "next/navigation";

/**
 * Where proxy.ts sends material pages people can't open (the URL in the address
 * bar stays the same). Always a real 404 with the "no longer available" page
 * from not-found.tsx, and nothing about the material.
 */
export default function MaterialUnavailablePage() {
  notFound();
}
