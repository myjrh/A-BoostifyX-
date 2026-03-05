// firebase.js
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDjdPBhejFoFYXyX3E2bzEpwKbnwZYIGAc",
  authDomain: "boostifyx-65a44.firebaseapp.com",
  projectId: "boostifyx-65a44",
  storageBucket: "boostifyx-65a44.firebasestorage.app",
  messagingSenderId: "931864839863",
  appId: "1:931864839863:web:a6301bdbf22067b58c6f32"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);