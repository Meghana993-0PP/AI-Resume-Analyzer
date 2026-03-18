import { useEffect, useRef, useState } from "react";

// ─── SYSTEM PROMPT ───────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are an expert technical resume analyzer. Analyze the provided resume (and job description if given) and return ONLY a valid JSON object with NO markdown, NO backticks, NO extra text:
{
  "name": "<candidate full name or 'Candidate'>",
  "title": "<current/target role>",
  "score": <0-100>,
  "grade": "<A+/A/B+/B/C+/C/D/F>",
  "atsScore": <0-100>,
  "jobMatchScore": <0-100 or null if no JD>,
  "summary": "<2-3 sentence overall assessment>",
  "strengths": ["<s1>","<s2>","<s3>"],
  "improvements": ["<i1>","<i2>","<i3>"],
  "keywordsFound": ["<k1>","<k2>","<k3>","<k4>","<k5>"],
  "missingKeywords": ["<m1>","<m2>","<m3>","<m4>"],
  "experienceLevel": "<Junior/Mid-Level/Senior/Lead/Executive>",
  "yearsExperience": <number or 0>,
  "recommendedRoles": ["<r1>","<r2>","<r3>"],
  "skillRadar": {
    "technical": <0-10>,
    "communication": <0-10>,
    "leadership": <0-10>,
    "projects": <0-10>,
    "education": <0-10>,
    "impact": <0-10>
  },
  "sections": {
    "contact": <0-10>,
    "summary": <0-10>,
    "experience": <0-10>,
    "skills": <0-10>,
    "education": <0-10>,
    "projects": <0-10>
  },
  "topSkills": ["<skill1>","<skill2>","<skill3>","<skill4>","<skill5>","<skill6>"],
  "quickTips": ["<tip1>","<tip2>","<tip3>"],
  "atsRecommendations": [
    {
      "category": "<e.g. File Format / Keywords / Formatting / Contact Info / Section Headers / Fonts / Tables & Columns / Bullet Points / File Name / Dates>",
      "issue": "<what is wrong>",
      "fix": "<exactly what to do to fix it>",
      "priority": "<High/Medium/Low>",
      "impact": <number 1-20 representing ATS points this fix adds>
    }
  ]
}
Important rules:
- Base your analysis only on information actually present in the resume and optional job description.
- Do not invent experience, dates, projects, certifications, or skills that are not clearly present.
- Score strictly and consistently. Strong resumes should earn high scores only when supported by clear evidence.
- atsRecommendations must be an array of actionable fixes. If atsScore is 100, return an empty array. Otherwise return enough fixes that their impact points sum roughly to (100 - atsScore). Each fix must be specific and actionable.`;

// ─── COLORS ──────────────────────────────────────────────────────────────────
const C = {
  bg: "#070b14",
  card: "rgba(255,255,255,0.04)",
  border: "rgba(255,255,255,0.08)",
  v: "#6c63ff",
  g: "#00d4aa",
  p: "#ff6b9d",
  o: "#ffa726",
  text: "#e8edf5",
  muted: "#5a6a82",
};

const LOADING_MESSAGES = [
  "Parsing resume structure...",
  "Evaluating experience & skills...",
  "Running ATS compatibility check...",
  "Generating insights...",
];

const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function gradeColor(g) {
  return { "A+": C.g, "A": C.g, "B+": C.v, "B": C.v, "C+": C.o, "C": C.o, "D": C.p, "F": "#ff4444" }[g] || "#aaa";
}

function AnimatedNumber({ target, duration = 1200 }) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    let cur = 0;
    const step = target / (duration / 16);
    const t = setInterval(() => {
      cur += step;
      if (cur >= target) { setVal(target); clearInterval(t); }
      else setVal(Math.floor(cur));
    }, 16);
    return () => clearInterval(t);
  }, [duration, target]);
  return <>{val}</>;
}

function GlassCard({ children, style = {}, glow }) {
  return (
    <div style={{
      background: C.card, border: `1px solid ${C.border}`, borderRadius: 20,
      backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)",
      boxShadow: glow ? `0 0 40px ${glow}18, 0 8px 32px rgba(0,0,0,0.4)` : "0 8px 32px rgba(0,0,0,0.3)",
      ...style
    }}>{children}</div>
  );
}

function Tag({ text, type }) {
  const cfg = {
    found: { bg: "rgba(0,212,170,0.12)", color: C.g, border: "rgba(0,212,170,0.3)" },
    missing: { bg: "rgba(255,107,157,0.12)", color: C.p, border: "rgba(255,107,157,0.3)" },
    skill: { bg: "rgba(108,99,255,0.12)", color: C.v, border: "rgba(108,99,255,0.3)" },
  }[type] || { bg: "rgba(255,255,255,0.08)", color: "#aaa", border: "rgba(255,255,255,0.15)" };
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", padding: "4px 12px",
      borderRadius: 50, fontSize: 12, margin: "3px",
      background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.border}`,
      fontFamily: "'DM Sans', sans-serif", fontWeight: 500,
    }}>{text}</span>
  );
}

function ScoreArc({ score, color, size = 140, label, sublabel }) {
  const r = 54;
  const circ = Math.PI * r;
  const dash = (score / 100) * circ;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <div style={{ position: "relative", width: size, height: size }}>
        <svg width={size} height={size} viewBox="0 0 140 140" style={{ position: "absolute", top: 0, left: 0 }}>
          <path d="M 16,70 A 54,54 0 0 1 124,70" fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="10" strokeLinecap="round" />
          <path d="M 16,70 A 54,54 0 0 1 124,70" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
            strokeDasharray={`${dash} ${circ}`}
            style={{ filter: `drop-shadow(0 0 8px ${color}80)`, transition: "stroke-dasharray 1.2s cubic-bezier(0.4,0,0.2,1)" }} />
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 16 }}>
          <div style={{ fontSize: 26, fontWeight: 800, color, fontFamily: "'DM Sans', sans-serif", lineHeight: 1 }}>
            <AnimatedNumber target={score} />
          </div>
        </div>
      </div>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 11, color: C.muted, letterSpacing: "1.5px", fontFamily: "monospace" }}>{label}</div>
        {sublabel && <div style={{ fontSize: 10, color, opacity: 0.7 }}>{sublabel}</div>}
      </div>
    </div>
  );
}

function RadarChart({ data }) {
  const keys = Object.keys(data), vals = Object.values(data), n = keys.length;
  const cx = 120, cy = 120, r = 90;
  const pts = keys.map((_, i) => {
    const a = (i * 2 * Math.PI) / n - Math.PI / 2;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), lx: cx + (r + 24) * Math.cos(a), ly: cy + (r + 24) * Math.sin(a) };
  });
  const dataPts = vals.map((v, i) => {
    const a = (i * 2 * Math.PI) / n - Math.PI / 2, ratio = v / 10;
    return { x: cx + r * ratio * Math.cos(a), y: cy + r * ratio * Math.sin(a) };
  });
  const polygon = dataPts.map(p => `${p.x},${p.y}`).join(" ");
  return (
    <svg viewBox="0 0 240 240" width={220} height={220}>
      {[0.2, 0.4, 0.6, 0.8, 1].map(level => {
        const gp = keys.map((_, i) => { const a = (i * 2 * Math.PI) / n - Math.PI / 2; return `${cx + r * level * Math.cos(a)},${cy + r * level * Math.sin(a)}`; }).join(" ");
        return <polygon key={level} points={gp} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="1" />;
      })}
      {pts.map((p, i) => <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />)}
      <polygon points={polygon} fill="rgba(108,99,255,0.22)" stroke={C.v} strokeWidth="2" strokeLinejoin="round" />
      {dataPts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="4" fill={C.v} stroke="#fff" strokeWidth="1.5" />)}
      {pts.map((p, i) => <text key={i} x={p.lx} y={p.ly} textAnchor="middle" dominantBaseline="middle" fill="rgba(255,255,255,0.5)" fontSize="9" fontFamily="'DM Sans',sans-serif">{keys[i].toUpperCase()}</text>)}
    </svg>
  );
}

// ─── ATS RECOMMENDATIONS PANEL ───────────────────────────────────────────────
function ATSPanel({ atsScore, recommendations }) {
  const priorityColor = { High: C.p, Medium: C.o, Low: C.v };
  const priorityIcon = { High: "🔴", Medium: "🟠", Low: "🔵" };
  const sorted = [...(recommendations || [])].sort((a, b) => {
    const ord = { High: 0, Medium: 1, Low: 2 };
    return ord[a.priority] - ord[b.priority];
  });

  if (atsScore === 100) {
    return (
      <div style={{ textAlign: "center", padding: "40px 20px" }}>
        <div style={{ fontSize: 64, marginBottom: 16 }}>🎯</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: C.g, marginBottom: 8 }}>Perfect ATS Score!</div>
        <div style={{ color: C.muted, fontSize: 14 }}>Your resume is fully optimized for applicant tracking systems.</div>
      </div>
    );
  }

  const pointsNeeded = 100 - atsScore;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24, padding: "16px 20px", borderRadius: 16, background: "rgba(255,107,157,0.07)", border: "1px solid rgba(255,107,157,0.2)" }}>
        <div style={{ textAlign: "center", minWidth: 70 }}>
          <div style={{ fontSize: 36, fontWeight: 900, color: C.p, lineHeight: 1 }}>{atsScore}</div>
          <div style={{ fontSize: 11, color: C.muted, letterSpacing: "1px", fontFamily: "monospace" }}>CURRENT</div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>Path to 100</span>
            <span style={{ fontSize: 12, color: C.p, fontFamily: "monospace" }}>+{pointsNeeded} pts needed</span>
          </div>
          <div style={{ height: 8, borderRadius: 50, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${atsScore}%`, background: `linear-gradient(90deg, ${C.p}, ${C.o})`, borderRadius: 50, transition: "width 1.2s ease" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
            <span style={{ fontSize: 10, color: C.muted }}>0</span>
            <span style={{ fontSize: 10, color: C.g, fontWeight: 700 }}>100 ✓</span>
          </div>
        </div>
      </div>

      <div style={{ fontSize: 11, color: C.muted, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 14 }}>
        ACTION ITEMS TO REACH 100 — {sorted.length} FIXES FOUND
      </div>

      {sorted.map((rec, i) => (
        <div key={i} style={{
          marginBottom: 12, borderRadius: 14, overflow: "hidden",
          border: `1px solid ${priorityColor[rec.priority]}30`,
          background: `${priorityColor[rec.priority]}08`,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderBottom: `1px solid ${priorityColor[rec.priority]}20`, background: `${priorityColor[rec.priority]}0d` }}>
            <span style={{ fontSize: 14 }}>{priorityIcon[rec.priority]}</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: priorityColor[rec.priority], letterSpacing: "0.5px" }}>{rec.priority.toUpperCase()} PRIORITY</span>
            <span style={{ marginLeft: "auto", fontSize: 11, color: C.muted, fontFamily: "monospace", background: "rgba(255,255,255,0.06)", padding: "2px 8px", borderRadius: 50 }}>
              +{rec.impact} pts
            </span>
            <span style={{ fontSize: 11, color: priorityColor[rec.priority], background: `${priorityColor[rec.priority]}15`, border: `1px solid ${priorityColor[rec.priority]}30`, padding: "2px 10px", borderRadius: 50, fontWeight: 600 }}>
              {rec.category}
            </span>
          </div>
          <div style={{ padding: "12px 16px" }}>
            <div style={{ fontSize: 13, color: "rgba(232,237,245,0.7)", marginBottom: 10, lineHeight: 1.5 }}>
              <span style={{ color: C.p }}>Issue: </span>{rec.issue}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "10px 14px", borderRadius: 10, background: "rgba(0,212,170,0.07)", border: "1px solid rgba(0,212,170,0.2)" }}>
              <span style={{ color: C.g, fontSize: 16, flexShrink: 0, marginTop: 1 }}>→</span>
              <span style={{ fontSize: 13, color: C.text, lineHeight: 1.6 }}><span style={{ color: C.g, fontWeight: 600 }}>Fix: </span>{rec.fix}</span>
            </div>
          </div>
        </div>
      ))}

      <div style={{ marginTop: 20, padding: "14px 18px", borderRadius: 14, background: "linear-gradient(135deg,rgba(108,99,255,0.1),rgba(0,212,170,0.07))", border: "1px solid rgba(108,99,255,0.2)", textAlign: "center" }}>
        <div style={{ fontSize: 13, color: C.text, fontWeight: 600, marginBottom: 4 }}>💡 Pro Tip</div>
        <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.6 }}>Start with High priority fixes first — they give the most ATS points. Re-analyze after each round of changes to track your progress to 100.</div>
      </div>
    </div>
  );
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function readAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}.`));
    reader.readAsText(file);
  });
}

function extractJsonObject(rawText) {
  const match = rawText.match(/\{[\s\S]*\}/);

  if (!match) {
    throw new Error("No JSON found in Gemini response.");
  }

  return JSON.parse(match[0]);
}

function clamp(value, min, max, fallback) {
  const num = Number(value);

  if (!Number.isFinite(num)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, Math.round(num)));
}

function asArray(value, limit) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .slice(0, limit);
}

function normalizeRecommendations(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => ({
      category: String(item?.category ?? "General").trim() || "General",
      issue: String(item?.issue ?? "").trim(),
      fix: String(item?.fix ?? "").trim(),
      priority: ["High", "Medium", "Low"].includes(item?.priority) ? item.priority : "Medium",
      impact: clamp(item?.impact, 1, 20, 5),
    }))
    .filter((item) => item.issue && item.fix);
}

function normalizeResult(result) {
  const score = clamp(result?.score, 0, 100, 0);
  const atsScore = clamp(result?.atsScore, 0, 100, 0);
  const hasJobMatch = result?.jobMatchScore !== null && result?.jobMatchScore !== undefined && result?.jobMatchScore !== "";

  return {
    name: String(result?.name ?? "Candidate").trim() || "Candidate",
    title: String(result?.title ?? "Resume Analysis").trim() || "Resume Analysis",
    score,
    grade: String(result?.grade ?? "C").trim() || "C",
    atsScore,
    jobMatchScore: hasJobMatch ? clamp(result?.jobMatchScore, 0, 100, 0) : null,
    summary: String(result?.summary ?? "No summary returned.").trim() || "No summary returned.",
    strengths: asArray(result?.strengths, 6),
    improvements: asArray(result?.improvements, 6),
    keywordsFound: asArray(result?.keywordsFound, 12),
    missingKeywords: asArray(result?.missingKeywords, 12),
    experienceLevel: String(result?.experienceLevel ?? "Not specified").trim() || "Not specified",
    yearsExperience: clamp(result?.yearsExperience, 0, 50, 0),
    recommendedRoles: asArray(result?.recommendedRoles, 6),
    skillRadar: {
      technical: clamp(result?.skillRadar?.technical, 0, 10, 0),
      communication: clamp(result?.skillRadar?.communication, 0, 10, 0),
      leadership: clamp(result?.skillRadar?.leadership, 0, 10, 0),
      projects: clamp(result?.skillRadar?.projects, 0, 10, 0),
      education: clamp(result?.skillRadar?.education, 0, 10, 0),
      impact: clamp(result?.skillRadar?.impact, 0, 10, 0),
    },
    sections: {
      contact: clamp(result?.sections?.contact, 0, 10, 0),
      summary: clamp(result?.sections?.summary, 0, 10, 0),
      experience: clamp(result?.sections?.experience, 0, 10, 0),
      skills: clamp(result?.sections?.skills, 0, 10, 0),
      education: clamp(result?.sections?.education, 0, 10, 0),
      projects: clamp(result?.sections?.projects, 0, 10, 0),
    },
    topSkills: asArray(result?.topSkills, 10),
    quickTips: asArray(result?.quickTips, 6),
    atsRecommendations: atsScore === 100 ? [] : normalizeRecommendations(result?.atsRecommendations),
  };
}

// ─── RESULTS PAGE ─────────────────────────────────────────────────────────────
function ResultsPage({ result, onBack }) {
  const [activeTab, setActiveTab] = useState("overview");

  const tabs = [
    { id: "overview", label: "Overview", icon: "◈" },
    { id: "ats", label: `ATS ${result.atsScore < 100 ? "Fixes" : "✓"}`, icon: "⚡" },
    { id: "skills", label: "Skills Radar", icon: "◎" },
    { id: "keywords", label: "Keywords", icon: "⌘" },
    { id: "sections", label: "Sections", icon: "▤" },
    { id: "tips", label: "Quick Tips", icon: "✦" },
  ];

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "'DM Sans',system-ui,sans-serif" }}>
      {/* Aurora */}
      <div style={{ position: "fixed", inset: 0, zIndex: 0, overflow: "hidden", pointerEvents: "none" }}>
        <div style={{ position: "absolute", width: 600, height: 600, borderRadius: "50%", background: "radial-gradient(circle,rgba(108,99,255,0.15) 0%,transparent 70%)", top: -100, right: -100, animation: "aurora1 14s ease-in-out infinite" }} />
        <div style={{ position: "absolute", width: 400, height: 400, borderRadius: "50%", background: "radial-gradient(circle,rgba(0,212,170,0.12) 0%,transparent 70%)", bottom: 0, left: 0, animation: "aurora2 18s ease-in-out infinite" }} />
      </div>

      {/* Header */}
      <div style={{ position: "sticky", top: 0, zIndex: 100, borderBottom: "1px solid rgba(255,255,255,0.06)", backdropFilter: "blur(24px)", background: "rgba(7,11,20,0.85)" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "0 24px", height: 60, display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={onBack} style={{
            display: "flex", alignItems: "center", gap: 8, background: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.1)", color: C.text, padding: "7px 16px",
            borderRadius: 50, fontSize: 13, cursor: "pointer", fontFamily: "'DM Sans',sans-serif",
            fontWeight: 500, transition: "all 0.2s",
          }}
            onMouseEnter={e => e.currentTarget.style.background = "rgba(108,99,255,0.15)"}
            onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.06)"}
          >
            ← Back
          </button>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 28, height: 28, borderRadius: 9, background: "linear-gradient(135deg,#6c63ff,#00d4aa)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>✦</div>
            <span style={{ fontWeight: 800, fontSize: 16 }}>Resume<span style={{ color: C.v }}>AI</span></span>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ fontSize: 13, color: C.muted }}>{result.name}</div>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: gradeColor(result.grade) }} />
            <div style={{ fontSize: 14, fontWeight: 700, color: gradeColor(result.grade) }}>Grade {result.grade}</div>
            {/* <button onClick={() => window.print()} style={{ background: "rgba(108,99,255,0.15)", border: "1px solid rgba(108,99,255,0.3)", color: C.v, padding: "7px 16px", borderRadius: 50, fontSize: 12, cursor: "pointer", fontFamily: "'DM Sans',sans-serif", fontWeight: 600 }}>
              ⬇ Export PDF
            </button> */}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px", position: "relative", zIndex: 1 }}>

        {/* Hero Score Bar */}
        <GlassCard style={{ padding: "24px 28px", marginBottom: 20 }} glow={C.v}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 20 }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 11, color: C.muted, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 6 }}>ANALYSIS RESULTS</div>
              <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.5px", marginBottom: 2 }}>{result.name}</div>
              <div style={{ color: C.muted, fontSize: 13, marginBottom: 12 }}>{result.title} · {result.experienceLevel} · {result.yearsExperience > 0 ? `${result.yearsExperience}+ yrs exp` : "Entry level"}</div>
              <p style={{ color: "rgba(232,237,245,0.7)", fontSize: 13, lineHeight: 1.7, maxWidth: 520 }}>{result.summary}</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {/* Big grade */}
              <div style={{ textAlign: "center", marginRight: 16 }}>
                <div style={{ fontSize: 72, fontWeight: 900, lineHeight: 1, color: gradeColor(result.grade), filter: `drop-shadow(0 0 24px ${gradeColor(result.grade)}55)`, letterSpacing: "-4px" }}>{result.grade}</div>
                <div style={{ fontSize: 11, color: C.muted, letterSpacing: "1px", fontFamily: "monospace" }}>OVERALL</div>
              </div>
              <ScoreArc score={result.score} color={C.v} label="RESUME" sublabel="Quality" />
              <ScoreArc score={result.atsScore} color={result.atsScore === 100 ? C.g : C.p} label="ATS" sublabel="Parsed" />
              {result.jobMatchScore != null && <ScoreArc score={result.jobMatchScore} color={C.o} label="JOB MATCH" sublabel="Aligned" />}
            </div>
          </div>
        </GlassCard>

        {/* ATS Alert Banner */}
        {result.atsScore < 100 && (
          <div onClick={() => setActiveTab("ats")} style={{
            marginBottom: 20, padding: "14px 20px", borderRadius: 14, cursor: "pointer",
            background: "linear-gradient(135deg,rgba(255,107,157,0.12),rgba(255,167,38,0.08))",
            border: "1px solid rgba(255,107,157,0.3)",
            display: "flex", alignItems: "center", gap: 14,
            transition: "all 0.2s",
          }}
            onMouseEnter={e => e.currentTarget.style.background = "linear-gradient(135deg,rgba(255,107,157,0.2),rgba(255,167,38,0.14))"}
            onMouseLeave={e => e.currentTarget.style.background = "linear-gradient(135deg,rgba(255,107,157,0.12),rgba(255,167,38,0.08))"}
          >
            <span style={{ fontSize: 24 }}>⚠️</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: C.p, marginBottom: 2 }}>
                ATS Score is {result.atsScore}/100 — {result.atsRecommendations?.length || 0} fixes found to reach 100
              </div>
              <div style={{ fontSize: 12, color: C.muted }}>
                {result.atsRecommendations?.filter(r => r.priority === "High").length || 0} High · {result.atsRecommendations?.filter(r => r.priority === "Medium").length || 0} Medium · {result.atsRecommendations?.filter(r => r.priority === "Low").length || 0} Low priority — click to view all fixes
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.p, fontSize: 13, fontWeight: 600 }}>
              View Fixes <span style={{ fontSize: 18 }}>→</span>
            </div>
          </div>
        )}

        {result.atsScore === 100 && (
          <div style={{ marginBottom: 20, padding: "12px 20px", borderRadius: 14, background: "rgba(0,212,170,0.1)", border: "1px solid rgba(0,212,170,0.3)", display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 22 }}>🎯</span>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.g }}>Perfect ATS Score! Your resume is fully optimized for applicant tracking systems.</div>
          </div>
        )}

        {/* Tab Bar */}
        <div style={{ display: "flex", gap: 4, overflowX: "auto", marginBottom: 18, padding: "0 2px", scrollbarWidth: "none" }}>
          {tabs.map(t => (
            <button key={t.id}
              style={{
                background: activeTab === t.id ? "rgba(108,99,255,0.2)" : "none",
                border: activeTab === t.id ? "1px solid rgba(108,99,255,0.35)" : "1px solid transparent",
                cursor: "pointer", padding: "8px 18px", borderRadius: 50,
                fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 500,
                color: activeTab === t.id ? C.v : C.muted,
                display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                transition: "all 0.2s",
              }}
              onClick={() => setActiveTab(t.id)}>{t.icon} {t.label}</button>
          ))}
        </div>

        {/* Tab Content */}
        <GlassCard style={{ padding: 28 }}>

          {/* OVERVIEW */}
          {activeTab === "overview" && (
            <div style={{ animation: "fadein 0.4s ease" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24 }}>
                <div>
                  <div style={{ fontSize: 11, color: C.g, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 12 }}>✓ STRENGTHS</div>
                  {result.strengths.map((s, i) => (
                    <div key={i} style={{ display: "flex", gap: 10, marginBottom: 10, padding: "12px 14px", borderRadius: 12, background: "rgba(0,212,170,0.05)", border: "1px solid rgba(0,212,170,0.12)" }}>
                      <span style={{ color: C.g, fontSize: 18, flexShrink: 0 }}>↗</span>
                      <span style={{ fontSize: 13, color: "rgba(232,237,245,0.85)", lineHeight: 1.55 }}>{s}</span>
                    </div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: 11, color: C.o, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 12 }}>⚠ TO IMPROVE</div>
                  {result.improvements.map((s, i) => (
                    <div key={i} style={{ display: "flex", gap: 10, marginBottom: 10, padding: "12px 14px", borderRadius: 12, background: "rgba(255,167,38,0.05)", border: "1px solid rgba(255,167,38,0.12)" }}>
                      <span style={{ color: C.o, fontSize: 18, flexShrink: 0 }}>↻</span>
                      <span style={{ fontSize: 13, color: "rgba(232,237,245,0.85)", lineHeight: 1.55 }}>{s}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ fontSize: 11, color: C.v, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 12 }}>RECOMMENDED ROLES</div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {result.recommendedRoles?.map((r, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 18px", background: "rgba(108,99,255,0.08)", border: "1px solid rgba(108,99,255,0.2)", borderRadius: 50 }}>
                    <span style={{ width: 22, height: 22, borderRadius: "50%", background: "linear-gradient(135deg,#6c63ff,#00d4aa)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 11, fontWeight: 700 }}>{i + 1}</span>
                    <span style={{ fontSize: 13, color: C.text, fontWeight: 500 }}>{r}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ATS FIXES */}
          {activeTab === "ats" && (
            <div style={{ animation: "fadein 0.4s ease" }}>
              <ATSPanel atsScore={result.atsScore} recommendations={result.atsRecommendations} />
            </div>
          )}

          {/* SKILLS RADAR */}
          {activeTab === "skills" && result.skillRadar && (
            <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 32, alignItems: "center", animation: "fadein 0.4s ease" }}>
              <RadarChart data={result.skillRadar} />
              <div>
                <div style={{ fontSize: 11, color: C.muted, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 16 }}>DIMENSION SCORES</div>
                {Object.entries(result.skillRadar).map(([k, v]) => (
                  <div key={k} style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                      <span style={{ fontSize: 13, color: C.text, fontWeight: 500, textTransform: "capitalize" }}>{k}</span>
                      <span style={{ fontSize: 12, color: C.v, fontFamily: "monospace" }}>{v}/10</span>
                    </div>
                    <div style={{ height: 8, borderRadius: 50, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
                      <div style={{ width: `${v * 10}%`, height: "100%", background: "linear-gradient(90deg,#6c63ff,#00d4aa)", borderRadius: 50, transition: "width 1.2s cubic-bezier(0.4,0,0.2,1)" }} />
                    </div>
                  </div>
                ))}
                <div style={{ marginTop: 16, padding: "12px 14px", borderRadius: 12, background: "rgba(108,99,255,0.08)", border: "1px solid rgba(108,99,255,0.2)" }}>
                  <div style={{ fontSize: 11, color: C.muted, marginBottom: 6, fontFamily: "monospace" }}>TOP SKILLS</div>
                  <div>{result.topSkills?.map(s => <Tag key={s} text={s} type="skill" />)}</div>
                </div>
              </div>
            </div>
          )}

          {/* KEYWORDS */}
          {activeTab === "keywords" && (
            <div style={{ animation: "fadein 0.4s ease" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20 }}>
                <div>
                  <div style={{ fontSize: 11, color: C.g, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 10 }}>✓ DETECTED</div>
                  <div style={{ padding: 16, borderRadius: 14, background: "rgba(0,212,170,0.05)", border: "1px solid rgba(0,212,170,0.15)", minHeight: 80 }}>
                    {result.keywordsFound?.map(k => <Tag key={k} text={k} type="found" />)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: C.p, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 10 }}>✗ MISSING</div>
                  <div style={{ padding: 16, borderRadius: 14, background: "rgba(255,107,157,0.05)", border: "1px solid rgba(255,107,157,0.15)", minHeight: 80 }}>
                    {result.missingKeywords?.map(k => <Tag key={k} text={k} type="missing" />)}
                  </div>
                </div>
              </div>
              <div style={{ padding: "14px 16px", borderRadius: 12, background: "rgba(255,167,38,0.07)", border: "1px solid rgba(255,167,38,0.2)" }}>
                <span style={{ fontSize: 13, color: C.o }}>💡 Add missing keywords naturally in your experience or skills section to improve ATS ranking.</span>
              </div>
            </div>
          )}

          {/* SECTIONS */}
          {activeTab === "sections" && (
            <div style={{ animation: "fadein 0.4s ease" }}>
              <div style={{ fontSize: 11, color: C.muted, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 20 }}>RESUME SECTION SCORES (/10)</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 32px" }}>
                {Object.entries(result.sections || {}).map(([k, v]) => {
                  const col = v >= 8 ? C.g : v >= 6 ? C.v : v >= 4 ? C.o : C.p;
                  return (
                    <div key={k} style={{ padding: "16px 0", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <span style={{ fontSize: 14, color: C.text, fontWeight: 500, textTransform: "capitalize" }}>{k}</span>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 14, color: col, fontFamily: "monospace", fontWeight: 700 }}>{v}/10</span>
                          <div style={{ width: 26, height: 26, borderRadius: "50%", background: `${col}20`, border: `2px solid ${col}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: col }}>
                            {v >= 8 ? "✓" : v >= 5 ? "~" : "!"}
                          </div>
                        </div>
                      </div>
                      <div style={{ height: 7, borderRadius: 50, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${v * 10}%`, background: `linear-gradient(90deg,${col},${col}99)`, borderRadius: 50, transition: "width 1.2s ease" }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* QUICK TIPS */}
          {activeTab === "tips" && (
            <div style={{ animation: "fadein 0.4s ease" }}>
              <div style={{ fontSize: 11, color: C.muted, letterSpacing: "1.5px", fontFamily: "monospace", marginBottom: 20 }}>QUICK ACTION ITEMS</div>
              {result.quickTips?.map((tip, i) => {
                const cols = [C.v, C.g, C.p];
                const icons = ["⚡", "✦", "◎"];
                return (
                  <div key={i} style={{ display: "flex", gap: 14, marginBottom: 12, padding: "14px 16px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", alignItems: "flex-start" }}>
                    <div style={{ width: 32, height: 32, borderRadius: 10, background: `${cols[i % 3]}18`, border: `1px solid ${cols[i % 3]}35`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, color: cols[i % 3], flexShrink: 0 }}>{icons[i % 3]}</div>
                    <span style={{ fontSize: 14, color: "rgba(232,237,245,0.88)", lineHeight: 1.6 }}>{tip}</span>
                  </div>
                );
              })}
              <div style={{ marginTop: 20, padding: "16px 20px", borderRadius: 14, background: "linear-gradient(135deg,rgba(108,99,255,0.1),rgba(0,212,170,0.07))", border: "1px solid rgba(108,99,255,0.2)", textAlign: "center" }}>
                <div style={{ fontSize: 20, marginBottom: 6 }}>🎯</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 4 }}>Ready to improve?</div>
                <div style={{ fontSize: 12, color: C.muted }}>Apply these tips, re-analyze, and track your score improvement.</div>
              </div>
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}

// ─── HOME PAGE ────────────────────────────────────────────────────────────────
function HomePage({ onResult }) {
  const [resumeText, setResumeText] = useState("");
  const [pdfBase64, setPdfBase64] = useState(null);
  const [jobDesc, setJobDesc] = useState("");
  const [showJD, setShowJD] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState("");
  const fileRef = useRef();

  const clearLoadedFile = () => {
    setPdfBase64(null);
    setResumeText("");
    setFileName("");
  };

  const loadFile = async (file) => {
    if (!file) return;

    setError("");
    setFileName(file.name);

    try {
      if (file.type === "application/pdf") {
        const dataUrl = await readAsDataUrl(file);
        const [, base64 = ""] = String(dataUrl).split(",");
        setPdfBase64(base64);
        setResumeText("");
        return;
      }

      const text = await readAsText(file);
      setResumeText(String(text));
      setPdfBase64(null);
    } catch (readError) {
      clearLoadedFile();
      setError(readError.message || "Could not read the selected file.");
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    void loadFile(e.dataTransfer.files[0]);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  useEffect(() => {
    if (!loading) return;
    let i = 0;
    setLoadingMsg(LOADING_MESSAGES[0]);
    const t = setInterval(() => {
      i = (i + 1) % LOADING_MESSAGES.length;
      setLoadingMsg(LOADING_MESSAGES[i]);
    }, 1800);
    return () => clearInterval(t);
  }, [loading]);

  const analyze = async () => {
    if (!resumeText.trim() && !pdfBase64) {
      setError("Please upload or paste your resume.");
      return;
    }

    if (!import.meta.env.VITE_GEMINI_API_KEY) {
      setError("Missing Gemini API key. Add VITE_GEMINI_API_KEY to your .env file.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const instructionText = jobDesc.trim()
        ? `Analyze the attached resume against this job description:\n${jobDesc}`
        : "Analyze the attached resume.";

      const parts = [{ text: SYSTEM_PROMPT }];

      if (resumeText.trim()) {
        parts.push({ text: `${instructionText}\n\nRESUME TEXT:\n${resumeText}` });
      } else {
        parts.push({ text: instructionText });
        parts.push({
          inlineData: {
            mimeType: "application/pdf",
            data: pdfBase64,
          },
        });
      }

      const res = await fetch(GEMINI_API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": import.meta.env.VITE_GEMINI_API_KEY,
          },
          body: JSON.stringify({
            contents: [
              {
                parts,
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
            },
          }),
        });

      const data = await res.json();

      if (!res.ok) {
        const apiMessage = data?.error?.message || "Gemini request failed.";
        throw new Error(apiMessage);
      }

      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const parsed = normalizeResult(extractJsonObject(raw));

      onResult(parsed);
    } catch (e) {
      console.error("Resume analysis failed:", e);
      if (e instanceof SyntaxError) {
        setError("AI returned invalid JSON. Please try again.");
      } else {
        setError(e.message || "Analysis failed. Check your API key or try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const hasInput = !!pdfBase64 || !!resumeText.trim();

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "'DM Sans',system-ui,sans-serif" }}>
      {/* Aurora */}
      <div style={{ position: "fixed", inset: 0, zIndex: 0, overflow: "hidden", pointerEvents: "none" }}>
        <div style={{ position: "absolute", width: 700, height: 700, borderRadius: "50%", background: "radial-gradient(circle,rgba(108,99,255,0.18) 0%,transparent 70%)", top: -200, left: -100, animation: "aurora1 12s ease-in-out infinite" }} />
        <div style={{ position: "absolute", width: 500, height: 500, borderRadius: "50%", background: "radial-gradient(circle,rgba(0,212,170,0.14) 0%,transparent 70%)", bottom: -100, right: -100, animation: "aurora2 16s ease-in-out infinite" }} />
        <div style={{ position: "absolute", width: 350, height: 350, borderRadius: "50%", background: "radial-gradient(circle,rgba(255,107,157,0.1) 0%,transparent 70%)", top: "50%", right: "30%", animation: "aurora3 20s ease-in-out infinite" }} />
      </div>

      {/* Header */}
      <div style={{ position: "sticky", top: 0, zIndex: 100, borderBottom: "1px solid rgba(255,255,255,0.06)", backdropFilter: "blur(24px)", background: "rgba(7,11,20,0.8)" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 24px", height: 60, display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 10, background: "linear-gradient(135deg,#6c63ff,#00d4aa)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, boxShadow: "0 0 16px rgba(108,99,255,0.5)" }}>✦</div>
          <span style={{ fontWeight: 800, fontSize: 17, letterSpacing: "-0.5px" }}>Resume<span style={{ color: C.v }}>AI</span></span>
          <span style={{ fontSize: 10, color: C.muted, background: "rgba(108,99,255,0.15)", border: "1px solid rgba(108,99,255,0.25)", borderRadius: 50, padding: "2px 8px", letterSpacing: "1px", fontFamily: "monospace" }}>PRO</span>
        </div>
      </div>

      <div style={{ maxWidth: 980, margin: "0 auto", padding: "60px 24px 40px", position: "relative", zIndex: 1 }}>

        {/* Hero */}
        <div style={{ textAlign: "center", marginBottom: 56 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(108,99,255,0.12)", border: "1px solid rgba(108,99,255,0.25)", borderRadius: 50, padding: "6px 16px", marginBottom: 24 }}>
            <span style={{ fontSize: 14 }}>✦</span>
            <span style={{ fontSize: 12, color: C.v, fontWeight: 600, letterSpacing: "0.5px" }}>AI-Powered Resume Intelligence</span>
          </div>
          <h1 style={{ fontSize: "clamp(36px,6vw,62px)", fontWeight: 900, lineHeight: 1.1, letterSpacing: "-2px", marginBottom: 16 }}>
            Land your dream job<br />
            <span style={{ background: "linear-gradient(135deg,#6c63ff,#00d4aa)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>10× faster.</span>
          </h1>
          <p style={{ color: C.muted, fontSize: 17, lineHeight: 1.7, maxWidth: 520, margin: "0 auto 40px" }}>
            Get your ATS score, skill gap analysis, job match rate, and a step-by-step action plan to reach 100/100.
          </p>

          {/* Feature pills */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center", marginBottom: 0 }}>
            {[["⚡","ATS Score & Fixes"],["🎯","Job Match Analysis"],["📊","Skills Radar"],["🗂️","Section Scores"],["💡","Quick Tips"]].map(([icon,label]) => (
              <div key={label} style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 50, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", fontSize: 13, color: C.muted }}>
                <span>{icon}</span><span>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Main form card */}
        <div style={{ maxWidth: 700, margin: "0 auto" }}>
          <GlassCard style={{ padding: 28 }} glow={C.v}>
            {/* Upload zone */}
            <div className={`upload-zone ${dragOver ? "drag-on" : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileRef.current.click()}
              style={{ marginBottom: 20 }}>
              <input ref={fileRef} type="file" accept=".txt,.md,.pdf" style={{ display: "none" }}
                onChange={(e) => void loadFile(e.target.files[0])} />
              <div style={{ fontSize: 40, marginBottom: 10 }}>{pdfBase64 ? "📄" : "⬆"}</div>
              {fileName ? (
                <div style={{ color: C.g, fontSize: 14, fontWeight: 600 }}>✓ {fileName}</div>
              ) : (
                <>
                  <div style={{ color: C.text, fontSize: 15, fontWeight: 600, marginBottom: 6 }}>Drop your resume here</div>
                  <div style={{ color: C.muted, fontSize: 13 }}>PDF · TXT · MD supported</div>
                </>
              )}
            </div>

            {pdfBase64 && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 14px", borderRadius: 10, background: "rgba(0,212,170,0.08)", border: "1px solid rgba(0,212,170,0.2)", marginBottom: 16 }}>
                <span style={{ color: C.g, fontSize: 13 }}>📄 PDF loaded & ready</span>
                <button onClick={clearLoadedFile} style={{ background: "none", border: "none", color: C.muted, cursor: "pointer", fontSize: 20 }}>×</button>
              </div>
            )}

            {!pdfBase64 && (
              <>
                <div style={{ textAlign: "center", color: C.muted, fontSize: 12, marginBottom: 12 }}>— or paste resume text —</div>
                <textarea
                  style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: C.text, fontFamily: "'DM Mono',monospace", fontSize: 12.5, resize: "vertical", borderRadius: 12, padding: 14, width: "100%", outline: "none", lineHeight: 1.6, marginBottom: 16 }}
                  rows={9} placeholder="Paste resume content here..."
                  value={resumeText} onChange={e => setResumeText(e.target.value)}
                />
              </>
            )}

            {/* JD Toggle */}
            <div style={{ marginBottom: 16, borderRadius: 14, border: "1px solid rgba(0,212,170,0.2)", overflow: "hidden" }}>
              <button onClick={() => setShowJD(!showJD)} style={{ background: "rgba(0,212,170,0.05)", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", padding: "12px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 18 }}>🎯</span>
                  <div style={{ textAlign: "left" }}>
                    <div style={{ color: C.text, fontSize: 13, fontWeight: 600 }}>Add Job Description</div>
                    <div style={{ color: C.muted, fontSize: 11 }}>Optional — unlocks Job Match Score</div>
                  </div>
                </div>
                <span style={{ color: C.g, fontSize: 20, transition: "transform 0.2s", transform: showJD ? "rotate(45deg)" : "none" }}>+</span>
              </button>
              {showJD && (
                <div style={{ padding: "0 16px 14px", borderTop: "1px solid rgba(0,212,170,0.15)" }}>
                  <textarea
                    style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(0,212,170,0.2)", color: C.text, fontFamily: "'DM Mono',monospace", fontSize: 12, resize: "vertical", borderRadius: 10, padding: 12, width: "100%", outline: "none", marginTop: 12 }}
                    rows={5} placeholder="Paste the job description here..."
                    value={jobDesc} onChange={e => setJobDesc(e.target.value)}
                  />
                </div>
              )}
            </div>

            {error && (
              <div style={{ padding: "12px 16px", borderRadius: 12, background: "rgba(255,107,157,0.1)", border: "1px solid rgba(255,107,157,0.3)", color: C.p, fontSize: 13, marginBottom: 14 }}>{error}</div>
            )}

            <button
              onClick={analyze} disabled={loading || !hasInput}
              style={{ background: "linear-gradient(135deg,#6c63ff,#00d4aa)", border: "none", color: "#fff", fontFamily: "'DM Sans',sans-serif", fontWeight: 700, fontSize: 16, padding: 16, borderRadius: 14, cursor: "pointer", width: "100%", boxShadow: "0 4px 24px rgba(108,99,255,0.35)", transition: "all 0.2s", opacity: (loading || !hasInput) ? 0.45 : 1 }}>
              {loading ? (
                <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
                  <span style={{ width: 16, height: 16, border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "#fff", borderRadius: "50%", display: "inline-block", animation: "spin 0.8s linear infinite" }} />
                  {loadingMsg}
                </span>
              ) : "✦  Analyze Resume →"}
            </button>
          </GlassCard>
        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700;800;900&family=DM+Mono:wght@400;500&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-thumb { background: rgba(108,99,255,0.4); border-radius: 2px; }
        @keyframes aurora1 { 0%,100%{transform:translate(0,0) scale(1)} 50%{transform:translate(60px,-40px) scale(1.1)} }
        @keyframes aurora2 { 0%,100%{transform:translate(0,0) scale(1.1)} 50%{transform:translate(-50px,30px) scale(0.9)} }
        @keyframes aurora3 { 0%,100%{transform:translate(0,0) scale(0.9)} 50%{transform:translate(40px,50px) scale(1.15)} }
        @keyframes fadein { from{opacity:0;transform:translateY(18px)} to{opacity:1;transform:translateY(0)} }
        @keyframes spin { to{transform:rotate(360deg)} }
        .upload-zone { border: 1.5px dashed rgba(108,99,255,0.35); border-radius: 16px; padding: 40px 24px; text-align: center; cursor: pointer; transition: all 0.25s; background: rgba(108,99,255,0.03); }
        .upload-zone:hover, .drag-on { border-color: #6c63ff !important; background: rgba(108,99,255,0.09) !important; }
      `}</style>
    </div>
  );
}

// ─── ROOT APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [page, setPage] = useState("home");
  const [result, setResult] = useState(null);

  const handleResult = (r) => { setResult(r); setPage("results"); };
  const handleBack = () => { setPage("home"); };

  if (page === "results" && result) {
    return <ResultsPage result={result} onBack={handleBack} />;
  }
  return <HomePage onResult={handleResult} />;
}
