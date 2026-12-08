// ============================================================
//  Accounts and online saving (Firebase)
//  - Sign up / sign in with email and password
//  - Your data is saved to your account, so every device you
//    sign in on shows the same vitamins and history
//  - A copy stays on the device, so it still works offline
// ============================================================

const config = window.FIREBASE_CONFIG || {};
const cloudEnabled = !!(config.apiKey && config.projectId && window.Firebase);

const authPage = document.getElementById("page-auth");
const authForm = document.getElementById("auth-form");
const emailInput = document.getElementById("auth-email");
const passwordInput = document.getElementById("auth-password");
const authError = document.getElementById("auth-error");
const authInfo = document.getElementById("auth-info");
const accountCard = document.getElementById("account-card");

if (!cloudEnabled) {
  // No Firebase settings yet: the app simply works on this device only
  startApp();
} else {
  const F = window.Firebase;
  const app = F.initializeApp(config);
  const auth = F.getAuth(app);
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
    ignoreUndefinedProperties: true
  });

  let stopListening = null;
  let started = false;

  // Runs when you sign in or out (and once when the app opens)
  F.onAuthStateChanged(auth, (user) => {
    if (stopListening) { stopListening(); stopListening = null; }

    if (!user) {
      window.cloudSave = null;
      showAuth();
      return;
    }

    document.getElementById("account-email").textContent = user.email;
    accountCard.hidden = false;
    const ref = F.doc(db, "users", user.uid);

    // Called by app.js every time something changes
    window.cloudSave = (data) => F.setDoc(ref, data).catch(err => console.error(err));

    // Listen for your data (and for changes made on your other devices)
    let first = true;
    stopListening = F.onSnapshot(ref, (snap) => {
      if (snap.metadata.hasPendingWrites) return; // our own change, already shown

      if (snap.exists()) {
        replaceData(snap.data());
      } else if (first) {
        // Brand new account: move what's already on this device into it
        window.cloudSave(data);
      }
      if (first) { first = false; hideAuth(); }
    }, (err) => {
      console.error(err);
      if (first) { first = false; hideAuth(); }
    });
  });

  // ---------- The sign-in screen ----------

  function showAuth() {
    accountCard.hidden = true;
    authPage.hidden = false;
    document.body.classList.add("signed-out");
    document.body.classList.remove("loading");
  }

  function hideAuth() {
    authPage.hidden = true;
    document.body.classList.remove("signed-out", "loading");
    authForm.reset();
    if (!started) { started = true; startApp(); } else { renderAll(); }
  }

  function showError(message) {
    authInfo.hidden = true;
    authError.textContent = message;
    authError.hidden = !message;
  }

  // Turns Firebase's error codes into plain words
  function friendlyError(err) {
    const code = (err && err.code) || "";
    if (code.includes("invalid-email")) return "That email address doesn't look right.";
    if (code.includes("missing-password")) return "Please type a password.";
    if (code.includes("weak-password")) return "Please choose a password with at least 6 characters.";
    if (code.includes("email-already-in-use")) return "There's already an account with this email. Try signing in.";
    if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found"))
      return "The email or password is wrong.";
    if (code.includes("too-many-requests")) return "Too many tries. Please wait a few minutes and try again.";
    if (code.includes("network")) return "No internet connection. Please try again when you're online.";
    return "Something went wrong. Please try again.";
  }

  async function run(action) {
    showError("");
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!email) return showError("Please type your email address.");
    document.querySelectorAll("#auth-form button").forEach(b => b.disabled = true);
    try {
      await action(email, password);
    } catch (err) {
      showError(friendlyError(err));
    } finally {
      document.querySelectorAll("#auth-form button").forEach(b => b.disabled = false);
    }
  }

  authForm.addEventListener("submit", (e) => {
    e.preventDefault();
    run((email, pw) => F.signInWithEmailAndPassword(auth, email, pw));
  });

  document.getElementById("auth-signup").addEventListener("click", () =>
    run((email, pw) => F.createUserWithEmailAndPassword(auth, email, pw)));

  document.getElementById("auth-forgot").addEventListener("click", () =>
    run(async (email) => {
      await F.sendPasswordResetEmail(auth, email);
      authInfo.textContent = "We've sent you an email with a link to choose a new password.";
      authInfo.hidden = false;
    }));

  document.getElementById("sign-out").addEventListener("click", async () => {
    if (!confirm("Sign out? Your info stays safe in your account.")) return;
    await F.signOut(auth);
    // Clear this device's copy; it comes back when you sign in again
    replaceData({ vitamins: [], days: {} });
    localStorage.removeItem(STORAGE_KEY);
  });
}
