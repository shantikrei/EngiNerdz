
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

  if (pageId === "classmates") loadStudents();
  if (pageId === "leaderboard") loadLeaderboard();
  if (pageId === "announcements") loadAnnouncements();
}

/* =====================================
   GOOGLE AUTHENTICATION + APP ACCESS
===================================== */

function showWelcomeScreen() {
  $("authScreen")?.classList.remove("hidden");
  $("registrationScreen")?.classList.add("hidden");
  document.querySelector(".topbar")?.classList.add("hidden");
  document.querySelector(".app-layout")?.classList.add("hidden");
}

function showRegistrationScreen() {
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
      $("studentSection").value = studentProfile.section || "";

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
    section: $("registrationSection").value.trim(),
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
    $("studentSection").value = profile.section;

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
    section: $("studentSection").value.trim(),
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
  if (!currentUser) return;

  try {
    const snapshot = await getDocs(collection(db, "students"));

    const search = ($("studentSearch")?.value || "")
      .toLowerCase()
      .trim();

    const students = snapshot.docs
      .map((item) => item.data())
      .filter((student) => {
        const searchText =
          `${student.name || ""} ${student.course || ""} ${student.section || ""}`
            .toLowerCase();

        return searchText.includes(search);
      });

    $("classmateCount").textContent = students.length;

    if (!students.length) {
      $("studentList").innerHTML =
        '<p class="muted">No students found.</p>';
      return;
    }

    $("studentList").innerHTML = students.map((student) => `
      <div class="student-item">
        <div>
          <h3>${escapeHTML(student.name || "Student")}</h3>
          <p>${escapeHTML(student.course || "")}</p>
          <p>${escapeHTML(student.section || "")}</p>
        </div>
        <span class="tag">ENGINEERING</span>
      </div>
    `).join("");

  } catch (error) {
    console.error(error);
    notify("Could not load classmates.");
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

  if (!start || !end || start >= end) {
    notify("End time must be later than start time.");
    return;
  }

  const classData = {
    subject: $("classSubject").value.trim(),
    room: $("classRoom").value.trim(),
    day: $("classDay").value,
    start,
    end,
    uid: currentUser.uid,
    createdAt: serverTimestamp()
  };

  if (!classData.subject || !classData.room || !classData.day) {
    notify("Please complete all class details.");
    return;
  }

  try {
    await addDoc(
      collection(db, "students", currentUser.uid, "schedule"),
      classData
    );

    $("scheduleForm").reset();

    notify("Class added to your schedule!");

    await loadSchedule();

  } catch (error) {
    console.error(error);
    notify("Could not add class.");
  }
});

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

    classes.sort((a, b) =>
      (a.day || "").localeCompare(b.day || "") ||
      (a.start || "").localeCompare(b.start || "")
    );

    $("subjectCount").textContent = classes.length;

    $("scheduleList").innerHTML = classes.length
      ? classes.map((item) => `
        <div class="schedule-item">
          <div>
            <h3>${escapeHTML(item.subject || "")}</h3>
            <p>${escapeHTML(item.day || "")} · ${escapeHTML(item.room || "")}</p>
          </div>
          <div>
            <span class="time">
              ${escapeHTML(item.start || "")} - ${escapeHTML(item.end || "")}
            </span>
            <button class="text-button delete-class"
              data-id="${escapeHTML(item.id)}">Delete</button>
          </div>
        </div>
      `).join("")
      : '<p class="muted">Your classes will appear here.</p>';

    updateNextClass(classes);

  } catch (error) {
    console.error(error);
    notify("Could not load your schedule.");
  }
}

$("scheduleList")?.addEventListener("click", async (event) => {
  const button = event.target.closest(".delete-class");

  if (!button || !currentUser) return;

  try {
    await deleteDoc(
      doc(db, "students", currentUser.uid, "schedule", button.dataset.id)
    );

    notify("Class deleted.");
    await loadSchedule();

  } catch (error) {
    console.error(error);
    notify("Could not delete class.");
  }
});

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
      .filter((item) => item.day === day)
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

    const announcements = snapshot.docs.map((item) => item.data());

    const html = announcements.length
      ? announcements.map((item) => `
        <article class="announcement-item">
          <h3>${escapeHTML(item.title || "")}</h3>
          <p>${escapeHTML(item.body || "")}</p>
          <p>Posted by ${escapeHTML(item.author || "Student")}</p>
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

  "Mathematics": [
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

  "Physics": [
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

  "Programming": [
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

/* =====================================
   QUIZ MODE SELECTION
===================================== */

document.querySelectorAll("[data-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    selectedMode = button.dataset.mode;

    document.querySelectorAll("[data-mode]").forEach((item) => {
      item.classList.remove("selected");
    });

    button.classList.add("selected");

    const descriptions = {
      solo: "Individual practice: answer questions at your own pace.",
      pvp: "Individual PvP: create or join a room to challenge another student.",
      team: "Team Battle: create or join a room for a team competition."
    };

    $("selectedMode").textContent =
      descriptions[selectedMode] || "Choose a quiz mode.";

    if (selectedMode !== "solo") {
      notify("Choose a subject, then create or join a battle room.");
    }
  });
});

document.querySelectorAll("[data-subject]").forEach((button) => {
  button.addEventListener("click", () => {
    selectedSubject = button.dataset.subject;

    document.querySelectorAll("[data-subject]").forEach((item) => {
      item.classList.remove("selected");
    });

    button.classList.add("selected");

    if (selectedMode === "solo") {
      startSoloQuiz(selectedSubject);
    } else {
      createBattleRoom();
    }
  });
});

/* =====================================
   INDIVIDUAL QUIZ
===================================== */

function startSoloQuiz(subject) {
  quizQuestions = questionBank[subject] || [];

  if (!quizQuestions.length) {
    notify("No questions available for this subject.");
    return;
  }

  clearInterval(quizTimerInterval);

  currentQuestion = 0;
  quizScore = 0;
  quizStartedAt = Date.now();

  $("quizPanel").classList.remove("hidden");
  $("quizTitle").textContent = subject;
  $("quizResult").innerHTML = "";

  renderQuestion();

  quizTimerInterval = setInterval(() => {
    const elapsed = Math.floor(
      (Date.now() - quizStartedAt) / 1000
    );

    const minutes = String(
      Math.floor(elapsed / 60)
    ).padStart(2, "0");

    const seconds = String(
      elapsed % 60
    ).padStart(2, "0");

    $("quizTimer").textContent =
      `Timer: ${minutes}:${seconds}`;
  }, 1000);

  $("quizPanel").scrollIntoView({ behavior: "smooth" });
}

function renderQuestion() {
  const item = quizQuestions[currentQuestion];

  if (!item) return;

  $("quizContent").innerHTML = `
    <p class="muted">
      Question ${currentQuestion + 1} of ${quizQuestions.length}
    </p>

    <div class="quiz-question">
      ${escapeHTML(item.question)}
    </div>

    <div id="quizOptions">
      ${item.options.map((option, index) => `
        <button class="quiz-option" data-answer="${index}">
          ${String.fromCharCode(65 + index)}. ${escapeHTML(option)}
        </button>
      `).join("")}
    </div>
  `;

  $("quizOptions").addEventListener("click", handleAnswer, {
    once: true
  });
}

function handleAnswer(event) {
  const button = event.target.closest("[data-answer]");

  if (!button) return;

  const answer = Number(button.dataset.answer);
  const correct = quizQuestions[currentQuestion].answer;

  document.querySelectorAll(".quiz-option").forEach((option) => {
    option.disabled = true;

    if (Number(option.dataset.answer) === correct) {
      option.classList.add("correct");
    }
  });

  if (answer === correct) {
    quizScore++;
  } else {
    button.classList.add("wrong");
  }

  currentQuestion++;

  setTimeout(() => {
    if (currentQuestion < quizQuestions.length) {
      renderQuestion();
    } else {
      finishQuiz();
    }
  }, 700);
}

async function finishQuiz() {
  clearInterval(quizTimerInterval);

  const total = quizQuestions.length;
  const percentage = Math.round((quizScore / total) * 100);

  $("quizContent").innerHTML = "";

  $("quizResult").innerHTML = `
    <h2>Quiz Completed!</h2>
    <h1>${quizScore} / ${total}</h1>
    <p>You scored ${percentage}%.</p>

    <button id="retryQuiz" class="btn btn-primary">
      Try Again
    </button>
  `;

  $("retryQuiz").addEventListener("click", () => {
    startSoloQuiz(selectedSubject);
  });

  if (currentUser) {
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

      $("myPoints").textContent =
        Number($("myPoints").textContent || 0) + quizScore;

      loadLeaderboard();

    } catch (error) {
      console.error("Score saving failed:", error);
      notify("Your quiz ended, but the score could not be saved.");
    }
  } else {
    notify("Sign in to save your score.");
  }
}

/* =====================================
   PvP AND TEAM BATTLE ROOMS
===================================== */

async function createBattleRoom() {
  if (!currentUser) {
    notify("Sign in before creating a battle room.");
    return;
  }

  if (!studentProfile?.section) {
    notify("Complete your student profile first.");
    showPage("classmates");
    return;
  }

  try {
    const roomCode = Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase();

    const roomRef = ref(realtimeDB, `rooms/${roomCode}`);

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
          team: selectedMode === "team" ? "Team A" : "Player"
        }
      },

      createdAt: Date.now()
    });

    $("quizPanel").classList.remove("hidden");

    $("quizContent").innerHTML = `
      <h2>Battle Room Created!</h2>

      <p>Your room code:</p>

      <h1>${escapeHTML(roomCode)}</h1>

      <p>Share this code with your opponent or teammates.</p>

      <button id="copyRoomCode" class="btn btn-primary">
        Copy Room Code
      </button>

      <button id="joinRoomPrompt" class="btn btn-outline">
        Join Another Room
      </button>

      <p class="muted">
        This creates a waiting room. Live multiplayer questions,
        team scoring, and match synchronization still need to be added.
      </p>

      <div id="roomPlayers">
        <h3>Players in Room</h3>
      </div>
    `;

    $("copyRoomCode").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(roomCode);
        notify("Room code copied!");
      } catch (error) {
        console.error(error);
        notify(`Your room code is ${roomCode}`);
      }
    });

    $("joinRoomPrompt").addEventListener("click", joinBattleRoom);

    listenToBattleRoom(roomCode);

  } catch (error) {
    console.error(error);
    notify("Could not create the room.");
  }
}

async function joinBattleRoom() {
  if (!currentUser) {
    notify("Please sign in first.");
    return;
  }

  const roomCode = prompt("Enter the battle room code:");

  if (!roomCode) return;

  const code = roomCode.trim().toUpperCase();

  try {
    const roomRef = ref(realtimeDB, `rooms/${code}`);

    const snapshot = await get(roomRef);

    if (!snapshot.exists()) {
      notify("Room not found.");
      return;
    }

    const room = snapshot.val();

    if (room.status !== "waiting") {
      notify("This room is no longer accepting players.");
      return;
    }

    if (room.host === currentUser.uid) {
      notify("You are already the host of this room.");
      return;
    }

    if (room.players?.[currentUser.uid]) {
      notify("You have already joined this room.");
      return;
    }

    await set(
      ref(realtimeDB, `rooms/${code}/players/${currentUser.uid}`),
      {
        name: getStudentName(),
        section: getSection(),
        team: room.mode === "team" ? "Team B" : "Player"
      }
    );

    $("quizPanel").classList.remove("hidden");

    $("quizContent").innerHTML = `
      <h2>Joined Battle Room!</h2>

      <h1>${escapeHTML(code)}</h1>

      <p>Mode: ${escapeHTML(room.mode)}</p>
      <p>Subject: ${escapeHTML(room.subject)}</p>

      <p class="muted">
        You have joined the waiting room. Multiplayer gameplay
        and scoring will be implemented in a later step.
      </p>

      <div id="roomPlayers">
        <h3>Players in Room</h3>
      </div>
    `;

    listenToBattleRoom(code);

    notify("You joined the room!");

  } catch (error) {
    console.error(error);
    notify("Could not join the room.");
  }
}

function listenToBattleRoom(code) {
  if (activeQuizListener) {
    activeQuizListener();
  }

  activeQuizListener = onValue(
    ref(realtimeDB, `rooms/${code}/players`),

    (snapshot) => {
      const players = snapshot.val() || {};

      const playerList = Object.values(players)
        .map((player) => `
          <p>
            👤 ${escapeHTML(player.name || "Student")}
            — ${escapeHTML(player.team || "Player")}
          </p>
        `).join("");

      const container = $("quizContent");

      if (container) {
        let oldList = $("roomPlayers");

        if (!oldList) {
          container.insertAdjacentHTML(
            "beforeend",
            `<div id="roomPlayers">
              <h3>Players in Room</h3>
            </div>`
          );

          oldList = $("roomPlayers");
        }

        oldList.innerHTML =
          `<h3>Players in Room</h3>${playerList || "<p>Waiting for players...</p>"}`;
      }
    },

    (error) => {
      console.error("Room listener error:", error);
      notify("Could not update the room player list.");
    }
  );
}

/* =====================================
   LEADERBOARD
===================================== */

async function loadLeaderboard() {
  try {
    const snapshot = await getDocs(
      query(
        collection(db, "scores"),
        orderBy("percentage", "desc"),
        limit(50)
      )
    );

    const scores = snapshot.docs.map((item) => item.data());

    const bestScores = new Map();

    scores.forEach((score) => {
      const existing = bestScores.get(score.uid);

      if (
        !existing ||
        Number(score.percentage) > Number(existing.percentage)
      ) {
        bestScores.set(score.uid, score);
      }
    });

    const sorted = [...bestScores.values()]
      .sort((a, b) => b.percentage - a.percentage);

    $("leaderboardList").innerHTML = sorted.length
      ? sorted.map((student, index) => `
        <div class="leaderboard-item">

          <span class="leaderboard-rank">
            #${index + 1}
          </span>

          <div style="flex:1">

            <strong>
              ${escapeHTML(student.name || "Student")}
            </strong>

            <p class="muted">
              ${escapeHTML(student.course || "")}
              · ${escapeHTML(student.section || "")}
            </p>

          </div>

          <span class="leaderboard-score">
            ${Number(student.percentage) || 0}%
          </span>

        </div>
      `).join("")
      : '<p class="muted">No scores yet. Take a quiz to get started!</p>';

  } catch (error) {
    console.error(error);
  }
}

/* =====================================
   REAL-TIME GROUP CHAT
===================================== */

function setupChat() {
  if (!currentUser) return;

  if (activeChatListener) {
    activeChatListener();
    activeChatListener = null;
  }

  const roomType = $("chatRoom").value;

  let chatPath;

  if (roomType === "engineering") {
    chatPath = "chats/engineering";

  } else {
    if (!getSection()) {
      $("chatMessages").innerHTML =
        '<p class="muted">Complete your student profile to use your section chat.</p>';
      return;
    }

    const safeSection = getSection()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_");

    chatPath = `chats/sections/${safeSection}`;
  }

  const messagesRef = dbQuery(
    ref(realtimeDB, chatPath),
    limitToLast(50)
  );

  activeChatListener = onValue(
    messagesRef,

    (snapshot) => {
      const messages = snapshot.val() || {};

      $("chatMessages").innerHTML = Object.values(messages)
        .map((message) => `
          <div class="chat-message ${
            message.uid === currentUser.uid ? "mine" : ""
          }">

            <strong>
              ${escapeHTML(message.name || "Student")}
            </strong>

            <p>
              ${escapeHTML(message.text || "")}
            </p>

            <small>
              ${message.timestamp
                ? new Date(message.timestamp).toLocaleString()
                : ""}
            </small>

          </div>
        `).join("") || '<p class="muted">No messages yet. Say hello!</p>';

      $("chatMessages").scrollTop =
        $("chatMessages").scrollHeight;
    },

    (error) => {
      console.error("Chat listener error:", error);
      notify("Could not load chat messages.");
    }
  );
}

$("chatRoom")?.addEventListener("change", setupChat);

$("chatForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentUser) {
    notify("Please sign in first.");
    return;
  }

  const messageText = $("chatInput").value.trim();

  if (!messageText) return;

  const roomType = $("chatRoom").value;

  let chatPath;

  if (roomType === "engineering") {
    chatPath = "chats/engineering";

  } else {
    if (!getSection()) {
      notify("Complete your student profile first.");
      return;
    }

    const safeSection = getSection()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_");

    chatPath = `chats/sections/${safeSection}`;
  }

  try {
    const messageRef = push(ref(realtimeDB, chatPath));

    await set(messageRef, {
      uid: currentUser.uid,
      name: getStudentName(),
      text: messageText,
      timestamp: Date.now()
    });

    $("chatInput").value = "";

  } catch (error) {
    console.error(error);
    notify("Message could not be sent.");
  }
});

/* =====================================
   DASHBOARD LISTENERS
===================================== */

function startDashboardListeners() {
  if (!currentUser) return;

  loadSchedule();
  loadStudents();
  loadLeaderboard();
  loadAnnouncements();
}

/* =====================================
   INITIAL SETUP
===================================== */

document.addEventListener("DOMContentLoaded", () => {
  console.log("EngiNerdz is ready!");
});