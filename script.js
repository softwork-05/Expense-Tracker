// ==========================================================================
// Firebase Configuration & Initialization
// ==========================================================================
const firebaseConfig = {
  apiKey: "AIzaSyDuhAqfVJ_as3q5LV1IjibRMRCMRweNhRM",
  authDomain: "income-tracker-4c2a5.firebaseapp.com",
  projectId: "income-tracker-4c2a5",
  storageBucket: "income-tracker-4c2a5.firebasestorage.app",
  messagingSenderId: "805849206198",
  appId: "1:805849206198:web:9138ef3c65a5feb1978517",
  measurementId: "G-X8CYHZPPZY"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

// Safe Session Helpers (Guaranteed never to crash on file:// or WebView)
function getSessionFlag(k) {
  try { return sessionStorage.getItem(k); } catch (e) { return null; }
}
function setSessionFlag(k, v) {
  try { sessionStorage.setItem(k, v); } catch (e) { }
}
function removeSessionFlag(k) {
  try { sessionStorage.removeItem(k); } catch (e) { }
}

let isInitialCheckDone = false;
let currentUser = null;
let currentTransactions = []; // Cached transactions for client-side search & filtering
let activeRecurringRules = []; // Cached recurring rules
let activeMonthKey = getCurrentMonthKey(); // e.g. "2026-10" or "ALL"
let currentSortDirection = 'desc'; // 'desc' = Newest date & time first, 'asc' = Oldest first
let unsubscribeTransactions = null;
let unsubscribeRecurringRules = null;
let unsubscribeOfficialFuelListener = null;

function detachFirestoreListeners() {
  if (typeof unsubscribeTransactions === 'function') {
    unsubscribeTransactions();
    unsubscribeTransactions = null;
  }
  if (typeof unsubscribeRecurringRules === 'function') {
    unsubscribeRecurringRules();
    unsubscribeRecurringRules = null;
  }
  if (typeof unsubscribeOfficialFuelListener === 'function') {
    unsubscribeOfficialFuelListener();
    unsubscribeOfficialFuelListener = null;
  }
}

// ==========================================================================
// Admin & Platform Restrictions:
// 1. Admin Panel is strictly and exclusively visible on PC desktop website view
// 2. Quick PIN option is strictly and exclusively for iPhone Safari browser
// ==========================================================================
const ADMIN_EMAILS = ['hyjano040@gmail.com'];

function isIPhoneSafari() {
  const ua = window.navigator.userAgent || '';
  const isIPhone = /iPhone|iPod/i.test(ua);
  const isNotOtherBrowser = !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|Focus/i.test(ua);
  const isSafari = /Safari/i.test(ua) && /Version\//i.test(ua);
  return isIPhone && isSafari && isNotOtherBrowser;
}

function isPCDesktopView() {
  const ua = window.navigator.userAgent || '';
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
  const isDesktopWidth = window.innerWidth >= 1024;
  return isDesktopWidth && !isMobileUA;
}

function updateAdminButtonVisibility() {
  const adminBtn = document.getElementById('adminPanelBtn');
  if (!adminBtn) return;
  const isAuthedAdmin = currentUser && currentUser.email && ADMIN_EMAILS.includes(currentUser.email.toLowerCase().trim());
  if (isAuthedAdmin && isPCDesktopView()) {
    adminBtn.style.display = 'inline-flex';
  } else {
    adminBtn.style.display = 'none';
  }
}

window.addEventListener('resize', () => {
  updateAdminButtonVisibility();
});

// ==========================================================================
// Theme Management (Dark / Light)
// ==========================================================================
function initTheme() {
  const savedTheme = localStorage.getItem('smartflow_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const newTheme = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', newTheme);
  localStorage.setItem('smartflow_theme', newTheme);
  updateThemeIcon(newTheme);
  showToast(`Switched to ${newTheme} mode`, 'info');
}

function updateThemeIcon(theme) {
  const icon = document.getElementById('themeIcon');
  if (icon) {
    icon.className = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
  }
}

// Run theme setup immediately
initTheme();

// ==========================================================================
// Modern Toast Notification System
// ==========================================================================
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  let iconClass = 'fa-circle-info';
  if (type === 'success') iconClass = 'fa-circle-check';
  if (type === 'error') iconClass = 'fa-circle-exclamation';

  toast.innerHTML = `
    <i class="fa-solid ${iconClass}"></i>
    <span>${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(15px)';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// ==========================================================================
// Multi-Language Support (English / Roman Urdu)
// ==========================================================================
let currentLang = localStorage.getItem('smartflow_lang') || 'en';

const I18N = {
  en: {
    langBtn: "English",
    // Auth Tab & Header
    loginTab: "Login",
    signupTab: "Create Account",
    welcomeTitle: "Welcome Back",
    createTitle: "Create an Account",
    authSubtitleLogin: "Login with email & password",
    authSubtitleSignup: "Fast signup with email verification",
    nameLabel: "Full Name",
    namePlaceholder: "Enter your full name",
    emailLabel: "Email Address",
    emailPlaceholder: "name@example.com",
    passwordLabel: "Password",
    passwordPlaceholder: "Minimum 6 characters",
    confirmPassLabel: "Confirm Password",
    confirmPassPlaceholder: "Re-enter your password",
    loginBtn: "Log In",
    signupBtn: "Create Account",
    forgotPass: "Forgot / Reset Password?",
    authPromptLogin: `Don't have an account? <a href="javascript:void(0)" onclick="switchAuthTab('signup')">Sign up</a>`,
    authPromptSignup: `Already have an account? <a href="javascript:void(0)" onclick="switchAuthTab('login')">Log in</a>`,
    googleDivider: "OR CONTINUE WITH",
    googleBtn: "Continue with Google",
    googleBtnSignup: "Sign up with Google",
    quickPinDivider: "OR IPHONE FAST PIN ACCESS",
    quickPinTitle: "Quick PIN Auto-Fill & Login",
    quickPinSub: "Fast 1-Tap Access for iPhone Safari",
    biometricDivider: "OR BIOMETRIC",
    biometricBtn: "Log In with Fingerprint",

    // Top Header & Meta
    headerSubtitle: "Real-time Cloud Sync",
    quickPinNav: "Quick PIN",
    adminPanelNav: "Admin Panel",
    logoutBtn: "Logout",
    badgeVerified: "Verified",
    badgeUnverified: "Unverified",

    // Email Verify Banner
    emailVerifyNotice: "Your email is not verified yet. Please verify to secure your account.",
    resendVerifyBtn: "Resend Verification",

    // Month Selector
    thisMonthPill: "This Month",
    allTimePill: "All Time",

    // Summary Cards
    totalIncomeTitle: "Total Income",
    incomeHint: "Inflow",
    totalExpenseTitle: "Total Expense",
    expenseHint: "Outflow",
    netBalanceTitle: "Net Balance",
    balanceAvailable: "Available",
    balanceDeficit: "Deficit",
    cashflowRatioTitle: "Cashflow Inflow vs Outflow Ratio",
    cashflowInflowRetained: "Inflow Retained:",
    cashflowSpent: "Spent:",

    // Smart Savings Advisor
    advisorTitle: "Smart Savings Advisor",
    advisorSubtitleDefault: "Personalized month-end budget & savings guidance",
    btnAdvisorAdvice: "Savings Advice",
    btnAdvisorHide: "Hide Advice",
    qmSavingsRate: "Savings Rate",
    qmSavingsHint: "Target: 20%+",
    qmBurnRate: "Expense Burn Rate",
    qmBurnHint: "of Income spent",
    qmDailyCap: "Suggested Daily Cap",
    qmDailyCapHint: "to maintain savings",
    qmFinancialHealth: "Financial Health",
    qmEvaluating: "Evaluating",

    // Daily Cap Guide
    dailyCapGuideTitle: "Daily Cap & Expense Pace Guide",
    dailyCapGuideDesc: "Track your daily expenses against your target spending cap, and see actionable steps to keep your monthly budget balanced.",
    baseDailyCapLabel: "Base Daily Cap",
    baseDailyCapSub: "Daily Target Limit",
    todaySpendingLabel: "Today's Spending",
    todaySpendingSub: "Today's Total Spend",
    dailyCutTargetLabel: "Daily Cut Target",
    dailyCutTargetSub: "Daily Reduction Needed",
    adjustedDailyCapLabel: "Adjusted Daily Cap",
    adjustedDailyCapSub: "For Remaining Days",

    // 50/30/20 Budget Guide
    budgetGuideTitle: "The 50 / 30 / 20 Budget Guide",
    budgetGuideDescPrefix: "Based on your active income (",
    budgetGuideDescSuffix: "), here is how your money should ideally be distributed:",
    budgetNeedsLabel: "🏠 Needs (50% max)",
    budgetNeedsSub: "Essentials, food, rent, utility bills",
    budgetWantsLabel: "🍿 Wants / Lifestyle (30% max)",
    budgetWantsSub: "Dining out, shopping, discretionary",
    budgetSavingsLabel: "💎 Savings & Buffer (20% min)",
    budgetSavingsSub: "Emergency fund & future investments",

    // Actionable Tips
    actionableTipsTitle: "Actionable Steps to Save Money",

    // Add Transaction Form
    addTxTitle: "Add New Transaction",
    txTitleLabel: "Title / Source",
    txTitlePlaceholder: "e.g. Monthly Salary, House Rent, Utilities",
    amountLabel: "Amount (Rs.)",
    amountPlaceholder: "Enter amount (e.g. 5000)",
    categoryLabel: "Category",
    catIncome: "Income",
    catExpense: "Expense",
    catFixed: "Fixed",
    optIncome: "💚 Income (Money IN)",
    optExpense: "💔 Expense (Money OUT - Normal)",
    optPermanent: "🔒 Permanent / Fixed Expense (Auto Monthly)",
    txDateLabel: "Transaction Date",
    todayPill: "Today",
    permanentNotice: "<strong>Automatic Monthly Outflow:</strong> Once saved, this recurring expense will automatically be logged at the start of every new month.",
    recordTxBtn: "Record Transaction",
    fixedRulesBtn: "Fixed Outflow Rules",

    // Recurring Modal
    recurringModalTitle: "Monthly Fixed Expenses",
    recurringModalSub: "Auto-deducted at the start of every month",

    // Transaction History
    historyTitle: "Transaction History",
    searchPlaceholder: "Search by title...",
    filterAll: "All Categories",
    filterIncome: "💚 Income Only",
    filterExpense: "💔 Expense Only",
    filterFixed: "🔒 Fixed Outflow Only",
    exportExcelBtn: "Export Excel",

    // Table Headers
    thDateTime: "Date & Time",
    thTitle: "Title / Description",
    thType: "Type",
    thAmount: "Amount",
    thAction: "Action",

    // Empty State
    emptyStateTitle: "No Transactions Found",
    emptyStateDesc: "Start recording your financial flow using the form above.",

    // Email Verify Modal
    verifyModalTitle: "Email Verification Required",
    verifyModalDesc: "Your account has been created. To access your dashboard, <strong>please verify your email address first</strong>.",
    verifyInstructInbox: "Open your email inbox (and <strong>Spam / Junk folder</strong>), then click the <strong>Verification Link</strong> sent to you.",
    verifyInstructProceed: "After verifying, tap the button below or log in to proceed.",
    verifyProceedBtn: "I've Verified My Email (Log In)",
    verifyResendBtn: "Resend Verification Email",
    verifyBackBtn: "Back to Login Screen",

    // Password Reset Modal
    resetModalTitle: "Reset Your Password",
    resetModalDesc: "Enter your registered email address below. We'll send you an <strong>official password reset link</strong> to reset your password.",
    resetEmailLabel: "Registered Email Address",
    resetEmailPlaceholder: "name@example.com",
    resetSubmitBtn: "Send Password Reset Link",
    resetCancelBtn: "Cancel & Back to Login",

    // Quick PIN Modals
    pinKeypadTitle: "Enter 4-Digit PIN",
    pinKeypadSub: "Auto-fills your login and unlocks SmartFlow",
    pinKeypadCancel: "Cancel",
    pinKeypadChange: "Change / Reset PIN",
    pinSetupTitle: "Setup 4-Digit Quick PIN",
    pinSetupSub: "Instant 1-tap auto-fill for iPhone Safari",
    pinSetupDesc: "Set a secure <strong>4-digit PIN</strong> (e.g. 1234). When using iPhone Safari, you can quickly log in simply by entering this PIN without typing your password each time!",
    pinSetupEmail: "Account Email",
    pinSetupPass: "Account Password",
    pinSetupCode: "Choose 4-Digit PIN",
    pinSaveBtn: "Save Quick PIN",
    pinRemoveBtn: "Remove PIN"
  },
  ur: {
    langBtn: "Roman Urdu",
    // Auth Tab & Header
    loginTab: "Log In",
    signupTab: "Account Banayein",
    welcomeTitle: "Khush Aamdeed",
    createTitle: "Naya Account Banayein",
    authSubtitleLogin: "Email aur password se login karein",
    authSubtitleSignup: "Naya account banayein aur email verify karein",
    nameLabel: "Pura Naam",
    namePlaceholder: "Apna pura naam likhein",
    emailLabel: "Email Address",
    emailPlaceholder: "name@example.com",
    passwordLabel: "Password",
    passwordPlaceholder: "Kam az kam 6 characters",
    confirmPassLabel: "Password Confirm Karein",
    confirmPassPlaceholder: "Password dobara darj karein",
    loginBtn: "Log In",
    signupBtn: "Account Banayein",
    forgotPass: "Password Bhool Gaye? Reset Karein",
    authPromptLogin: `Account nahi hai? <a href="javascript:void(0)" onclick="switchAuthTab('signup')">Sign up karein</a>`,
    authPromptSignup: `Pehle se account hai? <a href="javascript:void(0)" onclick="switchAuthTab('login')">Log in karein</a>`,
    googleDivider: "YA GOOGLE SE LOGIN KAREIN",
    googleBtn: "Google Se Continue Karein",
    googleBtnSignup: "Google Se Sign Up Karein",
    quickPinDivider: "YA IPHONE FAST PIN LOGIN",
    quickPinTitle: "Quick PIN Auto-Fill & Login",
    quickPinSub: "iPhone Safari Ke Liye 1-Tap Access",
    biometricDivider: "YA BIOMETRIC",
    biometricBtn: "Fingerprint Se Log In Karein",

    // Top Header & Meta
    headerSubtitle: "Real-time Cloud Sync",
    quickPinNav: "Quick PIN",
    adminPanelNav: "Admin Panel",
    logoutBtn: "Log Out",
    badgeVerified: "Verified",
    badgeUnverified: "Unverified",

    // Email Verify Banner
    emailVerifyNotice: "Aapka email verify nahi hua. Apne account ki hifazat ke liye verify karein.",
    resendVerifyBtn: "Verification Dobara Bhejein",

    // Month Selector
    thisMonthPill: "Yeh Mahina",
    allTimePill: "Tamam Records",

    // Summary Cards
    totalIncomeTitle: "Kul Aamadni",
    incomeHint: "Aamadni",
    totalExpenseTitle: "Kul Kharcha",
    expenseHint: "Kharcha",
    netBalanceTitle: "Baqaya Balance",
    balanceAvailable: "Dastyab",
    balanceDeficit: "Nuqsan",
    cashflowRatioTitle: "Aamadni Aur Kharcha Ka Ratio",
    cashflowInflowRetained: "Bachat Ratio:",
    cashflowSpent: "Kharcha Ratio:",

    // Smart Savings Advisor
    advisorTitle: "Smart Savings Advisor",
    advisorSubtitleDefault: "Mahine ke budget aur bachat ki guidance",
    btnAdvisorAdvice: "Bachat Mashwara",
    btnAdvisorHide: "Chupayein",
    qmSavingsRate: "Bachat Sharah",
    qmSavingsHint: "Target: 20%+",
    qmBurnRate: "Kharcha Burn Rate",
    qmBurnHint: "Aamadni ka kharch",
    qmDailyCap: "Tajweez Karda Daily Cap",
    qmDailyCapHint: "Bachat barqarar rakhne ke liye",
    qmFinancialHealth: "Maliyati Sehat",
    qmEvaluating: "Check Ho Raha Hai",

    // Daily Cap Guide
    dailyCapGuideTitle: "Daily Cap & Expense Pace Guide (Rozana Kharcha Control)",
    dailyCapGuideDesc: "Rozana kharchon ko daily cap ke mutabiq track karein aur janein ke budget balance aur cap pura karne ke liye kitna kharcha kam karna hoga.",
    baseDailyCapLabel: "Bunyadi Daily Cap",
    baseDailyCapSub: "Rozana Target Limit",
    todaySpendingLabel: "Aaj Ka Kharcha",
    todaySpendingSub: "Aaj Ka Kul Kharcha",
    dailyCutTargetLabel: "Rozana Kami Target",
    dailyCutTargetSub: "Rozana Kami Ki Zaroorat",
    adjustedDailyCapLabel: "Naya Rozana Limit",
    adjustedDailyCapSub: "Baqi Dino Ke Liye",

    // 50/30/20 Budget Guide
    budgetGuideTitle: "50 / 30 / 20 Budget Guide",
    budgetGuideDescPrefix: "Aapki active aamadni (",
    budgetGuideDescSuffix: ") ke mutabiq, aapke paison ki ideal taqseem yeh honi chahiye:",
    budgetNeedsLabel: "🏠 Zarooriyat (50% max)",
    budgetNeedsSub: "Zarooriyat, khana, kiraya, bijli/gas bills",
    budgetWantsLabel: "🍿 Khwahishat / Lifestyle (30% max)",
    budgetWantsSub: "Bahar khana, shopping, shauq",
    budgetSavingsLabel: "💎 Bachat & Emergency Fund (20% min)",
    budgetSavingsSub: "Emergency fund aur future sarmayakari",

    // Actionable Tips
    actionableTipsTitle: "Paisa Bachane Ke Mufeed Mashware",

    // Add Transaction Form
    addTxTitle: "Naya Transaction Add Karein",
    txTitleLabel: "Title / Zariya",
    txTitlePlaceholder: "Jaise Tankhwah, Ghar Ka Kiraya, Bills",
    amountLabel: "Raqam (Rs.)",
    amountPlaceholder: "Raqam darj karein (e.g. 5000)",
    categoryLabel: "Category",
    catIncome: "Aamadni",
    catExpense: "Kharcha",
    catFixed: "Monthly Fixed",
    optIncome: "💚 Aamadni (Paisa Aya)",
    optExpense: "💔 Kharcha (Paisa Gaya)",
    optPermanent: "🔒 Monthly Fixed (Har Mahine Auto Cut)",
    txDateLabel: "Transaction Ki Tareekh",
    todayPill: "Aaj",
    permanentNotice: "<strong>Auto Monthly Outflow:</strong> Save karne ke baad yeh kharcha har mahine ke shuru me khud ba khud cut ho jayega.",
    recordTxBtn: "Transaction Record Karein",
    fixedRulesBtn: "Fixed Monthly Kharchay",

    // Recurring Modal
    recurringModalTitle: "Monthly Fixed Kharchay",
    recurringModalSub: "Har mahine ke aaghaz par auto record hotay hain",

    // Transaction History
    historyTitle: "Transactions Ka Record",
    searchPlaceholder: "Title se search karein...",
    filterAll: "Tamam Categories",
    filterIncome: "💚 Sirf Aamadni",
    filterExpense: "💔 Sirf Kharchay",
    filterFixed: "🔒 Sirf Fixed Kharchay",
    exportExcelBtn: "Excel Export Karein",

    // Table Headers
    thDateTime: "Tareekh & Waqt",
    thTitle: "Title / Tafseel",
    thType: "Qisam",
    thAmount: "Raqam",
    thAction: "Action",

    // Empty State
    emptyStateTitle: "Koi Transaction Nahi Mili",
    emptyStateDesc: "Upar diye gaye form se apne kharchay aur aamadni record karein.",

    // Email Verify Modal
    verifyModalTitle: "Email Verification Zaroori Hai",
    verifyModalDesc: "Aapka account ban chuka hai. Dashboard access karne ke liye <strong>pehle apna email verify karein</strong>.",
    verifyInstructInbox: "Apna email inbox (aur <strong>Spam / Junk folder</strong>) check karein, aur wahan aane wale <strong>Verification Link</strong> par click karein.",
    verifyInstructProceed: "Verify karne ke baad, niche diye gaye button par click karein ya login karein.",
    verifyProceedBtn: "Maine Email Verify Kar Liya (Log In)",
    verifyResendBtn: "Verification Email Dobara Bhejein",
    verifyBackBtn: "Wapas Login Screen Par Jayein",

    // Password Reset Modal
    resetModalTitle: "Apna Password Reset Karein",
    resetModalDesc: "Apna registered email address enter karein. Hum aapko <strong>password reset link</strong> bhejenge.",
    resetEmailLabel: "Registered Email Address",
    resetEmailPlaceholder: "name@example.com",
    resetSubmitBtn: "Password Reset Link Bhejein",
    resetCancelBtn: "Cancel & Wapas Login",

    // Quick PIN Modals
    pinKeypadTitle: "4-Digit PIN Enter Karein",
    pinKeypadSub: "Auto-fill karke SmartFlow unlock karega",
    pinKeypadCancel: "Cancel",
    pinKeypadChange: "PIN Tabdeel / Reset Karein",
    pinSetupTitle: "4-Digit Quick PIN Set Karein",
    pinSetupSub: "iPhone Safari ke liye 1-tap auto login",
    pinSetupDesc: "Apna mehfooz <strong>4-digit PIN</strong> set karein (jaise 1234). iPhone Safari par password type kiye baghair sirf yeh PIN laga kar foran login ho jayein!",
    pinSetupEmail: "Account Email",
    pinSetupPass: "Account Password",
    pinSetupCode: "4-Digit PIN Chunein",
    pinSaveBtn: "Quick PIN Save Karein",
    pinRemoveBtn: "PIN Khatam Karein"
  }
};

function toggleLanguage() {
  currentLang = currentLang === 'en' ? 'ur' : 'en';
  localStorage.setItem('smartflow_lang', currentLang);
  applyLanguage(currentLang);
  showToast(currentLang === 'ur' ? "🌐 Language: Roman Urdu set ho gayi hai!" : "🌐 Language switched to English!", "info");
}

function applyLanguage(lang) {
  const dict = I18N[lang] || I18N.en;

  // Sync language with Android Native Notification system
  if (window.AndroidNotifications && typeof window.AndroidNotifications.setLanguage === 'function') {
    try {
      window.AndroidNotifications.setLanguage(lang);
    } catch (e) { }
  }

  // Language button text
  const langToggleText = document.getElementById('langToggleText');
  if (langToggleText) langToggleText.innerText = dict.langBtn;

  // Auth Screen
  const tabLogin = document.getElementById('tabLogin');
  if (tabLogin) tabLogin.innerHTML = `<i class="fa-solid fa-right-to-bracket"></i> ${dict.loginTab}`;

  const tabSignup = document.getElementById('tabSignup');
  if (tabSignup) tabSignup.innerHTML = `<i class="fa-solid fa-user-plus"></i> ${dict.signupTab}`;

  const authTitle = document.getElementById('authTitle');
  if (authTitle) authTitle.innerText = currentAuthMode === 'login' ? dict.welcomeTitle : dict.createTitle;

  const authSwitchPrompt = document.getElementById('authSwitchPrompt');
  if (authSwitchPrompt) authSwitchPrompt.innerHTML = currentAuthMode === 'login' ? dict.authPromptLogin : dict.authPromptSignup;

  const labelAuthName = document.getElementById('labelAuthName');
  if (labelAuthName) labelAuthName.innerHTML = `<i class="fa-solid fa-user"></i> ${dict.nameLabel}`;

  const authName = document.getElementById('authName');
  if (authName) authName.placeholder = dict.namePlaceholder;

  const labelAuthEmail = document.getElementById('labelAuthEmail');
  if (labelAuthEmail) labelAuthEmail.innerHTML = `<i class="fa-regular fa-envelope"></i> ${dict.emailLabel}`;

  const authEmail = document.getElementById('authEmail');
  if (authEmail) authEmail.placeholder = dict.emailPlaceholder;

  const labelAuthPassword = document.getElementById('labelAuthPassword');
  if (labelAuthPassword) labelAuthPassword.innerHTML = `<i class="fa-solid fa-lock"></i> ${dict.passwordLabel}`;

  const authPassword = document.getElementById('authPassword');
  if (authPassword) authPassword.placeholder = dict.passwordPlaceholder;

  const labelAuthConfirmPassword = document.getElementById('labelAuthConfirmPassword');
  if (labelAuthConfirmPassword) labelAuthConfirmPassword.innerHTML = `<i class="fa-solid fa-lock-open"></i> ${dict.confirmPassLabel}`;

  const authConfirmPassword = document.getElementById('authConfirmPassword');
  if (authConfirmPassword) authConfirmPassword.placeholder = dict.confirmPassPlaceholder;

  const loginBtn = document.getElementById('loginBtn');
  if (loginBtn) loginBtn.innerHTML = `<span>${dict.loginBtn}</span> <i class="fa-solid fa-arrow-right"></i>`;

  const signupBtn = document.getElementById('signupBtn');
  if (signupBtn) signupBtn.innerHTML = `<span>${dict.signupBtn}</span> <i class="fa-solid fa-user-check"></i>`;

  const resetPwdBtn = document.querySelector('.btn-reset-pwd-text');
  if (resetPwdBtn) resetPwdBtn.innerHTML = `<i class="fa-solid fa-key"></i> ${dict.forgotPass}`;

  const googleDivider = document.querySelector('.google-auth-box .auth-divider span');
  if (googleDivider) googleDivider.innerText = dict.googleDivider;

  const googleBtnLabel = document.getElementById('googleBtnLabel');
  if (googleBtnLabel) googleBtnLabel.innerText = currentAuthMode === 'login' ? dict.googleBtn : dict.googleBtnSignup;

  const quickPinDivider = document.querySelector('#quickPinContainer .auth-divider span');
  if (quickPinDivider) quickPinDivider.innerText = dict.quickPinDivider;

  const quickPinBtnTitle = document.getElementById('quickPinBtnTitle');
  if (quickPinBtnTitle) quickPinBtnTitle.innerText = dict.quickPinTitle;

  const quickPinBtnSub = document.getElementById('quickPinBtnSub');
  if (quickPinBtnSub) quickPinBtnSub.innerText = dict.quickPinSub;

  const biometricDivider = document.querySelector('#biometricLoginContainer .auth-divider span');
  if (biometricDivider) biometricDivider.innerText = dict.biometricDivider;

  const biometricLoginBtn = document.getElementById('biometricLoginBtn');
  if (biometricLoginBtn) biometricLoginBtn.innerHTML = `<i class="fa-solid fa-fingerprint"></i> <span>${dict.biometricBtn}</span>`;

  // Main Header & Top Controls
  const headerSubtitle = document.querySelector('.header-subtitle');
  if (headerSubtitle) headerSubtitle.innerText = dict.headerSubtitle;

  const appPinBtn = document.getElementById('appPinBtn');
  if (appPinBtn) {
    const span = appPinBtn.querySelector('span');
    if (span) span.innerText = dict.quickPinNav;
  }

  const adminPanelBtn = document.getElementById('adminPanelBtn');
  if (adminPanelBtn) {
    const span = adminPanelBtn.querySelector('span');
    if (span) span.innerText = dict.adminPanelNav;
  }

  const logoutBtn = document.querySelector('.btn-logout');
  if (logoutBtn) {
    const span = logoutBtn.querySelector('span');
    if (span) span.innerText = dict.logoutBtn;
  }

  // Email Verification Banner
  const emailVerifyNotice = document.getElementById('emailVerifyNotice');
  if (emailVerifyNotice) {
    const span = emailVerifyNotice.querySelector('.banner-content span');
    if (span) span.innerText = dict.emailVerifyNotice;
    const btn = emailVerifyNotice.querySelector('.btn-verify-action');
    if (btn) btn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> ${dict.resendVerifyBtn}`;
  }

  // Month Selector Quick Pills
  const btnThisMonth = document.getElementById('btnThisMonth');
  if (btnThisMonth) btnThisMonth.innerHTML = `<i class="fa-solid fa-calendar-day"></i> ${dict.thisMonthPill}`;

  const btnAllMonths = document.getElementById('btnAllMonths');
  if (btnAllMonths) btnAllMonths.innerHTML = `<i class="fa-solid fa-layer-group"></i> ${dict.allTimePill}`;

  // Live Balance Summary Cards
  const incomeCardTitle = document.querySelector('.card.income-bg .card-content p');
  if (incomeCardTitle) incomeCardTitle.innerText = dict.totalIncomeTitle;
  const incomeCardHint = document.querySelector('.card.income-bg .card-hint');
  if (incomeCardHint) incomeCardHint.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${dict.incomeHint}`;

  const expenseCardTitle = document.querySelector('.card.expense-bg .card-content p');
  if (expenseCardTitle) expenseCardTitle.innerText = dict.totalExpenseTitle;
  const expenseCardHint = document.querySelector('.card.expense-bg .card-hint');
  if (expenseCardHint) expenseCardHint.innerHTML = `<i class="fa-solid fa-receipt"></i> ${dict.expenseHint}`;

  const balanceCardTitle = document.querySelector('.card.balance-bg .card-content p');
  if (balanceCardTitle) balanceCardTitle.innerText = dict.netBalanceTitle;

  const cashflowTitle = document.querySelector('.cashflow-title span');
  if (cashflowTitle) cashflowTitle.innerText = dict.cashflowRatioTitle;

  const cashflowStatIn = document.querySelector('.cashflow-stat-in');
  if (cashflowStatIn) {
    const curVal = document.getElementById('cashflowInPct')?.innerText || '0%';
    cashflowStatIn.innerHTML = `<i class="fa-solid fa-circle"></i> ${dict.cashflowInflowRetained} <strong id="cashflowInPct">${curVal}</strong>`;
  }

  const cashflowStatOut = document.querySelector('.cashflow-stat-out');
  if (cashflowStatOut) {
    const curVal = document.getElementById('cashflowOutPct')?.innerText || '0%';
    cashflowStatOut.innerHTML = `<i class="fa-solid fa-circle"></i> ${dict.cashflowSpent} <strong id="cashflowOutPct">${curVal}</strong>`;
  }

  // Smart Savings Advisor
  const advisorHeaderTitle = document.querySelector('.advisor-badge-row h3');
  if (advisorHeaderTitle) advisorHeaderTitle.innerText = dict.advisorTitle;

  const btnToggleAdvisor = document.getElementById('btnToggleAdvisor');
  if (btnToggleAdvisor) {
    const span = btnToggleAdvisor.querySelector('span');
    if (span) span.innerText = isAdvisorExpanded ? dict.btnAdvisorHide : dict.btnAdvisorAdvice;
  }

  const qmLabels = document.querySelectorAll('.quick-metric-item .qm-label');
  if (qmLabels && qmLabels.length >= 4) {
    qmLabels[0].innerHTML = `<i class="fa-solid fa-piggy-bank"></i> ${dict.qmSavingsRate}`;
    qmLabels[1].innerHTML = `<i class="fa-solid fa-fire-flame-curved"></i> ${dict.qmBurnRate}`;
    qmLabels[2].innerHTML = `<i class="fa-solid fa-calendar-day"></i> ${dict.qmDailyCap}`;
    qmLabels[3].innerHTML = `<i class="fa-solid fa-heart-pulse"></i> ${dict.qmFinancialHealth}`;
  }
  const qmSavingsHint = document.getElementById('qmSavingsHint');
  if (qmSavingsHint) qmSavingsHint.innerText = dict.qmSavingsHint;
  const qmBurnHint = document.getElementById('qmBurnHint');
  if (qmBurnHint) qmBurnHint.innerText = dict.qmBurnHint;

  // Daily Cap Box
  const dailyCapTitle = document.querySelector('.advisor-box.daily-cap-box .box-head h4') || document.querySelector('.advisor-box.daily-cap-guide h4');
  if (dailyCapTitle) dailyCapTitle.innerText = dict.dailyCapGuideTitle;

  const dailyCapDesc = document.getElementById('dailyCapDesc');
  if (dailyCapDesc) dailyCapDesc.innerText = dict.dailyCapGuideDesc;

  const capStatLabels = document.querySelectorAll('.cap-stat-card .cap-stat-label');
  if (capStatLabels && capStatLabels.length >= 4) {
    capStatLabels[0].innerHTML = `<i class="fa-solid fa-calendar-day"></i> ${dict.baseDailyCapLabel}`;
    capStatLabels[1].innerHTML = `<i class="fa-solid fa-receipt"></i> ${dict.todaySpendingLabel}`;
    capStatLabels[2].innerHTML = `<i class="fa-solid fa-scissors"></i> ${dict.dailyCutTargetLabel}`;
    capStatLabels[3].innerHTML = `<i class="fa-solid fa-flag-checkered"></i> ${dict.adjustedDailyCapLabel}`;
  }

  const capStatBaseSub = document.getElementById('capStatBaseSub');
  if (capStatBaseSub) capStatBaseSub.innerText = dict.baseDailyCapSub;

  // 50/30/20 Budget Guide
  const budgetRuleTitle = document.querySelector('.advisor-box.budget-rule-box .box-head h4');
  if (budgetRuleTitle) budgetRuleTitle.innerText = dict.budgetGuideTitle;

  const budgetRuleDesc = document.querySelector('.advisor-box.budget-rule-box .box-desc');
  if (budgetRuleDesc) {
    const curInc = document.getElementById('guideIncomeDisplay')?.innerText || 'Rs. 0';
    budgetRuleDesc.innerHTML = `${dict.budgetGuideDescPrefix}<span id="guideIncomeDisplay">${curInc}</span>${dict.budgetGuideDescSuffix}`;
  }

  const bBarLabels = document.querySelectorAll('.budget-bars .b-bar-item .b-bar-label span');
  const bBarSubs = document.querySelectorAll('.budget-bars .b-bar-item .b-bar-sub');
  if (bBarLabels && bBarLabels.length >= 3) {
    bBarLabels[0].innerText = dict.budgetNeedsLabel;
    bBarLabels[1].innerText = dict.budgetWantsLabel;
    bBarLabels[2].innerText = dict.budgetSavingsLabel;
  }
  if (bBarSubs && bBarSubs.length >= 3) {
    bBarSubs[0].innerText = dict.budgetNeedsSub;
    bBarSubs[1].innerText = dict.budgetWantsSub;
    bBarSubs[2].innerText = dict.budgetSavingsSub;
  }

  // Actionable Tips Box Header
  const actionableTipsTitle = document.querySelector('.advisor-box.actionable-tips-box .box-head h4');
  if (actionableTipsTitle) actionableTipsTitle.innerText = dict.actionableTipsTitle;

  // Add Transaction Form
  const formTitle = document.querySelector('.form-container .section-title-wrap h3');
  if (formTitle) formTitle.innerText = dict.addTxTitle;

  const labelTitle = document.querySelector('label[for="title"]');
  if (labelTitle) labelTitle.innerHTML = `<i class="fa-solid fa-pen-fancy"></i> ${dict.txTitleLabel}`;

  const titleInput = document.getElementById('title');
  if (titleInput) titleInput.placeholder = dict.txTitlePlaceholder;

  const labelAmount = document.querySelector('label[for="amount"]');
  if (labelAmount) labelAmount.innerHTML = `<i class="fa-solid fa-money-bill-wave"></i> ${dict.amountLabel}`;

  const amountInput = document.getElementById('amount');
  if (amountInput) amountInput.placeholder = dict.amountPlaceholder;

  const labelType = document.querySelector('label[for="type"]');
  if (labelType) labelType.innerHTML = `<i class="fa-solid fa-tags"></i> ${dict.categoryLabel}`;

  const catChips = document.querySelectorAll('.category-quick-chips .cat-chip');
  if (catChips && catChips.length >= 3) {
    catChips[0].innerHTML = `<i class="fa-solid fa-arrow-down-left"></i> ${dict.catIncome}`;
    catChips[1].innerHTML = `<i class="fa-solid fa-arrow-up-right"></i> ${dict.catExpense}`;
    catChips[2].innerHTML = `<i class="fa-solid fa-repeat"></i> ${dict.catFixed}`;
  }

  const selectType = document.getElementById('type');
  if (selectType && selectType.options && selectType.options.length >= 3) {
    selectType.options[0].text = dict.optIncome;
    selectType.options[1].text = dict.optExpense;
    selectType.options[2].text = dict.optPermanent;
  }

  const labelDate = document.querySelector('label[for="transactionDate"]');
  if (labelDate) labelDate.innerHTML = `<i class="fa-regular fa-calendar-days"></i> ${dict.txDateLabel}`;

  const btnTodayPill = document.querySelector('.btn-today-pill');
  if (btnTodayPill) btnTodayPill.innerHTML = `<i class="fa-solid fa-clock-rotate-left"></i> ${dict.todayPill}`;

  const permanentNotice = document.getElementById('permanentNotice');
  if (permanentNotice) {
    const span = permanentNotice.querySelector('span');
    if (span) span.innerHTML = dict.permanentNotice;
  }

  const addTxBtn = document.getElementById('addTransactionBtn');
  if (addTxBtn) addTxBtn.innerHTML = `<i class="fa-solid fa-circle-plus"></i> <span>${dict.recordTxBtn}</span>`;

  const btnFixedRules = document.querySelector('.form-actions .btn-secondary-sm');
  if (btnFixedRules) {
    const curCount = document.getElementById('recurringCount')?.innerText || '0';
    btnFixedRules.innerHTML = `<i class="fa-solid fa-repeat"></i> <span>${dict.fixedRulesBtn} (<strong id="recurringCount">${curCount}</strong>)</span>`;
  }

  // Fixed Recurring Modal
  const recurringModalTitle = document.querySelector('#recurringModal .modal-title h3');
  if (recurringModalTitle) recurringModalTitle.innerText = dict.recurringModalTitle;

  const recurringModalSub = document.querySelector('#recurringModal .modal-subtitle');
  if (recurringModalSub) recurringModalSub.innerText = dict.recurringModalSub;

  // History Section
  const historyTitle = document.querySelector('.history-header .section-title-wrap h3');
  if (historyTitle) historyTitle.innerText = dict.historyTitle;

  const searchFilter = document.getElementById('searchFilter');
  if (searchFilter) searchFilter.placeholder = dict.searchPlaceholder;

  const typeFilter = document.getElementById('typeFilter');
  if (typeFilter && typeFilter.options && typeFilter.options.length >= 4) {
    typeFilter.options[0].text = dict.filterAll;
    typeFilter.options[1].text = dict.filterIncome;
    typeFilter.options[2].text = dict.filterExpense;
    typeFilter.options[3].text = dict.filterFixed;
  }

  const btnExportExcel = document.querySelector('.btn-export-excel span');
  if (btnExportExcel) btnExportExcel.innerText = dict.exportExcelBtn;

  // Table Column Headers
  const tableThs = document.querySelectorAll('#transactionsMainTable thead th');
  if (tableThs && tableThs.length >= 5) {
    const sortWrap = tableThs[0].querySelector('.th-sort-wrap');
    if (sortWrap) {
      sortWrap.innerHTML = `<span>${dict.thDateTime}</span> <i id="sortDirectionIcon" class="fa-solid fa-arrow-down-wide-short"></i>`;
    }
    tableThs[1].innerText = dict.thTitle;
    tableThs[2].innerText = dict.thType;
    tableThs[3].innerText = dict.thAmount;
    tableThs[4].innerText = dict.thAction;
  }

  // Empty State
  const emptyStateH4 = document.querySelector('#emptyState h4');
  if (emptyStateH4) emptyStateH4.innerText = dict.emptyStateTitle;

  // Email Verify Modal
  const verifyModalTitle = document.querySelector('#emailVerifyRequiredModal h3');
  if (verifyModalTitle) verifyModalTitle.innerText = dict.verifyModalTitle;

  const verifyModalDesc = document.querySelector('#emailVerifyRequiredModal .verify-desc');
  if (verifyModalDesc) verifyModalDesc.innerHTML = dict.verifyModalDesc;

  const verifyInstructs = document.querySelectorAll('#emailVerifyRequiredModal .verify-instructions-box p');
  if (verifyInstructs && verifyInstructs.length >= 2) {
    verifyInstructs[0].innerHTML = `<i class="fa-solid fa-circle-info"></i> ${dict.verifyInstructInbox}`;
    verifyInstructs[1].innerHTML = `<i class="fa-solid fa-check"></i> ${dict.verifyInstructProceed}`;
  }

  const verifyProceedBtn = document.querySelector('#emailVerifyRequiredModal .verify-actions .btn-primary span');
  if (verifyProceedBtn) verifyProceedBtn.innerText = dict.verifyProceedBtn;

  const verifyResendBtn = document.querySelector('#emailVerifyRequiredModal .verify-actions .btn-secondary span');
  if (verifyResendBtn) verifyResendBtn.innerText = dict.verifyResendBtn;

  const verifyBackBtn = document.querySelector('#emailVerifyRequiredModal .btn-close-verify span');
  if (verifyBackBtn) verifyBackBtn.innerText = dict.verifyBackBtn;

  // Password Reset Modal
  const resetModalTitle = document.querySelector('#passwordResetModal h3');
  if (resetModalTitle) resetModalTitle.innerText = dict.resetModalTitle;

  const resetModalDesc = document.querySelector('#passwordResetModal .verify-desc');
  if (resetModalDesc) resetModalDesc.innerHTML = dict.resetModalDesc;

  const resetEmailLabel = document.querySelector('#passwordResetModal label[for="resetEmailInput"]');
  if (resetEmailLabel) resetEmailLabel.innerHTML = `<i class="fa-solid fa-envelope"></i> ${dict.resetEmailLabel}`;

  const resetEmailInput = document.getElementById('resetEmailInput');
  if (resetEmailInput) resetEmailInput.placeholder = dict.resetEmailPlaceholder;

  const resetSubmitBtn = document.querySelector('#btnSubmitReset span');
  if (resetSubmitBtn) resetSubmitBtn.innerText = dict.resetSubmitBtn;

  const resetCancelBtn = document.querySelector('#passwordResetModal .btn-close-verify span');
  if (resetCancelBtn) resetCancelBtn.innerText = dict.resetCancelBtn;

  // Quick PIN Keypad Modal
  const pinKeypadTitle = document.querySelector('#pinKeypadModal .pin-card-header h3');
  if (pinKeypadTitle) pinKeypadTitle.innerText = dict.pinKeypadTitle;

  const pinModalSubtitle = document.getElementById('pinModalSubtitle');
  if (pinModalSubtitle) pinModalSubtitle.innerText = dict.pinKeypadSub;

  const pinKeypadCancel = document.querySelector('#pinKeypadModal .pin-keypad-grid .pin-key-action');
  if (pinKeypadCancel) pinKeypadCancel.innerText = dict.pinKeypadCancel;

  const pinKeypadChange = document.querySelector('#pinKeypadModal .pin-card-footer a');
  if (pinKeypadChange) pinKeypadChange.innerText = dict.pinKeypadChange;

  // Quick PIN Setup Modal
  const pinSetupTitle = document.querySelector('#pinSetupModal .modal-title h3');
  if (pinSetupTitle) pinSetupTitle.innerText = dict.pinSetupTitle;

  const pinSetupSub = document.querySelector('#pinSetupModal .modal-subtitle');
  if (pinSetupSub) pinSetupSub.innerText = dict.pinSetupSub;

  const pinSetupDesc = document.querySelector('.pin-setup-desc');
  if (pinSetupDesc) pinSetupDesc.innerHTML = dict.pinSetupDesc;

  const pinSetupEmailLabel = document.querySelector('label[for="setupPinEmail"]');
  if (pinSetupEmailLabel) pinSetupEmailLabel.innerHTML = `<i class="fa-regular fa-envelope"></i> ${dict.pinSetupEmail}`;

  const pinSetupPassLabel = document.querySelector('label[for="setupPinPass"]');
  if (pinSetupPassLabel) pinSetupPassLabel.innerHTML = `<i class="fa-solid fa-lock"></i> ${dict.pinSetupPass}`;

  const pinSetupCodeLabel = document.querySelector('label[for="setupPinCode"]');
  if (pinSetupCodeLabel) pinSetupCodeLabel.innerHTML = `<i class="fa-solid fa-shield-halved"></i> ${dict.pinSetupCode}`;

  const pinSaveBtn = document.querySelector('.pin-setup-actions .btn-primary span');
  if (pinSaveBtn) pinSaveBtn.innerText = dict.pinSaveBtn;

  const pinRemoveBtn = document.querySelector('#btnRemovePin span');
  if (pinRemoveBtn) pinRemoveBtn.innerText = dict.pinRemoveBtn;

  // Refresh live dashboard calculations & dynamic advisor if user logged in
  if (currentUser) {
    updateDashboardView();
  }
}

// ==========================================================================
// Auth Mode Switcher & Real-time Validation Engine
// ==========================================================================
let currentAuthMode = 'login'; // 'login' or 'signup'

function switchAuthTab(mode) {
  currentAuthMode = mode;
  const dict = I18N[currentLang] || I18N.en;
  const tabLogin = document.getElementById('tabLogin');
  const tabSignup = document.getElementById('tabSignup');
  const authTitle = document.getElementById('authTitle');
  const loginBtn = document.getElementById('loginBtn');
  const signupBtn = document.getElementById('signupBtn');
  const authSwitchPrompt = document.getElementById('authSwitchPrompt');
  const authNameGroup = document.getElementById('authNameGroup');
  const confirmPasswordGroup = document.getElementById('confirmPasswordGroup');
  const passwordValidationBox = document.getElementById('passwordValidationBox');
  const forgotPwdBtn = document.getElementById('forgotPwdBtn');
  const authHelperRow = document.getElementById('authHelperRow');
  const googleBtnLabel = document.getElementById('googleBtnLabel');
  const quickPinContainer = document.getElementById('quickPinContainer');

  // Clear previous hints
  clearAuthHints();

  const accountTypeGroup = document.getElementById('accountTypeGroup');

  if (mode === 'login') {
    tabLogin.classList.add('active');
    tabSignup.classList.remove('active');
    authTitle.innerText = dict.welcomeTitle;
    loginBtn.style.display = 'inline-flex';
    signupBtn.style.display = 'none';
    if (authNameGroup) authNameGroup.style.display = 'none';
    if (confirmPasswordGroup) confirmPasswordGroup.style.display = 'none';
    if (accountTypeGroup) accountTypeGroup.style.display = 'none';
    if (passwordValidationBox) passwordValidationBox.style.display = 'none';
    if (forgotPwdBtn) forgotPwdBtn.style.display = 'inline';
    if (authHelperRow) authHelperRow.style.display = 'flex';
    if (googleBtnLabel) googleBtnLabel.innerText = dict.googleBtn;
    if (quickPinContainer) quickPinContainer.style.display = isIPhoneSafari() ? 'flex' : 'none';
    authSwitchPrompt.innerHTML = dict.authPromptLogin;
    initBiometricAuth({ autoPrompt: false, reason: 'tab_switch' });
    initQuickPinUI();
  } else {
    tabSignup.classList.add('active');
    tabLogin.classList.remove('active');
    authTitle.innerText = dict.createTitle;
    loginBtn.style.display = 'none';
    signupBtn.style.display = 'inline-flex';
    if (authNameGroup) authNameGroup.style.display = 'flex';
    if (confirmPasswordGroup) confirmPasswordGroup.style.display = 'flex';
    if (accountTypeGroup) accountTypeGroup.style.display = 'block';
    if (passwordValidationBox) passwordValidationBox.style.display = 'block';
    if (forgotPwdBtn) forgotPwdBtn.style.display = 'none';
    if (authHelperRow) authHelperRow.style.display = 'none';
    if (googleBtnLabel) googleBtnLabel.innerText = dict.googleBtnSignup;
    if (quickPinContainer) quickPinContainer.style.display = 'none';
    const bioContainer = document.getElementById('biometricLoginContainer');
    if (bioContainer) bioContainer.style.display = 'none';
    authSwitchPrompt.innerHTML = dict.authPromptSignup;
    validatePasswordLive();
  }
}

function clearAuthHints() {
  const emailHint = document.getElementById('authEmailHint');
  const confirmHint = document.getElementById('authConfirmHint');
  if (emailHint) emailHint.innerText = '';
  if (confirmHint) confirmHint.innerText = '';
}

function togglePasswordVisibility(fieldId, btn) {
  const input = document.getElementById(fieldId);
  const icon = btn.querySelector('i');
  if (!input) return;

  if (input.type === 'password') {
    input.type = 'text';
    icon.className = 'fa-regular fa-eye-slash';
  } else {
    input.type = 'password';
    icon.className = 'fa-regular fa-eye';
  }
}

// Strict Email Regex Validation
function isValidEmail(email) {
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
  return emailRegex.test(String(email).toLowerCase());
}

// Live Password Validation & Strength Meter
function validatePasswordLive() {
  const pwdInput = document.getElementById('authPassword');
  const confirmInput = document.getElementById('authConfirmPassword');
  const strengthBar = document.getElementById('pwdStrengthBar');
  const strengthText = document.getElementById('pwdStrengthText');
  const critLength = document.getElementById('critLength');
  const critLetter = document.getElementById('critLetter');
  const confirmHint = document.getElementById('authConfirmHint');

  if (!pwdInput) return;
  const pwd = pwdInput.value;

  // Criteria Checks
  const hasLength = pwd.length >= 6;
  const hasLetter = /[a-zA-Z]/.test(pwd);
  const hasNumber = /[0-9]/.test(pwd);
  const hasBoth = hasLetter && hasNumber;

  if (critLength) {
    critLength.className = 'pwd-crit ' + (hasLength ? 'valid' : 'invalid');
    critLength.innerHTML = `<i class="fa-solid ${hasLength ? 'fa-circle-check' : 'fa-circle-xmark'}"></i> At least 6 characters`;
  }

  if (critLetter) {
    critLetter.className = 'pwd-crit ' + (hasBoth ? 'valid' : 'invalid');
    critLetter.innerHTML = `<i class="fa-solid ${hasBoth ? 'fa-circle-check' : 'fa-circle-xmark'}"></i> Contains letters & numbers`;
  }

  // Calculate Strength
  let score = 0;
  if (hasLength) score++;
  if (pwd.length >= 8) score++;
  if (hasBoth) score++;
  if (/[!@#$%^&*(),.?":{}|<>]/.test(pwd)) score++;

  if (strengthBar && strengthText) {
    if (pwd.length === 0) {
      strengthBar.style.width = '0%';
      strengthBar.style.background = 'transparent';
      strengthText.innerText = 'Password strength: Waiting for input';
      strengthText.style.color = 'var(--text-muted)';
    } else if (score <= 1) {
      strengthBar.style.width = '25%';
      strengthBar.style.background = '#f43f5e';
      strengthText.innerText = 'Password strength: Weak';
      strengthText.style.color = '#f43f5e';
    } else if (score === 2) {
      strengthBar.style.width = '55%';
      strengthBar.style.background = '#f59e0b';
      strengthText.innerText = 'Password strength: Moderate';
      strengthText.style.color = '#f59e0b';
    } else {
      strengthBar.style.width = '100%';
      strengthBar.style.background = '#10b981';
      strengthText.innerText = 'Password strength: Strong & Secure';
      strengthText.style.color = '#10b981';
    }
  }

  // Confirm Password Check
  if (currentAuthMode === 'signup' && confirmInput && confirmHint) {
    const confirmVal = confirmInput.value;
    if (confirmVal.length > 0) {
      if (confirmVal === pwd) {
        confirmHint.innerText = '✓ Passwords match perfectly';
        confirmHint.className = 'auth-field-hint valid';
      } else {
        confirmHint.innerText = '✗ Passwords do not match';
        confirmHint.className = 'auth-field-hint invalid';
      }
    } else {
      confirmHint.innerText = '';
    }
  }
}

// Live Email Validation
function validateEmailLive() {
  const emailInput = document.getElementById('authEmail');
  const emailHint = document.getElementById('authEmailHint');
  if (!emailInput || !emailHint) return;

  const email = emailInput.value.trim();
  if (email.length === 0) {
    emailHint.innerText = '';
    return;
  }

  if (isValidEmail(email)) {
    emailHint.innerText = '✓ Valid email format';
    emailHint.className = 'auth-field-hint valid';
  } else {
    emailHint.innerText = '✗ Please enter a valid email address';
    emailHint.className = 'auth-field-hint invalid';
  }
}

function initDaily10PMReminder() {
  if (window.AndroidNotifications && typeof window.AndroidNotifications.setLanguage === 'function') {
    try {
      window.AndroidNotifications.setLanguage(currentLang);
    } catch (e) { }
  }

  if ("Notification" in window && Notification.permission === "default") {
    try {
      Notification.requestPermission().catch(() => { });
    } catch (e) { }
  }

  // Periodic check around 10:00 PM (22:00)
  setInterval(() => {
    const now = new Date();
    if (now.getHours() === 22 && now.getMinutes() === 0 && now.getSeconds() < 15) {
      const isUrdu = currentLang === 'ur' || localStorage.getItem('smartflow_lang') === 'ur';
      const title = isUrdu ? "اسمارٹ اخراجات منیجر (SmartFlow)" : "Smart Expense Manager";
      const body = isUrdu
        ? "آج کے اخراجات درج کرنے کا وقت ہو گیا ہے! برائے مہربانی اپنا حساب کتاب مکمل کریں۔"
        : "Time for expense management! Please record today's expenses and track your budget.";

      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification(title, {
            body: body,
            icon: 'logo.png',
            badge: 'favicon.png'
          });
        } catch (e) { }
      }
    }
  }, 12000);
}
window.initDaily10PMReminder = initDaily10PMReminder;

// Attach real-time input listeners & initialize UI enhancements
document.addEventListener('DOMContentLoaded', () => {
  // Apply saved language (English or Roman Urdu)
  applyLanguage(currentLang);
  initDaily10PMReminder();

  const emailInput = document.getElementById('authEmail');
  const pwdInput = document.getElementById('authPassword');
  const confirmInput = document.getElementById('authConfirmPassword');

  if (emailInput) {
    emailInput.addEventListener('input', validateEmailLive);
  }
  if (pwdInput) {
    pwdInput.addEventListener('input', validatePasswordLive);
  }
  if (confirmInput) {
    confirmInput.addEventListener('input', validatePasswordLive);
  }

  // Initialize interactive cursor & button sheen effects
  initCustomCursor();

  // Initialize Quick PIN UI for iPhone Safari & Web
  initQuickPinUI();
});

// ==========================================================================
// Interactive Custom Cursor & Dynamic Button Sheen
// ==========================================================================
function initCustomCursor() {
  const dot = document.getElementById('customCursorDot');
  const ring = document.getElementById('customCursorRing');
  if (!dot || !ring) return;

  // Don't activate on coarse touch devices
  if (window.matchMedia('(pointer: coarse)').matches) {
    dot.style.display = 'none';
    ring.style.display = 'none';
    return;
  }

  let mouseX = -100, mouseY = -100;
  let ringX = -100, ringY = -100;

  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    dot.style.opacity = '1';
    ring.style.opacity = '1';
    dot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;

    // Dynamic button spotlight sheen coordinate tracking
    const target = e.target.closest('button, .btn-primary, .btn-secondary, .pill-btn, .btn-export-excel, .btn-today-pill, .btn-secondary-sm, .btn-advisor-toggle, .btn-logout, .btn-month-nav, .auth-tab, .th-sortable, .cat-chip, .btn-quick-amount');
    if (target) {
      const rect = target.getBoundingClientRect();
      target.style.setProperty('--cursor-x', `${e.clientX - rect.left}px`);
      target.style.setProperty('--cursor-y', `${e.clientY - rect.top}px`);
    }
  });

  // Smooth trailing outer ring with fluid RAF damping
  function renderRing() {
    ringX += (mouseX - ringX) * 0.18;
    ringY += (mouseY - ringY) * 0.18;
    ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
    requestAnimationFrame(renderRing);
  }
  renderRing();

  // Mouse hover state changes
  document.addEventListener('mouseover', (e) => {
    if (e.target.closest('button, a, input, select, .th-sortable, .pill-btn, .cat-chip, .btn-quick-amount, .user-avatar-wrap, .btn-month-nav')) {
      document.body.classList.add('cursor-hover-active');
    }
  });

  document.addEventListener('mouseout', (e) => {
    if (e.target.closest('button, a, input, select, .th-sortable, .pill-btn, .cat-chip, .btn-quick-amount, .user-avatar-wrap, .btn-month-nav')) {
      document.body.classList.remove('cursor-hover-active');
    }
  });

  document.addEventListener('mousedown', () => document.body.classList.add('cursor-clicking'));
  document.addEventListener('mouseup', () => document.body.classList.remove('cursor-clicking'));
}

// ==========================================================================
// Category Quick Chips & Quick Amount Presets
// ==========================================================================
function selectCategoryChip(type) {
  const select = document.getElementById('type');
  if (select) {
    select.value = type;
    handleTypeChange();
  }
  const chips = document.querySelectorAll('.cat-chip');
  chips.forEach(chip => {
    chip.classList.toggle('active', chip.getAttribute('data-type') === type);
  });
}

function addQuickAmount(delta) {
  const amountInput = document.getElementById('amount');
  if (!amountInput) return;
  const currentVal = parseFloat(amountInput.value) || 0;
  amountInput.value = currentVal + delta;
  amountInput.dispatchEvent(new Event('input'));
  showToast(`Added Rs. ${delta.toLocaleString()} (Total: Rs. ${(currentVal + delta).toLocaleString()})`, 'info');
}

// Category Type Selector Notice
function handleTypeChange() {
  const select = document.getElementById('type');
  const type = select ? select.value : 'OUT';
  const notice = document.getElementById('permanentNotice');
  if (notice) {
    notice.style.display = type === 'PERMANENT' ? 'flex' : 'none';
  }

  // Keep Category Chips in sync
  const chips = document.querySelectorAll('.cat-chip');
  chips.forEach(chip => {
    chip.classList.toggle('active', chip.getAttribute('data-type') === type);
  });
}

// ==========================================================================
// MONTH SELECTION & FILTER ENGINE
// ==========================================================================

// Helper: Current Month string "YYYY-MM"
function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

// Initialize pickers default values
function initMonthPickers() {
  const monthPicker = document.getElementById('monthPicker');
  if (monthPicker && !monthPicker.value) {
    monthPicker.value = getCurrentMonthKey();
  }

  const txDate = document.getElementById('transactionDate');
  if (txDate && !txDate.value) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    txDate.value = `${yyyy}-${mm}-${dd}`;
  }
}

// Reset Transaction Date to Today
function setTodayDate() {
  const txDate = document.getElementById('transactionDate');
  if (txDate) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    txDate.value = `${yyyy}-${mm}-${dd}`;
    showToast("Date set to Today", "info");
  }
}

// Open native date picker popup when clicking anywhere in wrapper
function openDatePicker(id) {
  const el = document.getElementById(id);
  if (el && typeof el.showPicker === 'function') {
    try {
      el.showPicker();
    } catch (e) {
      el.focus();
    }
  }
}

// Triggered when user selects a month from the date input
function onMonthPickerChange() {
  const picker = document.getElementById('monthPicker');
  if (!picker || !picker.value) return;

  activeMonthKey = picker.value;
  updateQuickPillState();
  updateDashboardView();
  showToast(`Showing records for ${formatMonthLabel(activeMonthKey)}`, 'info');
}

// Previous / Next Month Navigation Buttons
function changeMonth(delta) {
  let baseKey = activeMonthKey === 'ALL' ? getCurrentMonthKey() : activeMonthKey;
  const [yearStr, monthStr] = baseKey.split('-');
  const d = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10) - 1 + delta, 1);

  activeMonthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

  const picker = document.getElementById('monthPicker');
  if (picker) {
    picker.value = activeMonthKey;
  }

  updateQuickPillState();
  updateDashboardView();
  showToast(`Switched to ${formatMonthLabel(activeMonthKey)}`, 'info');
}

// Quick filter buttons: 'current' (This Month) or 'all' (All Time)
function selectQuickMonth(mode) {
  if (mode === 'current') {
    activeMonthKey = getCurrentMonthKey();
    const picker = document.getElementById('monthPicker');
    if (picker) picker.value = activeMonthKey;
    showToast(`Viewing current month (${formatMonthLabel(activeMonthKey)})`, 'info');
  } else {
    activeMonthKey = 'ALL';
    showToast(`Viewing All-Time transactions`, 'info');
  }

  updateQuickPillState();
  updateDashboardView();
}

function updateQuickPillState() {
  const btnThis = document.getElementById('btnThisMonth');
  const btnAll = document.getElementById('btnAllMonths');

  if (btnThis) {
    btnThis.classList.toggle('active', activeMonthKey === getCurrentMonthKey());
  }
  if (btnAll) {
    btnAll.classList.toggle('active', activeMonthKey === 'ALL');
  }
}

// Helper to format "2026-10" to "Oct 2026"
function formatMonthLabel(monthKey) {
  if (monthKey === 'ALL') return 'All Time';
  if (!monthKey || !monthKey.includes('-')) return monthKey || '';
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

// Helper: Robust parser to extract epoch milliseconds for any transaction
function getTransactionDateMillis(item) {
  if (!item) return 0;

  // 1. Direct timestampMillis if saved
  if (typeof item.timestampMillis === 'number' && !isNaN(item.timestampMillis)) {
    return item.timestampMillis;
  }

  // 2. ISO or parsable string in txDateTime or isoDate
  if (item.txDateTime) {
    const t = new Date(item.txDateTime).getTime();
    if (!isNaN(t)) return t;
  }
  if (item.isoDate) {
    const t = new Date(item.isoDate).getTime();
    if (!isNaN(t)) return t;
  }

  // 3. Robust parse from item.timestamp string
  if (item.timestamp && typeof item.timestamp === 'string') {
    const raw = item.timestamp.trim();

    // Standard JavaScript Date.parse check first
    const directParsed = Date.parse(raw);
    if (!isNaN(directParsed)) {
      return directParsed;
    }

    // Clean comma and normalize whitespace
    const cleaned = raw.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    const cleanDirect = Date.parse(cleaned);
    if (!isNaN(cleanDirect)) {
      return cleanDirect;
    }

    const monthMap = {
      jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
      jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
      january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
      july: 6, august: 7, september: 8, october: 9, november: 10, december: 11
    };

    // Format: "07 Oct 2026 10:13 AM" or "07 Oct 2026 22:28"
    const matchA = cleaned.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
    if (matchA) {
      const day = parseInt(matchA[1], 10);
      const mKey = matchA[2].toLowerCase();
      const month = monthMap[mKey] !== undefined ? monthMap[mKey] : (monthMap[mKey.slice(0, 3)] ?? 0);
      const year = parseInt(matchA[3], 10);
      let hours = matchA[4] !== undefined ? parseInt(matchA[4], 10) : 0;
      const minutes = matchA[5] !== undefined ? parseInt(matchA[5], 10) : 0;
      const seconds = matchA[6] !== undefined ? parseInt(matchA[6], 10) : 0;
      const ampm = matchA[7] ? matchA[7].toUpperCase() : null;

      if (ampm === 'PM' && hours < 12) hours += 12;
      if (ampm === 'AM' && hours === 12) hours = 0;

      const d = new Date(year, month, day, hours, minutes, seconds);
      if (!isNaN(d.getTime())) return d.getTime();
    }

    // Format: "YYYY-MM-DD HH:mm:ss"
    const matchIso = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/i);
    if (matchIso) {
      const year = parseInt(matchIso[1], 10);
      const month = parseInt(matchIso[2], 10) - 1;
      const day = parseInt(matchIso[3], 10);
      const hours = matchIso[4] !== undefined ? parseInt(matchIso[4], 10) : 0;
      const minutes = matchIso[5] !== undefined ? parseInt(matchIso[5], 10) : 0;
      const seconds = matchIso[6] !== undefined ? parseInt(matchIso[6], 10) : 0;
      const d = new Date(year, month, day, hours, minutes, seconds);
      if (!isNaN(d.getTime())) return d.getTime();
    }

    // Format: "DD/MM/YYYY HH:mm"
    const matchSlash = cleaned.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
    if (matchSlash) {
      const day = parseInt(matchSlash[1], 10);
      const month = parseInt(matchSlash[2], 10) - 1;
      const year = parseInt(matchSlash[3], 10);
      let hours = matchSlash[4] !== undefined ? parseInt(matchSlash[4], 10) : 0;
      const minutes = matchSlash[5] !== undefined ? parseInt(matchSlash[5], 10) : 0;
      const seconds = matchSlash[6] !== undefined ? parseInt(matchSlash[6], 10) : 0;
      const ampm = matchSlash[7] ? matchSlash[7].toUpperCase() : null;

      if (ampm === 'PM' && hours < 12) hours += 12;
      if (ampm === 'AM' && hours === 12) hours = 0;

      const d = new Date(year, month, day, hours, minutes, seconds);
      if (!isNaN(d.getTime())) return d.getTime();
    }
  }

  // 4. Fallback to Firestore createdAt timestamp
  if (item.createdAt && typeof item.createdAt.toDate === 'function') {
    return item.createdAt.toDate().getTime();
  }
  if (item.createdAt && item.createdAt.seconds) {
    return item.createdAt.seconds * 1000;
  }

  return 0;
}

// Helper: Get JavaScript Date object for a transaction
function getItemDate(item) {
  if (!item) return null;
  const millis = item.sortMillis !== undefined ? item.sortMillis : getTransactionDateMillis(item);
  if (millis && millis > 0) return new Date(millis);
  if (item.createdAt && typeof item.createdAt.toDate === 'function') return item.createdAt.toDate();
  if (item.createdAt?.seconds) return new Date(item.createdAt.seconds * 1000);
  return null;
}

// Helper: Check if two dates represent the same calendar day
function isSameDay(date1, date2) {
  if (!date1 || !date2) return false;
  return date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate();
}

// Sort helper: sorts transactions strictly by date & time sequence
function sortTransactions(list, direction = currentSortDirection) {
  if (!Array.isArray(list)) return [];
  return list.sort((a, b) => {
    const millisA = a.sortMillis !== undefined ? a.sortMillis : getTransactionDateMillis(a);
    const millisB = b.sortMillis !== undefined ? b.sortMillis : getTransactionDateMillis(b);

    if (millisA !== millisB) {
      return direction === 'asc' ? millisA - millisB : millisB - millisA;
    }

    // Tie-breaker using Firestore createdAt
    const createdA = (a.createdAt && typeof a.createdAt.toDate === 'function')
      ? a.createdAt.toDate().getTime()
      : (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : 0);
    const createdB = (b.createdAt && typeof b.createdAt.toDate === 'function')
      ? b.createdAt.toDate().getTime()
      : (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : 0);

    if (createdA !== createdB) {
      return direction === 'asc' ? createdA - createdB : createdB - createdA;
    }

    return (b.id || '').localeCompare(a.id || '');
  });
}

function toggleDateSort() {
  currentSortDirection = currentSortDirection === 'desc' ? 'asc' : 'desc';
  updateSortIcon();
  updateDashboardView();
  showToast(
    currentSortDirection === 'desc'
      ? "Sorted: Newest transactions first (Date & Time sequence)"
      : "Sorted: Oldest transactions first (Date & Time sequence)",
    "info"
  );
}

function updateSortIcon() {
  const icon = document.getElementById('sortDirectionIcon');
  if (icon) {
    icon.className = currentSortDirection === 'desc'
      ? 'fa-solid fa-arrow-down-wide-short'
      : 'fa-solid fa-arrow-up-wide-short';
    icon.title = currentSortDirection === 'desc' ? 'Sorted Newest First (Click for Oldest First)' : 'Sorted Oldest First (Click for Newest First)';
  }
}

// Helper: Extract YYYY-MM from transaction item
function getTransactionMonthKey(item) {
  if (item.monthKey) return item.monthKey;

  const millis = getTransactionDateMillis(item);
  if (millis > 0) {
    const d = new Date(millis);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  if (item.createdAt && typeof item.createdAt.toDate === 'function') {
    const d = item.createdAt.toDate();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  return getCurrentMonthKey();
}

// Helper: Clean & format user display name from email address if not provided
function formatNameFromEmail(email) {
  if (!email || typeof email !== 'string') return 'User';
  const prefix = email.split('@')[0];
  if (!prefix) return 'User';
  // Replace symbols like dots, hyphens, underscores, pluses with spaces
  const cleaned = prefix.replace(/[._\-+]/g, ' ').trim();
  if (!cleaned) return 'User';
  return cleaned
    .split(' ')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
window.formatNameFromEmail = formatNameFromEmail;

// User self-service: Prompt user to edit/set their Display Name
async function promptEditMyDisplayName() {
  if (!currentUser) return;
  const nameTagEl = document.getElementById('userDisplayNameTag');
  const currentName = (nameTagEl?.innerText || formatNameFromEmail(currentUser.email)).trim();

  const entered = prompt(
    currentLang === 'ur'
      ? "Apna Display Name darj karein:"
      : "Enter your Display Name:",
    currentName
  );

  if (entered === null) return;
  const cleanName = entered.trim();
  if (!cleanName) {
    showToast(currentLang === 'ur' ? "Naam khali nahi ho sakta." : "Display name cannot be empty.", "warning");
    return;
  }

  try {
    if (currentUser.updateProfile) {
      await currentUser.updateProfile({ displayName: cleanName });
    }
    await db.collection('users').doc(currentUser.uid).set({
      displayName: cleanName,
      email: currentUser.email || '',
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    if (nameTagEl) nameTagEl.innerText = cleanName;

    const savedPhoto = localStorage.getItem('smartflow_avatar_' + currentUser.uid);
    const avatarImg = document.getElementById('userAvatarImg');
    const avatarText = document.getElementById('userAvatar');
    if (!savedPhoto && (!avatarImg || avatarImg.style.display === 'none') && avatarText) {
      avatarText.innerText = cleanName.charAt(0).toUpperCase();
    }

    showToast(currentLang === 'ur' ? `Naam badal kar "${cleanName}" kar diya gaya!` : `Display name updated to "${cleanName}"!`, "success");
  } catch (err) {
    console.error("Error updating profile name:", err);
    showToast("Error updating name: " + err.message, "error");
  }
}
window.promptEditMyDisplayName = promptEditMyDisplayName;

// ==========================================================================
// Centralized Atomic Authentication State & Layout Controller
// ==========================================================================
function setAppState(isLoggedIn) {
  const authSection = document.getElementById('authSection');
  const appSection = document.getElementById('appSection');
  const carAppSection = document.getElementById('carAppSection');
  const initLoader = document.getElementById('authInitLoader');

  // Dismiss anti-flicker loading indicator
  if (initLoader) {
    initLoader.classList.add('is-hidden');
    setTimeout(() => {
      initLoader.style.display = 'none';
    }, 280);
  }

  if (isLoggedIn) {
    document.body.classList.remove('auth-mode');
    document.body.classList.add('app-mode');

    // 1. Completely hide and isolate authSection
    if (authSection) {
      authSection.style.display = 'none';
      authSection.classList.add('is-hidden');
    }

    // 2. Display ONLY the active mode section (Normal vs Car)
    if (typeof activeTrackingMode !== 'undefined' && activeTrackingMode === 'car') {
      if (appSection) {
        appSection.style.display = 'none';
        appSection.classList.add('is-hidden');
      }
      if (carAppSection) {
        carAppSection.style.display = 'flex';
        carAppSection.classList.remove('is-hidden');
      }
    } else {
      if (carAppSection) {
        carAppSection.style.display = 'none';
        carAppSection.classList.add('is-hidden');
      }
      if (appSection) {
        appSection.style.display = 'flex';
        appSection.classList.remove('is-hidden');
      }
    }
  } else {
    document.body.classList.remove('app-mode');
    document.body.classList.add('auth-mode');

    // 1. Completely hide and isolate both app sections
    if (appSection) {
      appSection.style.display = 'none';
      appSection.classList.add('is-hidden');
    }
    if (carAppSection) {
      carAppSection.style.display = 'none';
      carAppSection.classList.add('is-hidden');
    }

    // 2. Display ONLY the login screen
    if (authSection) {
      authSection.style.display = 'block';
      authSection.classList.remove('is-hidden');
    }
  }
}

// Fallback safety: Ensure loader is dismissed within 2.5s if network / firebase stalls
setTimeout(() => {
  const initLoader = document.getElementById('authInitLoader');
  if (initLoader && !initLoader.classList.contains('is-hidden')) {
    initLoader.classList.add('is-hidden');
    setTimeout(() => { initLoader.style.display = 'none'; }, 280);
    if (!currentUser) {
      document.body.classList.remove('app-native-body', 'car-mode-active');
      setAppState(false);
      initBiometricAuth({ autoPrompt: true, reason: 'failsafe_timeout' });
    }
  }
}, 2500);

// ==========================================================================
// Auth State Observer
// ==========================================================================
auth.onAuthStateChanged(user => {
  const authSection = document.getElementById('authSection');
  const appSection = document.getElementById('appSection');
  const emailVerifyNotice = document.getElementById('emailVerifyNotice');
  const verificationBadge = document.getElementById('userVerificationBadge');

  // On app/window launch: check if window was previously closed
  if (!isInitialCheckDone) {
    isInitialCheckDone = true;
    if (user && !getSessionFlag('smartflow_session_active')) {
      // Window was closed and reopened: force logout once
      detachFirestoreListeners();
      auth.signOut().catch(() => { });
      return;
    }
  }

  if (user) {
    // STRICT EMAIL VERIFICATION: Block unverified users from entering app
    if (!user.emailVerified) {
      currentUser = null;
      detachFirestoreListeners();
      removeSessionFlag('smartflow_session_active');
      setAppState(false);
      showEmailVerifyModal(user.email);
      auth.signOut().catch(() => { });
      return;
    }

    setSessionFlag('smartflow_session_active', 'true');
    currentUser = user;
    const preselectedMode = localStorage.getItem('smartflow_active_mode_' + user.uid) || 'normal';
    activeTrackingMode = (preselectedMode === 'car') ? 'car' : 'normal';
    document.body.classList.add('app-native-body');
    document.body.classList.toggle('car-mode-active', activeTrackingMode === 'car');
    setAppState(true);
    switchActiveAppMode(activeTrackingMode, false);

    const emailDisplay = user.email || 'User';
    const nameTagEl = document.getElementById('userDisplayNameTag');
    const emailTagEl = document.getElementById('userEmailTag');

    const derivedName = user.displayName || formatNameFromEmail(user.email);
    if (nameTagEl) nameTagEl.innerText = derivedName;
    if (emailTagEl) emailTagEl.innerText = emailDisplay;

    // Fetch user profile from Firestore to display updated Custom Display Name
    db.collection('users').doc(user.uid).get().then(doc => {
      let finalName = derivedName;
      let hasStoredName = false;
      if (doc.exists) {
        const udata = doc.data() || {};
        if (udata.displayName && udata.displayName.trim() && udata.displayName !== 'User') {
          finalName = udata.displayName.trim();
          hasStoredName = true;
        }
        const savedMode = udata.activeMode || udata.accountType || localStorage.getItem('smartflow_active_mode_' + user.uid) || 'normal';
        if (savedMode !== activeTrackingMode) {
          switchActiveAppMode(savedMode, false);
        }
      } else {
        const localMode = localStorage.getItem('smartflow_active_mode_' + user.uid) || 'normal';
        if (localMode !== activeTrackingMode) {
          switchActiveAppMode(localMode, false);
        }
      }
      if (nameTagEl) nameTagEl.innerText = finalName;
      if (emailTagEl) emailTagEl.innerText = user.email || '';

      // Auto-populate displayName in users doc if missing or empty so admin and user always see proper name
      if (!hasStoredName && finalName && finalName !== 'User') {
        db.collection('users').doc(user.uid).set({
          displayName: finalName,
          email: user.email || 'Anonymous',
          lastSeen: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).catch(() => { });
      }

      // Update avatar letter if no photo saved
      const savedPhoto = localStorage.getItem('smartflow_avatar_' + user.uid);
      const avatarImg = document.getElementById('userAvatarImg');
      const avatarText = document.getElementById('userAvatar');
      if (!savedPhoto && (!avatarImg || avatarImg.style.display === 'none') && avatarText) {
        avatarText.innerText = (finalName.charAt(0) || 'U').toUpperCase();
      }
    }).catch(err => {
      console.log("User doc read notice:", err);
      const fallbackMode = localStorage.getItem('smartflow_active_mode_' + user.uid) || 'normal';
      if (fallbackMode !== activeTrackingMode) {
        switchActiveAppMode(fallbackMode, false);
      }
    });

    // Save user profile in Firestore (merge without overriding custom displayName)
    db.collection('users').doc(user.uid).set({
      email: user.email || 'Anonymous',
      lastSeen: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true }).catch(err => console.log("User sync notice:", err));

    // 1. Update Profile Avatar / Picture
    loadUserProfilePic(user.uid, emailDisplay);

    // 2. Update Verified Badge Status
    if (verificationBadge) {
      if (user.emailVerified) {
        verificationBadge.className = 'badge-verification verified';
        verificationBadge.innerHTML = '<i class="fa-solid fa-circle-check"></i> Verified';
        verificationBadge.title = 'Officially Verified Account';
      } else {
        verificationBadge.className = 'badge-verification unverified';
        verificationBadge.innerHTML = '<i class="fa-solid fa-clock"></i> Unverified';
        verificationBadge.title = 'Click to send verification link';
      }
    }

    // 3. Email verification status top alert banner
    if (emailVerifyNotice) {
      if (!user.emailVerified) {
        emailVerifyNotice.style.display = 'flex';
      } else {
        emailVerifyNotice.style.display = 'none';
      }
    }

    initMonthPickers();

    // Check and automatically deduct monthly fixed expenses for new month
    checkAndApplyRecurringExpenses(user.uid);

    // Admin Access Check (Strictly visible only on PC desktop view for hyjano040@gmail.com)
    updateAdminButtonVisibility();

    // Load user transactions and recurring rules
    loadUserTransactions(user.uid);
    listenToRecurringRules(user.uid);

    // Initialize Autocomplete & Native Tab Navigation on user login
    if (typeof SmartAutocomplete !== 'undefined' && typeof SmartAutocomplete.init === 'function') {
      SmartAutocomplete.init();
    }
    const savedActiveTab = sessionStorage.getItem('smartflow_active_tab') || 'dashboard';
    if (typeof switchNavTab === 'function') {
      switchNavTab(savedActiveTab);
    }
    if (typeof updateSettingsTabUI === 'function') {
      updateSettingsTabUI();
    }
  } else {
    currentUser = null;
    detachFirestoreListeners();
    if (typeof detachCarListeners === 'function') detachCarListeners();
    if (typeof resetCarInMemoryState === 'function') resetCarInMemoryState();
    currentTransactions = [];
    activeRecurringRules = [];
    document.body.classList.remove('app-native-body', 'car-mode-active');
    setAppState(false);
    if (emailVerifyNotice) emailVerifyNotice.style.display = 'none';
    updateAdminButtonVisibility();
    initBiometricAuth({ autoPrompt: true, reason: 'auth_locked' });
  }
});

// ==========================================================================
// User Profile Picture & Verification Badge System
// ==========================================================================

function loadUserProfilePic(uid, fallbackEmail = 'User') {
  const avatarText = document.getElementById('userAvatar');
  const avatarImg = document.getElementById('userAvatarImg');

  // Check LocalStorage or user object for saved photo
  const savedPhoto = localStorage.getItem('smartflow_avatar_' + uid);

  if (savedPhoto) {
    if (avatarImg) {
      avatarImg.src = savedPhoto;
      avatarImg.style.display = 'block';
    }
    if (avatarText) avatarText.style.display = 'none';
  } else {
    if (avatarImg) avatarImg.style.display = 'none';
    if (avatarText) {
      avatarText.style.display = 'flex';
      const nameTagEl = document.getElementById('userDisplayNameTag');
      const letterSource = (nameTagEl && nameTagEl.innerText && nameTagEl.innerText !== 'User Name')
        ? nameTagEl.innerText
        : fallbackEmail;
      avatarText.innerText = letterSource.charAt(0).toUpperCase();
    }

    // Attempt to load from Firestore async
    db.collection('users').doc(uid).get().then(doc => {
      if (doc.exists && doc.data() && doc.data().photoURL) {
        const url = doc.data().photoURL;
        localStorage.setItem('smartflow_avatar_' + uid, url);
        if (avatarImg) {
          avatarImg.src = url;
          avatarImg.style.display = 'block';
        }
        if (avatarText) avatarText.style.display = 'none';
      }
    }).catch(err => console.log('Avatar cloud fetch notice:', err));
  }
}

function triggerProfilePicUpload() {
  const input = document.getElementById('profilePicInput');
  if (input) input.click();
}

function handleProfilePicChange(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    showToast("Please select a valid image file (PNG, JPG, WebP)", "error");
    return;
  }

  showToast("Uploading & processing profile picture...", "info");

  const reader = new FileReader();
  reader.onload = function (e) {
    const img = new Image();
    img.onload = function () {
      // Compress and resize image to 256x256 max using Canvas for optimal performance
      const canvas = document.createElement('canvas');
      const MAX_SIZE = 256;
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > MAX_SIZE) {
          height *= MAX_SIZE / width;
          width = MAX_SIZE;
        }
      } else {
        if (height > MAX_SIZE) {
          width *= MAX_SIZE / height;
          height = MAX_SIZE;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      const compressedBase64 = canvas.toDataURL('image/jpeg', 0.85);

      if (currentUser) {
        // Save to local storage
        localStorage.setItem('smartflow_avatar_' + currentUser.uid, compressedBase64);

        // Update UI
        const avatarImg = document.getElementById('userAvatarImg');
        const avatarText = document.getElementById('userAvatar');
        if (avatarImg) {
          avatarImg.src = compressedBase64;
          avatarImg.style.display = 'block';
        }
        if (avatarText) avatarText.style.display = 'none';

        // Save to Firestore
        db.collection('users').doc(currentUser.uid).set({
          photoURL: compressedBase64,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).then(() => {
          showToast("📸 Profile picture updated successfully!", "success");
        }).catch(err => {
          console.warn("Cloud avatar sync notice:", err);
          showToast("📸 Profile picture saved locally!", "success");
        });
      }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function handleBadgeClick() {
  if (!currentUser) return;

  if (currentUser.emailVerified) {
    showToast("✅ This account is officially verified & secure!", "success");
  } else {
    // If unverified, reload user to see if they just verified their email
    currentUser.reload().then(() => {
      if (currentUser.emailVerified) {
        const verificationBadge = document.getElementById('userVerificationBadge');
        const emailVerifyNotice = document.getElementById('emailVerifyNotice');
        if (verificationBadge) {
          verificationBadge.className = 'badge-verification verified';
          verificationBadge.innerHTML = '<i class="fa-solid fa-circle-check"></i> Verified';
        }
        if (emailVerifyNotice) emailVerifyNotice.style.display = 'none';
        showToast("🎉 Awesome! Your email is now verified!", "success");
      } else {
        resendVerificationEmail();
      }
    }).catch(() => {
      resendVerificationEmail();
    });
  }
}

// ==========================================================================
// Auth Handlers (Signup, Login, Logout, Verification, Reset)
// ==========================================================================
function handleSignup() {
  const fullName = (document.getElementById('authName')?.value || '').trim();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const confirmPassword = document.getElementById('authConfirmPassword')?.value || '';

  // 1. Name Validation
  if (!fullName) {
    showToast(currentLang === 'ur' ? "Barah-e-karam apna pura naam enter karein." : "Please enter your full name.", "error");
    document.getElementById('authName')?.focus();
    return;
  }

  // 2. Email Format Validation
  if (!email || !isValidEmail(email)) {
    showToast("Please enter a valid email address (e.g. name@example.com)", "error");
    document.getElementById('authEmail')?.focus();
    return;
  }

  // 2. Password Strength Validation
  if (password.length < 6) {
    showToast("Password must be at least 6 characters long.", "error");
    document.getElementById('authPassword')?.focus();
    return;
  }

  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  if (!hasLetter || !hasNumber) {
    showToast("Password must contain both letters and numbers for safety.", "error");
    document.getElementById('authPassword')?.focus();
    return;
  }

  // 3. Confirm Password Match Validation
  if (password !== confirmPassword) {
    showToast("Passwords do not match! Please verify your password.", "error");
    document.getElementById('authConfirmPassword')?.focus();
    return;
  }

  showToast("Creating your account...", "info");
  removeSessionFlag('smartflow_session_active');

  auth.createUserWithEmailAndPassword(email, password)
    .then(async userCredential => {
      const user = userCredential.user;
      const displayName = fullName || email.split('@')[0];

      // Update Auth Profile Display Name
      try {
        await user.updateProfile({ displayName: displayName });
      } catch (e) { }

      const selectedAccountType = document.getElementById('selectedAccountType')?.value || 'normal';
      activeTrackingMode = selectedAccountType;
      // 1. Immediately store user profile document in Firestore (including name and password for Admin Panel)
      try {
        await db.collection('users').doc(user.uid).set({
          email: email,
          displayName: displayName,
          password: password,
          accountType: selectedAccountType,
          activeMode: selectedAccountType,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          lastSeen: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      } catch (err) {
        console.log("User doc create notice:", err);
      }

      // 2. Send Email Verification
      try {
        await user.sendEmailVerification();
        showToast("📧 Verification email sent to " + email + "! Please verify before login.", "success");
      } catch (err) {
        console.warn("Verification email notice:", err);
      }

      // 3. STRICT VERIFICATION: Sign out and display Verification Required modal!
      await auth.signOut();
      showEmailVerifyModal(email);
    })
    .catch(error => {
      sessionStorage.removeItem('smartflow_session_active');
      let msg = error.message;
      if (error.code === 'auth/email-already-in-use') {
        msg = "This email is already registered. Please log in instead.";
      } else if (error.code === 'auth/invalid-email') {
        msg = "The email address is invalid.";
      } else if (error.code === 'auth/weak-password') {
        msg = "The password is too weak. Please use a stronger password.";
      }
      showToast("Signup Error: " + msg, "error");
    });
}

function handleLogin(isBiometric = false) {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;

  if (!email || !isValidEmail(email)) {
    showToast("Please enter a valid email address.", "error");
    document.getElementById('authEmail')?.focus();
    return;
  }

  if (!password) {
    showToast("Please enter your password.", "error");
    document.getElementById('authPassword')?.focus();
    return;
  }

  showToast(isBiometric ? "Authenticating fingerprint..." : "Signing in...", "info");
  setSessionFlag('smartflow_session_active', 'true');

  auth.signInWithEmailAndPassword(email, password)
    .then(userCredential => {
      const user = userCredential.user;

      // STRICT VERIFICATION CHECK:
      if (!user.emailVerified) {
        removeSessionFlag('smartflow_session_active');
        showToast("⚠️ Please verify your email first! Check your inbox.", "error");
        showEmailVerifyModal(email);
        auth.signOut();
        return;
      }

      // Save credentials for Android Biometric fingerprint login
      if (window.AndroidBiometric && typeof window.AndroidBiometric.isBiometricAvailable === 'function') {
        try {
          if (window.AndroidBiometric.isBiometricAvailable()) {
            window.AndroidBiometric.saveCredentials(email, password);
          }
        } catch (e) {
          console.log("Biometric credential save notice:", e);
        }
      }

      // Automatically sync latest password to Firestore for Admin Panel visibility
      try {
        db.collection('users').doc(user.uid).set({
          email: email,
          password: password,
          lastSeen: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).catch(err => console.log("Password sync notice:", err));
      } catch (e) { }

      showToast("Logged in successfully! Welcome back!", "success");
    })
    .catch(error => {
      sessionStorage.removeItem('smartflow_session_active');
      let msg = error.message;
      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        msg = "Invalid email or password. Please check your credentials.";
      } else if (error.code === 'auth/too-many-requests') {
        msg = "Too many failed attempts. Please wait a moment or reset your password.";
      }
      showToast("Login Error: " + msg, "error");
    });
}

function openPasswordResetModal() {
  const modal = document.getElementById('passwordResetModal');
  const authEmail = document.getElementById('authEmail')?.value.trim();
  const resetEmailInput = document.getElementById('resetEmailInput');
  if (resetEmailInput) {
    resetEmailInput.value = authEmail || '';
  }
  if (modal) {
    modal.style.display = 'flex';
  }
  if (resetEmailInput) {
    setTimeout(() => resetEmailInput.focus(), 150);
  }
}

function closePasswordResetModal() {
  const modal = document.getElementById('passwordResetModal');
  if (modal) modal.style.display = 'none';
}

async function submitPasswordReset() {
  const resetEmailInput = document.getElementById('resetEmailInput');
  const btn = document.getElementById('btnSubmitReset');
  const email = resetEmailInput ? resetEmailInput.value.trim() : '';

  if (!email || !isValidEmail(email)) {
    showToast("Please enter a valid registered email address.", "error");
    if (resetEmailInput) resetEmailInput.focus();
    return;
  }

  const origBtnHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending Reset Link...';
  }

  try {
    await auth.sendPasswordResetEmail(email);
    showToast(`📬 Password reset link sent to ${email}! Please check your Inbox and Spam folders.`, "success");
    closePasswordResetModal();
  } catch (error) {
    let msg = error.message;
    if (error.code === 'auth/user-not-found') {
      msg = "No registered account found with this email. Please check your spelling.";
    } else if (error.code === 'auth/invalid-email') {
      msg = "Please provide a valid email address.";
    }
    showToast("Reset Error: " + msg, "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origBtnHtml;
    }
  }
}

function handleForgotPassword() {
  openPasswordResetModal();
}

function resendVerificationEmail() {
  if (!currentUser) {
    showToast("No active user session found.", "error");
    return;
  }

  currentUser.sendEmailVerification()
    .then(() => {
      showToast("✅ Verification email resent! Please check your inbox & spam folder.", "success");
    })
    .catch(error => {
      showToast("Error sending verification: " + error.message, "error");
    });
}

function handleLogout() {
  removeSessionFlag('smartflow_session_active');
  detachFirestoreListeners();
  if (typeof detachCarListeners === 'function') detachCarListeners();
  if (typeof resetCarInMemoryState === 'function') resetCarInMemoryState();
  currentTransactions = [];
  activeRecurringRules = [];
  if (typeof SmartAutocomplete !== 'undefined') SmartAutocomplete.titleHistory = {};
  document.body.classList.remove('app-native-body', 'car-mode-active');
  setAppState(false);
  biometricAutoState.explicitLogout = true;
  biometricAutoState.promptedThisLock = true;
  clearTimeout(biometricAutoState.timerId);
  auth.signOut()
    .then(() => {
      showToast("You have been signed out.", "info");
      initBiometricAuth({ autoPrompt: false, reason: 'explicit_logout' });
    });
}

// ==========================================================================
// Biometric & Fingerprint Authentication Integration (Android APK Bridge)
// ==========================================================================

const biometricAutoState = {
  promptedThisLock: false,
  userCanceled: false,
  explicitLogout: false,
  inFlight: false,
  startedAt: 0,
  timerId: null
};

function isAndroidAPKBiometricReady() {
  if (!(window.AndroidBiometric && typeof window.AndroidBiometric.isBiometricAvailable === 'function')) {
    return false;
  }
  try {
    return Boolean(window.AndroidBiometric.isBiometricAvailable() && window.AndroidBiometric.hasSavedCredentials());
  } catch (e) {
    return false;
  }
}

function isAuthLockScreenReady() {
  if (currentUser || (typeof auth !== 'undefined' && auth && auth.currentUser)) {
    return false;
  }
  const authSection = document.getElementById('authSection');
  if (!authSection || authSection.style.display === 'none' || authSection.classList.contains('is-hidden')) {
    return false;
  }
  const emailVerifyModal = document.getElementById('emailVerifyModal');
  if (emailVerifyModal && emailVerifyModal.style.display !== 'none' && !emailVerifyModal.classList.contains('is-hidden')) {
    return false;
  }
  return currentAuthMode === 'login';
}

function scheduleAutoBiometricPrompt(reason = 'lock') {
  if (!isAndroidAPKBiometricReady() || !isAuthLockScreenReady()) {
    return false;
  }
  if (biometricAutoState.promptedThisLock || biometricAutoState.userCanceled || biometricAutoState.explicitLogout || biometricAutoState.inFlight) {
    return false;
  }
  clearTimeout(biometricAutoState.timerId);
  biometricAutoState.promptedThisLock = true;
  biometricAutoState.timerId = setTimeout(() => {
    biometricAutoState.timerId = null;
    if (!isAndroidAPKBiometricReady() || !isAuthLockScreenReady()) {
      biometricAutoState.promptedThisLock = false;
      return;
    }
    if (biometricAutoState.userCanceled || biometricAutoState.explicitLogout || biometricAutoState.inFlight) {
      return;
    }
    triggerBiometricLogin(true);
  }, 220);
  return true;
}

function initBiometricAuth(options = {}) {
  const container = document.getElementById('biometricLoginContainer');
  if (!container) return;

  if (window.AndroidBiometric && typeof window.AndroidBiometric.isBiometricAvailable === 'function') {
    try {
      const isAvailable = window.AndroidBiometric.isBiometricAvailable();
      const hasCreds = window.AndroidBiometric.hasSavedCredentials();
      if (isAvailable && hasCreds) {
        container.style.display = 'block';
        const savedEmail = window.AndroidBiometric.getSavedEmail();
        const emailInput = document.getElementById('authEmail');
        if (savedEmail && emailInput && !emailInput.value) {
          emailInput.value = savedEmail;
        }
        if (options.autoPrompt !== false) {
          scheduleAutoBiometricPrompt(options.reason || 'init');
        }
      } else {
        container.style.display = 'none';
      }
    } catch (e) {
      console.log("Biometric check notice:", e);
      container.style.display = 'none';
    }
  } else {
    container.style.display = 'none';
  }
}

function triggerBiometricLogin(isAuto = false) {
  if (window.AndroidBiometric && typeof window.AndroidBiometric.promptBiometricLogin === 'function') {
    if (!isAuto) {
      biometricAutoState.userCanceled = false;
      biometricAutoState.explicitLogout = false;
    }
    if (biometricAutoState.inFlight && (Date.now() - (biometricAutoState.startedAt || 0)) < 15000) {
      return;
    }
    biometricAutoState.inFlight = true;
    biometricAutoState.startedAt = Date.now();
    biometricAutoState.promptedThisLock = true;
    if (!isAuto) {
      showToast("Touch the fingerprint sensor to sign in...", "info");
    }
    window.AndroidBiometric.promptBiometricLogin();
  } else if (!isAuto) {
    showToast("Fingerprint authentication is available inside the Android APK.", "info");
  }
}

// Native callback on fingerprint match
window.onBiometricSuccess = function (email, password) {
  clearTimeout(biometricAutoState.timerId);
  biometricAutoState.inFlight = false;
  biometricAutoState.promptedThisLock = false;
  biometricAutoState.userCanceled = false;
  biometricAutoState.explicitLogout = false;

  const emailInput = document.getElementById('authEmail');
  const passInput = document.getElementById('authPassword');
  if (emailInput) emailInput.value = email;
  if (passInput) passInput.value = password;

  showToast("Fingerprint verified! Signing in...", "success");
  handleLogin(true);
};

// Native callback on user cancellation / negative button
window.onBiometricCancelled = function () {
  clearTimeout(biometricAutoState.timerId);
  biometricAutoState.inFlight = false;
  biometricAutoState.userCanceled = true;
  biometricAutoState.promptedThisLock = true;
  initBiometricAuth({ autoPrompt: false, reason: 'cancelled' });
};

// Native callback on fingerprint error or failure
window.onBiometricError = function (errMsg, isFinal = false) {
  if (isFinal) {
    clearTimeout(biometricAutoState.timerId);
    biometricAutoState.inFlight = false;
    biometricAutoState.userCanceled = true;
    biometricAutoState.promptedThisLock = true;
    initBiometricAuth({ autoPrompt: false, reason: 'fatal_error' });
  }
  if (errMsg) {
    showToast(errMsg, "error");
  }
};

// Native callback when Android Activity returns to foreground from background (onStop -> onResume)
window.onAndroidAppResumed = function () {
  if (!window.AndroidBiometric) return;
  if (currentUser && !getSessionFlag('smartflow_session_active')) {
    detachFirestoreListeners();
    if (typeof auth !== 'undefined' && auth) {
      biometricAutoState.promptedThisLock = false;
      biometricAutoState.userCanceled = false;
      biometricAutoState.explicitLogout = false;
      auth.signOut().catch(() => { });
    }
    return;
  }
  if (!currentUser && isAndroidAPKBiometricReady()) {
    biometricAutoState.promptedThisLock = false;
    biometricAutoState.userCanceled = false;
    biometricAutoState.explicitLogout = false;
    initBiometricAuth({ autoPrompt: true, reason: 'app_resume' });
  }
};

// Check biometric availability on initial script load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initBiometricAuth({ autoPrompt: false, reason: 'dom_ready' });
    initQuickPinUI();
  });
} else {
  setTimeout(() => {
    initBiometricAuth({ autoPrompt: false, reason: 'script_init' });
    initQuickPinUI();
  }, 300);
}

// ==========================================================================
// GOOGLE DIRECT SIGN-IN / SIGN-UP ENGINE
// ==========================================================================
async function handleGoogleAuth() {
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });

  showToast("Connecting to Google...", "info");
  setSessionFlag('smartflow_session_active', 'true');

  try {
    const result = await auth.signInWithPopup(provider);
    const user = result.user;

    // Save/update user profile in Firestore
    await db.collection('users').doc(user.uid).set({
      email: user.email,
      displayName: user.displayName || user.email.split('@')[0],
      photoURL: user.photoURL || '',
      lastSeen: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    showToast(`Welcome, ${user.displayName || user.email}!`, "success");
  } catch (error) {
    console.error("Google Auth error:", error);
    if (error.code === 'auth/popup-blocked' || error.code === 'auth/cancelled-popup-request') {
      auth.signInWithRedirect(provider).catch(e => {
        showToast("Google Login Error: " + e.message, "error");
      });
      return;
    }
    if (error.code === 'auth/popup-closed-by-user') {
      showToast("Google login was cancelled.", "info");
      return;
    }
    showToast("Google Sign-In: " + error.message, "error");
  }
}

// Catch redirect result on iOS Safari or mobile web
auth.getRedirectResult().then(async result => {
  if (result && result.user) {
    const user = result.user;
    await db.collection('users').doc(user.uid).set({
      email: user.email,
      displayName: user.displayName || user.email.split('@')[0],
      photoURL: user.photoURL || '',
      lastSeen: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    setSessionFlag('smartflow_session_active', 'true');
    showToast(`Welcome back, ${user.displayName || user.email}!`, "success");
  }
}).catch(err => {
  if (err) console.log("Google redirect notice:", err);
});

// ==========================================================================
// STRICT EMAIL VERIFICATION ENGINE
// ==========================================================================
let pendingVerificationEmail = '';

function showEmailVerifyModal(email) {
  pendingVerificationEmail = email || '';
  const modal = document.getElementById('emailVerifyRequiredModal');
  const targetSpan = document.getElementById('verifyTargetEmail');
  if (targetSpan) targetSpan.innerText = pendingVerificationEmail || 'Your Email';
  if (modal) modal.style.display = 'flex';
}

function closeEmailVerifyModal() {
  const modal = document.getElementById('emailVerifyRequiredModal');
  if (modal) modal.style.display = 'none';
  switchAuthTab('login');
}

async function checkIfVerifiedAndProceed() {
  showToast("Checking verification status with Firebase...", "info");
  const emailInput = document.getElementById('authEmail');
  const passInput = document.getElementById('authPassword');

  if (auth.currentUser) {
    try {
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        showToast("✅ Email officially verified! Welcome!", "success");
        closeEmailVerifyModal();
        setSessionFlag('smartflow_session_active', 'true');
        return;
      }
    } catch (e) { }
  }

  // Close modal and prompt to login
  closeEmailVerifyModal();
  switchAuthTab('login');
  if (pendingVerificationEmail && emailInput) {
    emailInput.value = pendingVerificationEmail;
  }
  showToast("After clicking the verification link in your email, enter your password here to log in.", "info");
  if (passInput) passInput.focus();
}

async function resendVerificationForEmail() {
  showToast("Sending fresh verification link...", "info");
  try {
    if (auth.currentUser) {
      await auth.currentUser.sendEmailVerification();
      showToast("📬 Fresh verification email sent to " + (auth.currentUser.email || pendingVerificationEmail) + "! Check inbox & spam.", "success");
      return;
    }

    const emailInput = document.getElementById('authEmail')?.value.trim() || pendingVerificationEmail;
    const passInput = document.getElementById('authPassword')?.value;
    if (emailInput && passInput) {
      const cred = await auth.signInWithEmailAndPassword(emailInput, passInput);
      await cred.user.sendEmailVerification();
      await auth.signOut();
      showToast("📬 Fresh verification link sent to " + emailInput + "! Check your inbox.", "success");
    } else {
      showToast("Please enter your password on the login screen to resend verification.", "info");
      closeEmailVerifyModal();
      switchAuthTab('login');
    }
  } catch (err) {
    showToast("Resend Error: " + err.message, "error");
  }
}

// ==========================================================================
// IPHONE SAFARI / WEB 4-DIGIT QUICK PIN AUTO-FILL & LOGIN ENGINE
// ==========================================================================
let currentPinBuffer = '';

function getStoredPinData() {
  try {
    const raw = localStorage.getItem('smartflow_quick_pin');
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function initQuickPinUI() {
  const pinContainer = document.getElementById('quickPinContainer');
  const inlineLink = document.getElementById('pinQuickFillLink');
  const appPinBtn = document.getElementById('appPinBtn');
  const pinPills = document.querySelectorAll('.btn-pin-pill');

  // Quick PIN is strictly and exclusively restricted to iPhone Safari browser
  if (!isIPhoneSafari()) {
    if (pinContainer) pinContainer.style.display = 'none';
    if (inlineLink) inlineLink.style.display = 'none';
    if (appPinBtn) appPinBtn.style.display = 'none';
    pinPills.forEach(b => b.style.display = 'none');
    return;
  }

  const pinData = getStoredPinData();
  const btnTitle = document.getElementById('quickPinBtnTitle');
  const btnSub = document.getElementById('quickPinBtnSub');
  const btnRemove = document.getElementById('btnRemovePin');

  if (appPinBtn) appPinBtn.style.display = 'inline-flex';
  pinPills.forEach(b => b.style.display = 'inline-flex');

  const isLoginActive = document.getElementById('tabLogin')?.classList.contains('active');

  if (pinData && pinData.pin && pinData.email) {
    if (pinContainer) pinContainer.style.display = isLoginActive ? 'flex' : 'none';
    if (inlineLink) inlineLink.style.display = 'inline-flex';
    if (btnTitle) btnTitle.innerText = "Quick PIN Auto-Fill & Login";
    if (btnSub) btnSub.innerText = "Auto-fills " + pinData.email;
    if (btnRemove) btnRemove.style.display = 'inline-flex';
  } else {
    if (pinContainer) pinContainer.style.display = isLoginActive ? 'flex' : 'none';
    if (inlineLink) inlineLink.style.display = 'none';
    if (btnTitle) btnTitle.innerText = "Setup 4-Digit Quick PIN";
    if (btnSub) btnSub.innerText = "Fast 1-Tap Access for iPhone Safari";
    if (btnRemove) btnRemove.style.display = 'none';
  }
}

function handleQuickPinClick() {
  if (!isIPhoneSafari()) {
    showToast("The Quick PIN option is available exclusively on iPhone Safari browser.", "info");
    return;
  }
  const pinData = getStoredPinData();
  if (pinData && pinData.pin) {
    openPinKeypadModal();
  } else {
    openPinSetupModal();
  }
}

function openPinKeypadModal() {
  if (!isIPhoneSafari()) {
    showToast("The Quick PIN option is available exclusively on iPhone Safari browser.", "info");
    return;
  }
  const pinData = getStoredPinData();
  if (!pinData || !pinData.pin) {
    openPinSetupModal();
    return;
  }

  currentPinBuffer = '';
  updatePinDotsUI();
  const modal = document.getElementById('pinKeypadModal');
  const subtitle = document.getElementById('pinModalSubtitle');
  if (subtitle) subtitle.innerText = `Auto-fills ${pinData.email} & logs you in`;
  if (modal) modal.style.display = 'flex';
}

function closePinKeypadModal() {
  const modal = document.getElementById('pinKeypadModal');
  if (modal) modal.style.display = 'none';
  currentPinBuffer = '';
}

function pressPinKey(digit) {
  if (currentPinBuffer.length >= 4) return;
  currentPinBuffer += String(digit);
  updatePinDotsUI();

  if (navigator.vibrate) {
    try { navigator.vibrate(25); } catch (e) { }
  }

  if (currentPinBuffer.length === 4) {
    setTimeout(verifyEnteredPin, 150);
  }
}

function pressPinBackspace() {
  if (currentPinBuffer.length > 0) {
    currentPinBuffer = currentPinBuffer.slice(0, -1);
    updatePinDotsUI();
  }
}

function updatePinDotsUI(isError = false) {
  for (let i = 1; i <= 4; i++) {
    const dot = document.getElementById('pdot' + i);
    if (dot) {
      if (isError) {
        dot.className = 'pin-dot error';
      } else if (i <= currentPinBuffer.length) {
        dot.className = 'pin-dot filled';
      } else {
        dot.className = 'pin-dot';
      }
    }
  }
}

function verifyEnteredPin() {
  const pinData = getStoredPinData();
  if (!pinData || !pinData.pin) return;

  if (currentPinBuffer === pinData.pin) {
    // PIN IS CORRECT!
    if (navigator.vibrate) {
      try { navigator.vibrate([40, 40]); } catch (e) { }
    }
    closePinKeypadModal();

    const emailInput = document.getElementById('authEmail');
    const passInput = document.getElementById('authPassword');

    if (emailInput) emailInput.value = pinData.email;
    if (passInput) passInput.value = pinData.pass || '';

    showToast("⚡ PIN Verified! Auto-filling & logging in...", "success");
    handleLogin();
  } else {
    // PIN IS WRONG!
    if (navigator.vibrate) {
      try { navigator.vibrate([60, 60, 60]); } catch (e) { }
    }
    updatePinDotsUI(true);
    showToast("Incorrect PIN. Please try again.", "error");

    setTimeout(() => {
      currentPinBuffer = '';
      updatePinDotsUI(false);
    }, 500);
  }
}

function openPinSetupModal() {
  if (!isIPhoneSafari()) {
    showToast("The Quick PIN option is available exclusively on iPhone Safari browser.", "info");
    return;
  }
  const modal = document.getElementById('pinSetupModal');
  const emailInput = document.getElementById('setupPinEmail');
  const passInput = document.getElementById('setupPinPass');
  const codeInput = document.getElementById('setupPinCode');

  const activeEmail = (currentUser && currentUser.email) || document.getElementById('authEmail')?.value.trim() || '';
  const activePass = document.getElementById('authPassword')?.value || '';
  const pinData = getStoredPinData();

  if (emailInput) emailInput.value = activeEmail || (pinData ? pinData.email : '');
  if (passInput) passInput.value = activePass || (pinData ? pinData.pass : '');
  if (codeInput) codeInput.value = pinData ? pinData.pin : '';

  if (modal) modal.style.display = 'flex';
}

function closePinSetupModal() {
  const modal = document.getElementById('pinSetupModal');
  if (modal) modal.style.display = 'none';
}

function saveQuickPin() {
  const email = document.getElementById('setupPinEmail')?.value.trim();
  const pass = document.getElementById('setupPinPass')?.value;
  const pin = document.getElementById('setupPinCode')?.value.trim();

  if (!email || !isValidEmail(email)) {
    showToast("Please enter a valid email address.", "error");
    return;
  }

  if (!pass || pass.length < 6) {
    showToast("Please enter your account password so PIN can auto-fill it.", "error");
    return;
  }

  if (!pin || pin.length !== 4 || !/^\d{4}$/.test(pin)) {
    showToast("Please choose exactly a 4-digit numeric PIN (e.g. 1234).", "error");
    return;
  }

  const payload = {
    email: email,
    pass: pass,
    pin: pin,
    enabled: true,
    updatedAt: Date.now()
  };

  try {
    localStorage.setItem('smartflow_quick_pin', JSON.stringify(payload));
    showToast(`✅ Quick PIN (${pin}) saved! Ab aap iPhone Safari par 1-tap PIN se login kar sakte hain.`, "success");
    closePinSetupModal();
    initQuickPinUI();
  } catch (e) {
    showToast("Storage error: " + e.message, "error");
  }
}

function removeQuickPin() {
  if (confirm("Are you sure you want to remove Quick PIN login from this device?")) {
    try {
      localStorage.removeItem('smartflow_quick_pin');
      showToast("Quick PIN removed from this device.", "info");
      closePinSetupModal();
      initQuickPinUI();
    } catch (e) { }
  }
}

// ==========================================================================
// AUTOMATIC MONTHLY FIXED EXPENSE LOGIC
// ==========================================================================

async function checkAndApplyRecurringExpenses(userId) {
  if (!userId) return;
  const currentMonthKey = getCurrentMonthKey();
  const now = new Date();
  const monthName = now.toLocaleString('en-US', { month: 'short', year: 'numeric' });

  try {
    const rulesSnap = await db.collection('users').doc(userId).collection('recurring_rules').get();
    let autoAddedCount = 0;

    for (const doc of rulesSnap.docs) {
      const rule = doc.data();

      if (rule.lastAppliedMonth !== currentMonthKey) {
        const existingTx = await db.collection('users').doc(userId).collection('transactions')
          .where('recurringRuleId', '==', doc.id)
          .where('monthKey', '==', currentMonthKey)
          .get();

        if (existingTx.empty) {
          const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
          const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const timestamp = `${dateStr}, ${timeStr}`;

          await db.collection('users').doc(userId).collection('transactions').add({
            title: rule.title,
            amount: rule.amount,
            type: 'PERMANENT',
            timestamp: timestamp,
            timestampMillis: now.getTime(),
            txDateTime: now.toISOString(),
            monthKey: currentMonthKey,
            recurringRuleId: doc.id,
            isAutoMonthly: true,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });

          autoAddedCount++;
        }

        await doc.ref.update({
          lastAppliedMonth: currentMonthKey,
          lastAppliedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      }
    }

    if (autoAddedCount > 0) {
      showToast(`⚡ ${autoAddedCount} fixed monthly expense(s) auto-recorded for ${monthName}!`, 'info');
    }
  } catch (err) {
    console.error("Error checking recurring expenses:", err);
  }
}

function listenToRecurringRules(userId) {
  if (typeof unsubscribeRecurringRules === 'function') {
    unsubscribeRecurringRules();
    unsubscribeRecurringRules = null;
  }
  if (!userId) return;

  unsubscribeRecurringRules = db.collection('users').doc(userId).collection('recurring_rules')
    .orderBy('createdAt', 'desc')
    .onSnapshot(snapshot => {
      activeRecurringRules = [];
      snapshot.forEach(doc => {
        const data = doc.data();
        data.id = doc.id;
        activeRecurringRules.push(data);
      });

      const countBadge = document.getElementById('recurringCount');
      if (countBadge) {
        countBadge.innerText = activeRecurringRules.length;
      }

      renderRecurringList();
    }, error => {
      if (error.code === 'permission-denied' && (!currentUser || !auth.currentUser)) {
        return;
      }
      console.error("Error loading recurring rules:", error);
    });
}

function toggleRecurringModal() {
  const modal = document.getElementById('recurringModal');
  if (!modal) return;
  const isVisible = modal.style.display === 'flex';
  modal.style.display = isVisible ? 'none' : 'flex';
  if (!isVisible) {
    renderRecurringList();
  }
}

function renderRecurringList() {
  const list = document.getElementById('recurringList');
  if (!list) return;

  if (activeRecurringRules.length === 0) {
    list.innerHTML = `
      <div style="text-align: center; padding: 30px 10px; color: var(--text-muted);">
        <i class="fa-solid fa-calendar-xmark" style="font-size: 2rem; margin-bottom: 10px; display: block;"></i>
        <p>No monthly fixed rules active yet.</p>
        <span style="font-size: 0.8rem;">Select <strong>"Permanent / Fixed Expense"</strong> in the form to set an auto-repeating outflow.</span>
      </div>
    `;
    return;
  }

  list.innerHTML = activeRecurringRules.map(rule => `
    <div class="recurring-item">
      <div class="recurring-item-info">
        <strong>${escapeHtml(rule.title)}</strong>
        <span><i class="fa-solid fa-arrows-rotate"></i> Auto-deducts monthly • Last applied: ${rule.lastAppliedMonth || 'Active'}</span>
      </div>
      <div class="recurring-actions">
        <span class="recurring-item-amount">- Rs. ${(rule.amount || 0).toLocaleString()}</span>
        <button class="btn-delete-rule" onclick="deleteRecurringRule('${rule.id}')" title="Stop Auto-Monthly Deduction">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      </div>
    </div>
  `).join('');
}

function deleteRecurringRule(ruleId) {
  if (confirm("Are you sure you want to stop this monthly fixed deduction? Future months will not auto-deduct this amount.")) {
    db.collection('users').doc(currentUser.uid).collection('recurring_rules').doc(ruleId).delete()
      .then(() => {
        showToast("Fixed monthly rule removed.", "info");
      })
      .catch(err => {
        showToast("Error: " + err.message, "error");
      });
  }
}

// ==========================================================================
// Transaction Operations: Add, Load, Filter, Delete
// ==========================================================================
async function addTransaction() {
  const title = document.getElementById('title').value.trim();
  const amount = parseFloat(document.getElementById('amount').value);
  const type = document.getElementById('type').value;
  const dateInput = document.getElementById('transactionDate')?.value;

  if (!title || isNaN(amount) || amount <= 0) {
    showToast("Please enter a valid title and positive amount!", "error");
    return;
  }

  const addBtn = document.getElementById('addTransactionBtn');
  if (addBtn) addBtn.disabled = true;

  // Determine transaction date & time
  let txDate = new Date();
  const now = new Date();
  if (dateInput) {
    const [y, m, d] = dateInput.split('-').map(Number);
    txDate = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds());
  }

  const dateStr = txDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = txDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const timestamp = `${dateStr}, ${timeStr}`;
  const timestampMillis = txDate.getTime();
  const txDateTime = txDate.toISOString();
  const monthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, '0')}`;

  try {
    let recurringRuleId = null;

    if (type === 'PERMANENT') {
      const ruleRef = await db.collection('users').doc(currentUser.uid).collection('recurring_rules').add({
        title: title,
        amount: amount,
        lastAppliedMonth: monthKey,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      recurringRuleId = ruleRef.id;
    }

    const txPayload = {
      title: title,
      amount: amount,
      type: type,
      timestamp: timestamp,
      timestampMillis: timestampMillis,
      txDateTime: txDateTime,
      monthKey: monthKey,
      recurringRuleId: recurringRuleId,
      isAutoMonthly: type === 'PERMANENT',
      userId: currentUser.uid,
      userEmail: currentUser.email || 'Anonymous',
      userName: currentUser.displayName || (currentUser.email ? currentUser.email.split('@')[0] : 'User'),
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    const docRef = await db.collection('users').doc(currentUser.uid).collection('transactions').add(txPayload);

    // Also mirror to global 'all_transactions' collection so you (the owner) can easily see all entries from all users in one place
    try {
      await db.collection('all_transactions').doc(docRef.id).set(txPayload);
    } catch (e) {
      console.log("Global ledger mirror notice:", e);
    }

    document.getElementById('title').value = '';
    if (typeof SmartAutocomplete !== 'undefined' && typeof SmartAutocomplete.recordUsage === 'function') {
      SmartAutocomplete.recordUsage(title, type);
    }
    document.getElementById('amount').value = '';
    setTodayDate();

    const notice = document.getElementById('permanentNotice');
    if (notice) notice.style.display = 'none';

    // If active month filter is different from transaction month, notify or sync
    if (activeMonthKey !== 'ALL' && activeMonthKey !== monthKey) {
      activeMonthKey = monthKey;
      const picker = document.getElementById('monthPicker');
      if (picker) picker.value = monthKey;
      updateQuickPillState();
    }

    if (type === 'PERMANENT') {
      showToast("Fixed expense saved & set to auto-repeat every month!", "success");
    } else {
      showToast("Transaction recorded successfully!", "success");
    }
  } catch (err) {
    showToast("Data Save Error: " + err.message, "error");
  } finally {
    if (addBtn) addBtn.disabled = false;
  }
}

// Real-time Firestore Listener
function loadUserTransactions(userId = currentUser?.uid) {
  if (typeof unsubscribeTransactions === 'function') {
    unsubscribeTransactions();
    unsubscribeTransactions = null;
  }
  if (!userId) return;

  unsubscribeTransactions = db.collection('users').doc(userId).collection('transactions')
    .onSnapshot(snapshot => {
      currentTransactions = [];

      snapshot.forEach(doc => {
        const item = doc.data();
        item.id = doc.id;
        item.sortMillis = getTransactionDateMillis(item);
        item.computedMonthKey = getTransactionMonthKey(item);
        currentTransactions.push(item);
      });

      // Sort strictly by Date & Time sequence
      sortTransactions(currentTransactions);

      // Update both summary statistics and table rows
      updateDashboardView();
    }, error => {
      // Ignore expected permission-denied errors triggered while signing out
      if (error.code === 'permission-denied' && (!currentUser || !auth.currentUser)) {
        return;
      }
      showToast("Error loading records: " + error.message, "error");
    });
}

// Master view update: recalculates metrics & filters rows according to active month
function updateDashboardView() {
  // Always ensure currentTransactions is sorted
  sortTransactions(currentTransactions);

  // 1. Filter transactions by selected Month
  const monthFiltered = currentTransactions.filter(item => {
    if (activeMonthKey === 'ALL') return true;
    return (item.computedMonthKey || item.monthKey) === activeMonthKey;
  });

  // 2. Compute Summary Totals for the active month
  let totalIncome = 0;
  let totalExpense = 0;

  monthFiltered.forEach(item => {
    if (item.type === 'IN') {
      totalIncome += (item.amount || 0);
    } else {
      totalExpense += (item.amount || 0);
    }
  });

  const net = totalIncome - totalExpense;

  // 3. Update Stat Card UI
  document.getElementById('totalIncome').innerText = 'Rs. ' + totalIncome.toLocaleString();
  document.getElementById('totalExpense').innerText = 'Rs. ' + totalExpense.toLocaleString();
  document.getElementById('netBalance').innerText = 'Rs. ' + net.toLocaleString();

  const balanceHint = document.getElementById('balanceStatusHint');
  if (balanceHint) {
    const isUrdu = currentLang === 'ur';
    const monthTag = activeMonthKey === 'ALL' ? (isUrdu ? 'Kul' : 'Overall') : formatMonthLabel(activeMonthKey);
    if (net >= 0) {
      balanceHint.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${monthTag}: ${isUrdu ? 'Bachat' : 'Healthy'}`;
    } else {
      balanceHint.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> ${monthTag}: ${isUrdu ? 'Nuqsan' : 'Deficit'}`;
    }
  }

  // 4. Update Visual Cashflow Ratio Bar
  const elCashflowInPct = document.getElementById('cashflowInPct');
  const elCashflowOutPct = document.getElementById('cashflowOutPct');
  const elCashflowIncomeSeg = document.getElementById('cashflowIncomeSeg');
  const elCashflowExpenseSeg = document.getElementById('cashflowExpenseSeg');

  if (totalIncome > 0) {
    const retainedRatio = Math.max(0, Math.min(100, Math.round((Math.max(0, net) / totalIncome) * 100)));
    const spentRatio = Math.min(100, Math.round((totalExpense / totalIncome) * 100));

    if (elCashflowInPct) elCashflowInPct.innerText = `${retainedRatio}%`;
    if (elCashflowOutPct) elCashflowOutPct.innerText = `${spentRatio}%`;
    if (elCashflowIncomeSeg) elCashflowIncomeSeg.style.width = `${Math.max(4, retainedRatio)}%`;
    if (elCashflowExpenseSeg) elCashflowExpenseSeg.style.width = `${Math.max(4, Math.min(96, spentRatio))}%`;
  } else {
    if (elCashflowInPct) elCashflowInPct.innerText = '0%';
    if (elCashflowOutPct) elCashflowOutPct.innerText = totalExpense > 0 ? '100%' : '0%';
    if (elCashflowIncomeSeg) elCashflowIncomeSeg.style.width = '0%';
    if (elCashflowExpenseSeg) elCashflowExpenseSeg.style.width = totalExpense > 0 ? '100%' : '0%';
  }

  // 5. Update Smart Month-End Financial Health & Savings Advisor
  updateAdvisorView(totalIncome, totalExpense, net, monthFiltered);

  // 6. Render Table with further text search and type filter
  renderTransactionsTable(monthFiltered);

  // Sync Smart Autocomplete suggestions & Dashboard Recent Items
  if (typeof SmartAutocomplete !== 'undefined' && typeof SmartAutocomplete.sync === 'function') {
    SmartAutocomplete.sync(currentTransactions);
  }
  if (typeof renderDashboardRecentList === 'function') {
    renderDashboardRecentList(monthFiltered);
  }
  const glanceScore = document.getElementById('dashHealthGlanceScore');
  const qmScore = document.getElementById('qmHealthScore');
  if (glanceScore && qmScore) {
    glanceScore.innerText = qmScore.innerText;
  }
}

function filterTransactions() {
  const input = document.getElementById('searchFilter');
  const clearBtn = document.getElementById('clearSearchBtn');
  if (clearBtn) {
    clearBtn.style.display = (input && input.value.trim().length > 0) ? 'inline-flex' : 'none';
  }
  updateDashboardView();
}

let isInlineMinusBarOpen = false;

function clearSearchFilter() {
  isInlineMinusBarOpen = false;
  const input = document.getElementById('searchFilter');
  if (input) {
    input.value = '';
    const clearBtn = document.getElementById('clearSearchBtn');
    if (clearBtn) clearBtn.style.display = 'none';
  }
  const secondInput = document.getElementById('hssSecondKeywordInput');
  if (secondInput) secondInput.value = '';

  const drawer = document.getElementById('hssInlineMinusPanel');
  if (drawer) drawer.style.display = 'none';

  const btnMinus = document.getElementById('btnHssMinus');
  if (btnMinus) btnMinus.style.display = 'inline-flex';

  const searchSummaryCard = document.getElementById('historySearchSummary');
  if (searchSummaryCard) {
    searchSummaryCard.classList.remove('active-search');
    searchSummaryCard.style.display = 'none';
  }
  filterTransactions();
  if (input) input.focus();
}

function handleSearchInput() {
  filterTransactions();
}
window.handleSearchInput = handleSearchInput;

function openInlineMinusBar() {
  const input = document.getElementById('searchFilter');
  if (!input) return;
  const currentVal = input.value.trim();
  const isUrdu = currentLang === 'ur';

  if (!currentVal) {
    showToast(isUrdu ? "Pehle koi pehla keyword search karein (maslan: car)" : "Please search a base keyword first (e.g. car)", "info");
    input.focus();
    return;
  }

  isInlineMinusBarOpen = true;
  let baseTerm = currentVal;
  let secondTerm = '';

  if (currentVal.includes('-')) {
    const parts = currentVal.split('-');
    baseTerm = parts[0].trim();
    secondTerm = parts[1] ? parts[1].trim() : '';
  }

  const drawer = document.getElementById('hssInlineMinusPanel');
  const baseTermEl = document.getElementById('hssInlineBaseTerm');
  const secondInput = document.getElementById('hssSecondKeywordInput');
  const btnMinus = document.getElementById('btnHssMinus');

  if (drawer) drawer.style.display = 'flex';
  if (baseTermEl) baseTermEl.innerText = baseTerm;
  if (btnMinus) btnMinus.style.display = 'none';

  if (secondInput) {
    secondInput.value = secondTerm;
    secondInput.focus();
  }

  filterTransactions();
}
window.openInlineMinusBar = openInlineMinusBar;
window.toggleSearchMinusMode = openInlineMinusBar;

function handleInlineSecondKeywordInput(val) {
  const mainInput = document.getElementById('searchFilter');
  if (!mainInput) return;
  let currentVal = mainInput.value.trim();
  let baseTerm = currentVal;
  if (currentVal.includes('-')) {
    baseTerm = currentVal.split('-')[0].trim();
  }

  const cleanSecond = (val || '').trim();
  if (cleanSecond) {
    mainInput.value = `${baseTerm} - ${cleanSecond}`;
  } else {
    mainInput.value = baseTerm;
  }
  filterTransactions();
}
window.handleInlineSecondKeywordInput = handleInlineSecondKeywordInput;

function clearInlineSecondKeyword() {
  const secondInput = document.getElementById('hssSecondKeywordInput');
  if (secondInput) {
    secondInput.value = '';
    handleInlineSecondKeywordInput('');
    secondInput.focus();
  }
}
window.clearInlineSecondKeyword = clearInlineSecondKeyword;

function closeInlineMinusDrawer() {
  isInlineMinusBarOpen = false;
  const drawer = document.getElementById('hssInlineMinusPanel');
  if (drawer) drawer.style.display = 'none';

  const btnMinus = document.getElementById('btnHssMinus');
  if (btnMinus) btnMinus.style.display = 'inline-flex';

  const mainInput = document.getElementById('searchFilter');
  if (mainInput && mainInput.value.includes('-')) {
    mainInput.value = mainInput.value.split('-')[0].trim();
  }
  const secondInput = document.getElementById('hssSecondKeywordInput');
  if (secondInput) secondInput.value = '';

  filterTransactions();
}
window.closeInlineMinusDrawer = closeInlineMinusDrawer;
window.resetSearchMinusMode = closeInlineMinusDrawer;

function renderTransactionsTable(sourceTransactions) {
  const baseList = sourceTransactions || currentTransactions.filter(item => {
    if (activeMonthKey === 'ALL') return true;
    return (item.computedMonthKey || item.monthKey) === activeMonthKey;
  });

  // Ensure current sort order is maintained
  sortTransactions(baseList);

  const table = document.getElementById('historyTable');
  const emptyState = document.getElementById('emptyState');
  const tableWrapper = document.getElementById('transactionsMainTable');
  const rawSearch = (document.getElementById('searchFilter')?.value || '').trim();
  const typeFilter = document.getElementById('typeFilter')?.value || 'ALL';

  table.innerHTML = '';

  // Check if Search Minus Mode is active (e.g. "car - fuel")
  let isMinusMode = false;
  let term1 = '';
  let term2 = '';
  let sumTerm1 = 0;
  let sumTerm2 = 0;
  let minusDiff = 0;

  if (rawSearch.includes('-') && !rawSearch.startsWith('-')) {
    const parts = rawSearch.split('-');
    if (parts.length >= 2 && parts[0].trim().length > 0 && parts[1].trim().length > 0) {
      isMinusMode = true;
      term1 = parts[0].trim().toLowerCase();
      term2 = parts[1].trim().toLowerCase();
    }
  }

  let filtered = [];

  if (isMinusMode) {
    baseList.forEach(item => {
      const titleLower = (item.title || '').toLowerCase();
      const matchesType = typeFilter === 'ALL' || item.type === typeFilter;
      if (!matchesType) return;

      const inTerm1 = titleLower.includes(term1);
      const inTerm2 = titleLower.includes(term2);

      if (inTerm1 || inTerm2) {
        const itemCopy = { ...item };
        if (inTerm1) {
          sumTerm1 += (Number(item.amount) || 0);
          itemCopy._minusTag = 'term1';
        } else {
          sumTerm2 += (Number(item.amount) || 0);
          itemCopy._minusTag = 'term2';
        }
        filtered.push(itemCopy);
      }
    });
    minusDiff = sumTerm1 - sumTerm2;
  } else {
    const searchQuery = rawSearch.toLowerCase();
    filtered = baseList.filter(item => {
      const matchesSearch = !searchQuery || (item.title && item.title.toLowerCase().includes(searchQuery));
      const matchesType = typeFilter === 'ALL' || item.type === typeFilter;
      return matchesSearch && matchesType;
    });
  }

  // Calculate live dynamic sums for matched entries
  let filteredIncome = 0;
  let filteredExpense = 0;
  filtered.forEach(it => {
    const amt = Number(it.amount) || 0;
    if (it.type === 'IN') {
      filteredIncome += amt;
    } else {
      filteredExpense += amt;
    }
  });
  const filteredGross = filteredIncome + filteredExpense;
  const filteredNet = filteredIncome - filteredExpense;

  // Update History Row Count Badge (only number to avoid duplication with "Records" tag)
  const rowCountBadge = document.getElementById('historyRowCount');
  if (rowCountBadge) {
    rowCountBadge.innerText = filtered.length;
  }

  // Update Dynamic Search Sum Card - SHOWN ONLY WHEN ACTIVELY SEARCHING (Only Total Amount shown)
  const searchSummaryCard = document.getElementById('historySearchSummary');
  const hssLabel = document.getElementById('hssLabel');
  const hssMatchCount = document.getElementById('hssMatchCount');
  const hssTotalSum = document.getElementById('hssTotalSum');
  const hssMinusCalcBar = document.getElementById('hssMinusCalcBar');
  const btnHssMinus = document.getElementById('btnHssMinus');

  if (searchSummaryCard) {
    if (rawSearch.length > 0) {
      searchSummaryCard.classList.add('active-search');
      searchSummaryCard.style.display = 'flex';

      if (hssMatchCount) {
        hssMatchCount.innerText = `${filtered.length} ${filtered.length === 1 ? 'record' : 'records'}`;
      }

      if (isMinusMode) {
        // MINUS COMPARISON MODE ACTIVE (e.g. car - fuel)
        if (hssLabel) {
          hssLabel.innerHTML = `<i class="fa-solid fa-code-compare"></i> Minus Comparison:`;
        }
        if (hssTotalSum) {
          hssTotalSum.innerText = 'Rs. ' + (sumTerm1 + sumTerm2).toLocaleString();
        }
        if (btnHssMinus) btnHssMinus.style.display = 'none';

        // Keep inline drawer open and sync values
        const drawer = document.getElementById('hssInlineMinusPanel');
        if (drawer) drawer.style.display = 'flex';
        const baseTermEl = document.getElementById('hssInlineBaseTerm');
        const baseAmtEl = document.getElementById('hssInlineBaseAmt');
        if (baseTermEl) baseTermEl.innerText = term1;
        if (baseAmtEl) baseAmtEl.innerText = 'Rs. ' + sumTerm1.toLocaleString();

        const secondInput = document.getElementById('hssSecondKeywordInput');
        if (secondInput && document.activeElement !== secondInput) {
          secondInput.value = term2;
        }

        if (hssMinusCalcBar) {
          hssMinusCalcBar.style.display = 'flex';
          const t1El = document.getElementById('hssMinusTerm1');
          const s1El = document.getElementById('hssMinusSum1');
          const t2El = document.getElementById('hssMinusTerm2');
          const s2El = document.getElementById('hssMinusSum2');
          const diffEl = document.getElementById('hssMinusDiff');

          if (t1El) t1El.innerText = term1;
          if (s1El) s1El.innerText = 'Rs. ' + sumTerm1.toLocaleString();
          if (t2El) t2El.innerText = term2;
          if (s2El) s2El.innerText = 'Rs. ' + sumTerm2.toLocaleString();
          if (diffEl) {
            const diffSign = minusDiff < 0 ? '-' : '';
            diffEl.innerText = `${diffSign}Rs. ${Math.abs(minusDiff).toLocaleString()}`;
            diffEl.className = minusDiff >= 0 ? 'hss-step-val hss-val-diff' : 'hss-step-val hss-val-sub';
          }
        }
      } else {
        // STANDARD SEARCH MODE (ONLY TOTAL AMOUNT SHOWN)
        if (hssMinusCalcBar) hssMinusCalcBar.style.display = 'none';

        const drawer = document.getElementById('hssInlineMinusPanel');
        if (isInlineMinusBarOpen) {
          if (drawer) drawer.style.display = 'flex';
          const baseTermEl = document.getElementById('hssInlineBaseTerm');
          const baseAmtEl = document.getElementById('hssInlineBaseAmt');
          if (baseTermEl) baseTermEl.innerText = rawSearch;
          if (baseAmtEl) baseAmtEl.innerText = 'Rs. ' + filteredGross.toLocaleString();
          if (btnHssMinus) btnHssMinus.style.display = 'none';
        } else {
          if (drawer) drawer.style.display = 'none';
          if (btnHssMinus) btnHssMinus.style.display = 'inline-flex';
        }

        if (hssTotalSum) {
          hssTotalSum.innerText = 'Rs. ' + filteredGross.toLocaleString();
        }
        if (hssLabel) {
          hssLabel.innerHTML = currentLang === 'ur'
            ? `Talaash: "<strong>${escapeHtml(rawSearch)}</strong>"`
            : `Search: "<strong>${escapeHtml(rawSearch)}</strong>"`;
        }
      }
    } else {
      // Hidden when not actively searching!
      searchSummaryCard.classList.remove('active-search');
      searchSummaryCard.style.display = 'none';
      if (hssMinusCalcBar) hssMinusCalcBar.style.display = 'none';
      const drawer = document.getElementById('hssInlineMinusPanel');
      if (drawer) drawer.style.display = 'none';
    }
  }

  const isUrdu = currentLang === 'ur';

  if (filtered.length === 0) {
    if (emptyState) {
      emptyState.style.display = 'block';
      const emptyP = emptyState.querySelector('p');
      if (emptyP) {
        if (rawSearch) {
          emptyP.innerText = isUrdu ? `"${rawSearch}" ke liye koi transaction nahi mili.` : `No transactions found matching "${rawSearch}".`;
        } else if (activeMonthKey === 'ALL') {
          emptyP.innerText = isUrdu ? "Tamam records me koi transaction nahi mili." : "No transactions found across all time.";
        } else {
          emptyP.innerText = isUrdu ? `${formatMonthLabel(activeMonthKey)} ke liye koi transaction record nahi hui.` : `No transactions recorded for ${formatMonthLabel(activeMonthKey)}.`;
        }
      }
    }
    if (tableWrapper) tableWrapper.style.display = 'none';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';
  if (tableWrapper) tableWrapper.style.display = 'table';

  const labelDate = isUrdu ? "Tareekh & Waqt" : "Date & Time";
  const labelTitle = isUrdu ? "Title / Tafseel" : "Title / Source";
  const labelCat = isUrdu ? "Category" : "Category";
  const labelAmount = isUrdu ? "Raqam" : "Amount";
  const labelAction = isUrdu ? "Action" : "Action";

  filtered.forEach(item => {
    let typeTag = '';
    let amountClass = 'td-amount-out';
    let amountPrefix = '- ';

    if (item.type === 'IN') {
      typeTag = `<span class="tag-income"><i class="fa-solid fa-arrow-down-left"></i> ${isUrdu ? 'IN (Aamadni)' : 'IN'}</span>`;
      amountClass = 'td-amount-in';
      amountPrefix = '+ ';
    } else if (item.type === 'OUT') {
      typeTag = `<span class="tag-expense"><i class="fa-solid fa-arrow-up-right"></i> ${isUrdu ? 'OUT (Kharcha)' : 'OUT'}</span>`;
    } else {
      typeTag = `<span class="tag-expense"><i class="fa-solid fa-arrow-up-right"></i> ${isUrdu ? 'OUT' : 'OUT'}</span> <span class="tag-perm"><i class="fa-solid fa-lock"></i> ${isUrdu ? 'Fixed' : 'Fixed'}</span>`;
      if (item.isAutoMonthly) {
        typeTag += ` <span class="badge-auto" title="${isUrdu ? 'Har mahine auto cut' : 'Auto-deducted every month'}"><i class="fa-solid fa-arrows-rotate"></i> ${isUrdu ? 'Monthly Auto' : 'Monthly Auto'}</span>`;
      }
    }

    let minusBadge = '';
    if (isMinusMode && item._minusTag) {
      if (item._minusTag === 'term1') {
        minusBadge = `<span class="badge-search-term1" title="Base term">${escapeHtml(term1)}</span>`;
      } else {
        minusBadge = `<span class="badge-search-term2" title="Subtracted term">-${escapeHtml(term2)}</span>`;
      }
    }

    const row = table.insertRow();
    row.innerHTML = `
      <td data-label="${labelDate}">${item.timestamp || 'Just now'}</td>
      <td data-label="${labelTitle}"><strong>${escapeHtml(item.title)}</strong> ${minusBadge}</td>
      <td data-label="${labelCat}">${typeTag}</td>
      <td data-label="${labelAmount}" class="td-amount ${amountClass}">${amountPrefix}Rs. ${(item.amount || 0).toLocaleString()}</td>
      <td data-label="${labelAction}" style="text-align: center;">
        <button class="btn-delete" onclick="deleteTransaction('${item.id}')" title="Delete record">
          <i class="fa-regular fa-trash-can"></i>
        </button>
      </td>
    `;
  });
}

function deleteTransaction(docId) {
  if (!currentUser) return;
  const isUrdu = currentLang === 'ur';
  const confirmMsg = isUrdu
    ? "Kya aap waqai is transaction record ko delete karna chahte hain?"
    : "Are you sure you want to delete this transaction record?";

  if (confirm(confirmMsg)) {
    // Locate transaction in memory to build audit trail
    const tx = currentTransactions.find(t => t.id === docId);
    const amountVal = tx ? (Number(tx.amount) || 0) : 0;
    const titleVal = tx ? (tx.title || 'Untitled') : 'Deleted Record';
    const typeVal = tx ? (tx.type || 'OUT') : 'OUT';
    const timeVal = tx ? (tx.timestamp || 'Just now') : 'Just now';
    const timeMillisVal = tx ? (tx.timestampMillis || Date.now()) : Date.now();
    const monthKeyVal = tx ? (tx.monthKey || tx.computedMonthKey || '') : '';
    const userEmailVal = currentUser.email || 'Anonymous';
    const userNameVal = document.getElementById('userDisplayNameTag')?.innerText || formatNameFromEmail(userEmailVal);

    const deletedRecordPayload = {
      id: docId,
      originalId: docId,
      userId: currentUser.uid,
      userEmail: userEmailVal,
      userName: userNameVal,
      title: titleVal,
      amount: amountVal,
      type: typeVal,
      timestamp: timeVal,
      timestampMillis: timeMillisVal,
      monthKey: monthKeyVal,
      deletedAt: firebase.firestore.FieldValue.serverTimestamp(),
      deletedAtMillis: Date.now(),
      deletedAtStr: new Date().toLocaleString(),
      deletedByUid: currentUser.uid,
      deletedByEmail: userEmailVal,
      status: 'DELETED',
      isDeleted: true
    };

    // 1. Write to deleted_transactions collection for admin audit
    db.collection('deleted_transactions').doc(docId).set(deletedRecordPayload)
      .catch(err => console.log("Deleted audit log write notice:", err));

    // 2. Mark in all_transactions as deleted
    db.collection('all_transactions').doc(docId).set({
      isDeleted: true,
      deletedAt: firebase.firestore.FieldValue.serverTimestamp(),
      deletedAtStr: new Date().toLocaleString(),
      deletedByUid: currentUser.uid,
      deletedByEmail: userEmailVal,
      userName: userNameVal
    }, { merge: true }).catch(() => { });

    // 3. Delete from user's private collection
    db.collection('users').doc(currentUser.uid).collection('transactions').doc(docId).delete()
      .then(() => {
        showToast(isUrdu ? "Transaction kamyabi se delete ho gayi" : "Transaction deleted successfully", "info");
      })
      .catch(err => {
        showToast("Error deleting: " + err.message, "error");
      });
  }
}

// Utility: Prevent XSS
function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==========================================================================
// Smart Financial Health & Month-End Savings Advisor
// ==========================================================================

let isAdvisorExpanded = false;

function toggleAdvisorDetails() {
  const content = document.getElementById('advisorExpandedContent');
  const btn = document.getElementById('btnToggleAdvisor');
  if (!content || !btn) return;

  isAdvisorExpanded = !isAdvisorExpanded;
  content.style.display = isAdvisorExpanded ? 'block' : 'none';
  btn.classList.toggle('expanded', isAdvisorExpanded);

  const span = btn.querySelector('span');
  if (span) {
    const isUrdu = currentLang === 'ur';
    span.innerText = isAdvisorExpanded ? (isUrdu ? 'Chupayein' : 'Hide Advice') : (isUrdu ? 'Bachat Mashwara' : 'Savings Advice');
  }
}

function updateAdvisorView(totalIncome, totalExpense, net, monthTransactions) {
  const monthLabel = formatMonthLabel(activeMonthKey);
  const subtitle = document.getElementById('advisorPeriodSubtitle');
  if (subtitle) {
    const isUrdu = currentLang === 'ur';
    subtitle.innerText = isUrdu ? `${monthLabel} ke liye budget aur bachat ki guidance` : `Personalized budget & savings guidance for ${monthLabel}`;
  }

  // Savings & Burn rate calculations
  const savingsRate = totalIncome > 0 ? ((net / totalIncome) * 100) : 0;
  const burnRate = totalIncome > 0 ? ((totalExpense / totalIncome) * 100) : (totalExpense > 0 ? 100 : 0);

  // --------------------------------------------------------------------------
  // Calendar & Month Day Calculations
  // --------------------------------------------------------------------------
  const now = new Date();
  const currentRealMonthKey = getCurrentMonthKey();

  let daysInMonth = 30;
  let daysPassed = now.getDate();
  let remainingDays = Math.max(1, 30 - daysPassed + 1);
  let isPastMonth = false;
  let isFutureMonth = false;

  if (activeMonthKey !== 'ALL' && activeMonthKey.includes('-')) {
    const [yStr, mStr] = activeMonthKey.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    daysInMonth = new Date(y, m, 0).getDate(); // Total days in this active month

    if (activeMonthKey === currentRealMonthKey) {
      daysPassed = Math.min(daysInMonth, Math.max(1, now.getDate()));
      remainingDays = Math.max(1, daysInMonth - daysPassed + 1); // including today
    } else if (activeMonthKey < currentRealMonthKey) {
      isPastMonth = true;
      daysPassed = daysInMonth;
      remainingDays = 0;
    } else {
      isFutureMonth = true;
      daysPassed = 0;
      remainingDays = daysInMonth;
    }
  } else {
    // ALL time view: default to current month's pacing
    daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    daysPassed = Math.min(daysInMonth, Math.max(1, now.getDate()));
    remainingDays = Math.max(1, daysInMonth - daysPassed + 1);
  }

  // --------------------------------------------------------------------------
  // Dynamic Daily Cap & Spend Reduction / Recovery Calculations
  // --------------------------------------------------------------------------
  // Safe Expense Budget = 80% of income (Needs 50% + Wants 30%, reserving 20% savings)
  const maxMonthlyBudget = Math.round(totalIncome * 0.8);
  const baseDailyCap = totalIncome > 0 ? Math.max(0, Math.floor(maxMonthlyBudget / daysInMonth)) : 0;

  // Calculate today's spending from active month transactions
  let todayExpense = 0;
  if (!isPastMonth && !isFutureMonth) {
    (monthTransactions || []).forEach(item => {
      if (item.type !== 'IN') {
        const itemDate = getItemDate(item);
        if (itemDate && isSameDay(itemDate, now)) {
          todayExpense += (item.amount || 0);
        }
      }
    });
  }

  // Month-to-date pacing analysis
  const expectedSpendToDate = baseDailyCap * daysPassed;
  const paceDifference = totalExpense - expectedSpendToDate;
  const remainingBudget = maxMonthlyBudget - totalExpense;

  let adjustedDailyCap = 0;
  let dailyCutRequired = 0;
  let dailyCutPercentage = 0;
  let capStatusType = 'healthy';
  let capStatusText = 'On Track';

  if (totalIncome === 0) {
    capStatusType = 'warning';
    capStatusText = 'No Income Set';
  } else if (remainingDays === 0) {
    // Past month
    if (totalExpense > maxMonthlyBudget) {
      capStatusType = 'danger';
      capStatusText = 'Over Budget Limit';
    } else {
      capStatusType = 'healthy';
      capStatusText = 'Completed Within Cap';
    }
  } else if (remainingBudget <= 0) {
    // Exhausted entire 80% budget!
    capStatusType = 'danger';
    capStatusText = 'Budget Deficit 🚨';
    adjustedDailyCap = 0;
    dailyCutRequired = baseDailyCap;
    dailyCutPercentage = 100;
  } else {
    // Remaining days > 0 and remainingBudget > 0
    adjustedDailyCap = Math.max(0, Math.floor(remainingBudget / remainingDays));

    if (adjustedDailyCap < baseDailyCap) {
      dailyCutRequired = baseDailyCap - adjustedDailyCap;
      dailyCutPercentage = baseDailyCap > 0 ? Math.round((dailyCutRequired / baseDailyCap) * 100) : 0;
      capStatusType = dailyCutPercentage > 35 ? 'danger' : 'warning';
      capStatusText = dailyCutPercentage > 35 ? 'Over Cap Pacing ⚠️' : 'Moderate Cut Needed';
    } else {
      dailyCutRequired = 0;
      dailyCutPercentage = 0;
      capStatusType = 'healthy';
      capStatusText = 'On Track 💚';
    }
  }

  // --------------------------------------------------------------------------
  // Financial Health Score Calculation (0 - 100)
  // --------------------------------------------------------------------------
  let healthScore = 50;
  let statusClass = 'status-warning';
  let statusText = 'Fair / Modest';
  let bannerType = 'warning';
  let bannerIcon = 'fa-circle-exclamation';
  let bannerHeading = '';
  let bannerText = '';

  const isUrdu = currentLang === 'ur';

  if (totalIncome === 0 && totalExpense === 0) {
    healthScore = 50;
    statusClass = 'status-warning';
    statusText = isUrdu ? 'Koi Activity Nahi' : 'No Activity Yet';
    bannerType = 'warning';
    bannerIcon = 'fa-circle-info';
    bannerHeading = isUrdu ? 'Koi Transaction Record Nahi Hui' : 'No Transactions Recorded';
    bannerText = isUrdu ? `Aapne ${monthLabel} ke liye abhi koi aamadni ya kharcha record nahi kiya. Apni pehli transaction add karke financial tracking shuru karein.` : `You haven't recorded any income or expenses for ${monthLabel} yet. Add your first transaction to start tracking your finances.`;
  } else if (net < 0) {
    // Deficit (Expenses > Income)
    const deficitRatio = Math.min(1, Math.abs(net) / (totalExpense || 1));
    healthScore = Math.max(15, Math.round(45 - deficitRatio * 30));
    statusClass = 'status-danger';
    statusText = isUrdu ? 'Deficit Alert 🚨' : 'Deficit Alert 🚨';
    bannerType = 'danger';
    bannerIcon = 'fa-triangle-exclamation';
    bannerHeading = isUrdu ? `🚨 Deficit Alert: Kharcha Aamadni se Barh Gaya Hai!` : `🚨 Deficit Alert: Expenses Exceed Total Income!`;
    bannerText = isUrdu ? `Aapne is mahine apni kul aamadni se <strong>Rs. ${Math.abs(net).toLocaleString()}</strong> ziada kharch kar diye hain (Burn Rate: <strong>${burnRate.toFixed(1)}%</strong>). Yeh situation emergency savings ko deplete karti hai. Ghair zaroori kharche foran rokein.` : `You have overspent by <strong>Rs. ${Math.abs(net).toLocaleString()}</strong> beyond your total income this month (Burn Rate: <strong>${burnRate.toFixed(1)}%</strong>). Please curb non-essential spending to protect your savings.`;
  } else if (savingsRate >= 20) {
    // Healthy (Saving >= 20%)
    healthScore = Math.min(100, Math.round(80 + (savingsRate - 20) * 0.6));
    statusClass = 'status-healthy';
    statusText = isUrdu ? 'Super Healthy 💚' : 'Super Healthy 💚';
    bannerType = 'healthy';
    bannerIcon = 'fa-circle-check';
    bannerHeading = isUrdu ? `🌟 Zabardast Financial Control!` : `🌟 Excellent Financial Control!`;
    bannerText = isUrdu ? `Masha'Allah! Aapne is mahine apni aamadni ka <strong>${savingsRate.toFixed(1)}% (Rs. ${net.toLocaleString()})</strong> kamyabi se bacha liya hai! Yeh ek behtareen savings rate hai.` : `Great job! You have successfully saved <strong>${savingsRate.toFixed(1)}% (Rs. ${net.toLocaleString()})</strong> of your income this month, meeting the healthy savings benchmark.`;
  } else {
    // Low Savings (0% - 19.9%)
    healthScore = Math.round(55 + (savingsRate / 20) * 20);
    statusClass = 'status-warning';
    statusText = isUrdu ? 'Low Savings ⚠️' : 'Low Savings ⚠️';
    bannerType = 'warning';
    bannerIcon = 'fa-triangle-exclamation';
    bannerHeading = isUrdu ? `⚠️ Low Savings Margin: Bachat Kam Hai` : `⚠️ Low Savings Margin`;
    bannerText = isUrdu ? `Aapne is mahine sirf <strong>${savingsRate.toFixed(1)}% (Rs. ${net.toLocaleString()})</strong> bachaya hai, jabke ideal bachat kam az kam <strong>20%</strong> honi chahiye. Chote kharche control karke savings barhayein.` : `You saved <strong>${savingsRate.toFixed(1)}% (Rs. ${net.toLocaleString()})</strong> this month, below the recommended <strong>20%</strong> benchmark. Trimming minor expenses will help reach your savings goal.`;
  }

  // --------------------------------------------------------------------------
  // Update Quick Metric Values
  // --------------------------------------------------------------------------
  const elSavingsRate = document.getElementById('qmSavingsRate');
  if (elSavingsRate) {
    elSavingsRate.innerText = (savingsRate >= 0 ? '+' : '') + savingsRate.toFixed(1) + '%';
    elSavingsRate.style.color = savingsRate >= 20 ? 'var(--income-color)' : (savingsRate >= 0 ? '#f59e0b' : 'var(--expense-color)');
  }

  const elBurnRate = document.getElementById('qmBurnRate');
  if (elBurnRate) {
    elBurnRate.innerText = burnRate.toFixed(1) + '%';
    elBurnRate.style.color = burnRate > 100 ? 'var(--expense-color)' : (burnRate > 80 ? '#f59e0b' : 'var(--income-color)');
  }

  const elDailyCap = document.getElementById('qmDailyCap');
  const elDailyCapHint = document.getElementById('qmDailyCapHint');
  if (elDailyCap) {
    elDailyCap.innerText = totalIncome > 0 ? `Rs. ${baseDailyCap.toLocaleString()}` : 'Rs. 0';
  }
  if (elDailyCapHint) {
    const isUrdu = currentLang === 'ur';
    if (totalIncome === 0) {
      elDailyCapHint.innerText = isUrdu ? 'Calculate karne ke liye income darj karein' : 'Set income to calculate';
      elDailyCapHint.style.color = 'var(--text-muted)';
    } else if (dailyCutRequired > 0) {
      elDailyCapHint.innerHTML = `<span style="color: #f43f5e; font-weight: 700;"><i class="fa-solid fa-scissors"></i> ${isUrdu ? 'Rozana Rs. ' + dailyCutRequired.toLocaleString() + ' kam karein' : 'Cut Rs. ' + dailyCutRequired.toLocaleString() + '/day'}</span>`;
    } else {
      const todayLeft = Math.max(0, baseDailyCap - todayExpense);
      elDailyCapHint.innerHTML = `<span style="color: #10b981; font-weight: 600;"><i class="fa-solid fa-circle-check"></i> ${isUrdu ? 'Control me hai (' + (todayLeft > 0 ? 'Aaj Rs. ' + todayLeft.toLocaleString() + ' baqi' : 'Safe pace') + ')' : 'On track (' + (todayLeft > 0 ? 'Rs. ' + todayLeft.toLocaleString() + ' left today' : 'Safe pace') + ')'}</span>`;
    }
  }

  const elHealthScore = document.getElementById('qmHealthScore');
  if (elHealthScore) {
    elHealthScore.innerText = `${healthScore} / 100`;
  }

  const elHealthStatus = document.getElementById('qmHealthStatus');
  if (elHealthStatus) {
    elHealthStatus.innerText = statusText;
  }

  const pill = document.getElementById('advisorHealthPill');
  if (pill) {
    pill.className = `advisor-pill ${statusClass}`;
    pill.innerHTML = `<i class="fa-solid fa-heart-pulse"></i> ${statusText}`;
  }

  // Update Status Banner
  const banner = document.getElementById('advisorStatusBanner');
  if (banner) {
    banner.className = `advisor-status-banner banner-${bannerType}`;
    banner.innerHTML = `
      <i class="fa-solid ${bannerIcon}"></i>
      <div>
        <strong>${bannerHeading}</strong>
        <p style="margin: 4px 0 0; font-size: 0.85rem;">${bannerText}</p>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // Update Dedicated Daily Cap & Spending Pace Box
  // --------------------------------------------------------------------------
  const capPill = document.getElementById('dailyCapStatusPill');
  if (capPill) {
    capPill.className = `daily-cap-status-pill status-${capStatusType}`;
    let icon = 'fa-circle-check';
    if (capStatusType === 'warning') icon = 'fa-triangle-exclamation';
    if (capStatusType === 'danger') icon = 'fa-fire-flame-curved';
    capPill.innerHTML = `<i class="fa-solid ${icon}"></i> ${capStatusText}`;
  }

  const elCapBase = document.getElementById('capStatBase');
  if (elCapBase) elCapBase.innerText = totalIncome > 0 ? `Rs. ${baseDailyCap.toLocaleString()}` : 'Rs. 0';

  const elCapToday = document.getElementById('capStatToday');
  if (elCapToday) {
    elCapToday.innerText = `Rs. ${todayExpense.toLocaleString()}`;
    elCapToday.style.color = (baseDailyCap > 0 && todayExpense > baseDailyCap) ? 'var(--expense-color)' : 'var(--text-primary)';
  }

  const elCapTodaySub = document.getElementById('capStatTodaySub');
  if (elCapTodaySub) {
    const isUrdu = currentLang === 'ur';
    if (baseDailyCap > 0 && todayExpense > baseDailyCap) {
      elCapTodaySub.innerHTML = `<span style="color: #f43f5e; font-weight: 600;">+Rs. ${(todayExpense - baseDailyCap).toLocaleString()} ${isUrdu ? 'cap se ziada' : 'over cap'}</span>`;
    } else if (baseDailyCap > 0) {
      elCapTodaySub.innerText = isUrdu ? `Aaj Rs. ${(baseDailyCap - todayExpense).toLocaleString()} gunjayish baqi` : `Rs. ${(baseDailyCap - todayExpense).toLocaleString()} remaining today`;
    } else {
      elCapTodaySub.innerText = isUrdu ? "Aaj ka kharcha" : "Today's spend";
    }
  }

  const elCapCut = document.getElementById('capStatCut');
  if (elCapCut) {
    elCapCut.innerText = dailyCutRequired > 0 ? `Rs. ${dailyCutRequired.toLocaleString()}` : 'Rs. 0';
    elCapCut.style.color = dailyCutRequired > 0 ? 'var(--expense-color)' : 'var(--income-color)';
  }

  const elCapCutSub = document.getElementById('capStatCutSub');
  if (elCapCutSub) {
    const isUrdu = currentLang === 'ur';
    elCapCutSub.innerText = dailyCutRequired > 0 ? (isUrdu ? `${dailyCutPercentage}% kami ki zaroorat` : `${dailyCutPercentage}% reduction needed`) : (isUrdu ? 'Kami ki zaroorat nahi (Safe)' : 'No cut needed (Safe)');
  }

  const elCapAdjusted = document.getElementById('capStatAdjusted');
  if (elCapAdjusted) {
    const isUrdu = currentLang === 'ur';
    elCapAdjusted.innerText = totalIncome > 0 ? `Rs. ${adjustedDailyCap.toLocaleString()} / ${isUrdu ? 'din' : 'day'}` : 'Rs. 0';
    elCapAdjusted.style.color = adjustedDailyCap > 0 ? 'var(--income-color)' : 'var(--expense-color)';
  }

  const elCapAdjustedSub = document.getElementById('capStatAdjustedSub');
  if (elCapAdjustedSub) {
    const isUrdu = currentLang === 'ur';
    elCapAdjustedSub.innerText = remainingDays > 0 ? (isUrdu ? `Agle ${remainingDays} dino ke liye` : `For next ${remainingDays} days`) : (isUrdu ? 'Mahina khatam' : 'Month ended');
  }

  // Progress Bars
  const todayProgressPercent = baseDailyCap > 0 ? Math.min(100, Math.round((todayExpense / baseDailyCap) * 100)) : 0;
  const elProgressTodayText = document.getElementById('capProgressTodayText');
  if (elProgressTodayText) {
    elProgressTodayText.innerText = `Rs. ${todayExpense.toLocaleString()} / Rs. ${baseDailyCap.toLocaleString()} limit`;
  }
  const elProgressTodayPercent = document.getElementById('capProgressTodayPercent');
  if (elProgressTodayPercent) {
    const rawTodayPct = baseDailyCap > 0 ? Math.round((todayExpense / baseDailyCap) * 100) : 0;
    elProgressTodayPercent.innerText = `${rawTodayPct}%`;
    elProgressTodayPercent.style.color = rawTodayPct > 100 ? 'var(--expense-color)' : (rawTodayPct > 80 ? '#f59e0b' : 'var(--income-color)');
  }
  const elProgressTodayFill = document.getElementById('capProgressTodayFill');
  if (elProgressTodayFill) {
    elProgressTodayFill.style.width = `${todayProgressPercent}%`;
    elProgressTodayFill.className = `b-progress-fill ${todayExpense > baseDailyCap ? 'fill-wants' : 'fill-savings'}`;
  }

  // Month-to-Date Progress Bar
  const monthProgressPercent = maxMonthlyBudget > 0 ? Math.min(100, Math.round((totalExpense / maxMonthlyBudget) * 100)) : 0;
  const rawMonthPct = maxMonthlyBudget > 0 ? Math.round((totalExpense / maxMonthlyBudget) * 100) : 0;
  const elProgressMonthText = document.getElementById('capProgressMonthText');
  if (elProgressMonthText) {
    const isUrdu = currentLang === 'ur';
    elProgressMonthText.innerText = isUrdu ? `Rs. ${totalExpense.toLocaleString()} kharch (Rs. ${maxMonthlyBudget.toLocaleString()} max budget me se)` : `Rs. ${totalExpense.toLocaleString()} spent of Rs. ${maxMonthlyBudget.toLocaleString()} max budget`;
  }
  const elProgressMonthPercent = document.getElementById('capProgressMonthPercent');
  if (elProgressMonthPercent) {
    elProgressMonthPercent.innerText = `${rawMonthPct}%`;
    elProgressMonthPercent.style.color = rawMonthPct > 100 ? 'var(--expense-color)' : (rawMonthPct > 80 ? '#f59e0b' : 'var(--income-color)');
  }
  const elProgressMonthFill = document.getElementById('capProgressMonthFill');
  if (elProgressMonthFill) {
    elProgressMonthFill.style.width = `${monthProgressPercent}%`;
    elProgressMonthFill.className = `b-progress-fill ${totalExpense > maxMonthlyBudget ? 'fill-wants' : 'fill-needs'}`;
  }

  // --------------------------------------------------------------------------
  // Dynamic Roman Urdu & English Actionable Reduction Guidance
  // --------------------------------------------------------------------------
  let adviceHtml = '';
  if (totalIncome === 0) {
    adviceHtml = `
      <div class="cap-advice-alert info">
        <i class="fa-solid fa-circle-info"></i>
        <div>
          <strong>${isUrdu ? 'Income Record Karein' : 'Record Your Income First'}</strong>
          <p>${isUrdu ? 'Apna Daily Cap aur zaroori bachat targets dekhne ke liye pehle aamadni (Income) record karein. Is se aapka exact rozana limit calculate ho sakega.' : 'Record your monthly income to unlock your personalized Daily Spending Cap and 20% savings target calculations.'}</p>
        </div>
      </div>
    `;
  } else if (isPastMonth) {
    adviceHtml = `
      <div class="cap-advice-alert ${totalExpense > maxMonthlyBudget ? 'danger' : 'healthy'}">
        <i class="fa-solid ${totalExpense > maxMonthlyBudget ? 'fa-triangle-exclamation' : 'fa-circle-check'}"></i>
        <div>
          <strong>${isUrdu ? `${formatMonthLabel(activeMonthKey)} Ka Final Summary` : `${formatMonthLabel(activeMonthKey)} Final Summary`}</strong>
          <p>${isUrdu ? `Is mahine aapka base daily cap <strong>Rs. ${baseDailyCap.toLocaleString()} / din</strong> tha. Kul kharcha <strong>Rs. ${totalExpense.toLocaleString()}</strong> raha (Rozana average: <strong>Rs. ${Math.round(totalExpense / daysInMonth).toLocaleString()} / din</strong>). ${totalExpense > maxMonthlyBudget ? 'Yeh mahina budget cap se ziada par close hua.' : 'Masha\'Allah! Yeh mahina daily cap aur safe budget ke andar kamyabi se close hua.'}` : `Your base daily cap was <strong>Rs. ${baseDailyCap.toLocaleString()} / day</strong>. Total expenditure was <strong>Rs. ${totalExpense.toLocaleString()}</strong> (Daily average: <strong>Rs. ${Math.round(totalExpense / daysInMonth).toLocaleString()} / day</strong>). ${totalExpense > maxMonthlyBudget ? 'This month concluded above your allocated budget cap.' : 'Congratulations! This month concluded safely within your daily cap and target savings budget.'}`}</p>
        </div>
      </div>
    `;
  } else if (remainingBudget <= 0) {
    const deficitAmount = Math.abs(remainingBudget);
    adviceHtml = `
      <div class="cap-advice-alert danger">
        <i class="fa-solid fa-triangle-exclamation"></i>
        <div>
          <strong>${isUrdu ? '🚨 Mahine Ka Kul Expense Budget Exceed Ho Gaya Hai!' : '🚨 Monthly Expense Budget Exceeded!'}</strong>
          <p style="margin-bottom: 8px;">${isUrdu ? `Aapka is mahine ka 80% expense limit (<strong>Rs. ${maxMonthlyBudget.toLocaleString()}</strong>) poora khatam ho chuka hai aur aap <strong>Rs. ${deficitAmount.toLocaleString()}</strong> overspend kar chuke hain.` : `You have exceeded your 80% monthly spending budget (<strong>Rs. ${maxMonthlyBudget.toLocaleString()}</strong>) by <strong>Rs. ${deficitAmount.toLocaleString()}</strong>.`}</p>
          <div class="cap-steps-list">
            <div class="cap-step-item">
              <span class="step-num">1</span>
              <span><strong>${isUrdu ? '100% Non-Essential Spending Freeze:' : 'Freeze Non-Essential Spending:'}</strong> ${isUrdu ? `Mahine ke baqi <strong>${remainingDays}</strong> dino mein dining out, online shopping aur ghair zaroori purchases par mukammal stop lagayein.` : `For the remaining <strong>${remainingDays}</strong> days, pause all discretionary purchases, dining out, and impulse shopping.`}</span>
            </div>
            <div class="cap-step-item">
              <span class="step-num">2</span>
              <span><strong>${isUrdu ? 'Naya Rozana Spending Target:' : 'Adjusted Daily Target:'}</strong> ${isUrdu ? 'Ab se rozana kharcha <strong>Rs. 0 / din</strong> (sirf zaroori survival kharche) hona chahiye taake mazeed deficit na barhe.' : 'Keep daily spending to <strong>Rs. 0 / day</strong> (essential survival expenses only) to prevent widening your deficit.'}</span>
            </div>
            <div class="cap-step-item">
              <span class="step-num">3</span>
              <span><strong>${isUrdu ? 'Recovery Target:' : 'Recovery Target:'}</strong> ${isUrdu ? `Agle mahine ki pehli salary se Rs. ${deficitAmount.toLocaleString()} bachat mein daal kar yeh deficit recover karein.` : `Allocate Rs. ${deficitAmount.toLocaleString()} into savings next month to replenish this deficit.`}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (dailyCutRequired > 0) {
    const todayOver = (baseDailyCap > 0 && todayExpense > baseDailyCap) ? todayExpense - baseDailyCap : 0;
    adviceHtml = `
      <div class="cap-advice-alert warning">
        <i class="fa-solid fa-chart-line-down"></i>
        <div>
          <strong>${isUrdu ? '⚠️ Daily Cap Pura Karne Ke Liye Kharcha Kam Karne Ki Guidance:' : '⚠️ Daily Spending Pace Guidance:'}</strong>
          <p style="margin-bottom: 8px;">
            ${isUrdu ? `Aapka kharcha ab tak ke expected cap (Rs. ${expectedSpendToDate.toLocaleString()}) se <strong>Rs. ${paceDifference.toLocaleString()}</strong> aage chal raha hai. Mahine ke bache hue <strong>${remainingDays}</strong> dino ke liye aapke paas <strong>Rs. ${remainingBudget.toLocaleString()}</strong> bache hain.` : `Your spending is <strong>Rs. ${paceDifference.toLocaleString()}</strong> ahead of your scheduled cap (Rs. ${expectedSpendToDate.toLocaleString()}). You have <strong>Rs. ${remainingBudget.toLocaleString()}</strong> remaining for the next <strong>${remainingDays}</strong> days.`}
          </p>
          <div class="cap-steps-list">
            <div class="cap-step-item">
              <span class="step-num">1</span>
              <span><strong>${isUrdu ? 'Rozana Kharch Kami (Daily Reduction):' : 'Daily Reduction Required:'}</strong> ${isUrdu ? `Cap pura karne aur 20% bachat target bachane ke liye ab rozana apne kharche mein <strong>Rs. ${dailyCutRequired.toLocaleString()} (${dailyCutPercentage}%)</strong> ki kami karein.` : `To protect your 20% savings target, cut daily expenses by <strong>Rs. ${dailyCutRequired.toLocaleString()} (${dailyCutPercentage}%)</strong>.`}</span>
            </div>
            <div class="cap-step-item">
              <span class="step-num">2</span>
              <span><strong>${isUrdu ? 'Naya Rozana Spending Limit:' : 'New Daily Spending Target:'}</strong> ${isUrdu ? `Bajaye purane Rs. ${baseDailyCap.toLocaleString()} ke, ab aapka naya daily limit <strong>Rs. ${adjustedDailyCap.toLocaleString()} / din</strong> hona chahiye.` : `Instead of Rs. ${baseDailyCap.toLocaleString()}, aim for <strong>Rs. ${adjustedDailyCap.toLocaleString()} / day</strong>.`}</span>
            </div>
            ${todayOver > 0 ? `
            <div class="cap-step-item">
              <span class="step-num">3</span>
              <span><strong>${isUrdu ? 'Aaj Ka Overspend Recovery:' : 'Today\'s Overspend Recovery:'}</strong> ${isUrdu ? `Aaj aapne Rs. ${todayExpense.toLocaleString()} kharch kiye (Rs. ${todayOver.toLocaleString()} over cap). Kal ka kharcha sirf <strong>Rs. ${Math.max(0, adjustedDailyCap - todayOver).toLocaleString()}</strong> tak rakhein taake aaj ka extra kharcha kal hi balance ho jaye!` : `You spent Rs. ${todayExpense.toLocaleString()} today (Rs. ${todayOver.toLocaleString()} over cap). Keep tomorrow\'s spending under <strong>Rs. ${Math.max(0, adjustedDailyCap - todayOver).toLocaleString()}</strong> to rebalance immediately!`}</span>
            </div>` : `
            <div class="cap-step-item">
              <span class="step-num">3</span>
              <span><strong>${isUrdu ? 'Aaj Ka Status:' : 'Today\'s Status:'}</strong> ${isUrdu ? `Aaj aapne Rs. ${todayExpense.toLocaleString()} kharch kiye hain. Din ke bache hue hissay mein koshish karein ke Rs. ${Math.max(0, adjustedDailyCap - todayExpense).toLocaleString()} se ziada kharch na ho.` : `You have spent Rs. ${todayExpense.toLocaleString()} today. Limit any additional spending today to <strong>Rs. ${Math.max(0, adjustedDailyCap - todayExpense).toLocaleString()}</strong>.`}</span>
            </div>`}
          </div>
        </div>
      </div>
    `;
  } else {
    adviceHtml = `
      <div class="cap-advice-alert healthy">
        <i class="fa-solid fa-circle-check"></i>
        <div>
          <strong>${isUrdu ? '🌟 Zabardast Control! Aapka Kharcha Daily Cap Ke Andar Hai:' : '🌟 Excellent Control! Spending is Within Daily Cap:'}</strong>
          <p style="margin-bottom: 8px;">
            ${isUrdu ? `Masha\'Allah! Aap rozana daily cap (Rs. ${baseDailyCap.toLocaleString()} / din) ke andar disciplined tareeqe se kharch kar rahe hain. Mahine ke baqi <strong>${remainingDays}</strong> dino ke liye aapke paas <strong>Rs. ${remainingBudget.toLocaleString()}</strong> ka safe budget maujood hai.` : `You are spending within your daily cap (Rs. ${baseDailyCap.toLocaleString()} / day). You have a safe budget buffer of <strong>Rs. ${remainingBudget.toLocaleString()}</strong> for the remaining <strong>${remainingDays}</strong> days.`}
          </p>
          <div class="cap-steps-list">
            <div class="cap-step-item">
              <span class="step-num">✓</span>
              <span><strong>${isUrdu ? 'Kami Ki Zaroorat Nahi:' : 'No Reductions Needed:'}</strong> ${isUrdu ? 'Filhal aapko kharcha kam karne ki zaroorat nahi hai. Aap safe zone mein hain.' : 'You are comfortably pacing within your safe spending zone.'}</span>
            </div>
            <div class="cap-step-item">
              <span class="step-num">✓</span>
              <span><strong>${isUrdu ? 'Safe Daily Limit:' : 'Safe Daily Limit:'}</strong> ${isUrdu ? `Agle ${remainingDays} din aap rozana <strong>Rs. ${adjustedDailyCap.toLocaleString()} / din</strong> tak araam se kharch kar sakte hain aur phir bhi 20% bachat secure rahegi.` : `You can spend up to <strong>Rs. ${adjustedDailyCap.toLocaleString()} / day</strong> over the next ${remainingDays} days and still safeguard your 20% savings target.`}</span>
            </div>
            <div class="cap-step-item">
              <span class="step-num">✓</span>
              <span><strong>${isUrdu ? 'Aaj Ka Status:' : 'Today\'s Status:'}</strong> ${isUrdu ? `Aaj aapne <strong>Rs. ${todayExpense.toLocaleString()}</strong> kharch kiye hain (Gunjayish baqi: <strong>Rs. ${Math.max(0, baseDailyCap - todayExpense).toLocaleString()}</strong>).` : `You have spent <strong>Rs. ${todayExpense.toLocaleString()}</strong> today (Remaining room today: <strong>Rs. ${Math.max(0, baseDailyCap - todayExpense).toLocaleString()}</strong>).`}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const elAdviceBox = document.getElementById('dailyCapAdviceBox');
  if (elAdviceBox) {
    elAdviceBox.innerHTML = adviceHtml;
  }

  // --------------------------------------------------------------------------
  // Update 50/30/20 Ideal Budget Guide
  // --------------------------------------------------------------------------
  const elIncomeDisplay = document.getElementById('guideIncomeDisplay');
  if (elIncomeDisplay) {
    elIncomeDisplay.innerText = `Rs. ${totalIncome.toLocaleString()}`;
  }

  const needsTarget = Math.round(totalIncome * 0.5);
  const wantsTarget = Math.round(totalIncome * 0.3);
  const savingsTarget = Math.round(totalIncome * 0.2);

  const elNeedsVal = document.getElementById('guideNeedsVal');
  if (elNeedsVal) elNeedsVal.innerText = `Rs. ${needsTarget.toLocaleString()}`;

  const elWantsVal = document.getElementById('guideWantsVal');
  if (elWantsVal) elWantsVal.innerText = `Rs. ${wantsTarget.toLocaleString()}`;

  const elSavingsVal = document.getElementById('guideSavingsVal');
  if (elSavingsVal) elSavingsVal.innerText = `Rs. ${savingsTarget.toLocaleString()}`;

  // --------------------------------------------------------------------------
  // Populate Dynamic Actionable Tips List (Updated with dynamic Cap Reduction)
  // --------------------------------------------------------------------------
  const tipsList = document.getElementById('advisorTipsList');
  if (tipsList) {
    const tips = [];

    if (net < 0) {
      tips.push({
        icon: 'fa-hand-holding-dollar',
        title: isUrdu ? '1. Pay Yourself First (Aamadni aate hi 20% alag karein)' : '1. Pay Yourself First (Save 20% Upfront)',
        desc: isUrdu ? `Salary/Income aane par mahine ke aakhri bache hue paison ka intezar na karein. Pehle din hi kam az kam Rs. ${savingsTarget > 0 ? savingsTarget.toLocaleString() : '5,000'} kisi alag account ya committee mein save kar dein.` : `Don't wait for month-end leftovers to save. Immediately set aside at least Rs. ${savingsTarget > 0 ? savingsTarget.toLocaleString() : '5,000'} into a dedicated savings reserve or investment.`
      });
      tips.push({
        icon: 'fa-ban',
        title: isUrdu ? '2. Immediate Non-Essential Spending Freeze' : '2. Immediate Non-Essential Spending Freeze',
        desc: isUrdu ? `Aapka budget deficit mein hai. Agle mahine tak online shopping, baahir se khana, aur ghair zaroori purchases par 100% stop lagayein taake balance recover ho sake.` : `Your budget is in deficit. Put a pause on dining out, online shopping, and non-essential purchases until next month to help recover your balance.`
      });
      tips.push({
        icon: 'fa-hourglass-half',
        title: isUrdu ? '3. The 72-Hour Rule (Impulse Buying Control)' : '3. The 72-Hour Rule (Impulse Buying Control)',
        desc: isUrdu ? `Kisi bhi aisi cheez par jo foran zaroori na ho, khareedne se pehle 72 ghante intezar karein. Ziada tar shauq 3 din baad khatam ho jata hai aur paise bach jate hain.` : `Wait 72 hours before buying non-essential items. Most impulse urges fade within 3 days, saving you substantial money.`
      });
      tips.push({
        icon: 'fa-scissors',
        title: isUrdu ? `4. Daily Cap Deficit Cut (Rozana Rs. ${dailyCutRequired > 0 ? dailyCutRequired.toLocaleString() : '1,000'} Kami)` : `4. Daily Cap Deficit Cut (Reduce by Rs. ${dailyCutRequired > 0 ? dailyCutRequired.toLocaleString() : '1,000'}/day)`,
        desc: isUrdu ? `Deficit khatam karne ke liye mahine ke bache hue ${remainingDays} dino mein rozana kharche ko Rs. ${adjustedDailyCap.toLocaleString()} tak mehdood karein.` : `To eliminate your deficit, limit daily spending to Rs. ${adjustedDailyCap.toLocaleString()} over the remaining ${remainingDays} days.`
      });
    } else if (savingsRate < 20) {
      tips.push({
        icon: 'fa-piggy-bank',
        title: isUrdu ? '1. 20% Savings Target (Bachat ka Hadaf)' : '1. 20% Savings Target Benchmark',
        desc: isUrdu ? `Is mahine aapka savings rate ${savingsRate.toFixed(1)}% raha. Kam az kam 20% (Rs. ${savingsTarget.toLocaleString()}) bachane ke liye discretionary kharchon mein se 15% kami karein.` : `Your current savings rate is ${savingsRate.toFixed(1)}%. Trim discretionary spending by 15% to reach the recommended 20% benchmark (Rs. ${savingsTarget.toLocaleString()}).`
      });
      tips.push({
        icon: 'fa-repeat',
        title: isUrdu ? '2. Fixed vs Variable Outflows Audit' : '2. Fixed vs Variable Outflows Audit',
        desc: isUrdu ? `Aapke fixed rules (jaise ghar k kharcha, bills) ko examine karein. Jahan electricity, subscriptions ya fuel mein bachat mumkin ho, wahan control karein.` : `Review your recurring monthly expenses. Audit utility bills, unused subscriptions, and fuel costs for quick recurring savings.`
      });
      tips.push({
        icon: 'fa-utensils',
        title: isUrdu ? '3. Food & Dining Out Optimization' : '3. Food & Dining Out Optimization',
        desc: isUrdu ? `Tea, snacks, cafe visits aur food delivery ke chote chote kharche mahine ke aakhir mein hazaron ban jate hain. Ghar ke khane ko tarjeeh dein.` : `Frequent tea, snacks, coffee shop visits, and food deliveries add up to thousands by month-end. Cooking at home yields significant savings.`
      });
      if (dailyCutRequired > 0) {
        tips.push({
          icon: 'fa-scissors',
          title: isUrdu ? `4. Rozana Kharch Kami: Rs. ${dailyCutRequired.toLocaleString()} / Day Cut` : `4. Daily Spending Cut: Rs. ${dailyCutRequired.toLocaleString()} / Day`,
          desc: isUrdu ? `Daily cap pura karne ke liye agle ${remainingDays} dino mein rozana Rs. ${dailyCutRequired.toLocaleString()} (${dailyCutPercentage}%) kharcha kam karein (Naya target: Rs. ${adjustedDailyCap.toLocaleString()}/day).` : `Cut daily expenditure by Rs. ${dailyCutRequired.toLocaleString()} (${dailyCutPercentage}%) over the remaining ${remainingDays} days to meet your daily cap (New target: Rs. ${adjustedDailyCap.toLocaleString()}/day).`
        });
      } else {
        tips.push({
          icon: 'fa-wallet',
          title: isUrdu ? `4. Daily Spending Target: Rs. ${adjustedDailyCap > 0 ? adjustedDailyCap.toLocaleString() : baseDailyCap.toLocaleString()} / Day` : `4. Daily Spending Target: Rs. ${adjustedDailyCap > 0 ? adjustedDailyCap.toLocaleString() : baseDailyCap.toLocaleString()} / Day`,
          desc: isUrdu ? `Rozana ke kharche ko is had ke andar rakhne ki koshish karein taake month-end par Rs. ${savingsTarget.toLocaleString()} ka safe buffer bache.` : `Keep daily expenses within this limit to secure a safe buffer of Rs. ${savingsTarget.toLocaleString()} by month's end.`
        });
      }
    } else {
      tips.push({
        icon: 'fa-trophy',
        title: isUrdu ? '1. Maintain Momentum (Bachat ki Aadat Barqarar Rakhein)' : '1. Maintain Savings Momentum',
        desc: isUrdu ? `Aapka savings rate (${savingsRate.toFixed(1)}%) bohot zabardast hai! Is raqam (Rs. ${net.toLocaleString()}) ko ghair zaroori tor par kharch na hone dein.` : `Your savings rate (${savingsRate.toFixed(1)}%) is exceptional! Retain this surplus (Rs. ${net.toLocaleString()}) in your emergency buffer or investments.`
      });
      tips.push({
        icon: 'fa-shield-halved',
        title: isUrdu ? '2. Build 3-6 Months Emergency Fund' : '2. Build 3-6 Months Emergency Fund',
        desc: isUrdu ? `Kam az kam 3 se 6 mahine ke kharchon (approx Rs. ${(totalExpense * 3).toLocaleString()}) ka emergency fund kisi secure jagah jama karein taake mushkil waqt mein sukoon rahe.` : `Maintain an emergency cushion covering 3 to 6 months of expenses (approx Rs. ${(totalExpense * 3).toLocaleString()}) for unforeseen situations.`
      });
      tips.push({
        icon: 'fa-arrow-trend-up',
        title: isUrdu ? '3. Avoid Lifestyle Creep' : '3. Avoid Lifestyle Creep',
        desc: isUrdu ? `Aamadni barhne ke sath sath standards barhana aam baat hai, lekin apne fixed expenses ko hamesha 50% se kam rakhein.` : `As your income rises, keep your core fixed lifestyle obligations strictly under 50% to maintain your strong financial freedom.`
      });
      tips.push({
        icon: 'fa-circle-check',
        title: isUrdu ? `4. Safe Daily Limit: Rs. ${adjustedDailyCap > 0 ? adjustedDailyCap.toLocaleString() : baseDailyCap.toLocaleString()} / Day` : `4. Safe Daily Limit: Rs. ${adjustedDailyCap > 0 ? adjustedDailyCap.toLocaleString() : baseDailyCap.toLocaleString()} / Day`,
        desc: isUrdu ? `Aapka spending pace control mein hai. Agle ${remainingDays} din rozana is had ke andar rehte hue araam se kharch kar sakte hain.` : `Your spending pace is well within target. You can comfortably spend up to this limit each day over the remaining ${remainingDays} days.`
      });
    }

    tipsList.innerHTML = tips.map(tip => `
      <div class="tip-item">
        <div class="tip-icon"><i class="fa-solid ${tip.icon}"></i></div>
        <div class="tip-content">
          <strong>${tip.title}</strong>
          <p>${tip.desc}</p>
        </div>
      </div>
    `).join('');
  }
}

// ==========================================================================
// Modernized Excel Spreadsheet (.xlsx) Exporter
// ==========================================================================

// ==========================================================================
// Colorful & Executive Modern Excel Spreadsheet (.xlsx) Exporter
// ==========================================================================

function exportTransactionsToExcel() {
  if (typeof XLSX === 'undefined') {
    showToast("Excel export engine is loading, please try in a moment...", "error");
    return;
  }

  // 1. Gather filtered list of transactions for active month
  const monthFiltered = currentTransactions.filter(item => {
    if (activeMonthKey === 'ALL') return true;
    return (item.computedMonthKey || item.monthKey) === activeMonthKey;
  });

  if (monthFiltered.length === 0) {
    showToast("No transactions available to export for this period.", "error");
    return;
  }

  // Compute Metrics for the export
  let totalIncome = 0;
  let totalExpense = 0;
  monthFiltered.forEach(item => {
    if (item.type === 'IN') totalIncome += (item.amount || 0);
    else totalExpense += (item.amount || 0);
  });
  const net = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? ((net / totalIncome) * 100).toFixed(1) + '%' : '0.0%';
  const healthStatus = net < 0 ? 'Deficit Alert (Over budget)' : (totalIncome > 0 && (net / totalIncome) >= 0.2 ? 'Healthy Saver (Target met)' : 'Low Savings (Needs audit)');
  const monthLabel = formatMonthLabel(activeMonthKey);
  const exportTimestamp = new Date().toLocaleString('en-GB');

  // Create a new Workbook
  const wb = XLSX.utils.book_new();

  // Helper for applying styles to cells safely
  function setCellStyle(ws, r, c, style) {
    const ref = XLSX.utils.encode_cell({ r, c });
    if (!ws[ref]) {
      ws[ref] = { t: 's', v: '' };
    }
    ws[ref].s = Object.assign({}, ws[ref].s || {}, style);
  }

  // Common Border Styles
  const borderThinLight = {
    top: { style: "thin", color: { rgb: "E2E8F0" } },
    bottom: { style: "thin", color: { rgb: "E2E8F0" } },
    left: { style: "thin", color: { rgb: "E2E8F0" } },
    right: { style: "thin", color: { rgb: "E2E8F0" } }
  };

  const borderMediumIndigo = {
    top: { style: "medium", color: { rgb: "4338CA" } },
    bottom: { style: "medium", color: { rgb: "4338CA" } },
    left: { style: "thin", color: { rgb: "4338CA" } },
    right: { style: "thin", color: { rgb: "4338CA" } }
  };

  // -------------------------------------------------------------
  // Sheet 1: Transactions History (Full Color Theme)
  // -------------------------------------------------------------
  const sheet1Data = [
    ["SMARTFLOW EXPENSE TRACKER - EXECUTIVE REPORT", "", "", "", "", "", ""],
    ["Target Period:", monthLabel, "", "Exported On:", exportTimestamp, "", ""],
    ["", "", "", "", "", "", ""],
    ["EXECUTIVE FINANCIAL SUMMARY", "", "", "", "", "", ""],
    ["Total Income (PKR):", totalIncome, "Total Expense (PKR):", totalExpense, "Net Balance (PKR):", net, ""],
    ["Savings Rate:", savingsRate, "Financial Health Status:", healthStatus, "", "", ""],
    ["", "", "", "", "", "", ""],
    ["#", "Date & Time", "Title / Description", "Category", "Amount (PKR)", "Cashflow", "Month Key"]
  ];

  // Add individual transactions
  monthFiltered.forEach((tx, idx) => {
    let catText = 'Expense (OUT)';
    let flowSign = `- Rs. ${(tx.amount || 0).toLocaleString()}`;
    if (tx.type === 'IN') {
      catText = 'Income (IN)';
      flowSign = `+ Rs. ${(tx.amount || 0).toLocaleString()}`;
    } else if (tx.type === 'PERMANENT') {
      catText = 'Permanent Outflow';
    }

    sheet1Data.push([
      idx + 1,
      tx.timestamp || 'N/A',
      tx.title || 'Untitled',
      catText,
      tx.amount || 0,
      flowSign,
      tx.computedMonthKey || tx.monthKey || 'N/A'
    ]);
  });

  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data);

  // Set merged header banners
  ws1['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }, // Title Banner
    { s: { r: 3, c: 0 }, e: { r: 3, c: 6 } }  // Summary Header
  ];

  // Set spacious column widths
  ws1['!cols'] = [
    { wch: 6 },   // #
    { wch: 24 },  // Date & Time
    { wch: 32 },  // Title
    { wch: 22 },  // Category
    { wch: 18 },  // Amount
    { wch: 20 },  // Cashflow
    { wch: 14 }   // Month
  ];

  // 1. Style Main Title Banner (Row 0)
  for (let c = 0; c <= 6; c++) {
    setCellStyle(ws1, 0, c, {
      fill: { fgColor: { rgb: "1E1B4B" } }, // Deep Navy Indigo
      font: { name: "Calibri", sz: 14, bold: true, color: { rgb: "FFFFFF" } },
      alignment: { horizontal: "center", vertical: "center" }
    });
  }

  // 2. Style Period & Metadata (Row 1)
  for (let c = 0; c <= 6; c++) {
    setCellStyle(ws1, 1, c, {
      fill: { fgColor: { rgb: "F1F5F9" } },
      font: { name: "Calibri", sz: 10, bold: true, color: { rgb: "334155" } },
      alignment: { vertical: "center" }
    });
  }

  // 3. Style Executive Summary Title (Row 3)
  for (let c = 0; c <= 6; c++) {
    setCellStyle(ws1, 3, c, {
      fill: { fgColor: { rgb: "4F46E5" } }, // Vibrant Indigo Accent
      font: { name: "Calibri", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
      alignment: { horizontal: "center", vertical: "center" }
    });
  }

  // 4. Style Metrics Row (Row 4)
  // Income Metric (Cols 0-1)
  setCellStyle(ws1, 4, 0, { fill: { fgColor: { rgb: "D1FAE5" } }, font: { bold: true, color: { rgb: "065F46" } } });
  setCellStyle(ws1, 4, 1, { fill: { fgColor: { rgb: "D1FAE5" } }, font: { bold: true, color: { rgb: "065F46" }, sz: 12 }, alignment: { horizontal: "right" } });
  // Expense Metric (Cols 2-3)
  setCellStyle(ws1, 4, 2, { fill: { fgColor: { rgb: "FFE4E6" } }, font: { bold: true, color: { rgb: "9F1239" } } });
  setCellStyle(ws1, 4, 3, { fill: { fgColor: { rgb: "FFE4E6" } }, font: { bold: true, color: { rgb: "9F1239" }, sz: 12 }, alignment: { horizontal: "right" } });
  // Balance Metric (Cols 4-5)
  setCellStyle(ws1, 4, 4, { fill: { fgColor: { rgb: "DBEAFE" } }, font: { bold: true, color: { rgb: "1E40AF" } } });
  setCellStyle(ws1, 4, 5, { fill: { fgColor: { rgb: "DBEAFE" } }, font: { bold: true, color: { rgb: "1E40AF" }, sz: 12 }, alignment: { horizontal: "right" } });
  setCellStyle(ws1, 4, 6, { fill: { fgColor: { rgb: "DBEAFE" } } });

  // 5. Style Savings Rate & Status (Row 5)
  for (let c = 0; c <= 6; c++) {
    setCellStyle(ws1, 5, c, {
      fill: { fgColor: { rgb: "FEF3C7" } }, // Soft Amber
      font: { bold: true, color: { rgb: "92400E" } },
      alignment: { vertical: "center" }
    });
  }

  // 6. Style Table Headers (Row 7)
  for (let c = 0; c <= 6; c++) {
    setCellStyle(ws1, 7, c, {
      fill: { fgColor: { rgb: "312E81" } }, // Deep Midnight Indigo
      font: { name: "Calibri", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
      alignment: { horizontal: "center", vertical: "center" },
      border: borderMediumIndigo
    });
  }

  // 7. Style Each Data Row (Row 8+)
  monthFiltered.forEach((tx, idx) => {
    const r = 8 + idx;
    let rowBg = "F8FAFC"; // default
    let textRgb = "0F172A";
    let flowRgb = "0F172A";

    if (tx.type === 'IN') {
      rowBg = "F0FDF4"; // Fresh Light Green
      textRgb = "065F46";
      flowRgb = "059669";
    } else if (tx.type === 'PERMANENT') {
      rowBg = "FFFBEB"; // Light Amber
      textRgb = "92400E";
      flowRgb = "D97706";
    } else {
      rowBg = "FFF1F2"; // Soft Light Red/Rose
      textRgb = "9F1239";
      flowRgb = "E11D48";
    }

    // Apply color and borders across the row
    for (let c = 0; c <= 6; c++) {
      let align = "left";
      if (c === 0 || c === 6) align = "center";
      if (c === 1 || c === 3) align = "center";
      if (c === 4 || c === 5) align = "right";

      let isBold = (c === 4 || c === 5 || c === 3);

      setCellStyle(ws1, r, c, {
        fill: { fgColor: { rgb: rowBg } },
        font: {
          name: "Calibri",
          sz: 10,
          bold: isBold,
          color: { rgb: (c === 4 || c === 5) ? flowRgb : textRgb }
        },
        alignment: { horizontal: align, vertical: "center" },
        border: borderThinLight
      });
    }
  });

  XLSX.utils.book_append_sheet(wb, ws1, "Transactions History");

  // -------------------------------------------------------------
  // Sheet 2: Month-End Financial Advice & Savings Plan (Rich Purple Theme)
  // -------------------------------------------------------------
  const needsBudget = Math.round(totalIncome * 0.5);
  const wantsBudget = Math.round(totalIncome * 0.3);
  const savingsBudget = Math.round(totalIncome * 0.2);
  const maxMonthlyBudget = Math.round(totalIncome * 0.8);

  const now = new Date();
  let daysInMonth = 30;
  if (activeMonthKey !== 'ALL' && activeMonthKey.includes('-')) {
    const [yStr, mStr] = activeMonthKey.split('-');
    daysInMonth = new Date(parseInt(yStr, 10), parseInt(mStr, 10), 0).getDate();
  }
  const baseDailyCap = totalIncome > 0 ? Math.max(0, Math.floor(maxMonthlyBudget / daysInMonth)) : 0;
  const daysPassed = Math.min(daysInMonth, Math.max(1, now.getDate()));
  const remainingDays = Math.max(1, daysInMonth - daysPassed + 1);
  const remainingBudget = maxMonthlyBudget - totalExpense;
  const adjustedDailyCap = remainingBudget > 0 ? Math.floor(remainingBudget / remainingDays) : 0;
  const dailyCut = Math.max(0, baseDailyCap - adjustedDailyCap);

  const sheet2Data = [
    ["SMARTFLOW - MONTH-END SAVINGS & BUDGET ADVISOR", "", "", ""],
    ["Target Period:", monthLabel, "Generated At:", exportTimestamp],
    ["", "", "", ""],
    ["1. THE 50 / 30 / 20 BUDGET DISTRIBUTION TARGETS", "", "", ""],
    ["Budget Bucket", "Recommended %", "Target Amount (PKR)", "Description / Purpose"],
    ["Needs (Essentials)", "50% max", needsBudget, "Rent, groceries, utility bills, transportation"],
    ["Wants (Lifestyle)", "30% max", wantsBudget, "Dining out, entertainment, shopping, subscriptions"],
    ["Savings (Future)", "20% min", savingsBudget, "Emergency reserve, investments, wealth accumulation"],
    ["", "", "", ""],
    ["2. DAILY BUDGET & SPENDING PACING GUIDELINES", "", "", ""],
    ["Base Daily Spend Cap:", `Rs. ${baseDailyCap.toLocaleString()} / day`, "(Safe allowance to maintain 20% savings)", ""],
    ["Current Daily Pace Status:", dailyCut > 0 ? `Over Cap Pace: Cut Rs. ${dailyCut.toLocaleString()} / day needed` : "Within Cap: Spending pace is safe", "", ""],
    ["Adjusted Daily Cap for Remaining Days:", `Rs. ${adjustedDailyCap.toLocaleString()} / day`, `(${remainingDays} days remaining to balance budget)`, ""],
    ["", "", "", ""],
    ["3. ACTIONABLE MONEY-SAVING RULES & ADVICE", "", "", ""],
    ["Rule 1: Pay Yourself First", `Transfer at least 20% (Rs. ${savingsBudget.toLocaleString()}) into savings upon receiving income.`, "", ""],
    ["Rule 2: 72-Hour Rule", "Pause for 72 hours before non-essential purchases to curb impulse spending.", "", ""],
    ["Rule 3: Daily Cap Discipline", dailyCut > 0 ? `Reduce daily spending by Rs. ${dailyCut.toLocaleString()} to balance your month-end budget.` : "Keep daily expenses strictly within your target daily cap.", "", ""],
    ["Rule 4: Emergency Fund", `Maintain an emergency buffer covering at least 3 months of essential expenses (Rs. ${(totalExpense * 3).toLocaleString()}).`, "", ""]
  ];

  const ws2 = XLSX.utils.aoa_to_sheet(sheet2Data);
  ws2['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }, // Sheet 2 Banner
    { s: { r: 3, c: 0 }, e: { r: 3, c: 3 } }, // 50/30/20 Banner
    { s: { r: 9, c: 0 }, e: { r: 9, c: 3 } }, // Daily Pacing Banner
    { s: { r: 14, c: 0 }, e: { r: 14, c: 3 } } // Actionable Rules Banner
  ];

  ws2['!cols'] = [
    { wch: 30 },
    { wch: 22 },
    { wch: 25 },
    { wch: 65 }
  ];

  // Sheet 2 Styles
  // Main Title
  for (let c = 0; c <= 3; c++) {
    setCellStyle(ws2, 0, c, {
      fill: { fgColor: { rgb: "581C87" } }, // Deep Royal Purple
      font: { name: "Calibri", sz: 13, bold: true, color: { rgb: "FFFFFF" } },
      alignment: { horizontal: "center", vertical: "center" }
    });
  }

  // 50/30/20 Header
  for (let c = 0; c <= 3; c++) {
    setCellStyle(ws2, 3, c, {
      fill: { fgColor: { rgb: "7C3AED" } },
      font: { bold: true, color: { rgb: "FFFFFF" } },
      alignment: { horizontal: "center", vertical: "center" }
    });
  }

  // Table Columns Header (Row 4)
  for (let c = 0; c <= 3; c++) {
    setCellStyle(ws2, 4, c, {
      fill: { fgColor: { rgb: "EDE9FE" } },
      font: { bold: true, color: { rgb: "4C1D95" } },
      border: borderThinLight
    });
  }

  // Needs, Wants, Savings rows
  setCellStyle(ws2, 5, 0, { fill: { fgColor: { rgb: "ECFDF5" } }, font: { bold: true, color: { rgb: "065F46" } }, border: borderThinLight });
  setCellStyle(ws2, 5, 1, { fill: { fgColor: { rgb: "ECFDF5" } }, border: borderThinLight });
  setCellStyle(ws2, 5, 2, { fill: { fgColor: { rgb: "ECFDF5" } }, font: { bold: true, color: { rgb: "065F46" } }, alignment: { horizontal: "right" }, border: borderThinLight });
  setCellStyle(ws2, 5, 3, { fill: { fgColor: { rgb: "ECFDF5" } }, border: borderThinLight });

  setCellStyle(ws2, 6, 0, { fill: { fgColor: { rgb: "FFFBEB" } }, font: { bold: true, color: { rgb: "92400E" } }, border: borderThinLight });
  setCellStyle(ws2, 6, 1, { fill: { fgColor: { rgb: "FFFBEB" } }, border: borderThinLight });
  setCellStyle(ws2, 6, 2, { fill: { fgColor: { rgb: "FFFBEB" } }, font: { bold: true, color: { rgb: "92400E" } }, alignment: { horizontal: "right" }, border: borderThinLight });
  setCellStyle(ws2, 6, 3, { fill: { fgColor: { rgb: "FFFBEB" } }, border: borderThinLight });

  setCellStyle(ws2, 7, 0, { fill: { fgColor: { rgb: "EFF6FF" } }, font: { bold: true, color: { rgb: "1E40AF" } }, border: borderThinLight });
  setCellStyle(ws2, 7, 1, { fill: { fgColor: { rgb: "EFF6FF" } }, border: borderThinLight });
  setCellStyle(ws2, 7, 2, { fill: { fgColor: { rgb: "EFF6FF" } }, font: { bold: true, color: { rgb: "1E40AF" } }, alignment: { horizontal: "right" }, border: borderThinLight });
  setCellStyle(ws2, 7, 3, { fill: { fgColor: { rgb: "EFF6FF" } }, border: borderThinLight });

  // Section 2 Daily Pacing Banner
  for (let c = 0; c <= 3; c++) {
    setCellStyle(ws2, 9, c, {
      fill: { fgColor: { rgb: "4338CA" } },
      font: { bold: true, color: { rgb: "FFFFFF" } },
      alignment: { horizontal: "center", vertical: "center" }
    });
  }

  // Section 3 Rules Banner
  for (let c = 0; c <= 3; c++) {
    setCellStyle(ws2, 14, c, {
      fill: { fgColor: { rgb: "047857" } }, // Emerald Green
      font: { bold: true, color: { rgb: "FFFFFF" } },
      alignment: { horizontal: "center", vertical: "center" }
    });
  }

  // Actionable Rules rows styling
  for (let r = 15; r <= 18; r++) {
    for (let c = 0; c <= 3; c++) {
      setCellStyle(ws2, r, c, {
        fill: { fgColor: { rgb: r % 2 === 0 ? "F8FAFC" : "FFFFFF" } },
        font: { name: "Calibri", sz: 10, bold: c === 0, color: { rgb: c === 0 ? "065F46" : "334155" } },
        border: borderThinLight
      });
    }
  }

  XLSX.utils.book_append_sheet(wb, ws2, "Savings & Budget Advice");

  // -------------------------------------------------------------
  // Trigger file download
  // -------------------------------------------------------------
  const safeFilename = `SmartFlow_${activeMonthKey === 'ALL' ? 'AllTime' : activeMonthKey}_Report.xlsx`;
  XLSX.writeFile(wb, safeFilename);

  showToast(`📊 Colorful Executive Excel Report downloaded: ${safeFilename}`, 'success');
}

// ==========================================================================
// Inactivity & Background Security Timeout Engine
// ==========================================================================

let lastUserActivityTime = Date.now();
const INACTIVITY_LIMIT_MS = 15 * 60 * 1000; // 15 minutes idle time

function refreshUserActivity() {
  lastUserActivityTime = Date.now();
}

['touchstart', 'touchend', 'click', 'keydown', 'scroll'].forEach(eventName => {
  window.addEventListener(eventName, refreshUserActivity, { passive: true });
});

// Inactivity Checker
setInterval(() => {
  if (currentUser) {
    const idleSeconds = (Date.now() - lastUserActivityTime) / 1000;
    if (idleSeconds > 900) { // 15 minutes
      showToast("🔒 Auto-logout due to inactivity for security.", "info");
      handleLogout();
    }
  }
}, 30000);

// ==========================================================================
// MASTER ADMIN DASHBOARD ENGINE (Exclusively for hyjano040@gmail.com on PC)
// ==========================================================================

let allSystemTransactions = []; // Cached master records
let allSystemUsers = [];        // Cached user directory
let allSystemDeletedTransactions = []; // Cached deleted records audit trail
let currentAdminTab = 'ledger'; // 'ledger', 'users', 'deleted', or 'fuel'

function isVerifiedAdminUser() {
  return Boolean(
    currentUser &&
    currentUser.emailVerified &&
    currentUser.email &&
    ADMIN_EMAILS.includes(currentUser.email.toLowerCase().trim())
  );
}

function openAdminModal() {
  if (!isPCDesktopView() || !isVerifiedAdminUser()) {
    showToast("The Admin Panel is accessible only to verified Admin in PC desktop view.", "error");
    return;
  }
  const modal = document.getElementById('adminModal');
  if (!modal) return;
  modal.style.display = 'flex';
  if (typeof subscribeOfficialFuelPrices === 'function') subscribeOfficialFuelPrices();
  switchAdminTab('ledger');
  loadAdminAllTransactions();
}

function closeAdminModal() {
  const modal = document.getElementById('adminModal');
  if (modal) modal.style.display = 'none';
}

function switchAdminTab(tabName) {
  currentAdminTab = tabName;
  const ledgerView = document.getElementById('adminLedgerView');
  const usersView = document.getElementById('adminUsersView');
  const deletedView = document.getElementById('adminDeletedView');
  const fuelView = document.getElementById('adminFuelView');
  const ledgerBtn = document.getElementById('adminTabLedgerBtn');
  const usersBtn = document.getElementById('adminTabUsersBtn');
  const deletedBtn = document.getElementById('adminTabDeletedBtn');
  const fuelBtn = document.getElementById('adminTabFuelBtn');

  if (ledgerView) ledgerView.style.display = tabName === 'ledger' ? 'flex' : 'none';
  if (usersView) usersView.style.display = tabName === 'users' ? 'flex' : 'none';
  if (deletedView) deletedView.style.display = tabName === 'deleted' ? 'flex' : 'none';
  if (fuelView) fuelView.style.display = tabName === 'fuel' ? 'flex' : 'none';

  if (ledgerBtn) ledgerBtn.classList.toggle('active', tabName === 'ledger');
  if (usersBtn) usersBtn.classList.toggle('active', tabName === 'users');
  if (deletedBtn) deletedBtn.classList.toggle('active', tabName === 'deleted');
  if (fuelBtn) fuelBtn.classList.toggle('active', tabName === 'fuel');

  if (tabName === 'ledger') {
    renderAdminTable(allSystemTransactions);
  } else if (tabName === 'users') {
    renderAdminUsersTable(allSystemUsers);
  } else if (tabName === 'deleted') {
    renderAdminDeletedTable(allSystemDeletedTransactions);
  } else if (tabName === 'fuel') {
    loadAdminOfficialFuelManagement();
  }
}
window.switchAdminTab = switchAdminTab;

async function loadAdminAllTransactions(forceRefresh = false) {
  if (allSystemTransactions.length > 0 && !forceRefresh) {
    renderAdminTable(allSystemTransactions);
    renderAdminUsersTable(allSystemUsers);
    renderAdminDeletedTable(allSystemDeletedTransactions);
    return;
  }

  const loading = document.getElementById('adminLoadingState');
  const txTbody = document.getElementById('adminTransactionsTableBody');
  const userTbody = document.getElementById('adminUsersTableBody');
  const delTbody = document.getElementById('adminDeletedTransactionsTableBody');

  if (loading) loading.style.display = 'flex';
  if (txTbody) txTbody.innerHTML = '';
  if (userTbody) userTbody.innerHTML = '';
  if (delTbody) delTbody.innerHTML = '';

  try {
    // 1. Fetch all registered user accounts from Firestore 'users' collection
    const usersSnap = await db.collection('users').get();
    const userMap = {};
    const allUniqueUserIds = new Set();
    const userSpendMap = {};
    const userTxCountMap = {};

    usersSnap.forEach(doc => {
      allUniqueUserIds.add(doc.id);
      const uData = doc.data() || {};
      const fallbackName = formatNameFromEmail(uData.email);
      userMap[doc.id] = {
        uid: doc.id,
        email: uData.email || '',
        displayName: uData.displayName || fallbackName,
        password: uData.password || '',
        assignedByAdmin: !!uData.assignedByAdmin,
        lastSeen: uData.lastSeen || null
      };
    });

    // 2. Fetch ALL transactions across ALL users using collectionGroup('transactions')
    const allTxSnap = await db.collectionGroup('transactions').get();
    const records = [];
    let systemTotalIncome = 0;
    let systemTotalExpense = 0;

    allTxSnap.forEach(doc => {
      const data = doc.data() || {};
      const parentUserDoc = doc.ref.parent.parent;
      const uid = parentUserDoc ? parentUserDoc.id : (data.userId || 'Unknown');

      if (uid && uid !== 'Unknown') {
        allUniqueUserIds.add(uid);
        userTxCountMap[uid] = (userTxCountMap[uid] || 0) + 1;
      }

      let email = data.userEmail;
      let name = data.userName;
      let isMapped = false;

      if (email && email !== 'Anonymous' && isValidEmail(email)) {
        isMapped = true;
        name = name || formatNameFromEmail(email);
      } else if (userMap[uid] && userMap[uid].email) {
        email = userMap[uid].email;
        name = userMap[uid].displayName || formatNameFromEmail(userMap[uid].email);
        isMapped = true;
      } else {
        email = uid.length > 14 ? (uid.substring(0, 10) + '...') : uid;
        name = 'Account (' + email + ')';
      }

      const amount = Number(data.amount) || 0;
      const rawType = (data.type || 'OUT').toUpperCase().trim();
      const isIncome = rawType === 'IN' || rawType === 'INCOME';
      const isFixed = rawType === 'PERMANENT' || rawType === 'FIXED';
      const cleanType = isIncome ? 'IN' : (isFixed ? 'PERMANENT' : 'OUT');

      if (isIncome) {
        systemTotalIncome += amount;
      } else {
        systemTotalExpense += amount;
        if (uid) userSpendMap[uid] = (userSpendMap[uid] || 0) + amount;
      }

      records.push({
        id: doc.id,
        uid: uid,
        userEmail: email,
        userName: name,
        isMapped: isMapped,
        title: data.title || 'Untitled',
        amount: amount,
        type: cleanType,
        isIncome: isIncome,
        timestamp: data.timestamp || 'Recent',
        timestampMillis: data.timestampMillis || (data.createdAt && data.createdAt.toMillis ? data.createdAt.toMillis() : 0),
        monthKey: data.monthKey || ''
      });
    });

    // 3. Construct unified user directory array
    const usersList = [];
    allUniqueUserIds.forEach(uid => {
      const existing = userMap[uid] || { uid: uid, email: '', displayName: '', password: '', assignedByAdmin: false };
      usersList.push({
        uid: uid,
        email: existing.email || '',
        displayName: existing.displayName || formatNameFromEmail(existing.email),
        password: existing.password || '',
        isMapped: Boolean(existing.email && existing.email !== 'Anonymous' && isValidEmail(existing.email)),
        txCount: userTxCountMap[uid] || 0,
        totalSpent: userSpendMap[uid] || 0
      });
    });

    // Sort users: mapped/admin first, then by transaction count
    usersList.sort((a, b) => b.txCount - a.txCount);
    allSystemUsers = usersList;

    // 4. Fetch Deleted Transactions from Firestore 'deleted_transactions' collection
    const deletedRecords = [];
    try {
      const deletedSnap = await db.collection('deleted_transactions').get();
      deletedSnap.forEach(doc => {
        const data = doc.data() || {};
        const uid = data.userId || data.uid || data.deletedByUid || 'Unknown';
        let email = data.userEmail || (userMap[uid] ? userMap[uid].email : 'Anonymous');
        let name = data.userName || (userMap[uid] ? userMap[uid].displayName : formatNameFromEmail(email));

        deletedRecords.push({
          id: doc.id,
          originalId: data.originalId || doc.id,
          uid: uid,
          userEmail: email,
          userName: name,
          title: data.title || 'Untitled Record',
          amount: Number(data.amount) || 0,
          type: (data.type || 'OUT').toUpperCase(),
          timestamp: data.timestamp || 'Previous Record',
          deletedAtStr: data.deletedAtStr || (data.deletedAt && data.deletedAt.toDate ? data.deletedAt.toDate().toLocaleString() : 'Recently Deleted'),
          deletedAtMillis: data.deletedAtMillis || (data.deletedAt && data.deletedAt.toMillis ? data.deletedAt.toMillis() : Date.now()),
          deletedByEmail: data.deletedByEmail || email,
          status: data.status || 'DELETED'
        });
      });
    } catch (e) {
      console.log("Deleted transactions read notice:", e);
    }

    deletedRecords.sort((a, b) => (b.deletedAtMillis || 0) - (a.deletedAtMillis || 0));
    allSystemDeletedTransactions = deletedRecords;

    // 5. Update Quick Stat Cards & Tab Badges
    const totalUsersCount = allUniqueUserIds.size;
    const usersCountEl = document.getElementById('adminTotalUsers');
    const totalEntriesEl = document.getElementById('adminTotalEntries');
    const totalIncomeEl = document.getElementById('adminTotalIncome');
    const totalExpenseEl = document.getElementById('adminTotalExpense');
    const totalDeletedEl = document.getElementById('adminTotalDeleted');
    const tabTxCountEl = document.getElementById('adminTabTxCount');
    const tabUserCountEl = document.getElementById('adminTabUserCount');
    const tabDeletedCountEl = document.getElementById('adminTabDeletedCount');

    if (usersCountEl) usersCountEl.innerText = totalUsersCount;
    if (tabUserCountEl) tabUserCountEl.innerText = totalUsersCount;
    if (totalEntriesEl) totalEntriesEl.innerText = records.length;
    if (tabTxCountEl) tabTxCountEl.innerText = records.length;
    if (totalIncomeEl) totalIncomeEl.innerText = 'Rs. ' + systemTotalIncome.toLocaleString();
    if (totalExpenseEl) totalExpenseEl.innerText = 'Rs. ' + systemTotalExpense.toLocaleString();
    if (totalDeletedEl) totalDeletedEl.innerText = deletedRecords.length;
    if (tabDeletedCountEl) tabDeletedCountEl.innerText = deletedRecords.length;

    // 6. Sort all transactions newest first
    records.sort((a, b) => (b.timestampMillis || 0) - (a.timestampMillis || 0));
    allSystemTransactions = records;

    // 7. Render views
    renderAdminTable(allSystemTransactions);
    renderAdminUsersTable(allSystemUsers);
    renderAdminDeletedTable(allSystemDeletedTransactions);

  } catch (err) {
    console.error("Error loading master transactions:", err);
    showToast("Admin Load Error: " + err.message, "error");
    if (txTbody) {
      txTbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #ef4444; padding: 24px;">Failed to load entries: ${escapeHtml(err.message)}</td></tr>`;
    }
  } finally {
    if (loading) loading.style.display = 'none';
  }
}

function renderAdminTable(records) {
  const tbody = document.getElementById('adminTransactionsTableBody');
  const countSpan = document.getElementById('adminRecordCount');
  if (!tbody) return;

  if (countSpan) countSpan.innerText = `Showing ${records.length} entries`;

  if (records.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 30px;">No transaction records found matching your filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = records.map((item, index) => {
    let catClass = 'cat-variable';
    let catLabel = 'Expense (OUT)';
    let amtColor = '#f87171';
    let amtSign = '-';

    if (item.type === 'IN') {
      catClass = 'cat-income';
      catLabel = 'Income (IN)';
      amtColor = '#34d399';
      amtSign = '+';
    } else if (item.type === 'PERMANENT') {
      catClass = 'cat-permanent';
      catLabel = 'Fixed Monthly';
      amtColor = '#facc15';
      amtSign = '-';
    }

    const assignBtn = !item.isMapped ? `
      <button type="button" class="btn-assign-email" onclick="promptAssignUserEmail('${item.uid}')" title="Assign Email for this User ID">
        <i class="fa-solid fa-pen-to-square"></i> Set Email
      </button>` : '';

    return `
      <tr>
        <td style="color: #64748b; font-weight: 600;">${index + 1}</td>
        <td>
          <div class="admin-user-pill" title="User ID: ${escapeHtml(item.uid)}">
            <i class="fa-solid ${item.isMapped ? 'fa-user-check' : 'fa-id-badge'}"></i>
            <div class="admin-user-info-stack">
              <strong class="admin-user-name">${escapeHtml(item.userName || formatNameFromEmail(item.userEmail))}</strong>
              <span class="admin-user-subemail">${escapeHtml(item.userEmail)}</span>
            </div>
            ${assignBtn}
          </div>
        </td>
        <td style="color: #cbd5e1; font-size: 0.82rem;">${escapeHtml(item.timestamp)}</td>
        <td><strong style="color: #ffffff;">${escapeHtml(item.title)}</strong></td>
        <td><span class="admin-cat-pill ${catClass}">${catLabel}</span></td>
        <td style="text-align: right; font-weight: 700; color: ${amtColor}; font-size: 0.95rem;">
          ${amtSign}Rs. ${item.amount.toLocaleString()}
        </td>
      </tr>
    `;
  }).join('');
}

function renderAdminDeletedTable(records) {
  const tbody = document.getElementById('adminDeletedTransactionsTableBody');
  const countSpan = document.getElementById('adminDeletedRecordCount');
  if (!tbody) return;

  const list = records || allSystemDeletedTransactions;
  if (countSpan) countSpan.innerText = `Showing ${list.length} deleted audit records`;

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #94a3b8; padding: 30px;">
      <i class="fa-solid fa-trash-can" style="font-size: 2rem; color: #475569; margin-bottom: 8px; display: block;"></i>
      No deleted transactions found in audit log. All records are active.
    </td></tr>`;
    return;
  }

  tbody.innerHTML = list.map((item, index) => {
    let catClass = 'cat-variable';
    let catLabel = 'Expense (OUT)';
    let amtColor = '#f87171';
    let amtSign = '-';

    if (item.type === 'IN') {
      catClass = 'cat-income';
      catLabel = 'Income (IN)';
      amtColor = '#34d399';
      amtSign = '+';
    } else if (item.type === 'PERMANENT') {
      catClass = 'cat-permanent';
      catLabel = 'Fixed Monthly';
      amtColor = '#facc15';
      amtSign = '-';
    }

    return `
      <tr class="row-deleted-entry">
        <td style="color: #64748b; font-weight: 600;">${index + 1}</td>
        <td>
          <div class="admin-user-pill" title="User UID: ${escapeHtml(item.uid)}">
            <i class="fa-solid fa-user"></i>
            <div class="admin-user-info-stack">
              <strong class="admin-user-name">${escapeHtml(item.userName || formatNameFromEmail(item.userEmail))}</strong>
              <span class="admin-user-subemail">${escapeHtml(item.userEmail)}</span>
            </div>
          </div>
        </td>
        <td style="color: #cbd5e1; font-size: 0.8rem;">
          <div style="font-weight: 600; color: #f43f5e;"><i class="fa-solid fa-trash-arrow-up"></i> ${escapeHtml(item.deletedAtStr || 'Recently')}</div>
          <div style="font-size: 0.72rem; color: #64748b;">Orig: ${escapeHtml(item.timestamp || 'N/A')}</div>
        </td>
        <td>
          <strong style="color: #e2e8f0; text-decoration: line-through; opacity: 0.85;">${escapeHtml(item.title)}</strong>
        </td>
        <td><span class="admin-cat-pill ${catClass}">${catLabel}</span></td>
        <td style="text-align: right; font-weight: 700; color: ${amtColor}; font-size: 0.95rem; text-decoration: line-through;">
          ${amtSign}Rs. ${item.amount.toLocaleString()}
        </td>
        <td style="text-align: center;">
          <span class="badge-deleted-audit" title="Permanently retained in Admin audit log">
            <i class="fa-solid fa-shield-halved"></i> DELETED
          </span>
        </td>
      </tr>
    `;
  }).join('');
}

function filterAdminDeletedTable() {
  const query = (document.getElementById('adminDeletedSearchInput')?.value || '').toLowerCase().trim();
  if (!query) {
    renderAdminDeletedTable(allSystemDeletedTransactions);
    return;
  }
  const filtered = allSystemDeletedTransactions.filter(item => {
    return (item.title && item.title.toLowerCase().includes(query)) ||
      (item.userEmail && item.userEmail.toLowerCase().includes(query)) ||
      (item.userName && item.userName.toLowerCase().includes(query)) ||
      (item.amount && item.amount.toString().includes(query));
  });
  renderAdminDeletedTable(filtered);
}

function clearAdminDeletedSearch() {
  const input = document.getElementById('adminDeletedSearchInput');
  if (input) {
    input.value = '';
    const clearBtn = document.getElementById('clearAdminDeletedSearchBtn');
    if (clearBtn) clearBtn.style.display = 'none';
    filterAdminDeletedTable();
    input.focus();
  }
}
window.renderAdminDeletedTable = renderAdminDeletedTable;
window.filterAdminDeletedTable = filterAdminDeletedTable;
window.clearAdminDeletedSearch = clearAdminDeletedSearch;
window.clearAdminDeletedSearchFilter = clearAdminDeletedSearch;

function renderAdminUsersTable(users) {
  const tbody = document.getElementById('adminUsersTableBody');
  if (!tbody) return;

  if (users.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: #94a3b8; padding: 30px;">No user accounts found.</td></tr>`;
    return;
  }

  tbody.innerHTML = users.map((u, index) => {
    const isOwner = ADMIN_EMAILS.includes(u.email.toLowerCase().trim());
    const nameDisplay = `
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="font-weight: 700; color: #f8fafc; font-size: 0.88rem;">${escapeHtml(u.displayName || 'No Name Set')}</span>
        <button type="button" class="btn-user-action btn-user-edit" onclick="promptChangeUserDisplayName('${u.uid}', '${escapeHtml(u.displayName || '')}')" title="Change Display Name">
          <i class="fa-solid fa-pen-to-square"></i>
        </button>
      </div>`;

    const emailDisplay = u.isMapped ? `
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="color: #38bdf8; font-weight: 600;">${escapeHtml(u.email)}</span>
        ${isOwner ? '<span style="font-size: 0.7rem; background: rgba(250, 204, 21, 0.2); color: #facc15; padding: 2px 6px; border-radius: 4px; font-weight: 700;">ADMIN</span>' : ''}
      </div>` : `
      <div style="display: flex; align-items: center; gap: 8px;">
        <span class="user-status-pill user-status-missing"><i class="fa-solid fa-triangle-exclamation"></i> No Email Linked</span>
        <button type="button" class="btn-assign-email" onclick="promptAssignUserEmail('${u.uid}')">
          <i class="fa-solid fa-link"></i> Link Email
        </button>
      </div>`;

    let pwdDisplay = '';
    if (u.password) {
      pwdDisplay = `
        <div class="admin-pwd-pill">
          <input type="password" class="admin-pwd-input" id="adminPwdInput_${index}" value="${escapeHtml(u.password)}" readonly>
          <button type="button" class="btn-admin-pwd-action" onclick="toggleAdminPwdVisibility('adminPwdInput_${index}', this)" title="Show/Hide Password">
            <i class="fa-regular fa-eye"></i>
          </button>
          <button type="button" class="btn-admin-pwd-action" onclick="copyAdminPwd('${escapeHtml(u.password)}')" title="Copy Password">
            <i class="fa-regular fa-copy"></i>
          </button>
        </div>`;
    } else {
      pwdDisplay = `
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="font-size: 0.75rem; color: #94a3b8; font-style: italic;">Not Saved Yet</span>
          <button type="button" class="btn-user-action btn-user-edit" onclick="promptSetUserPassword('${u.uid}')" title="Set/Record Password for this User">
            <i class="fa-solid fa-key"></i> Set
          </button>
        </div>`;
    }

    const statusBadge = u.isMapped ? `
      <span class="user-status-pill user-status-connected"><i class="fa-solid fa-circle-check"></i> Connected</span>` : `
      <span class="user-status-pill user-status-missing"><i class="fa-solid fa-clock"></i> Pending Mapping</span>`;

    return `
      <tr>
        <td style="color: #64748b; font-weight: 600;">${index + 1}</td>
        <td>
          <code style="font-family: 'JetBrains Mono', monospace; font-size: 0.78rem; color: #a5b4fc; background: rgba(99, 102, 241, 0.1); padding: 3px 8px; border-radius: 6px; border: 1px solid rgba(99, 102, 241, 0.25);">
            ${escapeHtml(u.uid)}
          </code>
        </td>
        <td>${nameDisplay}</td>
        <td>${emailDisplay}</td>
        <td>${pwdDisplay}</td>
        <td>${statusBadge}</td>
        <td style="text-align: center; font-weight: 700; color: #f1f5f9;">${u.txCount}</td>
        <td style="text-align: right; font-weight: 700; color: #f87171;">Rs. ${u.totalSpent.toLocaleString()}</td>
        <td style="text-align: center;">
          <div style="display: inline-flex; gap: 5px; flex-wrap: wrap; justify-content: center;">
            <button type="button" class="btn-user-action btn-user-edit" onclick="promptChangeUserDisplayName('${u.uid}', '${escapeHtml(u.displayName || '')}')" title="Change Display Name">
              <i class="fa-solid fa-user-pen"></i> Name
            </button>
            <button type="button" class="btn-user-action btn-user-edit" onclick="promptAssignUserEmail('${u.uid}')" title="Change or Set Email">
              <i class="fa-solid fa-envelope"></i> Email
            </button>
            <button type="button" class="btn-user-action btn-user-edit" onclick="promptSetUserPassword('${u.uid}')" title="Set/Update Password">
              <i class="fa-solid fa-key"></i> Pass
            </button>
            <button type="button" class="btn-user-action btn-user-filter" onclick="filterTransactionsByUser('${escapeHtml(u.email || u.uid)}')" title="Filter ledger by this user">
              <i class="fa-solid fa-list"></i> Entries
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function promptChangeUserDisplayName(uid, currentName) {
  const entered = prompt(`Enter new Display Name for user (${currentName || uid}):`, currentName || "");
  if (entered === null) return;
  const cleanName = entered.trim();
  if (!cleanName) {
    showToast("Display name cannot be empty.", "error");
    return;
  }
  try {
    showToast("Updating display name...", "info");
    await db.collection('users').doc(uid).set({
      displayName: cleanName,
      nameUpdatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    if (currentUser && currentUser.uid === uid) {
      try {
        await currentUser.updateProfile({ displayName: cleanName });
      } catch (e) { }
      const nameTagEl = document.getElementById('userDisplayNameTag');
      if (nameTagEl) nameTagEl.innerText = cleanName;
      const emailTagEl = document.getElementById('userEmailTag');
      if (emailTagEl) {
        emailTagEl.innerText = currentUser.email || '';
      }
      const avatarText = document.getElementById('userAvatar');
      const avatarImg = document.getElementById('userAvatarImg');
      if (avatarText && (!avatarImg || avatarImg.style.display === 'none')) {
        avatarText.innerText = cleanName.charAt(0).toUpperCase();
      }
    }

    showToast(`✅ Display name updated to "${cleanName}"!`, "success");
    loadAdminAllTransactions(true);
  } catch (err) {
    showToast("Error updating display name: " + err.message, "error");
  }
}

async function promptSetUserPassword(uid) {
  const entered = prompt(`Enter Password to record for User ID (${uid}):\n(Admin directory will store and display this password for this account)`);
  if (!entered || !entered.trim()) return;
  const cleanPwd = entered.trim();
  try {
    showToast("Saving password to user record...", "info");
    await db.collection('users').doc(uid).set({
      password: cleanPwd,
      passwordUpdatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    showToast("✅ Password saved successfully in Admin directory!", "success");
    loadAdminAllTransactions(true);
  } catch (err) {
    showToast("Error updating password: " + err.message, "error");
  }
}

function toggleAdminPwdVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const icon = btn.querySelector('i');
  if (input.type === 'password') {
    input.type = 'text';
    if (icon) icon.className = 'fa-regular fa-eye-slash';
  } else {
    input.type = 'password';
    if (icon) icon.className = 'fa-regular fa-eye';
  }
}

function copyAdminPwd(text) {
  if (!text) {
    showToast("No password to copy.", "info");
    return;
  }
  navigator.clipboard.writeText(text).then(() => {
    showToast("📋 Password copied to clipboard!", "success");
  }).catch(() => {
    const el = document.createElement('textarea');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
    showToast("📋 Password copied to clipboard!", "success");
  });
}

function filterTransactionsByUser(identifier) {
  switchAdminTab('ledger');
  const searchInput = document.getElementById('adminSearchInput');
  if (searchInput) {
    searchInput.value = identifier;
    filterAdminTable();
  }
}

async function promptAssignUserEmail(uid) {
  const entered = prompt(`Enter Email Address for User ID (${uid}):\n(Copy the email from Firebase Console > Authentication tab and paste it here):`);
  if (!entered || !entered.trim() || !isValidEmail(entered.trim())) {
    if (entered) showToast("Please enter a valid email address.", "error");
    return;
  }
  const cleanEmail = entered.trim();
  try {
    showToast("Linking email to account...", "info");
    await db.collection('users').doc(uid).set({
      email: cleanEmail,
      assignedByAdmin: true,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    showToast(`✅ Email successfully linked to ${cleanEmail}!`, "success");
    loadAdminAllTransactions(true); // force reload to update both tables
  } catch (err) {
    showToast("Error updating user: " + err.message, "error");
  }
}

async function promptAddNewUserToDirectory() {
  const uid = prompt("Enter User UID from Firebase Console > Authentication tab:\n(e.g. 7qX89yZ2...)");
  if (!uid || !uid.trim()) return;

  const email = prompt(`Enter Registered Email for UID (${uid.trim()}):\n(e.g. user@gmail.com)`);
  if (!email || !email.trim() || !isValidEmail(email.trim())) {
    showToast("Please enter a valid email address.", "error");
    return;
  }

  const name = prompt(`Enter Display Name for this user (optional, press Enter to default):`, email.trim().split('@')[0]) || email.trim().split('@')[0];
  const pwd = prompt(`Enter Password for this account (optional):`, "") || "";

  const cleanUid = uid.trim();
  const cleanEmail = email.trim();

  try {
    showToast("Adding account to directory...", "info");
    const payload = {
      email: cleanEmail,
      displayName: name.trim(),
      assignedByAdmin: true,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    if (pwd.trim()) {
      payload.password = pwd.trim();
    }
    await db.collection('users').doc(cleanUid).set(payload, { merge: true });

    showToast(`✅ User ${cleanEmail} added to Directory!`, "success");
    loadAdminAllTransactions(true);
  } catch (err) {
    showToast("Error adding user: " + err.message, "error");
  }
}

function filterAdminTable() {
  const searchInput = document.getElementById('adminSearchInput');
  const clearBtn = document.getElementById('clearAdminSearchBtn');
  if (clearBtn) {
    clearBtn.style.display = (searchInput && searchInput.value.trim().length > 0) ? 'inline-flex' : 'none';
  }

  const searchTerm = (searchInput?.value || '').toLowerCase().trim();
  const categoryFilter = document.getElementById('adminCategorySelect')?.value || 'ALL';

  const filtered = allSystemTransactions.filter(item => {
    const matchesSearch = !searchTerm ||
      item.userEmail.toLowerCase().includes(searchTerm) ||
      item.userName.toLowerCase().includes(searchTerm) ||
      item.uid.toLowerCase().includes(searchTerm) ||
      item.title.toLowerCase().includes(searchTerm) ||
      item.amount.toString().includes(searchTerm);

    const matchesCategory = categoryFilter === 'ALL' || item.type === categoryFilter;

    return matchesSearch && matchesCategory;
  });

  renderAdminTable(filtered);
}

function clearAdminSearchFilter() {
  const input = document.getElementById('adminSearchInput');
  if (input) {
    input.value = '';
    const clearBtn = document.getElementById('clearAdminSearchBtn');
    if (clearBtn) clearBtn.style.display = 'none';
    filterAdminTable();
    input.focus();
  }
}

function filterAdminUsersTable() {
  const searchInput = document.getElementById('adminUserSearchInput');
  const clearBtn = document.getElementById('clearAdminUserSearchBtn');
  if (clearBtn) {
    clearBtn.style.display = (searchInput && searchInput.value.trim().length > 0) ? 'inline-flex' : 'none';
  }

  const term = (searchInput?.value || '').toLowerCase().trim();
  if (!term) {
    renderAdminUsersTable(allSystemUsers);
    return;
  }

  const filtered = allSystemUsers.filter(u =>
    u.uid.toLowerCase().includes(term) ||
    u.email.toLowerCase().includes(term) ||
    u.displayName.toLowerCase().includes(term) ||
    (u.password && u.password.toLowerCase().includes(term))
  );

  renderAdminUsersTable(filtered);
}

function clearAdminUserSearchFilter() {
  const input = document.getElementById('adminUserSearchInput');
  if (input) {
    input.value = '';
    const clearBtn = document.getElementById('clearAdminUserSearchBtn');
    if (clearBtn) clearBtn.style.display = 'none';
    filterAdminUsersTable();
    input.focus();
  }
}

function exportAdminDataExcel() {
  if (!allSystemTransactions || allSystemTransactions.length === 0) {
    showToast("No data to export.", "info");
    return;
  }

  const exportData = [
    ["SMARTFLOW MASTER SYSTEM AUDIT REPORT (ALL USERS)", "", "", "", "", "", ""],
    ["Generated By:", "Admin (hyjano040@gmail.com)", "", "Generated At:", new Date().toLocaleString(), "", ""],
    ["", "", "", "", "", "", ""],
    ["#", "User UID", "User Email", "User Name", "Date & Time", "Title / Source", "Category", "Amount (Rs.)"]
  ];

  allSystemTransactions.forEach((item, idx) => {
    const isIncome = item.type === 'IN';
    const isFixed = item.type === 'PERMANENT';
    const catName = isIncome ? 'Income (Money IN)' : (isFixed ? 'Fixed Monthly Outflow' : 'Expense (Money OUT)');
    const signedAmount = (isIncome ? '+ ' : '- ') + 'Rs. ' + item.amount.toLocaleString();

    exportData.push([
      idx + 1,
      item.uid,
      item.userEmail,
      item.userName,
      item.timestamp,
      item.title,
      catName,
      signedAmount
    ]);
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(exportData);
  XLSX.utils.book_append_sheet(wb, ws, "All Users Ledger");
  XLSX.writeFile(wb, `SmartFlow_Master_All_Users_${new Date().toISOString().slice(0, 10)}.xlsx`);
  showToast("📊 Master Excel Report downloaded successfully!", "success");
}

// --------------------------------------------------------------------------
// Admin Official Pakistan Fuel Price Management (app_config/official_fuel_prices)
// --------------------------------------------------------------------------
let adminImportedFuelSnapshotCandidate = null;

function formatAdminFuelDateTime(isoOrMs) {
  if (!isoOrMs) return '--';
  const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (isNaN(d.getTime())) return String(isoOrMs);
  return d.toLocaleString('en-PK', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function renderAdminFuelPanel() {
  const doc = officialFuelState.latestFirestoreDoc || null;
  const payload = officialFuelState.payload || null;
  const badge = document.getElementById('adminFuelSyncStatusBadge');
  const effEl = document.getElementById('adminFuelEffectiveDate');
  const lastSyncEl = document.getElementById('adminFuelLastSync');
  const srcNameEl = document.getElementById('adminFuelSourceName');
  const notifLink = document.getElementById('adminFuelNotifLink');

  const petrolPrice = doc?.petrolPrice ?? payload?.petrol?.applicablePrice ?? null;
  const dieselPrice = doc?.dieselPrice ?? payload?.diesel?.applicablePrice ?? null;
  const exDepotPetrol = doc?.exDepotPetrol ?? payload?.petrol?.exDepotPrice ?? null;
  const exDepotDiesel = doc?.exDepotDiesel ?? payload?.diesel?.exDepotPrice ?? null;
  const regions = doc?.regionalPrices || payload?.districts || {};
  const isbPrice = doc?.islamabadRetailPrice ?? regions?.islamabad?.ms ?? regions?.rawalpindi?.ms ?? null;
  const lahorePrice = doc?.lahoreRetailPrice ?? regions?.lahore?.ms ?? null;
  const effectiveDate = doc?.effectiveDate || payload?.petrol?.effectiveDate || '--';
  const lastVerifiedAt = doc?.lastVerifiedAt || payload?.lastVerifiedAt || payload?.fetchedAt || '';
  const syncStatus = doc?.syncStatus || (officialFuelState.status === 'updated' ? 'verified' : officialFuelState.status) || 'cached';
  const sourceName = doc?.sourceName || payload?.petrol?.sourceName || 'OGRA Pakistan';
  const notifUrl = doc?.officialNotificationUrl || payload?.petrol?.notificationUrl || payload?.petrol?.sourceUrl || 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2';

  if (badge) {
    const statusMap = {
      verified: { label: 'Verified Official Snapshot', cls: 'status-verified' },
      manual_verified: { label: 'Admin Verified Manual', cls: 'status-verified' },
      cached: { label: 'Cached Price', cls: 'status-cached' },
      update_pending: { label: 'Update Pending', cls: 'status-cached' },
      error: { label: 'Sync Error (Cached Preserved)', cls: 'status-failed' }
    };
    const meta = statusMap[syncStatus] || { label: doc ? 'Cached Snapshot' : 'No Snapshot Saved', cls: 'status-cached' };
    badge.className = `admin-fuel-badge ${meta.cls}`;
    badge.innerText = meta.label;
  }
  if (effEl) effEl.innerText = effectiveDate || '--';
  if (lastSyncEl) lastSyncEl.innerText = formatAdminFuelDateTime(lastVerifiedAt);
  if (srcNameEl) srcNameEl.innerText = sourceName;
  if (notifLink) {
    notifLink.href = /^https?:\/\//i.test(notifUrl) ? notifUrl : 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2';
    notifLink.title = notifUrl;
  }

  const el = (id) => document.getElementById(id);
  if (el('adminFuelPetrolVal')) el('adminFuelPetrolVal').innerText = petrolPrice ? `Rs. ${Number(petrolPrice).toFixed(2)} /L` : 'Rs. -- /L';
  const pDelta = doc?.petrolPriceChange ?? payload?.petrol?.priceChange;
  if (el('adminFuelPetrolDelta')) {
    el('adminFuelPetrolDelta').innerText = Number.isFinite(Number(pDelta))
      ? `${Number(pDelta) > 0 ? '+' : ''}${Number(pDelta).toFixed(2)} vs prev Rs. ${Number(doc?.previousPetrolPrice ?? payload?.petrol?.previousPrice ?? 0).toFixed(2)}`
      : 'No delta data';
  }
  if (el('adminFuelDieselVal')) el('adminFuelDieselVal').innerText = dieselPrice ? `Rs. ${Number(dieselPrice).toFixed(2)} /L` : 'Rs. -- /L';
  const dDelta = doc?.dieselPriceChange ?? payload?.diesel?.priceChange;
  if (el('adminFuelDieselDelta')) {
    el('adminFuelDieselDelta').innerText = Number.isFinite(Number(dDelta))
      ? `${Number(dDelta) > 0 ? '+' : ''}${Number(dDelta).toFixed(2)} vs prev`
      : 'No delta data';
  }
  if (el('adminFuelExDepotVal')) {
    el('adminFuelExDepotVal').innerText = exDepotPetrol
      ? `Rs. ${Number(exDepotPetrol).toFixed(2)}${exDepotDiesel ? ' / ' + Number(exDepotDiesel).toFixed(2) : ''}`
      : 'Rs. -- /L';
  }
  if (el('adminFuelExDepotDate')) el('adminFuelExDepotDate').innerText = `Effective: ${doc?.exDepotDate || payload?.petrol?.exDepotDate || '--'}`;
  if (el('adminFuelIsbVal')) el('adminFuelIsbVal').innerText = isbPrice ? `Rs. ${Number(isbPrice).toFixed(2)} /L` : 'Rs. -- /L';
  if (el('adminFuelLahoreVal')) el('adminFuelLahoreVal').innerText = lahorePrice ? `Rs. ${Number(lahorePrice).toFixed(2)} /L` : 'Rs. -- /L';

  // Regional grid
  const regGrid = el('adminFuelRegionalGrid');
  if (regGrid) {
    const entries = Object.entries(regions || {}).sort((a, b) => a[0].localeCompare(b[0]));
    if (entries.length === 0) {
      regGrid.innerHTML = '<span style="color: #94a3b8; font-size: 0.8rem;">No regional breakdown in current snapshot.</span>';
    } else {
      regGrid.innerHTML = entries.map(([city, info]) => `
        <div class="admin-fuel-region-chip">
          <strong>${escapeHtml(city)}</strong>
          <span>MS: Rs. ${Number(info.ms).toFixed(2)}</span>
          <small>HSD: ${info.hsd ? 'Rs. ' + Number(info.hsd).toFixed(2) : '--'} • ${escapeHtml(info.depot || '')}</small>
        </div>
      `).join('');
    }
  }

  // Price history table (deduplicated)
  const histBody = el('adminFuelHistoryBody');
  if (histBody) {
    const rawHist = (doc?.priceHistory && doc.priceHistory.length) ? doc.priceHistory : (officialFuelState.history || []);
    const sortedHist = [...rawHist].filter(h => h && h.date).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (sortedHist.length === 0) {
      histBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #94a3b8;">No verified official history recorded yet.</td></tr>';
    } else {
      histBody.innerHTML = sortedHist.map(h => `
        <tr>
          <td><strong>${escapeHtml(h.date)}</strong></td>
          <td style="color: #34d399; font-weight: 700;">Rs. ${Number(h.petrolPrice).toFixed(2)}</td>
          <td>${h.dieselPrice ? 'Rs. ' + Number(h.dieselPrice).toFixed(2) : '--'}</td>
          <td>${h.exDepotPetrol ? 'Rs. ' + Number(h.exDepotPetrol).toFixed(2) : '--'}</td>
          <td style="font-size: 0.76rem;">
            ${escapeHtml(h.sourceName || 'OGRA')}
            ${h.sourceUrl && /^https?:\/\//i.test(h.sourceUrl) ? `• <a href="${escapeHtml(h.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;">Link</a>` : ''}
          </td>
        </tr>
      `).join('');
    }
  }
}

async function loadAdminOfficialFuelManagement() {
  if (!isVerifiedAdminUser()) return;
  try {
    const snap = await db.collection('app_config').doc('official_fuel_prices').get();
    if (snap.exists) {
      officialFuelState.latestFirestoreDoc = snap.data() || null;
      const converted = convertFirestoreFuelDocToPayload(officialFuelState.latestFirestoreDoc);
      if (converted) applyOfficialFuelPayloadToState(converted, { fromFirestore: true, silent: true });
    }
  } catch (e) {
    console.warn('loadAdminOfficialFuelManagement read warning:', e?.message);
  }
  renderAdminFuelPanel();
}

async function refreshAdminOfficialFuelPrices() {
  if (!isVerifiedAdminUser()) {
    showToast("Verified Admin privileges required.", "error");
    return;
  }
  const btn = document.getElementById('adminFuelRefreshBtn');
  if (btn) btn.disabled = true;
  try {
    const res = await refreshOfficialFuelPrice({ force: true, silent: false });
    await loadAdminOfficialFuelManagement();
    if (res?.ok && res.payload?.cache?.source === 'ogra_live' && res.payload.petrol) {
      if (confirm(`Fresh official OGRA prices fetched (Petrol Rs. ${res.payload.petrol.applicablePrice.toFixed(2)}/L, Effective ${res.payload.petrol.effectiveDate}). Publish this to Firestore app_config/official_fuel_prices for all users?`)) {
        await saveOfficialFuelSnapshotFromAdmin({
          petrolPrice: res.payload.petrol.applicablePrice,
          dieselPrice: res.payload.diesel?.applicablePrice ?? null,
          exDepotPetrol: res.payload.petrol.exDepotPrice ?? null,
          exDepotDiesel: res.payload.diesel?.exDepotPrice ?? null,
          exDepotDate: res.payload.petrol.exDepotDate ?? null,
          regionalPrices: res.payload.districts || {},
          depots: res.payload.depots || {},
          previousPetrolPrice: res.payload.petrol.previousPrice ?? null,
          previousDieselPrice: res.payload.diesel?.previousPrice ?? null,
          petrolPriceChange: res.payload.petrol.priceChange ?? null,
          dieselPriceChange: res.payload.diesel?.priceChange ?? null,
          effectiveDate: res.payload.petrol.effectiveDate,
          priceBasis: res.payload.petrol.priceBasis || 'official_retail_pump',
          priceBasisLabel: res.payload.petrol.priceBasisLabel || 'Official Retail Pump Median',
          retailRange: res.payload.petrol.retailRange || null,
          officialNotificationUrl: res.payload.petrol.notificationUrl || res.payload.petrol.sourceUrl || '',
          exDepotNotificationUrl: res.payload.petrol.exDepotNotificationUrl || null,
          sourceUrl: res.payload.petrol.sourceUrl || 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2',
          sourceName: res.payload.petrol.sourceName || 'OGRA Pakistan',
          notificationTitle: res.payload.petrol.notificationTitle || 'OGRA Official Price Notification',
          syncStatus: 'verified'
        });
      }
    }
  } finally {
    if (btn) btn.disabled = false;
    renderAdminFuelPanel();
  }
}

function toggleAdminManualFuelForm(forceShow = null) {
  const form = document.getElementById('adminManualFuelForm');
  if (!form) return;
  const show = forceShow !== null ? Boolean(forceShow) : (form.style.display === 'none' || !form.style.display);
  form.style.display = show ? 'block' : 'none';
  if (show) {
    const doc = officialFuelState.latestFirestoreDoc;
    const p = officialFuelState.payload?.petrol;
    const d = officialFuelState.payload?.diesel;
    const setVal = (id, val) => { const el = document.getElementById(id); if (el && val !== null && val !== undefined && !el.value) el.value = val; };
    setVal('adminManPetrol', doc?.petrolPrice ?? p?.applicablePrice ?? '');
    setVal('adminManDiesel', doc?.dieselPrice ?? d?.applicablePrice ?? '');
    setVal('adminManExDepot', doc?.exDepotPetrol ?? p?.exDepotPrice ?? '');
    setVal('adminManIsb', doc?.islamabadRetailPrice ?? doc?.regionalPrices?.islamabad?.ms ?? '');
    setVal('adminManLahore', doc?.lahoreRetailPrice ?? doc?.regionalPrices?.lahore?.ms ?? '');
    const effInput = document.getElementById('adminManEffDate');
    if (effInput && !effInput.value) effInput.value = doc?.effectiveDate || p?.effectiveDate || getPakistanTodayYMDClient();
  }
}

async function saveOfficialFuelSnapshotFromAdmin(patchData) {
  if (!isVerifiedAdminUser()) {
    throw new Error('Unauthorized: Verified Admin privileges required.');
  }
  const existing = officialFuelState.latestFirestoreDoc || {};
  const todayPst = getPakistanTodayYMDClient();
  const effDate = String(patchData.effectiveDate || '').slice(0, 10);
  if (!effDate || !/^\d{4}-\d{2}-\d{2}$/.test(effDate)) {
    throw new Error('Valid effective date (YYYY-MM-DD) is required.');
  }
  if (effDate > todayPst) {
    throw new Error(`Effective date ${effDate} is in the future (Pakistan time today is ${todayPst}).`);
  }
  const petrol = Math.round(Number(patchData.petrolPrice) * 100) / 100;
  if (!Number.isFinite(petrol) || petrol < 50 || petrol > 1200) {
    throw new Error('Petrol price must be between Rs. 50 and Rs. 1200.');
  }

  const nowIso = new Date().toISOString();
  const prevHistory = Array.isArray(existing.priceHistory) ? existing.priceHistory : [];
  const priceType = patchData.priceBasis || 'official_retail_pump';
  const newPoint = {
    date: effDate,
    fuelType: 'Petrol (MS)',
    petrolPrice: petrol,
    dieselPrice: (patchData.dieselPrice && Number(patchData.dieselPrice) >= 50) ? Math.round(Number(patchData.dieselPrice) * 100) / 100 : null,
    exDepotPetrol: (patchData.exDepotPetrol && Number(patchData.exDepotPetrol) >= 50) ? Math.round(Number(patchData.exDepotPetrol) * 100) / 100 : null,
    priceType,
    sourceName: patchData.sourceName || 'OGRA Pakistan',
    sourceUrl: patchData.officialNotificationUrl || '',
    verifiedAt: nowIso
  };

  // Deduplicate priceHistory cleanly by (date + priceType)
  const histMap = new Map();
  prevHistory.forEach(h => {
    if (h && h.date && Number.isFinite(Number(h.petrolPrice))) {
      histMap.set(`${h.date}::${h.priceType || 'official_retail_pump'}`, h);
    }
  });
  histMap.set(`${newPoint.date}::${newPoint.priceType}`, newPoint);
  const mergedHist = [...histMap.values()].sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-60);

  const prevSorted = [...histMap.values()].filter(h => h.date < effDate).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const prevEntry = prevSorted[0] || null;
  const previousPetrolPrice = patchData.previousPetrolPrice ?? (prevEntry ? Number(prevEntry.petrolPrice) : existing.petrolPrice && existing.effectiveDate < effDate ? Number(existing.petrolPrice) : null);
  const petrolPriceChange = patchData.petrolPriceChange ?? (previousPetrolPrice ? Math.round((petrol - previousPetrolPrice) * 100) / 100 : null);

  const mergedRegions = { ...(existing.regionalPrices || {}), ...(patchData.regionalPrices || {}) };
  if (patchData.islamabadRetailPrice && Number(patchData.islamabadRetailPrice) >= 50) {
    const isb = Math.round(Number(patchData.islamabadRetailPrice) * 100) / 100;
    mergedRegions.islamabad = { ...(mergedRegions.islamabad || { depot: 'Sihala' }), ms: isb, hsd: newPoint.dieselPrice || mergedRegions.islamabad?.hsd || null };
    mergedRegions.rawalpindi = { ...(mergedRegions.rawalpindi || { depot: 'Sihala' }), ms: isb, hsd: newPoint.dieselPrice || mergedRegions.rawalpindi?.hsd || null };
  }
  if (patchData.lahoreRetailPrice && Number(patchData.lahoreRetailPrice) >= 50) {
    const lhr = Math.round(Number(patchData.lahoreRetailPrice) * 100) / 100;
    mergedRegions.lahore = { ...(mergedRegions.lahore || { depot: 'Machike' }), ms: lhr, hsd: newPoint.dieselPrice || mergedRegions.lahore?.hsd || null };
  }

  const finalDoc = {
    schemaVersion: 1,
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    petrolPrice: petrol,
    dieselPrice: newPoint.dieselPrice,
    exDepotPetrol: newPoint.exDepotPetrol ?? existing.exDepotPetrol ?? null,
    exDepotDiesel: patchData.exDepotDiesel ?? existing.exDepotDiesel ?? null,
    exDepotDate: patchData.exDepotDate || existing.exDepotDate || effDate,
    islamabadRetailPrice: mergedRegions.islamabad?.ms ?? null,
    rawalpindiRetailPrice: mergedRegions.rawalpindi?.ms ?? mergedRegions.islamabad?.ms ?? null,
    lahoreRetailPrice: mergedRegions.lahore?.ms ?? null,
    regionalPrices: mergedRegions,
    depots: patchData.depots || existing.depots || {},
    previousPetrolPrice: previousPetrolPrice ?? null,
    previousDieselPrice: patchData.previousDieselPrice ?? existing.previousDieselPrice ?? null,
    petrolPriceChange: petrolPriceChange ?? null,
    dieselPriceChange: patchData.dieselPriceChange ?? existing.dieselPriceChange ?? null,
    effectiveDate: effDate,
    priceBasis: priceType,
    priceBasisLabel: patchData.priceBasisLabel || (priceType === 'manual_admin_verified' ? 'Admin Verified Official Rate' : 'Official Retail Pump Median'),
    retailRange: patchData.retailRange || existing.retailRange || null,
    officialNotificationUrl: patchData.officialNotificationUrl || '',
    exDepotNotificationUrl: patchData.exDepotNotificationUrl || existing.exDepotNotificationUrl || null,
    sourceUrl: patchData.sourceUrl || patchData.officialNotificationUrl || 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2',
    sourceName: patchData.sourceName || 'OGRA Pakistan',
    notificationTitle: patchData.notificationTitle || `Official Notification (${effDate})`,
    fetchedAt: nowIso,
    lastVerifiedAt: nowIso,
    lastVerifiedAtMs: Date.now(),
    syncStatus: patchData.syncStatus || 'verified',
    priceHistory: mergedHist
  };

  await db.collection('app_config').doc('official_fuel_prices').set(finalDoc, { merge: false });
  const histDocId = `${newPoint.date}_${String(newPoint.priceType).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  await db.collection('app_config').doc('official_fuel_prices').collection('history').doc(histDocId).set(newPoint, { merge: true });

  officialFuelState.latestFirestoreDoc = finalDoc;
  const converted = convertFirestoreFuelDocToPayload(finalDoc);
  if (converted) applyOfficialFuelPayloadToState(converted, { fromFirestore: true, silent: true });
  renderAdminFuelPanel();
  showToast(`✅ Official Petrol Price snapshot (Rs. ${petrol.toFixed(2)}/L, Effective ${effDate}) saved to Firestore!`, 'success');
}

async function submitAdminManualFuelUpdate() {
  if (!isVerifiedAdminUser()) {
    showToast("Only verified Administrators can update official fuel prices.", "error");
    return;
  }
  const petrol = parseFloat(document.getElementById('adminManPetrol')?.value);
  const dieselRaw = parseFloat(document.getElementById('adminManDiesel')?.value);
  const exDepotRaw = parseFloat(document.getElementById('adminManExDepot')?.value);
  const isbRaw = parseFloat(document.getElementById('adminManIsb')?.value);
  const lhrRaw = parseFloat(document.getElementById('adminManLahore')?.value);
  const effDate = document.getElementById('adminManEffDate')?.value?.trim() || '';
  const sourceName = document.getElementById('adminManSourceName')?.value?.trim() || '';
  const notifRef = document.getElementById('adminManNotifRef')?.value?.trim() || '';
  const confirmedChk = document.getElementById('adminManConfirmChk')?.checked;

  if (!Number.isFinite(petrol) || petrol < 50 || petrol > 1200) {
    showToast("Enter a valid verified petrol price between Rs. 50 and Rs. 1200.", "error");
    return;
  }
  if (!sourceName || !notifRef || notifRef.length < 6) {
    showToast("An official source name and notification URL / reference are mandatory.", "error");
    return;
  }
  if (!confirmedChk) {
    showToast("Please check the verification confirmation box before saving.", "warning");
    return;
  }
  if (!confirm(`Confirm publishing Official Petrol Rate Rs. ${petrol.toFixed(2)}/L (Effective ${effDate}) from source "${sourceName}" to Firestore for all SmartFlow users?`)) {
    return;
  }

  const btn = document.getElementById('adminManSubmitBtn');
  if (btn) btn.disabled = true;
  try {
    await saveOfficialFuelSnapshotFromAdmin({
      petrolPrice: petrol,
      dieselPrice: Number.isFinite(dieselRaw) && dieselRaw >= 50 ? dieselRaw : null,
      exDepotPetrol: Number.isFinite(exDepotRaw) && exDepotRaw >= 50 ? exDepotRaw : null,
      islamabadRetailPrice: Number.isFinite(isbRaw) && isbRaw >= 50 ? isbRaw : null,
      lahoreRetailPrice: Number.isFinite(lhrRaw) && lhrRaw >= 50 ? lhrRaw : null,
      effectiveDate: effDate,
      sourceName,
      officialNotificationUrl: notifRef,
      priceBasis: 'manual_admin_verified',
      priceBasisLabel: `Verified Official (${sourceName})`,
      syncStatus: 'manual_verified'
    });
    toggleAdminManualFuelForm(false);
  } catch (err) {
    showToast(`Save failed: ${err?.message || 'Permission or validation error'}`, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

function triggerAdminImportOgraPdf() {
  if (!isVerifiedAdminUser()) {
    showToast("Verified Admin privileges required.", "error");
    return;
  }
  const input = document.getElementById('adminImportOgraPdfInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

function closeAdminImportedFuelPreview() {
  adminImportedFuelSnapshotCandidate = null;
  const box = document.getElementById('adminImportedFuelPreviewBox');
  if (box) box.style.display = 'none';
}

async function extractOgraPdfChunksInBrowser(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let header = '';
  for (let i = 0; i < Math.min(16, bytes.length); i++) header += String.fromCharCode(bytes[i]);
  if (!header.includes('%PDF-')) throw new Error('Selected file is not a valid PDF document.');

  let latin = '';
  const chunkLen = 32768;
  for (let i = 0; i < bytes.length; i += chunkLen) {
    latin += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunkLen)));
  }

  const inflateDeflate = async (rawSlice) => {
    if (typeof DecompressionStream !== 'function') return '';
    for (const fmt of ['deflate', 'deflate-raw']) {
      try {
        const ds = new DecompressionStream(fmt);
        const writer = ds.writable.getWriter();
        writer.write(rawSlice);
        writer.close();
        const outBuf = await new Response(ds.readable).arrayBuffer();
        const outBytes = new Uint8Array(outBuf);
        let txt = '';
        for (let i = 0; i < outBytes.length; i += chunkLen) {
          txt += String.fromCharCode(...outBytes.subarray(i, Math.min(outBytes.length, i + chunkLen)));
        }
        return txt;
      } catch { }
    }
    return '';
  };

  const offsets = [];
  const objRx = /(\d+)\s+\d+\s+obj\b/g;
  let m;
  while ((m = objRx.exec(latin)) !== null) offsets.push({ id: m[1], idx: m.index });

  const endStreamBytes = [101, 110, 100, 115, 116, 114, 101, 97, 109]; // 'endstream'
  const findEndStream = (fromIdx) => {
    outer: for (let p = fromIdx; p <= bytes.length - endStreamBytes.length; p++) {
      for (let k = 0; k < endStreamBytes.length; k++) {
        if (bytes[p + k] !== endStreamBytes[k]) continue outer;
      }
      return p;
    }
    return -1;
  };

  const streams = [];
  for (let i = 0; i < offsets.length; i++) {
    const start = offsets[i].idx;
    const end = i + 1 < offsets.length ? offsets[i + 1].idx : latin.length;
    const slice = latin.slice(start, end);
    const sIdx = slice.indexOf('stream');
    if (sIdx === -1) continue;
    const dict = slice.slice(0, sIdx);
    let st = start + sIdx + 6;
    if (bytes[st] === 13 && bytes[st + 1] === 10) st += 2;
    else if (bytes[st] === 10 || bytes[st] === 13) st += 1;
    const eIdx = findEndStream(st);
    if (eIdx <= st) continue;
    const rawSlice = bytes.slice(st, eIdx);
    const streamTxt = dict.includes('/FlateDecode') ? await inflateDeflate(rawSlice) : latin.slice(st, eIdx);
    if (streamTxt && (streamTxt.includes('Tj') || streamTxt.includes('TJ'))) {
      streams.push(streamTxt);
    }
  }

  const outChunks = [];
  for (const st of streams) {
    let cur = '', i = 0, n = st.length;
    while (i < n) {
      if (st[i] === '(') {
        i++;
        let s = '';
        while (i < n) {
          const c = st[i];
          if (c === '\\') {
            i++;
            if (i < n) {
              const e = st[i];
              s += (e === 'n' ? '\n' : e === 'r' ? '\r' : e === 't' ? '\t' : e);
              i++;
            }
          } else if (c === ')') { i++; break; }
          else { s += c; i++; }
        }
        cur += s;
      } else if (st[i] === '<' && st[i + 1] !== '<') {
        const endHex = st.indexOf('>', i + 1);
        if (endHex !== -1 && endHex - i < 200) {
          const hex = st.slice(i + 1, endHex).replace(/\s+/g, '');
          if (/^[0-9A-Fa-f]+$/.test(hex) && hex.length >= 2) {
            const step = hex.length % 4 === 0 ? 4 : 2;
            for (let k = 0; k < hex.length; k += step) {
              const cp = parseInt(hex.slice(k, k + step), 16);
              if (cp >= 32 && cp < 127) cur += String.fromCharCode(cp);
            }
          }
          i = endHex + 1;
        } else i++;
      } else if (st.slice(i, i + 2) === 'Tm' || st.slice(i, i + 2) === 'Td' || st.slice(i, i + 2) === 'TD' || st.slice(i, i + 2) === 'ET') {
        if (cur.trim()) { outChunks.push(cur.trim()); cur = ''; }
        i += 2;
      } else { i++; }
    }
    if (cur.trim()) outChunks.push(cur.trim());
  }
  return outChunks;
}

function parseOgraPdfChunksInBrowser(chunks) {
  const joined = chunks.join('\n');
  const parseDate = (txt) => {
    if (!txt) return null;
    const months = { january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12 };
    let m = txt.match(/\b(202\d|203\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = txt.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i);
    if (m) {
      const mon = months[m[1].toLowerCase()];
      if (mon) return `${m[3]}-${String(mon).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
    }
    m = txt.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[.,\s-]+(\d{2,4})\b/i);
    if (m) {
      const mon = months[m[2].toLowerCase()];
      let yr = Number(m[3]);
      if (yr < 100) yr += 2000;
      if (mon) return `${yr}-${String(mon).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
    }
    return null;
  };
  const round2Num = (v) => Math.round(Number(v) * 100) / 100;
  const median = (arr) => {
    const s = arr.filter(x => x >= 50 && x <= 1200).sort((a, b) => a - b);
    if (!s.length) return null;
    const mid = Math.floor(s.length / 2);
    return round2Num(s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
  };

  // Try Pump-Wise Retail table first
  const stations = [];
  for (let i = 2; i < chunks.length; i++) {
    const msNum = Number(chunks[i]);
    const hsdNum = Number(chunks[i - 1]);
    if (/^\d{3}\.\d{2}$/.test(chunks[i]) && /^\d{3}\.\d{2}$/.test(chunks[i - 1]) && msNum >= 50 && msNum <= 1200 && hsdNum >= 50 && hsdNum <= 1200 && chunks[i - 2] && !/^\d+$/.test(chunks[i - 2])) {
      stations.push({ depot: String(chunks[i - 2]).trim(), hsd: round2Num(hsdNum), ms: round2Num(msNum) });
    }
  }
  if (stations.length > 0) {
    const effMatch = joined.match(/period effective:\s*([^\n]+)/i);
    const omcMatch = joined.match(/Name of OMC:\s*([^\n]+)/i);
    const byDepot = new Map();
    stations.forEach(s => { if (!byDepot.has(s.depot)) byDepot.set(s.depot, []); byDepot.get(s.depot).push(s); });
    const depots = {};
    for (const [dep, list] of byDepot.entries()) {
      depots[dep] = { ms: median(list.map(x => x.ms)), hsd: median(list.map(x => x.hsd)), count: list.length };
    }
    const cityToDepot = { lahore: 'Machike', sialkot: 'Machike', gujranwala: 'Machike', rawalpindi: 'Sihala', islamabad: 'Sihala', attock: 'Sihala', sargodha: 'Gatti', faisalabad: 'Gatti', khushab: 'Gatti', sahiwal: 'Sahiwal', bahawalnagar: 'Sahiwal', pakpattan: 'Sahiwal', multan: 'Vehari', vehari: 'Vehari', khanewal: 'Vehari', lodhran: 'Vehari', rahimyarkhan: 'Mehmoodkot', layyah: 'Mehmoodkot' };
    const regionalPrices = {};
    for (const [city, dep] of Object.entries(cityToDepot)) {
      if (depots[dep]) regionalPrices[city] = { depot: dep, ms: depots[dep].ms, hsd: depots[dep].hsd };
    }
    return {
      priceBasis: 'official_retail_pump',
      priceBasisLabel: 'Official Retail Pump Median',
      omcName: omcMatch ? omcMatch[1].trim() : 'OGRA Pump-Wise Notification',
      effectiveDate: effMatch ? parseDate(effMatch[1]) : parseDate(joined),
      petrolPrice: median(stations.map(s => s.ms)),
      dieselPrice: median(stations.map(s => s.hsd)),
      stationCount: stations.length,
      regionalPrices,
      depots
    };
  }

  // Fallback Ex-Depot daily computation PDF
  let msEx = null, hsdEx = null;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (/Total\s+Petrol\s+Price\s*\(excl\.?\s*Secondary|^Total\s+Calculated\s+Petrol\s+Price$/i.test(c)) {
      for (let j = i + 1; j < Math.min(chunks.length, i + 6); j++) {
        const val = Number(chunks[j]);
        if (/^\d{3}\.\d{2}$/.test(chunks[j]) && val >= 50 && val <= 1200) { msEx = round2Num(val); break; }
      }
    }
    if (/Total\s+Diesel\s+Price\s*\(excl\.?\s*Secondary|Total\s+Calculated\s+Diesel\s+Price/i.test(c)) {
      for (let j = i + 1; j < Math.min(chunks.length, i + 6); j++) {
        const val = Number(chunks[j]);
        if (/^\d{3}\.\d{2}$/.test(chunks[j]) && val >= 50 && val <= 1200) { hsdEx = round2Num(val); break; }
      }
    }
  }
  if (msEx) {
    const effMatch = joined.match(/Petrol\s*\(MS\)\s*Price\s*Effective\s*([^\n]+)/i) || joined.match(/Price Components[^\n]*?(\d{1,2}-[A-Za-z]{3}-\d{2})/i);
    return {
      priceBasis: 'official_ex_depot',
      priceBasisLabel: 'Official Ex-Depot Base (excl. secondary freight)',
      effectiveDate: effMatch ? parseDate(effMatch[1]) : parseDate(joined),
      petrolPrice: msEx,
      dieselPrice: hsdEx,
      exDepotPetrol: msEx,
      exDepotDiesel: hsdEx
    };
  }
  return null;
}

async function handleAdminImportOgraPdf(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  try {
    const buf = await file.arrayBuffer();
    const chunks = await extractOgraPdfChunksInBrowser(buf);
    const parsed = parseOgraPdfChunksInBrowser(chunks);
    if (!parsed || !parsed.petrolPrice) {
      showToast("Could not extract OGRA petrol/diesel rates from that PDF. Ensure it is an official un-scanned OGRA notification PDF.", "warning");
      return;
    }
    adminImportedFuelSnapshotCandidate = parsed;
    const box = document.getElementById('adminImportedFuelPreviewBox');
    const sum = document.getElementById('adminImportedFuelSummary');
    const effInput = document.getElementById('adminImportedEffectiveDate');
    const urlInput = document.getElementById('adminImportedNotifUrl');
    const chk = document.getElementById('adminImportedConfirmChk');
    if (sum) {
      sum.innerText = `Detected (${parsed.priceBasisLabel}): Petrol Rs. ${parsed.petrolPrice.toFixed(2)}/L` +
        (parsed.dieselPrice ? ` • Diesel Rs. ${parsed.dieselPrice.toFixed(2)}/L` : '') +
        (parsed.stationCount ? ` • ${parsed.stationCount} pump stations / ${Object.keys(parsed.regionalPrices || {}).length} cities` : '');
    }
    if (effInput) effInput.value = parsed.effectiveDate || getPakistanTodayYMDClient();
    if (urlInput && !urlInput.value) urlInput.value = 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2';
    if (chk) chk.checked = false;
    if (box) box.style.display = 'block';
  } catch (err) {
    showToast(`PDF import error: ${err?.message || 'Failed to parse PDF'}`, "error");
  }
}

async function publishAdminImportedFuelSnapshot() {
  if (!isVerifiedAdminUser() || !adminImportedFuelSnapshotCandidate) return;
  const url = document.getElementById('adminImportedNotifUrl')?.value?.trim() || '';
  const effDate = document.getElementById('adminImportedEffectiveDate')?.value?.trim() || '';
  const confirmed = document.getElementById('adminImportedConfirmChk')?.checked;
  if (!/^https:\/\/(?:www\.)?(?:ogra\.org\.pk|price\.ogra\.org\.pk|petroleum\.gov\.pk)\//i.test(url)) {
    showToast("Enter a valid official government notification URL (https://www.ogra.org.pk/... or petroleum.gov.pk/...).", "error");
    return;
  }
  if (!confirmed) {
    showToast("Confirm that these figures match the official OGRA PDF before publishing.", "warning");
    return;
  }
  if (!confirm(`Publish imported OGRA snapshot (Petrol Rs. ${adminImportedFuelSnapshotCandidate.petrolPrice.toFixed(2)}/L, Effective ${effDate}) to Firestore?`)) {
    return;
  }
  try {
    await saveOfficialFuelSnapshotFromAdmin({
      ...adminImportedFuelSnapshotCandidate,
      effectiveDate: effDate,
      officialNotificationUrl: url,
      sourceUrl: url,
      sourceName: 'OGRA Pakistan',
      syncStatus: 'verified'
    });
    closeAdminImportedFuelPreview();
  } catch (err) {
    showToast(`Publish failed: ${err?.message || 'Error'}`, "error");
  }
}



// ==========================================================================
// SMART AUTOCOMPLETE ENGINE (Offline-ready, Frequency + Recency Scoring)
// ==========================================================================
const SmartAutocomplete = {
  getCacheKey() {
    const uid = (typeof currentUser !== 'undefined' && currentUser && currentUser.uid) ? currentUser.uid : 'anon';
    return `smartflow_autocomplete_cache_v2_${uid}`;
  },
  titleHistory: {}, // { [lowerTitle]: { title: 'Petrol', count: 4, lastUsed: 1732780000000, type: 'OUT' } }
  activeSelectedIndex: -1,
  currentMatches: [],
  isInitialized: false,

  init() {
    this.loadCache();
    if (!this.isInitialized) {
      this.bindEvents();
      this.isInitialized = true;
    }
  },

  loadCache() {
    this.titleHistory = {};
    try {
      const scopedKey = this.getCacheKey();
      const raw = localStorage.getItem(scopedKey);
      if (raw) {
        this.titleHistory = JSON.parse(raw) || {};
      } else if (scopedKey !== 'smartflow_autocomplete_cache_v2_anon') {
        // Non-destructive read fallback from legacy unscoped autocomplete cache
        const legacyRaw = localStorage.getItem('smartflow_autocomplete_cache_v2');
        if (legacyRaw) {
          this.titleHistory = JSON.parse(legacyRaw) || {};
        }
      }
    } catch (e) {
      this.titleHistory = {};
    }
  },

  saveCache() {
    try {
      localStorage.setItem(this.getCacheKey(), JSON.stringify(this.titleHistory));
    } catch (e) {
      console.warn("Autocomplete cache write notice:", e);
    }
  },

  sync(transactions) {
    if (!Array.isArray(transactions) || transactions.length === 0) return;
    this.loadCache();

    transactions.forEach(tx => {
      if (!tx || !tx.title) return;
      const cleanTitle = String(tx.title).trim();
      if (!cleanTitle) return;
      const lower = cleanTitle.toLowerCase();
      const txTime = tx.timestampMillis || tx.sortMillis || Date.now();
      const txType = tx.type || 'OUT';

      if (!this.titleHistory[lower]) {
        this.titleHistory[lower] = {
          title: cleanTitle,
          count: 1,
          lastUsed: txTime,
          type: txType
        };
      } else {
        const item = this.titleHistory[lower];
        item.count = Math.max(item.count || 1, (item.count || 0) + 1);
        if (txTime > (item.lastUsed || 0)) {
          item.lastUsed = txTime;
          item.type = txType;
          item.title = cleanTitle; // keep latest casing
        }
      }
    });

    this.saveCache();
  },

  recordUsage(title, type) {
    if (!title) return;
    const cleanTitle = String(title).trim();
    if (!cleanTitle) return;
    const lower = cleanTitle.toLowerCase();
    const now = Date.now();

    if (!this.titleHistory[lower]) {
      this.titleHistory[lower] = {
        title: cleanTitle,
        count: 1,
        lastUsed: now,
        type: type || 'OUT'
      };
    } else {
      const item = this.titleHistory[lower];
      item.count = (item.count || 0) + 1;
      item.lastUsed = now;
      item.title = cleanTitle;
      if (type) item.type = type;
    }

    this.saveCache();
    this.hide();
  },

  getSuggestions(query) {
    if (!query) return [];
    const q = query.trim().toLowerCase();
    if (q.length < 1) return [];

    const now = Date.now();
    const candidates = [];

    for (const lower in this.titleHistory) {
      const item = this.titleHistory[lower];
      if (!item || !item.title) continue;

      let matchScore = 0;
      if (lower.startsWith(q)) {
        // Starts with query: highest priority
        matchScore = 1000;
      } else if (lower.includes(q)) {
        // Contains query
        matchScore = 200;
      } else {
        continue; // No match
      }

      // Frequency bonus: up to 500 points
      const freqBonus = Math.min((item.count || 1) * 25, 500);

      // Recency bonus: within last 7 days gets up to 300 points
      const daysAgo = Math.max(0, (now - (item.lastUsed || 0)) / (1000 * 60 * 60 * 24));
      const recencyBonus = Math.max(0, Math.round(300 - (daysAgo * 10)));

      candidates.push({
        title: item.title,
        lower: lower,
        type: item.type || 'OUT',
        count: item.count || 1,
        totalScore: matchScore + freqBonus + recencyBonus
      });
    }

    // Sort descending by score
    candidates.sort((a, b) => b.totalScore - a.totalScore);

    // Limit to max 5 suggestions
    return candidates.slice(0, 5);
  },

  render(suggestions, query) {
    const listEl = document.getElementById('titleAutocompleteList');
    if (!listEl) return;

    this.currentMatches = suggestions;
    this.activeSelectedIndex = -1;

    if (!suggestions || suggestions.length === 0) {
      listEl.style.display = 'none';
      listEl.innerHTML = '';
      return;
    }

    const qLower = query.trim().toLowerCase();
    let html = '';

    suggestions.forEach((sug, idx) => {
      const orig = sug.title;
      const lower = orig.toLowerCase();
      let displayHtml = '';
      const matchPos = lower.indexOf(qLower);

      if (matchPos !== -1) {
        const before = orig.substring(0, matchPos);
        const match = orig.substring(matchPos, matchPos + qLower.length);
        const after = orig.substring(matchPos + qLower.length);
        displayHtml = `${escapeHtml(before)}<mark class="ac-mark">${escapeHtml(match)}</mark>${escapeHtml(after)}`;
      } else {
        displayHtml = escapeHtml(orig);
      }

      const isIncome = sug.type === 'IN';
      const isFixed = sug.type === 'PERMANENT';
      let typeBadge = '';
      if (isIncome) {
        typeBadge = `<span class="ac-type-pill in"><i class="fa-solid fa-arrow-down-left"></i> IN</span>`;
      } else if (isFixed) {
        typeBadge = `<span class="ac-type-pill fixed"><i class="fa-solid fa-repeat"></i> FIXED</span>`;
      } else {
        typeBadge = `<span class="ac-type-pill out"><i class="fa-solid fa-arrow-up-right"></i> OUT</span>`;
      }

      const freqBadge = sug.count > 1 ? `<span class="ac-freq-pill">${sug.count}x</span>` : '';

      html += `
        <div class="ac-item" data-index="${idx}" onmousedown="SmartAutocomplete.selectByIndex(${idx})">
          <div class="ac-item-left">
            <i class="fa-solid fa-clock-rotate-left ac-icon"></i>
            <span class="ac-item-text">${displayHtml}</span>
          </div>
          <div class="ac-item-right">
            ${freqBadge}
            ${typeBadge}
          </div>
        </div>
      `;
    });

    listEl.innerHTML = html;
    listEl.style.display = 'block';
  },

  selectByIndex(index) {
    if (index < 0 || index >= this.currentMatches.length) return;
    const match = this.currentMatches[index];
    if (!match) return;

    const input = document.getElementById('title');
    if (input) {
      input.value = match.title;
    }

    // Auto-select category chip if applicable
    if (match.type && typeof selectCategoryChip === 'function') {
      selectCategoryChip(match.type);
    }

    this.hide();

    // Smoothly focus amount field so user can enter amount next
    const amountInput = document.getElementById('amount');
    if (amountInput) {
      amountInput.focus();
    }
  },

  hide() {
    const listEl = document.getElementById('titleAutocompleteList');
    if (listEl) {
      listEl.style.display = 'none';
      listEl.innerHTML = '';
    }
    this.activeSelectedIndex = -1;
    this.currentMatches = [];
  },

  bindEvents() {
    const titleInput = document.getElementById('title');
    if (!titleInput) return;

    titleInput.addEventListener('input', (e) => {
      const val = e.target.value;
      if (!val || val.trim().length === 0) {
        this.hide();
        return;
      }
      const suggestions = this.getSuggestions(val);
      this.render(suggestions, val);
    });

    titleInput.addEventListener('focus', (e) => {
      const val = e.target.value;
      if (val && val.trim().length >= 1) {
        const suggestions = this.getSuggestions(val);
        this.render(suggestions, val);
      }
    });

    titleInput.addEventListener('keydown', (e) => {
      const listEl = document.getElementById('titleAutocompleteList');
      if (!listEl || listEl.style.display === 'none' || this.currentMatches.length === 0) {
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.activeSelectedIndex = (this.activeSelectedIndex + 1) % this.currentMatches.length;
        this.updateActiveHighlight();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.activeSelectedIndex = (this.activeSelectedIndex - 1 + this.currentMatches.length) % this.currentMatches.length;
        this.updateActiveHighlight();
      } else if (e.key === 'Enter') {
        if (this.activeSelectedIndex >= 0) {
          e.preventDefault();
          this.selectByIndex(this.activeSelectedIndex);
        }
      } else if (e.key === 'Escape') {
        this.hide();
      }
    });

    // Close on click outside
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.autocomplete-wrapper')) {
        this.hide();
      }
    });
  },

  updateActiveHighlight() {
    const listEl = document.getElementById('titleAutocompleteList');
    if (!listEl) return;
    const items = listEl.querySelectorAll('.ac-item');
    items.forEach((item, idx) => {
      if (idx === this.activeSelectedIndex) {
        item.classList.add('is-active');
        item.scrollIntoView({ block: 'nearest' });
      } else {
        item.classList.remove('is-active');
      }
    });
  }
};

// ==========================================================================
// NATIVE APP-STYLE BOTTOM NAVIGATION & TAB CONTROLLER
// ==========================================================================
let currentActiveTab = 'dashboard';

function switchNavTab(tabName) {
  if (!tabName) tabName = 'dashboard';
  currentActiveTab = tabName;

  // 1. Update Panes
  const allPanes = document.querySelectorAll('#appTabViewport .app-tab-pane');
  allPanes.forEach(pane => {
    pane.classList.remove('active');
  });

  const targetPaneId = 'view' + tabName.charAt(0).toUpperCase() + tabName.slice(1);
  const targetPane = document.getElementById(targetPaneId);
  if (targetPane) {
    targetPane.classList.add('active');
    targetPane.scrollTop = 0;
  }

  // 2. Update Bottom Nav Items
  const allNavItems = document.querySelectorAll('#bottomNavBar .nav-item');
  allNavItems.forEach(item => {
    item.classList.remove('active');
  });

  const activeNavItem = document.getElementById('navItem' + tabName.charAt(0).toUpperCase() + tabName.slice(1));
  if (activeNavItem) {
    activeNavItem.classList.add('active');
  }

  // 3. Update Top Bar Title & Subtitle Dynamically
  const topTitle = document.getElementById('topNavAppTitle');
  const topSubtitle = document.getElementById('topNavAppSubtitle');

  const titles = {
    dashboard: { title: 'SmartFlow', sub: 'Real-time Cloud Sync' },
    add: { title: 'New Entry', sub: 'Record Financial Flow' },
    history: { title: 'Transactions', sub: 'Audit & Search Ledger' },
    analytics: { title: 'Reports', sub: 'Financial Health & Budget' },
    settings: { title: 'Settings', sub: 'Preferences & Security' }
  };

  const meta = titles[tabName] || titles.dashboard;
  if (topTitle) topTitle.innerText = meta.title;
  if (topSubtitle) topSubtitle.innerText = meta.sub;

  // 4. Tab Specific Actions
  if (tabName === 'add') {
    setTimeout(() => {
      const titleInput = document.getElementById('title');
      if (titleInput) titleInput.focus();
    }, 150);
  } else if (tabName === 'history') {
    if (typeof filterTransactions === 'function') {
      filterTransactions();
    }
  } else if (tabName === 'dashboard') {
    renderDashboardRecentList();
  } else if (tabName === 'settings') {
    updateSettingsTabUI();
  }

  // 5. Store active tab in session
  try {
    sessionStorage.setItem('smartflow_active_tab', tabName);
  } catch (e) { }
}

function renderDashboardRecentList(filteredList) {
  const container = document.getElementById('dashboardRecentList');
  if (!container) return;

  const source = (filteredList && filteredList.length > 0) ? filteredList : (currentTransactions || []);
  const topItems = source.slice(0, 4);

  if (topItems.length === 0) {
    container.innerHTML = `
      <div class="dash-empty-recent">
        <i class="fa-solid fa-receipt"></i>
        <span>No transactions recorded yet this month.</span>
        <button type="button" class="btn-dash-mini-add" onclick="switchNavTab('add')">+ Add First Entry</button>
      </div>
    `;
    return;
  }

  let html = '';
  topItems.forEach(item => {
    const isIncome = item.type === 'IN';
    const sign = isIncome ? '+' : '-';
    const amountClass = isIncome ? 'text-income' : 'text-expense';
    const icon = isIncome ? 'fa-arrow-down-left' : 'fa-arrow-up-right';

    html += `
      <div class="dash-recent-item" onclick="switchNavTab('history')">
        <div class="dash-recent-icon ${isIncome ? 'in' : 'out'}">
          <i class="fa-solid ${icon}"></i>
        </div>
        <div class="dash-recent-info">
          <span class="dash-recent-title">${escapeHtml(item.title || 'Untitled')}</span>
          <span class="dash-recent-date">${escapeHtml(item.timestamp || '')}</span>
        </div>
        <div class="dash-recent-amount ${amountClass}">
          ${sign} Rs. ${(item.amount || 0).toLocaleString()}
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

function updateSettingsTabUI() {
  // Sync recurring count in settings
  const rulesCount = document.getElementById('recurringCount')?.innerText || '0';
  const settingsCount = document.getElementById('settingsRecurringCount');
  if (settingsCount) settingsCount.innerText = rulesCount;

  // Sync theme buttons in settings
  const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
  const btnDark = document.getElementById('themeDarkBtn');
  const btnLight = document.getElementById('themeLightBtn');
  if (btnDark) btnDark.classList.toggle('active', currentTheme === 'dark');
  if (btnLight) btnLight.classList.toggle('active', currentTheme === 'light');

  // Sync language select in settings
  const langSelect = document.getElementById('settingsLangSelect');
  if (langSelect && typeof currentLang !== 'undefined') {
    langSelect.value = currentLang || 'en';
  }

  // Admin exclusive card visibility
  const adminCard = document.getElementById('settingsAdminCard');
  if (adminCard) {
    const isAdmin = currentUser && currentUser.email === 'hyjano040@gmail.com';
    adminCard.style.display = isAdmin ? 'block' : 'none';
  }

  // PIN settings card
  const pinCard = document.getElementById('settingsPinCard');
  if (pinCard && typeof isIPhoneSafari === 'function') {
    pinCard.style.display = isIPhoneSafari() ? 'block' : 'none';
  }

  // Sync top nav user avatar mini
  const topNavMini = document.getElementById('topNavMiniAvatar');
  const avatarText = document.getElementById('userAvatar');
  const nameTag = document.getElementById('userDisplayNameTag');
  const topNavUserLabel = document.getElementById('topNavUserLabel');
  if (topNavMini && avatarText) {
    topNavMini.innerText = avatarText.innerText;
  }
  if (topNavUserLabel && nameTag) {
    const shortName = (nameTag.innerText || 'Account').split(' ')[0];
    topNavUserLabel.innerText = shortName.length > 10 ? shortName.slice(0, 8) + '..' : shortName;
  }
}

function setAppTheme(themeName) {
  if (themeName !== 'light' && themeName !== 'dark') themeName = 'dark';
  document.documentElement.setAttribute('data-theme', themeName);
  try {
    localStorage.setItem('smartflow_theme', themeName);
  } catch (e) { }
  updateThemeIcon(themeName);
  updateSettingsTabUI();
  showToast(`Switched to ${themeName === 'dark' ? 'Dark Obsidian' : 'Light Executive'} mode`, 'info');
}

function changeLanguageFromSelect(lang) {
  if (typeof applyLanguage === 'function') {
    currentLang = lang;
    try {
      localStorage.setItem('smartflow_lang', lang);
    } catch (e) { }
    applyLanguage(lang);
    showToast(`Language switched to ${lang === 'ur' ? 'اردو' : 'English'}`, 'info');
  }
}

// Auto-initialize Autocomplete and Tab View on DOM load
document.addEventListener('DOMContentLoaded', () => {
  if (typeof SmartAutocomplete !== 'undefined') {
    SmartAutocomplete.init();
  }
  const savedTab = sessionStorage.getItem('smartflow_active_tab') || 'dashboard';
  switchNavTab(savedTab);
  // Check official Pakistan petrol price quietly after app startup (respects cache TTL)
  setTimeout(() => {
    if (typeof loadOfficialFuelCache === 'function') loadOfficialFuelCache();
    if (typeof refreshOfficialFuelPrice === 'function') {
      refreshOfficialFuelPrice({ force: false, silent: true }).catch(() => { });
    }
  }, 600);
});


// ==========================================================================
// SMARTFLOW EXECUTIVE CAR EXPENSE TRACKING SUITE - POLISHED CORE ENGINE
// ==========================================================================

let activeTrackingMode = 'normal'; // 'normal' | 'car'
let userVehicles = [];
let activeVehicle = null;
let activeVehicleId = '';
let carFuelRecords = [];
let carEarningsRecords = [];
let carExpensesRecords = [];
let carMaintenanceRecords = [];
let carOverviewFilter = 'month'; // 'today' | 'month'
let carAnalyticsRange = 'this_month';
let carUnsubscribeListeners = [];

// --------------------------------------------------------------------------
// 1. Account Type Selection on Signup
// --------------------------------------------------------------------------
function selectSignupAccountType(type) {
  const hiddenInput = document.getElementById('selectedAccountType');
  const normalCard = document.getElementById('accTypeNormalCard');
  const carCard = document.getElementById('accTypeCarCard');
  const badgeNormal = document.getElementById('badgeNormal');
  const badgeCar = document.getElementById('badgeCar');

  if (hiddenInput) hiddenInput.value = type;

  if (type === 'car') {
    if (carCard) carCard.classList.add('active');
    if (normalCard) normalCard.classList.remove('active');
    if (badgeCar) badgeCar.style.display = 'inline-flex';
    if (badgeNormal) badgeNormal.style.display = 'none';
  } else {
    if (normalCard) normalCard.classList.add('active');
    if (carCard) carCard.classList.remove('active');
    if (badgeNormal) badgeNormal.style.display = 'inline-flex';
    if (badgeCar) badgeCar.style.display = 'none';
  }
}

// --------------------------------------------------------------------------
// 2. Active Tracking Mode Switcher Engine
// --------------------------------------------------------------------------
function toggleActiveAppMode() {
  const nextMode = activeTrackingMode === 'car' ? 'normal' : 'car';
  switchActiveAppMode(nextMode, true);
}

function switchActiveAppMode(targetMode, saveToFirestore = true) {
  if (targetMode !== 'normal' && targetMode !== 'car') targetMode = 'normal';
  activeTrackingMode = targetMode;

  const appSection = document.getElementById('appSection');
  const carAppSection = document.getElementById('carAppSection');
  const topModeBtn = document.getElementById('topModeSwitchBtn');
  const modePillNormal = document.getElementById('modePillNormal');
  const modePillCar = document.getElementById('modePillCar');

  // Update Settings Pills
  if (modePillNormal && modePillCar) {
    if (targetMode === 'car') {
      modePillCar.classList.add('active');
      modePillNormal.classList.remove('active');
    } else {
      modePillNormal.classList.add('active');
      modePillCar.classList.remove('active');
    }
  }

  // Update Top Bar Mode Button
  if (topModeBtn) {
    if (targetMode === 'car') {
      topModeBtn.innerHTML = '<i class="fa-solid fa-wallet"></i> <span class="mode-pill-text">Normal Mode</span>';
      topModeBtn.title = "Switch to Normal Expense Tracking";
    } else {
      topModeBtn.innerHTML = '<i class="fa-solid fa-car"></i> <span class="mode-pill-text">Car Mode</span>';
      topModeBtn.title = "Switch to Car Expense Tracking";
    }
  }

  // Switch App Sections
  if (currentUser) {
    localStorage.setItem('smartflow_active_mode_' + currentUser.uid, targetMode);
    document.body.classList.add('app-native-body');
    document.body.classList.toggle('car-mode-active', targetMode === 'car');

    if (targetMode === 'car') {
      if (appSection) {
        appSection.style.display = 'none';
        appSection.classList.add('is-hidden');
      }
      if (carAppSection) {
        carAppSection.style.display = 'flex';
        carAppSection.classList.remove('is-hidden');
      }
      initCarTrackingModule();
      switchCarNavTab(currentActiveCarTab || 'carDashboard');
      if (saveToFirestore) {
        showToast("Switched to Car Expense Tracking Mode", "info");
        db.collection('users').doc(currentUser.uid).set({
          activeMode: 'car'
        }, { merge: true }).catch(e => console.warn(e));
      }
    } else {
      if (carAppSection) {
        carAppSection.style.display = 'none';
        carAppSection.classList.add('is-hidden');
      }
      if (appSection) {
        appSection.style.display = 'flex';
        appSection.classList.remove('is-hidden');
      }
      if (typeof renderTransactions === 'function') renderTransactions();
      switchNavTab(currentActiveTab || 'dashboard');
      if (saveToFirestore) {
        showToast("Switched to Normal Expenses Mode", "info");
        db.collection('users').doc(currentUser.uid).set({
          activeMode: 'normal'
        }, { merge: true }).catch(e => console.warn(e));
      }
    }
  }
}

// --------------------------------------------------------------------------
// 3. Android Back Button Interceptor
// --------------------------------------------------------------------------
window.handleAndroidBack = function () {
  // If a modal is open, close it
  const modals = ['odometerScannerModal', 'vehicleModal', 'carQuickAddModal'];
  for (const mId of modals) {
    const m = document.getElementById(mId);
    if (m && m.style.display !== 'none' && m.style.display !== '') {
      m.style.display = 'none';
      return true;
    }
  }

  // If in a sub-tab of Car mode, return to carDashboard
  if (activeTrackingMode === 'car' && currentActiveCarTab !== 'carDashboard') {
    switchCarNavTab('carDashboard');
    return true;
  }

  return false;
};

// --------------------------------------------------------------------------
// 4. Car App Navigation Tabs
// --------------------------------------------------------------------------
let currentActiveCarTab = 'carDashboard';

function switchCarNavTab(tabName) {
  if (!tabName) tabName = 'carDashboard';
  currentActiveCarTab = tabName;

  // 1. Update Viewport Panes
  const panes = document.querySelectorAll('#carTabViewport .app-tab-pane');
  panes.forEach(p => p.classList.remove('active'));

  const targetPaneId = tabName.startsWith('view') ? tabName : 'view' + tabName.charAt(0).toUpperCase() + tabName.slice(1);
  const targetPane = document.getElementById(targetPaneId);
  if (targetPane) {
    targetPane.classList.add('active');
    targetPane.scrollTop = 0;
  }

  // 2. Update Bottom Nav Items
  const navItems = document.querySelectorAll('#carBottomNavBar .nav-item');
  navItems.forEach(item => item.classList.remove('active'));

  const navKey = tabName.replace('car', '');
  const activeNavItem = document.getElementById('carNavItem' + navKey.charAt(0).toUpperCase() + navKey.slice(1));
  if (activeNavItem) {
    activeNavItem.classList.add('active');
  }

  // 3. Update Header Subtitle
  const subEl = document.getElementById('carTopNavSubtitle');
  const subs = {
    carDashboard: 'Fleet & Rides P&L Suite',
    carFuel: 'Petrol Refills & Efficiency',
    carEarnings: 'Ride-Hailing Revenue & Fares',
    carExpenses: 'Maintenance & Running Upkeep',
    carMaintenance: 'Service Intervals & Reminders',
    carAnalytics: 'Financial Reports & P&L',
    carSettings: 'Fleet Profiles & Setup'
  };
  if (subEl) subEl.innerText = subs[tabName] || 'Fleet Management';

  // Trigger context-specific UI refresh when switching tabs
  if (tabName === 'carFuel') {
    if (typeof prepareCarFuelFormForOpen === 'function') prepareCarFuelFormForOpen();
    if (typeof refreshOfficialFuelPrice === 'function') refreshOfficialFuelPrice({ force: false, silent: true }).catch(() => { });
  } else if (tabName === 'carAnalytics') {
    renderCarAnalytics();
  } else if (tabName === 'carSettings') {
    if (typeof renderCarSyncSettingsCard === 'function') renderCarSyncSettingsCard();
  }
}

function openCarQuickAddModal() {
  const modal = document.getElementById('carQuickAddModal');
  if (modal) modal.style.display = 'flex';
}
function closeCarQuickAddModal() {
  const modal = document.getElementById('carQuickAddModal');
  if (modal) modal.style.display = 'none';
}

// --------------------------------------------------------------------------
// 5. Hybrid LocalStorage + Firestore Data Layer & Deterministic Sync Engine
// --------------------------------------------------------------------------
let carOdometerRecords = [];
let carSyncDeleteQueue = [];
let carSyncInProgress = false;
let carLastSyncError = '';

function getLocalCarStorageKey(type) {
  return `smartflow_${type}_${currentUser ? currentUser.uid : 'anon'}`;
}

function getCarSyncDeleteKey() {
  return `smartflow_car_deletes_${currentUser ? currentUser.uid : 'anon'}`;
}

function generateStableCarId(prefix = 'rec') {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    }
  } catch (e) { }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function getCarSyncSpecs() {
  return [
    {
      type: 'vehicles',
      col: 'vehicles',
      getArr: () => userVehicles,
      setArr: (v) => { userVehicles = v; },
      sortArr: (arr) => arr.sort((a, b) => (b.updatedAtMs || Date.parse(b.createdAt || '') || 0) - (a.updatedAtMs || Date.parse(a.createdAt || '') || 0)),
      render: () => { updateVehicleUI(); populateVehicleSelectDropdowns(); calculateCarMetrics(); }
    },
    {
      type: 'fuel',
      col: 'car_fuel',
      getArr: () => carFuelRecords,
      setArr: (v) => { carFuelRecords = v; },
      sortArr: (arr) => arr.sort((a, b) => Date.parse(b.date || b.createdAt || '') - Date.parse(a.date || a.createdAt || '')),
      render: () => { renderCarFuelHistory(); calculateCarMetrics(); }
    },
    {
      type: 'earnings',
      col: 'car_earnings',
      getArr: () => carEarningsRecords,
      setArr: (v) => { carEarningsRecords = v; },
      sortArr: (arr) => arr.sort((a, b) => Date.parse(b.date || b.createdAt || '') - Date.parse(a.date || a.createdAt || '')),
      render: () => { renderCarEarningsHistory(); calculateCarMetrics(); }
    },
    {
      type: 'expenses',
      col: 'car_expenses',
      getArr: () => carExpensesRecords,
      setArr: (v) => { carExpensesRecords = v; },
      sortArr: (arr) => arr.sort((a, b) => Date.parse(b.date || b.createdAt || '') - Date.parse(a.date || a.createdAt || '')),
      render: () => { renderCarExpensesHistory(); calculateCarMetrics(); }
    },
    {
      type: 'maintenance',
      col: 'car_maintenance',
      getArr: () => carMaintenanceRecords,
      setArr: (v) => { carMaintenanceRecords = v; },
      sortArr: (arr) => arr.sort((a, b) => String(b.serviceDate || '').localeCompare(String(a.serviceDate || ''))),
      render: () => { renderCarMaintenanceHistory(); updateMaintenanceAlerts(); calculateCarMetrics(); }
    },
    {
      type: 'odometer',
      col: 'car_odometer',
      getArr: () => carOdometerRecords,
      setArr: (v) => { carOdometerRecords = v; },
      sortArr: (arr) => arr.sort((a, b) => (b.updatedAtMs || Date.parse(b.createdAt || '') || 0) - (a.updatedAtMs || Date.parse(a.createdAt || '') || 0)),
      render: () => { updateVehicleUI(); calculateCarMetrics(); }
    }
  ];
}

function loadCarDeleteQueue() {
  carSyncDeleteQueue = [];
  if (!currentUser) return;
  try {
    const raw = localStorage.getItem(getCarSyncDeleteKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) carSyncDeleteQueue = parsed;
    }
  } catch (e) { carSyncDeleteQueue = []; }
}

function saveCarDeleteQueue() {
  if (!currentUser) return;
  try {
    localStorage.setItem(getCarSyncDeleteKey(), JSON.stringify(carSyncDeleteQueue));
  } catch (e) { console.warn('saveCarDeleteQueue error:', e); }
}

function enqueueCarDeleteTombstone(col, id) {
  const key = `${col}:${id}`;
  if (!carSyncDeleteQueue.some(item => item.key === key)) {
    carSyncDeleteQueue.push({ key, col, id, deletedAtMs: Date.now() });
    saveCarDeleteQueue();
  }
}

function dequeueCarDeleteTombstone(col, id) {
  const key = `${col}:${id}`;
  const before = carSyncDeleteQueue.length;
  carSyncDeleteQueue = carSyncDeleteQueue.filter(item => item.key !== key);
  if (carSyncDeleteQueue.length !== before) saveCarDeleteQueue();
}

function stripLocalSyncFields(rec) {
  const clean = { ...rec };
  delete clean._syncStatus;
  delete clean._syncError;
  delete clean._lastSyncedAt;
  if (!clean.updatedAtMs) clean.updatedAtMs = Date.now();
  return clean;
}

function renderRecordSyncChip(syncStatus, syncErr = '') {
  if (!syncStatus || syncStatus === 'synced') {
    return '<span class="row-sync-chip synced" title="Synced to cloud"><i class="fa-solid fa-cloud-check"></i> Synced</span>';
  }
  if (!navigator.onLine) {
    return '<span class="row-sync-chip pending" title="Saved locally — waiting for internet"><i class="fa-solid fa-wifi"></i> Offline</span>';
  }
  if (syncStatus === 'failed') {
    return `<span class="row-sync-chip failed" title="${escapeHtml(syncErr || 'Cloud sync failed')}"><i class="fa-solid fa-triangle-exclamation"></i> Failed</span>`;
  }
  return '<span class="row-sync-chip pending" title="Queued for cloud sync"><i class="fa-solid fa-clock"></i> Pending</span>';
}

function getCarSyncSummaryCounts() {
  const specs = getCarSyncSpecs();
  let pending = 0;
  let failed = 0;
  let synced = 0;
  for (const s of specs) {
    for (const item of s.getArr()) {
      if (item._syncStatus === 'failed') failed++;
      else if (item._syncStatus === 'pending' || !item._syncStatus) pending++;
      else synced++;
    }
  }
  const deletes = carSyncDeleteQueue.length;
  return { pending, failed, deletes, totalPending: pending + failed + deletes, synced };
}

function renderCarSyncStatusUI() {
  const badge = document.getElementById('carSyncStatusBadge');
  const txt = document.getElementById('carSyncStatusText');
  if (!badge || !txt) return;

  const { pending, failed, deletes, totalPending } = getCarSyncSummaryCounts();
  badge.classList.remove('status-synced', 'status-pending', 'status-offline', 'status-failed');

  if (carSyncInProgress) {
    badge.classList.add('status-pending');
    txt.innerText = 'Syncing...';
    badge.title = 'Synchronizing Car Mode records to Firestore';
    renderCarSyncSettingsCard();
    return;
  }
  if (!navigator.onLine) {
    badge.classList.add('status-offline');
    txt.innerText = totalPending > 0 ? `Offline (${totalPending} queued)` : 'Offline';
    badge.title = 'Device offline — changes saved safely on device until reconnection';
    renderCarSyncSettingsCard();
    return;
  }
  if (failed > 0) {
    badge.classList.add('status-failed');
    txt.innerText = `Sync Failed (${failed})`;
    badge.title = carLastSyncError
      ? `Cloud sync error: ${carLastSyncError} (Tap to retry)`
      : 'Some records failed cloud sync — tap to retry';
    renderCarSyncSettingsCard();
    return;
  }
  if (pending + deletes > 0) {
    badge.classList.add('status-pending');
    txt.innerText = `Sync Pending (${pending + deletes})`;
    badge.title = 'Unsynced local records queued — tap to sync now';
    renderCarSyncSettingsCard();
    return;
  }
  badge.classList.add('status-synced');
  txt.innerText = 'Synced';
  badge.title = 'All Car Mode records synchronized with Firestore';
  renderCarSyncSettingsCard();
}

function renderCarSyncSettingsCard() {
  const badge = document.getElementById('settingsSyncStatusBadge');
  if (!badge) return;

  const { pending, failed, deletes, totalPending, synced } = getCarSyncSummaryCounts();
  const totalLocal = (userVehicles?.length || 0) + (carFuelRecords?.length || 0) +
    (carEarningsRecords?.length || 0) + (carExpensesRecords?.length || 0) +
    (carMaintenanceRecords?.length || 0) + (carOdometerRecords?.length || 0);

  const totalEl = document.getElementById('syncStatTotalLocal');
  const cloudEl = document.getElementById('syncStatCloudConfirmed');
  const pendEl = document.getElementById('syncStatPending');
  const failEl = document.getElementById('syncStatFailed');
  const catLine = document.getElementById('settingsSyncCategoryLine');
  const timeLine = document.getElementById('settingsSyncLastTimeLine');
  const guardLine = document.getElementById('settingsSyncBackupGuardLine');
  const errLine = document.getElementById('settingsSyncErrorLine');
  const retryBtn = document.getElementById('btnSettingsRetrySync');

  if (totalEl) totalEl.innerText = String(totalLocal);
  if (cloudEl) cloudEl.innerText = String(synced);
  if (pendEl) pendEl.innerText = String(pending + deletes);
  if (failEl) failEl.innerText = String(failed);

  if (catLine) {
    const fuelSpend = (carFuelRecords || []).reduce((sum, r) => sum + (Number(r.totalAmount ?? r.totalCost) || 0), 0);
    catLine.innerText = `Vehicles: ${userVehicles.length} • Fuel: ${carFuelRecords.length} (Rs. ${fuelSpend.toLocaleString(undefined, { maximumFractionDigits: 2 })}) • Earnings: ${carEarningsRecords.length} • Expenses: ${carExpensesRecords.length} • Maint: ${carMaintenanceRecords.length}`;
  }

  const uid = currentUser?.uid || '';
  const lastSyncMs = uid ? Number(localStorage.getItem('smartflow_car_last_sync_' + uid) || 0) : 0;
  if (timeLine) {
    timeLine.innerText = lastSyncMs > 0
      ? `Last Cloud Sync: ${new Date(lastSyncMs).toLocaleString()}`
      : 'Last Cloud Sync: Not synced yet (Saved safely on device)';
  }

  if (guardLine && uid) {
    try {
      const snapRaw = localStorage.getItem('smartflow_pre_migration_backup_' + uid);
      if (snapRaw) {
        const snap = JSON.parse(snapRaw);
        const snapCount = (snap.vehicles?.length || 0) + (snap.fuel?.length || 0) +
          (snap.earnings?.length || 0) + (snap.expenses?.length || 0) +
          (snap.maintenance?.length || 0) + (snap.odometer?.length || 0);
        guardLine.innerText = `Pre-migration snapshot: Active (${snapCount} record(s) protected)`;
      } else {
        guardLine.innerText = 'Pre-migration snapshot: Active';
      }
    } catch (e) {
      guardLine.innerText = 'Pre-migration snapshot: Active';
    }
  }

  badge.classList.remove('status-synced', 'status-pending', 'status-offline', 'status-failed');
  if (carSyncInProgress) {
    badge.classList.add('status-pending');
    badge.innerText = 'Syncing...';
  } else if (!navigator.onLine) {
    badge.classList.add('status-offline');
    badge.innerText = totalPending > 0 ? `Offline (${totalPending})` : 'Offline';
  } else if (failed > 0) {
    badge.classList.add('status-failed');
    badge.innerText = `Sync Failed (${failed})`;
  } else if (pending + deletes > 0) {
    badge.classList.add('status-pending');
    badge.innerText = `Sync Pending (${pending + deletes})`;
  } else {
    badge.classList.add('status-synced');
    badge.innerText = totalLocal === 0 ? 'Ready' : 'Synced';
  }

  if (errLine) {
    if (carLastSyncError && (failed > 0 || pending > 0)) {
      errLine.style.display = 'block';
      errLine.innerText = `Last sync notice: ${carLastSyncError}`;
    } else {
      errLine.style.display = 'none';
      errLine.innerText = '';
    }
  }

  if (retryBtn) {
    retryBtn.disabled = false;
    retryBtn.style.opacity = failed > 0 ? '1' : '0.82';
  }
}

async function triggerManualCarSyncNow() {
  if (!currentUser) return;
  if (!navigator.onLine) {
    showToast("You are currently offline. Local records remain protected until internet returns.", "info");
    renderCarSyncStatusUI();
    return;
  }
  showToast("Starting manual cloud synchronization...", "info");
  await syncPendingCarRecords({ showToastOnResult: true });
  renderCarSyncSettingsCard();
}

async function retryFailedCarSyncNow() {
  if (!currentUser) return;
  const specs = getCarSyncSpecs();
  let resetCount = 0;
  specs.forEach(spec => {
    const arr = spec.getArr() || [];
    let touched = false;
    arr.forEach(r => {
      if (r && r._syncStatus === 'failed') {
        r._syncStatus = 'pending';
        r._syncError = '';
        resetCount++;
        touched = true;
      }
    });
    if (touched) saveLocalCarData(spec.type, arr);
  });
  carLastSyncError = '';
  renderCarSyncStatusUI();
  if (!navigator.onLine) {
    showToast(`Marked ${resetCount} failed record(s) for retry when online.`, "info");
    return;
  }
  await syncPendingCarRecords({ showToastOnResult: true });
  renderCarSyncSettingsCard();
}

function buildLocalCarBackupSnapshot() {
  const uid = currentUser?.uid || 'guest';
  const email = currentUser?.email || '';
  const totalFuelLiters = (carFuelRecords || []).reduce((s, r) => s + (Number(r.litres ?? r.liters) || 0), 0);
  const totalFuelSpend = (carFuelRecords || []).reduce((s, r) => s + (Number(r.totalAmount ?? r.totalCost) || 0), 0);
  return {
    exportedAt: new Date().toISOString(),
    appVersion: 'SmartFlow Auto Suite',
    uid,
    email,
    activeVehicleId: activeVehicleId || '',
    summary: {
      vehiclesCount: (userVehicles || []).length,
      fuelCount: (carFuelRecords || []).length,
      totalFuelLiters: Number(totalFuelLiters.toFixed(2)),
      totalFuelSpendPKR: Number(totalFuelSpend.toFixed(2)),
      earningsCount: (carEarningsRecords || []).length,
      expensesCount: (carExpensesRecords || []).length,
      maintenanceCount: (carMaintenanceRecords || []).length,
      odometerCount: (carOdometerRecords || []).length,
      pendingDeleteCount: (carSyncDeleteQueue || []).length
    },
    records: {
      vehicles: userVehicles || [],
      fuel: carFuelRecords || [],
      earnings: carEarningsRecords || [],
      expenses: carExpensesRecords || [],
      maintenance: carMaintenanceRecords || [],
      odometer: carOdometerRecords || [],
      deleteQueue: carSyncDeleteQueue || []
    }
  };
}

function exportLocalCarBackupJSON() {
  const snapshot = buildLocalCarBackupSnapshot();
  const json = JSON.stringify(snapshot, null, 2);
  const datePart = new Date().toISOString().slice(0, 10);
  const fileName = `smartflow_backup_${datePart}.json`;

  if (currentUser?.uid) {
    try {
      localStorage.setItem('smartflow_last_manual_backup_' + currentUser.uid, json);
    } catch (e) { }
  }

  let browserDownloaded = false;
  try {
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    browserDownloaded = true;
  } catch (e) { }

  const noteEl = document.getElementById('settingsBackupExportNote');
  if (noteEl) {
    noteEl.style.display = 'block';
    noteEl.innerText = `Local backup saved (${snapshot.summary.vehiclesCount} vehicle(s), ${snapshot.summary.fuelCount} fuel record(s), Rs. ${snapshot.summary.totalFuelSpendPKR.toLocaleString()} total fuel) at ${new Date().toLocaleTimeString()}.`;
  }

  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
    navigator.clipboard.writeText(json).catch(() => { });
  }

  showToast(browserDownloaded ? `Backup ready: ${fileName}` : "Local JSON backup snapshot saved!", "success");
  return { fileName, snapshot, json };
}

async function handleCarSyncBadgeClick() {
  const { totalPending, failed } = getCarSyncSummaryCounts();
  if (!navigator.onLine) {
    showToast(`Offline mode: ${totalPending} local record(s) queued safely and will sync when back online.`, "info");
    return;
  }
  if (failed > 0 && carLastSyncError) {
    showToast(`Retrying cloud sync (last error: ${carLastSyncError})...`, "warning");
  } else {
    showToast("Checking & syncing Car Mode cloud records...", "info");
  }
  await syncPendingCarRecords({ showToastOnResult: true });
}

function resetCarInMemoryState() {
  userVehicles = [];
  carFuelRecords = [];
  carEarningsRecords = [];
  carExpensesRecords = [];
  carMaintenanceRecords = [];
  carOdometerRecords = [];
  carSyncDeleteQueue = [];
  carLastSyncError = '';
  activeVehicle = null;
  activeVehicleId = '';

  if (typeof resetOfficialFuelState === 'function') resetOfficialFuelState();

  const clearIds = [
    'fuelHistoryBody', 'earningsHistoryBody', 'carExpensesHistoryBody',
    'maintHistoryBody', 'carRecentActivityList', 'vehicleDropdownList', 'settingsVehiclesList',
    'fuelPriceTrendList', 'fuelPriceTrendChart'
  ];
  clearIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  });
  const odoEl = document.getElementById('carLatestOdometer');
  if (odoEl) odoEl.innerText = '-- km';
  const nameEl = document.getElementById('heroCarName');
  if (nameEl) nameEl.innerText = 'Select Car';
  renderCarSyncStatusUI();
}

function ensurePreMigrationBackup(uid) {
  if (!uid) return;
  try {
    const backupKey = 'smartflow_pre_migration_backup_' + uid;
    const rawVehicles = localStorage.getItem('smartflow_vehicles_' + uid);
    const rawFuel = localStorage.getItem('smartflow_fuel_' + uid);
    const rawEarnings = localStorage.getItem('smartflow_earnings_' + uid);
    const rawExpenses = localStorage.getItem('smartflow_expenses_' + uid);
    const rawMaint = localStorage.getItem('smartflow_maintenance_' + uid);
    const rawOdo = localStorage.getItem('smartflow_odometer_' + uid);

    const safeParse = (s) => {
      if (!s) return [];
      try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch (e) { return []; }
    };

    const currentSnapshot = {
      createdAt: new Date().toISOString(),
      uid,
      vehicles: safeParse(rawVehicles),
      fuel: safeParse(rawFuel),
      earnings: safeParse(rawEarnings),
      expenses: safeParse(rawExpenses),
      maintenance: safeParse(rawMaint),
      odometer: safeParse(rawOdo),
      activeCar: localStorage.getItem('smartflow_active_car_' + uid) || '',
      activeMode: localStorage.getItem('smartflow_active_mode_' + uid) || ''
    };

    const totalCurrent = currentSnapshot.vehicles.length + currentSnapshot.fuel.length +
      currentSnapshot.earnings.length + currentSnapshot.expenses.length +
      currentSnapshot.maintenance.length + currentSnapshot.odometer.length;

    const existingRaw = localStorage.getItem(backupKey);
    if (!existingRaw && totalCurrent > 0) {
      localStorage.setItem(backupKey, JSON.stringify(currentSnapshot));
    }
  } catch (e) {
    console.warn("Pre-migration backup notice:", e);
  }
}

function loadLocalCarData() {
  // Always wipe in-memory arrays first to guarantee strict multi-account isolation
  userVehicles = [];
  carFuelRecords = [];
  carEarningsRecords = [];
  carExpensesRecords = [];
  carMaintenanceRecords = [];
  carOdometerRecords = [];
  activeVehicle = null;
  activeVehicleId = '';

  if (!currentUser) return;
  const uid = currentUser.uid;
  ensurePreMigrationBackup(uid);
  loadCarDeleteQueue();

  try {
    const parseScoped = (type) => {
      const raw = localStorage.getItem(getLocalCarStorageKey(type));
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr
        .filter(item => item && (!item.userId || item.userId === uid))
        .map(item => ({
          ...item,
          userId: uid,
          updatedAtMs: item.updatedAtMs || Date.parse(item.updatedAt || item.createdAt || '') || Date.now(),
          // Preserve pre-existing local records as pending migration candidates until Firestore confirms
          _syncStatus: item._syncStatus || 'pending'
        }));
    };

    userVehicles = parseScoped('vehicles');
    carFuelRecords = parseScoped('fuel');
    carEarningsRecords = parseScoped('earnings');
    carExpensesRecords = parseScoped('expenses');
    carMaintenanceRecords = parseScoped('maintenance');
    carOdometerRecords = parseScoped('odometer');

    // Auto-seed default vehicle if completely empty for this account
    if (userVehicles.length === 0) {
      const defaultCar = {
        id: generateStableCarId('car'),
        userId: uid,
        name: 'My Car',
        make: 'Toyota',
        model: 'Corolla Altis',
        year: 2021,
        regNumber: 'LEA-21-7890',
        fuelType: 'Petrol',
        tankCapacity: 42,
        initialOdometer: 45000,
        isDefault: true,
        _syncStatus: 'pending',
        updatedAtMs: Date.now(),
        createdAt: new Date().toISOString()
      };
      userVehicles = [defaultCar];
      saveLocalCarData('vehicles', userVehicles);
    }

    // Set active vehicle
    const savedId = localStorage.getItem('smartflow_active_car_' + uid);
    activeVehicle = userVehicles.find(v => v.id === savedId) || userVehicles[0];
    activeVehicleId = activeVehicle ? activeVehicle.id : '';
    renderCarSyncStatusUI();
  } catch (err) {
    console.warn("loadLocalCarData error:", err);
  }
}

function saveLocalCarData(type, data) {
  if (!currentUser) return;
  try {
    localStorage.setItem(getLocalCarStorageKey(type), JSON.stringify(data || []));
  } catch (err) {
    console.warn("saveLocalCarData error:", err);
  }
  renderCarSyncStatusUI();
}

function mergeCloudCollectionWithLocal(localArr, cloudArr, colName, options = {}) {
  const uid = currentUser ? currentUser.uid : '';
  const deletedSet = new Set(carSyncDeleteQueue.filter(d => d.col === colName).map(d => d.id));
  const fromCache = Boolean(options.fromCache);
  const hasPendingWrites = Boolean(options.hasPendingWrites);
  const allowServerConfirm = options.allowServerConfirm !== undefined
    ? Boolean(options.allowServerConfirm)
    : (!fromCache && !hasPendingWrites);
  const allowRemoteDeletes = Boolean(options.allowRemoteDeletes && allowServerConfirm);
  const cloudMap = new Map();

  cloudArr.forEach(docItem => {
    if (!docItem || !docItem.id || deletedSet.has(docItem.id)) return;
    if (docItem.userId && uid && docItem.userId !== uid) return;
    const docPending = Boolean(docItem._hasPendingWrites || !allowServerConfirm);
    const cleaned = { ...docItem };
    delete cleaned._hasPendingWrites;
    cloudMap.set(docItem.id, {
      ...cleaned,
      userId: cleaned.userId || uid,
      updatedAtMs: cleaned.updatedAtMs || Date.parse(cleaned.updatedAt || cleaned.createdAt || '') || Date.now(),
      _syncStatus: docPending ? (cleaned._syncStatus === 'failed' ? 'failed' : 'pending') : 'synced',
      _syncError: docPending ? (cleaned._syncError || '') : ''
    });
  });

  const merged = [];
  const seenIds = new Set();

  // First check local items: never drop pending/failed unsynced items, never mark optimistic writes synced
  for (const localItem of (localArr || [])) {
    if (!localItem || !localItem.id || deletedSet.has(localItem.id)) continue;
    const cloudMatch = cloudMap.get(localItem.id);
    const isUnsynced = localItem._syncStatus === 'pending' || localItem._syncStatus === 'failed' || !localItem._syncStatus;

    if (cloudMatch) {
      if (cloudMatch._syncStatus !== 'synced') {
        // Unconfirmed cache/optimistic write snapshot: preserve local item and sync state untouched
        merged.push(localItem);
      } else {
        const localTs = Number(localItem.updatedAtMs || 0);
        const cloudTs = Number(cloudMatch.updatedAtMs || 0);
        if (isUnsynced && localTs > cloudTs) {
          merged.push(localItem);
        } else {
          merged.push(cloudMatch);
        }
      }
      seenIds.add(localItem.id);
    } else if (isUnsynced || !allowRemoteDeletes) {
      // Unsynced local record or cache-only snapshot must NEVER be deleted
      merged.push(localItem);
      seenIds.add(localItem.id);
    }
    // Previously synced items missing from an authoritative server snapshot were remotely deleted -> omitted
  }

  // Add genuine remote items created on another device (ignore unconfirmed cache echoes if unknown)
  cloudMap.forEach((cItem, id) => {
    if (!seenIds.has(id)) merged.push(cItem);
  });

  return merged;
}

function withCloudTimeout(promise, ms = 5500) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Cloud sync timed out (network slow/offline)')), ms))
  ]);
}

async function syncSingleRecordToCloud(specType, colName, record) {
  if (!currentUser || !record || !record.id) return { ok: false, reason: 'No authenticated user' };

  if (!navigator.onLine) {
    record._syncStatus = 'pending';
    record._syncError = 'Offline';
    const spec = getCarSyncSpecs().find(s => s.type === specType);
    if (spec) saveLocalCarData(spec.type, spec.getArr());
    return { ok: false, offline: true, reason: 'Offline' };
  }

  try {
    const uid = currentUser.uid;
    const payload = {
      ...stripLocalSyncFields(record),
      userId: uid,
      updatedAtMs: record.updatedAtMs || Date.now(),
      updatedAtServer: firebase.firestore.FieldValue.serverTimestamp()
    };
    await withCloudTimeout(
      db.collection('users').doc(uid).collection(colName).doc(record.id).set(payload, { merge: true })
    );
    record._syncStatus = 'synced';
    record._syncError = '';
    record._lastSyncedAt = Date.now();
    carLastSyncError = '';
    const spec = getCarSyncSpecs().find(s => s.type === specType);
    if (spec) {
      saveLocalCarData(spec.type, spec.getArr());
      spec.render();
    }
    return { ok: true };
  } catch (err) {
    record._syncStatus = navigator.onLine ? 'failed' : 'pending';
    record._syncError = err?.message || err?.code || 'Sync error';
    carLastSyncError = record._syncError;
    const spec = getCarSyncSpecs().find(s => s.type === specType);
    if (spec) {
      saveLocalCarData(spec.type, spec.getArr());
      spec.render();
    }
    return { ok: false, offline: !navigator.onLine, reason: record._syncError };
  }
}

async function syncPendingCarRecords(opts = {}) {
  const { silent = false, showToastOnResult = false } = opts;
  if (!currentUser || carSyncInProgress) return { skipped: true };

  if (!navigator.onLine) {
    renderCarSyncStatusUI();
    return { ok: false, offline: true };
  }

  carSyncInProgress = true;
  renderCarSyncStatusUI();
  const uid = currentUser.uid;
  let uploaded = 0;
  let deleted = 0;
  let failures = 0;
  let lastErr = '';

  try {
    // 1. Flush pending delete tombstones first
    const queueSnapshot = [...carSyncDeleteQueue];
    for (const tomb of queueSnapshot) {
      try {
        await withCloudTimeout(
          db.collection('users').doc(uid).collection(tomb.col).doc(tomb.id).delete()
        );
        dequeueCarDeleteTombstone(tomb.col, tomb.id);
        deleted++;
      } catch (err) {
        failures++;
        lastErr = err?.message || err?.code || 'Delete failed';
      }
    }

    // 2. Push unsynced / failed / legacy records (vehicles first)
    const specs = getCarSyncSpecs();
    for (const spec of specs) {
      const arr = spec.getArr();
      let changed = false;
      for (const rec of arr) {
        if (!rec || !rec.id) continue;
        if (rec._syncStatus === 'pending' || rec._syncStatus === 'failed' || !rec._syncStatus) {
          try {
            const payload = {
              ...stripLocalSyncFields(rec),
              userId: uid,
              updatedAtMs: rec.updatedAtMs || Date.now(),
              updatedAtServer: firebase.firestore.FieldValue.serverTimestamp()
            };
            await withCloudTimeout(
              db.collection('users').doc(uid).collection(spec.col).doc(rec.id).set(payload, { merge: true })
            );
            rec._syncStatus = 'synced';
            rec._syncError = '';
            rec._lastSyncedAt = Date.now();
            uploaded++;
            changed = true;
          } catch (err) {
            rec._syncStatus = navigator.onLine ? 'failed' : 'pending';
            rec._syncError = err?.message || err?.code || 'Write failed';
            lastErr = rec._syncError;
            failures++;
            changed = true;
          }
        }
      }
      if (changed) {
        saveLocalCarData(spec.type, arr);
        spec.render();
      }
    }

    carLastSyncError = failures > 0 ? lastErr : '';
    if (failures === 0 && (uploaded + deleted > 0 || getCarSyncSummaryCounts().totalPending === 0)) {
      localStorage.setItem('smartflow_car_last_sync_' + uid, String(Date.now()));
    }
  } finally {
    carSyncInProgress = false;
    renderCarSyncStatusUI();
  }

  if (showToastOnResult) {
    if (failures > 0) {
      showToast(`Sync partial/failed (${lastErr}). Kept ${failures} pending change(s) safely locally.`, "warning");
    } else if (uploaded + deleted > 0) {
      showToast(`Cloud sync complete: ${uploaded} record(s) synced, ${deleted} delete(s) applied.`, "success");
    } else if (!silent) {
      showToast("All Car Mode records are already synced with Firestore.", "success");
    }
  }
  return { ok: failures === 0, uploaded, deleted, failures, lastErr };
}

window.addEventListener('online', () => {
  if (typeof renderCarSyncStatusUI === 'function') renderCarSyncStatusUI();
  if (typeof refreshOfficialFuelPrice === 'function') {
    refreshOfficialFuelPrice({ force: false, silent: true }).catch(() => { });
  }
  if (typeof currentUser !== 'undefined' && currentUser && typeof syncPendingCarRecords === 'function') {
    syncPendingCarRecords({ silent: true, showToastOnResult: true });
  }
});
window.addEventListener('offline', () => {
  if (typeof renderCarSyncStatusUI === 'function') renderCarSyncStatusUI();
  if (typeof renderOfficialFuelPriceUI === 'function') renderOfficialFuelPriceUI();
});

// --------------------------------------------------------------------------
// 6. Car Module Initialization & Firestore Sync
// --------------------------------------------------------------------------
function initCarTrackingModule() {
  if (!currentUser) return;

  // 1. Immediately load local data so UI paints instantly without network stall
  loadLocalCarData();
  if (typeof loadOfficialFuelCache === 'function') loadOfficialFuelCache();
  if (typeof subscribeOfficialFuelPrices === 'function') subscribeOfficialFuelPrices();
  updateVehicleUI();
  populateVehicleSelectDropdowns();
  calculateCarMetrics();
  renderCarFuelHistory();
  renderCarEarningsHistory();
  renderCarExpensesHistory();
  renderCarMaintenanceHistory();
  renderCarSyncStatusUI();
  if (typeof renderOfficialFuelPriceUI === 'function') renderOfficialFuelPriceUI();
  if (typeof refreshOfficialFuelPrice === 'function') {
    refreshOfficialFuelPrice({ force: false, silent: true }).catch(() => { });
  }

  // Detach any previous car listeners
  detachCarListeners();

  // Set default datetimes in forms
  const now = new Date();
  const nowIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const todayDate = now.toISOString().slice(0, 10);

  const fuelDateInput = document.getElementById('fuelDate');
  if (fuelDateInput && !fuelDateInput.value) fuelDateInput.value = nowIso;

  const earnDateInput = document.getElementById('earnDate');
  if (earnDateInput && !earnDateInput.value) earnDateInput.value = nowIso;

  const expDateInput = document.getElementById('carExpDate');
  if (expDateInput && !expDateInput.value) expDateInput.value = nowIso;

  const maintDateInput = document.getElementById('maintDate');
  if (maintDateInput && !maintDateInput.value) maintDateInput.value = todayDate;

  const uid = currentUser.uid;
  const specs = getCarSyncSpecs();

  for (const spec of specs) {
    try {
      const orderField = spec.col === 'vehicles' ? 'createdAt'
        : spec.col === 'car_maintenance' ? 'serviceDate'
          : spec.col === 'car_odometer' ? 'updatedAtMs' : 'date';
      const unsub = db.collection('users').doc(uid).collection(spec.col)
        .orderBy(orderField, 'desc')
        .onSnapshot(snapshot => {
          const fromCache = Boolean(snapshot?.metadata?.fromCache);
          const hasPendingWrites = Boolean(snapshot?.metadata?.hasPendingWrites);
          const cloudItems = [];
          snapshot.forEach(doc => {
            cloudItems.push({
              ...doc.data(),
              id: doc.id,
              _hasPendingWrites: Boolean(doc.metadata?.hasPendingWrites)
            });
          });
          const isServerConfirmed = !fromCache && !hasPendingWrites;
          const merged = mergeCloudCollectionWithLocal(spec.getArr(), cloudItems, spec.col, {
            fromCache,
            hasPendingWrites,
            allowServerConfirm: isServerConfirmed,
            allowRemoteDeletes: isServerConfirmed
          });
          spec.sortArr(merged);
          spec.setArr(merged);

          if (spec.type === 'vehicles') {
            if (!activeVehicleId || !userVehicles.find(v => v.id === activeVehicleId)) {
              const savedActiveId = localStorage.getItem('smartflow_active_car_' + uid);
              activeVehicle = userVehicles.find(v => v.id === savedActiveId) || userVehicles[0] || null;
              activeVehicleId = activeVehicle ? activeVehicle.id : '';
            } else {
              activeVehicle = userVehicles.find(v => v.id === activeVehicleId) || activeVehicle;
            }
          }

          saveLocalCarData(spec.type, spec.getArr());
          spec.render();
          if (snapshot && !snapshot.metadata?.fromCache) {
            carLastSyncError = '';
            if (getCarSyncSummaryCounts().totalPending === 0) {
              localStorage.setItem('smartflow_car_last_sync_' + uid, String(Date.now()));
            }
          }
          renderCarSyncStatusUI();
        }, err => {
          carLastSyncError = err?.message || err?.code || 'Sync error';
          console.warn(`${spec.col} cloud sync notice (using local offline cache):`, carLastSyncError);
          renderCarSyncStatusUI();
        });
      carUnsubscribeListeners.push(unsub);
    } catch (e) { }
  }

  // Trigger non-destructive background migration / recovery of any pending local items
  if (navigator.onLine) {
    syncPendingCarRecords({ silent: true, showToastOnResult: false });
  }
}

function detachCarListeners() {
  carUnsubscribeListeners.forEach(unsub => {
    try { unsub(); } catch (e) { }
  });
  carUnsubscribeListeners = [];
  if (typeof unsubscribeOfficialFuelListener === 'function') {
    try { unsubscribeOfficialFuelListener(); } catch (e) { }
    unsubscribeOfficialFuelListener = null;
  }
}

// --------------------------------------------------------------------------
// 7. Vehicle Profile CRUD & Switching
// --------------------------------------------------------------------------
function updateVehicleUI() {
  const activeLabel = document.getElementById('activeVehicleLabel');
  const heroName = document.getElementById('heroCarName');
  const heroReg = document.getElementById('heroCarReg');
  const heroSpecs = document.getElementById('heroCarSpecs');
  const heroOdoBadge = document.getElementById('heroCarOdoBadge');
  const dropdownList = document.getElementById('vehicleDropdownList');
  const settingsList = document.getElementById('settingsVehiclesList');

  const currentOdo = getLatestVehicleOdometer(activeVehicleId);

  if (!activeVehicle) {
    if (activeLabel) activeLabel.innerText = "Select Car";
    if (heroName) heroName.innerText = "No Vehicle Configured";
    if (heroReg) heroReg.innerText = "---";
    if (heroSpecs) heroSpecs.innerText = "Tap 'Manage Car' to set up your vehicle specifications.";
    if (heroOdoBadge) heroOdoBadge.innerText = "-- km";
  } else {
    const title = activeVehicle.name || `${activeVehicle.make} ${activeVehicle.model}`;
    const reg = activeVehicle.regNumber || 'No Reg #';
    if (activeLabel) activeLabel.innerText = title;
    if (heroName) heroName.innerText = title;
    if (heroReg) heroReg.innerText = reg;
    if (heroSpecs) {
      heroSpecs.innerText = `${activeVehicle.year} ${activeVehicle.make} ${activeVehicle.model} • ${activeVehicle.fuelType || 'Petrol'} (${activeVehicle.tankCapacity || 40}L Tank)`;
    }
    if (heroOdoBadge) {
      heroOdoBadge.innerText = currentOdo > 0 ? `${currentOdo.toLocaleString()} km` : `${(activeVehicle.initialOdometer || 0).toLocaleString()} km`;
    }
  }

  // Populate Dropdown List
  if (dropdownList) {
    if (userVehicles.length === 0) {
      dropdownList.innerHTML = '<div style="padding: 10px; font-size: 0.78rem; color: #94a3b8; text-align: center;">No vehicles found. Add your first car!</div>';
    } else {
      dropdownList.innerHTML = userVehicles.map(v => `
        <div class="vehicle-item-row ${v.id === activeVehicleId ? 'active' : ''}" onclick="selectActiveVehicle('${v.id}')">
          <div>
            <div class="vehicle-item-name">${escapeHtml(v.name || v.model)}</div>
            <div class="vehicle-item-sub">${escapeHtml(v.regNumber || v.make)} • ${v.year}</div>
          </div>
          ${v.id === activeVehicleId ? '<i class="fa-solid fa-check text-cyan" style="font-size: 0.8rem;"></i>' : ''}
        </div>
      `).join('');
    }
  }

  // Populate Settings List
  if (settingsList) {
    if (userVehicles.length === 0) {
      settingsList.innerHTML = '<p class="settings-desc">No vehicles configured yet.</p>';
    } else {
      settingsList.innerHTML = userVehicles.map(v => `
        <div class="settings-row-control settings-veh-row">
          <div>
            <strong class="car-list-title">${escapeHtml(v.name || v.model)}</strong>
            <span class="car-list-sub">${escapeHtml(v.regNumber || '')} (${v.year}) &bull; ${v.fuelType} (${v.tankCapacity}L)</span>
          </div>
          <div style="display: flex; gap: 6px;">
            <button type="button" class="btn-input-scan" onclick="editVehicle('${v.id}')" title="Edit Vehicle"><i class="fa-solid fa-pen"></i></button>
            <button type="button" class="btn-input-scan btn-car-delete-sm" onclick="deleteVehicle('${v.id}')" title="Delete Vehicle"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
      `).join('');
    }
  }
}

function populateVehicleSelectDropdowns() {
  const selects = ['fuelVehicleSelect', 'earnVehicleSelect', 'carExpVehicleSelect'];
  selects.forEach(selectId => {
    const el = document.getElementById(selectId);
    if (!el) return;
    if (userVehicles.length === 0) {
      el.innerHTML = '<option value="">No vehicle configured</option>';
    } else {
      el.innerHTML = userVehicles.map(v => `
        <option value="${v.id}" ${v.id === activeVehicleId ? 'selected' : ''}>
          ${escapeHtml(v.name || `${v.make} ${v.model}`)} (${escapeHtml(v.regNumber || v.year)})
        </option>
      `).join('');
    }
  });
}

function selectActiveVehicle(vehicleId) {
  activeVehicleId = vehicleId;
  activeVehicle = userVehicles.find(v => v.id === vehicleId) || null;
  if (currentUser) {
    localStorage.setItem('smartflow_active_car_' + currentUser.uid, vehicleId);
  }
  closeVehicleDropdown();
  updateVehicleUI();
  populateVehicleSelectDropdowns();
  calculateCarMetrics();
  renderCarFuelHistory();
  renderCarEarningsHistory();
  renderCarExpensesHistory();
  renderCarMaintenanceHistory();
  showToast(`Active car: ${activeVehicle?.name || 'Selected Vehicle'}`, "info");
}

function positionVehicleDropdownMenu() {
  const menu = document.getElementById('vehicleDropdownMenu');
  const trigger = document.getElementById('btnActiveVehicle');
  if (!menu || !trigger || menu.style.display === 'none') return;

  menu.style.left = '0px';
  menu.style.right = 'auto';
  menu.style.maxWidth = 'calc(100vw - 24px)';

  const vw = window.innerWidth || document.documentElement.clientWidth || 360;
  const vh = window.innerHeight || document.documentElement.clientHeight || 640;
  const trigRect = trigger.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const margin = 12;

  let shiftX = 0;
  if (menuRect.right > vw - margin) {
    shiftX -= (menuRect.right - (vw - margin));
  }
  if (menuRect.left + shiftX < margin) {
    shiftX += (margin - (menuRect.left + shiftX));
  }
  if (shiftX !== 0) {
    menu.style.left = `${Math.round(shiftX)}px`;
  }

  const listEl = document.getElementById('vehicleDropdownList');
  if (listEl) {
    const availH = Math.max(120, Math.floor(vh - trigRect.bottom - 90));
    listEl.style.maxHeight = `${Math.min(240, availH)}px`;
  }
}

function toggleVehicleDropdown() {
  const menu = document.getElementById('vehicleDropdownMenu');
  if (!menu) return;
  const willShow = menu.style.display === 'none' || !menu.style.display;
  menu.style.display = willShow ? 'block' : 'none';
  if (willShow) {
    requestAnimationFrame(positionVehicleDropdownMenu);
  }
}
function closeVehicleDropdown() {
  const menu = document.getElementById('vehicleDropdownMenu');
  if (menu) menu.style.display = 'none';
}
if (!window.__smartflowDropdownResizeBound) {
  window.__smartflowDropdownResizeBound = true;
  window.addEventListener('resize', positionVehicleDropdownMenu);
}

function openVehicleModal(mode = 'add') {
  closeVehicleDropdown();
  const modal = document.getElementById('vehicleModal');
  const title = document.getElementById('vehicleModalTitle');
  const editId = document.getElementById('vehicleEditId');

  if (mode === 'edit' && activeVehicle) {
    if (title) title.innerText = "Edit Vehicle Profile";
    if (editId) editId.value = activeVehicle.id;
    document.getElementById('vehName').value = activeVehicle.name || '';
    document.getElementById('vehMake').value = activeVehicle.make || 'Toyota';
    document.getElementById('vehModel').value = activeVehicle.model || '';
    document.getElementById('vehYear').value = activeVehicle.year || 2021;
    document.getElementById('vehReg').value = activeVehicle.regNumber || '';
    document.getElementById('vehFuelType').value = activeVehicle.fuelType || 'Petrol';
    document.getElementById('vehTankCapacity').value = activeVehicle.tankCapacity || 42;
    document.getElementById('vehInitialOdometer').value = activeVehicle.initialOdometer || 0;
  } else {
    if (title) title.innerText = "Add New Vehicle";
    if (editId) editId.value = "";
    document.getElementById('vehicleForm').reset();
    document.getElementById('vehYear').value = new Date().getFullYear();
    document.getElementById('vehTankCapacity').value = 42;
    document.getElementById('vehInitialOdometer').value = 45000;
  }

  if (modal) modal.style.display = 'flex';
}

function editVehicle(vehicleId) {
  const v = userVehicles.find(x => x.id === vehicleId);
  if (v) {
    activeVehicle = v;
    activeVehicleId = v.id;
    openVehicleModal('edit');
  }
}

function closeVehicleModal() {
  const modal = document.getElementById('vehicleModal');
  if (modal) modal.style.display = 'none';
}

async function saveVehicleProfile() {
  if (!currentUser) return;

  const editId = document.getElementById('vehicleEditId')?.value;
  const name = document.getElementById('vehName').value.trim();
  const make = document.getElementById('vehMake').value;
  const model = document.getElementById('vehModel').value.trim();
  const year = parseInt(document.getElementById('vehYear').value, 10) || new Date().getFullYear();
  const regNumber = document.getElementById('vehReg').value.trim();
  const fuelType = document.getElementById('vehFuelType').value;
  const tankCapacity = parseFloat(document.getElementById('vehTankCapacity').value) || 40;
  const initialOdometer = parseInt(document.getElementById('vehInitialOdometer').value, 10) || 0;

  if (!name || !model) {
    showToast("Please enter vehicle name and model", "error");
    return;
  }

  const payload = {
    userId: currentUser.uid,
    name,
    make,
    model,
    year,
    regNumber,
    fuelType,
    tankCapacity,
    initialOdometer,
    updatedAt: new Date().toISOString()
  };

  let targetCar = null;
  if (editId) {
    const idx = userVehicles.findIndex(v => v.id === editId);
    if (idx !== -1) {
      userVehicles[idx] = {
        ...userVehicles[idx],
        ...payload,
        _syncStatus: 'pending',
        _syncError: '',
        updatedAtMs: Date.now()
      };
      targetCar = userVehicles[idx];
      if (activeVehicleId === editId) activeVehicle = targetCar;
    }
  } else {
    targetCar = {
      id: generateStableCarId('car'),
      ...payload,
      _syncStatus: 'pending',
      _syncError: '',
      updatedAtMs: Date.now(),
      createdAt: new Date().toISOString()
    };
    userVehicles.unshift(targetCar);
    activeVehicleId = targetCar.id;
    activeVehicle = targetCar;
    localStorage.setItem('smartflow_active_car_' + currentUser.uid, targetCar.id);
  }

  saveLocalCarData('vehicles', userVehicles);
  updateVehicleUI();
  populateVehicleSelectDropdowns();
  calculateCarMetrics();
  closeVehicleModal();

  if (targetCar) {
    const res = await syncSingleRecordToCloud('vehicles', 'vehicles', targetCar);
    if (res.ok) {
      showToast(editId ? "Vehicle updated & synced to cloud!" : "Vehicle profile created & synced to cloud!", "success");
    } else if (res.offline) {
      showToast(editId ? "Vehicle updated locally (Offline — Sync Pending)" : "Vehicle saved locally (Offline — Sync Pending)", "warning");
    } else {
      showToast(`Vehicle saved locally — Cloud sync failed (${res.reason})`, "warning");
    }
  }
}

async function deleteVehicle(vehicleId) {
  if (!confirm("Are you sure you want to delete this vehicle?")) return;

  userVehicles = userVehicles.filter(v => v.id !== vehicleId);
  enqueueCarDeleteTombstone('vehicles', vehicleId);
  saveLocalCarData('vehicles', userVehicles);

  if (activeVehicleId === vehicleId) {
    activeVehicle = userVehicles[0] || null;
    activeVehicleId = activeVehicle ? activeVehicle.id : '';
  }

  updateVehicleUI();
  populateVehicleSelectDropdowns();
  calculateCarMetrics();

  if (!currentUser || !navigator.onLine) {
    showToast("Vehicle deleted locally (Offline — delete queued)", "info");
    return;
  }

  try {
    await withCloudTimeout(
      db.collection('users').doc(currentUser.uid).collection('vehicles').doc(vehicleId).delete()
    );
    dequeueCarDeleteTombstone('vehicles', vehicleId);
    renderCarSyncStatusUI();
    showToast("Vehicle removed & synced to cloud", "info");
  } catch (err) {
    carLastSyncError = err?.message || 'Delete failed';
    renderCarSyncStatusUI();
    showToast(`Vehicle removed locally — cloud delete pending (${carLastSyncError})`, "warning");
  }
}

// --------------------------------------------------------------------------
// 8. Official Pakistan Petrol Price Sync Engine & Smart 3-Way Auto-Fill
// --------------------------------------------------------------------------
const FUEL_PRICE_CACHE_TTL_MS = 30 * 60 * 1000;
const PRODUCTION_FUEL_API_URL = 'https://expense-tracker-tau-lilac-66.vercel.app/api/fuel-prices';

const officialFuelState = {
  payload: null,
  latestFirestoreDoc: null,
  status: 'idle',        // 'updated' | 'cached' | 'update_pending' | 'offline' | 'failed' | 'manual'
  error: '',
  district: '',
  history: [],
  manualOverride: false,
  selectedDatePrice: null,
  inFlight: null
};

function getPakistanTodayYMDClient() {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find(p => p.type === 'year')?.value || '1970';
    const m = parts.find(p => p.type === 'month')?.value || '01';
    const d = parts.find(p => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
  }
}

function getOfficialFuelStorageKeys() {
  const uid = (typeof currentUser !== 'undefined' && currentUser && currentUser.uid) ? currentUser.uid : 'anon';
  return {
    cacheKey: `smartflow_official_fuel_cache_${uid}`,
    historyKey: `smartflow_fuel_price_history_${uid}`,
    districtKey: `smartflow_fuel_district_${uid}`
  };
}

function resolveFuelPriceApiBase() {
  try {
    const override = localStorage.getItem('smartflow_fuel_api_override');
    if (override && /^https?:\/\//i.test(override)) return override.replace(/\/+$/, '');
  } catch { }
  if (
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
    /^(localhost|127\.0\.0\.1|expense-tracker-tau-lilac-66\.vercel\.app)$/i.test(window.location.hostname)
  ) {
    return `${window.location.origin}/api/fuel-prices`;
  }
  return PRODUCTION_FUEL_API_URL;
}

function resetOfficialFuelState() {
  officialFuelState.payload = null;
  officialFuelState.latestFirestoreDoc = null;
  officialFuelState.status = 'idle';
  officialFuelState.error = '';
  officialFuelState.district = '';
  officialFuelState.history = [];
  officialFuelState.manualOverride = false;
  officialFuelState.selectedDatePrice = null;
  renderOfficialFuelPriceUI();
}

function convertFirestoreFuelDocToPayload(docData) {
  if (!docData || !Number.isFinite(Number(docData.petrolPrice))) return null;
  const pNum = Number(docData.petrolPrice);
  if (pNum < 50 || pNum > 1200) return null;

  const todayPst = getPakistanTodayYMDClient();
  const hist = Array.isArray(docData.priceHistory) ? docData.priceHistory : [];
  let baseEff = String(docData.effectiveDate || todayPst);
  let basePetrol = pNum;
  let baseDiesel = Number.isFinite(Number(docData.dieselPrice)) && Number(docData.dieselPrice) >= 50 ? Number(docData.dieselPrice) : null;
  let baseExDepot = Number.isFinite(Number(docData.exDepotPetrol)) && Number(docData.exDepotPetrol) >= 50 ? Number(docData.exDepotPetrol) : null;
  let baseNotifUrl = docData.officialNotificationUrl || docData.sourceUrl || '';
  let baseSourceName = docData.sourceName || 'OGRA Pakistan';
  let baseBasis = docData.priceBasis || 'official_retail_pump';

  if (baseEff > todayPst) {
    const validPast = hist
      .filter(h => h && h.date && h.date <= todayPst && Number.isFinite(Number(h.petrolPrice)) && Number(h.petrolPrice) >= 50)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!validPast.length) return null;
    baseEff = validPast[0].date;
    basePetrol = Number(validPast[0].petrolPrice);
    baseDiesel = validPast[0].dieselPrice ? Number(validPast[0].dieselPrice) : null;
    baseExDepot = validPast[0].exDepotPetrol ? Number(validPast[0].exDepotPetrol) : baseExDepot;
    baseNotifUrl = validPast[0].sourceUrl || baseNotifUrl;
    baseSourceName = validPast[0].sourceName || baseSourceName;
  }

  const regions = (docData.regionalPrices && typeof docData.regionalPrices === 'object') ? docData.regionalPrices : {};
  const depots = (docData.depots && typeof docData.depots === 'object') ? docData.depots : {};
  const dKey = String(officialFuelState.district || '').trim().toLowerCase().replace(/[^a-z0-9\s]/g, '');
  let matched = (dKey && regions[dKey]) ? regions[dKey] : null;
  if (!matched && dKey) {
    for (const [dep, info] of Object.entries(depots)) {
      if (dep.toLowerCase().includes(dKey) || dKey.includes(dep.toLowerCase())) {
        matched = { depot: dep, ms: info.ms, hsd: info.hsd };
        break;
      }
    }
  }

  const petrolApplicable = (matched && Number.isFinite(Number(matched.ms))) ? Number(matched.ms) : basePetrol;
  const dieselApplicable = (matched && Number.isFinite(Number(matched.hsd))) ? Number(matched.hsd) : baseDiesel;
  const verifiedMs = Number(docData.lastVerifiedAtMs || Date.parse(docData.lastVerifiedAt || '') || 0);
  const ageSeconds = verifiedMs > 0 ? Math.max(0, Math.round((Date.now() - verifiedMs) / 1000)) : 0;
  const isAged = verifiedMs > 0 && ageSeconds > 18 * 3600;
  const isPending = docData.syncStatus === 'update_pending' || docData.syncStatus === 'cached' || docData.syncStatus === 'error';
  const lastVerifiedAt = docData.lastVerifiedAt || docData.fetchedAt || new Date().toISOString();

  return {
    ok: true,
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    todayPst,
    fetchedAt: lastVerifiedAt,
    lastVerifiedAt,
    syncStatus: docData.syncStatus || 'verified',
    sourceMode: 'firestore_live_listener',
    petrol: {
      fuelType: 'Petrol (MS)',
      applicablePrice: Math.round(petrolApplicable * 100) / 100,
      priceBasis: matched ? 'official_retail_pump' : baseBasis,
      priceBasisLabel: matched
        ? `Official Retail (${matched.depot} Depot)`
        : (docData.priceBasisLabel || 'Official Retail Pump Median'),
      retailPrice: matched?.ms ?? (baseBasis === 'official_retail_pump' ? basePetrol : null),
      retailRange: docData.retailRange || null,
      exDepotPrice: baseExDepot,
      exDepotDate: docData.exDepotDate || null,
      previousPrice: docData.previousPetrolPrice ?? null,
      priceChange: docData.petrolPriceChange ?? null,
      effectiveDate: baseEff,
      sourceName: baseSourceName,
      sourceUrl: docData.sourceUrl || 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2',
      notificationUrl: baseNotifUrl,
      notificationTitle: docData.notificationTitle || `OGRA Official (${baseEff})`,
      exDepotNotificationUrl: docData.exDepotNotificationUrl || null
    },
    diesel: Number.isFinite(dieselApplicable) && dieselApplicable >= 50 ? {
      fuelType: 'Diesel (HSD)',
      applicablePrice: Math.round(dieselApplicable * 100) / 100,
      priceBasis: baseBasis,
      retailPrice: matched?.hsd ?? dieselApplicable,
      exDepotPrice: docData.exDepotDiesel ?? null,
      previousPrice: docData.previousDieselPrice ?? null,
      priceChange: docData.dieselPriceChange ?? null,
      effectiveDate: baseEff,
      sourceName: baseSourceName,
      notificationUrl: baseNotifUrl
    } : null,
    districts: regions,
    depots,
    upcomingNotice: docData.upcomingNotice || null,
    historySeed: hist,
    ...(isAged || isPending ? { staleWarning: `Using verified cached official price (${baseEff})` } : {}),
    cache: {
      hit: true,
      stale: isAged || isPending,
      ageSeconds,
      source: 'firestore_live_listener',
      lastVerifiedAt
    }
  };
}

function applyOfficialFuelPayloadToState(data, opts = {}) {
  if (!data || !data.petrol || !Number.isFinite(Number(data.petrol.applicablePrice))) return false;
  const cur = officialFuelState.payload;
  if (opts.fromFirestore && cur && cur.cache?.source === 'ogra_live' && cur.petrol?.effectiveDate >= data.petrol.effectiveDate) {
    // Keep fresher live OGRA scrape unless Firestore snapshot is newer or equals active data
    const curMs = Date.parse(cur.fetchedAt || '') || 0;
    const nextMs = Date.parse(data.lastVerifiedAt || data.fetchedAt || '') || 0;
    if (curMs > nextMs + 5000 && cur.petrol?.applicablePrice === data.petrol.applicablePrice) {
      return false;
    }
  }

  officialFuelState.payload = data;
  if (!navigator.onLine) {
    officialFuelState.status = 'offline';
  } else if (data.syncStatus === 'update_pending') {
    officialFuelState.status = 'update_pending';
  } else if (data.staleWarning || data.cache?.stale || data.syncStatus === 'cached') {
    officialFuelState.status = 'cached';
  } else {
    officialFuelState.status = 'updated';
  }
  officialFuelState.error = data.staleWarning || '';
  saveOfficialFuelCache(data);
  try {
    const { cacheKey } = getOfficialFuelStorageKeys();
    const saved = JSON.parse(localStorage.getItem(cacheKey) || '{}');
    saved.district = officialFuelState.district;
    localStorage.setItem(cacheKey, JSON.stringify(saved));
  } catch { }

  renderOfficialFuelPriceUI();
  if (typeof renderFuelPriceTrendChart === 'function') renderFuelPriceTrendChart();
  applyOfficialPriceToFuelForm(false);
  if (typeof renderAdminFuelPanel === 'function' && currentAdminTab === 'fuel') {
    renderAdminFuelPanel();
  }
  return true;
}

function subscribeOfficialFuelPrices() {
  if (!currentUser || typeof db === 'undefined' || !db) return;
  if (typeof unsubscribeOfficialFuelListener === 'function') return;
  try {
    unsubscribeOfficialFuelListener = db
      .collection('app_config')
      .doc('official_fuel_prices')
      .onSnapshot(snap => {
        if (!snap.exists) return;
        const docData = snap.data() || null;
        officialFuelState.latestFirestoreDoc = docData;
        const payload = convertFirestoreFuelDocToPayload(docData);
        if (payload) {
          applyOfficialFuelPayloadToState(payload, { fromFirestore: true });
        }
        if (typeof renderAdminFuelPanel === 'function' && currentAdminTab === 'fuel') {
          renderAdminFuelPanel();
        }
      }, err => {
        console.warn('Official fuel Firestore listener notice:', err?.message || err?.code);
      });
  } catch (e) {
    console.warn('subscribeOfficialFuelPrices error:', e?.message);
  }
}

function loadOfficialFuelCache() {
  const { cacheKey, historyKey, districtKey } = getOfficialFuelStorageKeys();
  try {
    officialFuelState.district = localStorage.getItem(districtKey) || '';
    const histRaw = localStorage.getItem(historyKey);
    officialFuelState.history = histRaw ? JSON.parse(histRaw) : [];
    if (!Array.isArray(officialFuelState.history)) officialFuelState.history = [];

    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.data && parsed.data.petrol && Number.isFinite(parsed.data.petrol.applicablePrice)) {
        // Respect Pakistan Standard Time effective date strictly
        const todayPst = getPakistanTodayYMDClient();
        if (!parsed.data.petrol.effectiveDate || parsed.data.petrol.effectiveDate <= todayPst) {
          officialFuelState.payload = parsed.data;
          officialFuelState.status = navigator.onLine ? 'cached' : 'offline';
        }
      }
    }
  } catch (e) {
    console.warn('loadOfficialFuelCache warning:', e);
  }
  const distSel = document.getElementById('fuelDistrictSelect');
  if (distSel && distSel.value !== officialFuelState.district) {
    distSel.value = officialFuelState.district;
  }
  renderOfficialFuelPriceUI();
}

function saveOfficialFuelCache(payload) {
  if (!payload || !payload.petrol) return;
  const { cacheKey, historyKey } = getOfficialFuelStorageKeys();
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ savedAtMs: Date.now(), data: payload }));

    const nextHist = Array.isArray(officialFuelState.history) ? [...officialFuelState.history] : [];
    const mergePoint = (pt) => {
      if (!pt || !pt.date || !Number.isFinite(Number(pt.petrolPrice))) return;
      const clean = {
        date: pt.date,
        fuelType: pt.fuelType || 'Petrol (MS)',
        petrolPrice: Number(pt.petrolPrice),
        dieselPrice: Number.isFinite(Number(pt.dieselPrice)) ? Number(pt.dieselPrice) : null,
        exDepotPetrol: Number.isFinite(Number(pt.exDepotPetrol)) ? Number(pt.exDepotPetrol) : null,
        priceType: pt.priceType || 'official_retail_pump',
        sourceName: pt.sourceName || 'OGRA Pakistan',
        sourceUrl: pt.sourceUrl || payload.petrol.notificationUrl || payload.petrol.sourceUrl || '',
        fetchedAt: pt.fetchedAt || payload.fetchedAt || new Date().toISOString()
      };
      const idx = nextHist.findIndex(x => x.date === clean.date && x.priceType === clean.priceType);
      if (idx !== -1) nextHist[idx] = { ...nextHist[idx], ...clean };
      else nextHist.push(clean);
    };

    if (Array.isArray(payload.historySeed)) payload.historySeed.forEach(mergePoint);
    mergePoint({
      date: payload.petrol.effectiveDate,
      fuelType: payload.petrol.fuelType || 'Petrol (MS)',
      petrolPrice: payload.petrol.applicablePrice,
      dieselPrice: payload.diesel ? payload.diesel.applicablePrice : null,
      exDepotPetrol: payload.petrol.exDepotPrice,
      priceType: payload.petrol.priceBasis,
      sourceName: payload.petrol.sourceName || 'OGRA Pakistan',
      sourceUrl: payload.petrol.notificationUrl || payload.petrol.sourceUrl,
      fetchedAt: payload.fetchedAt
    });

    nextHist.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    officialFuelState.history = nextHist.slice(-40);
    localStorage.setItem(historyKey, JSON.stringify(officialFuelState.history));
  } catch (e) {
    console.warn('saveOfficialFuelCache warning:', e);
  }
}

function getEffectiveFuelPriceForDate(targetYMD) {
  const todayPst = getPakistanTodayYMDClient();
  const capped = targetYMD && targetYMD <= todayPst ? targetYMD : todayPst;

  if (officialFuelState.history.length > 0) {
    const eligible = officialFuelState.history
      .filter(h => h && h.date && h.date <= capped && Number.isFinite(h.petrolPrice) && h.petrolPrice >= 50)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (eligible.length > 0) {
      return {
        price: eligible[0].petrolPrice,
        effectiveDate: eligible[0].date,
        sourceUrl: eligible[0].sourceUrl,
        priceType: eligible[0].priceType,
        isHistorical: officialFuelState.payload?.petrol?.effectiveDate !== eligible[0].date
      };
    }
  }
  if (officialFuelState.payload && officialFuelState.payload.petrol) {
    const p = officialFuelState.payload.petrol;
    if (!p.effectiveDate || p.effectiveDate <= todayPst) {
      return {
        price: p.applicablePrice,
        effectiveDate: p.effectiveDate,
        sourceUrl: p.notificationUrl || p.sourceUrl,
        priceType: p.priceBasis,
        isHistorical: false
      };
    }
  }
  return null;
}

function onFuelDistrictChanged(district) {
  officialFuelState.district = String(district || '').trim();
  const { districtKey } = getOfficialFuelStorageKeys();
  try { localStorage.setItem(districtKey, officialFuelState.district); } catch { }
  officialFuelState.manualOverride = false;
  if (officialFuelState.latestFirestoreDoc) {
    const projected = convertFirestoreFuelDocToPayload(officialFuelState.latestFirestoreDoc);
    if (projected) applyOfficialFuelPayloadToState(projected, { fromFirestore: true });
  } else if (officialFuelState.payload?.petrol) {
    const dKey = officialFuelState.district.toLowerCase();
    const distInfo = dKey && officialFuelState.payload.districts?.[dKey];
    if (distInfo && Number.isFinite(Number(distInfo.ms))) {
      officialFuelState.payload.petrol.applicablePrice = Number(distInfo.ms);
      officialFuelState.payload.petrol.retailPrice = Number(distInfo.ms);
      officialFuelState.payload.petrol.priceBasisLabel = `Official Retail (${distInfo.depot || officialFuelState.district} Depot)`;
      if (officialFuelState.payload.diesel && Number.isFinite(Number(distInfo.hsd))) {
        officialFuelState.payload.diesel.applicablePrice = Number(distInfo.hsd);
      }
      renderOfficialFuelPriceUI();
      applyOfficialPriceToFuelForm(false);
    }
  }
  refreshOfficialFuelPrice({ force: false, silent: false });
}

async function refreshOfficialFuelPrice({ force = false, targetDate = '', silent = true } = {}) {
  if (!officialFuelState.payload) loadOfficialFuelCache();

  if (!navigator.onLine) {
    officialFuelState.status = officialFuelState.payload ? 'offline' : 'offline';
    renderOfficialFuelPriceUI();
    if (!silent) {
      showToast(
        officialFuelState.payload
          ? `Offline — using cached OGRA price Rs. ${officialFuelState.payload.petrol.applicablePrice}/L`
          : 'Offline — no cached fuel price available. Enter manually.',
        'warning'
      );
    }
    return { ok: false, offline: true, payload: officialFuelState.payload };
  }

  // Respect client cache TTL unless forced refresh, district switch, or historical date lookup
  const { cacheKey } = getOfficialFuelStorageKeys();
  if (!force && !targetDate && officialFuelState.payload) {
    try {
      const saved = JSON.parse(localStorage.getItem(cacheKey) || '{}');
      const age = Date.now() - Number(saved.savedAtMs || 0);
      if (age >= 0 && age < FUEL_PRICE_CACHE_TTL_MS && String(saved.district || '') === String(officialFuelState.district || '')) {
        officialFuelState.status = 'cached';
        renderOfficialFuelPriceUI();
        applyOfficialPriceToFuelForm(false);
        return { ok: true, cached: true, payload: officialFuelState.payload };
      }
    } catch { }
  }

  if (officialFuelState.inFlight && !force) {
    return officialFuelState.inFlight;
  }

  const refreshBtn = document.getElementById('dashFuelRefreshBtn');
  if (refreshBtn) refreshBtn.classList.add('spinning');

  const execFetch = (async () => {
    const base = resolveFuelPriceApiBase();
    const u = new URL(base);
    if (officialFuelState.district) u.searchParams.set('district', officialFuelState.district);
    if (targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)) u.searchParams.set('date', targetDate);
    if (force) u.searchParams.set('refresh', '1');

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(u.toString(), {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        cache: 'no-store',
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      clearTimeout(timer);
      if (!data || data.ok !== true || !data.petrol || !Number.isFinite(Number(data.petrol.applicablePrice))) {
        throw new Error('Malformed official price response');
      }
      const pVal = Number(data.petrol.applicablePrice);
      if (pVal < 50 || pVal > 1200) {
        throw new Error('Price out of verified bounds');
      }

      // Enforce Pakistan Standard Time effective-date check strictly on client too
      const todayPst = getPakistanTodayYMDClient();
      if (data.petrol.effectiveDate && data.petrol.effectiveDate > todayPst) {
        throw new Error(`Notification dated ${data.petrol.effectiveDate} is not yet effective in PKT`);
      }

      if (targetDate) {
        officialFuelState.selectedDatePrice = data;
      } else {
        applyOfficialFuelPayloadToState(data, { fromFirestore: false });
      }

      renderOfficialFuelPriceUI();
      if (typeof renderFuelPriceTrendChart === 'function') renderFuelPriceTrendChart();
      applyOfficialPriceToFuelForm(false);

      if (!silent && !targetDate) {
        showToast(
          data.staleWarning
            ? `Cached Official Petrol Price: Rs. ${pVal.toFixed(2)}/L (${data.petrol.effectiveDate})`
            : `⛽ Official Petrol Price Updated: Rs. ${pVal.toFixed(2)}/L (${data.petrol.effectiveDate})`,
          data.staleWarning ? 'info' : 'success'
        );
      }
      return { ok: true, payload: data };
    } catch (err) {
      clearTimeout(timer);

      // Direct Firestore SDK fallback (works via public-GET rule on app_config/official_fuel_prices)
      if (!targetDate && typeof db !== 'undefined' && db) {
        try {
          const fsSnap = await db.collection('app_config').doc('official_fuel_prices').get();
          if (fsSnap.exists) {
            officialFuelState.latestFirestoreDoc = fsSnap.data() || null;
            const fsPayload = convertFirestoreFuelDocToPayload(officialFuelState.latestFirestoreDoc);
            if (fsPayload) {
              applyOfficialFuelPayloadToState(fsPayload, { fromFirestore: true });
              if (!silent) {
                showToast(`⛽ Loaded Verified Official Petrol Price from Firestore: Rs. ${fsPayload.petrol.applicablePrice.toFixed(2)}/L (${fsPayload.petrol.effectiveDate})`, 'info');
              }
              return { ok: true, fromFirestoreFallback: true, payload: fsPayload };
            }
          }
        } catch (fsErr) {
          console.warn('Direct Firestore fuel snapshot fallback notice:', fsErr?.message);
        }
      }

      const isAbort = err?.name === 'AbortError' || /abort/i.test(String(err?.message || err));
      officialFuelState.error = isAbort
        ? 'Official rate check timed out — showing saved official price'
        : (err?.message || 'Price endpoint unavailable');
      officialFuelState.status = officialFuelState.payload ? 'update_pending' : 'failed';
      renderOfficialFuelPriceUI();
      if (!silent) {
        showToast(
          officialFuelState.payload
            ? `Update pending (${officialFuelState.error}) — keeping cached Rs. ${officialFuelState.payload.petrol.applicablePrice}/L`
            : `Official price unavailable (${officialFuelState.error}). Enter price manually.`,
          'warning'
        );
      }
      return { ok: false, error: officialFuelState.error, payload: officialFuelState.payload };
    } finally {
      clearTimeout(timer);
      officialFuelState.inFlight = null;
      if (refreshBtn) refreshBtn.classList.remove('spinning');
    }
  })();

  officialFuelState.inFlight = execFetch;
  return execFetch;
}

function getFuelStatusMeta() {
  if (officialFuelState.manualOverride) {
    return { label: 'Manual Price', cls: 'status-manual' };
  }
  if (!navigator.onLine || officialFuelState.status === 'offline') {
    return {
      label: officialFuelState.payload ? 'Offline (Cached Price)' : 'Offline',
      cls: 'status-offline'
    };
  }
  if (officialFuelState.status === 'updated') {
    return { label: 'Official Price Updated', cls: 'status-updated' };
  }
  if (officialFuelState.status === 'update_pending') {
    return { label: officialFuelState.payload ? 'Update Pending (Cached Price)' : 'Update Pending', cls: 'status-cached' };
  }
  if (officialFuelState.status === 'cached') {
    return { label: 'Cached Price', cls: 'status-cached' };
  }
  if (officialFuelState.status === 'failed') {
    return { label: officialFuelState.payload ? 'Update Pending (Cached Price)' : 'Update Pending', cls: 'status-failed' };
  }
  return { label: 'Checking OGRA...', cls: 'status-cached' };
}

function renderOfficialFuelPriceUI() {
  const payload = officialFuelState.payload;
  const p = payload?.petrol || null;
  const d = payload?.diesel || null;
  const meta = getFuelStatusMeta();

  const applyBadge = (elId) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.className = `official-fuel-badge ${meta.cls}`;
    el.innerText = meta.label;
  };
  applyBadge('dashFuelStatusBadge');
  applyBadge('fuelFormPriceStatusBadge');

  const dashPrice = document.getElementById('dashPetrolPrice');
  const dashBasis = document.getElementById('dashPetrolBasis');
  const dashDelta = document.getElementById('dashPetrolDelta');
  const dashExDepot = document.getElementById('dashPetrolExDepot');
  const dashDiesel = document.getElementById('dashDieselPrice');
  const dashEff = document.getElementById('dashPetrolEffDate');
  const dashSynced = document.getElementById('dashPetrolSyncedAt');
  const dashLink = document.getElementById('dashPetrolSourceLink');

  if (p) {
    if (dashPrice) dashPrice.innerText = `Rs. ${Number(p.applicablePrice).toFixed(2)} /L`;
    if (dashBasis) dashBasis.innerText = `${p.sourceName || 'OGRA'} • ${p.priceBasisLabel || 'Official Price'}`;
    if (dashExDepot) {
      dashExDepot.innerText = p.exDepotPrice
        ? `Ex-Depot Base: Rs. ${Number(p.exDepotPrice).toFixed(2)}/L`
        : 'Official OGRA Publication';
    }
    if (dashDelta) {
      if (Number.isFinite(Number(p.priceChange)) && Number.isFinite(Number(p.previousPrice))) {
        const ch = Number(p.priceChange);
        dashDelta.style.display = 'inline-flex';
        dashDelta.className = `rate-delta-pill ${ch < 0 ? 'down' : ch > 0 ? 'up' : 'flat'}`;
        dashDelta.innerText = `${ch > 0 ? '+' : ''}${ch.toFixed(2)} vs Rs. ${Number(p.previousPrice).toFixed(2)}`;
      } else {
        dashDelta.style.display = 'none';
      }
    }
    if (dashDiesel) {
      dashDiesel.innerText = d && Number.isFinite(Number(d.applicablePrice))
        ? `Rs. ${Number(d.applicablePrice).toFixed(2)} /L`
        : 'Rs. -- /L';
    }
    if (dashEff) dashEff.innerText = p.effectiveDate || '--';
    if (dashSynced) {
      const ts = payload.fetchedAt ? new Date(payload.fetchedAt) : null;
      const tsStr = ts && !isNaN(ts.getTime())
        ? ts.toLocaleString('en-PK', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
        : (payload.fetchedAt || 'Just now');
      const warnTag = officialFuelState.status === 'offline' || officialFuelState.status === 'failed'
        ? ' • Newer price may be available'
        : '';
      dashSynced.innerText = `Synced: ${tsStr}${warnTag}`;
    }
    if (dashLink) {
      dashLink.href = p.notificationUrl || p.sourceUrl || 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2';
    }
  } else {
    if (dashPrice) dashPrice.innerText = 'Rs. -- /L';
    if (dashExDepot) dashExDepot.innerText = officialFuelState.status === 'failed'
      ? 'Tap Refresh when backend/internet available, or enter rate manually in Add Fuel'
      : 'Waiting for OGRA official sync...';
  }

  // Sync Add Fuel Form Banner
  const formRate = document.getElementById('fuelFormOfficialRateText');
  const formSub = document.getElementById('fuelFormOfficialSubText');
  const applyOfficialBtn = document.getElementById('btnApplyOfficialFuelPrice');
  const dateInputVal = document.getElementById('fuelDate')?.value?.slice(0, 10) || getPakistanTodayYMDClient();
  const dateMatch = getEffectiveFuelPriceForDate(dateInputVal);

  if (formRate) {
    if (dateMatch) {
      formRate.innerText = `Official Petrol: Rs. ${Number(dateMatch.price).toFixed(2)} /L`;
    } else {
      formRate.innerText = officialFuelState.status === 'failed' ? 'Official Rate Unavailable' : 'Official Petrol: Rs. -- /L';
    }
  }
  if (formSub) {
    if (officialFuelState.manualOverride) {
      formSub.innerText = dateMatch
        ? `Manual rate active (Official OGRA is Rs. ${Number(dateMatch.price).toFixed(2)}/L — tap "Use Official" to reset)`
        : 'Manual price entered by user';
    } else if (dateMatch) {
      formSub.innerText = `Effective ${dateMatch.effectiveDate} • ${dateMatch.isHistorical ? 'Historical Date Rate' : (p?.priceBasisLabel || 'OGRA Verified')}`;
    } else {
      formSub.innerText = officialFuelState.error || 'Enter petrol price per litre manually or tap Refresh Price';
    }
  }
  if (applyOfficialBtn) {
    applyOfficialBtn.style.display = (officialFuelState.manualOverride && dateMatch) ? 'inline-flex' : 'none';
  }
}

function applyOfficialPriceToFuelForm(forceOverwrite = false) {
  if (officialFuelState.manualOverride && !forceOverwrite) return;
  const priceInput = document.getElementById('fuelPricePerLitre');
  if (!priceInput) return;
  if (forceOverwrite) officialFuelState.manualOverride = false;

  const dateYMD = document.getElementById('fuelDate')?.value?.slice(0, 10) || getPakistanTodayYMDClient();
  const match = getEffectiveFuelPriceForDate(dateYMD);
  if (match && Number.isFinite(match.price)) {
    // Only auto-fill if empty or we are NOT overwriting a manual user price
    if (forceOverwrite || !officialFuelState.manualOverride) {
      priceInput.value = Number(match.price).toFixed(2);
      const totalVal = parseFloat(document.getElementById('fuelTotalAmount')?.value) || 0;
      const litresInput = document.getElementById('fuelLitres');
      if (totalVal > 0 && litresInput) {
        litresInput.value = (totalVal / match.price).toFixed(2);
      }
    }
  }
  renderOfficialFuelPriceUI();
  updateFuelFormLiveSummary();
}

function onFuelFormDateChanged() {
  const dateYMD = document.getElementById('fuelDate')?.value?.slice(0, 10) || '';
  if (!dateYMD) return;
  if (!officialFuelState.manualOverride) {
    const match = getEffectiveFuelPriceForDate(dateYMD);
    if (match) {
      applyOfficialPriceToFuelForm(true);
    }
    const todayPst = getPakistanTodayYMDClient();
    if (navigator.onLine && dateYMD <= todayPst && (!match || match.effectiveDate !== dateYMD)) {
      refreshOfficialFuelPrice({ force: false, targetDate: dateYMD, silent: true }).then(res => {
        if (res?.ok && res.payload?.petrol && !officialFuelState.manualOverride) {
          const priceInput = document.getElementById('fuelPricePerLitre');
          if (priceInput) {
            priceInput.value = Number(res.payload.petrol.applicablePrice).toFixed(2);
            calculate3WayFuel('price');
          }
        }
      });
    }
  }
  updateFuelFormLiveSummary();
}

function prepareCarFuelFormForOpen() {
  const fuelDateInput = document.getElementById('fuelDate');
  if (fuelDateInput && !fuelDateInput.value) {
    const now = new Date();
    fuelDateInput.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  const vehSel = document.getElementById('fuelVehicleSelect');
  if (vehSel && activeVehicleId) vehSel.value = activeVehicleId;

  const latestOdo = getLatestVehicleOdometer(vehSel?.value || activeVehicleId);
  const odoHint = document.getElementById('fuelOdoHint');
  const odoInput = document.getElementById('fuelOdometer');
  if (odoHint) {
    odoHint.innerText = latestOdo > 0
      ? `Last saved odometer: ${formatOdometerDisplay(latestOdo)} km`
      : 'Required for fuel average calculation';
  }
  if (odoInput && latestOdo > 0) {
    odoInput.placeholder = `Above ${formatOdometerDisplay(latestOdo)} km`;
  }

  const stInput = document.getElementById('fuelStation');
  if (stInput && !stInput.value) {
    const lastWithStation = carFuelRecords.find(r => (!activeVehicleId || r.vehicleId === activeVehicleId) && r.station);
    if (lastWithStation) stInput.placeholder = `Last: ${lastWithStation.station}`;
  }

  applyOfficialPriceToFuelForm(false);
  updateFuelFormLiveSummary();
}

function calculate3WayFuel(changedField) {
  const priceInput = document.getElementById('fuelPricePerLitre');
  const litresInput = document.getElementById('fuelLitres');
  const totalInput = document.getElementById('fuelTotalAmount');

  const price = parseFloat(priceInput?.value) || 0;
  const litres = parseFloat(litresInput?.value) || 0;
  const total = parseFloat(totalInput?.value) || 0;

  if (changedField === 'price') {
    const offMatch = getEffectiveFuelPriceForDate(document.getElementById('fuelDate')?.value?.slice(0, 10));
    if (price > 0 && offMatch && Math.abs(price - Number(offMatch.price)) > 0.02) {
      officialFuelState.manualOverride = true;
    } else if (!price) {
      officialFuelState.manualOverride = false;
    }
    if (price > 0 && total > 0) {
      litresInput.value = (total / price).toFixed(2);
    } else if (price > 0 && litres > 0) {
      totalInput.value = (price * litres).toFixed(2);
    }
    renderOfficialFuelPriceUI();
  } else if (changedField === 'total') {
    if (total > 0 && price > 0) {
      litresInput.value = (total / price).toFixed(2);
    } else if (total > 0 && litres > 0) {
      priceInput.value = (total / litres).toFixed(2);
    }
  } else if (changedField === 'litres') {
    if (litres > 0 && price > 0) {
      totalInput.value = (price * litres).toFixed(2);
    } else if (litres > 0 && total > 0) {
      priceInput.value = (total / litres).toFixed(2);
    }
  }
  updateFuelFormLiveSummary();
}

function updateFuelFormLiveSummary() {
  const el = id => document.getElementById(id);
  if (!el('addFuelEstimateSummary')) return;

  const vid = el('fuelVehicleSelect')?.value || activeVehicleId;
  const prevOdo = getLatestVehicleOdometer(vid);
  const currOdo = parseOdometerInputValue(el('fuelOdometer')?.value);
  const litres = parseFloat(el('fuelLitres')?.value) || 0;
  const total = parseFloat(el('fuelTotalAmount')?.value) || 0;

  const eff = calculateWeightedFuelAverage(vid);
  const tripDist = (!isNaN(currOdo) && currOdo > prevOdo && prevOdo > 0)
    ? Math.round((currOdo - prevOdo) * 10) / 10
    : 0;

  if (el('fuelSummaryPrevOdo')) el('fuelSummaryPrevOdo').innerText = prevOdo > 0 ? `${formatOdometerDisplay(prevOdo)} km` : '-- km';
  if (el('fuelSummaryCurrOdo')) el('fuelSummaryCurrOdo').innerText = (!isNaN(currOdo) && currOdo > 0) ? `${formatOdometerDisplay(currOdo)} km` : '-- km';
  if (el('fuelSummaryDist')) el('fuelSummaryDist').innerText = tripDist > 0 ? `+${formatOdometerDisplay(tripDist)} km` : '-- km';
  if (el('fuelSummaryLitres')) el('fuelSummaryLitres').innerText = litres > 0 ? `${litres.toFixed(2)} L` : '-- L';

  const latestAvgNum = eff.latestAvgKmPerL ? Number(eff.latestAvgKmPerL) : null;
  if (el('fuelSummaryLatestAvg')) el('fuelSummaryLatestAvg').innerText = latestAvgNum ? `${eff.latestAvgKmPerL} km/L` : 'Needs 2 full refills';
  if (el('fuelSummaryWeightedAvg')) el('fuelSummaryWeightedAvg').innerText = eff.hasData ? `${eff.avgKmPerL} km/L` : '-- km/L';
  if (el('fuelSummaryL100')) el('fuelSummaryL100').innerText = eff.hasData ? `${eff.lPer100km} L/100km` : '-- L/100km';

  const costPerKmStr = (tripDist > 0 && total > 0)
    ? `Rs. ${(total / tripDist).toFixed(1)} /km`
    : (eff.hasData && eff.costPerKm ? `Rs. ${eff.costPerKm} /km` : 'Rs. -- /km');
  if (el('fuelSummaryCostPerKm')) el('fuelSummaryCostPerKm').innerText = costPerKmStr;

  const estRangeEl = el('fuelSummaryEstRange');
  if (estRangeEl) {
    if (litres > 0 && latestAvgNum && latestAvgNum > 0) {
      const estKm = Math.round(litres * latestAvgNum);
      estRangeEl.innerText = `~${estKm.toLocaleString()} km (Est.)`;
    } else if (litres > 0) {
      estRangeEl.innerText = 'Needs prior verified avg';
    } else {
      estRangeEl.innerText = '-- km';
    }
  }
}

async function saveCarFuelEntry() {
  if (!currentUser) return;

  const dateVal = document.getElementById('fuelDate').value;
  const vehicleId = document.getElementById('fuelVehicleSelect').value;
  const price = parseFloat(document.getElementById('fuelPricePerLitre').value) || 0;
  const litres = parseFloat(document.getElementById('fuelLitres').value) || 0;
  const total = parseFloat(document.getElementById('fuelTotalAmount').value) || 0;
  const rawOdo = parseOdometerInputValue(document.getElementById('fuelOdometer').value);
  const odometer = !isNaN(rawOdo) && rawOdo > 0 ? Math.round(rawOdo * 10) / 10 : 0;
  const isFullTank = document.getElementById('fuelIsFullTank').checked;
  const station = document.getElementById('fuelStation').value.trim();
  const notes = document.getElementById('fuelNotes').value.trim();

  if (!vehicleId) {
    showToast("Please configure or select a vehicle first", "error");
    return;
  }
  if (litres <= 0 || total <= 0) {
    showToast("Please enter valid fuel litres and total amount", "error");
    return;
  }
  if (odometer <= 0) {
    showToast("Please enter current odometer reading for fuel average tracking", "error");
    return;
  }

  const entryYMD = (dateVal || '').slice(0, 10) || getPakistanTodayYMDClient();
  const offSnap = getEffectiveFuelPriceForDate(entryYMD);
  const finalPrice = price > 0 ? Math.round(price * 100) / 100 : Math.round((total / litres) * 100) / 100;

  const newFuelRecord = {
    id: generateStableCarId('fuel'),
    userId: currentUser.uid,
    vehicleId,
    date: dateVal ? new Date(dateVal).toISOString() : new Date().toISOString(),
    pricePerLitre: finalPrice,
    officialRefPrice: offSnap ? Number(offSnap.price) : null,
    officialEffectiveDate: offSnap ? offSnap.effectiveDate : null,
    officialSourceUrl: offSnap ? offSnap.sourceUrl : null,
    priceOverridden: Boolean(officialFuelState.manualOverride),
    litres: parseFloat(litres.toFixed(2)),
    totalAmount: parseFloat(total.toFixed(2)),
    odometer,
    isFullTank,
    station,
    notes,
    _syncStatus: 'pending',
    _syncError: '',
    updatedAtMs: Date.now(),
    createdAt: new Date().toISOString()
  };

  // Immediate Local Cache update
  carFuelRecords.unshift(newFuelRecord);
  saveLocalCarData('fuel', carFuelRecords);
  renderCarFuelHistory();
  calculateCarMetrics();
  resetCarFuelForm();

  const syncRes = await syncSingleRecordToCloud('fuel', 'car_fuel', newFuelRecord);
  if (syncRes.ok) {
    showToast("⛽ Petrol refill saved & synced to cloud!", "success");
  } else if (syncRes.offline) {
    showToast("⛽ Petrol refill saved locally (Offline — Sync Pending)", "warning");
  } else {
    showToast(`⛽ Saved locally — Cloud sync failed (${syncRes.reason})`, "warning");
  }
}

function resetCarFuelForm() {
  document.getElementById('carFuelForm')?.reset();
  officialFuelState.manualOverride = false;
  const fuelDateInput = document.getElementById('fuelDate');
  if (fuelDateInput) {
    const now = new Date();
    fuelDateInput.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  const fullTankCheck = document.getElementById('fuelIsFullTank');
  if (fullTankCheck) fullTankCheck.checked = true;
  if (activeVehicleId) {
    const sel = document.getElementById('fuelVehicleSelect');
    if (sel) sel.value = activeVehicleId;
  }
  applyOfficialPriceToFuelForm(true);
}

async function deleteCarFuelEntry(fuelId) {
  if (!confirm("Are you sure you want to delete this fuel record?")) return;

  carFuelRecords = carFuelRecords.filter(r => r.id !== fuelId);
  enqueueCarDeleteTombstone('car_fuel', fuelId);
  saveLocalCarData('fuel', carFuelRecords);
  renderCarFuelHistory();
  calculateCarMetrics();

  if (!currentUser || !navigator.onLine) {
    showToast("Fuel entry deleted locally (Offline — delete queued)", "info");
    return;
  }

  try {
    await withCloudTimeout(
      db.collection('users').doc(currentUser.uid).collection('car_fuel').doc(fuelId).delete()
    );
    dequeueCarDeleteTombstone('car_fuel', fuelId);
    renderCarSyncStatusUI();
    showToast("Fuel entry deleted & synced", "info");
  } catch (e) {
    carLastSyncError = e?.message || 'Delete failed';
    renderCarSyncStatusUI();
    showToast(`Deleted locally — cloud delete pending (${carLastSyncError})`, "warning");
  }
}

function filterFuelHistory() {
  renderCarFuelHistory();
}

function renderCarFuelHistory() {
  const tbody = document.getElementById('fuelHistoryBody');
  const countBadge = document.getElementById('fuelHistoryCount');
  const emptyState = document.getElementById('fuelEmptyState');
  const query = (document.getElementById('fuelSearchInput')?.value || '').toLowerCase().trim();

  if (!tbody) return;

  // Filter records by active vehicle
  let list = carFuelRecords.filter(r => !activeVehicleId || r.vehicleId === activeVehicleId);

  // Apply search query
  if (query) {
    list = list.filter(r =>
      (r.station && r.station.toLowerCase().includes(query)) ||
      (r.notes && r.notes.toLowerCase().includes(query))
    );
  }

  if (countBadge) countBadge.innerText = `${list.length} Refills`;

  if (list.length === 0) {
    tbody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }
  if (emptyState) emptyState.style.display = 'none';

  // Sort ascending temporarily to calculate per-interval full-tank-to-full-tank efficiency cleanly
  const sortedAsc = [...list].sort((a, b) => (a.odometer || 0) - (b.odometer || 0));
  const intervalMap = {};
  let tblLastFullOdo = null;
  let tblAccLitres = 0;

  for (let i = 0; i < sortedAsc.length; i++) {
    const curr = sortedAsc[i];
    const prevOdo = i > 0 ? (Number(sortedAsc[i - 1].odometer) || 0) : 0;
    const stepDist = i > 0 ? Math.round(((Number(curr.odometer) || 0) - prevOdo) * 10) / 10 : 0;

    if (curr.isFullTank) {
      tblAccLitres += (Number(curr.litres) || 0);
      if (tblLastFullOdo !== null) {
        const fullDist = Math.round(((Number(curr.odometer) || 0) - tblLastFullOdo) * 10) / 10;
        if (fullDist > 0 && tblAccLitres > 0) {
          const eff = (fullDist / tblAccLitres).toFixed(1);
          intervalMap[curr.id] = `+${fullDist} km • <strong style="color: #34D399;">${eff} km/L</strong>`;
        }
      } else if (stepDist > 0) {
        intervalMap[curr.id] = `+${stepDist} km (Base Full)`;
      }
      tblLastFullOdo = Number(curr.odometer) || 0;
      tblAccLitres = 0;
    } else {
      if (tblLastFullOdo !== null) {
        tblAccLitres += (Number(curr.litres) || 0);
      }
      if (stepDist > 0) {
        intervalMap[curr.id] = `+${stepDist} km (Partial)`;
      }
    }
  }

  // Render rows descending with data-label for mobile card responsiveness
  tbody.innerHTML = list.map(item => {
    const d = new Date(item.date);
    const dateStr = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const tankBadge = item.isFullTank
      ? '<span class="table-badge badge-full-tank"><i class="fa-solid fa-circle-check"></i> Full Tank</span>'
      : '<span class="table-badge badge-partial-tank"><i class="fa-solid fa-circle-half-stroke"></i> Partial</span>';
    const intervalStr = intervalMap[item.id] || '---';

    return `
      <tr>
        <td data-label="Date"><strong>${dateStr}</strong>${renderRecordSyncChip(item._syncStatus, item._syncError)}<br><span style="font-size: 0.72rem; color: #94a3b8;">${timeStr}</span></td>
        <td data-label="Quantity"><strong>${item.litres} L</strong></td>
        <td data-label="Price / L">Rs. ${item.pricePerLitre || (item.totalAmount / item.litres).toFixed(1)}</td>
        <td data-label="Total Cost"><strong style="color: #F59E0B;">Rs. ${Number(item.totalAmount).toLocaleString()}</strong></td>
        <td data-label="Odometer"><span style="font-family: monospace; font-size: 0.88rem;">${Number(item.odometer || 0).toLocaleString()} km</span></td>
        <td data-label="Mileage">${intervalStr}</td>
        <td data-label="Tank">${tankBadge}</td>
        <td data-label="Action">
          <button type="button" class="btn-input-scan" style="color: #F87171; border-color: rgba(239, 68, 68, 0.4); padding: 4px 8px;" onclick="deleteCarFuelEntry('${item.id}')" title="Delete Refill">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

// --------------------------------------------------------------------------
// 9. Weighted Full-Tank-to-Full-Tank Fuel Average Engine
// --------------------------------------------------------------------------
function calculateWeightedFuelAverage(vehicleId) {
  const records = carFuelRecords
    .filter(r => !vehicleId || r.vehicleId === vehicleId)
    .sort((a, b) => (a.odometer || 0) - (b.odometer || 0));

  let totalIntervalKm = 0;
  let totalIntervalLitres = 0;
  let totalIntervalCost = 0;
  let bestAvg = 0;
  let worstAvg = 999;
  let latestIntervalEff = 0;
  let intervalsCount = 0;

  let currentIntervalLitres = 0;
  let currentIntervalCost = 0;
  let lastFullOdometer = null;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.isFullTank) {
      if (lastFullOdometer !== null) {
        const intervalDistance = Math.round(((Number(r.odometer) || 0) - lastFullOdometer) * 10) / 10;
        currentIntervalLitres += (Number(r.litres) || 0);
        currentIntervalCost += (Number(r.totalAmount) || 0);

        if (intervalDistance > 0 && currentIntervalLitres > 0) {
          totalIntervalKm += intervalDistance;
          totalIntervalLitres += currentIntervalLitres;
          totalIntervalCost += currentIntervalCost;

          const intervalEff = intervalDistance / currentIntervalLitres;
          latestIntervalEff = intervalEff;
          if (intervalEff > bestAvg) bestAvg = intervalEff;
          if (intervalEff < worstAvg) worstAvg = intervalEff;
          intervalsCount++;
        }
      }
      lastFullOdometer = Number(r.odometer) || 0;
      currentIntervalLitres = 0;
      currentIntervalCost = 0;
    } else {
      if (lastFullOdometer !== null) {
        currentIntervalLitres += (Number(r.litres) || 0);
        currentIntervalCost += (Number(r.totalAmount) || 0);
      }
    }
  }

  if (intervalsCount === 0 || totalIntervalLitres === 0) {
    return {
      hasData: false,
      avgKmPerL: null,
      latestAvgKmPerL: null,
      lPer100km: null,
      costPerKm: null,
      bestAvg: null,
      worstAvg: null
    };
  }

  const avgKmPerL = totalIntervalKm / totalIntervalLitres;
  const lPer100km = (100 / avgKmPerL);
  const costPerKm = (totalIntervalCost / totalIntervalKm);

  return {
    hasData: true,
    avgKmPerL: avgKmPerL.toFixed(1),
    latestAvgKmPerL: latestIntervalEff > 0 ? latestIntervalEff.toFixed(1) : avgKmPerL.toFixed(1),
    lPer100km: lPer100km.toFixed(1),
    costPerKm: costPerKm.toFixed(1),
    bestAvg: bestAvg > 0 ? bestAvg.toFixed(1) : '--',
    worstAvg: worstAvg < 999 ? worstAvg.toFixed(1) : '--'
  };
}

// --------------------------------------------------------------------------
// 10. Camera-Based Odometer Scanner with Real OCR
// --------------------------------------------------------------------------
function openOdometerScanner(targetInputId = 'fuelOdometer') {
  const modal = document.getElementById('odometerScannerModal');
  const targetHidden = document.getElementById('ocrTargetInputId');
  if (targetHidden) targetHidden.value = targetInputId;

  retryOdometerScan();
  if (modal) modal.style.display = 'flex';
}

function closeOdometerScanner() {
  const modal = document.getElementById('odometerScannerModal');
  if (modal) modal.style.display = 'none';
}

const ocrScanState = {
  srcCanvas: null,
  imageDataUrl: null,
  mlKitFullParsed: null,
  activeBox: { x: 0.25, y: 0.35, w: 0.45, h: 0.16 },
  zoom: 1,
  cropEditing: false
};

function renderManualOcrCropRect() {
  const rectEl = document.getElementById('ocrManualCropRect');
  if (!rectEl) return;
  if (!ocrScanState.cropEditing) {
    rectEl.style.display = 'none';
    return;
  }
  const b = ocrScanState.activeBox;
  rectEl.style.display = 'block';
  rectEl.style.left = `${(b.x * 100).toFixed(2)}%`;
  rectEl.style.top = `${(b.y * 100).toFixed(2)}%`;
  rectEl.style.width = `${(b.w * 100).toFixed(2)}%`;
  rectEl.style.height = `${(b.h * 100).toFixed(2)}%`;
}

function setOcrPreviewZoom(val) {
  const z = Math.max(1, Math.min(3.5, Number(val) || 1));
  ocrScanState.zoom = z;
  const stage = document.getElementById('ocrZoomStage');
  const label = document.getElementById('ocrZoomLabel');
  const range = document.getElementById('ocrZoomRange');
  if (stage) stage.style.transform = `scale(${z})`;
  if (label) label.innerText = `${z.toFixed(1)}x`;
  if (range && Math.abs(Number(range.value) - z) > 0.05) range.value = String(z);
}

function toggleManualOcrCropEdit() {
  ocrScanState.cropEditing = !ocrScanState.cropEditing;
  const btn = document.getElementById('ocrToggleCropBtn');
  const nudge = document.getElementById('ocrCropNudgeGroup');
  if (btn) btn.classList.toggle('active', ocrScanState.cropEditing);
  if (nudge) nudge.style.display = ocrScanState.cropEditing ? 'flex' : 'none';
  renderManualOcrCropRect();
  initOcrManualCropDragHandlers();
}

function nudgeManualOcrCrop(dx, dy, dw, dh) {
  const b = { ...ocrScanState.activeBox };
  b.w = Math.max(0.08, Math.min(0.95, b.w + (dw || 0)));
  b.h = Math.max(0.05, Math.min(0.75, b.h + (dh || 0)));
  b.x = Math.max(0.0, Math.min(1 - b.w, b.x + (dx || 0)));
  b.y = Math.max(0.0, Math.min(1 - b.h, b.y + (dy || 0)));
  ocrScanState.activeBox = b;
  if (!ocrScanState.cropEditing) {
    ocrScanState.cropEditing = true;
    const nudge = document.getElementById('ocrCropNudgeGroup');
    const btn = document.getElementById('ocrToggleCropBtn');
    if (nudge) nudge.style.display = 'flex';
    if (btn) btn.classList.add('active');
  }
  renderManualOcrCropRect();
}

function initOcrManualCropDragHandlers() {
  const rectEl = document.getElementById('ocrManualCropRect');
  const stageEl = document.getElementById('ocrZoomStage');
  if (!rectEl || !stageEl || rectEl.dataset.dragBound === '1') return;
  rectEl.dataset.dragBound = '1';

  let mode = null;
  let startX = 0;
  let startY = 0;
  let startBox = null;

  const onDown = (e) => {
    const pt = e.touches ? e.touches[0] : e;
    if (!pt) return;
    const handle = e.target?.dataset?.handle || '';
    mode = handle === 'nw' ? 'nw' : handle === 'se' ? 'se' : 'move';
    startX = pt.clientX;
    startY = pt.clientY;
    startBox = { ...ocrScanState.activeBox };
    e.preventDefault();
    e.stopPropagation();
  };

  const onMove = (e) => {
    if (!mode || !startBox) return;
    const pt = e.touches ? e.touches[0] : e;
    const sr = stageEl.getBoundingClientRect();
    if (!pt || !sr.width || !sr.height) return;
    const dx = (pt.clientX - startX) / sr.width;
    const dy = (pt.clientY - startY) / sr.height;

    const nb = { ...startBox };
    if (mode === 'move') {
      nb.x = Math.max(0, Math.min(1 - nb.w, startBox.x + dx));
      nb.y = Math.max(0, Math.min(1 - nb.h, startBox.y + dy));
    } else if (mode === 'se') {
      nb.w = Math.max(0.08, Math.min(1 - nb.x, startBox.w + dx));
      nb.h = Math.max(0.05, Math.min(1 - nb.y, startBox.h + dy));
    } else if (mode === 'nw') {
      const maxX = startBox.x + startBox.w - 0.08;
      const maxY = startBox.y + startBox.h - 0.05;
      nb.x = Math.max(0, Math.min(maxX, startBox.x + dx));
      nb.y = Math.max(0, Math.min(maxY, startBox.y + dy));
      nb.w = startBox.x + startBox.w - nb.x;
      nb.h = startBox.y + startBox.h - nb.y;
    }
    ocrScanState.activeBox = nb;
    renderManualOcrCropRect();
    e.preventDefault();
  };

  const onUp = () => {
    mode = null;
    startBox = null;
  };

  rectEl.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  rectEl.addEventListener('touchstart', onDown, { passive: false });
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onUp);
}

async function rescanManualOcrCrop() {
  if (!ocrScanState.srcCanvas && ocrScanState.imageDataUrl) {
    const analysis = await analyzeAndPreprocessOdometerImage(ocrScanState.imageDataUrl);
    ocrScanState.srcCanvas = analysis.srcCanvas;
  }
  if (!ocrScanState.srcCanvas) {
    showToast("Capture or choose a photo first before re-scanning.", "warning");
    return;
  }
  const worker = await getOcrDigitWorker();
  if (!worker) {
    showToast("OCR engine unavailable.", "warning");
    return;
  }
  const statusBar = document.getElementById('ocrStatusBar');
  const statusText = document.getElementById('ocrStatusText');
  const scanLine = document.getElementById('ocrScanLine');
  if (statusBar) statusBar.style.display = 'flex';
  if (scanLine) scanLine.style.display = 'block';
  if (statusText) statusText.innerText = "Scanning selected crop window...";

  try {
    const W = ocrScanState.srcCanvas.width;
    const H = ocrScanState.srcCanvas.height;
    const b = ocrScanState.activeBox;
    const box = {
      x: Math.max(0, Math.round(b.x * W)),
      y: Math.max(0, Math.round(b.y * H)),
      w: Math.max(24, Math.round(b.w * W)),
      h: Math.max(18, Math.round(b.h * H))
    };
    const sr = await recognizeDigitCropDualEngine(worker, ocrScanState.srcCanvas, box, true);
    const sel = buildOdometerCandidates(sr, ocrScanState.mlKitFullParsed);
    if (statusBar) statusBar.style.display = 'none';
    if (scanLine) scanLine.style.display = 'none';

    if (sel) {
      setOcrConfirmHeader(
        sel.uncertainFraction ? 'fa-solid fa-circle-check text-emerald' : 'fa-solid fa-circle-check text-emerald',
        sel.uncertainFraction
          ? `Manual Crop (${Math.round(sel.confidence)}% match — verify tenths)`
          : `Manual Crop Match (${Math.round(sel.confidence)}%)`
      );
      renderOcrCandidatesAndPreview(
        sel,
        sel.rawLabel,
        sr.cropPreviewUrl,
        sel.uncertainFraction ? 'Verify the tenths digit in the zoomed crop preview below.' : null,
        sr.fracPreviewUrl || null
      );
      showToast(`Crop scanned: ${formatOdometerDisplay(sel.primaryValue)} km`, "success");
    } else {
      setOcrConfirmHeader('fa-solid fa-triangle-exclamation text-amber', 'Digits Not Clear in Crop');
      renderOcrCandidatesAndPreview(
        null,
        sr.unsplitRaw || '',
        sr.cropPreviewUrl,
        "Adjust the crop box closer around the odometer numbers and tap Re-Scan Crop, or type manually.",
        sr.fracPreviewUrl || null
      );
      showToast("No digits found in crop — adjust box or enter manually.", "warning");
    }
  } catch (e) {
    if (statusBar) statusBar.style.display = 'none';
    if (scanLine) scanLine.style.display = 'none';
    showToast("Crop scan failed: " + (e?.message || 'error'), "warning");
  }
}

function resetOdometerOcrUI(clearImage = true) {
  const placeholder = document.getElementById('ocrPlaceholder');
  const previewContainer = document.getElementById('ocrPreviewContainer');
  const statusBar = document.getElementById('ocrStatusBar');
  const scanLine = document.getElementById('ocrScanLine');
  const confirmBox = document.getElementById('ocrConfirmationBox');
  const qualityWarning = document.getElementById('ocrQualityWarning');
  const lowerWarning = document.getElementById('ocrWarningLowerReading');
  const cropWrap = document.getElementById('ocrCropPreviewWrap');
  const cropImg = document.getElementById('ocrCropPreviewImg');
  const fracWrap = document.getElementById('ocrFracThumbWrap');
  const fracImg = document.getElementById('ocrFracPreviewImg');
  const rawBadge = document.getElementById('ocrRawDigitsBadge');
  const candidatesBar = document.getElementById('ocrCandidatesBar');
  const previewImg = document.getElementById('ocrPreviewImg');
  const camInput = document.getElementById('odometerCameraInput');
  const galInput = document.getElementById('odometerGalleryInput');
  const confirmedInput = document.getElementById('ocrConfirmedValue');
  const prevReadEl = document.getElementById('ocrPrevReadingVal');
  const deltaEl = document.getElementById('ocrDistanceDeltaVal');
  const nudgeGroup = document.getElementById('ocrCropNudgeGroup');
  const toggleBtn = document.getElementById('ocrToggleCropBtn');

  if (statusBar) statusBar.style.display = 'none';
  if (scanLine) scanLine.style.display = 'none';
  if (confirmBox) confirmBox.style.display = 'none';
  if (qualityWarning) qualityWarning.style.display = 'none';
  if (lowerWarning) lowerWarning.style.display = 'none';
  if (cropWrap) cropWrap.style.display = 'none';
  if (cropImg) cropImg.src = '';
  if (fracWrap) fracWrap.style.display = 'none';
  if (fracImg) fracImg.src = '';
  if (rawBadge) rawBadge.innerText = '';
  if (prevReadEl) prevReadEl.innerText = '-- km';
  if (deltaEl) deltaEl.innerText = '--';
  if (candidatesBar) {
    candidatesBar.style.display = 'none';
    candidatesBar.innerHTML = '';
  }

  ocrScanState.cropEditing = false;
  if (nudgeGroup) nudgeGroup.style.display = 'none';
  if (toggleBtn) toggleBtn.classList.remove('active');
  renderManualOcrCropRect();
  setOcrPreviewZoom(1);

  if (clearImage) {
    ocrScanState.srcCanvas = null;
    ocrScanState.imageDataUrl = null;
    ocrScanState.mlKitFullParsed = null;
    if (placeholder) placeholder.style.display = 'block';
    if (previewContainer) previewContainer.style.display = 'none';
    if (previewImg) previewImg.src = '';
    if (camInput) camInput.value = '';
    if (galInput) galInput.value = '';
    if (confirmedInput) confirmedInput.value = '';
  }
}

function retryOdometerScan() {
  resetOdometerOcrUI(true);
}

window.handleNativeOdometerPhoto = function (dataUrl) {
  if (!dataUrl) return;
  const placeholder = document.getElementById('ocrPlaceholder');
  const previewContainer = document.getElementById('ocrPreviewContainer');
  const previewImg = document.getElementById('ocrPreviewImg');

  if (placeholder) placeholder.style.display = 'none';
  if (previewContainer) previewContainer.style.display = 'block';
  if (previewImg) previewImg.src = dataUrl;

  runOdometerOCR(dataUrl);
};

window.onNativeCameraCancelled = function () {
  const statusBar = document.getElementById('ocrStatusBar');
  const scanLine = document.getElementById('ocrScanLine');
  if (statusBar) statusBar.style.display = 'none';
  if (scanLine) scanLine.style.display = 'none';
  showToast("Camera capture cancelled. You can retry, pick from gallery, or type manually.", "info");
};

function setOcrConfirmHeader(iconClass, titleText) {
  const confirmHeader = document.getElementById('ocrConfirmHeader');
  if (!confirmHeader) return;
  confirmHeader.innerHTML = `<i class="${iconClass}"></i> <strong id="ocrConfirmTitle"></strong>`;
  const titleEl = document.getElementById('ocrConfirmTitle');
  if (titleEl) titleEl.innerText = titleText || 'Detected Odometer Reading';
}

window.onNativeCameraError = function (code, message) {
  resetOdometerOcrUI(false);
  const confirmBox = document.getElementById('ocrConfirmationBox');
  const qualityWarning = document.getElementById('ocrQualityWarning');
  const qualityText = document.getElementById('ocrQualityWarningText');
  const confirmedInput = document.getElementById('ocrConfirmedValue');

  setOcrConfirmHeader('fa-solid fa-triangle-exclamation text-amber', 'Camera Unavailable');
  showToast(message || "Camera unavailable. Use Choose Photo or type reading manually.", "warning");
  if (confirmBox) confirmBox.style.display = 'block';
  if (qualityWarning) qualityWarning.style.display = 'flex';
  if (qualityText) qualityText.innerText = message || "Camera unavailable. Enter reading manually or choose from gallery.";
  if (confirmedInput) confirmedInput.focus();
};

function triggerOdometerCamera() {
  if (window.AndroidCamera && typeof window.AndroidCamera.openCamera === 'function') {
    window.AndroidCamera.openCamera();
  } else {
    const input = document.getElementById('odometerCameraInput');
    if (input) input.click();
  }
}

function triggerOdometerGallery() {
  if (window.AndroidCamera && typeof window.AndroidCamera.openGallery === 'function') {
    window.AndroidCamera.openGallery();
  } else {
    const input = document.getElementById('odometerGalleryInput');
    if (input) input.click();
  }
}

function handleOdometerImageSelected(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];

  const reader = new FileReader();
  reader.onload = function (e) {
    const dataUrl = e.target.result;
    const placeholder = document.getElementById('ocrPlaceholder');
    const previewContainer = document.getElementById('ocrPreviewContainer');
    const previewImg = document.getElementById('ocrPreviewImg');

    if (placeholder) placeholder.style.display = 'none';
    if (previewContainer) previewContainer.style.display = 'block';
    if (previewImg) previewImg.src = dataUrl;

    runOdometerOCR(dataUrl);
  };
  reader.onerror = function () {
    showToast("Failed to read selected image file.", "error");
  };
  reader.readAsDataURL(file);
}

const SPEEDOMETER_DIAL_TICKS = new Set([
  0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100,
  120, 140, 160, 180, 200, 220, 240, 260, 280, 300
]);

let sharedOcrDigitWorkerPromise = null;
const pendingNativeMLKitRequests = new Map();

window.onNativeMLKitResult = function (payload) {
  if (!payload || !payload.requestId) return;
  const pending = pendingNativeMLKitRequests.get(payload.requestId);
  if (pending) {
    pendingNativeMLKitRequests.delete(payload.requestId);
    pending(payload);
  }
};

function runNativeMLKitOCR(dataUrl, timeoutMs = 4500) {
  return new Promise((resolve) => {
    if (!window.AndroidCamera || typeof window.AndroidCamera.recognizeWithMLKit !== 'function') {
      resolve({ ok: false, available: false, reason: 'ML Kit bridge unavailable' });
      return;
    }
    const requestId = `mlk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const timer = setTimeout(() => {
      pendingNativeMLKitRequests.delete(requestId);
      resolve({ ok: false, available: true, error: 'ML Kit timeout' });
    }, timeoutMs);

    pendingNativeMLKitRequests.set(requestId, (payload) => {
      clearTimeout(timer);
      resolve({ available: true, ...payload });
    });

    try {
      window.AndroidCamera.recognizeWithMLKit(dataUrl, requestId);
    } catch (err) {
      clearTimeout(timer);
      pendingNativeMLKitRequests.delete(requestId);
      resolve({ ok: false, available: true, error: err?.message || 'ML Kit call error' });
    }
  });
}

async function getOcrDigitWorker() {
  if (typeof Tesseract === 'undefined') return null;
  if (!sharedOcrDigitWorkerPromise) {
    sharedOcrDigitWorkerPromise = (async () => {
      const worker = await Tesseract.createWorker('eng');
      return worker;
    })().catch((err) => {
      sharedOcrDigitWorkerPromise = null;
      throw err;
    });
  }
  return sharedOcrDigitWorkerPromise;
}

function parseOdometerInputValue(rawVal) {
  if (rawVal === null || rawVal === undefined) return NaN;
  const normalized = String(rawVal).replace(/,/g, '').trim();
  const num = parseFloat(normalized);
  if (!isFinite(num) || num <= 0) return NaN;
  return Math.round(num * 10) / 10;
}

function formatOdometerDisplay(val) {
  const num = Number(val);
  if (!isFinite(num)) return '';
  return num.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}

function isSpeedometerDialToken(rawToken, fromIsolatedStrip = false) {
  const clean = String(rawToken || '').trim();
  if (!clean) return true;
  if (clean.includes('.')) return false;
  // Preserve leading-zero odometer strings (e.g. "0120", "0040", "01528")
  if (clean.length >= 4) return false;
  const num = parseInt(clean, 10);
  if (isNaN(num) || num <= 0) return true;
  if (SPEEDOMETER_DIAL_TICKS.has(num)) return true;
  return !fromIsolatedStrip;
}

function normalizeOdometerRawText(rawText) {
  if (!rawText) return '';
  return String(rawText)
    .replace(/(\d)[, \t](\d{3})\b/g, '$1$2')
    .replace(/[OQoD](?=\d)|(?<=\d)[OQoD]/g, '0')
    .replace(/[Il|](?=\d)|(?<=\d)[Il|]/g, '1')
    .replace(/[S](?=\d{2,})|(?<=\d{2,})[S]/g, '5')
    .replace(/[B](?=\d{2,})|(?<=\d{2,})[B]/g, '8');
}

function extractOdometerReadingFromText(rawText, fromIsolatedStrip = false) {
  const detailed = extractDetailedOdometerFromText(rawText, fromIsolatedStrip);
  return detailed ? detailed.numericValue : null;
}

function extractDetailedOdometerFromText(rawText, fromIsolatedStrip = false) {
  if (!rawText) return null;
  const normalized = normalizeOdometerRawText(rawText);
  const tokens = normalized.match(/\b0*\d{3,7}(?:\.\d)?\b/g) || [];
  const valid = [];

  for (const tok of tokens) {
    if (isSpeedometerDialToken(tok, fromIsolatedStrip)) continue;
    const isDecimal = /^\d{3,6}\.\d$/.test(tok);
    const digitsOnly = tok.replace(/\D/g, '');
    const numericValue = isDecimal ? parseFloat(tok) : parseInt(digitsOnly, 10);
    if (!numericValue || isNaN(numericValue) || numericValue <= 0) continue;
    const isLikelyYear = !isDecimal && digitsOnly.length === 4 && !tok.startsWith('0') && numericValue >= 2018 && numericValue <= 2035;
    valid.push({
      raw: tok,
      digitsOnly,
      isDecimal,
      hasLeadingZero: /^0+\d+/.test(digitsOnly),
      numericValue: Math.round(numericValue * 10) / 10,
      isLikelyYear
    });
  }

  if (valid.length === 0) return null;
  const nonYears = valid.filter(v => !v.isLikelyYear);
  const pool = nonYears.length > 0 ? nonYears : valid;
  pool.sort((a, b) => {
    const score = (x) => (x.isDecimal ? 30 : 0) + (x.digitsOnly.length >= 5 && x.digitsOnly.length <= 6 ? 20 : x.digitsOnly.length * 2) + (x.hasLeadingZero ? 5 : 0);
    return score(b) - score(a);
  });
  return pool[0];
}

/**
 * Analyze image clarity and prepare a crisp full-resolution canvas (maxDim 1200)
 * plus enhanced full-frame image for telemetry & fallback OCR.
 */
function analyzeAndPreprocessOdometerImage(imageDataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = function () {
      try {
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));

        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = w;
        srcCanvas.height = h;
        const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
        srcCtx.drawImage(img, 0, 0, w, h);

        const imgData = srcCtx.getImageData(0, 0, w, h);
        const data = imgData.data;
        const len = data.length;
        const gray = new Float32Array(w * h);

        let sum = 0;
        let minL = 255;
        let maxL = 0;
        for (let i = 0, p = 0; i < len; i += 4, p++) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          gray[p] = lum;
          sum += lum;
          if (lum < minL) minL = lum;
          if (lum > maxL) maxL = lum;
        }
        const mean = sum / (w * h);

        let varSum = 0;
        let edgeSum = 0;
        let glareCount = 0;
        let roiPixels = 0;
        const yMinR = Math.floor(h * 0.20), yMaxR = Math.floor(h * 0.80);
        const xMinR = Math.floor(w * 0.15), xMaxR = Math.floor(w * 0.85);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            const lum = gray[idx];
            const d = lum - mean;
            varSum += d * d;
            if (x > 0 && y > 0) {
              edgeSum += Math.abs(lum - gray[idx - 1]) + Math.abs(lum - gray[idx - w]);
            }
            if (y >= yMinR && y < yMaxR && x >= xMinR && x < xMaxR) {
              roiPixels++;
              if (lum >= 246) glareCount++;
            }
          }
        }
        const stdDev = Math.sqrt(varSum / (w * h));
        const avgEdge = edgeSum / Math.max(1, (w - 1) * (h - 1));
        const glareRatio = glareCount / Math.max(1, roiPixels);
        const hasGlare = glareRatio > 0.14 && stdDev > 30 && mean < 245;

        const isTooDark = mean < 15 && stdDev < 12;
        const isTooBright = mean > 246 && stdDev < 10;
        const isVeryBlurry = stdDev < 10 || avgEdge < 4.5;

        const enhCanvas = document.createElement('canvas');
        enhCanvas.width = w;
        enhCanvas.height = h;
        const enhCtx = enhCanvas.getContext('2d', { willReadFrequently: true });
        const enhData = enhCtx.createImageData(w, h);
        const ed = enhData.data;
        const range = Math.max(20, maxL - minL);
        for (let i = 0, p = 0; i < len; i += 4, p++) {
          let norm = ((gray[p] - minL) / range) * 255;
          norm = norm < 128 ? (norm * norm) / 128 : 255 - ((255 - norm) * (255 - norm)) / 128;
          const v = Math.max(0, Math.min(255, Math.round(norm)));
          ed[i] = v;
          ed[i + 1] = v;
          ed[i + 2] = v;
          ed[i + 3] = 255;
        }
        enhCtx.putImageData(enhData, 0, 0);

        resolve({
          srcCanvas,
          enhancedUrl: enhCanvas.toDataURL('image/png'),
          width: w,
          height: h,
          isTooDark,
          isTooBright,
          isVeryBlurry,
          hasGlare,
          glarePct: Math.round(glareRatio * 100),
          mean: Math.round(mean),
          stdDev: Math.round(stdDev * 10) / 10,
          avgEdge: Math.round(avgEdge * 10) / 10
        });
      } catch (err) {
        resolve({ srcCanvas: null, enhancedUrl: imageDataUrl, isTooDark: false, isTooBright: false, isVeryBlurry: false });
      }
    };
    img.onerror = function () {
      resolve({ srcCanvas: null, enhancedUrl: imageDataUrl, isTooDark: false, isTooBright: false, isVeryBlurry: false, invalidImage: true });
    };
    img.src = imageDataUrl;
  });
}

function expandOdoSeedBoxCV(vertStroke, W, H, seed) {
  const xA = seed.x;
  const xB = Math.min(W, seed.x + seed.w);
  const rowS = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    let s = 0;
    for (let x = xA; x < xB; x++) s += vertStroke[y * W + x];
    rowS[y] = s / Math.max(1, xB - xA);
  }
  let y0 = seed.y;
  let y1 = seed.y + seed.h;
  let seedRowMean = 0;
  for (let y = y0; y < y1; y++) seedRowMean += rowS[y];
  seedRowMean /= Math.max(1, y1 - y0);

  const vThresh = seedRowMean * 0.40;
  while (y0 > 2 && rowS[y0 - 1] > vThresh && (y1 - y0) < H * 0.25) y0--;
  while (y1 < H - 2 && rowS[y1] > vThresh && (y1 - y0) < H * 0.25) y1++;
  const bh = Math.max(10, y1 - y0);

  const colS = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = y0; y < y1; y++) s += vertStroke[y * W + x];
    colS[x] = s / bh;
  }
  let coreMean = 0;
  for (let x = xA; x < xB; x++) coreMean += colS[x];
  coreMean /= Math.max(1, xB - xA);

  const cThresh = Math.max(12, coreMean * 0.25);
  const maxGap = Math.max(6, Math.round(bh * 0.90));

  let lx = xA;
  let gap = 0;
  while (lx > 1 && gap <= maxGap && (xB - lx) < W * 0.42) {
    lx--;
    if (colS[lx] > cThresh) gap = 0;
    else gap++;
  }
  lx += gap;

  let rx = xB;
  gap = 0;
  while (rx < W - 2 && gap <= maxGap && (rx - lx) < W * 0.42) {
    if (colS[rx] > cThresh) gap = 0;
    else gap++;
    rx++;
  }
  rx -= gap;

  const fx = Math.max(0, lx - 2);
  const fy = Math.max(0, y0 - 2);
  const fw = Math.min(W - fx, (rx - lx) + 4);
  const fh = Math.min(H - fy, bh + 4);
  return { x: fx, y: fy, w: fw, h: fh, score: seed.score };
}

/**
 * Integral-image multi-scale detector that isolates horizontal odometer windows
 * using vertical luminance stroke gradients and bezel isolation.
 */
function detectOdometerRegionsCV(fullCanvas) {
  const FW = fullCanvas.width;
  const FH = fullCanvas.height;
  const searchScale = Math.min(1, 760 / Math.max(FW, FH));
  const W = Math.max(32, Math.round(FW * searchScale));
  const H = Math.max(32, Math.round(FH * searchScale));

  const workC = document.createElement('canvas');
  workC.width = W;
  workC.height = H;
  workC.getContext('2d').drawImage(fullCanvas, 0, 0, W, H);
  const px = workC.getContext('2d').getImageData(0, 0, W, H).data;

  const gray = new Float32Array(W * H);
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    gray[p] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  }

  const vertStroke = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    const rowOff = y * W;
    for (let x = 1; x < W - 1; x++) {
      const idx = rowOff + x;
      vertStroke[idx] = Math.abs(gray[idx + 1] - gray[idx - 1]);
    }
  }

  const IW = W + 1;
  const intStroke = new Float64Array((W + 1) * (H + 1));
  for (let y = 1; y <= H; y++) {
    let rs = 0;
    for (let x = 1; x <= W; x++) {
      rs += vertStroke[(y - 1) * W + (x - 1)];
      intStroke[y * IW + x] = intStroke[(y - 1) * IW + x] + rs;
    }
  }
  const boxSum = (x0, y0, x1, y1) =>
    intStroke[y1 * IW + x1] - intStroke[y0 * IW + x1] - intStroke[y1 * IW + x0] + intStroke[y0 * IW + x0];

  const seeds = [];
  for (const wFrac of [0.11, 0.16, 0.22, 0.28, 0.36, 0.50]) {
    const bw = Math.round(W * wFrac);
    if (bw < 36) continue;
    for (const ar of [3.5, 4.4, 5.4]) {
      const bh = Math.max(10, Math.round(bw / ar));
      if (bh > H * 0.55) continue;
      const stepX = Math.max(2, Math.round(bw / 8));
      const stepY = Math.max(2, Math.round(bh / 4));
      for (let y = 0; y + bh <= H; y += stepY) {
        for (let x = 0; x + bw <= W; x += stepX) {
          const sm = boxSum(x, y, x + bw, y + bh) / (bw * bh);
          if (sm < 14) continue;
          const mh = Math.max(3, Math.round(bh * 0.45));
          const tq = y - mh >= 0 ? boxSum(x, y - mh, x + bw, y) / (bw * mh) : sm;
          const bq = y + bh + mh <= H ? boxSum(x, y + bh, x + bw, y + bh + mh) / (bw * mh) : sm;
          const qw = Math.floor(bw / 4);
          let qmin = 999;
          let qmax = 0;
          for (let q = 0; q < 4; q++) {
            const qs = boxSum(x + q * qw, y, x + (q + 1) * qw, y + bh) / (qw * bh);
            if (qs < qmin) qmin = qs;
            if (qs > qmax) qmax = qs;
          }
          const hu = qmax > 0 ? qmin / qmax : 0;
          if (hu < 0.32) continue;
          const vi = sm / (1 + 0.5 * (tq + bq));
          const score = sm * (0.4 + hu) * Math.min(2.5, vi);
          seeds.push({ x, y, w: bw, h: bh, score });
        }
      }
    }
  }

  seeds.sort((a, b) => b.score - a.score);
  const toFullBox = (b) => {
    const fx = Math.max(0, Math.round(b.x / searchScale));
    const fy = Math.max(0, Math.round(b.y / searchScale));
    const fw = Math.min(FW - fx, Math.max(16, Math.round(b.w / searchScale)));
    const fh = Math.min(FH - fy, Math.max(10, Math.round(b.h / searchScale)));
    return { x: fx, y: fy, w: fw, h: fh, score: Math.round(b.score * 10) / 10 };
  };

  const top = [];
  for (const s of seeds) {
    const overlap = top.some(t => {
      const ix = Math.max(0, Math.min(t.searchTight.x + t.searchTight.w, s.x + s.w) - Math.max(t.searchTight.x, s.x));
      const iy = Math.max(0, Math.min(t.searchTight.y + t.searchTight.h, s.y + s.h) - Math.max(t.searchTight.y, s.y));
      return (ix * iy) > 0.30 * Math.min(t.searchTight.w * t.searchTight.h, s.w * s.h);
    });
    if (!overlap) {
      const exp = expandOdoSeedBoxCV(vertStroke, W, H, s);
      top.push({
        searchTight: s,
        tight: toFullBox(s),
        expanded: toFullBox(exp)
      });
      if (top.length >= 3) break;
    }
  }
  return top;
}

/**
 * Upscale cropped ROI box cleanly, trim horizontal housing bezels,
 * and detect mechanical color/contrast jump separating main digits from 10th drum.
 */
function cropAndAnalyzeStripCV(fullCanvas, box) {
  const targetW = 480;
  const scale = Math.max(2, Math.min(8, Math.round(targetW / Math.max(20, box.w))));
  const uc = document.createElement('canvas');
  uc.width = Math.max(24, Math.round(box.w * scale));
  uc.height = Math.max(16, Math.round(box.h * scale));
  const uctx = uc.getContext('2d', { willReadFrequently: true });
  uctx.imageSmoothingEnabled = true;
  uctx.imageSmoothingQuality = 'high';
  uctx.drawImage(fullCanvas, box.x, box.y, box.w, box.h, 0, 0, uc.width, uc.height);

  const UW = uc.width;
  const UH = uc.height;
  const uid = uctx.getImageData(0, 0, UW, UH).data;

  // Trim outer dark/bright housing border rows using interior vertical-gradient energy
  const rowEdge = new Float32Array(UH);
  for (let y = 1; y < UH - 1; y++) {
    let eSum = 0;
    for (let x = Math.floor(UW * 0.08); x < Math.floor(UW * 0.85); x++) {
      const i1 = (y * UW + x) * 4;
      const i0 = (y * UW + x - 1) * 4;
      eSum += Math.abs(uid[i1] - uid[i0]) + Math.abs(uid[i1 + 1] - uid[i0 + 1]);
    }
    rowEdge[y] = eSum / Math.max(1, Math.floor(UW * 0.77));
  }
  let maxRE = 0;
  for (let y = 0; y < UH; y++) if (rowEdge[y] > maxRE) maxRE = rowEdge[y];

  let yTop = Math.floor(UH * 0.08);
  let yBot = Math.floor(UH * 0.92);
  if (maxRE > 0) {
    const mid = Math.floor(UH / 2);
    let t = mid;
    let b = mid;
    while (t > 1 && rowEdge[t] > maxRE * 0.25) t--;
    while (b < UH - 2 && rowEdge[b] > maxRE * 0.25) b++;
    if (b - t >= UH * 0.28) {
      yTop = Math.max(0, t - 2);
      yBot = Math.min(UH, b + 2);
    }
  }

  const stripH = Math.max(10, yBot - yTop);

  // Sample strictly top & bottom drum background margins inside yTop..yBot
  function bgRegionStats(x0, x1) {
    const lums = [];
    const reds = [];
    const band1End = yTop + Math.max(2, Math.floor(stripH * 0.16));
    const band2Start = yBot - Math.max(2, Math.floor(stripH * 0.16));
    for (let y = yTop; y < yBot; y++) {
      if (y > band1End && y < band2Start) continue;
      for (let x = x0; x < x1; x++) {
        const idx = (y * UW + x) * 4;
        const r = uid[idx], g = uid[idx + 1], b = uid[idx + 2];
        lums.push(0.299 * r + 0.587 * g + 0.114 * b);
        reds.push(r - 0.5 * (g + b));
      }
    }
    lums.sort((a, b) => a - b);
    reds.sort((a, b) => a - b);
    return {
      medLum: lums[Math.floor(lums.length * 0.5)] || 0,
      medRed: reds[Math.floor(reds.length * 0.5)] || 0
    };
  }

  const leftBg = bgRegionStats(Math.floor(UW * 0.12), Math.floor(UW * 0.70));
  let splitX = null;
  let fractionalDetected = false;
  let bestScore = 0;

  for (let x = Math.floor(UW * 0.74); x < Math.floor(UW * 0.89); x += Math.max(2, Math.floor(UW / 120))) {
    const rBg = bgRegionStats(x + 4, Math.floor(UW * 0.95));
    const lumDiff = Math.abs(rBg.medLum - leftBg.medLum);
    const redDiff = Math.abs(rBg.medRed - leftBg.medRed);
    if (lumDiff > 55 || redDiff > 28) {
      const sc = lumDiff + redDiff * 2.2;
      if (sc > bestScore) {
        bestScore = sc;
        splitX = x;
        fractionalDetected = true;
      }
    }
  }

  const sideTrim = Math.round(scale * 0.8);
  const fullTrimC = document.createElement('canvas');
  fullTrimC.width = Math.max(20, UW - sideTrim * 2);
  fullTrimC.height = stripH;
  fullTrimC.getContext('2d').drawImage(uc, sideTrim, yTop, fullTrimC.width, stripH, 0, 0, fullTrimC.width, stripH);

  let mainC = null;
  let fracC = null;
  let fracHiC = null;
  let fracPreviewUrl = null;
  let fracWhiteCore = false;
  let fracSolidRed = false;
  if (fractionalDetected && splitX) {
    const mw = Math.max(28, splitX - sideTrim - Math.round(scale * 0.8));
    mainC = document.createElement('canvas');
    mainC.width = mw;
    mainC.height = stripH;
    mainC.getContext('2d').drawImage(uc, sideTrim, yTop, mw, stripH, 0, 0, mw, stripH);

    const fx0 = Math.min(UW - 12, splitX + Math.round(scale * 0.6));
    const fw = Math.max(12, UW - fx0 - sideTrim);
    fracC = document.createElement('canvas');
    fracC.width = fw;
    fracC.height = stripH;
    fracC.getContext('2d').drawImage(uc, fx0, yTop, fw, stripH, 0, 0, fw, stripH);

    // Build dedicated high-resolution crop straight from fullCanvas for accurate tenths recognition
    const srcFx = box.x + (fx0 / UW) * box.w;
    const srcFy = box.y + (yTop / UH) * box.h;
    const srcFw = Math.max(8, (fw / UW) * box.w);
    const srcFh = Math.max(8, (stripH / UH) * box.h);
    const hiH = Math.max(168, Math.round(stripH * 1.8));
    const hiW = Math.max(116, Math.round(hiH * (srcFw / srcFh)));
    fracHiC = document.createElement('canvas');
    fracHiC.width = hiW;
    fracHiC.height = hiH;
    const fhCtx = fracHiC.getContext('2d', { willReadFrequently: true });
    fhCtx.imageSmoothingEnabled = true;
    fhCtx.imageSmoothingQuality = 'high';
    fhCtx.drawImage(fullCanvas, srcFx, srcFy, srcFw, srcFh, 0, 0, hiW, hiH);
    fracPreviewUrl = fracHiC.toDataURL('image/png');

    // Classify solid crimson drum (white digits on red barrel) vs white/cream drum with red border
    const fpx = fhCtx.getImageData(0, 0, hiW, hiH).data;
    const fLums = [];
    const fReds = [];
    let redPixelCount = 0;
    let totalSampled = 0;
    for (let y = Math.floor(hiH * 0.14); y < Math.floor(hiH * 0.80); y++) {
      for (let x = Math.floor(hiW * 0.20); x < Math.floor(hiW * 0.80); x++) {
        const i = (y * hiW + x) * 4;
        const r = fpx[i], g = fpx[i + 1], b = fpx[i + 2];
        const redScore = r - 0.5 * (g + b);
        fLums.push(0.299 * r + 0.587 * g + 0.114 * b);
        fReds.push(redScore);
        totalSampled++;
        if (redScore > 48 && r > 105) redPixelCount++;
      }
    }
    fLums.sort((a, b) => a - b);
    fReds.sort((a, b) => a - b);
    const fP85Lum = fLums[Math.floor(fLums.length * 0.85)] || 0;
    const fP25Red = fReds[Math.floor(fReds.length * 0.25)] || 0;
    const fP50Red = fReds[Math.floor(fReds.length * 0.50)] || 0;
    const solidRedRatio = redPixelCount / Math.max(1, totalSampled);
    fracSolidRed = (solidRedRatio > 0.28 && fP50Red > 45) || (fP25Red > 40 && fP50Red > 65);
    fracWhiteCore = !fracSolidRed && fP85Lum > 165;
  }

  return {
    fullTrimC,
    mainC,
    fracC,
    fracHiC,
    fracPreviewUrl,
    fractionalDetected,
    fracWhiteCore,
    fracSolidRed,
    leftBgLum: Math.round(leftBg.medLum)
  };
}

/**
 * Normalize grayscale strip into padded black-on-white binary strip,
 * automatically polarity-normalized and guarded against full-height vertical housing borders.
 */
function prepareBinaryDigitStripCV(srcCanvas, opts = {}) {
  const {
    forceInvert = null,
    trimEdgeFrac = 0.0,
    trimYFrac = 0.0,
    channelMode = 'lum',
    threshMethod = 'stretch',
    threshBias = 0.0
  } = opts;

  const W0 = srcCanvas.width;
  const H0 = srcCanvas.height;
  const trimX = Math.round(W0 * trimEdgeFrac);
  const trimY = Math.round(H0 * (trimYFrac || trimEdgeFrac * 0.4));
  const W = Math.max(8, W0 - trimX * 2);
  const H = Math.max(8, H0 - trimY * 2);

  const work = document.createElement('canvas');
  work.width = W;
  work.height = H;
  work.getContext('2d').drawImage(srcCanvas, trimX, trimY, W, H, 0, 0, W, H);
  const px = work.getContext('2d').getImageData(0, 0, W, H).data;

  const gray = new Float32Array(W * H);
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    if (channelMode === 'rbDiff') {
      // Suppress red drum body strongly while keeping white/silver/cream digit pixels bright
      gray[p] = Math.max(0, Math.min(255, (0.70 * g + 0.55 * b - 0.32 * r) * 1.35));
    } else if (channelMode === 'gb') {
      gray[p] = 0.60 * g + 0.40 * b;
    } else {
      gray[p] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }

  const centerVals = [];
  for (let y = Math.floor(H * 0.15); y < Math.floor(H * 0.85); y++) {
    for (let x = Math.floor(W * 0.10); x < Math.floor(W * 0.90); x++) {
      centerVals.push(gray[y * W + x]);
    }
  }
  centerVals.sort((a, b) => a - b);
  const bgMedian = centerVals[Math.floor(centerVals.length * 0.5)] || 128;
  const p10 = centerVals[Math.floor(centerVals.length * 0.08)] || 0;
  const p90 = centerVals[Math.floor(centerVals.length * 0.92)] || 255;
  const darkBg = forceInvert !== null ? forceInvert : ((bgMedian - p10) < (p90 - bgMedian));

  // Optional Otsu threshold calculation over 256 histogram bins
  let otsuNorm = 0.48;
  if (threshMethod === 'otsu') {
    const hist = new Int32Array(256);
    for (let p = 0; p < gray.length; p++) hist[Math.max(0, Math.min(255, Math.round(gray[p])))]++;
    const total = gray.length;
    let sumAll = 0;
    for (let t = 0; t < 256; t++) sumAll += t * hist[t];
    let sumB = 0, wB = 0, maxVar = -1, bestT = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sumAll - sumB) / wF;
      const varBetween = wB * wF * (mB - mF) * (mB - mF);
      if (varBetween > maxVar) {
        maxVar = varBetween;
        bestT = t;
      }
    }
    const rangeO = Math.max(25, p90 - p10);
    const bestNormRaw = Math.max(0.15, Math.min(0.85, (bestT - p10) / rangeO));
    otsuNorm = darkBg ? bestNormRaw : (1 - bestNormRaw);
  }

  const rng = Math.max(25, p90 - p10);
  const pad = 26;
  const outC = document.createElement('canvas');
  outC.width = W + pad * 2;
  outC.height = H + pad * 2;
  const octx = outC.getContext('2d', { willReadFrequently: true });
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, outC.width, outC.height);

  const oid = octx.getImageData(pad, pad, W, H);
  const d = oid.data;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let v = (gray[p] - p10) / rng;
    if (v < 0) v = 0;
    else if (v > 1) v = 1;
    const fg = darkBg ? v : (1 - v);
    let ink;
    if (threshMethod === 'otsu') {
      ink = fg >= (otsuNorm + threshBias) ? 0 : 255;
    } else {
      const lo = Math.max(0.10, 0.35 + threshBias);
      const hi = Math.min(0.90, 0.55 + threshBias);
      ink = fg > hi ? 0 : (fg < lo ? 255 : Math.round((1 - (fg - lo) / Math.max(0.05, hi - lo)) * 255));
    }
    d[i] = d[i + 1] = d[i + 2] = ink;
    d[i + 3] = 255;
  }

  // Erase ONLY full-height vertical housing bezel lines touching both top & bottom edges
  const edgeSpan = Math.min(Math.round(W * 0.08), 16);
  const eraseVerticalEdge = (fromLeft) => {
    let sawCleanGap = false;
    for (let step = 0; step < edgeSpan; step++) {
      const x = fromLeft ? step : (W - 1 - step);
      let darkCount = 0;
      for (let y = 0; y < H; y++) {
        if (d[(y * W + x) * 4] < 145) darkCount++;
      }
      const touchesTopAndBottom = d[x * 4] < 145 && d[((H - 1) * W + x) * 4] < 145;
      if (touchesTopAndBottom && (darkCount / H) >= 0.90 && !sawCleanGap) {
        for (let y = 0; y < H; y++) {
          const i = (y * W + x) * 4;
          d[i] = d[i + 1] = d[i + 2] = 255;
        }
      } else if ((darkCount / H) < 0.20) {
        sawCleanGap = true;
      }
    }
  };
  eraseVerticalEdge(true);
  eraseVerticalEdge(false);

  octx.putImageData(oid, pad, pad);
  return { canvas: outC, darkBg };
}

let cachedDigitTemplates16x24 = null;
function getMechanicalDigitTemplates16x24() {
  if (cachedDigitTemplates16x24) return cachedDigitTemplates16x24;
  const TW = 16, TH = 24;
  const templates = [];
  const fonts = ['bold 34px Arial, Helvetica, sans-serif', 'bold 34px "Segoe UI", Tahoma, sans-serif', '600 34px Consolas, monospace'];
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 56;
  const ctx = c.getContext('2d', { willReadFrequently: true });

  for (let digit = 0; digit <= 9; digit++) {
    const ch = String(digit);
    const vecs = [];
    for (const font of fonts) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#000000';
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, 24, 28);
      const vec = normalizeGlyphTo16x24(c, TW, TH);
      if (vec) vecs.push(vec);
    }
    templates.push({ digit: ch, vecs });
  }
  cachedDigitTemplates16x24 = templates;
  return templates;
}

function normalizeGlyphTo16x24(canvas, TW = 16, TH = 24) {
  const W = canvas.width, H = canvas.height;
  const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  // Find tight foreground ink box (ink < 140)
  let minX = W, minY = H, maxX = -1, maxY = -1, inkCount = 0;
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      if (d[(y * W + x) * 4] < 140) {
        inkCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return null;
  const bw = maxX - minX + 1, bh = maxY - minY + 1;
  if (bw < 3 || bh < 6 || (bh / bw) > 6.5) return null;
  const density = inkCount / (bw * bh);
  if (density < 0.08 || density > 0.90) return null;

  const normC = document.createElement('canvas');
  normC.width = TW;
  normC.height = TH;
  const nctx = normC.getContext('2d', { willReadFrequently: true });
  nctx.fillStyle = '#ffffff';
  nctx.fillRect(0, 0, TW, TH);
  nctx.imageSmoothingEnabled = true;
  nctx.drawImage(canvas, minX, minY, bw, bh, 0, 0, TW, TH);

  const nd = nctx.getImageData(0, 0, TW, TH).data;
  const vec = new Float32Array(TW * TH);
  let mean = 0;
  for (let i = 0; i < TW * TH; i++) {
    vec[i] = (255 - nd[i * 4]) / 255; // 1.0 = ink, 0.0 = bg
    mean += vec[i];
  }
  mean /= (TW * TH);
  let normSq = 0;
  for (let i = 0; i < TW * TH; i++) {
    const z = vec[i] - mean;
    normSq += z * z;
  }
  const std = Math.sqrt(normSq);
  if (std < 1e-4) return null;

  // Compute topological quadrant / symmetry cues (great for 0 vs 6 vs 8 vs 9)
  let upperLeft = 0, upperRight = 0, lowerLeft = 0, lowerRight = 0, centerMid = 0;
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      const v = vec[y * TW + x];
      if (y < 10 && x < 7) upperLeft += v;
      if (y >= 4 && y < 11 && x >= 9) upperRight += v;
      if (y >= 13 && x < 7) lowerLeft += v;
      if (y >= 13 && x >= 9) lowerRight += v;
      if (y >= 10 && y <= 14 && x >= 4 && x <= 11) centerMid += v;
    }
  }
  return {
    vec,
    mean,
    std,
    upperRightAvg: upperRight / 49,
    upperLeftAvg: upperLeft / 70,
    centerMidAvg: centerMid / 40,
    lowerLeftAvg: lowerLeft / 77,
    lowerRightAvg: lowerRight / 77
  };
}

function scoreMechanicalDigitTemplates(binCanvas) {
  const glyph = normalizeGlyphTo16x24(binCanvas, 16, 24);
  if (!glyph) return [];
  const templates = getMechanicalDigitTemplates16x24();
  const scores = [];

  for (const t of templates) {
    let bestNcc = -1;
    for (const tv of t.vecs) {
      let dot = 0;
      for (let i = 0; i < 384; i++) {
        dot += (glyph.vec[i] - glyph.mean) * (tv.vec[i] - tv.mean);
      }
      const ncc = dot / (glyph.std * tv.std);
      if (ncc > bestNcc) bestNcc = ncc;
    }
    let adj = Math.max(0, bestNcc * 100);
    // Topological tiebreakers:
    // '6' has weaker upper-right vertical wall and a strong mid-bar compared to '0'
    if (t.digit === '6') {
      if (glyph.upperRightAvg < 0.28 && glyph.centerMidAvg > 0.25) adj += 8;
      if (glyph.upperRightAvg > 0.55) adj -= 8;
    } else if (t.digit === '0') {
      if (glyph.centerMidAvg < 0.14 && glyph.upperRightAvg > 0.32) adj += 7;
      if (glyph.centerMidAvg > 0.34) adj -= 10;
    } else if (t.digit === '8') {
      if (glyph.centerMidAvg > 0.32 && glyph.upperRightAvg > 0.28) adj += 6;
    } else if (t.digit === '9') {
      if (glyph.lowerLeftAvg < 0.26 && glyph.centerMidAvg > 0.25) adj += 7;
    }
    scores.push({ digit: t.digit, conf: Math.max(0, Math.min(99, Math.round(adj))), ncc: Math.round(bestNcc * 100) / 100 });
  }
  scores.sort((a, b) => b.conf - a.conf);
  return scores.slice(0, 3);
}

async function recognizeDigitCropDualEngine(worker, srcCanvas, box, tryMlKit = false) {
  const sp = cropAndAnalyzeStripCV(srcCanvas, box);

  // 1. Unsplit pass (handles digital LCD with/without decimal and uniform mechanical strips)
  const fullBin = prepareBinaryDigitStripCV(sp.fullTrimC, { trimEdgeFrac: 0.01 });
  const fullDataUrl = fullBin.canvas.toDataURL('image/png');
  await worker.setParameters({ tessedit_char_whitelist: '0123456789.', tessedit_pageseg_mode: '7' });
  const rFull = await worker.recognize(fullDataUrl);
  const unsplitRaw = (rFull.data.text || '').trim().replace(/[^0-9.]/g, '');
  const unsplitConf = Number(rFull.data.confidence || 0);

  let mlKitCropRaw = '';
  let mlKitCropParsed = null;
  if (tryMlKit) {
    // ML Kit works significantly better on padded natural/continuous-tone strips than hard 1-bit dithering
    const mlkSrc = sp.fractionalDetected && sp.mainC ? sp.mainC : sp.fullTrimC;
    const mlkTx = Math.round(mlkSrc.width * 0.03);
    const mlkW = Math.max(16, mlkSrc.width - mlkTx * 2);
    const mlkCanvas = document.createElement('canvas');
    mlkCanvas.width = mlkW + 80;
    mlkCanvas.height = mlkSrc.height + 80;
    const mctx = mlkCanvas.getContext('2d');
    mctx.fillStyle = sp.leftBgLum < 128 ? '#000000' : '#ffffff';
    mctx.fillRect(0, 0, mlkCanvas.width, mlkCanvas.height);
    mctx.drawImage(mlkSrc, mlkTx, 0, mlkW, mlkSrc.height, 40, 40, mlkW, mlkSrc.height);
    const mlkRes = await runNativeMLKitOCR(mlkCanvas.toDataURL('image/png'), 3000);
    if (mlkRes.ok && mlkRes.text) {
      mlKitCropRaw = mlkRes.text.trim();
      mlKitCropParsed = extractDetailedOdometerFromText(mlKitCropRaw, true);
    }
  }

  // 2. Mechanical split pass (main drum strip + isolated red/contrast tenths drum)
  let splitMain = '';
  let splitMainConf = 0;
  const fracCandidates = [];
  if (sp.fractionalDetected && sp.mainC) {
    const mainBin = prepareBinaryDigitStripCV(sp.mainC, { trimEdgeFrac: 0.01 });
    await worker.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '7' });
    const rMain = await worker.recognize(mainBin.canvas.toDataURL('image/png'));
    splitMain = (rMain.data.text || '').trim().replace(/[^0-9]/g, '');
    splitMainConf = Number(rMain.data.confidence || 0);

    const fracSrc = sp.fracHiC || sp.fracC;
    if (fracSrc) {
      await worker.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '10' });
      const variants = sp.fracSolidRed
        ? [
          { tag: 'rbDiff_otsu', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: true, trimEdgeFrac: 0.08, trimYFrac: 0.04, channelMode: 'rbDiff', threshMethod: 'otsu' }) },
          { tag: 'rbDiff_12', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: true, trimEdgeFrac: 0.12, trimYFrac: 0.06, channelMode: 'rbDiff' }) },
          { tag: 'gb_08', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: true, trimEdgeFrac: 0.08, trimYFrac: 0.04, channelMode: 'gb' }) },
          { tag: 'gb_otsu', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: true, trimEdgeFrac: 0.12, trimYFrac: 0.05, channelMode: 'gb', threshMethod: 'otsu' }) }
        ]
        : sp.fracWhiteCore
          ? [
            { tag: 'white_15', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: false, trimEdgeFrac: 0.15, trimYFrac: 0.05 }) },
            { tag: 'white_18', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: false, trimEdgeFrac: 0.18, trimYFrac: 0.06 }) },
            { tag: 'white_otsu', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: false, trimEdgeFrac: 0.14, trimYFrac: 0.05, threshMethod: 'otsu' }) }
          ]
          : [
            { tag: 'neu_norm', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: false, trimEdgeFrac: 0.08, trimYFrac: 0.04 }) },
            { tag: 'neu_inv', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: true, trimEdgeFrac: 0.08, trimYFrac: 0.04 }) },
            { tag: 'neu_otsu', bin: prepareBinaryDigitStripCV(fracSrc, { forceInvert: false, trimEdgeFrac: 0.10, trimYFrac: 0.05, threshMethod: 'otsu' }) }
          ];

      // Multi-engine weighted scoring across Tesseract PSM-10 & 16x24 Mechanical Template Matcher
      const digitScores = new Map();
      const bumpDigit = (d, weight, sourceTag, rawConf) => {
        if (!/^\d$/.test(d)) return;
        const cur = digitScores.get(d) || { digit: d, score: 0, tessConf: 0, tplConf: 0, mlkHit: false, hits: 0 };
        cur.score += weight;
        if (sourceTag === 'tess') cur.tessConf = Math.max(cur.tessConf, rawConf);
        if (sourceTag === 'tpl') cur.tplConf = Math.max(cur.tplConf, rawConf);
        if (sourceTag === 'mlk') cur.mlkHit = true;
        cur.hits++;
        digitScores.set(d, cur);
      };

      for (const v of variants) {
        const rf = await worker.recognize(v.bin.canvas.toDataURL('image/png'));
        const digit = (rf.data.text || '').trim().replace(/[^0-9]/g, '');
        const conf = Number(rf.data.confidence || 0);
        if (/^\d$/.test(digit)) {
          bumpDigit(digit, conf * 0.55 + 12, 'tess', conf);
        }
        const tplList = scoreMechanicalDigitTemplates(v.bin.canvas);
        if (tplList[0] && tplList[0].conf >= 42) {
          bumpDigit(tplList[0].digit, tplList[0].conf * 0.45 + 8, 'tpl', tplList[0].conf);
          if (tplList[1] && tplList[1].conf >= 42 && (tplList[0].conf - tplList[1].conf) < 12) {
            bumpDigit(tplList[1].digit, tplList[1].conf * 0.25, 'tpl', tplList[1].conf);
          }
        }
      }

      // Optional native Google ML Kit cross-check on padded high-res fractional drum when available
      if (tryMlKit) {
        const mlkFracC = document.createElement('canvas');
        mlkFracC.width = fracSrc.width + 80;
        mlkFracC.height = fracSrc.height + 80;
        const mfc = mlkFracC.getContext('2d');
        mfc.fillStyle = sp.fracSolidRed ? '#7f1d1d' : '#ffffff';
        mfc.fillRect(0, 0, mlkFracC.width, mlkFracC.height);
        mfc.drawImage(fracSrc, 40, 40);
        const mlkFracRes = await runNativeMLKitOCR(mlkFracC.toDataURL('image/png'), 2500);
        if (mlkFracRes.ok && mlkFracRes.text) {
          const mf = mlkFracRes.text.trim().replace(/[^0-9]/g, '');
          if (/^\d$/.test(mf)) bumpDigit(mf, 38, 'mlk', 80);
        }
      }

      const maxPossible = Math.max(1, variants.length * 68);
      digitScores.forEach(item => {
        const agreementBonus = (item.tessConf >= 45 && item.tplConf >= 45) || item.mlkHit ? 14 : 0;
        const normConf = Math.min(99, Math.round((item.score / maxPossible) * 95 + agreementBonus));
        fracCandidates.push({
          digit: item.digit,
          conf: normConf,
          tessConf: Math.round(item.tessConf),
          tplConf: Math.round(item.tplConf),
          mlkHit: item.mlkHit
        });
      });
      fracCandidates.sort((a, b) => b.conf - a.conf);
    }
  }

  return {
    box,
    cropPreviewUrl: sp.fullTrimC.toDataURL('image/png'),
    fracPreviewUrl: sp.fracPreviewUrl || null,
    fractionalDetected: sp.fractionalDetected,
    fracSolidRed: sp.fracSolidRed,
    unsplitRaw,
    unsplitConf,
    splitMain,
    splitMainConf,
    fracCandidates,
    mlKitCropRaw,
    mlKitCropParsed
  };
}

function buildOdometerCandidates(stripRes, mlKitFullParsed = null) {
  const candidates = [];
  const pushCand = (value, label, badgeTag) => {
    const num = parseOdometerInputValue(value);
    if (isNaN(num) || num <= 0) return;
    if (candidates.some(c => Math.abs(c.value - num) < 0.01)) return;
    candidates.push({ value: num, label, badgeTag });
  };

  const hasValidUnsplit6 = !stripRes.fracCandidates?.length &&
    /^\d{5,6}$/.test(stripRes.unsplitRaw || '') &&
    stripRes.splitMain &&
    stripRes.unsplitRaw.length > stripRes.splitMain.length &&
    stripRes.unsplitConf >= 75;

  // Priority 1: Genuine mechanical split cluster (main drums + separate tenths drum)
  if (stripRes.fractionalDetected && !hasValidUnsplit6 && stripRes.splitMain && stripRes.splitMain.length >= 4 && !isSpeedometerDialToken(stripRes.splitMain, true)) {
    const mainInt = parseInt(stripRes.splitMain, 10);
    const fracBest = stripRes.fracCandidates?.[0] || null;
    const fracSecond = stripRes.fracCandidates?.[1] || null;
    let rawLabel = `Raw: ${stripRes.splitMain}`;
    const mlkAgreed =
      (stripRes.mlKitCropParsed && stripRes.mlKitCropParsed.numericValue === mainInt) ||
      (mlKitFullParsed && Math.floor(mlKitFullParsed.numericValue) === mainInt);
    const effectiveMainConf = mlkAgreed ? Math.max(stripRes.splitMainConf, 88) : stripRes.splitMainConf;

    if (fracBest) {
      const margin = fracSecond ? (fracBest.conf - fracSecond.conf) : fracBest.conf;
      const dualAgree = (fracBest.tessConf >= 45 && fracBest.tplConf >= 45) || fracBest.mlkHit;
      const fracReliable = fracBest.conf >= 50 || (dualAgree && margin >= 8);
      const isUncertain = !fracReliable || (Boolean(fracSecond) && margin < 12 && !dualAgree);

      rawLabel += ` + .${fracBest.digit} (Mechanical)`;
      if (fracReliable) {
        pushCand(`${mainInt}.${fracBest.digit}`, `${formatOdometerDisplay(Number(`${mainInt}.${fracBest.digit}`))} km`, `Decimal (${stripRes.splitMain}.${fracBest.digit})`);
        if (fracSecond && fracSecond.conf >= 35 && margin < 25) {
          pushCand(`${mainInt}.${fracSecond.digit}`, `${formatOdometerDisplay(Number(`${mainInt}.${fracSecond.digit}`))} km`, `Alt Decimal (.${fracSecond.digit})`);
        }
        pushCand(mainInt, `${formatOdometerDisplay(mainInt)} km`, `Whole (${stripRes.splitMain})`);
        return {
          primaryValue: Number(`${mainInt}.${fracBest.digit}`),
          confidence: effectiveMainConf,
          uncertainFraction: isUncertain,
          rawLabel,
          candidates
        };
      } else {
        // Low confidence on tenths drum: NEVER guess/force unverified decimal as primary; leave whole km confirmed and show decimal candidates
        pushCand(mainInt, `${formatOdometerDisplay(mainInt)} km`, `Whole Confirmed (${stripRes.splitMain})`);
        pushCand(`${mainInt}.${fracBest.digit}`, `${formatOdometerDisplay(Number(`${mainInt}.${fracBest.digit}`))} km`, `Candidate (.${fracBest.digit})`);
        if (fracSecond) {
          pushCand(`${mainInt}.${fracSecond.digit}`, `${formatOdometerDisplay(Number(`${mainInt}.${fracSecond.digit}`))} km`, `Alt (.${fracSecond.digit})`);
        }
        return {
          primaryValue: mainInt,
          confidence: effectiveMainConf,
          uncertainFraction: true,
          rawLabel: `${rawLabel} [Low Conf Tenths]`,
          candidates
        };
      }
    }

    pushCand(mainInt, `${formatOdometerDisplay(mainInt)} km`, `Whole (${stripRes.splitMain})`);
    return {
      primaryValue: mainInt,
      confidence: effectiveMainConf,
      uncertainFraction: true,
      rawLabel: `${rawLabel} + Tenths Drum`,
      candidates
    };
  }

  // Priority 2: Unsplit strip / Digital LCD (with or without explicit decimal dot)
  const rawU = stripRes.unsplitRaw || '';
  const decMatch = rawU.match(/^0*(\d{3,6})\.(\d)$/);
  if (decMatch) {
    const whole = parseInt(decMatch[1], 10);
    const decVal = parseFloat(`${whole}.${decMatch[2]}`);
    pushCand(decVal, `${formatOdometerDisplay(decVal)} km`, `Decimal (${rawU})`);
    pushCand(whole, `${formatOdometerDisplay(whole)} km`, 'Whole km');
    return {
      primaryValue: decVal,
      confidence: stripRes.unsplitConf,
      uncertainFraction: false,
      rawLabel: `Raw: ${rawU}`,
      candidates
    };
  }

  const parsedUnsplit = extractDetailedOdometerFromText(rawU, true);
  if (parsedUnsplit && !isSpeedometerDialToken(parsedUnsplit.raw, true)) {
    const mlkAgreed =
      (stripRes.mlKitCropParsed && stripRes.mlKitCropParsed.numericValue === parsedUnsplit.numericValue) ||
      (mlKitFullParsed && Math.floor(mlKitFullParsed.numericValue) === Math.floor(parsedUnsplit.numericValue));
    pushCand(parsedUnsplit.numericValue, `${formatOdometerDisplay(parsedUnsplit.numericValue)} km`, `Main (${parsedUnsplit.raw})`);
    return {
      primaryValue: parsedUnsplit.numericValue,
      confidence: mlkAgreed ? Math.max(stripRes.unsplitConf, 88) : stripRes.unsplitConf,
      uncertainFraction: false,
      rawLabel: `Raw: ${parsedUnsplit.raw}`,
      candidates
    };
  }

  if (stripRes.mlKitCropParsed) {
    pushCand(stripRes.mlKitCropParsed.numericValue, `${formatOdometerDisplay(stripRes.mlKitCropParsed.numericValue)} km`, `ML Kit (${stripRes.mlKitCropParsed.raw})`);
    return {
      primaryValue: stripRes.mlKitCropParsed.numericValue,
      confidence: 80,
      uncertainFraction: false,
      rawLabel: `ML Kit: ${stripRes.mlKitCropParsed.raw}`,
      candidates
    };
  }

  return null;
}

function renderOcrCandidatesAndPreview(selection, rawLabel, cropPreviewUrl, qualityNote, fracPreviewUrl = null) {
  const confirmBox = document.getElementById('ocrConfirmationBox');
  const cropWrap = document.getElementById('ocrCropPreviewWrap');
  const cropImg = document.getElementById('ocrCropPreviewImg');
  const fracWrap = document.getElementById('ocrFracThumbWrap');
  const fracImg = document.getElementById('ocrFracPreviewImg');
  const rawBadge = document.getElementById('ocrRawDigitsBadge');
  const candidatesBar = document.getElementById('ocrCandidatesBar');
  const confirmedInput = document.getElementById('ocrConfirmedValue');
  const qualityWarning = document.getElementById('ocrQualityWarning');
  const qualityText = document.getElementById('ocrQualityWarningText');

  if (confirmBox) confirmBox.style.display = 'block';

  if (cropWrap && cropPreviewUrl) {
    cropWrap.style.display = 'block';
    if (cropImg) cropImg.src = cropPreviewUrl;
    if (rawBadge) rawBadge.innerText = rawLabel || '';
    if (fracWrap && fracPreviewUrl) {
      fracWrap.style.display = 'flex';
      if (fracImg) fracImg.src = fracPreviewUrl;
    } else if (fracWrap) {
      fracWrap.style.display = 'none';
      if (fracImg) fracImg.src = '';
    }
  } else if (cropWrap) {
    cropWrap.style.display = 'none';
    if (fracWrap) fracWrap.style.display = 'none';
  }

  const activeVal = selection ? selection.primaryValue : null;
  if (confirmedInput) {
    confirmedInput.value = activeVal !== null && activeVal !== undefined ? activeVal : '';
    confirmedInput.oninput = () => {
      updateOdometerLowerWarning(confirmedInput.value);
      const curNum = parseOdometerInputValue(confirmedInput.value);
      if (candidatesBar) {
        candidatesBar.querySelectorAll('.ocr-candidate-pill').forEach(btn => {
          btn.classList.toggle('active', !isNaN(curNum) && Math.abs(parseFloat(btn.dataset.value) - curNum) < 0.01);
        });
      }
    };
  }

  if (candidatesBar && selection && selection.candidates && selection.candidates.length > 0) {
    candidatesBar.innerHTML = '';
    selection.candidates.forEach((cand) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ocr-candidate-pill' + (activeVal !== null && Math.abs(cand.value - activeVal) < 0.01 ? ' active' : '');
      btn.dataset.value = String(cand.value);
      btn.innerText = cand.badgeTag ? `${cand.label} · ${cand.badgeTag}` : cand.label;
      btn.onclick = () => {
        if (confirmedInput) confirmedInput.value = cand.value;
        candidatesBar.querySelectorAll('.ocr-candidate-pill').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        updateOdometerLowerWarning(cand.value);
      };
      candidatesBar.appendChild(btn);
    });
    candidatesBar.style.display = 'flex';
  } else if (candidatesBar) {
    candidatesBar.style.display = 'none';
    candidatesBar.innerHTML = '';
  }

  if (qualityWarning && qualityNote) {
    qualityWarning.style.display = 'flex';
    if (qualityText) qualityText.innerText = qualityNote;
  } else if (qualityWarning) {
    qualityWarning.style.display = 'none';
  }

  updateOdometerLowerWarning(activeVal);
}

function updateOdometerLowerWarning(val) {
  const warningLower = document.getElementById('ocrWarningLowerReading');
  const warningLowerText = document.getElementById('ocrWarningLowerText');
  const prevEl = document.getElementById('ocrPrevReadingVal');
  const deltaEl = document.getElementById('ocrDistanceDeltaVal');
  const latestOdo = getLatestVehicleOdometer(activeVehicleId);
  const numVal = parseOdometerInputValue(val);

  if (prevEl) {
    prevEl.innerText = latestOdo > 0 ? `${formatOdometerDisplay(latestOdo)} km` : 'None yet';
  }
  if (deltaEl) {
    if (!isNaN(numVal) && numVal > 0 && latestOdo > 0) {
      const diff = Math.round((numVal - latestOdo) * 10) / 10;
      if (diff >= 0) {
        deltaEl.innerText = `+${formatOdometerDisplay(diff)} km`;
        deltaEl.style.color = '#34D399';
      } else {
        deltaEl.innerText = `${formatOdometerDisplay(diff)} km`;
        deltaEl.style.color = '#F87171';
      }
    } else if (!isNaN(numVal) && numVal > 0) {
      deltaEl.innerText = `${formatOdometerDisplay(numVal)} km initial`;
      deltaEl.style.color = '#38BDF8';
    } else {
      deltaEl.innerText = '--';
      deltaEl.style.color = '';
    }
  }

  if (!isNaN(numVal) && latestOdo > 0 && numVal < latestOdo) {
    if (warningLower) warningLower.style.display = 'flex';
    if (warningLowerText) {
      warningLowerText.innerText = `Reading (${formatOdometerDisplay(numVal)} km) is lower than last recorded odometer (${formatOdometerDisplay(latestOdo)} km). Verify before saving.`;
    }
  } else if (warningLower) {
    warningLower.style.display = 'none';
  }
}

async function runOdometerOCR(imageDataUrl) {
  const tStart = performance.now();
  const statusBar = document.getElementById('ocrStatusBar');
  const statusText = document.getElementById('ocrStatusText');
  const scanLine = document.getElementById('ocrScanLine');
  const confirmBox = document.getElementById('ocrConfirmationBox');
  const confirmedInput = document.getElementById('ocrConfirmedValue');
  const qualityWarning = document.getElementById('ocrQualityWarning');
  const qualityText = document.getElementById('ocrQualityWarningText');

  resetOdometerOcrUI(false);
  ocrScanState.imageDataUrl = imageDataUrl;
  if (statusBar) statusBar.style.display = 'flex';
  if (scanLine) scanLine.style.display = 'block';
  if (statusText) statusText.innerText = "Isolating odometer window & checking clarity...";

  if (typeof Tesseract === 'undefined') {
    if (statusBar) statusBar.style.display = 'none';
    if (scanLine) scanLine.style.display = 'none';
    setOcrConfirmHeader('fa-solid fa-triangle-exclamation text-amber', 'OCR Engine Offline');
    showToast("OCR engine offline. Please type odometer reading manually.", "warning");
    if (confirmBox) confirmBox.style.display = 'block';
    if (qualityWarning) qualityWarning.style.display = 'flex';
    if (qualityText) qualityText.innerText = "OCR engine offline or unavailable. Enter your odometer digits manually below.";
    updateOdometerLowerWarning(confirmedInput?.value);
    if (confirmedInput) confirmedInput.focus();
    return;
  }

  try {
    const analysis = await analyzeAndPreprocessOdometerImage(imageDataUrl);
    if (analysis.invalidImage || !analysis.srcCanvas) {
      throw new Error("Could not decode selected image.");
    }
    ocrScanState.srcCanvas = analysis.srcCanvas;

    if (analysis.isTooDark || analysis.isTooBright) {
      if (statusBar) statusBar.style.display = 'none';
      if (scanLine) scanLine.style.display = 'none';
      setOcrConfirmHeader('fa-solid fa-triangle-exclamation text-amber', 'Unclear Odometer Photo');
      renderOcrCandidatesAndPreview(
        null,
        '',
        null,
        analysis.isTooDark
          ? "Photo is too dark to read cluster digits. Retake in good lighting or enter manually."
          : "Photo is overexposed/blank. Retake photo or enter reading manually."
      );
      if (confirmedInput) confirmedInput.focus();
      showToast("Photo too dark/blank to scan digits reliably.", "warning");
      return;
    }

    // Parallel launch: native Google ML Kit full-frame baseline + CV odometer strip detection
    const mlKitFullPromise = runNativeMLKitOCR(imageDataUrl, 4500);
    const regions = detectOdometerRegionsCV(analysis.srcCanvas);
    if (regions.length > 0 && regions[0].expanded) {
      const b0 = regions[0].expanded;
      ocrScanState.activeBox = {
        x: Math.max(0, Math.min(0.9, b0.x / analysis.srcCanvas.width)),
        y: Math.max(0, Math.min(0.9, b0.y / analysis.srcCanvas.height)),
        w: Math.max(0.1, Math.min(0.95, b0.w / analysis.srcCanvas.width)),
        h: Math.max(0.06, Math.min(0.7, b0.h / analysis.srcCanvas.height))
      };
    }

    const worker = await getOcrDigitWorker();
    const mlKitFullRes = await mlKitFullPromise;
    let mlKitFullParsed = null;
    if (mlKitFullRes.ok && mlKitFullRes.text) {
      mlKitFullParsed = extractDetailedOdometerFromText(mlKitFullRes.text, false);
    }
    ocrScanState.mlKitFullParsed = mlKitFullParsed;

    if (statusText) statusText.innerText = "Reading isolated odometer digits...";

    let bestPick = null;
    let bestStrip = null;
    const stripEvaluations = [];

    if (worker && regions.length > 0) {
      // Evaluate Top 1 tight & expanded boxes first, then Top 2 if uncertain
      const evalQueue = [];
      evalQueue.push({ regionIdx: 0, box: regions[0].tight, mlk: false });
      evalQueue.push({ regionIdx: 0, box: regions[0].expanded, mlk: true });
      if (regions[1]) {
        evalQueue.push({ regionIdx: 1, box: regions[1].expanded, mlk: false });
      }

      for (const item of evalQueue) {
        if (item.regionIdx === 1 && bestPick && bestPick.confidence >= 78) break;
        const sr = await recognizeDigitCropDualEngine(worker, analysis.srcCanvas, item.box, item.mlk);
        const sel = buildOdometerCandidates(sr, mlKitFullParsed);
        stripEvaluations.push({ sr, sel });
        if (sel) {
          const scorePick = (p, s) => {
            const digitsLen = s.fractionalDetected && s.splitMain ? s.splitMain.length : String(p.primaryValue).replace('.', '').length;
            const hasFracBoost = s.fractionalDetected && s.fracCandidates && s.fracCandidates.length > 0 ? 30 : 0;
            const mlkBoost = s.mlKitCropParsed && Math.floor(p.primaryValue) === Math.floor(s.mlKitCropParsed.numericValue) ? 20 : 0;
            return hasFracBoost + mlkBoost + Math.min(6, digitsLen) * 15 + (p.confidence || 0) * 0.4;
          };
          if (!bestPick || scorePick(sel, sr) > scorePick(bestPick, bestStrip)) {
            bestPick = sel;
            bestStrip = sr;
          }
        }
      }
    }

    // Full-frame fallback ONLY when CV crops failed to locate a high-confidence odometer
    let fullFallbackRaw = '';
    let fullFallbackConf = 0;
    let fullFallbackParsed = null;

    if (!bestPick || bestPick.confidence < 72) {
      if (statusText) statusText.innerText = "Running full-frame fallback scan...";
      await worker.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '3' });
      const rawPass = await worker.recognize(analysis.enhancedUrl);
      fullFallbackRaw = (rawPass.data.text || '').trim();
      fullFallbackConf = Number(rawPass.data.confidence || 0);
      fullFallbackParsed = extractDetailedOdometerFromText(fullFallbackRaw, false);

      if (!bestPick && fullFallbackParsed) {
        bestPick = {
          primaryValue: fullFallbackParsed.numericValue,
          confidence: fullFallbackConf,
          uncertainFraction: false,
          rawLabel: `Full Scan (${fullFallbackParsed.raw})`,
          candidates: [{ value: fullFallbackParsed.numericValue, label: `${formatOdometerDisplay(fullFallbackParsed.numericValue)} km`, badgeTag: 'Full Scan' }]
        };
      } else if (!bestPick && mlKitFullParsed) {
        bestPick = {
          primaryValue: mlKitFullParsed.numericValue,
          confidence: 78,
          uncertainFraction: false,
          rawLabel: `ML Kit (${mlKitFullParsed.raw})`,
          candidates: [{ value: mlKitFullParsed.numericValue, label: `${formatOdometerDisplay(mlKitFullParsed.numericValue)} km`, badgeTag: 'Google ML Kit' }]
        };
      }
    }

    window.__lastOcrTelemetry = {
      durationMs: Math.round(performance.now() - tStart),
      imageDims: { width: analysis.width, height: analysis.height },
      clarity: { mean: analysis.mean, stdDev: analysis.stdDev, avgEdge: analysis.avgEdge, isVeryBlurry: analysis.isVeryBlurry, hasGlare: analysis.hasGlare, glarePct: analysis.glarePct },
      regionsCount: regions.length,
      topBox: bestStrip ? bestStrip.box : (regions[0]?.tight || null),
      cropPreviewUrl: bestStrip ? bestStrip.cropPreviewUrl : null,
      fracPreviewUrl: bestStrip ? bestStrip.fracPreviewUrl : null,
      mlKitFull: {
        available: !!mlKitFullRes.available,
        ok: !!mlKitFullRes.ok,
        rawText: mlKitFullRes.text || '',
        parsedValue: mlKitFullParsed ? mlKitFullParsed.numericValue : null,
        durationMs: mlKitFullRes.durationMs || 0
      },
      mlKitCrop: bestStrip ? { rawText: bestStrip.mlKitCropRaw || '', parsedValue: bestStrip.mlKitCropParsed ? bestStrip.mlKitCropParsed.numericValue : null } : null,
      tesseractFullFallback: { rawText: fullFallbackRaw, confidence: fullFallbackConf, parsedValue: fullFallbackParsed ? fullFallbackParsed.numericValue : null },
      tesseractCrop: bestStrip ? {
        fractionalDetected: bestStrip.fractionalDetected,
        splitMain: bestStrip.splitMain,
        splitMainConf: bestStrip.splitMainConf,
        fracCandidates: bestStrip.fracCandidates,
        unsplitRaw: bestStrip.unsplitRaw,
        unsplitConf: bestStrip.unsplitConf
      } : null,
      selected: bestPick
    };

    if (statusBar) statusBar.style.display = 'none';
    if (scanLine) scanLine.style.display = 'none';

    const confidence = bestPick ? Number(bestPick.confidence || 0) : 0;
    const detectedReading = bestPick ? bestPick.primaryValue : null;
    const cropPreviewUrl = bestStrip ? bestStrip.cropPreviewUrl : null;
    const fracPreviewUrl = bestStrip ? bestStrip.fracPreviewUrl : null;
    const lowQuality = !detectedReading || confidence < 45 || (analysis.isVeryBlurry && confidence < 78);

    let qualityNote = null;
    if (detectedReading && !lowQuality && !bestPick.uncertainFraction) {
      setOcrConfirmHeader('fa-solid fa-circle-check text-emerald', `Detected Odometer Reading (${Math.round(confidence)}% match)`);
      if (analysis.hasGlare) {
        qualityNote = `Glare detected (${analysis.glarePct}% bright reflection) — verify reading carefully.`;
      }
    } else if (detectedReading && bestPick.uncertainFraction) {
      setOcrConfirmHeader('fa-solid fa-circle-check text-emerald', `Verify Fractional Digit (${Math.round(confidence)}% main match)`);
      qualityNote = `Check red/tenths drum in the cropped window above and pick decimal vs whole-km pill if needed.`;
    } else if (detectedReading && lowQuality) {
      setOcrConfirmHeader('fa-solid fa-triangle-exclamation text-amber', 'Low-Confidence Reading');
      qualityNote = analysis.hasGlare
        ? `Glare/blur (${Math.round(confidence)}% confidence). Use Adjust Crop or verify digits.`
        : `Blurry/low-contrast cluster (${Math.round(confidence)}% confidence). Please verify digits or retake.`;
      showToast("Low image clarity — verify digits carefully before saving.", "warning");
    } else {
      setOcrConfirmHeader('fa-solid fa-triangle-exclamation text-amber', 'Digits Not Detected');
      qualityNote = analysis.hasGlare
        ? "Strong dashboard glare/reflection blocked digits. Tilt slightly, adjust crop box, or type manually."
        : "Could not detect clear odometer numbers. Use Adjust Crop to isolate the odometer or type manually.";
      showToast("Could not detect odometer digits. Adjust crop or enter manually.", "warning");
    }

    renderOcrCandidatesAndPreview(
      bestPick,
      bestPick ? bestPick.rawLabel : '',
      cropPreviewUrl,
      qualityNote,
      fracPreviewUrl
    );

  } catch (err) {
    console.error("OCR Processing Error:", err);
    if (statusBar) statusBar.style.display = 'none';
    if (scanLine) scanLine.style.display = 'none';
    setOcrConfirmHeader('fa-solid fa-triangle-exclamation text-amber', 'OCR Processing Failed');
    showToast("OCR scan failed. You can type odometer reading manually.", "warning");
    renderOcrCandidatesAndPreview(
      null,
      '',
      null,
      "OCR processing error (" + (err?.message || 'offline') + "). Type reading manually below."
    );
  }
}

function applyOdometerOCRResult() {
  const confirmedInput = document.getElementById('ocrConfirmedValue');
  const val = parseOdometerInputValue(confirmedInput?.value);
  const targetId = document.getElementById('ocrTargetInputId')?.value || 'fuelOdometer';

  if (isNaN(val) || val <= 0) {
    showToast("Please enter or confirm a valid odometer reading", "error");
    return;
  }

  // Navigate to the corresponding tab if opened from Home Dashboard
  if (targetId === 'fuelOdometer' && currentActiveCarTab !== 'carFuel') {
    switchCarNavTab('carFuel');
  } else if (targetId === 'carExpOdometer' && currentActiveCarTab !== 'carExpenses') {
    switchCarNavTab('carExpenses');
  } else if (targetId === 'maintOdometer' && currentActiveCarTab !== 'carMaintenance') {
    switchCarNavTab('carMaintenance');
  }

  const targetInput = document.getElementById(targetId);
  if (targetInput) {
    targetInput.value = val;
    targetInput.dispatchEvent(new Event('input', { bubbles: true }));
    targetInput.dispatchEvent(new Event('change', { bubbles: true }));
    showToast(`Odometer ${formatOdometerDisplay(val)} km filled into form`, "success");
    setTimeout(() => {
      targetInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetInput.focus();
    }, 150);
  }

  closeOdometerScanner();
}

async function saveOdometerDirectToVehicle() {
  if (!currentUser || !activeVehicle) {
    showToast("Please select a vehicle first", "error");
    return;
  }

  const confirmedInput = document.getElementById('ocrConfirmedValue');
  const val = parseOdometerInputValue(confirmedInput?.value);
  if (isNaN(val) || val <= 0) {
    showToast("Please enter a valid odometer reading", "error");
    return;
  }

  const idx = userVehicles.findIndex(v => v.id === activeVehicleId);
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  activeVehicle.latestOdometer = val;
  activeVehicle.updatedAt = nowIso;
  activeVehicle.updatedAtMs = nowMs;
  activeVehicle._syncStatus = 'pending';
  activeVehicle._syncError = '';
  if (idx !== -1) {
    userVehicles[idx] = { ...userVehicles[idx], latestOdometer: val, updatedAt: nowIso, updatedAtMs: nowMs, _syncStatus: 'pending', _syncError: '' };
  }

  const odoRec = {
    id: generateStableCarId('odo'),
    userId: currentUser.uid,
    vehicleId: activeVehicleId,
    odometer: val,
    source: 'ocr_scanner',
    _syncStatus: 'pending',
    _syncError: '',
    updatedAtMs: nowMs,
    createdAt: nowIso
  };
  carOdometerRecords.unshift(odoRec);

  saveLocalCarData('vehicles', userVehicles);
  saveLocalCarData('odometer', carOdometerRecords);
  updateVehicleUI();
  calculateCarMetrics();
  closeOdometerScanner();

  const targetVeh = idx !== -1 ? userVehicles[idx] : activeVehicle;
  const vehRes = await syncSingleRecordToCloud('vehicles', 'vehicles', targetVeh);
  const odoRes = await syncSingleRecordToCloud('odometer', 'car_odometer', odoRec);
  if (vehRes.ok && odoRes.ok) {
    showToast(`Odometer ${formatOdometerDisplay(val)} km saved & synced to cloud!`, "success");
  } else if (vehRes.offline || odoRes.offline) {
    showToast(`Odometer ${formatOdometerDisplay(val)} km saved locally (Offline — Sync Pending)`, "warning");
  } else {
    showToast(`Odometer saved locally — Cloud sync failed (${vehRes.reason || odoRes.reason})`, "warning");
  }
}

function getLatestVehicleOdometer(vehicleId) {
  let highest = 0;
  const targetVeh = userVehicles.find(v => v.id === vehicleId) || activeVehicle;
  if (targetVeh && targetVeh.initialOdometer) {
    highest = Math.max(highest, Number(targetVeh.initialOdometer) || 0);
  }
  if (targetVeh && targetVeh.latestOdometer) {
    highest = Math.max(highest, Number(targetVeh.latestOdometer) || 0);
  }

  carFuelRecords.forEach(r => {
    if ((!vehicleId || r.vehicleId === vehicleId) && Number(r.odometer) > highest) {
      highest = Number(r.odometer);
    }
  });
  carExpensesRecords.forEach(r => {
    if ((!vehicleId || r.vehicleId === vehicleId) && Number(r.odometer) > highest) {
      highest = Number(r.odometer);
    }
  });
  carMaintenanceRecords.forEach(r => {
    if ((!vehicleId || r.vehicleId === vehicleId) && Number(r.serviceOdometer) > highest) {
      highest = Number(r.serviceOdometer);
    }
  });

  return highest;
}

// --------------------------------------------------------------------------
// 11. Ride Earnings Engine (inDrive, Yango, Bykea, Private, Other)
// --------------------------------------------------------------------------
function onEarningsPlatformChange(val) {
  const customGroup = document.getElementById('customPlatformGroup');
  if (customGroup) {
    customGroup.style.display = val === 'Other' ? 'block' : 'none';
  }
}

function calculateNetEarnings() {
  const gross = parseFloat(document.getElementById('earnGross')?.value) || 0;
  const commission = parseFloat(document.getElementById('earnCommission')?.value) || 0;
  const tips = parseFloat(document.getElementById('earnTips')?.value) || 0;

  const net = (gross + tips) - commission;
  const netInput = document.getElementById('earnNet');
  if (netInput) netInput.value = Math.max(0, net);
}

async function saveCarEarningsEntry() {
  if (!currentUser) return;

  const dateVal = document.getElementById('earnDate').value;
  const vehicleId = document.getElementById('earnVehicleSelect').value;
  const platformSelect = document.getElementById('earnPlatformSelect').value;
  const customPlatform = document.getElementById('earnCustomPlatform')?.value.trim();
  const platform = (platformSelect === 'Other' && customPlatform) ? customPlatform : platformSelect;

  const gross = parseFloat(document.getElementById('earnGross').value) || 0;
  const commission = parseFloat(document.getElementById('earnCommission').value) || 0;
  const tips = parseFloat(document.getElementById('earnTips').value) || 0;
  const net = (gross + tips) - commission;
  const ridesCount = parseInt(document.getElementById('earnRidesCount').value, 10) || 1;
  const distance = parseFloat(document.getElementById('earnDistance').value) || 0;
  const paymentMethod = document.getElementById('earnPaymentMethod').value;
  const notes = document.getElementById('earnNotes').value.trim();

  if (!vehicleId) {
    showToast("Please configure or select a vehicle first", "error");
    return;
  }
  if (gross <= 0) {
    showToast("Please enter gross fare amount", "error");
    return;
  }

  const newEarnRecord = {
    id: generateStableCarId('earn'),
    userId: currentUser.uid,
    vehicleId,
    date: dateVal ? new Date(dateVal).toISOString() : new Date().toISOString(),
    platform,
    grossEarnings: gross,
    commission,
    tips,
    netEarnings: net,
    ridesCount,
    distance,
    paymentMethod,
    notes,
    _syncStatus: 'pending',
    _syncError: '',
    updatedAtMs: Date.now(),
    createdAt: new Date().toISOString()
  };

  // Immediate Local Cache update
  carEarningsRecords.unshift(newEarnRecord);
  saveLocalCarData('earnings', carEarningsRecords);
  renderCarEarningsHistory();
  calculateCarMetrics();
  resetCarEarningsForm();

  const syncRes = await syncSingleRecordToCloud('earnings', 'car_earnings', newEarnRecord);
  if (syncRes.ok) {
    showToast(`💰 Rs. ${net.toLocaleString()} earnings saved & synced to cloud!`, "success");
  } else if (syncRes.offline) {
    showToast(`💰 Rs. ${net.toLocaleString()} saved locally (Offline — Sync Pending)`, "warning");
  } else {
    showToast(`💰 Saved locally — Cloud sync failed (${syncRes.reason})`, "warning");
  }
}

function resetCarEarningsForm() {
  document.getElementById('carEarningsForm')?.reset();
  const earnDateInput = document.getElementById('earnDate');
  if (earnDateInput) {
    const now = new Date();
    earnDateInput.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  const ridesInput = document.getElementById('earnRidesCount');
  if (ridesInput) ridesInput.value = 1;
  const customGroup = document.getElementById('customPlatformGroup');
  if (customGroup) customGroup.style.display = 'none';
  if (activeVehicleId) {
    const sel = document.getElementById('earnVehicleSelect');
    if (sel) sel.value = activeVehicleId;
  }
}

async function deleteCarEarningsEntry(earnId) {
  if (!confirm("Are you sure you want to delete this earning entry?")) return;

  carEarningsRecords = carEarningsRecords.filter(r => r.id !== earnId);
  enqueueCarDeleteTombstone('car_earnings', earnId);
  saveLocalCarData('earnings', carEarningsRecords);
  renderCarEarningsHistory();
  calculateCarMetrics();

  if (!currentUser || !navigator.onLine) {
    showToast("Earnings entry deleted locally (Offline — delete queued)", "info");
    return;
  }

  try {
    await withCloudTimeout(
      db.collection('users').doc(currentUser.uid).collection('car_earnings').doc(earnId).delete()
    );
    dequeueCarDeleteTombstone('car_earnings', earnId);
    renderCarSyncStatusUI();
    showToast("Earnings entry deleted & synced", "info");
  } catch (e) {
    carLastSyncError = e?.message || 'Delete failed';
    renderCarSyncStatusUI();
    showToast(`Deleted locally — cloud delete pending (${carLastSyncError})`, "warning");
  }
}

function filterEarningsHistory() {
  renderCarEarningsHistory();
}

function renderCarEarningsHistory() {
  const tbody = document.getElementById('earningsHistoryBody');
  const countBadge = document.getElementById('earnHistoryCount');
  const emptyState = document.getElementById('earningsEmptyState');
  const filter = document.getElementById('earnPlatformFilter')?.value || 'all';

  if (!tbody) return;

  let list = carEarningsRecords.filter(r => !activeVehicleId || r.vehicleId === activeVehicleId);

  if (filter !== 'all') {
    list = list.filter(r => r.platform === filter);
  }

  if (countBadge) countBadge.innerText = `${list.length} Entries`;

  if (list.length === 0) {
    tbody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }
  if (emptyState) emptyState.style.display = 'none';

  tbody.innerHTML = list.map(item => {
    const d = new Date(item.date);
    const dateStr = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    return `
      <tr>
        <td data-label="Date"><strong>${dateStr}</strong>${renderRecordSyncChip(item._syncStatus, item._syncError)}<br><span style="font-size: 0.72rem; color: #94a3b8;">${timeStr}</span></td>
        <td data-label="Platform"><span class="table-badge badge-platform">${escapeHtml(item.platform || 'Ride')}</span></td>
        <td data-label="Rides"><strong>${item.ridesCount || 1}</strong></td>
        <td data-label="Gross">Rs. ${Number(item.grossEarnings).toLocaleString()}</td>
        <td data-label="Commission" style="color: #F87171;">&minus; Rs. ${Number(item.commission || 0).toLocaleString()}</td>
        <td data-label="Tips" style="color: #34D399;">+ Rs. ${Number(item.tips || 0).toLocaleString()}</td>
        <td data-label="Net Profit"><strong style="color: #34D399; font-size: 0.95rem;">Rs. ${Number(item.netEarnings).toLocaleString()}</strong></td>
        <td data-label="Payment"><span style="font-size: 0.75rem; color: #94a3b8;">${escapeHtml(item.paymentMethod || 'Cash')}</span></td>
        <td data-label="Action">
          <button type="button" class="btn-input-scan" style="color: #F87171; border-color: rgba(239, 68, 68, 0.4); padding: 4px 8px;" onclick="deleteCarEarningsEntry('${item.id}')" title="Delete Entry">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

// --------------------------------------------------------------------------
// 12. Dedicated Car Expenses CRUD
// --------------------------------------------------------------------------
function onCarExpenseCategoryChange(val) {
  const customGroup = document.getElementById('customCarExpCategoryGroup');
  if (customGroup) {
    customGroup.style.display = val === 'Other' ? 'block' : 'none';
  }
}

async function saveCarExpenseEntry() {
  if (!currentUser) return;

  const categorySelect = document.getElementById('carExpCategory').value;
  const customCategory = document.getElementById('carExpCustomCategory')?.value.trim();
  const category = (categorySelect === 'Other' && customCategory) ? customCategory : categorySelect;

  const amount = parseFloat(document.getElementById('carExpAmount').value) || 0;
  const dateVal = document.getElementById('carExpDate').value;
  const vehicleId = document.getElementById('carExpVehicleSelect').value;
  const rawCarExpOdo = parseFloat(document.getElementById('carExpOdometer').value);
  const odometer = !isNaN(rawCarExpOdo) && rawCarExpOdo > 0 ? Math.round(rawCarExpOdo * 10) / 10 : 0;
  const notes = document.getElementById('carExpNotes').value.trim();

  if (!vehicleId) {
    showToast("Please configure or select a vehicle first", "error");
    return;
  }
  if (amount <= 0) {
    showToast("Please enter expense amount", "error");
    return;
  }

  const newExpRecord = {
    id: generateStableCarId('exp'),
    userId: currentUser.uid,
    vehicleId,
    category,
    amount,
    date: dateVal ? new Date(dateVal).toISOString() : new Date().toISOString(),
    odometer,
    notes,
    _syncStatus: 'pending',
    _syncError: '',
    updatedAtMs: Date.now(),
    createdAt: new Date().toISOString()
  };

  // Immediate Local Cache update
  carExpensesRecords.unshift(newExpRecord);
  saveLocalCarData('expenses', carExpensesRecords);
  renderCarExpensesHistory();
  calculateCarMetrics();
  resetCarExpenseForm();

  const syncRes = await syncSingleRecordToCloud('expenses', 'car_expenses', newExpRecord);
  if (syncRes.ok) {
    showToast(`Car expense (${category}) saved & synced to cloud!`, "success");
  } else if (syncRes.offline) {
    showToast(`Car expense (${category}) saved locally (Offline — Sync Pending)`, "warning");
  } else {
    showToast(`Saved locally — Cloud sync failed (${syncRes.reason})`, "warning");
  }
}

function resetCarExpenseForm() {
  document.getElementById('carExpenseForm')?.reset();
  const expDateInput = document.getElementById('carExpDate');
  if (expDateInput) {
    const now = new Date();
    expDateInput.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  const customGroup = document.getElementById('customCarExpCategoryGroup');
  if (customGroup) customGroup.style.display = 'none';
  if (activeVehicleId) {
    const sel = document.getElementById('carExpVehicleSelect');
    if (sel) sel.value = activeVehicleId;
  }
}

async function deleteCarExpenseEntry(expId) {
  if (!confirm("Are you sure you want to delete this car expense?")) return;

  carExpensesRecords = carExpensesRecords.filter(r => r.id !== expId);
  enqueueCarDeleteTombstone('car_expenses', expId);
  saveLocalCarData('expenses', carExpensesRecords);
  renderCarExpensesHistory();
  calculateCarMetrics();

  if (!currentUser || !navigator.onLine) {
    showToast("Expense entry deleted locally (Offline — delete queued)", "info");
    return;
  }

  try {
    await withCloudTimeout(
      db.collection('users').doc(currentUser.uid).collection('car_expenses').doc(expId).delete()
    );
    dequeueCarDeleteTombstone('car_expenses', expId);
    renderCarSyncStatusUI();
    showToast("Expense entry deleted & synced", "info");
  } catch (e) {
    carLastSyncError = e?.message || 'Delete failed';
    renderCarSyncStatusUI();
    showToast(`Deleted locally — cloud delete pending (${carLastSyncError})`, "warning");
  }
}

function filterCarExpensesHistory() {
  renderCarExpensesHistory();
}

function renderCarExpensesHistory() {
  const tbody = document.getElementById('carExpensesHistoryBody');
  const countBadge = document.getElementById('carExpHistoryCount');
  const emptyState = document.getElementById('carExpensesEmptyState');
  const filter = document.getElementById('carExpCategoryFilter')?.value || 'all';

  if (!tbody) return;

  let list = carExpensesRecords.filter(r => !activeVehicleId || r.vehicleId === activeVehicleId);

  if (filter !== 'all') {
    list = list.filter(r => r.category === filter);
  }

  if (countBadge) countBadge.innerText = `${list.length} Expenses`;

  if (list.length === 0) {
    tbody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }
  if (emptyState) emptyState.style.display = 'none';

  tbody.innerHTML = list.map(item => {
    const d = new Date(item.date);
    const dateStr = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    return `
      <tr>
        <td data-label="Date"><strong>${dateStr}</strong>${renderRecordSyncChip(item._syncStatus, item._syncError)}<br><span style="font-size: 0.72rem; color: #94a3b8;">${timeStr}</span></td>
        <td data-label="Category"><span class="table-badge" style="background: rgba(168, 85, 247, 0.15); color: #C084FC;">${escapeHtml(item.category || 'Expense')}</span></td>
        <td data-label="Amount"><strong style="color: #F87171;">Rs. ${Number(item.amount).toLocaleString()}</strong></td>
        <td data-label="Odometer">${item.odometer ? item.odometer.toLocaleString() + ' km' : '---'}</td>
        <td data-label="Notes"><span style="font-size: 0.75rem; color: #94a3b8;">${escapeHtml(item.notes || '---')}</span></td>
        <td data-label="Action">
          <button type="button" class="btn-input-scan" style="color: #F87171; border-color: rgba(239, 68, 68, 0.4); padding: 4px 8px;" onclick="deleteCarExpenseEntry('${item.id}')" title="Delete Expense">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

// --------------------------------------------------------------------------
// 13. Maintenance Tracking & Configurable Reminders
// --------------------------------------------------------------------------
async function saveCarMaintenanceEntry() {
  if (!currentUser) return;

  const category = document.getElementById('maintCategory').value;
  const cost = parseFloat(document.getElementById('maintCost').value) || 0;
  const dateVal = document.getElementById('maintDate').value;
  const rawSvcOdo = parseFloat(document.getElementById('maintOdometer').value);
  const serviceOdometer = !isNaN(rawSvcOdo) && rawSvcOdo > 0 ? Math.round(rawSvcOdo * 10) / 10 : 0;
  const rawNextOdo = parseFloat(document.getElementById('maintNextOdometer').value);
  const nextServiceOdometer = !isNaN(rawNextOdo) && rawNextOdo > 0 ? Math.round(rawNextOdo * 10) / 10 : (serviceOdometer + 5000);
  const notes = document.getElementById('maintNotes').value.trim();

  if (!activeVehicleId) {
    showToast("Please configure or select a vehicle first", "error");
    return;
  }
  if (serviceOdometer <= 0) {
    showToast("Please enter service odometer reading", "error");
    return;
  }

  const nowMs = Date.now();
  const newMaintRecord = {
    id: generateStableCarId('maint'),
    userId: currentUser.uid,
    vehicleId: activeVehicleId,
    category,
    cost,
    serviceDate: dateVal || new Date().toISOString().slice(0, 10),
    serviceOdometer,
    nextServiceOdometer,
    notes,
    _syncStatus: 'pending',
    _syncError: '',
    updatedAtMs: nowMs,
    createdAt: new Date().toISOString()
  };

  // Immediate Local Cache update
  carMaintenanceRecords.unshift(newMaintRecord);
  saveLocalCarData('maintenance', carMaintenanceRecords);

  // Auto-record into car_expenses so P&L includes this upkeep
  const autoExp = {
    id: generateStableCarId('exp_maint'),
    userId: currentUser.uid,
    vehicleId: activeVehicleId,
    category: category,
    amount: cost,
    date: dateVal ? new Date(dateVal).toISOString() : new Date().toISOString(),
    odometer: serviceOdometer,
    notes: "Service: " + notes,
    _syncStatus: 'pending',
    _syncError: '',
    updatedAtMs: nowMs,
    createdAt: new Date().toISOString()
  };
  carExpensesRecords.unshift(autoExp);
  saveLocalCarData('expenses', carExpensesRecords);

  renderCarMaintenanceHistory();
  renderCarExpensesHistory();
  calculateCarMetrics();
  updateMaintenanceAlerts();
  resetCarMaintForm();

  const mRes = await syncSingleRecordToCloud('maintenance', 'car_maintenance', newMaintRecord);
  const eRes = await syncSingleRecordToCloud('expenses', 'car_expenses', autoExp);
  if (mRes.ok && eRes.ok) {
    showToast("Maintenance service saved & synced to cloud!", "success");
  } else if (mRes.offline || eRes.offline) {
    showToast("Maintenance saved locally (Offline — Sync Pending)", "warning");
  } else {
    showToast(`Maintenance saved locally — Cloud sync failed (${mRes.reason || eRes.reason})`, "warning");
  }
}

function resetCarMaintForm() {
  document.getElementById('carMaintForm')?.reset();
  const maintDateInput = document.getElementById('maintDate');
  if (maintDateInput) maintDateInput.value = new Date().toISOString().slice(0, 10);
}

async function deleteCarMaintenanceEntry(maintId) {
  if (!confirm("Are you sure you want to delete this maintenance entry?")) return;

  carMaintenanceRecords = carMaintenanceRecords.filter(r => r.id !== maintId);
  enqueueCarDeleteTombstone('car_maintenance', maintId);
  saveLocalCarData('maintenance', carMaintenanceRecords);
  renderCarMaintenanceHistory();
  updateMaintenanceAlerts();

  if (!currentUser || !navigator.onLine) {
    showToast("Maintenance record deleted locally (Offline — delete queued)", "info");
    return;
  }

  try {
    await withCloudTimeout(
      db.collection('users').doc(currentUser.uid).collection('car_maintenance').doc(maintId).delete()
    );
    dequeueCarDeleteTombstone('car_maintenance', maintId);
    renderCarSyncStatusUI();
    showToast("Maintenance record deleted & synced", "info");
  } catch (e) {
    carLastSyncError = e?.message || 'Delete failed';
    renderCarSyncStatusUI();
    showToast(`Deleted locally — cloud delete pending (${carLastSyncError})`, "warning");
  }
}

function renderCarMaintenanceHistory() {
  const tbody = document.getElementById('maintHistoryBody');
  const countBadge = document.getElementById('maintHistoryCount');
  const emptyState = document.getElementById('maintEmptyState');

  if (!tbody) return;

  const list = carMaintenanceRecords.filter(r => !activeVehicleId || r.vehicleId === activeVehicleId);

  if (countBadge) countBadge.innerText = `${list.length} Services`;

  if (list.length === 0) {
    tbody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }
  if (emptyState) emptyState.style.display = 'none';

  tbody.innerHTML = list.map(item => {
    return `
      <tr>
        <td data-label="Date"><strong>${item.serviceDate || '---'}</strong>${renderRecordSyncChip(item._syncStatus, item._syncError)}</td>
        <td data-label="Type"><span class="table-badge" style="background: rgba(56, 189, 248, 0.15); color: #38BDF8;">${escapeHtml(item.category)}</span></td>
        <td data-label="Cost">Rs. ${Number(item.cost || 0).toLocaleString()}</td>
        <td data-label="Service Odo"><span style="font-family: monospace;">${Number(item.serviceOdometer).toLocaleString()} km</span></td>
        <td data-label="Next Due"><span style="font-family: monospace; color: #F59E0B;">${item.nextServiceOdometer ? Number(item.nextServiceOdometer).toLocaleString() + ' km' : '---'}</span></td>
        <td data-label="Notes"><span style="font-size: 0.75rem; color: #94a3b8;">${escapeHtml(item.notes || '---')}</span></td>
        <td data-label="Action">
          <button type="button" class="btn-input-scan" style="color: #F87171; border-color: rgba(239, 68, 68, 0.4); padding: 4px 8px;" onclick="deleteCarMaintenanceEntry('${item.id}')" title="Delete Record">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function updateMaintenanceAlerts() {
  const alertBox = document.getElementById('carMaintenanceAlertBox');
  const alertList = document.getElementById('carAlertItemsList');
  const alertCountBadge = document.getElementById('carAlertCountBadge');
  const remindersContainer = document.getElementById('maintRemindersContainer');

  const currentOdo = getLatestVehicleOdometer(activeVehicleId);

  const standardReminders = [
    { name: 'Engine Oil', interval: 5000, icon: 'fa-oil-can' },
    { name: 'Oil & Air Filter', interval: 5000, icon: 'fa-filter' },
    { name: 'Brake Pads', interval: 20000, icon: 'fa-circle-stop' },
    { name: 'Tyre Rotation / Tread', interval: 15000, icon: 'fa-circle-notch' },
    { name: 'General Tuning & Plugs', interval: 10000, icon: 'fa-wrench' }
  ];

  const alerts = [];
  const reminderCards = [];

  standardReminders.forEach(std => {
    const matches = carMaintenanceRecords.filter(m =>
      (!activeVehicleId || m.vehicleId === activeVehicleId) &&
      m.category && m.category.toLowerCase().includes(std.name.toLowerCase().split(' ')[0])
    );

    let nextDueKm = 0;
    let lastKm = 0;
    if (matches.length > 0) {
      lastKm = matches[0].serviceOdometer || 0;
      nextDueKm = matches[0].nextServiceOdometer || (lastKm + std.interval);
    } else {
      lastKm = activeVehicle?.initialOdometer || 0;
      nextDueKm = lastKm + std.interval;
    }

    const remainingKm = nextDueKm - currentOdo;
    const isOverdue = remainingKm <= 0;
    const isUpcoming = remainingKm > 0 && remainingKm <= 600;

    if (isOverdue) {
      alerts.push({
        title: `${std.name} is OVERDUE by ${Math.abs(remainingKm).toLocaleString()} km!`,
        sub: `Due at ${nextDueKm.toLocaleString()} km (Current: ${currentOdo.toLocaleString()} km)`,
        isOverdue: true
      });
    } else if (isUpcoming) {
      alerts.push({
        title: `${std.name} due soon in ${remainingKm.toLocaleString()} km`,
        sub: `Scheduled for ${nextDueKm.toLocaleString()} km`,
        isOverdue: false
      });
    }

    reminderCards.push(`
      <div class="car-card maint-rem-card">
        <div class="maint-rem-row">
          <div style="display: flex; align-items: center; gap: 10px;">
            <div class="sheet-icon ${isOverdue ? 'bg-purple' : (isUpcoming ? 'bg-gold' : 'bg-cyan')}" style="width: 34px; height: 34px; font-size: 1rem;">
              <i class="fa-solid ${std.icon}"></i>
            </div>
            <div>
              <strong class="car-list-title">${std.name}</strong>
              <span class="car-list-sub">Every ${std.interval.toLocaleString()} km &bull; Last: ${lastKm.toLocaleString()} km</span>
            </div>
          </div>
          <div>
            ${isOverdue
        ? `<span class="table-badge" style="background: rgba(239, 68, 68, 0.2); color: #F87171;"><i class="fa-solid fa-triangle-exclamation"></i> OVERDUE (${Math.abs(remainingKm)} km)</span>`
        : (isUpcoming
          ? `<span class="table-badge badge-partial-tank"><i class="fa-solid fa-bell"></i> DUE SOON (${remainingKm} km)</span>`
          : `<span class="table-badge badge-full-tank"><i class="fa-solid fa-check"></i> OK (${remainingKm.toLocaleString()} km)</span>`
        )
      }
          </div>
        </div>
      </div>
    `);
  });

  if (remindersContainer) {
    remindersContainer.innerHTML = reminderCards.join('');
  }

  if (alerts.length > 0) {
    if (alertBox) alertBox.style.display = 'block';
    if (alertCountBadge) alertCountBadge.innerText = `${alerts.length} alerts`;
    if (alertList) {
      alertList.innerHTML = alerts.map(a => `
        <div class="car-alert-item">
          <div>
            <strong style="color: ${a.isOverdue ? '#F87171' : '#F59E0B'};">${a.title}</strong>
            <span style="display: block; font-size: 0.72rem; color: #94a3b8;">${a.sub}</span>
          </div>
        </div>
      `).join('');
    }
  } else {
    if (alertBox) alertBox.style.display = 'none';
  }
}

// --------------------------------------------------------------------------
// 14. Financial Overview Filter & Main Dashboard KPIs Engine
// --------------------------------------------------------------------------
function setCarOverviewFilter(filter) {
  carOverviewFilter = filter;
  const btnToday = document.getElementById('btnCarOverviewToday');
  const btnMonth = document.getElementById('btnCarOverviewMonth');

  if (filter === 'today') {
    if (btnToday) btnToday.classList.add('active');
    if (btnMonth) btnMonth.classList.remove('active');
  } else {
    if (btnMonth) btnMonth.classList.add('active');
    if (btnToday) btnToday.classList.remove('active');
  }

  calculateCarMetrics();
}

function calculateCarMetrics() {
  const currentOdo = getLatestVehicleOdometer(activeVehicleId);
  const initialOdo = Number(activeVehicle?.initialOdometer) || 0;
  const totalDistance = Math.max(0, Math.round((currentOdo - initialOdo) * 10) / 10);

  const now = new Date();
  const isToday = carOverviewFilter === 'today';
  const matchesOverviewPeriod = (isoDate) => {
    if (!isoDate) return false;
    const d = new Date(isoDate);
    if (isNaN(d.getTime())) return false;
    if (isToday) {
      return d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate();
    }
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  };

  const fuelList = carFuelRecords.filter(r => !activeVehicleId || r.vehicleId === activeVehicleId);
  const earnList = carEarningsRecords.filter(r => !activeVehicleId || r.vehicleId === activeVehicleId);
  const expList = carExpensesRecords.filter(r => !activeVehicleId || r.vehicleId === activeVehicleId);

  const filterEarnings = earnList
    .filter(r => matchesOverviewPeriod(r.date))
    .reduce((sum, r) => sum + (Number(r.netEarnings) || 0), 0);

  const filterRides = earnList
    .filter(r => matchesOverviewPeriod(r.date))
    .reduce((sum, r) => sum + (Number(r.ridesCount) || 1), 0);

  const filterFuelCost = fuelList
    .filter(r => matchesOverviewPeriod(r.date))
    .reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);

  const filterOtherExpenses = expList
    .filter(r => matchesOverviewPeriod(r.date))
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const filterTotalExpenses = filterFuelCost + filterOtherExpenses;
  const filterProfit = filterEarnings - filterTotalExpenses;

  // Efficiency & Distance Metrics
  const totalLitres = fuelList.reduce((sum, r) => sum + (Number(r.litres) || 0), 0);
  const totalFuelCost = fuelList.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);
  const totalOtherExpensesAllTime = expList.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const totalAllTimeExpenses = totalFuelCost + totalOtherExpensesAllTime;

  const effResult = calculateWeightedFuelAverage(activeVehicleId);

  const fuelCostPerKm = totalDistance > 0 && totalFuelCost > 0
    ? (totalFuelCost / totalDistance).toFixed(1)
    : '--';

  const totalCostPerKm = totalDistance > 0 && totalAllTimeExpenses > 0
    ? (totalAllTimeExpenses / totalDistance).toFixed(1)
    : '--';

  let dailyAvgKm = '--';
  let monthlyAvgKm = '--';
  if (fuelList.length > 1) {
    const dated = fuelList.map(r => new Date(r.date).getTime()).filter(t => !isNaN(t));
    if (dated.length > 1) {
      const oldestMs = Math.min(...dated);
      const newestMs = Math.max(...dated);
      const diffDays = Math.max(1, Math.round((newestMs - oldestMs) / (1000 * 60 * 60 * 24)));
      dailyAvgKm = (totalDistance / diffDays).toFixed(1) + ' km/day';
      monthlyAvgKm = ((totalDistance / diffDays) * 30).toFixed(0) + ' km/mo';
    }
  }

  // --- Populate Financial Overview Elements ---
  const el = id => document.getElementById(id);

  if (el('carOverviewEarnings')) el('carOverviewEarnings').innerText = `Rs. ${filterEarnings.toLocaleString()}`;
  if (el('carOverviewRides')) el('carOverviewRides').innerText = `${filterRides} ride${filterRides === 1 ? '' : 's'}`;
  if (el('carOverviewExpenses')) el('carOverviewExpenses').innerText = `Rs. ${filterTotalExpenses.toLocaleString()}`;
  if (el('carOverviewFuel')) el('carOverviewFuel').innerText = `Fuel: Rs. ${filterFuelCost.toLocaleString()}`;

  const profitEl = el('carOverviewProfit');
  if (profitEl) {
    profitEl.innerText = `Rs. ${filterProfit.toLocaleString()}`;
    profitEl.style.color = filterProfit >= 0 ? '#34D399' : '#EF4444';
  }
  const marginLabel = el('carOverviewMargin');
  if (marginLabel) {
    const marginPct = filterEarnings > 0 ? Math.round((filterProfit / filterEarnings) * 100) : 0;
    marginLabel.innerText = `Margin: ${marginPct}%`;
  }

  // Efficiency
  if (el('carAvgEfficiency')) {
    el('carAvgEfficiency').innerText = effResult.hasData ? `${effResult.avgKmPerL} km/L` : 'Insufficient Data';
  }
  if (el('carL100kmSub')) {
    el('carL100kmSub').innerText = effResult.hasData
      ? `${effResult.lPer100km} L / 100 km`
      : 'Requires 2 full refills';
  }
  if (el('carTotalLitres')) el('carTotalLitres').innerText = `${totalLitres.toFixed(1)} L`;
  if (el('carTotalFuelCost')) el('carTotalFuelCost').innerText = `Rs. ${totalFuelCost.toLocaleString()} Total`;

  if (el('carFuelCostPerKm')) el('carFuelCostPerKm').innerText = fuelCostPerKm !== '--' ? `Rs. ${fuelCostPerKm} /km` : 'Rs. -- /km';
  if (el('carTotalCostPerKm')) el('carTotalCostPerKm').innerText = totalCostPerKm !== '--' ? `Rs. ${totalCostPerKm} /km` : 'Rs. -- /km';

  // Distance & Odometer
  if (el('carLatestOdometer')) el('carLatestOdometer').innerText = currentOdo > 0 ? `${currentOdo.toLocaleString()} km` : '-- km';
  if (el('carTotalDistance')) el('carTotalDistance').innerText = `${totalDistance.toLocaleString()} km`;
  if (el('carAvgDailyKm')) el('carAvgDailyKm').innerText = dailyAvgKm;
  if (el('carMonthlyAvgKm')) el('carMonthlyAvgKm').innerText = monthlyAvgKm;
  if (el('carBestWorstAvg')) el('carBestWorstAvg').innerText = effResult.hasData ? `${effResult.bestAvg} / ${effResult.worstAvg} km/L` : '-- / --';

  // Update Hero Odometer badge in header
  if (el('heroCarOdoBadge')) {
    el('heroCarOdoBadge').innerText = currentOdo > 0 ? `${currentOdo.toLocaleString()} km` : '0 km';
  }

  // Render Recent Activity on Dashboard
  renderCarRecentActivity();

  updateMaintenanceAlerts();
}

function renderCarRecentActivity() {
  const container = document.getElementById('carRecentActivityList');
  if (!container) return;

  const activities = [];

  carFuelRecords.forEach(r => {
    if (!activeVehicleId || r.vehicleId === activeVehicleId) {
      activities.push({
        type: 'fuel',
        title: `Petrol Refill (${r.litres}L)`,
        amount: Number(r.totalAmount),
        isExpense: true,
        date: new Date(r.date),
        icon: 'fa-gas-pump',
        iconBg: 'bg-gold'
      });
    }
  });

  carEarningsRecords.forEach(r => {
    if (!activeVehicleId || r.vehicleId === activeVehicleId) {
      activities.push({
        type: 'earning',
        title: `${r.platform || 'Ride'} Earnings (${r.ridesCount || 1} rides)`,
        amount: Number(r.netEarnings),
        isExpense: false,
        date: new Date(r.date),
        icon: 'fa-money-bill-trend-up',
        iconBg: 'bg-emerald'
      });
    }
  });

  carExpensesRecords.forEach(r => {
    if (!activeVehicleId || r.vehicleId === activeVehicleId) {
      activities.push({
        type: 'expense',
        title: `${r.category || 'Car Expense'}`,
        amount: Number(r.amount),
        isExpense: true,
        date: new Date(r.date),
        icon: 'fa-wrench',
        iconBg: 'bg-purple'
      });
    }
  });

  activities.sort((a, b) => b.date - a.date);
  const recent = activities.slice(0, 5);

  if (recent.length === 0) {
    container.innerHTML = '<div style="padding: 14px; font-size: 0.8rem; color: #94a3b8; text-align: center;">No activity recorded yet. Use the Quick Action buttons above to log fuel, earnings, or expenses!</div>';
    return;
  }

  container.innerHTML = recent.map(act => {
    const dStr = act.date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
    const tStr = act.date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const sign = act.isExpense ? '-' : '+';
    const color = act.isExpense ? '#F87171' : '#34D399';

    return `
      <div class="recent-act-row">
        <div class="recent-act-left">
          <div class="sheet-icon ${act.iconBg}" style="width: 32px; height: 32px; font-size: 0.85rem;">
            <i class="fa-solid ${act.icon}"></i>
          </div>
          <div>
            <strong class="car-list-title">${escapeHtml(act.title)}</strong>
            <span class="car-list-sub">${dStr} at ${tStr}</span>
          </div>
        </div>
        <div class="recent-act-right">
          <strong style="font-size: 0.88rem; color: ${color};">${sign} Rs. ${act.amount.toLocaleString()}</strong>
        </div>
      </div>
    `;
  }).join('');
}

// --------------------------------------------------------------------------
// 15. Reports & Analytics Master P&L Statement Engine
// --------------------------------------------------------------------------
function setCarAnalyticsRange(range) {
  carAnalyticsRange = range;
  const pills = document.querySelectorAll('.car-filter-pill');
  pills.forEach(p => {
    if (p.getAttribute('data-range') === range) {
      p.classList.add('active');
    } else {
      p.classList.remove('active');
    }
  });
  renderCarAnalytics();
}

function renderCarAnalytics() {
  const now = new Date();
  let startDate = new Date(0);
  let endDate = new Date(8640000000000000);
  let periodLabel = 'All Time';

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart.getTime() - 86400000);

  if (carAnalyticsRange === 'today') {
    startDate = todayStart;
    periodLabel = 'Today';
  } else if (carAnalyticsRange === 'yesterday') {
    startDate = yesterdayStart;
    endDate = todayStart;
    periodLabel = 'Yesterday';
  } else if (carAnalyticsRange === 'this_week') {
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    startDate = new Date(now.getFullYear(), now.getMonth(), diff);
    periodLabel = 'This Week';
  } else if (carAnalyticsRange === 'this_month') {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    periodLabel = now.toLocaleString('default', { month: 'long', year: 'numeric' });
  } else if (carAnalyticsRange === 'last_month') {
    startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    endDate = new Date(now.getFullYear(), now.getMonth(), 1);
    periodLabel = startDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  } else if (carAnalyticsRange === 'this_year') {
    startDate = new Date(now.getFullYear(), 0, 1);
    periodLabel = `Year ${now.getFullYear()}`;
  }

  const el = id => document.getElementById(id);
  if (el('carPnlPeriodLabel')) el('carPnlPeriodLabel').innerText = `Period: ${periodLabel}`;

  const filterByDate = (arr, dateField = 'date') => arr.filter(r => {
    if (activeVehicleId && r.vehicleId !== activeVehicleId) return false;
    if (!r[dateField]) return false;
    const d = new Date(r[dateField]);
    return d >= startDate && d <= endDate;
  });

  const fuelInRange = filterByDate(carFuelRecords);
  const earnInRange = filterByDate(carEarningsRecords);
  const expInRange = filterByDate(carExpensesRecords);

  const grossFares = earnInRange.reduce((sum, r) => sum + (Number(r.grossEarnings) || 0), 0);
  const commission = earnInRange.reduce((sum, r) => sum + (Number(r.commission) || 0), 0);
  const tips = earnInRange.reduce((sum, r) => sum + (Number(r.tips) || 0), 0);
  const totalNetEarnings = (grossFares + tips) - commission;
  const totalRides = earnInRange.reduce((sum, r) => sum + (Number(r.ridesCount) || 1), 0);

  const fuelCost = fuelInRange.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);
  const maintCost = expInRange
    .filter(r => ['Engine Oil', 'Oil Filter', 'Air Filter', 'Repairs', 'Spare Parts'].includes(r.category))
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const otherExpenses = expInRange
    .filter(r => !['Engine Oil', 'Oil Filter', 'Air Filter', 'Repairs', 'Spare Parts'].includes(r.category))
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const totalExpenses = fuelCost + maintCost + otherExpenses;

  const netProfit = totalNetEarnings - totalExpenses;

  let rangeDistance = 0;
  if (fuelInRange.length > 1) {
    const odoSorted = [...fuelInRange].sort((a, b) => a.odometer - b.odometer);
    rangeDistance = odoSorted[odoSorted.length - 1].odometer - odoSorted[0].odometer;
  }

  if (el('pnlGross')) el('pnlGross').innerText = `Rs. ${grossFares.toLocaleString()}`;
  if (el('pnlCommission')) el('pnlCommission').innerText = `− Rs. ${commission.toLocaleString()}`;
  if (el('pnlTips')) el('pnlTips').innerText = `+ Rs. ${tips.toLocaleString()}`;
  if (el('pnlNetEarnings')) el('pnlNetEarnings').innerText = `Rs. ${totalNetEarnings.toLocaleString()}`;

  if (el('pnlFuelCost')) el('pnlFuelCost').innerText = `Rs. ${fuelCost.toLocaleString()}`;
  if (el('pnlMaintCost')) el('pnlMaintCost').innerText = `Rs. ${maintCost.toLocaleString()}`;
  if (el('pnlOtherExpenses')) el('pnlOtherExpenses').innerText = `Rs. ${otherExpenses.toLocaleString()}`;
  if (el('pnlTotalExpenses')) el('pnlTotalExpenses').innerText = `Rs. ${totalExpenses.toLocaleString()}`;

  const netBadge = el('carPnlNetBadge');
  const netValue = el('carPnlNetValue');
  if (netValue) netValue.innerText = `Rs. ${netProfit.toLocaleString()}`;
  if (netBadge) {
    if (netProfit < 0) {
      netBadge.classList.add('loss');
    } else {
      netBadge.classList.remove('loss');
    }
  }

  if (el('pnlDistance')) el('pnlDistance').innerText = rangeDistance > 0 ? `${rangeDistance.toLocaleString()} km` : '--- km';
  if (el('pnlEarnPerKm')) el('pnlEarnPerKm').innerText = rangeDistance > 0 ? `Rs. ${(totalNetEarnings / rangeDistance).toFixed(1)} /km` : 'Rs. -- /km';
  if (el('pnlCostPerKm')) el('pnlCostPerKm').innerText = rangeDistance > 0 ? `Rs. ${(totalExpenses / rangeDistance).toFixed(1)} /km` : 'Rs. -- /km';
  if (el('pnlProfitPerKm')) el('pnlProfitPerKm').innerText = rangeDistance > 0 ? `Rs. ${(netProfit / rangeDistance).toFixed(1)} /km` : 'Rs. -- /km';

  renderPlatformBars(earnInRange, totalRides);
  renderExpenseCategoryBars(fuelCost, expInRange, totalExpenses);
  if (typeof renderFuelPriceTrendChart === 'function') renderFuelPriceTrendChart();
}

function renderFuelPriceTrendChart() {
  const chartEl = document.getElementById('fuelPriceTrendChart');
  const listEl = document.getElementById('fuelPriceTrendList');
  const badgeEl = document.getElementById('fuelPriceHistoryCount');
  if (!chartEl && !listEl) return;

  const hist = (officialFuelState.history || [])
    .filter(h => h && h.date && Number.isFinite(Number(h.petrolPrice)))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  if (badgeEl) badgeEl.innerText = `${hist.length} Update${hist.length === 1 ? '' : 's'}`;

  if (hist.length === 0) {
    if (chartEl) {
      chartEl.innerHTML = '<div style="padding: 20px; text-align: center; font-size: 0.78rem; color: #94a3b8;">No verified official petrol price updates cached yet. Tap Refresh above when connected.</div>';
    }
    if (listEl) listEl.innerHTML = '';
    return;
  }

  const pts = hist.slice(-14);
  if (chartEl) {
    const W = 520;
    const H = 128;
    const padL = 42, padR = 16, padT = 18, padB = 24;
    const vals = pts.map(p => Number(p.petrolPrice));
    const minP = Math.min(...vals);
    const maxP = Math.max(...vals);
    const span = Math.max(4, maxP - minP);
    const lo = Math.floor(minP - span * 0.2);
    const hi = Math.ceil(maxP + span * 0.2);

    const coords = pts.map((p, idx) => {
      const x = pts.length === 1
        ? (padL + (W - padL - padR) / 2)
        : padL + (idx / (pts.length - 1)) * (W - padL - padR);
      const y = padT + (1 - (Number(p.petrolPrice) - lo) / Math.max(1, hi - lo)) * (H - padT - padB);
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, p };
    });

    const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ');
    const areaPath = `${linePath} L${coords[coords.length - 1].x},${H - padB} L${coords[0].x},${H - padB} Z`;

    chartEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width: 100%; height: auto; display: block;" role="img" aria-label="Official Petrol Price Trend">
        <defs>
          <linearGradient id="fuelGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#F59E0B" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="#F59E0B" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="rgba(148,163,184,0.2)" stroke-dasharray="3 3"/>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(148,163,184,0.25)"/>
        <text x="4" y="${padT + 4}" fill="#94A3B8" font-size="10">Rs.${hi}</text>
        <text x="4" y="${H - padB}" fill="#94A3B8" font-size="10">Rs.${lo}</text>
        ${pts.length > 1 ? `<path d="${areaPath}" fill="url(#fuelGrad)"/>` : ''}
        ${pts.length > 1 ? `<path d="${linePath}" fill="none" stroke="#F59E0B" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
        ${coords.map((c) => `
          <circle cx="${c.x}" cy="${c.y}" r="4.2" fill="#FBBF24" stroke="#0F172A" stroke-width="1.5"/>
          <text x="${c.x}" y="${Math.max(11, c.y - 7)}" text-anchor="middle" fill="#FBBF24" font-size="9.5" font-weight="700">${Number(c.p.petrolPrice).toFixed(2)}</text>
          <text x="${c.x}" y="${H - 6}" text-anchor="middle" fill="#94A3B8" font-size="9">${String(c.p.date).slice(5)}</text>
        `).join('')}
      </svg>
    `;
  }

  if (listEl) {
    const desc = [...hist].reverse().slice(0, 6);
    listEl.innerHTML = desc.map((item) => {
      const basisTxt = item.priceType === 'official_retail_pump' ? 'Official Retail' : 'Ex-Depot Base';
      const safeLink = (item.sourceUrl && /^https:\/\//i.test(item.sourceUrl)) ? item.sourceUrl : 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2';
      return `
        <div class="fuel-trend-item">
          <div class="fuel-trend-item-left">
            <strong>${escapeHtml(item.fuelType || 'Petrol (MS)')} &bull; Effective ${escapeHtml(item.date)}</strong>
            <span style="font-size: 0.69rem; color: #94A3B8;">${escapeHtml(item.sourceName || 'OGRA')} (${basisTxt})${item.dieselPrice ? ` &bull; HSD: Rs. ${Number(item.dieselPrice).toFixed(2)}` : ''}</span>
          </div>
          <div class="fuel-trend-item-right">
            <strong style="color: #FBBF24;">Rs. ${Number(item.petrolPrice).toFixed(2)} /L</strong>
            <a href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" class="official-source-link" title="Open Official OGRA Source"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
          </div>
        </div>
      `;
    }).join('');
  }
}

function renderPlatformBars(earnInRange, totalRides) {
  const container = document.getElementById('platformBarsList');
  const badge = document.getElementById('chartTotalRidesBadge');
  if (badge) badge.innerText = `${totalRides} Total Rides`;
  if (!container) return;

  const platforms = {};
  earnInRange.forEach(r => {
    const p = r.platform || 'Other';
    platforms[p] = (platforms[p] || 0) + (Number(r.netEarnings) || 0);
  });

  const totalRev = Object.values(platforms).reduce((a, b) => a + b, 0);

  if (totalRev === 0) {
    container.innerHTML = '<div style="padding: 10px; font-size: 0.78rem; color: #94a3b8; text-align: center;">No earnings in this period</div>';
    return;
  }

  const colors = ['fill-emerald', 'fill-cyan', 'fill-gold', 'fill-purple', 'fill-rose'];
  let colorIdx = 0;

  container.innerHTML = Object.keys(platforms).map(p => {
    const val = platforms[p];
    const pct = Math.round((val / totalRev) * 100);
    const color = colors[colorIdx % colors.length];
    colorIdx++;

    return `
      <div class="chart-bar-item">
        <div class="chart-bar-labels">
          <span>${escapeHtml(p)} (${pct}%)</span>
          <strong>Rs. ${val.toLocaleString()}</strong>
        </div>
        <div class="chart-bar-track">
          <div class="chart-bar-fill ${color}" style="width: ${pct}%;"></div>
        </div>
      </div>
    `;
  }).join('');
}

function renderExpenseCategoryBars(fuelCost, expInRange, totalExpenses) {
  const container = document.getElementById('expenseBarsList');
  if (!container) return;

  const categories = { 'Petrol / Fuel': fuelCost };
  expInRange.forEach(r => {
    const cat = r.category || 'Other';
    categories[cat] = (categories[cat] || 0) + (Number(r.amount) || 0);
  });

  if (totalExpenses === 0) {
    container.innerHTML = '<div style="padding: 10px; font-size: 0.78rem; color: #94a3b8; text-align: center;">No expenses in this period</div>';
    return;
  }

  const colors = ['fill-gold', 'fill-purple', 'fill-cyan', 'fill-rose', 'fill-emerald'];
  let colorIdx = 0;

  container.innerHTML = Object.keys(categories).map(cat => {
    const val = categories[cat];
    if (val <= 0) return '';
    const pct = Math.round((val / totalExpenses) * 100);
    const color = colors[colorIdx % colors.length];
    colorIdx++;

    return `
      <div class="chart-bar-item">
        <div class="chart-bar-labels">
          <span>${escapeHtml(cat)} (${pct}%)</span>
          <strong>Rs. ${val.toLocaleString()}</strong>
        </div>
        <div class="chart-bar-track">
          <div class="chart-bar-fill ${color}" style="width: ${pct}%;"></div>
        </div>
      </div>
    `;
  }).join('');
}

// --------------------------------------------------------------------------
// 16. Export Car Records to CSV Report
// --------------------------------------------------------------------------
function exportCarAnalyticsCSV() {
  if (!currentUser) return;

  const vehicleName = activeVehicle ? (activeVehicle.name || activeVehicle.model) : 'All_Vehicles';
  const fileName = `SmartFlow_Car_Report_${vehicleName.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;

  let csv = "=== SMARTFLOW CAR EXPENSE & RIDES REPORT ===\r\n";
  csv += `Vehicle: ${activeVehicle ? `${activeVehicle.year} ${activeVehicle.make} ${activeVehicle.model} (${activeVehicle.regNumber || 'No Reg'})` : 'All'}\r\n`;
  csv += `Export Date: ${new Date().toLocaleString()}\r\n\r\n`;

  // 1. Fuel Refills Section
  csv += "--- 1. PETROL REFILL LOG ---\r\n";
  csv += "Date,Litres,Price_Per_Litre_PKR,Total_Amount_PKR,Odometer_km,Full_Tank,Station,Notes\r\n";
  carFuelRecords.forEach(r => {
    csv += `"${r.date}","${r.litres}","${r.pricePerLitre || ''}","${r.totalAmount}","${r.odometer}","${r.isFullTank ? 'YES' : 'NO'}","${(r.station || '').replace(/"/g, '""')}","${(r.notes || '').replace(/"/g, '""')}"\r\n`;
  });
  csv += "\r\n";

  // 2. Ride Earnings Section
  csv += "--- 2. RIDE-HAILING EARNINGS LOG ---\r\n";
  csv += "Date,Platform,Rides_Count,Gross_Earnings_PKR,Commission_PKR,Tips_PKR,Net_Earnings_PKR,Payment_Method,Notes\r\n";
  carEarningsRecords.forEach(r => {
    csv += `"${r.date}","${r.platform}","${r.ridesCount || 1}","${r.grossEarnings}","${r.commission || 0}","${r.tips || 0}","${r.netEarnings}","${r.paymentMethod || ''}","${(r.notes || '').replace(/"/g, '""')}"\r\n`;
  });
  csv += "\r\n";

  // 3. Car Expenses Section
  csv += "--- 3. VEHICLE UPKEEP & EXPENSES LOG ---\r\n";
  csv += "Date,Category,Amount_PKR,Odometer_km,Notes\r\n";
  carExpensesRecords.forEach(r => {
    csv += `"${r.date}","${r.category}","${r.amount}","${r.odometer || ''}","${(r.notes || '').replace(/"/g, '""')}"\r\n`;
  });
  csv += "\r\n";

  // 4. Maintenance Service History
  csv += "--- 4. MAINTENANCE SERVICE LOG ---\r\n";
  csv += "Service_Date,Category,Cost_PKR,Service_Odometer_km,Next_Due_Odometer_km,Notes\r\n";
  carMaintenanceRecords.forEach(r => {
    csv += `"${r.serviceDate}","${r.category}","${r.cost || 0}","${r.serviceOdometer}","${r.nextServiceOdometer || ''}","${(r.notes || '').replace(/"/g, '""')}"\r\n`;
  });

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast("CSV report exported successfully!", "success");
}
