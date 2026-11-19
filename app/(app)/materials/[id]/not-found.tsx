import MaterialUnavailable from "@/components/MaterialUnavailable";

// Normally the proxy already answers a 404 for materials people can't see (see proxy.ts).
// This covers the rest, e.g. a material made private between the check and the page load.
export default function MaterialNotFound() {
  return <MaterialUnavailable />;
}
