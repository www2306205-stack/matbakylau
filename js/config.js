/**
 * МатБақылау — Конфигурация файлы
 *
 * Барлық оқушылар нақты уақытта мұғалімнің Firebase базасына автоматты
 * қосылуы үшін төмендегі MATBAK_FIREBASE_CONFIG өрістерін толтырып,
 * GitHub репозиторийге сақтаңыз (commit / push).
 *
 * Бос қалса — сайт «Жергілікті режимде» (LocalStorage + IndexedDB) жұмыс істейді.
 */
window.MATBAK_CONFIG = {
  appName: 'МатБақылау',
  // Әдепкі мұғалім PIN коды (бірінші кірген соң «Баптаулар» бөлімінде өзгертіңіз)
  defaultTeacherPin: '1234',
  // Firebase конфигурациясын осында қойыңыз немесе Мұғалім панелі -> Баптаулар арқылы енгізіңіз
  firebase: null,
  /* Мысал:
  firebase: {
    apiKey: "AIzaSy...",
    authDomain: "your-project.firebaseapp.com",
    projectId: "your-project",
    storageBucket: "your-project.firebasestorage.app",
    messagingSenderId: "1234567890",
    appId: "1:1234567890:web:abcdef..."
  }
  */
  // Ескерту: Firebase Storage қосылмаса, скриншоттар қысылып Firestore ішіндегі
  // жеке ішкі коллекцияда (sessions/{id}/screenshots) сақталады.
  useFirestoreForScreenshots: true,
  maxScreenshotWidth: 1024,
  screenshotQuality: 0.62,
};
