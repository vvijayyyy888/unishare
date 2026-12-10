# UniShare privacy policy: AI and search sections

**Draft for legal review, 10 December 2026. Not published. The live privacy page is unchanged.**

**Gemini plan assumed: free (unpaid) tier.** This comes from the app's own policy note of 19 November 2026. It has **not** been checked in the Google account. Confirm it before using this text.

Part 1 is proposed page text. Part 2 is notes for the reviewing lawyer and is not for publication. Lines starting "TODO:" in Part 1 are facts or decisions still open.

---

## Part 1: proposed page text

### AI features

Some parts of UniShare use Google's Gemini AI service. To do their work, they send data to Google:

- **Study tools** (summary, quiz, mind map, core concepts): the material's title and text, and for some scanned PDFs the file itself. A new round of quiz questions also sends the topics and questions you have already had, so they are not repeated.
- **AI Tutor:** your question, the last messages of your chat with it (up to 10), and the material's title and text. For a long material, only the parts that match your question are sent with it.
- **Reading text from images and scanned PDFs:** the file itself and its name.
- **Preparing long materials for the Tutor:** when you upload a material with a lot of text (about 6,000 characters or more), its text is sent to Google so that the Tutor can search it. This happens even if the material is private, and even if you never use the Tutor.
- **Search by meaning, your uploads:** when you upload or edit a public material, or make a material public, its title, course, university, professor, type, language, description and the start of its text (or its saved summary) are sent so that others can find it. Private materials are not sent for this.
- **Search by meaning, your searches:** when you are signed in and submit a search in Browse or Books (press Enter, or choose "Search for…"), the words you searched are sent to Google. Suggestions while you type, and searches while signed out, do not send them to Google.

We do not add your name or email address to what is sent. Text inside files is sent as it is, including any names or other personal details in it.

We currently use the free tier of the Gemini API. What Google may do with what is sent is set by Google's Gemini API Additional Terms of Service: https://ai.google.dev/gemini-api/terms

Do not upload or type anything you would not want to share with Google, including personal or confidential information.

TODO: say here, in plain words, what Google may do with this data and how long it keeps it, once confirmed (see the notes), or move to the paid tier before publishing.

Saved results are kept with the material, so other signed-in people who can open the material see them without waiting.

AI results can contain mistakes. Check them against the original material.

### Add under "What we store"

- Search data made from uploads: the text of long materials cut into pieces, and lists of numbers ("embeddings") made from those pieces and from public materials' details.
- Your conversations with the AI Tutor.

### Add under "How long we keep it"

- Search data and Tutor conversations are deleted when the material is deleted, or when your account is deleted.
- We do not save your searches to your account.

### Replace the Google line under "Services that process data for us"

- Google (Gemini API): the AI study tools and Tutor, reading text from images and scans, and search by meaning.

---

## Part 2: notes for the lawyer (not for publication)

### When Part 1 becomes true

The Tutor's search of long materials and Browse's search by meaning are built but work only after their database updates are applied and the code is deployed. The study tools, Tutor and text recognition send data today.

### Google's terms

From the Gemini API Additional Terms of Service, effective 23 March 2026, read on 10 December 2026 at https://ai.google.dev/gemini-api/terms. Please check the current version.

| Subject | What the terms say |
|---|---|
| Free tier, use of data | "Google uses the content you submit to the Services and any generated responses to provide, improve, and develop Google products and services and machine learning technologies." |
| Free tier, people reading it | "human reviewers may read, annotate, and process your API input and output." |
| Free tier, sensitive data | "Do not submit sensitive, confidential, or personal information to the Unpaid Services." |
| Paid tier | Prompts, files and responses are not used to improve Google's products. They are logged "for a limited period of time, solely for detecting and preventing violations of the Prohibited Use Policy." No length is stated. |
| What counts as paid | Access "through a Cloud Project associated with an active billing account." |
| Europe | "You may use only Paid Services when making API Clients available to users in the European Economic Area, Switzerland, or the United Kingdom." |
| Age | "You must be 18 years of age or older to use the APIs." The API may also not be used in an app "directed towards or is likely to be accessed by individuals under the age of 18." |

### Points to decide

1. **Free or paid.** On the free tier, students' uploads, including private ones, may be used by Google and read by its reviewers, and Google itself says not to send personal or confidential information. Uploads can contain both. We recommend deciding on the paid tier before inviting users.
2. **Europe.** On the free tier the terms do not allow offering the app to users in the EEA, Switzerland or the UK. UniShare does not restrict where users are.
3. **Age.** UniShare has no minimum age yet (an open TODO on the privacy and terms pages). The terms above affect that choice.
4. **Private materials.** Long private materials are sent to Google at upload, before the owner uses any AI feature. Is notice enough, or is consent needed?
5. **Personal data in uploads.** The community rules forbid personal data about others, but nothing checks for it.
6. **Transfer abroad.** The data is processed by Google, possibly outside the user's country. Check what applies, for example under Korea's Personal Information Protection Act.
7. **Already open on the live page.** Operator identity and contact, hosting provider and data locations, retention periods and users' legal rights are still TODOs there. The live page also does not mention that Tutor conversations are saved.

### Sentences to use once the facts are confirmed

Do not publish either until the plan is confirmed in the Google account.

- **Free tier:** "On this free tier, Google may use what is sent, and the answers, to improve its products and machine learning, and people at Google may read them. Google keeps this data under its own terms."
- **Paid tier** (replace "free tier" above with "paid tier" too): "Google does not use what is sent on the paid tier to improve its products. It keeps it for a limited time to detect misuse of its service."
