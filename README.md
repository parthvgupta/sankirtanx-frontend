# SankirtanX staff app

Staff enter their operator-issued access code, then complete signup with their first name, last name, phone number and date of birth. Home greets the staff member and displays the role and location from the live API. Returning staff with a valid session on the same installation resume on Home.

## Run locally

Use Node 24 LTS (the tested version is in `.nvmrc`) and npm. Android development needs Android Studio with an emulator and the Android SDK. iOS development needs Xcode on macOS. Start the local API gateway in the companion [sankirtanx-backend repository](https://github.com/parthvgupta/sankirtanx-backend), then run:

```sh
git clone https://github.com/parthvgupta/sankirtanx-frontend.git
cd sankirtanx-frontend
npm ci --no-audit --no-fund
cp .env.example .env.local
# Boot your emulator in Android Studio, then forward its loopback to the API gateway.
adb reverse tcp:4100 tcp:4100
npm run android
```

The example uses loopback on both platforms. Repeat `adb reverse` after reconnecting or restarting the Android emulator. For iOS Simulator run `npm run ios` on a Mac with Xcode. Development on physical devices requires a reachable HTTPS gateway with a trusted certificate. Restart Metro after changing the URL. This is a public origin setting. Keep codes and credentials out of environment files.

Generate a fresh staff code using the local operator command (`python3 dev/local.py create 3 2` from the backend repository, for role 3 at location 2) and paste it in **Access code**. A lost response can consume a code. The operator can issue a replacement. The role and location come from the server and cannot be selected at sign-in.

The four signup fields are saved in the device’s protected SecureStore for the current session. This frontend flow sends no profile fields to the backend and does not verify phone ownership. Sign-out and detected revocation clear the local profile. OTP sign-in is deferred.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The build command bundles both native platforms. A release requires physical Android and iOS verification, including screen readers, large text, keyboard behavior, session revocation, loss of connectivity and restart during sign-out. JavaScript bundles alone do not demonstrate native credential storage or production readiness.

## Session handling

The app stores the opaque bearer credential in SecureStore, checks the assignment online on launch and resume, and hides it in the background or on a detected network loss. The foreground profile refreshes every 30 seconds. Every protected API call still needs live server authorization. Sign-out persists a revocation-only marker before contacting the service, and a restart retries pending revocation. A new installation clears any surviving Keychain credential. Device-key binding and vault authorization are separate future integrations.

Screens use the pinned PanelUI package, Uniwind and Tailwind. PanelUI CLI 0.8.1 was used to inspect the component registry. No registry fetch or CLI is needed at app runtime. See [PanelUI installation](https://panelui.dev/docs/installation), the [CLI reference](https://panelui.dev/docs/cli) and [component skills](https://panelui.dev/docs/skills).
