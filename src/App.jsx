import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// Departments are derived from subject names (no DB change needed).
// Add keywords here as you add papers.
const DEPARTMENTS = {
  "Computer Science": ["java", "c programming", "python", "operating", "database", "data structure", "network", "web", "software", "algorithm", "computer"],
  Mathematics: ["math", "algebra", "calculus", "statistics", "probability", "geometry"],
  Electronics: ["electronic", "circuit", "digital", "signal"],
  Languages: ["english", "kannada", "hindi", "sanskrit"],
};
const deptOf = (s = "") => {
  const t = s.toLowerCase();
  return Object.keys(DEPARTMENTS).find((d) => DEPARTMENTS[d].some((k) => t.includes(k))) || "Other";
};

const SORTS = {
  newest: "Exam year: newest first",
  oldest: "Exam year: oldest first",
  az: "Subject: A to Z",
  added: "Recently added",
};
const PAGE = 9;
const DAY = 86400000;

export default function App() {
  const [papers, setPapers] = useState([]);
  const [search, setSearch] = useState("");
  const [years, setYears] = useState([]);
  const [depts, setDepts] = useState([]);
  const [sort, setSort] = useState("newest");
  const [view, setView] = useState("grid");
  const [savedOnly, setSavedOnly] = useState(false);
  const [visible, setVisible] = useState(PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [saved, setSaved] = useState(() => {
    try { return JSON.parse(localStorage.getItem("pyq-saved")) || []; } catch { return []; }
  });
  const searchRef = useRef(null);
  const progressRef = useRef(null);
  const heroRef = useRef(null);
  const [scrolled, setScrolled] = useState(false);
  const [hint, setHint] = useState(0);

  // Authentication is only requested when a user tries to open/download a paper.
  const [session, setSession] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  const [authStep, setAuthStep] = useState("email");
  const [authEmail, setAuthEmail] = useState("");
  const [authOtp, setAuthOtp] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [pendingAction, setPendingAction] = useState(null);
  const [showProfile, setShowProfile] = useState(false);

  // Contribution upload UI
  const [showContribute, setShowContribute] = useState(false);
  const [contributeSubject, setContributeSubject] = useState("");
  const [contributeYear, setContributeYear] = useState("");
  const [contributeFile, setContributeFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [contributeLoading, setContributeLoading] = useState(false);
  const [contributeError, setContributeError] = useState("");
  const [contributeMessage, setContributeMessage] = useState("");
  const [pendingContribution, setPendingContribution] = useState(false);
  const contributeFileRef = useRef(null);

  useEffect(() => { fetchPapers(); }, []);
  useEffect(() => { localStorage.setItem("pyq-saved", JSON.stringify(saved)); }, [saved]);
  useEffect(() => setVisible(PAGE), [search, years, depts, sort, savedOnly]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  // Press "/" to jump to search
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setHint((h) => h + 1), 2600);
    return () => clearInterval(t);
  }, []);

  // Check the existing Supabase session, but NEVER open the login modal automatically.
  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      setSession(session);
      setAuthChecking(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setAuthChecking(false);
      if (session) setShowLogin(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Scroll effects: progress bar, condensing header, hero parallax
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (progressRef.current) progressRef.current.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
        setScrolled(y > 24);
        if (heroRef.current && !reduce && y < 700) {
          heroRef.current.style.transform = `translateY(${y * 0.25}px)`;
          heroRef.current.style.opacity = String(Math.max(0, 1 - y / 450));
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, []);

  async function fetchPapers() {
    setLoading(true);
    setError("");
    const { data, error } = await supabase
      .from("papers")
      .select("id, subject, year, download_url, created_at");
    if (error) {
      setError(error.message);
    } else {
      setPapers((data || []).map((p) => ({ ...p, dept: deptOf(p.subject) })));
    }
    setLoading(false);
  }

  // Filter options are built from the real data, with counts
  const count = (key) => {
    const m = {};
    papers.forEach((p) => { m[p[key]] = (m[p[key]] || 0) + 1; });
    return m;
  };
  const yearCounts = useMemo(() => count("year"), [papers]);
  const deptCounts = useMemo(() => count("dept"), [papers]);
  const yearList = Object.keys(yearCounts).map(Number).sort((a, b) => b - a);
  const deptList = Object.keys(deptCounts).sort();
  const hints = useMemo(() => [...new Set(papers.map((p) => p.subject))].slice(0, 6), [papers]);
  const placeholder = hints.length ? `Search "${hints[hint % hints.length]}"` : "Search papers";

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = papers.filter((p) =>
      (!q || p.subject.toLowerCase().includes(q) || String(p.year).includes(q) || p.dept.toLowerCase().includes(q)) &&
      (!years.length || years.includes(p.year)) &&
      (!depts.length || depts.includes(p.dept)) &&
      (!savedOnly || saved.includes(p.id))
    );
    const by = {
      newest: (a, b) => b.year - a.year || a.subject.localeCompare(b.subject),
      oldest: (a, b) => a.year - b.year || a.subject.localeCompare(b.subject),
      az: (a, b) => a.subject.localeCompare(b.subject),
      added: (a, b) => new Date(b.created_at) - new Date(a.created_at),
    };
    return list.sort(by[sort]);
  }, [papers, search, years, depts, savedOnly, saved, sort]);

  const toggle = (setter) => (v) =>
    setter((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));
  const toggleYear = toggle(setYears);
  const toggleDept = toggle(setDepts);
  const toggleSave = (id) => setSaved((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  function clearFilters() {
    setSearch(""); setYears([]); setDepts([]); setSavedOnly(false);
  }
  function performPaperAction(p, action) {
    if (!p?.download_url) {
      setToast("No PDF available for this paper yet.");
      return;
    }

    if (action === "view") {
      window.open(p.download_url, "_blank", "noopener,noreferrer");
      return;
    }

    const link = document.createElement("a");
    link.href = p.download_url;
    link.download = `${p.subject || "paper"}-${p.year || ""}.pdf`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function requestPaperAccess(p, action) {
    if (!p?.download_url) {
      setToast("No PDF available for this paper yet.");
      return;
    }

    const {
      data: { session: currentSession },
    } = await supabase.auth.getSession();

    if (currentSession) {
      setSession(currentSession);
      performPaperAction(p, action);
      return;
    }

    setPendingAction({ paper: p, action });
    setAuthError("");
    setAuthMessage("");
    setAuthEmail("");
    setAuthOtp("");
    setAuthStep("email");
    setShowLogin(true);
  }

  async function sendLoginCode() {
    const email = authEmail.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError("Enter a valid email address.");
      return;
    }

    setAuthLoading(true);
    setAuthError("");
    setAuthMessage("");

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });

    setAuthLoading(false);

    if (error) {
      setAuthError(error.message);
      return;
    }

    setAuthStep("otp");
    setAuthMessage("We sent a 6-digit code to your email.");
  }

  async function verifyLoginCode() {
    const email = authEmail.trim().toLowerCase();
    const token = authOtp.trim();

    if (!/^\d{6}$/.test(token)) {
      setAuthError("Enter the 6-digit code from your email.");
      return;
    }

    setAuthLoading(true);
    setAuthError("");
    setAuthMessage("");

    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: "email",
    });

    setAuthLoading(false);

    if (error) {
      setAuthError(error.message);
      return;
    }

    setSession(data?.session || null);

    const action = pendingAction;
    const shouldContinueContribution = pendingContribution;
    setPendingAction(null);
    setPendingContribution(false);
    setShowLogin(false);
    setAuthStep("email");
    setAuthOtp("");
    setAuthMessage("");

    if (action?.paper) {
      setTimeout(() => performPaperAction(action.paper, action.action), 0);
    } else if (shouldContinueContribution) {
      setTimeout(() => setShowContribute(true), 0);
    }
  }

  function openLoginMenu(keepContribution = false) {
    setPendingAction(null);
    if (!keepContribution) setPendingContribution(false);
    setAuthError("");
    setAuthMessage("");
    setAuthEmail("");
    setAuthOtp("");
    setAuthStep("email");
    setShowLogin(true);
    setShowProfile(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setShowProfile(false);
    setToast("Signed out successfully.");
  }

  function closeLogin() {
    setShowLogin(false);
    setPendingAction(null);
    setPendingContribution(false);
    setAuthError("");
    setAuthMessage("");
    setAuthOtp("");
    setAuthStep("email");
  }

  function openContribute() {
    setContributeError("");
    setContributeMessage("");
    setShowContribute(true);
  }

  function closeContribute() {
    if (contributeLoading) return;
    setShowContribute(false);
    setIsDragging(false);
    setContributeError("");
    setContributeMessage("");
  }

  function handleContributionFile(file) {
    if (!file) return;
    setContributeError("");
    setContributeMessage("");
    if (file.type !== "application/pdf") {
      setContributeFile(null);
      setContributeError("Only PDF files are accepted.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setContributeFile(null);
      setContributeError("The PDF must be 10 MB or smaller.");
      return;
    }
    setContributeFile(file);
  }

  async function submitContribution() {
    if (!session) {
      setPendingContribution(true);
      setShowContribute(false);
      openLoginMenu(true);
      return;
    }
    const subject = contributeSubject.trim();
    if (!subject) { setContributeError("Enter the subject name."); return; }
    if (!contributeYear) { setContributeError("Select the exam year."); return; }
    if (!contributeFile) { setContributeError("Choose a PDF to upload."); return; }

    setContributeLoading(true);
    setContributeError("");
    setContributeMessage("Uploading your paper…");

    const safeName = contributeFile.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${session.user.id}/${Date.now()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from("papers").upload(path, contributeFile, {
      cacheControl: "3600", upsert: false, contentType: "application/pdf",
    });

    if (uploadError) {
      setContributeLoading(false);
      setContributeMessage("");
      setContributeError(uploadError.message);
      return;
    }

    const { data: publicData } = supabase.storage.from("papers").getPublicUrl(path);
    const downloadUrl = publicData?.publicUrl;
    if (!downloadUrl) {
      setContributeLoading(false);
      setContributeMessage("");
      setContributeError("The file uploaded, but its public URL could not be created.");
      return;
    }

    const { error: insertError } = await supabase.from("papers").insert({
      subject, year: Number(contributeYear), download_url: downloadUrl,
    });
    if (insertError) {
      setContributeLoading(false);
      setContributeMessage("");
      setContributeError(insertError.message);
      return;
    }

    setContributeLoading(false);
    setContributeMessage("Paper submitted successfully. Thank you for helping other students.");
    setContributeSubject("");
    setContributeYear("");
    setContributeFile(null);
    await fetchPapers();
    setTimeout(() => { setShowContribute(false); setContributeMessage(""); }, 1200);
  }

  const activeCount = years.length + depts.length + (savedOnly ? 1 : 0) + (search ? 1 : 0);
  const shown = filtered.slice(0, visible);
  const isNew = (p) => Date.now() - new Date(p.created_at) < 30 * DAY;

  const stats = [
    [deptList.length, "Departments"],
    [new Set(papers.map((p) => p.subject)).size, "Subjects"],
    [yearList.length, "Exam years"],
    [papers.length, "Papers"],
  ];

  return (
    <div className="min-h-screen bg-[var(--color-cream)]">
      <style>{`
        @keyframes word-rise { from { transform: translateY(110%); } to { transform: none; } }
        .word-rise { animation: word-rise .8s cubic-bezier(.2,.8,.2,1) both; }
        .reveal { opacity: 0; transform: translateY(28px); transition: opacity .6s ease, transform .7s cubic-bezier(.2,.8,.2,1); }
        .reveal-in { opacity: 1; transform: none; }
        @media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; scroll-padding-top: 5rem; } }
        @media (prefers-reduced-motion: reduce) { .reveal { opacity: 1; transform: none; transition: none; } .word-rise { animation: none; } }
      `}</style>
      {/* HEADER */}
      <header className={`sticky top-0 z-50 bg-[var(--color-navy)] text-white transition-shadow duration-300 ${scrolled ? "shadow-lg shadow-black/25" : ""}`}>
        <div className={`max-w-7xl mx-auto px-6 flex items-center justify-between transition-all duration-300 ${scrolled ? "py-2.5" : "py-4"}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[var(--color-gold)] flex items-center justify-center font-bold text-xl text-[var(--color-navy)]">P</div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">PYQ Portal</h1>
              <p className="text-xs text-white/60">Previous year question papers</p>
            </div>
          </div>
          <nav className="flex items-center gap-8 text-sm font-medium">
            <a href="#Contribute" className="hover:text-[var(--color-gold)] transition">Contribute</a>
            {session ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowProfile((v) => !v)}
                  className="flex items-center gap-2 hover:text-[var(--color-gold)] transition"
                  aria-expanded={showProfile}
                >
                  <span className="w-8 h-8 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-xs font-semibold">
                    {(session.user?.email || "U").charAt(0).toUpperCase()}
                  </span>
                  <span className="max-w-[140px] truncate">{(session.user?.email || "User").split("@")[0]}</span>
                  <svg className={`w-3.5 h-3.5 transition-transform ${showProfile ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {showProfile && (
                  <div className="absolute right-0 top-11 w-60 rounded-2xl bg-white text-gray-800 shadow-2xl border border-gray-100 p-4 z-[60]">
                    <p className="text-sm font-semibold text-[var(--color-navy)] truncate">{(session.user?.email || "User").split("@")[0]}</p>
                    <p className="text-xs text-gray-400 mt-1 truncate">{session.user?.email}</p>
                    <div className="h-px bg-gray-100 my-3" />
                    <button type="button" onClick={signOut} className="w-full text-left px-3 py-2 rounded-xl text-sm text-gray-600 hover:bg-gray-50 hover:text-red-600 transition">Sign out</button>
                  </div>
                )}
              </div>
            ) : (
              <button type="button" onClick={openLoginMenu} className="hover:text-[var(--color-gold)] transition">Login</button>
            )}
          </nav>
        </div>
        <div ref={progressRef} className="absolute bottom-0 left-0 h-0.5 w-full bg-[var(--color-gold)] origin-left" style={{ transform: "scaleX(0)" }} />
      </header>

      {/* HERO with search */}
      <section className="bg-[var(--color-navy)] text-white pb-28 pt-14">
        <div className="max-w-7xl mx-auto px-6">
          <div ref={heroRef} className="will-change-transform">
          <TypingHero />
          <p className="text-white/70 max-w-xl text-lg mb-8">
            Search by subject, department or year. Save the papers you need and come back to them later.
          </p>
          </div>
          <div className="max-w-2xl mt-2">
            <div className="flex items-center rounded-full bg-white/10 backdrop-blur-sm border border-white/20 pl-6 pr-2 py-2 transition focus-within:border-[var(--color-gold)] focus-within:bg-white/15 focus-within:ring-4 focus-within:ring-[var(--color-gold)]/25">
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={placeholder}
                aria-label="Search papers"
                className="flex-1 min-w-0 bg-transparent text-white placeholder-white/50 caret-[var(--color-gold)] text-lg py-2.5 focus:outline-none"
              />
              {search ? (
                <button onClick={() => setSearch("")} aria-label="Clear search" className="px-3 text-white/60 hover:text-white text-2xl leading-none">×</button>
              ) : (
                <kbd className="hidden sm:block mr-3 text-xs text-white/50 border border-white/25 rounded px-1.5 py-0.5">/</kbd>
              )}
              <button onClick={() => searchRef.current?.focus()} aria-label="Search" className="w-12 h-12 shrink-0 rounded-full bg-[var(--color-gold)] text-[var(--color-navy)] flex items-center justify-center hover:scale-105 transition">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </button>
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              {deptList.map((d) => (
                <button
                  key={d}
                  onClick={() => toggleDept(d)}
                  aria-pressed={depts.includes(d)}
                  className={`px-3.5 py-1.5 rounded-full text-sm border transition ${depts.includes(d) ? "bg-[var(--color-gold)] text-[var(--color-navy)] border-[var(--color-gold)]" : "border-white/25 text-white/80 hover:border-white/60"}`}
                >{d}</button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* STATS */}
      <div className="max-w-7xl mx-auto px-6 -mt-10 relative z-10">
        <div className="bg-white rounded-2xl shadow-lg grid grid-cols-2 md:grid-cols-4 divide-x divide-gray-100 overflow-hidden">
          {stats.map(([n, label]) => (
            <div key={label} className="py-7 text-center">
              <div className="text-3xl font-bold text-[var(--color-navy)]">{loading ? "…" : <CountUp to={n} />}</div>
              <div className="text-sm text-gray-500 mt-1">{label}</div>
            </div>
          ))}
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-6 py-12 flex flex-col lg:flex-row gap-8">
        {/* SIDEBAR */}
        <aside className="w-full lg:w-72 shrink-0">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 lg:sticky lg:top-24">
            <div className="flex items-center gap-2 mb-6">
              <svg className="w-4 h-4 text-[var(--color-navy)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
              </svg>
              <h3 className="font-semibold text-[var(--color-navy)]">Filter Papers</h3>
              {activeCount > 0 && <span className="ml-auto text-xs bg-[var(--color-gold)] text-white rounded-full px-2 py-0.5">{activeCount}</span>}
            </div>

            <div className="mb-6">
              <label className="text-xs font-semibold tracking-wider text-gray-500 uppercase mb-2 block">Search</label>
              <div className="relative">
                <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  placeholder="Subject or year..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-gold)]/40 focus:border-[var(--color-gold)]"
                />
              </div>
            </div>

            <label className="flex items-center justify-between mb-6 cursor-pointer">
              <span className="text-sm text-gray-700">Saved papers only</span>
              <input type="checkbox" checked={savedOnly} onChange={(e) => setSavedOnly(e.target.checked)} className="w-4 h-4 accent-[var(--color-gold)]" />
            </label>

            <FilterGroup title="Department" items={deptList} counts={deptCounts} selected={depts} onToggle={toggleDept} />
            <FilterGroup title="Exam Year" items={yearList} counts={yearCounts} selected={years} onToggle={toggleYear} cols />

            <button onClick={clearFilters} className="text-sm text-[var(--color-navy)] hover:underline font-medium">
              Clear all filters
            </button>
          </div>
        </aside>

        {/* RESULTS */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-2xl font-semibold text-[var(--color-navy)]">All papers</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                {loading ? "Loading papers…" : `Showing ${shown.length} of ${filtered.length} papers`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="Sort papers"
                className="px-3 py-2 rounded-full border border-gray-200 bg-white text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-gold)]/40"
              >
                {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <div className="flex rounded-full border border-gray-200 bg-white overflow-hidden" role="group" aria-label="Layout">
                {["grid", "list"].map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    aria-pressed={view === v}
                    className={`px-3 py-2 text-sm capitalize ${view === v ? "bg-[var(--color-navy)] text-white" : "text-gray-600 hover:bg-gray-50"}`}
                  >{v}</button>
                ))}
              </div>
              <button
                onClick={() => setSavedOnly((s) => !s)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium ${savedOnly ? "border-[var(--color-gold)] bg-amber-50" : "border-gray-200 bg-white"} text-gray-700`}
              >
                Saved
                <span className="bg-[var(--color-gold)] text-white text-xs font-bold min-w-5 h-5 px-1 rounded-full flex items-center justify-center">{saved.length}</span>
              </button>
            </div>
          </div>

          {/* Active filter chips */}
          {activeCount > 0 && (
            <div className="flex flex-wrap gap-2 mb-5">
              {search && <Chip label={`"${search}"`} onRemove={() => setSearch("")} />}
              {depts.map((d) => <Chip key={d} label={d} onRemove={() => toggleDept(d)} />)}
              {years.map((y) => <Chip key={y} label={y} onRemove={() => toggleYear(y)} />)}
              {savedOnly && <Chip label="Saved only" onRemove={() => setSavedOnly(false)} />}
            </div>
          )}

          {loading && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {[...Array(6)].map((_, i) => <div key={i} className="h-64 rounded-3xl bg-white border border-gray-100 animate-pulse" />)}
            </div>
          )}

          {!loading && error && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-red-700">
              <h3 className="font-semibold mb-2">Could not load papers</h3>
              <p className="text-sm mb-4">{error}</p>
              <button onClick={fetchPapers} className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium">Try again</button>
            </div>
          )}

          {!loading && !error && (
            <div className={view === "grid" ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6" : "flex flex-col gap-4"}>
              {shown.map((p, i) => {
                const isSaved = saved.includes(p.id);
                const list = view === "list";
                return (
                  <Reveal key={p.id} delay={(i % 3) * 80} className="h-full">
                  <article className={`h-full bg-white border border-gray-100 hover:border-[var(--color-gold)]/60 hover:-translate-y-0.5 hover:shadow-lg transition ${list ? "rounded-2xl flex items-center gap-5 p-5" : "rounded-3xl p-5 flex flex-col min-h-[220px]"}`}>
                      <div className={list ? "flex-1 min-w-0" : "flex-1 mb-8"}>
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">{p.dept}</span>
                            {isNew(p) && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700">New</span>}
                          </div>
                          {!list && <SaveButton saved={isSaved} onClick={() => toggleSave(p.id)} />}
                        </div>
                        <h3 className={`font-semibold text-[var(--color-navy)] leading-snug ${list ? "text-lg truncate" : "text-lg"}`}>{p.subject}</h3>
                        <p className="text-gray-500 mt-1 text-sm">Previous year question paper</p>
                      </div>
                      <div className={`flex items-center gap-3 ${list ? "" : "justify-between"}`}>
                        <div className={list ? "text-right" : ""}>
                          <div className={`font-[family-name:var(--font-serif)] text-[var(--color-navy)] leading-none ${list ? "text-2xl" : "text-3xl"}`}>{p.year}</div>
                          <div className="text-[11px] text-gray-400 mt-1">Exam year</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => requestPaperAccess(p, "view")} className="px-3.5 py-2 rounded-lg bg-[var(--color-navy)] text-white text-xs font-medium hover:opacity-90">View</button>
                          <button
                            type="button"
                            onClick={() => requestPaperAccess(p, "download")}
                            aria-label={`Download ${p.subject} ${p.year}`}
                            className="px-3.5 py-2 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50"
                          >Download</button>
                          {list && <SaveButton saved={isSaved} onClick={() => toggleSave(p.id)} />}
                        </div>
                      </div>
                    </article>
                  </Reveal>
                );
              })}
            </div>
          )}

          {!loading && !error && filtered.length > visible && (
            <div className="text-center mt-8">
              <button onClick={() => setVisible((v) => v + PAGE)} className="px-6 py-3 rounded-full bg-white border border-gray-200 text-sm font-medium text-[var(--color-navy)] hover:border-[var(--color-gold)]">
                Show {Math.min(PAGE, filtered.length - visible)} more papers
              </button>
            </div>
          )}

          {!loading && !error && filtered.length === 0 && (
            <div className="text-center py-20">
              <h3 className="text-lg font-semibold text-gray-600">No papers match these filters</h3>
              <p className="text-sm text-gray-400 mt-1 mb-4">Remove a filter or search for a different subject.</p>
              <button onClick={clearFilters} className="px-5 py-2 rounded-full bg-[var(--color-navy)] text-white text-sm font-medium">Clear all filters</button>
            </div>
          )}
        </div>
      </main>

      {/* CONTRIBUTE */}
      <section id="Contribute" className="bg-[var(--color-gold)] mt-12 overflow-hidden relative">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full border border-[var(--color-navy)]/10" />
        <div className="absolute -left-28 -bottom-32 w-80 h-80 rounded-full border border-[var(--color-navy)]/10" />
        <div className="max-w-7xl mx-auto px-6 py-16 relative">
          <div className="grid lg:grid-cols-[1fr_auto] items-center gap-10">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--color-navy)]/10 text-[var(--color-navy)] text-xs font-semibold tracking-wide uppercase mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-navy)] animate-pulse" />
                Student contribution
              </div>
              <h2 className="font-[family-name:var(--font-serif)] text-4xl md:text-5xl leading-tight text-[var(--color-navy)]">Have a paper that is missing?</h2>
              <p className="mt-4 text-[var(--color-navy)]/70 text-base md:text-lg max-w-xl leading-relaxed">Add a previous-year paper to the portal and help the next student find it faster. Upload the PDF, add the subject and exam year, and we will add it to the collection.</p>
              <div className="flex flex-wrap gap-3 mt-7 text-sm text-[var(--color-navy)]/75">
                <span className="px-3 py-2 rounded-xl bg-white/45 border border-[var(--color-navy)]/10">PDF only</span>
                <span className="px-3 py-2 rounded-xl bg-white/45 border border-[var(--color-navy)]/10">Up to 10 MB</span>
                <span className="px-3 py-2 rounded-xl bg-white/45 border border-[var(--color-navy)]/10">Subject + year</span>
              </div>
            </div>
            <button type="button" onClick={openContribute} className="group w-full sm:w-auto min-w-[230px] px-7 py-5 rounded-2xl bg-[var(--color-navy)] text-white shadow-xl shadow-[var(--color-navy)]/20 hover:-translate-y-1 hover:shadow-2xl transition-all duration-300">
              <span className="flex items-center justify-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center group-hover:bg-[var(--color-gold)] group-hover:text-[var(--color-navy)] transition">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v4a2 2 0 002 2h10a2 2 0 002-2v-4" /></svg>
                </span>
                <span className="text-left"><span className="block text-sm font-semibold">Upload a paper</span><span className="block text-xs text-white/50 mt-0.5">Open contribution panel</span></span>
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* CONTRIBUTION MODAL */}
      {showContribute && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) closeContribute(); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="contribute-title" className="relative w-full max-w-2xl rounded-3xl bg-white shadow-2xl overflow-hidden">
            <div className="bg-[var(--color-navy)] text-white px-7 sm:px-8 py-6">
              <button type="button" onClick={closeContribute} aria-label="Close contribution" className="absolute top-4 right-4 w-9 h-9 rounded-full text-white/50 hover:text-white hover:bg-white/10 text-2xl leading-none">×</button>
              <div className="flex items-center gap-4 pr-8">
                <div className="w-12 h-12 rounded-2xl bg-[var(--color-gold)] text-[var(--color-navy)] flex items-center justify-center shrink-0"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v4a2 2 0 002 2h10a2 2 0 002-2v-4" /></svg></div>
                <div><h2 id="contribute-title" className="text-2xl font-semibold">Contribute a paper</h2><p className="text-sm text-white/55 mt-1">Help build a better question-paper collection.</p></div>
              </div>
            </div>
            <div className="p-7 sm:p-8">
              <div className="grid sm:grid-cols-2 gap-4 mb-5">
                <div><label className="block text-xs font-semibold tracking-wider text-gray-500 uppercase mb-2">Subject</label><input value={contributeSubject} onChange={(e) => setContributeSubject(e.target.value)} placeholder="e.g. Java Programming" className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-gold)]/40 focus:border-[var(--color-gold)]" /></div>
                <div><label className="block text-xs font-semibold tracking-wider text-gray-500 uppercase mb-2">Exam year</label><select value={contributeYear} onChange={(e) => setContributeYear(e.target.value)} className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-gold)]/40 focus:border-[var(--color-gold)]"><option value="">Select year</option>{Array.from(new Set([...(yearList.length ? yearList : []), new Date().getFullYear(), new Date().getFullYear() - 1, new Date().getFullYear() - 2, new Date().getFullYear() - 3])).sort((a, b) => b - a).map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
              </div>
              <input ref={contributeFileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => handleContributionFile(e.target.files?.[0])} />
              <button type="button" onClick={() => contributeFileRef.current?.click()} onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }} onDragEnter={(e) => { e.preventDefault(); setIsDragging(true); }} onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }} onDrop={(e) => { e.preventDefault(); setIsDragging(false); handleContributionFile(e.dataTransfer.files?.[0]); }} className={`w-full rounded-2xl border-2 border-dashed p-7 text-center transition ${isDragging ? "border-[var(--color-gold)] bg-amber-50 scale-[1.01]" : "border-gray-200 hover:border-[var(--color-gold)] hover:bg-gray-50"}`}>
                {contributeFile ? (
                  <div className="flex items-center justify-center gap-4 text-left"><div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 3h7l4 4v14H7a2 2 0 01-2-2V5a2 2 0 012-2z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M14 3v5h5" /></svg></div><div className="min-w-0"><p className="text-sm font-semibold text-[var(--color-navy)] truncate max-w-[320px]">{contributeFile.name}</p><p className="text-xs text-gray-400 mt-1">{(contributeFile.size / 1024 / 1024).toFixed(2)} MB · PDF ready</p></div><span className="ml-auto text-xs font-medium text-[var(--color-navy)]">Change</span></div>
                ) : (
                  <><div className="mx-auto w-12 h-12 rounded-2xl bg-[var(--color-navy)] text-[var(--color-gold)] flex items-center justify-center mb-4"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v4a2 2 0 002 2h10a2 2 0 002-2v-4" /></svg></div><p className="text-sm font-semibold text-[var(--color-navy)]">Drop your PDF here</p><p className="text-xs text-gray-400 mt-1">or click to browse from your computer · Max 10 MB</p></>
                )}
              </button>
              {contributeError && <p className="mt-3 text-sm text-red-600">{contributeError}</p>}
              {contributeMessage && <p className="mt-3 text-sm text-emerald-600">{contributeMessage}</p>}
              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 mt-6"><p className="text-xs text-gray-400">By submitting, you confirm this is a legitimate academic paper.</p><button type="button" onClick={submitContribution} disabled={contributeLoading} className="px-6 py-3 rounded-xl bg-[var(--color-navy)] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60">{contributeLoading ? "Uploading…" : session ? "Submit paper" : "Sign in & submit"}</button></div>
            </div>
          </div>
        </div>
      )}

      {!authChecking && showLogin && !session && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="login-title"
            className="relative w-full max-w-md rounded-3xl bg-white shadow-2xl p-7 sm:p-8"
          >
            <button
              type="button"
              onClick={closeLogin}
              aria-label="Close login"
              className="absolute top-4 right-4 w-9 h-9 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 text-2xl leading-none"
            >
              ×
            </button>

            {authStep === "email" ? (
              <>
                <div className="w-12 h-12 rounded-2xl bg-[var(--color-navy)] flex items-center justify-center mb-5">
                  <svg className="w-6 h-6 text-[var(--color-gold)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 8l9 6 9-6M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </div>
                <h2 id="login-title" className="text-2xl font-semibold text-[var(--color-navy)]">Sign in to continue</h2>
                <p className="text-sm text-gray-500 mt-2 mb-6">Verify your email to access this question paper.</p>

                <label className="block text-sm font-medium text-gray-700 mb-2">Email address</label>
                <input
                  autoFocus
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") sendLoginCode(); }}
                  placeholder="you@example.com"
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-gold)]/40 focus:border-[var(--color-gold)]"
                />

                {authError && <p className="mt-3 text-sm text-red-600">{authError}</p>}
                {authMessage && <p className="mt-3 text-sm text-emerald-600">{authMessage}</p>}

                <button
                  type="button"
                  onClick={sendLoginCode}
                  disabled={authLoading}
                  className="w-full mt-5 px-5 py-3 rounded-xl bg-[var(--color-navy)] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {authLoading ? "Sending code…" : "Send verification code"}
                </button>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-[var(--color-navy)] flex items-center justify-center mb-5">
                  <svg className="w-6 h-6 text-[var(--color-gold)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 15v2m-6 4h12a2 2 0 002-2v-7a2 2 0 00-2-2H6a2 2 0 00-2 2v7a2 2 0 002 2zm3-9V7a3 3 0 016 0v3" />
                  </svg>
                </div>
                <h2 id="login-title" className="text-2xl font-semibold text-[var(--color-navy)]">Check your email</h2>
                <p className="text-sm text-gray-500 mt-2 mb-6">Enter the 6-digit code we sent to <span className="font-medium text-gray-700">{authEmail}</span>.</p>

                <label className="block text-sm font-medium text-gray-700 mb-2">Verification code</label>
                <input
                  autoFocus
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={authOtp}
                  onChange={(e) => setAuthOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  onKeyDown={(e) => { if (e.key === "Enter") verifyLoginCode(); }}
                  placeholder="123456"
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 text-center tracking-[0.35em] text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-gold)]/40 focus:border-[var(--color-gold)]"
                />

                {authError && <p className="mt-3 text-sm text-red-600">{authError}</p>}
                {authMessage && <p className="mt-3 text-sm text-emerald-600">{authMessage}</p>}

                <button
                  type="button"
                  onClick={verifyLoginCode}
                  disabled={authLoading || authOtp.length !== 6}
                  className="w-full mt-5 px-5 py-3 rounded-xl bg-[var(--color-navy)] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {authLoading ? "Verifying…" : "Verify and continue"}
                </button>

                <div className="flex items-center justify-between mt-4 text-sm">
                  <button
                    type="button"
                    onClick={() => { setAuthStep("email"); setAuthOtp(""); setAuthError(""); setAuthMessage(""); }}
                    className="text-gray-500 hover:text-[var(--color-navy)]"
                  >
                    Change email
                  </button>
                  <button
                    type="button"
                    onClick={sendLoginCode}
                    disabled={authLoading}
                    className="text-[var(--color-navy)] font-medium hover:underline disabled:opacity-50"
                  >
                    Resend code
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[var(--color-navy)] text-white text-sm px-4 py-2.5 rounded-full shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

function TypingHero() {
  const text = "Find your exam papers in seconds.";
  const [value, setValue] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let timer;
    if (!deleting && value.length < text.length) {
      timer = setTimeout(() => setValue(text.slice(0, value.length + 1)), 85);
    } else if (!deleting && value.length === text.length) {
      timer = setTimeout(() => setDeleting(true), 1700);
    } else if (deleting && value.length > 0) {
      timer = setTimeout(() => setValue(text.slice(0, value.length - 1)), 45);
    } else if (deleting && value.length === 0) {
      timer = setTimeout(() => setDeleting(false), 500);
    }
    return () => clearTimeout(timer);
  }, [value, deleting]);

  return (
    <h2 className="font-[family-name:var(--font-serif)] text-5xl md:text-6xl leading-tight mb-5 min-h-[1.25em]">
      {value}<span className="inline-block w-[3px] h-[0.9em] ml-1 align-[-0.08em] bg-[var(--color-gold)] animate-pulse" aria-hidden="true" />
    </h2>
  );
}

function FilterGroup({ title, items, counts, selected, onToggle, cols }) {
  return (
    <div className="mb-6 last:mb-0">
      <h4 className="text-xs font-semibold tracking-wider text-gray-500 uppercase mb-3">{title}</h4>
      <div className={cols ? "grid grid-cols-2 gap-2.5" : "flex flex-col gap-2.5"}>
        {items.map((item) => (
          <label key={item} className="flex items-center gap-2.5 cursor-pointer group">
            <input type="checkbox" checked={selected.includes(item)} onChange={() => onToggle(item)} className="w-4 h-4 accent-[var(--color-gold)]" />
            <span className="text-sm text-gray-700 group-hover:text-[var(--color-navy)] flex-1">{item}</span>
            <span className="text-xs text-gray-400">{counts[item]}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function Chip({ label, onRemove }) {
  return (
    <button onClick={onRemove} className="flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-white border border-gray-200 text-sm text-gray-700 hover:border-[var(--color-gold)]">
      {label}
      <span aria-label="Remove filter" className="text-gray-400 text-base leading-none">×</span>
    </button>
  );
}

// Fades and lifts its children into view once, the first time they scroll in
function Reveal({ children, delay = 0, className = "" }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } },
      { rootMargin: "0px 0px -8% 0px" }
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${shown ? "reveal-in" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

// Counts up to a number when it first scrolls into view
function CountUp({ to }) {
  const ref = useRef(null);
  const [val, setVal] = useState(0);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.4 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!seen) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setVal(to); return; }
    let raf, start;
    const step = (t) => {
      start ??= t;
      const p = Math.min((t - start) / 1000, 1);
      setVal(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [seen, to]);
  return <span ref={ref}>{val}</span>;
}

function SaveButton({ saved, onClick }) {
  return (
    <button
      onClick={onClick}
      aria-label={saved ? "Remove from saved" : "Save paper"}
      aria-pressed={saved}
      className={`p-2.5 rounded-xl border transition ${saved ? "border-[var(--color-gold)] text-[var(--color-gold)]" : "border-gray-200 text-gray-400 hover:text-[var(--color-gold)]"}`}
    >
      <svg className="w-5 h-5" fill={saved ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
      </svg>
    </button>
  );
}
