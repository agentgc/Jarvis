# Jarvis web app (GitHub Pages)

Live: https://agentgc.github.io/Jarvis/

Demo mode until the Jarvis backend server is deployed and `API_BASE_URL`
in `config.js` points to it. No keys or passwords live in this repo.

## Put it on your iPhone
1. Open https://agentgc.github.io/Jarvis/ in Safari.
2. Tap Share (it may be under the ••• button).
3. Tap Add to Home Screen (scroll or tap More if hidden). Leave "Open as Web App" on if shown.
4. Tap Add, then open Jarvis from the new icon.

## Voice on iPhone
- Spoken replies work after you tap. If silent, check volume and the silent switch.
- Safari tab: built-in speech recognition exists (needs Siri or Dictation enabled).
- Home-screen app: recognition is not dependable on iOS, so the app records
  audio and the backend server transcribes it once connected.
- It only listens when tapped. No wake word, nothing in the background.

## Backend
The Jarvis backend (AI router, Twilio calling, scheduler) is kept out of
this public repo. When it is deployed, set `API_BASE_URL` in `config.js`
and set `WEB_ORIGIN=https://agentgc.github.io` on the server.
