
import {
  auth,
  googleProvider,
  db,
  realtimeDB
} from "./firebase-config.js";

import {
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  ref,
  push,
  set,
  get,
  remove,
  onValue,
  query as dbQuery,
  limitToLast
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

/* =====================================
   GLOBAL VARIABLES
===================================== */

let currentUser = null;
let studentProfile = null;
let selectedMode = "solo";
let selectedSubject = "";
let activeChatListener = null;
let activeQuizListener = null;
let quizQuestions = [];
let currentQuestion = 0;
let quizScore = 0;
let quizStartedAt = null;
let quizTimerInterval = null;
let soloQuestionInterval = null;
let soloSecondsLeft = 10;
const SOLO_SECONDS_PER_QUESTION = 10;

const $ = (id) => document.getElementById(id);

function notify(message) {
  const toast = $("toast");

  if (!toast) {
    console.log(message);
    return;
  }

  toast.textContent = message;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 3000);
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function getSection() {
  return studentProfile?.section || "";
}

function getStudentName() {
  return studentProfile?.name || currentUser?.displayName || "Student";
}

function normalizeGroupPart(value = "") {
  return String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function getSectionChatKey(profile = studentProfile) {
  return `${normalizeGroupPart(profile?.course || "unknown-course")}__${normalizeGroupPart(profile?.section || "unassigned")}`;
}

/* =====================================
   NAVIGATION
===================================== */

document.querySelectorAll(".nav-link").forEach((button) => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

document.querySelectorAll("[data-go]").forEach((button) => {
  button.addEventListener("click", () => {
    showPage(button.dataset.go);
  });
});

function showPage(pageId) {
  document.querySelectorAll(".page").forEach((page) => {
    page.classList.remove("active");
  });

  document.querySelectorAll(".nav-link").forEach((button) => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageId
    );
  });

  const selectedPage = $(pageId);

  if (selectedPage) {
    selectedPage.classList.add("active");
  }

  if (pageId === "class-schedule" || pageId === "schedule") loadSchedule();
  if (pageId === "classmates") loadStudents();
  if (pageId === "announcements") loadAnnouncements();
  if (pageId === "notes") loadNotes();
}

/* =====================================
   GOOGLE AUTHENTICATION + APP ACCESS
===================================== */

function showWelcomeScreen() {
  // Show the dedicated welcome/login screen and keep the dashboard hidden
  // until Firebase confirms that a student is signed in.
  const hasWelcomeMarkup = Boolean($("authScreen"));
  $("authScreen")?.classList.remove("hidden");
  $("registrationScreen")?.classList.add("hidden");
  if (hasWelcomeMarkup) {
    document.querySelector(".topbar")?.classList.add("hidden");
    document.querySelector(".app-layout")?.classList.add("hidden");
  } else {
    document.querySelector(".topbar")?.classList.remove("hidden");
    document.querySelector(".app-layout")?.classList.remove("hidden");
    $("signInBtn")?.classList.remove("hidden");
    $("signOutBtn")?.classList.add("hidden");
    showPage("dashboard");
  }
}

function showRegistrationScreen() {
  // First-time users complete their profile before the dashboard is shown.
  if (!$("registrationScreen")) {
    document.querySelector(".topbar")?.classList.remove("hidden");
    document.querySelector(".app-layout")?.classList.remove("hidden");
    $("signInBtn")?.classList.add("hidden");
    $("signOutBtn")?.classList.remove("hidden");
    showPage("classmates");
    notify("Please complete your name, course, and section in your profile.");
    return;
  }
  $("authScreen")?.classList.add("hidden");
  $("registrationScreen")?.classList.remove("hidden");
  document.querySelector(".topbar")?.classList.add("hidden");
  document.querySelector(".app-layout")?.classList.add("hidden");

  $("registrationName").value =
    studentProfile?.name || currentUser?.displayName || "";

  $("registrationGoogleName").textContent =
    currentUser?.displayName || "Google account connected";

  $("registrationGoogleEmail").textContent =
    currentUser?.email || "";

  if (currentUser?.photoURL) {
    $("registrationPhoto").src = currentUser.photoURL;
    $("registrationPhoto").classList.remove("hidden");
  } else {
    $("registrationPhoto").classList.add("hidden");
  }
}

function showStudentApp() {
  $("authScreen")?.classList.add("hidden");
  $("registrationScreen")?.classList.add("hidden");
  document.querySelector(".topbar")?.classList.remove("hidden");
  document.querySelector(".app-layout")?.classList.remove("hidden");

  $("userName").textContent = `Welcome, ${getStudentName()}!`;
  $("signOutBtn")?.classList.remove("hidden");
  showPage("dashboard");
}

$("signInBtn")?.addEventListener("click", async () => {
  const button = $("signInBtn");
  button.disabled = true;
  button.innerHTML = '<span class="google-g">G</span> Connecting to Google...';

  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    console.error("Sign-in error:", error);

    if (error.code === "auth/unauthorized-domain") {
      notify("This website address is not authorized in Firebase Authentication.");
    } else if (error.code === "auth/popup-closed-by-user") {
      notify("Google sign-in was cancelled.");
    } else {
      notify("Sign-in failed: " + error.message);
    }
  } finally {
    button.disabled = false;
    button.innerHTML = '<span class="google-g" aria-hidden="true">G</span> Continue with Google';
  }
});

$("signOutBtn")?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    notify("You have signed out.");
  } catch (error) {
    console.error(error);
    notify("Could not sign out.");
  }
});

$("registrationSignOutBtn")?.addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error(error);
    notify("Could not sign out.");
  }
});

onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  if (!user) {
    studentProfile = null;
    showWelcomeScreen();

    if ($("studentList")) {
      $("studentList").innerHTML =
        '<p class="muted">Sign in to view classmates.</p>';
    }

    if ($("chatMessages")) {
      $("chatMessages").innerHTML =
        '<p class="muted">Sign in to access the chat.</p>';
    }

    if (activeChatListener) {
      activeChatListener();
      activeChatListener = null;
    }

    if (activeQuizListener) {
      activeQuizListener();
      activeQuizListener = null;
    }

    clearInterval(quizTimerInterval);
    clearInterval(window.classCountdown);
    return;
  }

  // Do not show the dashboard until the student's profile is loaded
  // and the required registration fields have been completed.
  const profileLoaded = await loadMyProfile();

  if (!profileLoaded) {
    showRegistrationScreen();
    return;
  }

  const profileComplete =
    Boolean(studentProfile?.name && studentProfile?.course && studentProfile?.section);

  if (!profileComplete) {
    showRegistrationScreen();
    return;
  }

  showStudentApp();
  startDashboardListeners();
  setupChat();
});

/* =====================================
   STANDARDIZED ENGINEERING SECTIONS
===================================== */
const availableSectionsByCourse = {
  "BS Industrial Engineering": ["BSIE 1A-D", "BSIE 1B-D", "BSIE 1A-N", "BSIE 1B-N"],
  "BS Computer Engineering": ["BSCPE 1A-D", "BSCPE 1B-D", "BSCPE 1A-N", "BSCPE 1B-N", "BSCPE 1C-N"],
  "BS Civil Engineering": ["BSCE 1A-D", "BSCE 1B-D", "BSCE 1A-N", "BSCE 1B-N"],
  "BS Electrical Engineering": ["BSEE 1-D", "BSEE 1-N"],
  "BS Mechanical Engineering": ["BSME 1-D", "BSME 1-N"]
};

function populateSectionOptions(courseSelectId, sectionSelectId, selectedSection = "") {
  const courseSelect = $(courseSelectId);
  const sectionSelect = $(sectionSelectId);
  if (!courseSelect || !sectionSelect) return;

  const sections = availableSectionsByCourse[courseSelect.value] || [];
  sectionSelect.innerHTML = '<option value="">Select your available section</option>';
  sections.forEach((section) => {
    const option = document.createElement("option");
    option.value = section;
    option.textContent = section;
    sectionSelect.appendChild(option);
  });
  sectionSelect.disabled = sections.length === 0;
  if (!sections.length) {
    sectionSelect.innerHTML = '<option value="">Select an engineering course first</option>';
  }
  if (selectedSection && sections.includes(selectedSection)) {
    sectionSelect.value = selectedSection;
  }
}

$("registrationCourse")?.addEventListener("change", () => {
  populateSectionOptions("registrationCourse", "registrationSection");
});
$("studentCourse")?.addEventListener("change", () => {
  populateSectionOptions("studentCourse", "studentSection");
});

/* =====================================
   STUDENT PROFILE + FIRST-TIME SETUP
===================================== */

async function loadMyProfile() {
  if (!currentUser) return false;

  try {
    const profileRef = doc(db, "students", currentUser.uid);
    const snapshot = await getDoc(profileRef);

    if (snapshot.exists()) {
      studentProfile = snapshot.data();

      $("studentName").value = studentProfile.name || "";
      $("studentCourse").value = studentProfile.course || "";
      populateSectionOptions("studentCourse", "studentSection", studentProfile.section || "");

    } else {
      studentProfile = {
        uid: currentUser.uid,
        name: currentUser.displayName || "",
        course: "",
        section: "",
        email: currentUser.email || "",
        photoURL: currentUser.photoURL || ""
      };
    }

    return true;

  } catch (error) {
    console.error("Profile loading error:", error);
    notify("Could not load your student profile. Check Firestore permissions.");
    return false;
  }
}

$("registrationForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentUser) {
    notify("Please sign in with Google first.");
    showWelcomeScreen();
    return;
  }

  const profile = {
    uid: currentUser.uid,
    name: $("registrationName").value.trim(),
    course: $("registrationCourse").value,
    section: $("registrationSection").value,
    email: currentUser.email || "",
    photoURL: currentUser.photoURL || "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  if (!profile.name || !profile.course || !profile.section) {
    notify("Please complete your name, course, and section.");
    return;
  }

  const button = $("completeRegistrationBtn");
  button.disabled = true;
  button.textContent = "Saving your profile...";

  try {
    await setDoc(doc(db, "students", currentUser.uid), profile, { merge: true });

    studentProfile = {
      ...profile,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    $("studentName").value = profile.name;
    $("studentCourse").value = profile.course;
    populateSectionOptions("studentCourse", "studentSection", profile.section);

    showStudentApp();
    startDashboardListeners();
    setupChat();
    notify("Welcome to EngiNerdz! Your profile has been saved.");

  } catch (error) {
    console.error("Registration error:", error);
    notify("Could not save your profile. Check Firestore security rules.");
  } finally {
    button.disabled = false;
    button.textContent = "Complete Registration";
  }
});

// Existing profile editor in the Classmates page remains available.
$("profileForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentUser) {
    notify("Please sign in first.");
    return;
  }

  const profile = {
    uid: currentUser.uid,
    name: $("studentName").value.trim(),
    course: $("studentCourse").value,
    section: $("studentSection").value,
    email: currentUser.email || "",
    photoURL: currentUser.photoURL || "",
    updatedAt: serverTimestamp()
  };

  if (!profile.name || !profile.course || !profile.section) {
    notify("Please complete all required fields.");
    return;
  }

  try {
    await setDoc(doc(db, "students", currentUser.uid), profile, { merge: true });

    studentProfile = { ...studentProfile, ...profile, updatedAt: new Date() };
    $("userName").textContent = `Welcome, ${profile.name}!`;

    notify("Student profile updated!");
    await loadStudents();
    setupChat();

  } catch (error) {
    console.error(error);
    notify("Could not save your profile.");
  }
});

/* =====================================
   CLASSMATES DIRECTORY
===================================== */

async function loadStudents() {
  if (!currentUser || !studentProfile?.course || !studentProfile?.section) return;
  try {
    const snapshot = await getDocs(collection(db, "students"));
    const search = ($("studentSearch")?.value || "").toLowerCase().trim();
    const sameGroup = snapshot.docs.map(d => d.data()).filter(student =>
      String(student.course || "").trim().toLowerCase() === String(studentProfile.course).trim().toLowerCase() &&
      String(student.section || "").trim().toLowerCase() === String(studentProfile.section).trim().toLowerCase()
    );
    const students = sameGroup.filter(student =>
      `${student.name || ""} ${student.course || ""} ${student.section || ""}`.toLowerCase().includes(search)
    );
    if ($("classmateCount")) $("classmateCount").textContent = students.length;
    if ($("studentList")) {
      $("studentList").innerHTML = students.length ? students.map(student => `
        <div class="student-item"><div><h3>${escapeHTML(student.name || "Student")}</h3>
        <p>${escapeHTML(student.course || "")}</p><p>${escapeHTML(student.section || "")}</p></div>
        <span class="tag">MY CLASS</span></div>`).join("") : '<p class="muted">No classmates found in your course and section yet.</p>';
    }
  } catch (error) {
    console.error("Classmates loading error:", error);
    notify(`Could not load classmates: ${error.code || error.message}`);
  }
}

$("studentSearch")?.addEventListener("input", loadStudents);

/* =====================================
   CLASS SCHEDULE
===================================== */

$("scheduleForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentUser) {
    notify("Please sign in first.");
    return;
  }

  const start = $("classStart").value;
  const end = $("classEnd").value;
  const days = [...document.querySelectorAll('input[name="classDays"]:checked')].map(input => input.value);

  if (!start || !end || start >= end) {
    notify("End time must be later than start time.");
    return;
  }

  const classData = {
    subject: $("classSubject").value.trim(),
    room: $("classRoom").value.trim(),
    days,
    // Keep day for compatibility with existing records and any older integrations.
    day: days[0] || "",
    start,
    end,
    uid: currentUser.uid,
    createdAt: serverTimestamp()
  };

  if (!classData.subject || !classData.room || !days.length) {
    notify("Please enter the subject and room, then select at least one class day.");
    return;
  }

  try {
    await addDoc(collection(db, "students", currentUser.uid, "schedule"), classData);
    $("scheduleForm").reset();
    notify("Class added to your schedule!");
    await loadSchedule();
  } catch (error) {
    console.error(error);
    notify(`Could not add class: ${error.code || error.message}`);
  }
});

function getClassDays(item) {
  if (Array.isArray(item.days) && item.days.length) return item.days;
  return item.day ? [item.day] : [];
}

async function loadSchedule() {
  if (!currentUser) return;

  try {
    const snapshot = await getDocs(
      collection(db, "students", currentUser.uid, "schedule")
    );

    const classes = snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));

    const dayOrder = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
    classes.sort((a, b) =>
      Math.min(...getClassDays(a).map(day => dayOrder.indexOf(day)).filter(n => n >= 0), 99) -
      Math.min(...getClassDays(b).map(day => dayOrder.indexOf(day)).filter(n => n >= 0), 99) ||
      (a.start || "").localeCompare(b.start || "")
    );

    $("subjectCount").textContent = classes.length;

    $("scheduleList").innerHTML = classes.length
      ? classes.map((item) => `
        <div class="schedule-item">
          <div>
            <h3>${escapeHTML(item.subject || "")}</h3>
            <p>${escapeHTML(getClassDays(item).join(", "))} · ${escapeHTML(item.room || "")}</p>
          </div>
          <div>
            <span class="time">${escapeHTML(item.start || "")} - ${escapeHTML(item.end || "")}</span>
            <button class="text-button delete-class" data-id="${escapeHTML(item.id)}">Delete</button>
          </div>
        </div>
      `).join("")
      : '<p class="muted">Your classes will appear here.</p>';

    renderClassSchedule(classes);
    updateNextClass(classes);

  } catch (error) {
    console.error("Schedule loading error:", error);
    if ($("scheduleList")) $("scheduleList").innerHTML = `<p class="error-text">Could not load schedule: ${escapeHTML(error.code || error.message)}</p>`;
    if ($("classScheduleGrid")) $("classScheduleGrid").innerHTML = `<p class="error-text">Could not load schedule: ${escapeHTML(error.code || error.message)}</p>`;
    notify(`Could not load schedule: ${error.code || error.message}`);
  }
}

$("scheduleList")?.addEventListener("click", async (event) => {
  const button = event.target.closest(".delete-class");
  if (!button || !currentUser) return;

  try {
    await deleteDoc(doc(db, "students", currentUser.uid, "schedule", button.dataset.id));
    notify("Class deleted.");
    await loadSchedule();
  } catch (error) {
    console.error(error);
    notify("Could not delete class.");
  }
});

const classScheduleThemes = {
  sage: { block:"#648f70", soft:"#eaf1e9", ink:"#42674c" },
  cherry: { block:"#a71924", soft:"#f8e9ea", ink:"#82151e" },
  ocean: { block:"#648eb5", soft:"#eaf1f8", ink:"#3f668d" },
  lavender: { block:"#9380b7", soft:"#f0ecf7", ink:"#6e5a91" },
  rose: { block:"#c9899b", soft:"#f8edf0", ink:"#965d70" },
  coffee: { block:"#94745b", soft:"#f3eee8", ink:"#71543d" }
};

function getClassScheduleTheme() {
  const key = `enginerdz_class_schedule_theme_${currentUser?.uid || "guest"}`;
  try { return localStorage.getItem(key) || "sage"; }
  catch (error) { return "sage"; }
}

function saveClassScheduleTheme(theme) {
  const key = `enginerdz_class_schedule_theme_${currentUser?.uid || "guest"}`;
  try { localStorage.setItem(key, theme); }
  catch (error) { console.warn("Could not save timetable theme.", error); }
}

$("classScheduleTheme")?.addEventListener("change", (event) => {
  const theme = classScheduleThemes[event.target.value] ? event.target.value : "sage";
  saveClassScheduleTheme(theme);
  const grid = $("classScheduleGrid");
  if (grid) grid.dataset.theme = theme;
});

function renderClassSchedule(classes) {
  const host = $("classScheduleGrid");
  if (!host) return;

  const theme = getClassScheduleTheme();
  if ($("classScheduleTheme")) $("classScheduleTheme").value = theme;
  host.dataset.theme = theme;

  if (!classes.length) {
    host.innerHTML = '<p class="muted">Your classes will appear here once you add them in My Schedule.</p>';
    return;
  }

  const dayNames = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
  const usedDays = dayNames.filter(day => classes.some(item => getClassDays(item).includes(day)));
  const starts = classes.map(item => item.start).filter(Boolean).sort();
  const ends = classes.map(item => item.end).filter(Boolean).sort();
  const minMinutes = Math.max(0, Math.floor((Math.min(...starts.map(t => { const [h,m]=t.split(":").map(Number); return h*60+m; })) || 420) / 30) * 30);
  const maxMinutes = Math.min(1440, Math.ceil((Math.max(...ends.map(t => { const [h,m]=t.split(":").map(Number); return h*60+m; })) || 1080) / 30) * 30);
  const rowCount = Math.max(1, Math.ceil((maxMinutes-minMinutes)/30));
  const toRow = (time) => {
    const [hour, minute] = (time || "07:00").split(":").map(Number);
    return Math.max(1, Math.round((hour*60+minute-minMinutes)/30)+1);
  };
  const fmt = (minutes) => {
    const h=Math.floor(minutes/60), m=minutes%60;
    const suffix=h>=12?"PM":"AM", hour=(h%12)||12;
    return `${hour}:${String(m).padStart(2,"0")} ${suffix}`;
  };
  const templateCols = `76px repeat(${usedDays.length}, minmax(115px, 1fr))`;
  let markup = `<div class="cs-grid" style="grid-template-columns:${templateCols};grid-template-rows:42px repeat(${rowCount}, 34px)">`;
  markup += `<div class="cs-head cs-time-head">TIME</div>`;
  usedDays.forEach(day => markup += `<div class="cs-head">${day.slice(0,3).toUpperCase()}</div>`);
  for (let r=0;r<rowCount;r++) {
    const minute=minMinutes+r*30;
    markup += `<div class="cs-time" style="grid-column:1;grid-row:${r+2}">${r%2===0?fmt(minute):""}</div>`;
    usedDays.forEach((day,index) => {
      markup += `<div class="cs-slot" style="grid-column:${index+2};grid-row:${r+2}"></div>`;
    });
  }
  classes.forEach(item => {
    const begin=toRow(item.start), finish=Math.max(begin+1,toRow(item.end));
    getClassDays(item).forEach(day => {
      const col=usedDays.indexOf(day);
      if (col<0) return;
      markup += `<div class="cs-class" title="${escapeHTML(item.subject)} · ${escapeHTML(item.room || "")} · ${escapeHTML(item.start)}-${escapeHTML(item.end)}" style="grid-column:${col+2};grid-row:${begin+1}/span ${Math.max(1,finish-begin)}"><strong>${escapeHTML(item.subject || "")}</strong><small>${escapeHTML(item.start || "")}–${escapeHTML(item.end || "")}</small><small>${escapeHTML(item.room || "")}</small></div>`;
    });
  });
  markup += `</div>`;
  host.innerHTML = markup;
}


function updateNextClass(classes) {
  const dayNames = [
    "Sunday", "Monday", "Tuesday", "Wednesday",
    "Thursday", "Friday", "Saturday"
  ];

  const now = new Date();
  let next = null;

  for (let offset = 0; offset < 8; offset++) {
    const date = new Date(now);
    date.setDate(now.getDate() + offset);

    const day = dayNames[date.getDay()];

    const dayClasses = classes
      .filter((item) => getClassDays(item).includes(day))
      .sort((a, b) =>
        (a.start || "").localeCompare(b.start || "")
      );

    for (const item of dayClasses) {
      if (!item.start) continue;

      const [hour, minute] = item.start.split(":").map(Number);

      const classDate = new Date(date);
      classDate.setHours(hour, minute, 0, 0);

      if (classDate > now) {
        next = { ...item, date: classDate };
        break;
      }
    }

    if (next) break;
  }

  if (!next) {
    $("nextClassName").textContent = "No upcoming class";
    $("nextClassDetails").textContent =
      "Add your classes in My Schedule.";
    $("countdown").textContent = "--:--:--";

    clearInterval(window.classCountdown);
    return;
  }

  $("nextClassName").textContent = next.subject;

  $("nextClassDetails").textContent =
    `${next.day} · ${next.start} · ${next.room}`;

  clearInterval(window.classCountdown);

  function tick() {
    const remaining = next.date - new Date();

    if (remaining <= 0) {
      $("countdown").textContent = "Starting now!";
      clearInterval(window.classCountdown);
      loadSchedule();
      return;
    }

    const hours = Math.floor(remaining / 3600000);
    const minutes = Math.floor((remaining % 3600000) / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);

    $("countdown").textContent =
      `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  tick();

  window.classCountdown = setInterval(tick, 1000);
}

/* =====================================
   NOTES LIBRARY - GOOGLE DRIVE LINKS
   Files remain in Drive; Firestore stores only resource details and links.
===================================== */

function isGoogleDriveLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["drive.google.com", "docs.google.com"].includes(url.hostname);
  } catch {
    return false;
  }
}

function isNoteOwner(item) {
  if (!currentUser) return false;
  // Support the current uid field and common legacy owner fields so older
  // Notes entries remain manageable when they contain the uploader's ID.
  const ownerIds = [item.uid, item.userId, item.ownerUid, item.uploadedByUid, item.createdByUid];
  if (ownerIds.some((id) => typeof id === "string" && id === currentUser.uid)) return true;
  const ownerEmails = [item.uploaderEmail, item.ownerEmail, item.email];
  return Boolean(currentUser.email) && ownerEmails.some((email) =>
    typeof email === "string" && email.toLowerCase() === currentUser.email.toLowerCase()
  );
}

function formatNoteDate(value) {
  if (!value) return "Recently shared";
  const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Recently shared" : date.toLocaleDateString();
}

function renderNotes(items) {
  const list = $("notesList");
  if (!list) return;
  const search = ($("notesSearch")?.value || "").trim().toLowerCase();
  const subject = $("notesSubjectFilter")?.value || "";
  const filtered = items.filter((item) => {
    const haystack = `${item.title || ""} ${item.subject || ""} ${item.description || ""} ${item.uploaderName || ""}`.toLowerCase();
    return (!search || haystack.includes(search)) && (!subject || item.subject === subject);
  });
  if (!filtered.length) {
    list.innerHTML = '<p class="muted">No matching notes yet. Be the first to share a learning resource!</p>';
    return;
  }
  list.innerHTML = filtered.map((item) => `
    <article class="note-card">
      <div class="note-card-icon">📄</div>
      <div class="note-card-content">
        <h3>${escapeHTML(item.title || "Untitled resource")}</h3>
        <span class="tag">${escapeHTML(item.subject || "Other")}</span>
        ${item.description ? `<p>${escapeHTML(item.description)}</p>` : ""}
        <small>Shared by ${escapeHTML(item.uploaderName || "Student")} · ${escapeHTML(formatNoteDate(item.createdAt))}</small>
      </div>
      <div class="note-card-actions">
        <a class="btn btn-primary" href="${escapeHTML(item.driveUrl)}" target="_blank" rel="noopener noreferrer">Open file ↗</a>
        <button class="btn btn-outline note-delete" data-note-id="${escapeHTML(item.id)}" type="button" aria-label="Delete ${escapeHTML(item.title || "shared note")}">Delete</button>
      </div>
    </article>`).join("");

  list.querySelectorAll("[data-note-id]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!currentUser) return notify("Please sign in first.");
      const note = notesCache.find((item) => item.id === button.dataset.noteId);
      if (!note || !isNoteOwner(note)) {
        notify("You can only delete notes that you shared. Please sign in with the account that shared this link.");
        return;
      }
      if (!confirm("Delete this shared resource from EngiNerdz? The original Google Drive file will not be deleted.")) return;
      try {
        await deleteDoc(doc(db, "resources", button.dataset.noteId));
        notify("Resource removed from Notes.");
        loadNotes();
      } catch (error) {
        console.error("Delete note error:", error);
        notify("Could not delete this resource. Please try again.");
      }
    });
  });
}

let notesCache = [];
async function loadNotes() {
  const list = $("notesList");
  if (!list || !currentUser) return;
  list.innerHTML = '<p class="muted">Loading shared notes...</p>';
  try {
    const snapshot = await getDocs(collection(db, "resources"));
    notesCache = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    renderNotes(notesCache);
  } catch (error) {
    console.error("Load notes error:", error);
    list.innerHTML = '<p class="muted">Unable to load notes. Check your Firestore rules and internet connection.</p>';
  }
}

$("noteForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) return notify("Please sign in first.");
  const title = $("noteTitle").value.trim();
  const subject = $("noteSubject").value;
  const description = $("noteDescription").value.trim();
  const driveUrl = $("noteDriveUrl").value.trim();
  if (!isGoogleDriveLink(driveUrl)) return notify("Please enter a valid Google Drive or Google Docs link.");
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    await addDoc(collection(db, "resources"), {
      uid: currentUser.uid,
      uploaderEmail: currentUser.email || "",
      uploaderName: getStudentName(),
      course: studentProfile?.course || "",
      section: getSection(),
      title,
      subject,
      description,
      driveUrl,
      createdAt: serverTimestamp()
    });
    event.target.reset();
    notify("Your resource has been shared!");
    await loadNotes();
  } catch (error) {
    console.error("Share note error:", error);
    notify("Could not share the resource. Check your Firestore rules.");
  } finally {
    if (submit) submit.disabled = false;
  }
});

$("notesSearch")?.addEventListener("input", () => renderNotes(notesCache));
$("notesSubjectFilter")?.addEventListener("change", () => renderNotes(notesCache));

/* =====================================
   ANNOUNCEMENTS
===================================== */

$("announcementForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentUser) {
    notify("Please sign in first.");
    return;
  }

  const title = $("announcementTitle").value.trim();
  const body = $("announcementBody").value.trim();

  if (!title || !body) {
    notify("Please complete the announcement.");
    return;
  }

  try {
    await addDoc(collection(db, "announcements"), {
      title,
      body,
      author: getStudentName(),
      uid: currentUser.uid,
      createdAt: serverTimestamp()
    });

    $("announcementForm").reset();

    notify("Announcement posted!");

    await loadAnnouncements();

  } catch (error) {
    console.error(error);
    notify("Could not post announcement.");
  }
});

async function loadAnnouncements() {
  try {
    const snapshot = await getDocs(
      query(
        collection(db, "announcements"),
        orderBy("createdAt", "desc"),
        limit(30)
      )
    );

    const announcements = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));

    const html = announcements.length
      ? announcements.map((item) => `
        <article class="announcement-item">
          <h3>${escapeHTML(item.title || "")}</h3>
          <p>${escapeHTML(item.body || "")}</p>
          <p>Posted by ${escapeHTML(item.author || "Student")}</p>
          ${item.uid === currentUser?.uid ? `<button class="text-button delete-announcement" data-id="${escapeHTML(item.id)}" type="button">Delete announcement</button>` : ""}
        </article>
      `).join("")
      : '<p class="muted">No announcements available.</p>';

    $("announcementList").innerHTML = html;

    $("dashboardAnnouncements").innerHTML =
      announcements.slice(0, 3).map((item) => `
        <article class="announcement-item">
          <h3>${escapeHTML(item.title || "")}</h3>
          <p>${escapeHTML(item.body || "")}</p>
        </article>
      `).join("") || '<p class="muted">No announcements yet.</p>';

  } catch (error) {
    console.error(error);
  }
}


$("announcementList")?.addEventListener("click", async (event) => {
  const button = event.target.closest(".delete-announcement");
  if (!button || !currentUser) return;
  if (!confirm("Delete this announcement permanently?")) return;
  try {
    const announcementRef = doc(db, "announcements", button.dataset.id);
    const existing = await getDoc(announcementRef);
    if (!existing.exists() || existing.data().uid !== currentUser.uid) {
      notify("You can only delete announcements you posted."); return;
    }
    await deleteDoc(announcementRef);
    notify("Announcement deleted.");
    await loadAnnouncements();
  } catch (error) {
    console.error("Announcement deletion error:", error);
    notify(`Could not delete announcement: ${error.code || error.message}`);
  }
});

/* =====================================
   QUIZ QUESTIONS
===================================== */

const questionBank = {
  "Engineering Fundamentals": [
    {
      question: "What is the main purpose of engineering?",
      options: [
        "To solve practical problems",
        "To memorize formulas only",
        "To avoid technology",
        "To create theories only"
      ],
      answer: 0
    },
    {
      question: "Which unit measures force?",
      options: ["Watt", "Newton", "Joule", "Pascal"],
      answer: 1
    },
    {
      question: "What does CAD stand for?",
      options: [
        "Computer-Aided Design",
        "Central Analysis Data",
        "Computer Automatic Device",
        "Calculated Applied Design"
      ],
      answer: 0
    },
    {
      question: "Which is an example of a simple machine?",
      options: ["Lever", "Computer", "Battery", "Sensor"],
      answer: 0
    },
    {
      question: "What is a prototype?",
      options: [
        "A first model used for testing",
        "A finished product only",
        "A mathematical formula",
        "A type of computer virus"
      ],
      answer: 0
    }
  ],

  "Math in the Modern World": [
    {
      question: "What is 12 × 8?",
      options: ["86", "92", "96", "108"],
      answer: 2
    },
    {
      question: "What is the derivative of x²?",
      options: ["x", "2x", "x³", "2"],
      answer: 1
    },
    {
      question: "What is the value of π approximately?",
      options: ["2.14", "3.14", "4.14", "5.14"],
      answer: 1
    },
    {
      question: "What is 25% of 200?",
      options: ["25", "40", "50", "75"],
      answer: 2
    },
    {
      question: "What is the square root of 144?",
      options: ["10", "11", "12", "14"],
      answer: 2
    }
  ],

  "Engineering Safety": [
    {
      question: "What should you wear when working in a laboratory?",
      options: [
        "Appropriate PPE",
        "Slippers",
        "Loose accessories",
        "No protective equipment"
      ],
      answer: 0
    },
    {
      question: "What should you do before operating equipment?",
      options: [
        "Check its condition and safety",
        "Immediately turn it on",
        "Ignore the instructions",
        "Remove its safety guard"
      ],
      answer: 0
    },
    {
      question: "What does PPE mean?",
      options: [
        "Personal Protective Equipment",
        "Personal Power Engine",
        "Primary Protection Energy",
        "Professional Project Evaluation"
      ],
      answer: 0
    },
    {
      question: "What should you do if equipment is damaged?",
      options: [
        "Report it and stop using it",
        "Continue working",
        "Hide the damage",
        "Ask another student to use it"
      ],
      answer: 0
    },
    {
      question: "Why are safety signs important?",
      options: [
        "They communicate hazards and precautions",
        "They decorate the workplace",
        "They replace training",
        "They increase machine speed"
      ],
      answer: 0
    }
  ],

  "Physics for Engineers": [
    {
      question: "What is the SI unit of energy?",
      options: ["Newton", "Joule", "Watt", "Ampere"],
      answer: 1
    },
    {
      question: "What is the formula for speed?",
      options: [
        "Distance ÷ Time",
        "Mass × Acceleration",
        "Force ÷ Area",
        "Work × Time"
      ],
      answer: 0
    },
    {
      question: "Which force pulls objects toward Earth?",
      options: ["Friction", "Magnetism", "Gravity", "Tension"],
      answer: 2
    },
    {
      question: "What is the SI unit of power?",
      options: ["Joule", "Watt", "Newton", "Volt"],
      answer: 1
    },
    {
      question: "What happens to resistance if voltage increases while current stays constant?",
      options: [
        "Resistance increases",
        "Resistance decreases",
        "Resistance becomes zero",
        "Nothing can be determined"
      ],
      answer: 0
    }
  ],

  "Computer Programming": [
    {
      question: "Which symbol is commonly used for assignment in JavaScript?",
      options: ["=", "==", "===", "!="],
      answer: 0
    },
    {
      question: "Which keyword declares a variable in JavaScript?",
      options: ["var", "print", "input", "display"],
      answer: 0
    },
    {
      question: "What does HTML stand for?",
      options: [
        "HyperText Markup Language",
        "High Transfer Machine Language",
        "Hyper Tool Making Logic",
        "Home Text Management Language"
      ],
      answer: 0
    },
    {
      question: "Which data type represents true or false?",
      options: ["String", "Boolean", "Integer", "Array"],
      answer: 1
    },
    {
      question: "Which function displays output in the browser console?",
      options: [
        "console.log()",
        "input()",
        "read()",
        "scan()"
      ],
      answer: 0
    }
  ]
};


// First-year engineering and general education topic bank.
// Each topic card becomes a four-option definition question. The existing five
// authored questions remain first for the legacy subjects.
const firstYearTopics = {"Engineering Fundamentals": [["engineering", "the application of science and mathematics to solve practical problems"], ["design constraint", "a limit such as cost, safety, time, or materials"], ["prototype", "an early model used to test a design"], ["iteration", "repeating a design process to improve a solution"], ["trade-off", "a compromise between competing design goals"], ["systems thinking", "considering how parts interact as a whole"], ["feasibility study", "an assessment of whether a proposed project can work"], ["specification", "a measurable requirement for a design"], ["reliability", "the ability to perform consistently over time"], ["efficiency", "useful output compared with input"], ["sustainability", "meeting needs while limiting long-term harm"], ["optimization", "finding the best solution under given constraints"], ["technical standard", "an agreed rule for quality, safety, or compatibility"], ["engineering ethics", "principles guiding responsible engineering decisions"], ["risk assessment", "identifying hazards and evaluating their likelihood and impact"], ["reverse engineering", "studying a product to understand its design"], ["quality control", "checking outputs against required standards"], ["life-cycle assessment", "evaluating environmental impacts from creation to disposal"], ["tolerance", "the permitted variation in a measured dimension"], ["bill of materials", "a list of parts and materials needed to build a product"]], "Calculus 1": [["limit", "the value a function approaches near an input"], ["continuity", "a function property with no break at a point"], ["derivative", "the instantaneous rate of change"], ["power rule", "differentiation rule for powers of x"], ["product rule", "rule for differentiating a product of functions"], ["quotient rule", "rule for differentiating a quotient"], ["chain rule", "rule for differentiating composite functions"], ["critical number", "an input where derivative is zero or undefined"], ["local maximum", "a function value greater than nearby values"], ["local minimum", "a function value lower than nearby values"], ["tangent line", "a line matching a curve's direction at a point"], ["implicit differentiation", "differentiating a relation without isolating y"], ["related rates", "problems connecting rates of changing quantities"], ["linearization", "using a tangent line to approximate a function"], ["indeterminate form", "a limit form needing further analysis"], ["L'Hopital's rule", "a limit technique using derivatives for certain forms"], ["increasing function", "a function whose values rise as x rises"], ["concavity", "the direction a curve bends"], ["inflection point", "a point where concavity changes"], ["optimization", "finding maximum or minimum values"]], "Calculus 2": [["antiderivative", "a function whose derivative equals the integrand"], ["indefinite integral", "a family of antiderivatives plus a constant"], ["definite integral", "the signed accumulated value over an interval"], ["integration by substitution", "integration method using a change of variable"], ["integration by parts", "method based on the product rule"], ["partial fractions", "decomposing a rational function into simpler fractions"], ["improper integral", "an integral with an infinite limit or unbounded integrand"], ["area between curves", "integral of the difference between upper and lower curves"], ["disk method", "volume method using circular cross-sections"], ["washer method", "volume method using washers with a hole"], ["shell method", "volume method using cylindrical shells"], ["arc length", "distance measured along a curve"], ["surface area of revolution", "area formed by rotating a curve"], ["sequence", "an ordered list of terms"], ["series", "the sum of terms of a sequence"], ["convergence", "approaching a finite limit or sum"], ["geometric series", "series with a constant ratio between terms"], ["Taylor series", "power series built from derivatives at a point"], ["Maclaurin series", "Taylor series centered at zero"], ["polar coordinates", "coordinates using radius and angle"]], "Chemistry for Engineers": [["atom", "smallest unit of an element retaining its identity"], ["molecule", "two or more atoms chemically bonded"], ["mole", "amount containing Avogadro's number of entities"], ["molarity", "moles of solute per liter of solution"], ["stoichiometry", "quantitative relationships in chemical reactions"], ["limiting reactant", "reactant consumed first that limits product"], ["catalyst", "substance that speeds a reaction without being consumed overall"], ["activation energy", "minimum energy needed for a reaction pathway"], ["pH", "measure related to hydrogen ion activity"], ["oxidation", "loss of electrons"], ["reduction", "gain of electrons"], ["ionic bond", "attraction between oppositely charged ions"], ["covalent bond", "bond formed by sharing electron pairs"], ["polymer", "large molecule made of repeating units"], ["alloy", "metallic material made from multiple elements"], ["corrosion", "deterioration through chemical or electrochemical reaction"], ["exothermic reaction", "reaction that releases heat"], ["endothermic reaction", "reaction that absorbs heat"], ["equilibrium", "state where forward and reverse rates are equal"], ["molar mass", "mass of one mole of a substance"]], "Physics for Engineers": [["displacement", "change in position with direction"], ["velocity", "rate of change of displacement"], ["acceleration", "rate of change of velocity"], ["Newton's first law", "an object maintains its motion unless acted on by net force"], ["Newton's second law", "net force equals mass times acceleration"], ["Newton's third law", "forces occur in equal and opposite pairs"], ["work", "energy transferred by a force through displacement"], ["kinetic energy", "energy associated with motion"], ["potential energy", "energy due to position or configuration"], ["momentum", "mass multiplied by velocity"], ["impulse", "change in momentum"], ["torque", "rotational effect of a force"], ["angular velocity", "rate of change of angular position"], ["centripetal acceleration", "inward acceleration in circular motion"], ["conservation of energy", "total energy remains constant in an isolated system"], ["frequency", "number of cycles per second"], ["wavelength", "distance between corresponding wave points"], ["amplitude", "maximum displacement from equilibrium"], ["Hooke's law", "spring force is proportional to extension within its elastic range"], ["power", "rate of doing work or transferring energy"]], "Engineering Drawing / CAD": [["orthographic projection", "multiple 2D views showing an object's faces"], ["isometric drawing", "3D pictorial drawing with three axes equally spaced"], ["dimension line", "line showing the measured size of a feature"], ["extension line", "line extending from a feature to a dimension line"], ["hidden line", "dashed line representing unseen edges"], ["centerline", "line marking centers or axes of symmetry"], ["section view", "view showing internal features after an imaginary cut"], ["scale", "ratio between drawing size and actual size"], ["tolerance", "allowed variation from a specified dimension"], ["title block", "drawing area containing identification and project data"], ["layer", "CAD organization level for related drawing objects"], ["polyline", "connected sequence of line or arc segments"], ["object snap", "CAD aid for selecting exact geometric points"], ["orthographic view", "front, top, or side representation"], ["isometric axis", "one of three directions used in isometric representation"], ["hatch", "pattern indicating a cut material in section view"], ["fillet", "rounded transition between two edges or curves"], ["chamfer", "beveled edge connecting two surfaces"], ["extrude", "creating a 3D form by extending a 2D profile"], ["dimension style", "settings controlling how dimensions appear"]], "Computer Programming": [["algorithm", "finite step-by-step procedure for solving a problem"], ["variable", "named storage location for a value"], ["data type", "classification of the kind of value stored"], ["integer", "whole-number data type"], ["string", "sequence of text characters"], ["Boolean", "logical value that is true or false"], ["conditional", "statement that selects a path based on a test"], ["loop", "structure that repeats instructions"], ["function", "reusable block of code that performs a task"], ["parameter", "input variable declared in a function"], ["array", "ordered collection of values"], ["index", "position used to access an array element"], ["syntax error", "violation of a programming language's grammar"], ["debugging", "process of finding and correcting defects"], ["compiler", "program that translates source code"], ["interpreter", "program that executes or evaluates code"], ["pseudocode", "language-independent outline of an algorithm"], ["flowchart", "diagram representing steps and decisions"], ["operator", "symbol that performs an operation"], ["recursion", "function technique where a function calls itself"]], "Engineering Orientation": [["civil engineering", "field concerned with infrastructure and the built environment"], ["mechanical engineering", "field focused on machines, motion, and energy systems"], ["electrical engineering", "field involving electrical and electronic systems"], ["industrial engineering", "field improving systems, processes, and productivity"], ["computer engineering", "field combining computing hardware and software"], ["chemical engineering", "field applying chemistry to industrial processes"], ["professional ethics", "standards of responsible professional conduct"], ["licensure", "formal authorization to practice a regulated profession"], ["internship", "supervised work experience related to a field"], ["capstone project", "culminating project integrating program learning"], ["engineering team", "group combining skills to solve a technical problem"], ["technical report", "structured document explaining technical work"], ["project scope", "defined boundaries and deliverables of a project"], ["stakeholder", "person or group affected by a project"], ["career pathway", "route of education and experience toward a profession"], ["continuing education", "ongoing learning after formal schooling"], ["accreditation", "formal recognition that a program meets standards"], ["workplace safety", "practices that prevent injury and illness"], ["professional development", "activities that improve career knowledge and skills"], ["engineering economy", "analysis of costs and economic decisions in engineering"]], "Engineering Safety": [["PPE", "equipment worn to reduce exposure to workplace hazards"], ["hazard", "source or situation with potential to cause harm"], ["risk", "combination of likelihood and severity of harm"], ["hierarchy of controls", "preferred order for reducing workplace hazards"], ["elimination", "removing a hazard completely"], ["substitution", "replacing a hazard with a safer alternative"], ["engineering control", "physical change that isolates people from hazards"], ["administrative control", "work rules and procedures that reduce exposure"], ["lockout/tagout", "procedure preventing unexpected equipment energization"], ["Safety Data Sheet", "document describing chemical hazards and safe handling"], ["eyewash station", "emergency equipment for flushing eyes"], ["fire triangle", "heat, fuel, and oxygen needed for many fires"], ["grounding", "connecting equipment to earth to reduce shock risk"], ["ergonomics", "designing work to fit human capabilities"], ["near miss", "event that could have caused harm but did not"], ["emergency exit", "designated route for leaving during an emergency"], ["spill response", "planned safe action for containing a spill"], ["ventilation", "movement of air to control contaminants"], ["machine guarding", "barrier preventing contact with dangerous machine parts"], ["incident report", "record documenting an accident or near miss"]], "Math in the Modern World": [["logic", "study of valid reasoning"], ["proposition", "statement that is either true or false"], ["set", "well-defined collection of objects"], ["union", "set of elements in either of two sets"], ["intersection", "set of elements common to two sets"], ["percentage", "a quantity expressed per hundred"], ["ratio", "comparison of two quantities by division"], ["proportion", "statement that two ratios are equal"], ["mean", "sum of values divided by number of values"], ["median", "middle value in ordered data"], ["mode", "most frequently occurring value"], ["range", "difference between maximum and minimum"], ["probability", "numerical measure of likelihood"], ["sample", "subset selected from a population"], ["population", "entire group being studied"], ["correlation", "measure of association between variables"], ["graph", "visual representation of data or relationships"], ["compound interest", "interest calculated on principal and accumulated interest"], ["network", "system of connected nodes and links"], ["optimization", "choosing the best option under constraints"]], "Science, Technology & Society (STS)": [["technology", "application of knowledge to create tools or processes"], ["scientific method", "systematic process for investigating questions"], ["innovation", "implementation of a new or improved idea"], ["digital divide", "gap in access to digital technology"], ["artificial intelligence", "systems performing tasks associated with human intelligence"], ["automation", "use of technology to perform tasks with reduced human input"], ["data privacy", "proper handling and protection of personal information"], ["cybersecurity", "protection of systems and data from digital threats"], ["sustainability", "meeting present needs without compromising future generations"], ["renewable energy", "energy from sources naturally replenished"], ["technology transfer", "movement of knowledge or technology between groups"], ["ethical dilemma", "situation involving competing moral principles"], ["social impact", "effect on people and communities"], ["environmental impact", "effect on the natural environment"], ["e-waste", "discarded electrical or electronic equipment"], ["open-source software", "software whose source code is available under a license"], ["research ethics", "principles protecting integrity and participants in research"], ["misinformation", "false or inaccurate information shared regardless of intent"], ["accessibility", "design that enables use by people with varied abilities"], ["responsible innovation", "innovation that anticipates social and ethical consequences"]], "Purposive Communication": [["audience analysis", "identifying readers' or listeners' needs and background"], ["thesis statement", "central claim or controlling idea of a text"], ["abstract", "brief summary of a research paper"], ["executive summary", "short overview of a report for decision-makers"], ["technical writing", "clear communication of specialized information"], ["citation", "acknowledgment of a source used"], ["paraphrase", "restating an idea in one's own words"], ["plagiarism", "presenting another's work or ideas without proper credit"], ["visual aid", "graphic or object supporting a presentation"], ["nonverbal communication", "communication through gestures, posture, and expression"], ["active listening", "attentive listening with feedback and clarification"], ["coherence", "logical connection among ideas"], ["conciseness", "communicating with no unnecessary words"], ["formal tone", "professional style appropriate to a formal context"], ["memo", "brief internal workplace communication"], ["minutes", "official record of meeting discussions and decisions"], ["proofreading", "checking a text for surface errors"], ["peer review", "evaluation of work by knowledgeable colleagues"], ["oral presentation", "structured spoken delivery to an audience"], ["email etiquette", "professional conventions for email communication"]], "Understanding the Self": [["self-concept", "beliefs and perceptions a person has about oneself"], ["self-esteem", "evaluation of one's own worth"], ["identity", "qualities and roles that distinguish a person"], ["personal values", "principles guiding choices and behavior"], ["emotional intelligence", "ability to understand and manage emotions"], ["self-awareness", "recognition of one's feelings, strengths, and limits"], ["growth mindset", "belief that abilities can develop through effort"], ["resilience", "capacity to recover from difficulties"], ["motivation", "processes that initiate and sustain goal-directed behavior"], ["intrinsic motivation", "doing an activity for its inherent satisfaction"], ["extrinsic motivation", "doing an activity for an external reward or outcome"], ["stress management", "strategies for handling stress"], ["goal setting", "defining targets and steps for achievement"], ["time management", "planning and controlling use of time"], ["empathy", "understanding another person's perspective or feelings"], ["social identity", "part of self-concept based on group membership"], ["digital identity", "representation of a person in online spaces"], ["reflection", "careful consideration of experiences and actions"], ["habits", "behaviors repeated regularly"], ["well-being", "state of physical, mental, and social wellness"]], "Philippine History": [["precolonial barangay", "small political community led by a datu"], ["Baybayin", "indigenous writing system used in parts of the Philippines"], ["Magellan's expedition", "Spanish-led expedition that reached the Philippines in 1521"], ["Lapulapu", "leader associated with resistance at Mactan"], ["血Treaty of Blood", "ritual alliance known as sandugo"], ["Galleon Trade", "trade route linking Manila and Acapulco"], ["Gomburza", "collective name for Gomez, Burgos, and Zamora"], ["Propaganda Movement", "reform campaign led by Filipino ilustrados"], ["La Solidaridad", "newspaper associated with the Propaganda Movement"], ["Noli Me Tangere", "novel by Jose Rizal exposing colonial abuses"], ["El Filibusterismo", "Rizal's sequel to Noli Me Tangere"], ["Katipunan", "secret society that organized revolution against Spain"], ["Andres Bonifacio", "founder and leading figure of the Katipunan"], ["Cry of Pugad Lawin", "event associated with the start of the revolution"], ["Declaration of Independence", "proclamation made in Kawit on June 12, 1898"], ["Malolos Congress", "assembly that framed the Malolos Constitution"], ["Commonwealth", "transitional government before full independence"], ["World War II occupation", "Japanese occupation of the Philippines during 1942–1945"], ["July 4, 1946", "date the United States recognized Philippine independence"], ["EDSA People Power", "1986 movement that ended the Marcos dictatorship"]], "The Contemporary World": [["globalization", "increasing interconnectedness among countries and people"], ["international trade", "exchange of goods and services across borders"], ["migration", "movement of people from one place to another"], ["urbanization", "growth of the share of people living in urban areas"], ["global governance", "cooperation and rules addressing international issues"], ["United Nations", "international organization founded in 1945"], ["Sustainable Development Goals", "17 global goals adopted by UN member states"], ["climate change", "long-term shift in climate patterns"], ["cultural diffusion", "spread of cultural ideas and practices"], ["multinational corporation", "company operating in more than one country"], ["regional integration", "cooperation among countries in a geographic region"], ["ASEAN", "Association of Southeast Asian Nations"], ["remittances", "money migrants send to people in their home country"], ["brain drain", "emigration of skilled or educated people"], ["supply chain", "network involved in producing and delivering a product"], ["trade barrier", "policy restricting or regulating international trade"], ["human rights", "basic rights and freedoms belonging to all people"], ["digital globalization", "cross-border flow of data and digital services"], ["global citizenship", "awareness of responsibilities beyond national borders"], ["geopolitics", "influence of geography on international politics"]], "PATHFit 1–2": [["physical fitness", "ability to perform daily activities with vigor"], ["cardiorespiratory endurance", "ability of heart and lungs to sustain activity"], ["muscular strength", "maximum force a muscle can exert"], ["muscular endurance", "ability of muscles to repeat or sustain contractions"], ["flexibility", "range of motion around a joint"], ["body composition", "relative proportions of fat and non-fat mass"], ["overload principle", "gradually increasing demands to improve fitness"], ["specificity principle", "training adaptations reflect the activity performed"], ["progression", "gradual increase in training demands"], ["warm-up", "preparatory activity before exercise"], ["cool-down", "gradual reduction of activity after exercise"], ["target heart rate", "heart-rate range for a training intensity"], ["BMI", "screening measure based on height and weight"], ["hydration", "maintaining adequate body fluid levels"], ["dynamic stretching", "stretching through controlled movement"], ["static stretching", "holding a stretch in a fixed position"], ["aerobic exercise", "activity using sustained oxygen-dependent energy production"], ["anaerobic exercise", "short intense activity relying less on oxygen-dependent energy"], ["FITT principle", "frequency, intensity, time, and type of exercise planning"], ["RICE method", "rest, ice, compression, and elevation for some acute injuries"]], "NSTP 1–2 (CWTS, LTS, ROTC)": [["NSTP", "program developing civic consciousness and defense preparedness"], ["CWTS", "component involving community welfare and services"], ["LTS", "component preparing students to teach literacy and numeracy"], ["ROTC", "component providing military training for national defense preparedness"], ["civic responsibility", "duties and actions supporting the community"], ["volunteerism", "freely giving time and effort for public benefit"], ["community needs assessment", "process of identifying a community's priorities"], ["literacy", "ability to read, write, and understand information"], ["numeracy", "ability to use basic mathematical skills"], ["disaster risk reduction", "actions that prevent or reduce disaster risks"], ["preparedness", "planning and readiness before emergencies"], ["first aid", "immediate assistance given to an injured or ill person"], ["community engagement", "working with community members on shared concerns"], ["leadership", "influencing and guiding people toward goals"], ["teamwork", "coordinated effort toward a shared objective"], ["human rights", "basic rights and freedoms of every person"], ["environmental stewardship", "responsible care for the natural environment"], ["patriotism", "love and commitment to one's country"], ["national security", "protection of the nation and its people"], ["service learning", "learning through organized community service and reflection"]]};
const topicDistractors = Object.values(firstYearTopics).flat().map(item => item[1]);
for (const [subject, topics] of Object.entries(firstYearTopics)) {
  const existing = questionBank[subject] || [];
  const generated = topics.map(([term, definition], index) => {
    const distractors = topics
      .filter((item, i) => i !== index)
      .slice((index * 3) % Math.max(1, topics.length - 3), (index * 3) % Math.max(1, topics.length - 3) + 3)
      .map(item => item[1]);
    while (distractors.length < 3) distractors.push("A concept unrelated to the question");
    const options = [definition, ...distractors];
    // Deterministic rotation keeps the correct answer from always appearing first.
    const correctIndex = index % 4;
    const rotated = options.slice();
    for (let i = 0; i < correctIndex; i++) rotated.unshift(rotated.pop());
    return {
      question: `In ${subject}, what does “${term}” mean?`,
      options: rotated,
      answer: correctIndex
    };
  });
  questionBank[subject] = [...existing, ...generated].slice(0, 20);
}
/* =====================================
   QUIZ MODE SELECTION + MULTIPLAYER BATTLES
===================================== */

let activeBattleCode = null;
let activeBattleRoom = null;
let battleClockInterval = null;
let battleRenderedQuestion = -1;
let battleResultSaved = false;
let battleSaveInProgress = false;
let battleLocalAnswers = {};
let battleServerTimeOffset = 0;

// Firebase provides the server/client clock difference so all players use
// the same reference time for the countdown.
onValue(ref(realtimeDB, ".info/serverTimeOffset"), (snapshot) => {
  battleServerTimeOffset = Number(snapshot.val()) || 0;
});

function battleNow() {
  return Date.now() + battleServerTimeOffset;
}

const BATTLE_SECONDS_PER_QUESTION = 10;
const BATTLE_START_DELAY_MS = 5000;
const MAX_TEAM_PLAYERS = 8;

// Select a mode first, then a subject. Battle modes show Create/Join choices.
document.querySelectorAll("[data-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    selectedMode = button.dataset.mode;

    document.querySelectorAll("[data-mode]").forEach((item) => {
      item.classList.toggle("selected", item === button);
    });

    const descriptions = {
      solo: "Individual practice: answer questions at your own pace.",
      pvp: "PvP: create a room or join an opponent using a room code.",
      team: "Team Battle: create a room or join teammates using a room code."
    };

    $("selectedMode").textContent = descriptions[selectedMode];
    $("quizPanel").classList.add("hidden");
    selectedSubject = "";
    document.querySelectorAll("[data-subject]").forEach((item) => item.classList.remove("selected"));
  });
});

document.querySelectorAll("[data-subject]").forEach((button) => {
  button.addEventListener("click", () => {
    selectedSubject = button.dataset.subject;
    document.querySelectorAll("[data-subject]").forEach((item) => {
      item.classList.toggle("selected", item === button);
    });

    if (selectedMode === "solo") {
      startSoloQuiz(selectedSubject);
    } else {
      showBattleSetup();
    }
  });
});

function showBattleSetup() {
  if (!currentUser) {
    notify("Please sign in before starting a battle.");
    return;
  }
  if (!studentProfile?.section) {
    notify("Complete your student profile before joining a battle.");
    showPage("classmates");
    return;
  }

  $("quizPanel").classList.remove("hidden");
  $("quizTitle").textContent = `${selectedMode === "pvp" ? "Individual PvP" : "Team Battle"} · ${selectedSubject}`;
  $("quizTimer").textContent = "10 seconds per question";
  $("quizResult").innerHTML = "";
  $("quizContent").innerHTML = `
    <div class="battle-intro">
      <h2>${selectedMode === "pvp" ? "Challenge a fellow engineer" : "Bring your team together"}</h2>
      <p class="muted">Everyone receives the same question at the same time. Each question has a 10-second countdown.</p>
      <div class="battle-actions">
        <button id="createBattleBtn" class="btn btn-primary">Create Battle Room</button>
        <button id="joinBattleBtn" class="btn btn-outline battle-secondary">Join with Room Code</button>
      </div>
      <p class="muted small">${selectedMode === "pvp" ? "PvP supports 2 players." : "Team Battle supports up to 8 players, split between Team A and Team B."}</p>
    </div>
  `;
  $("createBattleBtn").addEventListener("click", createBattleRoom);
  $("joinBattleBtn").addEventListener("click", joinBattleRoom);
  $("quizPanel").scrollIntoView({ behavior: "smooth" });
}

/* =====================================
   SOLO QUIZ
===================================== */

function startSoloQuiz(subject) {
  quizQuestions = questionBank[subject] || [];
  if (!quizQuestions.length) {
    notify("No questions available for this subject.");
    return;
  }

  stopBattleClock();
  clearInterval(quizTimerInterval);
  clearInterval(soloQuestionInterval);
  currentQuestion = 0;
  quizScore = 0;
  quizStartedAt = Date.now();

  $("quizPanel").classList.remove("hidden");
  $("quizTitle").textContent = subject;
  $("quizResult").innerHTML = "";
  renderQuestion();

  $("quizPanel").scrollIntoView({ behavior: "smooth" });
}

function renderQuestion() {
  const item = quizQuestions[currentQuestion];
  if (!item) return;

  clearInterval(soloQuestionInterval);
  soloSecondsLeft = SOLO_SECONDS_PER_QUESTION;
  $("quizTimer").textContent = `Time left: ${soloSecondsLeft}s`;

  $("quizContent").innerHTML = `
    <p class="muted">Question ${currentQuestion + 1} of ${quizQuestions.length}</p>
    <div class="quiz-question">${escapeHTML(item.question)}</div>
    <div id="quizOptions">
      ${item.options.map((option, index) => `
        <button class="quiz-option" data-answer="${index}">
          ${String.fromCharCode(65 + index)}. ${escapeHTML(option)}
        </button>
      `).join("")}
    </div>
  `;
  $("quizOptions").addEventListener("click", handleAnswer, { once: true });
  soloQuestionInterval = setInterval(() => {
    soloSecondsLeft--;
    $("quizTimer").textContent = `Time left: ${soloSecondsLeft}s`;
    if (soloSecondsLeft <= 0) {
      clearInterval(soloQuestionInterval);
      document.querySelectorAll(".quiz-option").forEach(option => option.disabled = true);
      currentQuestion++;
      setTimeout(() => {
        if (currentQuestion < quizQuestions.length) renderQuestion();
        else finishQuiz();
      }, 250);
    }
  }, 1000);
}

function handleAnswer(event) {
  const button = event.target.closest("[data-answer]");
  if (!button || button.disabled) return;
  clearInterval(soloQuestionInterval);

  const answer = Number(button.dataset.answer);
  const correct = quizQuestions[currentQuestion].answer;

  document.querySelectorAll(".quiz-option").forEach((option) => {
    option.disabled = true;
    if (Number(option.dataset.answer) === correct) option.classList.add("correct");
  });

  if (answer === correct) quizScore++;
  else button.classList.add("wrong");

  currentQuestion++;
  setTimeout(() => {
    if (currentQuestion < quizQuestions.length) renderQuestion();
    else finishQuiz();
  }, 700);
}

async function finishQuiz() {
  clearInterval(quizTimerInterval);
  clearInterval(soloQuestionInterval);
  const total = quizQuestions.length;
  const percentage = Math.round((quizScore / total) * 100);

  $("quizContent").innerHTML = "";
  $("quizResult").innerHTML = `
    <h2>Quiz Completed!</h2>
    <h1>${quizScore} / ${total}</h1>
    <p>You scored ${percentage}%.</p>
    <button id="retryQuiz" class="btn btn-primary">Try Again</button>
  `;
  $("retryQuiz").addEventListener("click", () => startSoloQuiz(selectedSubject));

  if (!currentUser) {
    notify("Sign in to save your score.");
    return;
  }

  try {
    await addDoc(collection(db, "scores"), {
      uid: currentUser.uid,
      name: getStudentName(),
      course: studentProfile?.course || "",
      section: getSection(),
      subject: selectedSubject,
      score: quizScore,
      total,
      percentage,
      mode: "solo",
      createdAt: serverTimestamp()
    });
    $("myPoints").textContent = Number($("myPoints").textContent || 0) + quizScore;
  } catch (error) {
    console.error("Score saving failed:", error);
    notify("Your quiz ended, but the score could not be saved.");
  }
}

/* =====================================
   BATTLE ROOM CREATION / JOINING
===================================== */

function makeRoomCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function publicQuestionsForRoom(subject) {
  // The answer key is deliberately not written into the Realtime Database.
  return (questionBank[subject] || []).map((item) => ({
    question: item.question,
    options: item.options
  }));
}

async function createBattleRoom() {
  if (!currentUser || !selectedSubject || !["pvp", "team"].includes(selectedMode)) return;

  const bank = questionBank[selectedSubject] || [];
  if (!bank.length) {
    notify("There are no questions for this subject yet.");
    return;
  }

  try {
    let roomCode = makeRoomCode();
    let roomRef = ref(realtimeDB, `rooms/${roomCode}`);
    let existing = await get(roomRef);
    while (existing.exists()) {
      roomCode = makeRoomCode();
      roomRef = ref(realtimeDB, `rooms/${roomCode}`);
      existing = await get(roomRef);
    }

    await set(roomRef, {
      code: roomCode,
      host: currentUser.uid,
      hostName: getStudentName(),
      mode: selectedMode,
      subject: selectedSubject,
      status: "waiting",
      players: {
        [currentUser.uid]: {
          name: getStudentName(),
          section: getSection(),
          team: selectedMode === "team" ? "Team A" : "Player 1",
          joinedAt: Date.now()
        }
      },
      createdAt: Date.now()
    });

    activeBattleCode = roomCode;
    battleLocalAnswers = {};
    battleRenderedQuestion = -1;
    battleResultSaved = false;
    renderBattleLobby(roomCode, true);
    listenToBattleRoom(roomCode);
    $("quizPanel").scrollIntoView({ behavior: "smooth" });
  } catch (error) {
    console.error("Create battle error:", error);
    notify("Could not create the battle room. Check Realtime Database rules.");
  }
}

async function joinBattleRoom() {
  if (!currentUser) {
    notify("Please sign in first.");
    return;
  }

  const entered = prompt("Enter the battle room code:");
  if (!entered) return;
  const code = entered.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    notify("Please enter the 6-character room code.");
    return;
  }

  try {
    const roomRef = ref(realtimeDB, `rooms/${code}`);
    const snapshot = await get(roomRef);
    if (!snapshot.exists()) {
      notify("Room not found. Check the code with the host.");
      return;
    }

    const room = snapshot.val();
    if (room.status !== "waiting" || room.game?.status === "playing") {
      notify("This battle has already started or finished.");
      return;
    }
    if (room.subject !== selectedSubject || room.mode !== selectedMode) {
      notify(`This room is for ${room.subject} (${room.mode}). Select the same mode and subject first.`);
      return;
    }
    if (room.players?.[currentUser.uid]) {
      activeBattleCode = code;
      battleLocalAnswers = room.answers?.[currentUser.uid] || {};
      battleResultSaved = false;
      renderBattleLobby(code, room.host === currentUser.uid);
      listenToBattleRoom(code);
      return;
    }

    const players = Object.values(room.players || {});
    const maxPlayers = room.mode === "pvp" ? 2 : MAX_TEAM_PLAYERS;
    if (players.length >= maxPlayers) {
      notify("This room is already full.");
      return;
    }

    let team = "Player 2";
    if (room.mode === "team") {
      const teamACount = players.filter((player) => player.team === "Team A").length;
      const teamBCount = players.filter((player) => player.team === "Team B").length;
      team = teamACount <= teamBCount ? "Team A" : "Team B";
    }

    await set(ref(realtimeDB, `rooms/${code}/players/${currentUser.uid}`), {
      name: getStudentName(),
      section: getSection(),
      team,
      joinedAt: Date.now()
    });

    activeBattleCode = code;
    battleLocalAnswers = {};
    battleRenderedQuestion = -1;
    battleResultSaved = false;
    renderBattleLobby(code, false);
    listenToBattleRoom(code);
    notify("You joined the battle room!");
  } catch (error) {
    console.error("Join battle error:", error);
    notify("Could not join. Check the room code and Realtime Database rules.");
  }
}

function renderBattleLobby(code, isHost) {
  stopBattleClock();
  $("quizPanel").classList.remove("hidden");
  $("quizTitle").textContent = `${selectedMode === "team" ? "Team Battle" : "PvP Battle"} · ${selectedSubject}`;
  $("quizTimer").textContent = "Waiting for players";
  $("quizResult").innerHTML = "";
  $("quizContent").innerHTML = `
    <div class="battle-lobby">
      <p class="eyebrow">BATTLE ROOM</p>
      <h2 id="battleRoomHeading">Room ${escapeHTML(code)}</h2>
      <p>Share this code with your opponent or teammates:</p>
      <div class="battle-code">${escapeHTML(code)}</div>
      <div class="battle-actions">
        <button id="copyRoomCode" class="btn btn-primary">Copy Room Code</button>
        ${isHost ? '<button id="startBattleBtn" class="btn btn-primary">Start Battle</button>' : ''}
        <button id="leaveBattleBtn" class="btn btn-outline battle-secondary">Back to Quiz Modes</button>
      </div>
      <p class="muted small" id="battleLobbyMessage">Waiting for players to join...</p>
      <div class="battle-player-columns">
        <section><h3>${selectedMode === "team" ? "Team A" : "Players"}</h3><div id="teamAPlayers"></div></section>
        ${selectedMode === "team" ? '<section><h3>Team B</h3><div id="teamBPlayers"></div></section>' : ''}
      </div>
    </div>
  `;

  $("copyRoomCode").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code);
      notify("Room code copied!");
    } catch {
      notify(`Room code: ${code}`);
    }
  });
  $("startBattleBtn")?.addEventListener("click", startBattle);
  $("leaveBattleBtn").addEventListener("click", () => {
    stopBattleClock();
    if (activeQuizListener) activeQuizListener();
    activeQuizListener = null;
    activeBattleCode = null;
    activeBattleRoom = null;
    $("quizPanel").classList.add("hidden");
    notify("You left the room view. Your room remains available to its players.");
  });
}

async function startBattle() {
  if (!activeBattleCode || !currentUser) return;
  if (activeBattleRoom?.host !== currentUser.uid) {
    notify("Only the room host can start the battle.");
    return;
  }

  const players = Object.keys(activeBattleRoom.players || {});
  const minimumPlayers = 2;
  if (players.length < minimumPlayers) {
    notify("At least 2 players must join before the battle can start.");
    return;
  }

  const questions = publicQuestionsForRoom(activeBattleRoom.subject);
  if (!questions.length) {
    notify("No questions are available for this subject.");
    return;
  }

  try {
    await set(ref(realtimeDB, `rooms/${activeBattleCode}/game`), {
      status: "playing",
      startedAt: battleNow() + BATTLE_START_DELAY_MS,
      secondsPerQuestion: BATTLE_SECONDS_PER_QUESTION,
      questionCount: questions.length,
      questions
    });
    notify("Battle starting! Get ready...");
  } catch (error) {
    console.error("Start battle error:", error);
    notify("Could not start the battle. Check Realtime Database rules.");
  }
}

/* =====================================
   REAL-TIME BATTLE GAMEPLAY
===================================== */

function listenToBattleRoom(code) {
  if (activeQuizListener) activeQuizListener();

  activeQuizListener = onValue(ref(realtimeDB, `rooms/${code}`), (snapshot) => {
    if (!snapshot.exists()) {
      notify("The battle room no longer exists.");
      stopBattleClock();
      return;
    }
    activeBattleRoom = snapshot.val();
    updateBattlePlayers();

    if (activeBattleRoom.game?.status === "playing") {
      if (battleRenderedQuestion === -1) {
        battleLocalAnswers = activeBattleRoom.answers?.[currentUser.uid] || {};
        battleResultSaved = false;
        battleRenderedQuestion = -2;
        renderBattleGame();
        startBattleClock();
      } else {
        renderBattleGame();
      }
    } else if (activeBattleRoom.game?.status === "finished") {
      showBattleResults();
    }
  }, (error) => {
    console.error("Battle listener error:", error);
    notify("Could not receive battle updates. Check database permissions.");
  });
}

function updateBattlePlayers() {
  if (!activeBattleRoom) return;
  const players = Object.values(activeBattleRoom.players || {});
  const teamA = players.filter((player) => player.team === "Team A" || player.team?.startsWith("Player"));
  const teamB = players.filter((player) => player.team === "Team B");
  const render = (list) => list.map((player) => `<p class="battle-player">👤 ${escapeHTML(player.name || "Student")}</p>`).join("") || '<p class="muted">Waiting for players...</p>';

  if ($("teamAPlayers")) $("teamAPlayers").innerHTML = render(teamA);
  if ($("teamBPlayers")) $("teamBPlayers").innerHTML = render(teamB);

  const host = activeBattleRoom.host === currentUser?.uid;
  const count = players.length;
  const message = activeBattleRoom.status === "waiting"
    ? `${count} player(s) joined. ${host ? (count >= 2 ? "You can start the battle!" : "Waiting for at least one more player...") : "Waiting for the host to start..."}`
    : "Battle in progress";
  if ($("battleLobbyMessage")) $("battleLobbyMessage").textContent = message;
  if ($("startBattleBtn")) $("startBattleBtn").disabled = count < 2;
}

function startBattleClock() {
  stopBattleClock();
  battleClockInterval = setInterval(renderBattleGame, 200);
}

function stopBattleClock() {
  if (battleClockInterval) clearInterval(battleClockInterval);
  battleClockInterval = null;
}

function renderBattleGame() {
  const game = activeBattleRoom?.game;
  if (!game || game.status !== "playing") return;

  const now = battleNow();
  const remainingToStart = game.startedAt - now;
  if (remainingToStart > 0) {
    $("quizTimer").textContent = `Starting in ${Math.ceil(remainingToStart / 1000)}...`;
    if (battleRenderedQuestion !== -2 || !$("battleStartCountdown")) {
      battleRenderedQuestion = -2;
      $("quizContent").innerHTML = `
        <div class="battle-countdown"><p class="eyebrow">GET READY</p><h2>Battle begins in</h2><strong id="battleStartCountdown">5</strong><p>Everyone starts together!</p></div>
      `;
    }
    const countdown = $("battleStartCountdown");
    if (countdown) countdown.textContent = String(Math.ceil(remainingToStart / 1000));
    return;
  }

  const durationMs = (game.secondsPerQuestion || BATTLE_SECONDS_PER_QUESTION) * 1000;
  const elapsed = now - game.startedAt;
  const questionIndex = Math.floor(elapsed / durationMs);
  const total = game.questionCount || game.questions.length;

  if (questionIndex >= total) {
    stopBattleClock();
    if (battleResultSaved) showBattleResults();
    else finishBattleForCurrentPlayer();
    return;
  }

  const questionRemaining = Math.max(0, durationMs - (elapsed % durationMs));
  $("quizTimer").textContent = `Time left: ${Math.ceil(questionRemaining / 1000)}s`;

  if (battleRenderedQuestion !== questionIndex) {
    battleRenderedQuestion = questionIndex;
    renderBattleQuestion(questionIndex, questionRemaining);
  } else {
    const timer = $("battleQuestionTimer");
    if (timer) timer.textContent = `${Math.ceil(questionRemaining / 1000)}s`;
  }
}

function renderBattleQuestion(index, remainingMs) {
  const game = activeBattleRoom.game;
  const question = game.questions[index];
  if (!question) return;

  const alreadyAnswered = Boolean(battleLocalAnswers[index] ?? activeBattleRoom.answers?.[currentUser.uid]?.[index]);
  $("quizContent").innerHTML = `
    <div class="battle-status-row">
      <span class="tag">QUESTION ${index + 1} / ${game.questionCount}</span>
      <span id="battleQuestionTimer" class="battle-question-timer">${Math.ceil(remainingMs / 1000)}s</span>
    </div>
    <div class="battle-progress"><span style="width:${((index + 1) / game.questionCount) * 100}%"></span></div>
    <div class="quiz-question">${escapeHTML(question.question)}</div>
    <div id="battleOptions">
      ${question.options.map((option, optionIndex) => `
        <button class="quiz-option battle-option" data-battle-answer="${optionIndex}" ${alreadyAnswered ? "disabled" : ""}>
          ${String.fromCharCode(65 + optionIndex)}. ${escapeHTML(option)}
        </button>
      `).join("")}
    </div>
    <p id="battleAnswerStatus" class="muted">${alreadyAnswered ? "Answer submitted. Waiting for the next question..." : "Choose your answer before the 10-second timer ends."}</p>
  `;

  $("battleOptions").addEventListener("click", submitBattleAnswer);
}

async function submitBattleAnswer(event) {
  const button = event.target.closest("[data-battle-answer]");
  if (!button || !activeBattleCode || !activeBattleRoom?.game) return;

  const game = activeBattleRoom.game;
  const index = Math.floor((battleNow() - game.startedAt) / ((game.secondsPerQuestion || BATTLE_SECONDS_PER_QUESTION) * 1000));
  if (index < 0 || index >= game.questionCount) return;
  if (battleLocalAnswers[index] !== undefined || activeBattleRoom.answers?.[currentUser.uid]?.[index] !== undefined) return;

  const choice = Number(button.dataset.battleAnswer);
  const deadline = game.startedAt + (index + 1) * (game.secondsPerQuestion || BATTLE_SECONDS_PER_QUESTION) * 1000;
  if (battleNow() >= deadline) {
    notify("Time is up for this question.");
    return;
  }

  document.querySelectorAll(".battle-option").forEach((option) => option.disabled = true);
  $("battleAnswerStatus").textContent = "Answer submitted! Wait for the next question.";
  battleLocalAnswers[index] = choice;

  try {
    await set(ref(realtimeDB, `rooms/${activeBattleCode}/answers/${currentUser.uid}/${index}`), {
      choice,
      submittedAt: Date.now()
    });
  } catch (error) {
    console.error("Answer submission error:", error);
    delete battleLocalAnswers[index];
    notify("Your answer could not be saved. Check database rules.");
    renderBattleQuestion(index, 0);
  }
}

async function finishBattleForCurrentPlayer() {
  if (battleResultSaved || battleSaveInProgress || !activeBattleCode || !activeBattleRoom?.game || !currentUser) return;
  battleSaveInProgress = true;

  const roomCode = activeBattleCode;
  const game = activeBattleRoom.game;
  const answerMap = {
    ...(activeBattleRoom.answers?.[currentUser.uid] || {}),
    ...battleLocalAnswers
  };
  const bank = questionBank[activeBattleRoom.subject] || [];
  let score = 0;
  bank.forEach((question, index) => {
    const submitted = answerMap[index];
    const choice = typeof submitted === "object" && submitted !== null ? submitted.choice : submitted;
    if (choice !== undefined && Number(choice) === question.answer) score++;
  });

  const total = game.questionCount || bank.length;
  const percentage = Math.round((score / Math.max(total, 1)) * 100);
  const result = {
    uid: currentUser.uid,
    name: getStudentName(),
    team: activeBattleRoom.players?.[currentUser.uid]?.team || "Player",
    score,
    total,
    percentage,
    completedAt: Date.now()
  };

  try {
    // Stage 1: save this player's result to the battle room.
    try {
      await set(ref(realtimeDB, `rooms/${roomCode}/results/${currentUser.uid}`), result);
    } catch (error) {
      console.error("Battle Realtime Database result write failed:", error);
      throw new Error(`Realtime Database result write failed (${error.code || error.message})`);
    }

    // Stage 2: use a deterministic document ID so retrying cannot create duplicate scores.
    try {
      const battleScoreRef = doc(db, "scores", `battle_${roomCode}_${currentUser.uid}`);
      const existingBattleScore = await getDoc(battleScoreRef);
      if (!existingBattleScore.exists()) await setDoc(battleScoreRef, {
        uid: currentUser.uid,
        name: getStudentName(),
        course: studentProfile?.course || "",
        section: getSection(),
        subject: activeBattleRoom.subject,
        score,
        total,
        percentage,
        mode: activeBattleRoom.mode,
        roomCode,
        resultType: "battle",
        createdAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Battle Firestore score write failed:", error);
      throw new Error(`Firestore score write failed (${error.code || error.message})`);
    }

    battleResultSaved = true;
    notify("Battle result saved successfully!");
  } catch (error) {
    battleResultSaved = false;
    console.error("Battle result saving error:", error);
    notify(`Battle finished, but saving failed: ${error.message}`);
  } finally {
    battleSaveInProgress = false;
    showBattleResults();
  }
}

function showBattleResults() {
  stopBattleClock();
  const results = activeBattleRoom?.results || {};
  const players = activeBattleRoom?.players || {};
  const entries = Object.values(results).sort((a, b) => (b.score || 0) - (a.score || 0));

  let summary = "Waiting for other players to finish...";
  if (entries.length >= Object.keys(players).length && entries.length > 0) {
    if (activeBattleRoom.mode === "team") {
      const teamA = entries.filter((item) => item.team === "Team A").reduce((sum, item) => sum + item.score, 0);
      const teamB = entries.filter((item) => item.team === "Team B").reduce((sum, item) => sum + item.score, 0);
      summary = teamA === teamB ? `It's a tie! Team A ${teamA} · Team B ${teamB}` : `${teamA > teamB ? "Team A" : "Team B"} wins! (${teamA} – ${teamB})`;
    } else {
      summary = entries[0].name ? `${entries[0].name} wins!` : "Battle complete!";
    }
  }

  $("quizTimer").textContent = "Battle completed";
  $("quizContent").innerHTML = `
    <div class="battle-results">
      <p class="eyebrow">FINAL RESULTS</p>
      <h2>Battle Completed!</h2>
      <h3>${escapeHTML(summary)}</h3>
      <div class="battle-result-list">
        ${entries.map((item, index) => `
          <div class="leaderboard-item">
            <span class="leaderboard-rank">#${index + 1}</span>
            <strong>${escapeHTML(item.name || "Student")} · ${escapeHTML(item.team || "Player")}</strong>
            <span class="leaderboard-score">${item.score}/${item.total}</span>
          </div>
        `).join("") || '<p class="muted">Scores will appear as players finish.</p>'}
      </div>
      <button id="backToBattleModes" class="btn btn-primary">Back to Quiz Arena</button>
    </div>
  `;
  $("backToBattleModes").addEventListener("click", () => {
    stopBattleClock();
    if (activeQuizListener) activeQuizListener();
    activeQuizListener = null;
    activeBattleCode = null;
    activeBattleRoom = null;
    $("quizPanel").classList.add("hidden");
  });
}

/* =====================================
   REAL-TIME GROUP CHAT
===================================== */

function getChatPath(roomType) {
  if (roomType === "engineering") return "chats/engineering";
  if (!studentProfile?.course || !studentProfile?.section) return null;
  return `chats/sections/${getSectionChatKey()}`;
}

function setupChat() {
  if (!currentUser || !$("chatRoom") || !$("chatMessages")) return;
  if (activeChatListener) { activeChatListener(); activeChatListener = null; }
  const roomType = $("chatRoom").value;
  const chatPath = getChatPath(roomType);
  if (!chatPath) {
    $("chatMessages").innerHTML = '<p class="muted">Complete your course and section profile to access your class chat.</p>';
    return;
  }
  const messagesRef = dbQuery(ref(realtimeDB, chatPath), limitToLast(50));
  activeChatListener = onValue(messagesRef, snapshot => {
    const messages = snapshot.val() || {};
    const entries = Object.entries(messages);
    $("chatMessages").innerHTML = entries.map(([messageId, message]) => `
      <div class="chat-message ${message.uid === currentUser.uid ? "mine" : ""}">
        <strong>${escapeHTML(message.name || "Student")}</strong>
        <p>${escapeHTML(message.text || "")}</p>
        <small>${message.timestamp ? new Date(message.timestamp).toLocaleString() : ""}</small>
        ${message.uid === currentUser.uid ? `<button type="button" class="text-button delete-chat-message" data-id="${escapeHTML(messageId)}">Delete</button>` : ""}
      </div>`).join("") || '<p class="muted">No messages yet. Say hello!</p>';
    $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
  }, error => {
    console.error("Chat loading error:", error);
    notify(`Could not load messages: ${error.code || error.message}`);
    $("chatMessages").innerHTML = `<p class="error-text">Could not load messages: ${escapeHTML(error.code || error.message)}</p>`;
  });
}

$("chatRoom")?.addEventListener("change", setupChat);

$("chatMessages")?.addEventListener("click", async event => {
  const button = event.target.closest(".delete-chat-message");
  if (!button || !currentUser) return;
  if (!confirm("Delete this message?")) return;
  const path = getChatPath($("chatRoom").value);
  if (!path) return;
  try {
    const messageRef = ref(realtimeDB, `${path}/${button.dataset.id}`);
    const snapshot = await get(messageRef);
    if (!snapshot.exists() || snapshot.val().uid !== currentUser.uid) {
      notify("You can only delete your own messages."); return;
    }
    await remove(messageRef);
    notify("Message deleted.");
  } catch (error) {
    console.error("Message deletion error:", error);
    notify(`Could not delete message: ${error.code || error.message}`);
  }
});

$("chatForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentUser) { notify("Please sign in first."); return; }
  const messageText = $("chatInput").value.trim();
  if (!messageText) return;
  const chatPath = getChatPath($("chatRoom").value);
  if (!chatPath) { notify("Complete your course and section profile first."); return; }
  try {
    const messageRef = push(ref(realtimeDB, chatPath));
    await set(messageRef, { uid: currentUser.uid, name: getStudentName(), text: messageText, timestamp: Date.now() });
    $("chatInput").value = "";
  } catch (error) {
    console.error("Message send error:", error);
    notify(`Message could not be sent: ${error.code || error.message}`);
  }
});

/* =====================================
   DASHBOARD LISTENERS
===================================== */

function startDashboardListeners() {
  if (!currentUser) return;

  loadSchedule();
  loadStudents();
  loadAnnouncements();
}

/* =====================================
   INITIAL SETUP
===================================== */

document.addEventListener("DOMContentLoaded", () => {
  console.log("EngiNerdz is ready!");
});

/* =====================================
   DEADLINE TRACKER START
   Local-only deadline storage and rendering
===================================== */
(() => {
  const DL_STORAGE_KEY = "enginerdz_deadlines";
  let dlItems = [];
  let dlFilter = "All";
  let dlDeleteId = null;
  const dlById = (id) => document.getElementById(id);
  const dlEscape = (value = "") => String(value).replace(/[&<>"']/g, (ch) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"})[ch]);

  function dlLoad() {
    try {
      const raw = localStorage.getItem(DL_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item) => item && typeof item === "object" && (typeof item.id === "number" || typeof item.id === "string") && typeof item.title === "string" && typeof item.dueAt === "string" && !Number.isNaN(new Date(item.dueAt).getTime())).map((item) => ({
        id:item.id, title:item.title, subject:typeof item.subject === "string" ? item.subject : "", dueAt:item.dueAt,
        priority:["Low","Medium","High"].includes(item.priority) ? item.priority : "Medium", completed:item.completed === true
      }));
    } catch (error) { console.warn("Deadline data could not be read; starting with an empty list.", error); return []; }
  }
  function dlSave() {
    try { localStorage.setItem(DL_STORAGE_KEY, JSON.stringify(dlItems)); return true; }
    catch (error) { console.error("Deadline data could not be saved.", error); dlById("dl-error").textContent = "Could not save deadlines in this browser. Check available storage."; return false; }
  }
  function dlDateText(value) { return new Date(value).toLocaleString([], {month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}); }
  function dlCountdown(item) {
    if (item.completed) return "Completed";
    const ms = new Date(item.dueAt).getTime() - Date.now();
    if (ms < 0) return "Overdue";
    const mins = Math.floor(ms / 60000);
    if (mins < 60) return `Due in ${mins} min`;
    const days = Math.floor(ms / 86400000), hours = Math.floor((ms % 86400000) / 3600000);
    if (days) return `${days}d ${hours}h left`;
    return `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m left`;
  }
  function dlStatus(item) {
    if (item.completed) return {text:"Completed",cls:"dl-status-normal"};
    const ms = new Date(item.dueAt).getTime() - Date.now();
    if (ms < 0) return {text:"Overdue",cls:"dl-status-overdue"};
    if (ms <= 86400000) return {text:"Due within 24h",cls:"dl-status-soon"};
    return {text:"Upcoming",cls:"dl-status-normal"};
  }
  function dlCard(item) {
    const status = dlStatus(item), done = item.completed ? " dl-done" : "";
    return `<article class="dl-item${done}"><div class="dl-item-main"><input type="checkbox" class="dl-complete" data-dl-id="${dlEscape(item.id)}" aria-label="Mark ${dlEscape(item.title)} as completed" ${item.completed ? "checked" : ""}><div class="dl-item-copy"><h3>${dlEscape(item.title)}</h3>${item.subject ? `<p>${dlEscape(item.subject)}</p>` : ""}<p>Due: ${dlEscape(dlDateText(item.dueAt))}</p><div class="dl-meta"><span class="dl-badge dl-priority-${item.priority.toLowerCase()}">${dlEscape(item.priority)} Priority</span><span class="dl-badge ${status.cls}">${status.text}</span></div><div class="dl-countdown" data-dl-countdown="${dlEscape(item.id)}">${dlCountdown(item)}</div></div></div><button type="button" class="dl-delete" data-dl-delete="${dlEscape(item.id)}">Delete</button></article>`;
  }
  const dlSorted = (items) => [...items].sort((a,b) => new Date(a.dueAt)-new Date(b.dueAt));
  function dlRender() {
    const pending = dlSorted(dlItems.filter(x => !x.completed)), completed = dlSorted(dlItems.filter(x => x.completed));
    let shownPending = pending, shownCompleted = completed;
    if (dlFilter === "Pending") shownCompleted = [];
    if (dlFilter === "Completed") shownPending = [];
    if (dlFilter === "Overdue") { shownPending = pending.filter(x => new Date(x.dueAt).getTime() < Date.now()); shownCompleted = []; }
    dlById("dl-pending-list").innerHTML = shownPending.length ? shownPending.map(dlCard).join("") : (dlFilter === "Completed" || dlFilter === "Overdue" ? '<p class="dl-empty">No deadlines found.</p>' : '<p class="dl-empty">No deadlines yet. Add your first one!</p>');
    dlById("dl-completed-section").classList.toggle("hidden", dlFilter === "Pending" || dlFilter === "Overdue");
    dlById("dl-completed-list").innerHTML = shownCompleted.length ? shownCompleted.map(dlCard).join("") : (dlFilter === "Completed" ? '<p class="dl-empty">No completed deadlines yet.</p>' : "");
    document.querySelectorAll("[data-dl-filter]").forEach(b => b.classList.toggle("active", b.dataset.dlFilter === dlFilter));
    dlById("dl-dashboard-list").innerHTML = pending.slice(0,3).map(item => `<div class="dl-dashboard-item"><div><strong>${dlEscape(item.title)}</strong><small>${dlEscape(item.subject || "No subject")} · ${dlEscape(dlDateText(item.dueAt))}</small></div><div class="dl-countdown" data-dl-countdown="${dlEscape(item.id)}">${dlCountdown(item)}</div></div>`).join("") || '<p class="muted">No deadlines yet. Add your first one!</p>';
    dlUpdateCountdowns();
  }
  function dlUpdateCountdowns() {
    document.querySelectorAll("[data-dl-countdown]").forEach(el => { const item = dlItems.find(x => String(x.id) === el.dataset.dlCountdown); if (item) el.textContent = dlCountdown(item); });
    document.querySelectorAll("#dl-pending-list .dl-item").forEach(card => {
      const check = card.querySelector(".dl-complete"), item = check && dlItems.find(x => String(x.id) === check.dataset.dlId);
      if (!item) return; const status = dlStatus(item), badge = card.querySelector(".dl-meta .dl-badge:last-child");
      if (badge) { badge.textContent = status.text; badge.className = `dl-badge ${status.cls}`; }
    });
  }
  dlById("dl-form")?.addEventListener("submit", event => {
    event.preventDefault(); const title = dlById("dl-title").value.trim(), due = dlById("dl-due").value, error = dlById("dl-error"); error.textContent = "";
    if (!title || !due) { error.textContent = "Please enter a task title and due date/time."; return; }
    const date = new Date(due); if (Number.isNaN(date.getTime())) { error.textContent = "Please enter a valid due date and time."; return; }
    dlItems.push({id:Date.now(),title,subject:dlById("dl-subject").value.trim(),dueAt:date.toISOString(),priority:dlById("dl-priority").value,completed:false});
    if (dlSave()) { dlById("dl-form").reset(); dlById("dl-priority").value = "Medium"; dlFilter = "All"; dlRender(); }
  });
  dlById("dl-deadlines")?.addEventListener("change", event => {
    const box = event.target.closest(".dl-complete"); if (!box) return; const item = dlItems.find(x => String(x.id) === box.dataset.dlId); if (!item) return;
    item.completed = box.checked; dlSave(); dlRender();
  });
  dlById("dl-deadlines")?.addEventListener("click", event => {
    const filter = event.target.closest("[data-dl-filter]");
    if (filter) { dlFilter = filter.dataset.dlFilter; dlDeleteId = null; dlById("dl-confirm").innerHTML = ""; dlRender(); return; }
    const del = event.target.closest("[data-dl-delete]");
    if (del) { dlDeleteId = del.dataset.dlDelete; const item = dlItems.find(x => String(x.id) === dlDeleteId); if (!item) return; dlById("dl-confirm").innerHTML = `<span>Delete “${dlEscape(item.title)}”?</span><div><button type="button" class="dl-confirm-yes" data-dl-confirm="yes">Delete</button> <button type="button" class="dl-confirm-no" data-dl-confirm="no">Cancel</button></div>`; return; }
    const confirm = event.target.closest("[data-dl-confirm]");
    if (confirm) { if (confirm.dataset.dlConfirm === "yes" && dlDeleteId !== null) { dlItems = dlItems.filter(x => String(x.id) !== dlDeleteId); dlSave(); } dlDeleteId = null; dlById("dl-confirm").innerHTML = ""; dlRender(); }
  });
  dlItems = dlLoad(); dlRender(); window.setInterval(dlUpdateCountdowns, 30000);
})();
/* DEADLINE TRACKER END */


/* =====================================
   POMODORO FOCUS TIMER
===================================== */
(() => {
  const clock = document.getElementById("focusClock");
  if (!clock) return;
  const status = document.getElementById("focusStatus");
  const startButton = document.getElementById("focusStart");
  const resetButton = document.getElementById("focusReset");
  const applyButton = document.getElementById("focusApply");
  const durationInputs = {
    focus: document.getElementById("focusMinutes"),
    short: document.getElementById("shortBreakMinutes"),
    long: document.getElementById("longBreakMinutes")
  };
  const labels = { focus: "Focus session", short: "Short break", long: "Long break" };
  let durations = { focus: 25, short: 5, long: 15 };
  let mode = "focus";
  let remaining = durations[mode] * 60;
  let interval = null;

  function paint() {
    const mins = Math.floor(remaining / 60).toString().padStart(2, "0");
    const secs = (remaining % 60).toString().padStart(2, "0");
    clock.textContent = `${mins}:${secs}`;
    document.title = `${mins}:${secs} · EngiNerdz Focus`;
  }
  function stop() {
    if (interval !== null) window.clearInterval(interval);
    interval = null;
    startButton.textContent = "Start";
  }
  function reset() {
    stop();
    remaining = durations[mode] * 60;
    status.textContent = `${labels[mode]} ready`;
    paint();
  }
  function selectMode(nextMode) {
    mode = nextMode;
    document.querySelectorAll("[data-focus-mode]").forEach(button => {
      button.classList.toggle("active", button.dataset.focusMode === mode);
    });
    reset();
  }
  function finish() {
    stop();
    remaining = 0;
    paint();
    status.textContent = mode === "focus" ? "Focus session complete! Time for a break." : "Break complete! Ready for another focus session?";
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("EngiNerdz Focus Timer", { body: status.textContent });
      }
    } catch (_) {}
    if (typeof window.alert === "function") window.alert(status.textContent);
  }
  startButton.addEventListener("click", () => {
    if (interval !== null) {
      stop();
      status.textContent = "Paused";
      return;
    }
    if (remaining <= 0) remaining = durations[mode] * 60;
    startButton.textContent = "Pause";
    status.textContent = `${labels[mode]} in progress`;
    interval = window.setInterval(() => {
      remaining -= 1;
      paint();
      if (remaining <= 0) finish();
    }, 1000);
  });
  resetButton.addEventListener("click", reset);
  document.querySelectorAll("[data-focus-mode]").forEach(button => {
    button.addEventListener("click", () => selectMode(button.dataset.focusMode));
  });
  applyButton.addEventListener("click", () => {
    const next = {};
    for (const key of Object.keys(durationInputs)) {
      const value = Number(durationInputs[key].value);
      if (!Number.isInteger(value) || value < 1 || value > (key === "focus" ? 180 : key === "short" ? 60 : 90)) {
        status.textContent = "Please enter a valid duration within the allowed range.";
        return;
      }
      next[key] = value;
    }
    durations = next;
    selectMode(mode);
    status.textContent = "Durations updated. Ready when you are!";
  });
  paint();
})();
