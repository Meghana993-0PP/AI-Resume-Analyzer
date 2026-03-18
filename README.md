# AI Resume Analyzer

AI Resume Analyzer is a React + Vite web app that reviews a resume with the Gemini API and turns the response into a polished dashboard. Users can upload a resume file or paste resume text, optionally add a job description, and get structured feedback such as ATS score, job match score, strengths, gaps, keywords, section ratings, and quick improvement tips.

## Features

- Upload resumes as `.pdf`, `.txt`, or `.md`
- Paste resume text directly into the app
- Add an optional job description to unlock job match scoring
- Get a normalized AI analysis with:
  - overall resume score and letter grade
  - ATS score and actionable ATS fixes
  - job match score
  - strengths and improvement areas
  - missing and detected keywords
  - skill radar and section-by-section scoring
  - recommended roles and quick tips
- Modern single-page UI with animated results panels

## Tech Stack

- React 19
- Vite 8
- Google Gemini API (`gemini-2.5-flash`)
- Plain CSS and inline styling

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Add your environment variables

Create a `.env` file in the project root:

```env
VITE_GEMINI_API_KEY=your_gemini_api_key_here
```

### 3. Start the development server

```bash
npm run dev
```

Then open the local Vite URL shown in your terminal, usually `http://localhost:5173`.

## Available Scripts

```bash
npm run dev
npm run build
npm run preview
npm run lint
```

## How It Works

1. The user uploads a resume file or pastes resume text.
2. The app optionally includes a pasted job description.
3. The frontend sends the content to the Gemini API with a strict JSON-only system prompt.
4. The returned JSON is parsed, validated, clamped, and normalized in the client.
5. The app renders the results as a dashboard with tabs for overview, ATS fixes, skills, keywords, sections, and quick tips.

## Supported Input

- Resume file formats: `.pdf`, `.txt`, `.md`
- Job description input: pasted text

Notes:

- PDF resumes are sent to Gemini as base64 inline data.
- Text and markdown resumes are read locally in the browser and sent as text.
- If no job description is provided, `jobMatchScore` is omitted from the results view.

## Project Structure

```text
AI-Resume-Analyzer/
├── public/
├── src/
│   ├── App.jsx
│   ├── App.css
│   ├── index.css
│   └── main.jsx
├── .env
├── .gitignore
├── package.json
└── vite.config.js
```

## Important Security Note

This project currently calls the Gemini API directly from the frontend using `VITE_GEMINI_API_KEY`. Vite exposes `VITE_` variables to client-side code, which means the key should be treated as browser-visible.

For personal demos and local testing, this is workable. For production use, move the Gemini request to a backend or serverless function so the API key is not exposed in the browser.

## Known Limitations

- The app depends on Gemini returning valid JSON
- There is no backend, authentication, or rate limiting
- Resume analysis quality depends on the quality and formatting of the uploaded resume
- Only `.pdf`, `.txt`, and `.md` inputs are supported right now

## Future Improvements

- Add backend proxying for secure API calls
- Support `.docx` resume uploads
- Save analysis history
- Add side-by-side resume vs. job description comparison

## License

This project is currently unlicensed. Add a license if you plan to share or distribute it publicly.
