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

export interface SceneText {
  /** The feature's title in the list. */
  name: string;
  /** The bold lead word of its caption, without the period ("Browse"). */
  lead: string;
  /** One or two plain sentences after the lead word. */
  caption: string;
  /** The neutral label in the scene's address bar. */
  address: string;
  /** The three floating step labels inside the scene. */
  labels: [string, string, string];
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
      { label: "FAQ", href: "/#faq" },
    ],
    login: "Log in",
    start: "Start free",
    openApp: "Open UniShare",
    menu: "Menu",
    closeMenu: "Close menu",
    /** The label of the colour theme switch at the top of the phone menu. */
    theme: "Theme",
  },

  hero: {
    title: "Find your course notes. Study them with AI.",
    text: "UniShare is where students share and find course materials by university, course and professor, then turn them into summaries, quizzes, mind maps and more.",
    primary: "Start free",
    secondary: "See how it works",
    browse: "or browse materials without an account",
  },

  features: {
    id: "features",
    eyebrow: "Features",
    title: "Everything a course needs, in one place",
    text: "Share what you have, find what others shared, and study it with tools built for exams.",
    /** Phones: the cards are one swipe row, a labelled region, with a dot per card. */
    rowLabel: "Features",
    dot: "Go to feature {n} of {total}",
    cards: [
      {
        icon: "browse",
        title: "Browse by university, course, professor and year",
        text: "Search in Korean or English, even with a typo, then narrow down by course, professor, year and term.",
      },
      {
        icon: "summary",
        title: "AI Summary",
        text: "A study guide or exam prep, short, standard or detailed, in simple words if you like.",
      },
      {
        icon: "quiz",
        title: "Quiz",
        text: `${QUIZ_MIN} to ${QUIZ_MAX} questions: multiple choice, true/false or mixed. Answers as you go, or at the end.`,
      },
      {
        icon: "mindmap",
        title: "Mind map",
        text: "The whole material as a map to rearrange, rename and save, then download as PNG, SVG or PDF.",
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
      text: `Share it or keep it private. Reports from ${AUTO_HIDE_REPORTS} people hide it for review.`,
    },
  },

  how: {
    id: "how-it-works",
    eyebrow: "How it works",
    title: "From a file to a study session in three steps",
    /** Phones: the steps are one swipe row, a labelled region, with a dot per step. */
    rowLabel: "Steps",
    dot: "Go to step {n} of {total}",
    steps: [
      { title: "Upload or find materials", text: "Upload your notes, slides or past questions, or find what others shared for your course." },
      { title: "Pick a tool", text: "Open a material and choose a summary, quiz, mind map, core concepts or the tutor." },
      { title: "Study and save to your Library", text: "Keep what helps in your Library, sorted into folders for the semester." },
    ],
  },

  motion: {
    id: "tour",
    title: "See it up close.",
    tablistLabel: "Features",
    play: "Start autoplay",
    pause: "Pause autoplay",
    /** Spoken (not shown) when the visitor turns autoplay on or off. */
    autoplayOn: "Autoplay on.",
    autoplayOff: "Autoplay paused.",
    previous: "Previous feature",
    next: "Next feature",
    replay: "Replay this example",
    sample: "Sample",
    /** For the text version shown only when JavaScript is off. */
    noscript: "Features",
    scenes: {
      browse: {
        name: "Browse",
        lead: "Browse",
        caption: "Search by university, course, professor and year, then narrow it down with filters.",
        address: "unishare / browse",
        labels: ["Search", "Filter", "Open"],
      },
      upload: {
        name: "Upload",
        lead: "Upload",
        caption: `Add PDFs, Word and PowerPoint files, images, folders or a whole ZIP, up to ${mb(MAX_FILE_BYTES)} each. The upload panel shows each file's progress.`,
        address: "unishare / upload",
        labels: ["Drop", "Upload", "Ready"],
      },
      summary: {
        name: "Summary",
        lead: "Summary",
        caption: "Get a study guide or exam prep at the length you choose, written from the material's own text.",
        address: "unishare / summary",
        labels: ["Choose", "Generate", "Study"],
      },
      quiz: {
        name: "Quiz",
        lead: "Quiz",
        caption: `Practise with ${QUIZ_MIN} to ${QUIZ_MAX} multiple-choice or true/false questions, in practice or exam mode.`,
        address: "unishare / quiz",
        labels: ["Set up", "Answer", "Score"],
      },
      mindmap: {
        name: "Mind map",
        lead: "Mind map",
        caption: "See the whole material as a map you can rearrange, rename and save, then download as PNG, SVG or PDF.",
        address: "unishare / mind map",
        labels: ["Generate", "Arrange", "Save"],
      },
      concepts: {
        name: "Core concepts",
        lead: "Concepts",
        caption: "Test yourself on the key terms. Tap a concept to reveal its explanation.",
        address: "unishare / concepts",
        labels: ["Read", "Recall", "Check"],
      },
      tutor: {
        name: "AI Tutor",
        lead: "Tutor",
        caption: "Ask questions about the material and get answers based on it, written as you watch.",
        address: "unishare / tutor",
        labels: ["Ask", "Read", "Answer"],
      },
      library: {
        name: "Library",
        lead: "Library",
        caption: "Save public materials and your own private ones into folders, so the semester stays in order.",
        address: "unishare / library",
        labels: ["Save", "Sort", "Find"],
      },
      convert: {
        name: "Convert",
        lead: "Convert",
        caption: "Turn PowerPoint, Word and Excel into PDF, a PDF into Word or text, and photos into PDF.",
        address: "unishare / convert",
        labels: ["Choose", "Convert", "Download"],
      },
      visibility: {
        name: "Public or private",
        lead: "Privacy",
        caption: `Choose who sees each upload. Anyone can report a problem, and a material reported by ${AUTO_HIDE_REPORTS} people is hidden until an admin reviews it.`,
        address: "unishare / material",
        labels: ["Choose", "Report", "Review"],
      },
    } satisfies Record<FeatureId, SceneText>,
  },

  showcase: {
    eyebrow: "A shared library",
    title: "Every course, filled in by the people taking it",
    text: "Materials are organised by university, course, professor and term, so you find the right one for your class.",
    sample: "Sample",
    note: "Sample cards for illustration. They are not real materials or users.",
    /** The fan's name for screen readers (a list of five sample cards). */
    listLabel: "Sample shared materials",
    university: "Sample University",
    cards: [
      { title: "Week 3: Supply and demand", course: "ECON 101 · Intro to Microeconomics", type: "Lecture", term: "Fall 2026" },
      { title: "Midterm practice questions", course: "CS 201 · Data Structures", type: "Questions", term: "Spring 2026" },
      { title: "Reaction mechanisms, summarised", course: "CHEM 230 · Organic Chemistry", type: "Lecture", term: "Fall 2026" },
      { title: "Eigenvalues cheat sheet", course: "MATH 210 · Linear Algebra", type: "Other", term: "Spring 2026" },
      { title: "Group project report", course: "BUS 110 · Intro to Marketing", type: "Projects", term: "Fall 2025" },
    ],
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
        a: "Yes. UniShare is free to use right now, with daily limits on the AI tools and on server conversions.",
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
      {
        term: "Marginal utility",
        definition: "The extra satisfaction you get from one more unit of something.",
        why: "It explains why each extra slice is worth a little less.",
      },
      {
        term: "Price elasticity",
        definition: "How strongly the quantity people buy reacts to a change in price.",
        why: "It shows who ends up paying when a tax is added.",
      },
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
