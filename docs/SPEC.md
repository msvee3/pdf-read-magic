# pdf-read-magic
# PROJECT: ReadEase – Smart Offline PDF Reader with AdMob Monetization

Act as a senior React developer, Capacitor mobile developer, UI/UX designer and mobile monetization engineer.

Build a production-ready application called **ReadEase**.

The application must convert uploaded PDF documents into clean, accessible, user-friendly reading experiences with text-to-speech, bookmarks, highlights, notes, OCR and offline support.

The same codebase must work as:
1. Responsive web application.
2. Installable PWA.
3. Android application using Capacitor.
4. iOS application using Capacitor.

The Android and iOS applications must support Google AdMob monetization.

---

## 1. NON-NEGOTIABLE REQUIREMENTS

- One shared React codebase.
- No authentication.
- No user registration.
- No backend.
- No cloud database.
- No mandatory AI.
- No automatic document uploads.
- All document data must remain on the user's device.
- Core reading functionality must work offline.
- AdMob integration must be native and platform-aware.
- Never display ads that obstruct reading or audio controls.

## 2. LATEST STABLE TECHNOLOGY STACK

Use the latest compatible stable releases available when development begins.

Do not blindly install outdated versions or use deprecated APIs.

Core:
- React
- TypeScript
- Vite 8 or latest stable compatible release
- Tailwind CSS 4
- Lucide React

Mobile:
- Capacitor 9
- @capacitor/core
- @capacitor/cli
- @capacitor/android
- @capacitor/ios

PDF:
- pdfjs-dist 6.x or latest stable
- PDF.js worker configuration
- PDF.js text extraction and rendering

OCR:
- Tesseract.js 7.x or latest stable compatible release.
- Local WebAssembly OCR processing.

Storage:
- Dexie.js 4.x for IndexedDB.
- Capacitor Filesystem for native files.
- SQLite through a suitable maintained Capacitor plugin if structured native persistence is required.

Audio:
- Web Speech API for browsers.
- Native TTS through a maintained Capacitor-compatible plugin.

PWA:
- Service worker.
- Web app manifest.
- Appropriate offline caching.

Monetization:
- @capacitor-community/admob 9.x compatible with Capacitor 9.
- Google Mobile Ads SDK.
- Google User Messaging Platform (UMP).

IMPORTANT:
Check package compatibility, peer dependencies, release status and maintenance before installing. Pin tested versions in the lockfile. Do not use beta, alpha or deprecated packages in production without justification.

## 3. APPLICATION UI AND DESIGN

Create a premium, modern and minimal reading experience.

Design references:
- Kindle.
- Apple Books.
- Google Play Books.
- Modern productivity applications.

Design requirements:
- Responsive desktop and mobile layouts.
- Modern typography.
- Consistent spacing.
- Rounded cards.
- Subtle shadows.
- Minimal navigation.
- Light mode.
- Dark mode.
- Sepia reading mode.
- Smooth transitions.
- Accessible colors and controls.

Use reusable components and a consistent design system.

## 4. HOME DASHBOARD

Implement:

- Application logo and name.
- Upload PDF button.
- Recently opened documents.
- Continue reading.
- Document library.
- Search documents.
- Reading progress.
- Reading statistics.
- Bookmarks shortcut.
- Settings shortcut.

Provide a beautiful empty state for first-time users.

## 5. PDF UPLOAD AND PROCESSING

Allow users to:

- Import PDFs from their devices.
- Drag and drop files on desktop.
- Import multiple PDFs.
- Display file processing progress.
- Validate PDF files.
- Handle large documents.
- Preserve original PDFs.

Process documents locally.

Detect whether a PDF contains selectable text or scanned images.

Never silently discard original document content.

## 6. PDF READING EXPERIENCE

Implement two reading modes.

### Original PDF mode

- PDF rendering.
- Page navigation.
- Zoom.
- Search.
- Thumbnails.
- Fullscreen.
- Page indicators.

### Clean reading mode

- Extract PDF text.
- Reorganize content into readable HTML.
- Detect headings and paragraphs.
- Improve spacing and typography.
- Preserve lists.
- Preserve basic formatting.
- Detect chapters and sections.
- Maintain original page references.
- Remove repetitive headers and footers only when confidently detected.

Allow users to switch between both modes.

## 7. TEXT-TO-SPEECH

Build a complete TTS experience.

Features:

- Play and pause.
- Stop.
- Previous paragraph.
- Next paragraph.
- Repeat paragraph.
- Adjustable speed from 0.5x to 2x.
- Voice selection.
- Language selection where supported.
- Current paragraph highlighting.
- Auto-scroll.
- Read selected text.
- Resume playback.
- Floating audio player.
- Full audio player.

Implement separate web and native TTS adapters.

For Android and iOS:
- Integrate native speech engines.
- Support background playback where technically supported.
- Handle interruptions.
- Handle audio focus.
- Provide lock-screen controls if supported by the selected native audio implementation.

Do not claim background audio support solely through browser SpeechSynthesis.

## 8. OCR

Use Tesseract.js for local OCR.

Requirements:
- Detect scanned PDFs.
- Convert PDF pages into images using PDF.js.
- Recognize text locally.
- Show progress.
- Support English initially.
- Allow additional languages.
- Cache OCR output locally.
- Allow cancellation.
- Never upload documents to external OCR services.

## 9. LOCAL STORAGE

Use Dexie.js and IndexedDB for the web application.

Use Capacitor-compatible local file storage and database persistence on mobile.

Store:
- Original documents.
- Extracted text.
- OCR output.
- Reading progress.
- Bookmarks.
- Notes.
- Highlights.
- User preferences.
- TTS preferences.

Requirements:
- Handle storage quota errors.
- Avoid localStorage for large files.
- Support local backup and restore.
- Support deleting documents and associated data.
- Keep data local.
- Do not introduce cloud synchronization.

## 10. BOOKMARKS AND PRODUCTIVITY

Implement:

- Page bookmarks.
- Paragraph bookmarks.
- Text highlighting.
- Personal notes.
- Reading history.
- Reading goals.
- Reading statistics.
- Search within documents.
- Chapter navigation.
- Continue reading.
- Export notes.
- Export highlighted text.

## 11. GOOGLE ADMOB MONETIZATION

Integrate Google AdMob using:

@capacitor-community/admob

Use the version compatible with Capacitor 9.

AdMob is intended for Android and iOS native applications.

Do not attempt to load the native AdMob SDK in the normal web browser.

### A. Banner advertisements

Display banner advertisements in appropriate areas:

- Home dashboard.
- Document library.
- Bookmarks screen.
- Non-reading utility screens.

Rules:
- Do not display banners over PDF content.
- Do not cover navigation or important controls.
- Do not place ads beside TTS playback controls.
- Account for the native banner's occupied screen area.
- Respect safe areas and responsive layouts.
- Allow the layout to adjust when banners appear or disappear.

### B. Interstitial advertisements

Use full-screen advertisements only at appropriate natural breaks.

Possible placements:
- After completing a document.
- After returning to the library.
- Between separate reading sessions.

Rules:
- Never show ads immediately after PDF upload.
- Never interrupt active reading.
- Never interrupt TTS playback.
- Never show an ad on every page change.
- Apply frequency caps.
- Respect app lifecycle events.
- Preload advertisements.
- Handle failed ad requests gracefully.

### C. Rewarded advertisements

Optionally implement rewarded ads.

Examples:
- Let users voluntarily watch an ad to unlock a temporary premium voice feature.
- Offer optional additional customization.
- Unlock a temporary bonus feature.

Rules:
- Rewards must be clearly explained.
- Never make basic PDF reading dependent on ads.
- Never force users to watch rewarded advertisements.
- Grant rewards only after the SDK confirms successful completion.

### D. AdMob consent and privacy

Integrate Google's User Messaging Platform (UMP).

Implement:
- Consent information update on every app launch.
- Display consent forms when required.
- Initialize AdMob only when consent permits ad requests.
- Provide privacy options where required.
- Respect regional privacy requirements.
- Implement iOS App Tracking Transparency where applicable.
- Avoid requesting unnecessary permissions.
- Never transmit PDF contents, notes or reading history to advertising services.

Follow current Google AdMob, Google Play and Apple App Store policies.

### E. Development and testing

During development:

- Use Google's official test ad unit IDs.
- Configure test devices.
- Never click live advertisements during testing.
- Keep test and production ad IDs separate.
- Use environment-specific configuration.
- Do not hardcode real ad unit IDs in source code.

Create placeholders for:
- AdMob Android App ID.
- AdMob iOS App ID.
- Android banner ID.
- Android interstitial ID.
- Android rewarded ID.
- iOS banner ID.
- iOS interstitial ID.
- iOS rewarded ID.

Provide instructions for replacing placeholders with actual AdMob IDs.

### F. Web monetization

Do not show native AdMob advertisements on the web version.

Keep the web version ad-free initially.

If web monetization is introduced later, evaluate a separate compliant web advertising solution.

## 12. CAPACITOR INTEGRATION

Build and configure:

- Android.
- iOS.
- Native file picker.
- Filesystem.
- Native sharing.
- Native TTS.
- AdMob.
- Consent management.
- Back button handling.
- Status bar.
- Splash screen.
- Safe areas.
- App icons.
- Offline functionality.

Use platform detection and service adapters.

Maintain the same application logic across platforms.

## 13. PWA AND OFFLINE FUNCTIONALITY

Implement:
- Installable PWA.
- Service worker.
- Offline application shell.
- Local asset caching.
- Appropriate cache invalidation.
- Persistent local document storage.

Do not indiscriminately cache private document content in service worker caches.

The core application must remain usable without internet access after installation.

AdMob advertisements may naturally require internet access.

## 14. SECURITY AND PRIVACY

- No authentication.
- No backend.
- No external document processing.
- No automatic cloud uploads.
- No analytics that transmit document contents.
- No unnecessary permissions.
- Safe handling of imported PDFs.
- Sanitize extracted content before rendering.
- Validate imported files.
- Protect against unsafe HTML and script injection.

## 15. PROJECT STRUCTURE

Use a modular architecture.

Suggested structure:

src/
  components/
  pages/
  features/
    dashboard/
    pdf-upload/
    pdf-reader/
    clean-reader/
    tts/
    bookmarks/
    notes/
    highlights/
    ocr/
    settings/
    monetization/
  services/
    pdf/
    storage/
    audio/
    ocr/
    ads/
    platform/
  hooks/
  utils/
  types/
  styles/

android/
ios/
public/

## 16. DEVELOPMENT PHASES

Implement incrementally.

Phase 1: Project setup and design system.

Phase 2: Dashboard and document import.

Phase 3: PDF rendering and text extraction.

Phase 4: Clean reading mode.

Phase 5: Text-to-Speech.

Phase 6: IndexedDB and local persistence.

Phase 7: Notes, bookmarks and highlights.

Phase 8: OCR.

Phase 9: PWA and offline functionality.

Phase 10: Capacitor Android and iOS integration.

Phase 11: AdMob and UMP integration.

Phase 12: Testing and optimization.

Do not implement monetization before the basic reading experience works.

## 17. QUALITY ASSURANCE

Test:

- Small PDFs.
- Large PDFs.
- Scanned PDFs.
- Multi-page documents.
- Corrupted PDFs.
- Password-protected PDFs.
- Offline operation.
- Document persistence.
- TTS functionality.
- Audio interruptions.
- Reading progress restoration.
- Ad loading failures.
- Consent handling.
- Android navigation.
- Different screen sizes.

Ensure advertisements never obstruct essential application functionality.

## 18. FINAL DELIVERABLES

Deliver:

1. Complete source code.
2. Responsive web application.
3. Installable PWA.
4. Capacitor Android project.
5. Capacitor iOS project.
6. Working PDF reader.
7. Clean reading mode.
8. Working TTS.
9. Local OCR.
10. Local document database.
11. Bookmarks and notes.
12. AdMob integration.
13. UMP consent implementation.
14. Test ad configuration.
15. Production ad configuration instructions.
16. README documentation.
17. Android APK/AAB build instructions.
18. iOS build instructions.

IMPORTANT:

Do not create a static mockup.

Implement real functionality.

Do not add a backend, authentication, cloud storage or mandatory AI.

Do not use outdated packages or deprecated APIs.

Use the latest compatible stable versions and verify compatibility before installation.

Build and test each development phase before moving forward.

Begin with Phase 1 and continue incrementally until the complete application is functional.
