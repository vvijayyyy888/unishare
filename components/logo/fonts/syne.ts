import { Syne } from "next/font/google";

// For the logo only (Settings → General → Logo style). SIL Open Font License. In its own file, so it is
// fetched only by someone who chose it.
const font = Syne({ subsets: ["latin"], weight: "800", display: "swap", preload: false });

export default font;
