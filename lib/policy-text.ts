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
  updated: "2026-12-17",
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
        "UniShare is run by the operator named in the footer of every page. For anything about your privacy, write to the contact address in the footer.",
        "Korea's Personal Information Protection Act applies to how we handle your information.",
        "TODO: add the operator's legal name and address.",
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
        "- Your conversations with the AI Tutor.",
        "- Search data made from uploads: the text of long materials cut into pieces, and lists of numbers (\"embeddings\") made from those pieces and from public materials' details.",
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
        "Some parts of UniShare use Google's Gemini AI service. To do their work, they send data to Google:",
        "- Study tools (summary, quiz, mind map, core concepts): the material's title and text, and for some scanned PDFs the file itself. A new round of quiz questions also sends the topics and questions you have already had, so they are not repeated.",
        "- AI Tutor: your question, the last messages of your chat with it (up to 10), and the material's title and text. For a long material, only the parts that match your question are sent with it.",
        "- Reading text from images and scanned PDFs: the file itself and its name.",
        "- Preparing long materials for the Tutor: when you upload a material with a lot of text (about 6,000 characters or more), its text is sent to Google so that the Tutor can search it. This happens even if the material is private, and even if you never use the Tutor.",
        "- Search by meaning, your uploads: when you upload or edit a public material, or make a material public, its title, course, university, professor, type, language, description and the start of its text (or its saved summary) are sent so that others can find it. Private materials are not sent for this.",
        "- Search by meaning, your searches: when you are signed in and submit a search in Browse or Books (press Enter, or choose \"Search for…\"), the words you searched are sent to Google. Suggestions while you type, and searches while signed out, do not send them to Google.",
        "We do not add your name or email address to what is sent. Text inside files is sent as it is, including any names or other personal details in it.",
        "We currently use the free tier of the Gemini API. On this free tier, Google may use what is sent, and the answers, to improve its products and machine learning, and people at Google may read them. Google keeps this data under its own terms: https://ai.google.dev/gemini-api/terms",
        "Do not upload or type anything you would not want to share with Google, including personal or confidential information.",
        "Saved results are kept with the material, so other signed-in people who can open the material see them without waiting.",
        "AI results can contain mistakes. Check them against the original material.",
      ],
    },
    {
      id: "processors",
      heading: "Services that process data for us",
      body: [
        "- Supabase: database, sign-in and file storage.",
        "- Vercel: hosting. It runs the website and the app, so your requests, including your IP address, pass through it.",
        "- Google (Gemini API): the AI study tools and Tutor, reading text from images and scans, and search by meaning.",
        "- CloudConvert: converting files on the server and making PDF previews of PowerPoint and Word files. The file is sent to CloudConvert for the conversion.",
        "- Google sign-in, if you choose to use it.",
        "Some of these companies process data outside Korea.",
        "TODO: say which countries Supabase, Vercel, Google and CloudConvert store data in.",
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
        "- Search data and Tutor conversations are deleted when the material is deleted, or when your account is deleted. We do not save your searches to your account.",
        "- Your account, and the records of your conversions and file previews, are kept until you delete your account.",
        "- Reports and moderation records are not deleted automatically. When you delete your account, they are kept without your name.",
        "- Copies in our database provider's backups are removed on its schedule.",
      ],
    },
    {
      id: "rights",
      heading: "Your choices and rights",
      body: [
        "- You can edit your profile, change a material's visibility, or delete your materials at any time.",
        "- You can delete your account yourself in Settings → Account. That deletes your materials and their files, your Library, your settings and feedback, your activity history, your Tutor conversations, and your profile. Reports you filed and moderation records are kept without your name.",
        "- To get a copy of your data or correct it, contact us.",
        "Under Korea's Personal Information Protection Act you can ask to see, correct or delete your personal information, ask us to stop processing it, and withdraw your consent. Write to the contact address in the footer. We answer within 10 days.",
      ],
    },
    {
      id: "age",
      heading: "Age",
      body: ["You must be at least 18 to make an account. UniShare is not meant for anyone younger. If we learn that an account belongs to someone under 18, we close it and delete its data."],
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
  updated: "2026-12-17",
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
        "You must be at least 18 to make an account and use the study tools.",
      ],
    },
    {
      id: "content",
      heading: "Your uploads",
      body: [
        "You keep the rights you have in what you upload.",
        "By uploading, you allow UniShare to store your material, read its text, process it with the AI tools, make previews, and show it to others: to everyone if it's public, only to you if it's private. This permission ends when you delete the material, except for copies kept in backups for a limited time.",
        "You must have the right to share everything you upload, and you're responsible for it. See the community rules.",
        "AI results saved with a material are deleted when the material is deleted.",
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
        "To the extent the law allows, we do not promise that UniShare will always be available or free of errors, or that materials and AI results are correct, and we are not liable for loss that comes from relying on them. Nothing here limits liability that the law does not let us limit, such as for harm we cause on purpose or through gross negligence.",
        "We announce changes to these terms in the app at least 7 days before they take effect, or 30 days before for a change that is against your interest.",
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
      body: ["The laws of the Republic of Korea govern these terms. Disputes go to the court that has jurisdiction under Korea's Civil Procedure Act."],
    },
  ],
};
