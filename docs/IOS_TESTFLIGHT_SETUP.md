# Hearth iOS TestFlight Setup Guide (Windows, Zero-Mac)

This guide walks you step-by-step through setting up Apple Developer, Firebase, App Store Connect, and GitHub Actions so you can build and ship Hearth to your family's iPhones via **TestFlight**—using only a Windows PC and GitHub's cloud Macs.

> **Important:** Keep all downloaded keys, certificates, and plist files in a private folder **outside** this Git repository (for example, `C:\Users\<YourName>\hearth-ios-certs`). Never commit them to Git.

---

## Before You Start

You need:
1. An active **Apple Developer Program** membership ($99/year) at [developer.apple.com](https://developer.apple.com).
2. **Git for Windows** (which includes **Git Bash** and `openssl`) and **PowerShell** (built into Windows).
3. Access to the Hearth Firebase project (`hearth-e2913`) and this GitHub repository's **Settings → Secrets**.

Create a working folder on your PC for the files you'll generate and download:

```powershell
mkdir "$HOME\hearth-ios-certs"
cd "$HOME\hearth-ios-certs"
```

---

## Step 1: Apple Developer Portal

Sign in at [developer.apple.com/account](https://developer.apple.com/account).

> **Find your Team ID now:** Look in the top-right corner or open **Membership details**. Copy your 10-character **Team ID** (e.g., `AB12CD34EF`)—you'll need it in Firebase.

### 1A. Register the App ID (`com.hilltophearth.app`)

1. Go to **Certificates, Identifiers & Profiles** → **Identifiers**.
2. Click the **`+`** button next to **Identifiers**.
3. Select **App IDs** → click **Continue**.
4. Select **App** → click **Continue**.
5. Fill in:
   - **Description:** `Hearth iOS`
   - **Bundle ID:** choose **Explicit** and enter `com.hilltophearth.app`
6. Scroll down to **Capabilities** and check **Push Notifications**.
7. Click **Continue** → **Register**.

### 1B. Create an Apple Distribution Certificate (No Mac Required)

Normally Apple asks you to create a Certificate Signing Request (CSR) in macOS Keychain Access. On Windows, you can generate the exact same CSR with OpenSSL in **Git Bash**.

1. Open **Git Bash** and go to your certs folder:
   ```bash
   cd ~/hearth-ios-certs
   ```
2. Generate your private key and CSR (replace `you@example.com` and `Your Name` with your Apple ID email and name):
   ```bash
   openssl genrsa -out ios_distribution.key 2048
   openssl req -new -key ios_distribution.key -out CertificateSigningRequest.certSigningRequest \
     -subj "/emailAddress=you@example.com/CN=Your Name/C=US"
   ```
3. In Apple Developer Portal, go to **Certificates, Identifiers & Profiles** → **Certificates** → click **`+`**.
4. Select **Apple Distribution** (under Software — **not** Apple Development) → click **Continue**.
5. Click **Choose File**, select `CertificateSigningRequest.certSigningRequest`, and click **Continue**.
6. Click **Download** to save `distribution.cer` into `~/hearth-ios-certs`.
7. Back in **Git Bash**, convert `distribution.cer` + `ios_distribution.key` into a password-protected `.p12` file:
   ```bash
   cd ~/hearth-ios-certs
   openssl x509 -in distribution.cer -inform DER -out distribution.pem -outform PEM
   openssl pkcs12 -export -legacy \
     -inkey ios_distribution.key \
     -in distribution.pem \
     -out distribution.p12
   ```
   - When prompted for an **Export Password**, type a strong password (and save it—this becomes your `APPLE_DISTRIBUTION_CERT_PASSWORD` GitHub secret).
   - *Note:* The `-legacy` flag is required on OpenSSL 3.x (included with modern Git Bash) so macOS `security import` can read the `.p12`. If your OpenSSL is version 1.x and says `-legacy` is unknown, re-run the same command without `-legacy`.

### 1C. Create an App Store Distribution Provisioning Profile

1. In Apple Developer Portal, go to **Certificates, Identifiers & Profiles** → **Profiles** → click **`+`**.
2. Under **Distribution**, select **App Store Connect** → click **Continue**.
3. For **App ID**, choose **`com.hilltophearth.app` (Hearth iOS)** → click **Continue**.
4. Select the **Apple Distribution** certificate you just created in Step 1B → click **Continue**.
5. Enter **Provisioning Profile Name:** `Hearth App Store` → click **Generate**.
6. Click **Download** and save the `.mobileprovision` file into `~/hearth-ios-certs` (e.g., `Hearth_App_Store.mobileprovision`).

### 1D. Create an APNs Key (`.p8`) for Firebase Push Notifications

This key lets Firebase send push notifications to Hearth on iOS.

1. In Apple Developer Portal, go to **Certificates, Identifiers & Profiles** → **Keys** → click **`+`**.
2. Enter **Key Name:** `Hearth APNs Key`.
3. Check **Apple Push Notifications service (APNs)**.
4. Click **Continue** → **Register**.
5. **Copy the Key ID** shown on the confirmation page (10 characters, e.g., `9X8Y7Z6W5V`).
6. Click **Download** to save `AuthKey_<APNS_KEY_ID>.p8` into `~/hearth-ios-certs`.
   > **Warning:** Apple only lets you download a `.p8` key **once**. Do not lose it!

### 1E. Create an App Store Connect API Key (`.p8`) for GitHub Actions

This key lets GitHub Actions upload `.ipa` builds to TestFlight automatically with no 2FA prompts.

1. Sign in at [appstoreconnect.apple.com](https://appstoreconnect.apple.com).
2. Click **Users and Access** → **Integrations** tab → **App Store Connect API** (under **Team Keys**).
   *(If this is your first time, click **Request Access** and confirm.)*
3. Click **`+` (Generate API Key)**.
4. Fill in:
   - **Name:** `GitHub Actions TestFlight`
   - **Access:** **App Manager**
5. Click **Generate**.
6. Copy these two values from the page:
   - **Issuer ID** (at the top of the table, looks like a UUID `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`) → becomes `APP_STORE_CONNECT_ISSUER_ID`
   - **Key ID** (in the row for your new key, 10 characters) → becomes `APP_STORE_CONNECT_KEY_ID`
7. Click **Download** next to your new key to save `AuthKey_<ASC_KEY_ID>.p8` into `~/hearth-ios-certs`.
   > **Warning:** Like the APNs key, this `.p8` file can only be downloaded **once**. Keep it separate from your APNs key from Step 1D!

---

## Step 2: Firebase Console (`hearth-e2913`)

1. Open [console.firebase.google.com](https://console.firebase.google.com) and select the **`hearth-e2913`** project.
2. Click the gear icon (**Project settings**) → **General** tab.
3. Under **Your apps**, click **Add app** → choose the **iOS** icon.
4. Fill in:
   - **Apple bundle ID:** `com.hilltophearth.app`
   - **App nickname:** `Hearth iOS`
   - **App Store ID:** *(leave blank for now)*
5. Click **Register app**.
6. Click **Download GoogleService-Info.plist** and save it into `~/hearth-ios-certs\GoogleService-Info.plist`.
7. Click **Next** through the remaining setup steps (Hearth's code already includes the Firebase iOS SDK and `AppDelegate.swift` wiring) → click **Continue to console**.
8. Still in **Project settings**, open the **Cloud Messaging** tab.
9. Scroll to **Apple app configuration** → select **Hearth iOS (`com.hilltophearth.app`)**.
10. Under **APNs Authentication Key**, click **Upload**:
    - **APNs auth key file:** select the **APNs `.p8` file** from **Step 1D** (*not* the App Store Connect key from 1E).
    - **Key ID:** the 10-character APNs Key ID from **Step 1D**.
    - **Team ID:** your 10-character Apple Team ID.
11. Click **Upload**.

---

## Step 3: App Store Connect (App Record & Family TestFlight)

### 3A. Create the Hearth App Record

1. Open [appstoreconnect.apple.com](https://appstoreconnect.apple.com) → **Apps**.
2. Click **`+`** → **New App**.
3. Fill in:
   - **Platforms:** check **iOS**
   - **Name:** `Hearth` *(App Store Connect requires globally unique store names—if `Hearth` is taken, use something like `Hilltop Hearth`. The icon label on iPhones will still say `Hearth`.)*
   - **Primary Language:** `English (U.S.)`
   - **Bundle ID:** select `com.hilltophearth.app`
   - **SKU:** `com.hilltophearth.app`
   - **User Access:** **Full Access**
4. Click **Create**.

### 3B. Add Your Family to TestFlight Internal Testing

Internal Testing delivers builds to up to 100 testers almost immediately after upload—no Apple Beta App Review required.

1. In App Store Connect, go to **Users and Access** → **People** → click **`+`**.
2. Enter each family member's name and **Apple ID email address**, assign the **App Manager** or **Developer** role (or **Marketing** if you want minimal portal permissions—any App Store Connect user can be an Internal Tester), and select **Hearth** under Apps → click **Invite**.
3. Have each family member accept the App Store Connect email invite.
4. Go back to **Apps** → **Hearth** → **TestFlight** tab.
5. Under **Internal Testing**, click **`+`** to create a group (e.g., `Family`), enable **Automatic Distribution**, and add your family members to the group.

*(Optional: If you'd rather not add someone to Users and Access, use **External Testing** instead—you can invite any email address, and only the first build of each new version number goes through a quick Apple Beta Review.)*

---

## Step 4: Add GitHub Repository Secrets

In GitHub, open your Hearth repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.

Add all **7** secrets below. For the 4 file secrets, run the PowerShell command to base64-encode the file straight to your clipboard, then paste into GitHub (`Ctrl+V`).

| Secret Name | Source | How to get the value (PowerShell on Windows) |
| --- | --- | --- |
| `IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64` | Step 2 (`GoogleService-Info.plist`) | `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\hearth-ios-certs\GoogleService-Info.plist")) \| Set-Clipboard` |
| `APPLE_DISTRIBUTION_CERT_P12_BASE64` | Step 1B (`distribution.p12`) | `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\hearth-ios-certs\distribution.p12")) \| Set-Clipboard` |
| `APPLE_DISTRIBUTION_CERT_PASSWORD` | Step 1B | Paste the exact export password you chose when creating `distribution.p12` (plain text, **not** base64). |
| `APPLE_PROVISIONING_PROFILE_BASE64` | Step 1C (`.mobileprovision`) | `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\hearth-ios-certs\Hearth_App_Store.mobileprovision")) \| Set-Clipboard` |
| `APP_STORE_CONNECT_API_KEY_P8_BASE64` | Step 1E (`AuthKey_<ASC_KEY_ID>.p8`) | `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\hearth-ios-certs\AuthKey_<ASC_KEY_ID>.p8")) \| Set-Clipboard` |
| `APP_STORE_CONNECT_KEY_ID` | Step 1E | Paste the 10-character App Store Connect Key ID (plain text, e.g., `2X9R4HXF34`). |
| `APP_STORE_CONNECT_ISSUER_ID` | Step 1E | Paste the App Store Connect Issuer ID UUID (plain text, e.g., `69a6de7e-...`). |

> **Double-check:** Make sure `APP_STORE_CONNECT_API_KEY_P8_BASE64` is the **App Store Connect API key** from Step 1E, **not** the APNs key from Step 1D!

---

## Step 5: Trigger Your First TestFlight Build & Install on iPhone

### Trigger the Cloud Build

1. Open your Hearth repository on GitHub and click the **Actions** tab.
2. In the left sidebar, click **Build & Upload iOS to TestFlight**.
3. Click **Run workflow** (top right of the workflow list).
4. Leave `build_number` blank to use GitHub's automatic incrementing run number (or enter a specific integer like `1`).
5. Click the green **Run workflow** button.
6. Wait ~10–15 minutes for the workflow to build the web app, sync Capacitor iOS, resolve Firebase dependencies, sign the `.ipa`, and upload `Hearth.ipa` to TestFlight.

### Install Hearth via TestFlight on iPhone

1. Wait ~5–15 minutes after the GitHub Action finishes for Apple to finish processing the build (you'll get an email when it's ready, or check **App Store Connect → Apps → Hearth → TestFlight**).
2. On each family member's iPhone, install Apple's free **TestFlight** app from the App Store.
3. Open the TestFlight invitation email on the iPhone (or open the **TestFlight** app directly) and tap **Install** next to **Hearth**.
4. Open Hearth and allow **Notifications** (and Calendar / Photos when prompted).

> **Note:** TestFlight builds expire after **90 days**. Whenever you want to ship a native update or refresh the 90-day timer, just click **Run workflow** in GitHub Actions again!

---

## Troubleshooting

- **`MAC verification failed` during certificate import:** Re-export `distribution.p12` using `openssl pkcs12 -export -legacy ...` (Step 1B) and update `APPLE_DISTRIBUTION_CERT_P12_BASE64`. Also verify `APPLE_DISTRIBUTION_CERT_PASSWORD` has no extra spaces.
- **`Provisioning profile is missing the Push Notifications entitlement`:** Go back to Apple Developer Portal → **Identifiers** → `com.hilltophearth.app`, enable **Push Notifications**, then edit/regenerate the `Hearth App Store` provisioning profile, re-download it, and update `APPLE_PROVISIONING_PROFILE_BASE64`.
- **`Bundle version must be higher than previously uploaded version`:** Each TestFlight upload for the same marketing version needs a higher `build_number`. Leave `build_number` blank (uses GitHub's auto-incrementing `run_number`) or pass a higher integer when clicking **Run workflow**.
- **`GoogleService-Info.plist BUNDLE_ID does not match`:** Make sure you downloaded the plist for the **iOS** app with Bundle ID `com.hilltophearth.app` in Firebase Console (`hearth-e2913`), not the Android `google-services.json`.
- **No push notifications arriving on iPhone:** Confirm you uploaded the **APNs `.p8` key** (Step 1D) with the right **APNs Key ID** and **Team ID** under Firebase Console → Project Settings → Cloud Messaging → Apple app configuration.
