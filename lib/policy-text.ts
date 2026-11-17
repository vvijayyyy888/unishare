// The community rules and the copyright / takedown policy, as plain data keyed
// by id so the text can be translated later without touching the pages.
//
// DRAFT: written to be reviewed by a lawyer before launch. It is not legal advice.

import { AUTO_HIDE_REPORTS, STRIKES_FOR_REVIEW } from "./moderation";

export interface PolicySection {
  id: string;
  heading: string;
  /** Paragraphs; a string starting with "- " is a bullet point. */
  body: string[];
}

export interface PolicyPage {
  title: string;
  intro: string;
  sections: PolicySection[];
  updated: string;
}

export const RULES: PolicyPage = {
  title: "Community rules",
  updated: "2026-11-14",
  intro:
    "UniShare is a place for students and professors to share study materials and learn from them. These rules keep it useful and fair for everyone, and keep the people who upload on the right side of copyright.",
  sections: [
    {
      id: "allowed",
      heading: "What you may upload",
      body: [
        "Only content you have the right to share:",
        "- Your own notes, summaries, slides, code and projects.",
        "- Material whose author has allowed sharing (for example a professor's slides released to students for sharing, or openly licensed books and papers).",
        "- Public-domain or openly licensed works, with their licence respected.",
        "If you're not sure you may share something, don't upload it. Describing where it came from in the description helps others and moderators.",
      ],
    },
    {
      id: "not-allowed",
      heading: "What you may not upload",
      body: [
        "- Textbooks, papers, solution manuals or other works you don't own the rights to, including scans and photos of them.",
        "- Exam papers, exam questions or answers that the professor or university has not permitted students to share, and anything meant to help cheat.",
        "- Personal data about other people: names with grades, student numbers, addresses, contact details, photos of people, medical or financial information.",
        "- Harmful content: harassment, hate, threats, sexual content, instructions for causing harm, malware.",
        "- Spam, advertising, junk files, or the same material uploaded repeatedly.",
        "- Anything that breaks the law where you are or where UniShare is operated.",
      ],
    },
    {
      id: "reports",
      heading: "Reports and reviews",
      body: [
        "Anyone can report a material. Reports are confidential: the uploader never learns who reported.",
        `A material reported by ${AUTO_HIDE_REPORTS} different people is hidden automatically until a moderator reviews it. A copyright notice from a rights holder hides it immediately.`,
        "A moderator then decides: dismiss the report, keep the material hidden, remove it, or restore it. The uploader is told the outcome in the app (and by email, once email notifications are enabled) and can appeal from My uploads.",
        "Reporting in bad faith (false or repeated reports) is itself a violation, and such reports stop counting.",
      ],
    },
    {
      id: "strikes",
      heading: "Strikes",
      body: [
        "When a material is removed for breaking these rules, the uploader may receive a strike.",
        `At ${STRIKES_FOR_REVIEW} strikes the account is reviewed, and uploads may be blocked. Serious violations (for example personal data or harmful content) can lead to an immediate block.`,
        "Strikes are visible to moderators only.",
      ],
    },
    {
      id: "appeals",
      heading: "Appeals",
      body: [
        "If your material was hidden or removed and you believe that was a mistake, open My uploads and press Appeal on the material. Explain why you have the right to share it, or what was misunderstood.",
        "A moderator will review the appeal. If it's approved the material is restored; otherwise it stays hidden or removed and you'll be told why.",
      ],
    },
  ],
};

export const COPYRIGHT: PolicyPage = {
  title: "Copyright and takedown policy",
  updated: "2026-11-14",
  intro:
    "UniShare respects the rights of authors and publishers. Students and professors upload materials themselves, and each uploader confirms they have the right to share what they upload. If you believe a material infringes your copyright, this page explains how to have it taken down and what happens next.",
  sections: [
    {
      id: "report",
      heading: "How to report an infringement",
      body: [
        "Open the material and press Report, then choose \"Copyright infringement\". You don't need an account. Or write to the contact address below.",
        "The material is hidden from everyone except its uploader as soon as a complete notice is received, while we review it.",
      ],
    },
    {
      id: "include",
      heading: "What to include",
      body: [
        "- The name of the rights holder, and your relationship to them if you're acting on their behalf.",
        "- A contact email address we can use to reach you.",
        "- A link to, or a description of, the original work, and which material on UniShare infringes it.",
        "- A statement that the information in the notice is accurate and that you are, or are authorised to act for, the rights holder.",
        "Incomplete notices may be delayed while we ask for the missing information.",
      ],
    },
    {
      id: "next",
      heading: "What happens next",
      body: [
        "A moderator reviews the notice and the material, usually within a few days.",
        "If the material infringes, it is removed and the uploader is told why (they are not told who reported). Repeated infringement leads to strikes and can block the uploader's account.",
        "If the notice is incomplete, mistaken, or the material turns out to be legitimately shared (for example openly licensed), the material is restored and we may let you know why.",
      ],
    },
    {
      id: "counter",
      heading: "Counter-appeal by the uploader",
      body: [
        "An uploader whose material was hidden or removed may appeal from My uploads, explaining why they have the right to share it (for example that they are the author, or the work is openly licensed).",
        "A moderator reviews the appeal. If it's approved, the material is restored. We may contact the rights holder with the uploader's explanation (never with the uploader's private details) before deciding.",
      ],
    },
    {
      id: "contact",
      heading: "Contact",
      body: ["For copyright notices and questions about this policy, write to the address shown below."],
    },
  ],
};
