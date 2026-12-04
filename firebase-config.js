import { initializeApp } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  GoogleAuthProvider
} from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore
} from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  getDatabase
} from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";



// Replace these example values with your Firebase Web App config.
const firebaseConfig = {
  apiKey: "AIzaSyBHyAH_liYG8aV0-BPSRoA0hjCjbdQkuIM",
  authDomain: "enginerdz-5e51f.firebaseapp.com",
  databaseURL: "https://enginerdz-5e51f-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "enginerdz-5e51f",
  storageBucket: "enginerdz-5e51f.firebasestorage.app",
  messagingSenderId: "934347704854",
  appId: "1:934347704854:web:05be2d6ecb489323204337"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Firebase services
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

const db = getFirestore(app);
const realtimeDB = getDatabase(app);

export {
  app,
  auth,
  googleProvider,
  db,
  realtimeDB,
};