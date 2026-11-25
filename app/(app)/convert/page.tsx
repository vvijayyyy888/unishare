import type { Metadata } from "next";
import ConvertTool from "@/components/ConvertTool";

export const metadata: Metadata = { title: "Convert files · UniShare" };

export default function ConvertPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Convert files</h1>
      <p className="mt-2 mb-8 text-muted">
        Turn slides, documents, spreadsheets and images into the format you need.
      </p>
      <ConvertTool />
    </div>
  );
}
