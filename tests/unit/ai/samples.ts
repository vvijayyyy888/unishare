// Answers a model could give, valid against the real schemas (lib/ai/schemas.ts), for the fake provider.

/** The document the tools are asked about (long enough to count as real text). */
export const DOCUMENT = [
  "Lecture 4: Sorting algorithms.",
  "Merge sort splits the list in half, sorts each half and merges them; it always takes n log n steps.",
  "Quick sort picks a pivot and partitions the list around it; it is fast on average but quadratic in the worst case.",
  "Heap sort builds a binary heap and repeatedly removes the largest element; it sorts in place.",
  "A sort is stable when equal elements keep their order; merge sort is stable, quick sort usually is not.",
].join("\n");

export const SUMMARY = {
  title: "Sorting algorithms compared",
  overview: {
    topic: "How merge sort, quick sort and heap sort work and when each one is the right choice.",
    purpose: "To compare the running time, memory use and stability of the three classic comparison sorts.",
  },
  sections: Array.from({ length: 6 }, (_, i) => ({
    heading: `Part ${i + 1}: ${["Merge sort", "Quick sort", "Heap sort", "Stability", "Memory", "Choosing a sort"][i]}`,
    explanation:
      "This part explains the idea step by step, with the reasons it works, the cost of each step and a small worked example that a student can follow on paper before the exam.",
    keyPoints: ["Splits the problem into smaller parts", "Each level of work costs n steps", "There are log n levels in total"],
    definitions: [{ term: "Pivot", definition: "The element a partition step compares every other element with." }],
  })),
  keyInformation: {
    facts: ["Merge sort always takes n log n steps.", "Quick sort is quadratic in the worst case."],
    terms: [{ term: "Stable sort", definition: "A sort that keeps equal elements in their original order." }],
    formulas: [],
    numbers: [],
    tables: [],
  },
  results: { applicable: false, items: [], comparisons: [], notes: "" },
  conclusion: { findings: ["No single sort is best in every case."], lesson: "Pick the sort that fits the data and the memory you have." },
  remember: ["Merge sort is stable and n log n.", "Quick sort is fast on average.", "Heap sort sorts in place."],
  professorQuestions: [
    { question: "Why is quick sort quadratic in the worst case?", answer: "A bad pivot splits the list into a part of size n-1 and an empty part.", kind: "concept" },
  ],
  quickRevision: ["Merge: split and merge.", "Quick: pivot and partition.", "Heap: build a heap, remove the largest."],
  gaps: [],
  keywords: ["merge sort", "quick sort", "heap sort"],
};

const TOPICS = ["Merge sort", "Quick sort", "Heap sort", "Stability", "Pivots", "Heaps", "Big-O", "In-place sorting", "Recursion", "Partitioning", "Worst case", "Average case"];

/** A multiple-choice question, numbered so each one is different. */
export const question = (i: number) => ({
  question: `Question ${i + 1}: which statement about ${TOPICS[i % TOPICS.length].toLowerCase()} is true, according to the lecture?`,
  options: [
    `It always needs extra memory for ${TOPICS[i % TOPICS.length].toLowerCase()}`,
    "It keeps equal elements in their original order",
    "It runs in n log n steps on every input",
    "It cannot be used on linked lists at all",
  ],
  answerIndex: (i % 3) + 1,
  explanation:
    "The lecture says so directly in the part about this topic, and the other three options describe properties of a different sort.",
  difficulty: (["easy", "medium", "hard"] as const)[i % 3],
  topic: TOPICS[i % TOPICS.length],
});

/** A quiz answer with `count` questions. */
export const quizAnswer = (count: number, extra: Partial<{ estimatedTopics: number }> = {}) => ({
  estimatedTopics: extra.estimatedTopics ?? 12,
  questions: Array.from({ length: count }, (_, i) => question(i)),
});
