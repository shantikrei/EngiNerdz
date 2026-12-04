
# EngiNerdz 🎓

An engineering student community website where students can manage their schedules, connect with classmates, share learning materials, and participate in quizzes.

## Features

- Google sign-in
- Personalized class schedule
- Next-class countdown
- Announcements
- Student directory by course and section
- Individual quiz mode
- PvP and team battle room prototypes
- Leaderboard
- Section and engineering group chats
- File and image sharing

## Project Structure

EngiNerdz/
│
├── index.html
├── styles.css
├── firebase-config.js
├── app.js
├── firestore.rules
├── database.rules.json
├── storage.rules
└── README.md

## Requirements

- Visual Studio Code
- Google Chrome or another modern browser
- Internet connection
- A Firebase account

## Firebase Setup

1. Visit https://console.firebase.google.com/
2. Create a Firebase project named EngiNerdz.
3. Add a Web App to your project.
4. Copy your Firebase configuration.
5. Open firebase-config.js.
6. Replace the placeholder configuration with your actual Firebase configuration.

### Enable Firebase Services

Enable these services in your Firebase Console:

- Authentication: Google sign-in
- Firestore Database
- Realtime Database
- Storage

### Publish Firebase Rules

Publish the rules from these files:

- firestore.rules → Firestore Database → Rules
- database.rules.json → Realtime Database → Rules
- storage.rules → Storage → Rules

## Run the Website

1. Open your EngiNerdz folder in VS Code.
2. Install the Live Server extension.
3. Right-click index.html.
4. Select Open with Live Server.
5. Your website should open in your browser.

Do not open index.html directly as a file. Use a local development server.

## Important Notes

- Replace the Firebase placeholders before testing.
- Add your local development URL and deployed website domain to Firebase Authentication's authorized domains.
- Keep Firebase security rules published and review them before inviting real students.
- Never place Firebase service account private keys in frontend files.
- PvP and team battle features are currently room prototypes, not complete synchronized games.
- The quiz bank currently contains sample questions. Expand it before using the website for actual assessments.
- Student section membership and announcement posting permissions need stronger verification before public release.

## Future Improvements

- Add 25 questions per engineering subject.
- Complete synchronized PvP and team battles.
- Add verified class invite codes.
- Restrict section chats to verified members.
- Add administrator and moderator accounts.
- Add push notifications.
- Improve mobile responsiveness.

---

Created for engineering students, by engineering students.

**EngiNerdz — Learn. Connect. Compete.**
