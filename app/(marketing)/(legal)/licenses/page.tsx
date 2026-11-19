import type { Metadata } from "next";
import licenses from "@/lib/generated/licenses.json";

export const metadata: Metadata = { title: "Licenses · UniShare", alternates: { canonical: "/licenses" } };

/** Third-party software in UniShare, from lib/generated/licenses.json (scripts/generate-licenses.mjs, run before every build). */
export default function LicensesPage() {
  const byLicense = new Map<string, number>();
  for (const p of licenses.packages) byLicense.set(p.license, (byLicense.get(p.license) ?? 0) + 1);
  const summary = [...byLicense].sort((a, b) => b[1] - a[1]);

  return (
    <article className="mx-auto max-w-4xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Licenses</h1>
      <p className="mt-6 text-base leading-relaxed sm:text-lg">
        UniShare is built with open-source software. These are the {licenses.count} packages it ships with (its dependencies and the packages they
        use), with their versions and licences. Each package&apos;s full licence text comes with the package itself.
      </p>
      <ul aria-label="Packages by licence" className="mt-6 flex flex-wrap gap-1.5">
        {summary.map(([license, n]) => (
          <li key={license} className="rounded-full border border-border px-3 py-1 text-xs text-muted">
            {license}: {n}
          </li>
        ))}
      </ul>
      <div className="mt-8 overflow-x-auto rounded-2xl border border-border">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Packages, versions and licences</caption>
          <thead className="border-b border-border bg-subtle text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                Package
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Version
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Licence
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {licenses.packages.map((p) => (
              <tr key={`${p.name}@${p.version}`}>
                <td className="break-all px-4 py-2 font-mono text-xs">{p.name}</td>
                <td className="px-4 py-2 font-mono text-xs text-muted">{p.version}</td>
                <td className="px-4 py-2 text-xs">{p.license}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6 text-xs text-muted">Generated from package-lock.json when the app is built.</p>
    </article>
  );
}
