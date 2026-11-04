# 📱 Mobile App Roadmap: iOS & Android Deployment Guide

This guide details how to package the **RUNS React frontend** into native applications for the **Apple App Store (iOS)** and **Google Play Store (Android)**.

The frontend has been specifically designed with **decoupled platform services** (`geolocation.ts`, `haptics.ts`, `wakeLock.ts`, `audio.ts`, `api.ts`, `ws.ts`) so it can compile natively with minimal configuration.

---

## 🚀 Strategy 1: Capacitor Native Wrapper (Recommended)

**Capacitor** is the official cross-platform native runtime from Ionic. It takes the built React web application (`frontend/dist`) and embeds it within a high-performance native WKWebView (iOS) and Android WebView (Android), providing direct access to native mobile hardware APIs through official plugins.

### Step 1: Install Capacitor CLI & Core

Inside the `frontend/` directory:

```bash
cd frontend
npm install @capacitor/core
npm install -D @capacitor/cli
npx cap init "RUNS Manhunt" "com.runs.manhunt" --web-dir dist
```

### Step 2: Install Native Hardware Plugins

Install the native Capacitor plugins for GPS, tactile haptics, and status bar:

```bash
npm install @capacitor/geolocation
npm install @capacitor/haptics
npm install @capacitor/status-bar
npm install @capacitor/screen-orientation
```

### Step 3: Connect Hardware Services

The React code in `frontend/src/services/geolocation.ts` is already structured with an interface (`GeolocationProvider`). You can replace `BrowserGeolocationProvider` with `CapacitorGeolocationProvider` in 10 lines of code:

```typescript
import { Geolocation } from '@capacitor/geolocation';

class CapacitorGeolocationProvider implements GeolocationProvider {
  async getCurrentPosition(options?: PositionOptions): Promise<GeoPoint> {
    const pos = await Geolocation.getCurrentPosition(options);
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      heading: pos.coords.heading ?? 0,
      speed: pos.coords.speed ?? 0,
      timestamp: pos.timestamp
    };
  }

  watchPosition(onSuccess: (pos: GeoPoint) => void, onError?: (err: any) => void): number {
    let watchIdStr = '';
    Geolocation.watchPosition({ enableHighAccuracy: true }, (position, err) => {
      if (position) onSuccess(this.mapPosition(position));
      if (err && onError) onError(err);
    }).then(id => { watchIdStr = id; });
    return 1;
  }

  clearWatch(): void {
    Geolocation.clearWatch({ id: '' });
  }
}
```

Similarly, `frontend/src/services/haptics.ts` can invoke `Haptics.impact({ style: ImpactStyle.Heavy })` from `@capacitor/haptics`.

---

## 🍏 Building for iOS (Apple App Store)

### 1. Add iOS Platform
```bash
npm run build
npx cap add ios
npx cap open ios
```
This opens the Xcode workspace (`frontend/ios/App/App.xcworkspace`).

### 2. Configure iOS Permissions (`Info.plist`)
In Xcode, navigate to `App -> Info.plist` and add the following keys for GPS location access:

```xml
<key>NSLocationWhenInUseUsageDescription</key>
<string>RUNS requires access to your GPS location to track distances and detect catches during manhunt operations.</string>

<key>NSLocationAlwaysAndWhenInUseUsageDescription</key>
<string>RUNS needs background GPS access to alert you when hunters or runners are nearby during active matches.</string>

<key>UIBackgroundModes</key>
<array>
  <string>location</string>
</array>
```

### 3. Run and Deploy
- Select your target device (iPhone or Simulator) in Xcode.
- Tap **Run (⌘R)** to compile and launch.
- For App Store distribution: Select **Product -> Archive** and submit via TestFlight or App Store Connect.

---

## 🤖 Building for Android (Google Play Store)

### 1. Add Android Platform
```bash
npm run build
npx cap add android
npx cap open android
```
This opens the project in Android Studio (`frontend/android`).

### 2. Configure Android Permissions (`AndroidManifest.xml`)
In `android/app/src/main/AndroidManifest.xml`, ensure location and vibration permissions are present:

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- Precision GPS tracking -->
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-feature android:name="android.hardware.location.gps" />

    <!-- Tactile haptic vibration -->
    <uses-permission android:name="android.permission.VIBRATE" />

    <!-- Network communication with FastAPI backend -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
</manifest>
```

### 3. Build Signed APK / AAB
- In Android Studio, select **Build -> Generate Signed Bundle / APK**.
- Select **Android App Bundle (AAB)** for Google Play Store upload.

---

## ⚛️ Strategy 2: React Native / Expo Porting

If you choose a full native UI rendering tree (using native iOS `UIKit` and Android `View` rather than WebView), the business logic and state management are **100% reusable**:

| Layer | React Web (Current) | React Native (Expo) |
|---|---|---|
| **Networking** | `frontend/src/services/api.ts` (Fetch) | Directly reused without changes |
| **Realtime** | `frontend/src/services/ws.ts` (WebSocket) | Directly reused without changes |
| **Auth State** | `frontend/src/hooks/useAuth.ts` | Replace `localStorage` with `AsyncStorage` |
| **Room State** | `frontend/src/hooks/useGameRoom.ts` | Directly reused without changes |
| **GPS Burst Engine** | `frontend/src/hooks/useGpsBurst.ts` | Replace with `expo-location` |
| **UI Components** | `<div>`, `<button>`, `<svg>` | `<View>`, `<TouchableOpacity>`, `react-native-svg` |
| **Sound Engine** | Web Audio API | `expo-av` |

The FastAPI backend requires **zero changes** regardless of whether the mobile app connects via React Web, Capacitor, or React Native.
