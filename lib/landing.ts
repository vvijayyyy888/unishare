// All the text on the landing page (/) and the site footer, as plain strings so
// it can be edited or translated without touching the components. Links inside
// a string use [label](/path). Numbers come from the app's own settings, so they
// stay true when those change. Describe only what the app does today.
import { MAX_FILE_BYTES } from "./file-types";
import { AUTO_HIDE_REPORTS } from "./moderation";
import { QUIZ_COUNTS } from "./study-options";
import { BATCH_LIMITS } from "./upload-batch";

const mb = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;
const QUIZ_MIN = QUIZ_COUNTS[0];
const QUIZ_MAX = QUIZ_COUNTS[QUIZ_COUNTS.length - 1];

export type FeatureId = "browse" | "upload" | "summary" | "quiz" | "mindmap" | "concepts" | "tutor" | "library" | "convert" | "visibility";

/** The hero story's text and sample content (passed to its components as props). */
export type HeroStory = (typeof landing)["hero"]["story"];

export interface SceneText {
  /** Button label in the feature list. */
  name: string;
  /** One line under the name. */
  caption: string;
  /** The neutral label in the scene's address bar. */
  address: string;
  /** Three steps: a floating label inside the scene, and a caption under it. */
  steps: { label: string; caption: string }[];
  /** Text alternative under the stage: true today, readable without the animation. */
  bullets: [string, string];
}

export const landing = {
  meta: {
    title: "UniShare: share course materials and study them with AI",
    description:
      "Find and share notes, slides and past questions by university, course and professor, then turn them into summaries, quizzes, mind maps and more.",
    ogAlt: "UniShare: share course materials and study them with AI",
  },

  nav: {
    skip: "Skip to content",
    home: "UniShare home",
    links: [
      { label: "Features", href: "/#features" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Pricing", href: "/#pricing" },
      { label: "FAQ", href: "/#faq" },
    ],
    login: "Log in",
    start: "Start free",
    openApp: "Open UniShare",
    menu: "Menu",
    closeMenu: "Close menu",
  },

  hero: {
    title: "Find your course notes. Study them with AI.",
    text: "UniShare is where students share and find course materials by university, course and professor, then turn them into summaries, quizzes, mind maps and more.",
    primary: "Start free",
    secondary: "See how it works",
    browse: "or browse materials without an account",
    /**
     * The animated example beside the headline: one story in three chapters, with
     * invented sample content. Chapter lengths are in ms; the last one includes a
     * 1 s hold on its final frame and a 0.5 s fade back to the start.
     */
    story: {
      label: "Animated example with sample content: finding a course's materials, saving one to the Library, then turning it into a summary, a quiz and a mind map",
      address: "unishare / browse",
      sample: "Sample content",
      play: "Play the animation",
      pause: "Pause the animation",
      replay: "Replay the animation",
      /** The chapter buttons under the stage ({n} and {name} are filled in). */
      chapterButton: "Chapter {n}: {name}",
      chapters: [
        { name: "Browse", ms: 5000, caption: "Search for a course and switch filters on: matching materials appear at once." },
        { name: "Save", ms: 4000, caption: "Open a material and save it to a folder in your Library." },
        { name: "Generate", ms: 7500, caption: "Generate a summary, answer a quiz question, then open the mind map." },
      ],
      /** With reduced motion, the last chapter is shown still at this moment (ms): the summary and the quiz result. */
      stillAt: 5100,
      /** Text alternative under the stage. */
      bullets: [
        "Find course materials: search by university, course or professor, then filter by year and type.",
        "Save one to a folder in your Library, then generate a summary, a quiz and a mind map from it.",
      ],
      content: {
        nav: ["Browse", "Library", "Upload", "Convert"],
        libraryCount: 3,
        placeholder: "Search courses, professors, titles…",
        query: "Microeconomics",
        suggestions: [
          { group: "Universities", label: "Sample University", detail: "312 materials" },
          { group: "Courses", label: "ECON 101 · Intro to Microeconomics", detail: "24 materials" },
          { group: "Professors", label: "Prof. J. Doe", detail: "ECON 101" },
        ],
        /** Which suggestion the pointer picks. */
        pick: 1,
        filters: [
          { off: "Course: Any", on: "Course: ECON 101" },
          { off: "Year: Any", on: "Year: 2026" },
          { off: "Type: Any", on: "Type: Lecture" },
        ],
        heading: "Materials",
        counts: ["312 materials", "4 materials"],
        before: [
          { title: "Linear algebra cheat sheet", meta: "MATH 120 · 2025" },
          { title: "Cell biology, week 5", meta: "BIO 110 · 2026" },
          { title: "Data structures midterm", meta: "CS 201 · 2025" },
          { title: "Organic chemistry lab notes", meta: "CHEM 230 · 2026" },
        ],
        after: [
          { title: "Week 3: Supply and demand", meta: "ECON 101 · 2026" },
          { title: "Week 4: Elasticity", meta: "ECON 101 · 2026" },
          { title: "Week 5: Consumer choice", meta: "ECON 101 · 2026" },
          { title: "Midterm review: Markets", meta: "ECON 101 · 2026" },
        ],
        type: "Lecture",
        material: { title: "Week 3: Supply and demand", meta: "ECON 101 · Sample University · Lecture", file: "week-3-supply-and-demand.pdf" },
        save: "Save to Library",
        saved: "Saved",
        folders: ["No folder", "ECON 101", "Midterm prep", "Group project"],
        /** Which folder the pointer picks. */
        folder: 2,
        toast: "Saved to Library",
        tabs: ["Summary", "Quiz", "Mind map"],
        summaryHint: "A short study guide of this material.",
        generate: "Generate",
        /** The summary, line by line; from `key` on, the key sentence (highlighted). */
        summary: ["Demand falls as prices rise,", "while supply rises with them.", "Markets settle where the two", "curves cross: the equilibrium."],
        key: 2,
        progress: "Question 5 of 5",
        question: "Demand rises while supply stays the same. What happens to the price?",
        options: ["It falls", "It rises", "It stays the same"],
        answer: 1,
        score: "5/5",
        map: { center: "Supply and demand", branches: ["Demand", "Supply", "Equilibrium", "Elasticity"] },
      },
    },
  },

  features: {
    id: "features",
    eyebrow: "Features",
    title: "Everything a course needs, in one place",
    text: "Share what you have, find what others shared, and study it with tools built for exams.",
    cards: [
      {
        icon: "browse",
        title: "Browse by university, course, professor and year",
        text: "Search in Korean or English, even with a typo, then narrow down by course, professor, year, term and language.",
      },
      {
        icon: "summary",
        title: "AI Summary",
        text: "A study guide or exam prep, short, standard or detailed, with an option to explain everything in simple words.",
      },
      {
        icon: "quiz",
        title: "Quiz",
        text: `${QUIZ_MIN} to ${QUIZ_MAX} questions: multiple choice, true/false or mixed. Practice mode shows each answer as you go; Exam mode at the end.`,
      },
      {
        icon: "mindmap",
        title: "Mind map",
        text: "See the whole material as a map you can rearrange, rename and save, then download as PNG, SVG or PDF.",
      },
      {
        icon: "concepts",
        title: "Core concepts",
        text: "The key terms as self-test cards. Explain each one in your head, then tap to reveal the definition.",
      },
      {
        icon: "tutor",
        title: "AI Tutor",
        text: "Ask questions about the material and get answers based on it, streamed as they're written.",
      },
      {
        icon: "library",
        title: "Library with folders",
        text: "Save the materials you need, including your own private ones, in folders and subfolders.",
      },
      {
        icon: "convert",
        title: "Convert files",
        text: "PowerPoint, Word and Excel to PDF, PDF to Word or text, and photos to PDF.",
      },
    ],
    trust: {
      icon: "visibility",
      title: "Public or private, with reporting and moderation",
      text: `Share a material with everyone or keep it to yourself. Anyone can report a problem: a material reported by ${AUTO_HIDE_REPORTS} people, or by a rights holder, is hidden until an admin reviews it, and uploaders can appeal.`,
    },
  },

  how: {
    id: "how-it-works",
    eyebrow: "How it works",
    title: "From a file to a study session in three steps",
    steps: [
      { title: "Upload or find materials", text: "Upload your notes, slides or past questions, or find what others shared for your course." },
      { title: "Pick a tool", text: "Open a material and choose a summary, quiz, mind map, core concepts or the tutor." },
      { title: "Study and save to your Library", text: "Keep what helps in your Library, sorted into folders for the semester." },
    ],
  },

  motion: {
    id: "tour",
    eyebrow: "Features in motion",
    title: "See each tool at work",
    text: "Short animated examples with sample content. Choose a feature, or let the tour play.",
    tablistLabel: "Features",
    play: "Play the tour",
    pause: "Pause the tour",
    previous: "Previous feature",
    next: "Next feature",
    replay: "Replay this example",
    sample: "Sample",
    loading: "Loading the feature tour…",
    textVersion: "The tour as text",
    stepWord: "Step",
    scenes: {
      browse: {
        name: "Browse and filters",
        caption: "Find materials by course, professor and year.",
        address: "unishare / browse",
        steps: [
          { label: "Search", caption: "Type a course in Korean or English." },
          { label: "Filter", caption: "Pick a suggestion and switch filters on." },
          { label: "Open", caption: "Results update at once." },
        ],
        bullets: [
          "Search titles, courses and professors in Korean or English, even with a typo.",
          "Filter by university, course, professor, year, term and language, then share the link.",
        ],
      },
      upload: {
        name: "Upload",
        caption: "Files, folders or a whole ZIP.",
        address: "unishare / upload",
        steps: [
          { label: "Drop", caption: "Drop a PDF, a folder or a ZIP." },
          { label: "Upload", caption: "The upload panel shows each file's progress." },
          { label: "Ready", caption: "Ready to open and study." },
        ],
        bullets: [
          `PDF, Word, PowerPoint, text, Markdown, CSV, RTF and images, up to ${mb(MAX_FILE_BYTES)} each and ${BATCH_LIMITS.maxFiles} files at a time.`,
          "ZIPs and folders are unpacked, and text in images and scanned PDFs is read by AI.",
        ],
      },
      summary: {
        name: "AI Summary",
        caption: "A study guide or exam prep, at your length.",
        address: "unishare / summary",
        steps: [
          { label: "Choose", caption: "Open a material and choose Summary." },
          { label: "Generate", caption: "The summary is written as you watch." },
          { label: "Study", caption: "Key facts stand out for revision." },
        ],
        bullets: [
          "Choose a study guide or exam prep, short, standard or detailed, and optionally simple words.",
          "Summaries are written from the material's own text; check them against the original.",
        ],
      },
      quiz: {
        name: "Quiz",
        caption: `${QUIZ_MIN} to ${QUIZ_MAX} questions, practice or exam.`,
        address: "unishare / quiz",
        steps: [
          { label: "Set up", caption: "Pick question types and a mode." },
          { label: "Answer", caption: "Choose an answer and check it." },
          { label: "Score", caption: "Your score adds up as you go." },
        ],
        bullets: [
          `Multiple choice, true/false or mixed, ${QUIZ_MIN} to ${QUIZ_MAX} questions.`,
          "Practice mode shows the answer after each question; Exam mode shows them at the end.",
        ],
      },
      mindmap: {
        name: "Mind map",
        caption: "The whole material at a glance.",
        address: "unishare / mind map",
        steps: [
          { label: "Generate", caption: "The map grows from the main topic." },
          { label: "Arrange", caption: "Drag ideas where you want them." },
          { label: "Save", caption: "Save your map or download it." },
        ],
        bullets: [
          "Generated from the material, then yours to rearrange, rename and save.",
          "Download it as a PNG, SVG or PDF.",
        ],
      },
      concepts: {
        name: "Core concepts",
        caption: "Test yourself on the key terms.",
        address: "unishare / concepts",
        steps: [
          { label: "Read", caption: "Each card shows only the term." },
          { label: "Recall", caption: "Explain it to yourself, then tap to reveal." },
          { label: "Check", caption: "Compare with the definition and why it matters." },
        ],
        bullets: [
          "The key terms of the material as self-test cards.",
          "Tap a card to reveal its definition and why it matters, or show them all.",
        ],
      },
      tutor: {
        name: "AI Tutor",
        caption: "Ask questions about the material.",
        address: "unishare / tutor",
        steps: [
          { label: "Ask", caption: "Ask anything about the material." },
          { label: "Read", caption: "The tutor works from the material." },
          { label: "Answer", caption: "The answer appears as it's written." },
        ],
        bullets: [
          "Answers are based on the material you're studying.",
          "Replies stream in as they're written, and you can ask follow-up questions.",
        ],
      },
      library: {
        name: "Library",
        caption: "Keep materials in folders.",
        address: "unishare / library",
        steps: [
          { label: "Save", caption: "Save a material you want to keep." },
          { label: "Sort", caption: "Drop it into a folder." },
          { label: "Find", caption: "Folders keep the semester in order." },
        ],
        bullets: [
          "Save public materials and your own private ones.",
          "Organise them in folders, with one level of subfolders.",
        ],
      },
      convert: {
        name: "Convert files",
        caption: "Change a file's format.",
        address: "unishare / convert",
        steps: [
          { label: "Choose", caption: "Choose a file." },
          { label: "Convert", caption: "Pick the new format and convert." },
          { label: "Download", caption: "Download the result." },
        ],
        bullets: [
          "PowerPoint, Word and Excel to PDF, PDF to Word or text, and photos to PDF.",
          "Some conversions run in your browser; the others run on the server, with a daily limit.",
        ],
      },
      visibility: {
        name: "Public or private",
        caption: "You decide who sees each upload.",
        address: "unishare / material",
        steps: [
          { label: "Choose", caption: "Make a material public or private." },
          { label: "Report", caption: "Anyone can report a problem." },
          { label: "Review", caption: "Admins review reports; uploaders can appeal." },
        ],
        bullets: [
          "Public materials are visible to everyone; private ones only to you.",
          `A material reported by ${AUTO_HIDE_REPORTS} people, or with a copyright notice, is hidden until it's reviewed.`,
        ],
      },
    } satisfies Record<FeatureId, SceneText>,
  },

  showcase: {
    eyebrow: "A shared library",
    title: "Every course, filled in by the people taking it",
    text: "Materials are organised by university, course, professor and term, so you find the right one for your class.",
    sample: "Sample",
    note: "Sample cards for illustration. They are not real materials or users.",
    university: "Sample University",
    cards: [
      { title: "Week 3: Supply and demand", course: "ECON 101 · Intro to Microeconomics", type: "Lecture", term: "Fall 2026" },
      { title: "Midterm practice questions", course: "CS 201 · Data Structures", type: "Questions", term: "Spring 2026" },
      { title: "Reaction mechanisms, summarised", course: "CHEM 230 · Organic Chemistry", type: "Lecture", term: "Fall 2026" },
      { title: "Eigenvalues cheat sheet", course: "MATH 210 · Linear Algebra", type: "Other", term: "Spring 2026" },
      { title: "Group project report", course: "BUS 110 · Intro to Marketing", type: "Projects", term: "Fall 2025" },
    ],
  },

  pricing: {
    id: "pricing",
    eyebrow: "Pricing",
    title: "Free today. Pro is on the way.",
    text: "Everything UniShare does today is free, with fair daily limits.",
    free: {
      name: "Free",
      price: "Free",
      tagline: "Everything UniShare does today.",
      items: [
        "Browse and search shared materials",
        "Upload and share, public or private",
        "AI summaries, quizzes, mind maps, core concepts and the tutor, with a daily limit",
        "Your Library, with folders",
        "File conversion, with a daily limit on server conversions",
      ],
      cta: "Start free",
      href: "/signup",
    },
    pro: {
      name: "Pro",
      badge: "Coming soon",
      price: "No price yet",
      tagline: "For heavy study weeks. Planned, not available yet.",
      plannedLabel: "Planned",
      items: ["Higher daily AI limits", "Priority processing", "More storage"],
      cta: "Get early access",
      href: "/signup?plan=pro",
      loginText: "Already have an account?",
      loginLink: "Log in",
      loginHref: "/login?plan=pro",
    },
    note: "Nothing is charged. Joining the early-access list only tells us you're interested.",
  },

  faq: {
    id: "faq",
    eyebrow: "FAQ",
    title: "Questions, answered",
    items: [
      {
        q: "Who can upload?",
        a: "Anyone with a free account, students and professors alike. You choose public or private for each upload, and you need the right to share it: see the [community rules](/rules).",
      },
      {
        q: "Is my data private?",
        a: "Private materials are visible only to you. Public ones can be seen by anyone, even without an account. Your Library and saved mind maps are only yours. Read the [privacy policy](/privacy) for details.",
      },
      {
        q: "Which file types can I upload?",
        a: `PDF, Word, PowerPoint, text, Markdown, CSV, RTF, PNG and JPG, up to ${mb(MAX_FILE_BYTES)} each and ${BATCH_LIMITS.maxFiles} files (${mb(BATCH_LIMITS.maxTotalBytes)}) at a time. ZIP files and folders are unpacked for you.`,
      },
      {
        q: "How are AI results produced?",
        a: "When you choose a tool, the material's text is sent to an AI model (currently Google Gemini), which writes the summary, quiz, mind map, concepts or answer. Results are saved with the material, so others who can open it don't have to wait. AI can make mistakes, so check results against the original.",
      },
      {
        q: "Is it free?",
        a: "Yes. Everything UniShare does today is free, with daily limits on the AI tools and on server conversions. A Pro plan is planned, but it has no price yet and nothing is charged.",
      },
      {
        q: "What happens to reported content?",
        a: `Anyone can report a material. When ${AUTO_HIDE_REPORTS} different people report it, or a rights holder sends a copyright notice, it's hidden until an admin reviews it, and the uploader can appeal. Repeated problems lead to strikes. See the [community rules](/rules) and the [copyright policy](/copyright).`,
      },
    ],
  },

  cta: {
    title: "Ready for your next exam?",
    text: "Create a free account, find your course and start studying.",
    primary: "Start free",
    secondary: "Browse materials",
  },

  footer: {
    about: "UniShare helps students share course materials by university and study them with AI tools.",
    columns: {
      product: {
        title: "Product",
        links: [
          { label: "Features", href: "/#features" },
          { label: "Pricing", href: "/#pricing" },
          { label: "FAQ", href: "/#faq" },
          { label: "Browse", href: "/browse" },
          { label: "Upload", href: "/upload" },
        ],
      },
      legal: {
        title: "Legal",
        links: [
          { label: "Community rules", href: "/rules" },
          { label: "Copyright and takedown", href: "/copyright" },
          { label: "Privacy policy", href: "/privacy" },
          { label: "Terms of service", href: "/terms" },
          { label: "Licenses", href: "/licenses" },
        ],
      },
      support: {
        title: "Support",
        contact: "Contact",
        report: "Report content",
        reportHref: "/rules#reports",
        feedback: "Feedback",
        feedbackSubject: "UniShare feedback",
      },
    },
    notices: [
      "Materials on UniShare are uploaded by users, who are responsible for having the right to share them. Rights holders can request removal at [/copyright](/copyright).",
      "AI-generated summaries, quizzes and answers can contain mistakes. Check them against the original material.",
      "UniShare is an independent project and is not affiliated with other study apps or with any university unless stated.",
    ],
    rights: "© {year} {operator}. All rights reserved.",
    todoOperator: "TODO: set NEXT_PUBLIC_OPERATOR_NAME",
    todoContact: "TODO: set NEXT_PUBLIC_CONTACT_EMAIL",
    theme: "Theme",
  },
};

/** Fills {name} placeholders: fill("© {year}", { year: 2026 }). */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/**
 * Content inside the feature tour's animations. Invented for illustration: no
 * real people, universities, files or copyrighted text. Each scene is labelled
 * "Sample" on screen.
 */
export const tourSamples = {
  university: "Sample University",
  course: "ECON 101 · Intro to Microeconomics",
  courseCode: "ECON 101",
  term: "Fall 2026",
  material: "Week 3: Supply and demand",
  browse: {
    placeholder: "Courses, professors, titles…",
    query: "micro",
    groups: ["Courses", "Materials"],
    heading: "Materials",
    results: ["4 results", "3 results"],
    cards: [
      { title: "Week 3: Supply and demand", course: "ECON 101", type: "Lecture" },
      { title: "Midterm practice questions", course: "CS 201", type: "Questions" },
      { title: "Elasticity, explained", course: "ECON 101", type: "Lecture" },
      { title: "Consumer choice notes", course: "ECON 101", type: "Other" },
    ],
  },
  upload: {
    title: "Upload a material",
    drop: "Drop files, a folder or a ZIP here",
    choose: "Choose files",
    files: [
      ["lecture-04.pdf", "2.1 MB"],
      ["week-5/", "3 files"],
      ["notes.zip", "4 files"],
    ],
    button: "Upload 5 files",
    panel: "Uploads",
    ready: "Ready",
  },
  summary: {
    tabs: ["Summary", "Quiz", "Mind map", "Concepts", "Tutor"],
    formats: ["Study guide", "Exam prep"],
    lengths: ["Short", "Standard", "Detailed"],
    generate: "Generate",
    heading: "Supply and demand",
    lines: [
      "Demand falls as the price rises; supply rises with it.",
      "The market settles where the two curves cross: the equilibrium.",
      "A shift in either curve moves the equilibrium price and quantity.",
      "Elasticity measures how strongly quantity reacts to price.",
    ],
    examTitle: "Likely exam question",
    exam: "Explain what happens to the equilibrium when demand rises.",
  },
  quiz: {
    types: ["Multiple choice", "True / false", "Mixed"],
    typesLabel: "Question types",
    modes: ["Practice", "Exam"],
    modeLabel: "Mode",
    count: "10 questions",
    start: "Start quiz",
    progress: "Question 10 of 10",
    question: "Demand rises while supply stays the same. What happens to the price?",
    options: ["It falls", "It rises", "It stays the same", "It can't be known"],
    answer: 1,
    correct: "Correct. Demand outgrows supply, so the price rises.",
    score: "8 / 10",
    scoreLabel: "Score",
  },
  mindmap: {
    center: "Supply and demand",
    branches: ["Demand", "Supply", "Equilibrium", "Elasticity"],
    save: "Save map",
    saved: "Saved",
    download: "Download",
  },
  concepts: {
    title: "Core concepts",
    showAll: "Show all",
    reveal: "Tap to reveal",
    hide: "Hide",
    why: "Why it matters",
    items: [
      {
        term: "Opportunity cost",
        definition: "What you give up when you choose one option over the next best one.",
        why: "Every choice has a cost, even when no money changes hands.",
      },
      { term: "Marginal utility" },
      { term: "Price elasticity" },
    ],
  },
  tutor: {
    hello: "Ask me anything about Week 3: Supply and demand.",
    question: "Why does the price rise when demand grows?",
    answer: [
      "When more people want the same amount of a good,",
      "buyers compete for it and sellers can charge more.",
      "The price rises until demand and supply meet again.",
    ],
    placeholder: "Ask about this material…",
  },
  library: {
    title: "Library",
    folders: [
      { name: "ECON 101", count: 2 },
      { name: "Midterm prep", count: 5 },
      { name: "Group project", count: 3 },
    ],
    save: "Save",
    saved: "Saved",
    inFolder: ["Week 1: Scarcity and choice", "Week 2: Markets"],
  },
  convert: {
    title: "Convert files",
    file: "slides-week-5",
    size: "4.2 MB",
    to: "Convert to",
    formats: ["PDF", "Word"],
    convert: "Convert",
    download: "Download",
    ready: "Ready",
  },
  visibility: {
    mine: "Your upload",
    other: "Someone else's upload",
    public: "Public",
    private: "Private",
    publicHint: "Everyone can see it",
    privateHint: "Only you can see it",
    otherTitle: "Lecture 7 slides",
    report: "Report",
    reportTitle: "Report this material",
    send: "Send report",
    thanks: "Thanks. A moderator will review it.",
  },
};

/** The page after "Get early access" (/early-access?plan=pro), once signed in. */
export const earlyAccessText = {
  title: "Early access",
  saving: "Adding you to the list…",
  doneTitle: "You're on the list",
  doneText: "We've saved your interest in Pro. Nothing is charged, and everything UniShare does today stays free.",
  errorTitle: "We couldn't add you yet",
  retry: "Try again",
  unknownTitle: "Nothing to sign up for here",
  unknownText: "This link doesn't name a plan with an early-access list.",
  continue: "Continue to Browse",
};
