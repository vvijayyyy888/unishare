// The community rules, the copyright / takedown policy, and the privacy policy
// and terms of service, as plain data keyed by id so the text can be translated
// later without touching the pages. A paragraph starting with "TODO:" marks a
// decision the operator still has to make; the page highlights it.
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
  /** Other policies to point to at the end. */
  related: { href: string; label: string }[];
}

export const RULES: PolicyPage = {
  title: "Community rules",
  updated: "2026-11-14",
  related: [
    { href: "/copyright", label: "copyright and takedown policy" },
    { href: "/terms", label: "terms of service" },
  ],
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
  related: [
    { href: "/rules", label: "community rules" },
    { href: "/terms", label: "terms of service" },
  ],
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

export const PRIVACY: PolicyPage = {
  title: "Privacy policy",
  updated: "2026-12-11",
  related: [
    { href: "/terms", label: "terms of service" },
    { href: "/rules", label: "community rules" },
  ],
  intro:
    "This page explains what UniShare stores about you, why, who processes it for us, and what you can do about it. It describes how the app works today.",
  sections: [
    {
      id: "who",
      heading: "Who runs UniShare",
      body: [
        "UniShare is run by the operator named in the footer of every page.",
        "TODO: add the operator's legal name, address and a privacy contact, and say which privacy law applies (for example Korea's Personal Information Protection Act).",
      ],
    },
    {
      id: "collect",
      heading: "What we store",
      body: [
        "- Your account: your name, email address and password (handled by our sign-in service, which stores only a hash of it). If you sign in with Google, we receive your name and email address from Google.",
        "- Your profile: your university, your role (student or professor) and the courses you save to My courses.",
        "- What you upload: the files, the text read from them (including text read from images and scanned PDFs), and the details you add: title, description, course, professor, year, term, language and visibility.",
        "- What you make in the app: your Library folders and saved materials, and the mind maps you save.",
        "- Your settings: the theme, text size and font you choose in Settings, saved with your account when you are signed in.",
        "- Study activity: daily activity counts per kind (view, generate, tutor, upload, save), when each day's counts last changed, and your timezone, for the activity heatmap on Home. No material titles or content are stored in this activity data, and the heatmap is visible only to you.",
        "- Feedback you send from Settings: your message, its topic, and whether you want a reply (if so, we answer at your account's email address).",
        "- Usage records: which AI tool you used and when (for the daily limit), and when you used server conversions and file previews (for their daily limits).",
        "- Reports and appeals: the reason and details you give. A copyright notice also includes the rights holder's name, contact email and the original work. For reports we store a salted hash of the sender's IP address, never the address itself, to limit abuse.",
        "- Moderation records: the decisions taken about a material or an account, such as strikes and upload blocks.",
      ],
    },
    {
      id: "use",
      heading: "How we use it",
      body: [
        "- To run the service: your account, your uploads, the study tools and your Library.",
        "- To show public materials to other people. Private materials are visible only to you, and to moderators reviewing a report.",
        "- To apply fair daily limits and keep the service safe: reports, moderation and abuse prevention.",
        "We don't sell your data, show ads, or use tracking or analytics scripts.",
      ],
    },
    {
      id: "ai",
      heading: "AI features",
      body: [
        "When you use a study tool (summary, quiz, mind map, core concepts, tutor, or reading text from an image), the material's text or the image, and your question, are sent to an AI provider, which sends back the result.",
        "Saved results are kept with the material, so other signed-in people who can open the material see them without waiting.",
        "AI results can contain mistakes. Check them against the original material.",
        "TODO: the app currently uses Google Gemini. While it uses the free tier of the Gemini API, Google may use what is sent to improve its products. Move to a paid plan before inviting users, or say so here. If you enable another provider (Groq or Anthropic), list it here too.",
      ],
    },
    {
      id: "processors",
      heading: "Services that process data for us",
      body: [
        "- Supabase: database, sign-in and file storage.",
        "- Google (Gemini): the AI study tools and reading text from images.",
        "- CloudConvert: converting files on the server and making PDF previews of PowerPoint and Word files. The file is sent to CloudConvert for the conversion.",
        "- Google sign-in, if you choose to use it.",
        "TODO: add the hosting provider, and where each service stores data.",
      ],
    },
    {
      id: "storage",
      heading: "Cookies and storage on your device",
      body: [
        "We use a cookie to keep you signed in, and a small functional cookie on your device that remembers which materials you already opened today, so views are not counted twice in your activity heatmap. It stores only hashed (scrambled) material ids, with the date and your timezone, so it never carries your material ids in readable form, and it expires 2 days after the last view it recorded.",
        "The app also remembers a few things in your browser's storage: the theme, whether the sidebar is open, how the material view is laid out, whether your activity heatmap shows 6 months or 1 year, and a timezone it couldn't save (so it doesn't keep trying). These stay on your device.",
        "The theme, text size and font you choose in Settings are kept in your browser's storage too. When you are signed in, they are also saved with your account, so they follow you to your other devices.",
      ],
    },
    {
      id: "retention",
      heading: "How long we keep it",
      body: [
        "- Records of AI tool use are deleted after 7 days.",
        "- Materials stay until you delete them or they're removed for breaking the rules. Deleting a material deletes its files and saved results.",
        "- Activity counts are kept until you delete your account, and are deleted with it.",
        "TODO: decide how long accounts, conversion and preview records, reports and moderation records are kept, and how long backups last.",
      ],
    },
    {
      id: "rights",
      heading: "Your choices and rights",
      body: [
        "- You can edit your profile, change a material's visibility, or delete your materials at any time.",
        "- You can delete your account yourself in Settings → Account. That deletes your materials and their files, your Library, your settings and feedback, your activity history, and your profile. Reports you filed and moderation records are kept without your name.",
        "- To get a copy of your data or correct it, contact us.",
        "TODO: list the rights your privacy law gives, how requests are answered, and how quickly.",
      ],
    },
    {
      id: "age",
      heading: "Age",
      body: ["TODO: set a minimum age for accounts, depending on the law that applies, and say what happens if a younger person signs up."],
    },
    {
      id: "changes",
      heading: "Changes and contact",
      body: [
        "If this policy changes, the date at the top changes too, and important changes are announced in the app.",
        "Questions or requests: write to the contact address in the footer.",
      ],
    },
  ],
};

export const TERMS: PolicyPage = {
  title: "Terms of service",
  updated: "2026-12-01",
  related: [
    { href: "/privacy", label: "privacy policy" },
    { href: "/rules", label: "community rules" },
    { href: "/copyright", label: "copyright and takedown policy" },
  ],
  intro: "These terms are the agreement between you and the operator of UniShare when you use the service. Please read them together with the community rules.",
  sections: [
    {
      id: "use",
      heading: "Using UniShare",
      body: [
        "You can browse public materials without an account. To upload, save materials or use the study tools you need an account, and you're responsible for what happens under it.",
        "TODO: set the minimum age and any other eligibility rules.",
      ],
    },
    {
      id: "content",
      heading: "Your uploads",
      body: [
        "You keep the rights you have in what you upload.",
        "By uploading, you allow UniShare to store your material, read its text, process it with the AI tools, make previews, and show it to others: to everyone if it's public, only to you if it's private. This permission ends when you delete the material, except for copies kept in backups for a limited time.",
        "You must have the right to share everything you upload, and you're responsible for it. See the community rules.",
        "TODO: have a lawyer word this licence, including what happens to AI results made from a material that is later deleted.",
      ],
    },
    {
      id: "acceptable-use",
      heading: "Acceptable use",
      body: [
        "Follow the community rules. Don't upload works you have no right to share, exam questions meant to stay private, other people's personal data, or harmful content. Don't try to break, overload or get around the service's limits or security.",
      ],
    },
    {
      id: "moderation",
      heading: "Reports, strikes and removal",
      body: [
        `Anyone can report a material. A material reported by ${AUTO_HIDE_REPORTS} different people, or with a copyright notice, is hidden until a moderator reviews it. Moderators can dismiss a report, keep a material hidden, remove it or restore it.`,
        `Removing a material for breaking the rules can give its uploader a strike. At ${STRIKES_FOR_REVIEW} strikes the account is reviewed, and uploads can be blocked. Serious violations can lead to an immediate block.`,
        "You can appeal a decision from My uploads. Rights holders: see the copyright and takedown policy.",
      ],
    },
    {
      id: "ai",
      heading: "AI results",
      body: [
        "Summaries, quizzes, mind maps, core concepts and tutor answers are written by an AI model and can contain mistakes. Check them against the original material before relying on them. Results are saved with the material and shown to others who can open it.",
        "The study tools have a daily limit, which can change.",
      ],
    },
    {
      id: "price",
      heading: "Price",
      body: [
        "UniShare is free to use right now.",
      ],
    },
    {
      id: "changes",
      heading: "Changes to the service",
      body: [
        "UniShare is provided as it is. Features, limits and these terms can change; important changes are announced in the app.",
        "TODO: add the disclaimers and limits of liability that apply under your law, and the notice period for changes to these terms.",
      ],
    },
    {
      id: "ending",
      heading: "Ending your use",
      body: ["You can stop using UniShare at any time, and delete your account in Settings → Account. We can suspend or close accounts that break these terms or the community rules."],
    },
    {
      id: "law",
      heading: "Law and disputes",
      body: ["TODO: name the governing law and the courts or process for disputes."],
    },
  ],
};
