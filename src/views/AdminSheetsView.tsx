import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  Activity,
  ArrowLeft,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  HeartPulse,
  Link2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import {
  addAdminEmailToCloud,
  authorizeWorkspaceSheetsAccess,
  checkIsAuthorizedAdminDetailed,
  clearWorkspaceSheetsAccessToken,
  consumeAdminRedirectResult,
  fetchAllFirebaseBackofficeData,
  getAdminCurrentUser,
  getWorkspaceSheetsAccessToken,
  isAdminSignInInProgress,
  isEmbeddedInAppBrowser,
  isLikelyMobileBrowser,
  isLineInAppBrowser,
  isRunningInsideIframe,
  listAdminEmailsFromCloud,
  loadPublicAnalyticsConfig,
  PRIMARY_ADMIN_EMAILS,
  refreshAdminSessionToken,
  removeAdminEmailFromCloud,
  savePublicAnalyticsConfig,
  signInAdminWithGoogle,
  signOutAdminFirebase,
  subscribeAdminAuth,
  type AdminAuthCheckResult,
  type AdminEmailRecord,
  type PublicAnalyticsConfig,
} from '../services/firebase';
import {
  buildMasterAnalyticsFromFirebase,
  createMasterAnalyticsSpreadsheet,
  DEFAULT_SPREADSHEET_TITLE,
  downloadWorkbookTabAsCsv,
  formatTabAsTsv,
  generateAutoSyncAppsScriptCode,
  isValidAppsScriptWebhookUrl,
  normalizeBrandSpreadsheetTitle,
  parseSpreadsheetIdFromInput,
  pushWorkbookToAppsScript,
  setupAppsScriptHourlyTrigger,
  updateExistingAnalyticsSpreadsheet,
  type MasterAnalyticsWorkbook,
} from '../services/googleSheets';
import { copyToClipboardSafe, formatThaiDateTime } from '../utils/helpers';

interface AdminSheetsViewProps {
  onExitAdmin: () => void;
  onToast: (emoji: string, text: string) => void;
}

type ConfirmAction =
  | { type: 'create'; title: string }
  | {
      type: 'update';
      spreadsheetId: string;
      spreadsheetTitle: string;
      viaAppsScript?: boolean;
    }
  | null;

type SyncStatusBanner = {
  type: 'working' | 'success' | 'error';
  text: string;
  needsOAuthReconnect?: boolean;
} | null;

type AutoSyncIntervalMin = 1 | 3 | 5 | 15 | 60;

function withAdminTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timerId = setTimeout(() => reject(new Error(timeoutMessage)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId !== null) clearTimeout(timerId);
  });
}

const AUTO_SYNC_STORAGE_KEY = 'bhj_admin_auto_sync_v1';

function readAutoSyncSettings(): { enabled: boolean; intervalMin: AutoSyncIntervalMin } {
  try {
    const raw = window.localStorage.getItem(AUTO_SYNC_STORAGE_KEY);
    if (!raw) return { enabled: false, intervalMin: 5 };
    const parsed = JSON.parse(raw) as { enabled?: unknown; intervalMin?: unknown };
    const rawMin = Number(parsed.intervalMin);
    const intervalMin: AutoSyncIntervalMin =
      rawMin === 1 || rawMin === 3 || rawMin === 5 || rawMin === 15 || rawMin === 60
        ? rawMin
        : 5;
    return { enabled: Boolean(parsed.enabled), intervalMin };
  } catch {
    return { enabled: false, intervalMin: 5 };
  }
}

function saveAutoSyncSettings(enabled: boolean, intervalMin: AutoSyncIntervalMin): void {
  try {
    window.localStorage.setItem(
      AUTO_SYNC_STORAGE_KEY,
      JSON.stringify({ enabled, intervalMin })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function AdminSheetsView({ onExitAdmin, onToast }: AdminSheetsViewProps) {
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authCheckSlow, setAuthCheckSlow] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authCheckResult, setAuthCheckResult] = useState<AdminAuthCheckResult | null>(null);
  const [recheckingAuth, setRecheckingAuth] = useState(false);
  const [hasSheetsToken, setHasSheetsToken] = useState(false);
  const authCheckSeqRef = useRef(0);
  const lastHiddenAtRef = useRef<number>(0);

  const [loadingData, setLoadingData] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatusBanner>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [workbook, setWorkbook] = useState<MasterAnalyticsWorkbook | null>(null);
  const [activeTabKey, setActiveTabKey] = useState<string>('overview');
  const [searchQuery, setSearchQuery] = useState('');

  const [config, setConfig] = useState<PublicAnalyticsConfig | null>(null);
  const [sheetInput, setSheetInput] = useState('');
  const [existingSheetTitle, setExistingSheetTitle] = useState(DEFAULT_SPREADSHEET_TITLE);
  const [newSheetTitle, setNewSheetTitle] = useState(DEFAULT_SPREADSHEET_TITLE);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Mind Space • ระบบหลังบ้าน (Admin)';
    return () => {
      document.title = prevTitle;
    };
  }, []);

  const initialAutoSync = useMemo(() => readAutoSyncSettings(), []);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(initialAutoSync.enabled);
  const [autoSyncIntervalMin, setAutoSyncIntervalMin] = useState<AutoSyncIntervalMin>(
    initialAutoSync.intervalMin
  );
  const [autoSyncRunning, setAutoSyncRunning] = useState(false);
  const [lastAutoSyncedAt, setLastAutoSyncedAt] = useState<number | null>(null);
  const [nextAutoSyncAt, setNextAutoSyncAt] = useState<number | null>(null);
  const autoSyncInFlightRef = useRef(false);

  const [appsScriptInput, setAppsScriptInput] = useState('');
  const [savingScriptConfig, setSavingScriptConfig] = useState(false);
  const [syncingViaScript, setSyncingViaScript] = useState(false);
  const [settingHourlyTrigger, setSettingHourlyTrigger] = useState(false);
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const appsScriptCode = useMemo(() => generateAutoSyncAppsScriptCode(), []);

  const [adminList, setAdminList] = useState<AdminEmailRecord[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isMobile = useMemo(() => isLikelyMobileBrowser(), []);
  const isInAppBrowser = useMemo(() => isEmbeddedInAppBrowser(), []);
  const isLineBrowser = useMemo(() => isLineInAppBrowser(), []);
  const canUseRedirectAuth = useMemo(() => !isRunningInsideIframe(), []);
  const isViewingDevPreview = useMemo(
    () => typeof window !== 'undefined' && /^ais-dev-/i.test(window.location.hostname),
    []
  );

  const standaloneAdminUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/?page=admin';
    // Convert private AI Studio dev preview origin (ais-dev-*) to the shared preview origin (ais-pre-*)
    // so invited Gmail admins are not blocked by owner-only dev preview IAP.
    const shareableOrigin = window.location.origin.replace(
      /^(https?:\/\/)ais-dev-/i,
      '$1ais-pre-'
    );
    return `${shareableOrigin}/?page=admin`;
  }, []);

  const lineExternalAdminUrl = useMemo(() => {
    return `${standaloneAdminUrl}&openExternalBrowser=1`;
  }, [standaloneAdminUrl]);

  const refreshAllData = useCallback(async () => {
    setLoadingData(true);
    setErrorBanner(null);
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const fetchTask = Promise.all([
        fetchAllFirebaseBackofficeData(),
        loadPublicAnalyticsConfig(),
        listAdminEmailsFromCloud()
          .then((list) => ({ ok: true as const, list }))
          .catch((err) => ({ ok: false as const, err })),
      ]);
      const guardTask = new Promise<never>((_resolve, reject) => {
        timeoutId = setTimeout(() => {
          reject(
            new Error(
              'การเชื่อมต่อ Firebase ใช้เวลานานเกินไป (อาจเกิดจากพักหน้าจอนานหรือเน็ตสะดุด) กรุณากดปุ่ม "รีเฟรชข้อมูล Firebase" อีกครั้งค่ะ'
            )
          );
        }, 20000);
      });
      const [snapshot, cfg, adminsResult] = await Promise.race([fetchTask, guardTask]);
      const built = buildMasterAnalyticsFromFirebase(snapshot);
      setWorkbook(built);
      setConfig(cfg);
      if (cfg?.spreadsheetUrl) {
        setSheetInput(cfg.spreadsheetUrl);
      }
      if (cfg?.spreadsheetTitle) {
        setExistingSheetTitle(normalizeBrandSpreadsheetTitle(cfg.spreadsheetTitle) || DEFAULT_SPREADSHEET_TITLE);
      }
      if (cfg) {
        setAppsScriptInput(cfg.appsScriptUrl || '');
      }
      // Seamlessly migrate any previously saved legacy "Buddy Heal Jai" title in Firestore to "Mind Space"
      if (cfg?.hadLegacySpreadsheetTitle && (cfg.spreadsheetUrl || cfg.appsScriptUrl)) {
        void savePublicAnalyticsConfig({
          appsScriptUrl: cfg.appsScriptUrl || '',
          spreadsheetId: cfg.spreadsheetId || '',
          spreadsheetUrl: cfg.spreadsheetUrl || '',
          spreadsheetTitle: cfg.spreadsheetTitle || DEFAULT_SPREADSHEET_TITLE,
        }).catch(() => {});
      }
      if (adminsResult.ok) {
        setAdminList(adminsResult.list);
      } else {
        setAdminFeedback({
          type: 'error',
          text: formatAuthOrSheetsError(adminsResult.err, 'ไม่สามารถโหลดรายชื่อแอดมินได้'),
        });
      }
      setHasSheetsToken(Boolean(getWorkspaceSheetsAccessToken()));
    } catch (err) {
      const msg = formatAuthOrSheetsError(err, 'ไม่สามารถดึงข้อมูลจาก Firebase ได้');
      if (msg) setErrorBanner(msg);
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let redirectCheckDone = false;
    let pendingAuthEvent: { received: boolean; user: FirebaseUser | null } = {
      received: false,
      user: null,
    };

    const applyAuthenticatedUser = (user: FirebaseUser | null, toastOnSuccess = false) => {
      if (!active) return;
      const reqSeq = ++authCheckSeqRef.current;
      setAuthUser(user);
      setHasSheetsToken(Boolean(getWorkspaceSheetsAccessToken()));
      if (!user) {
        setIsAuthorized(false);
        setAuthCheckResult(null);
        setAuthChecking(false);
        setWorkbook(null);
        return;
      }
      setAuthChecking(true);
      void checkIsAuthorizedAdminDetailed(user).then((result) => {
        if (!active || authCheckSeqRef.current !== reqSeq) return;
        setAuthCheckResult(result);
        setIsAuthorized(result.authorized);
        setAuthChecking(false);
        if (result.authorized) {
          void refreshAllData();
          if (toastOnSuccess) {
            onToast('✅', 'เข้าสู่ระบบหลังบ้านสำเร็จ ดึงข้อมูลสดจาก Firebase แล้ว');
          }
        }
      });
    };

    const unsub = subscribeAdminAuth((user) => {
      if (!active) return;
      if (isAdminSignInInProgress()) return;
      if (!redirectCheckDone) {
        pendingAuthEvent = { received: true, user };
        return;
      }
      applyAuthenticatedUser(user);
    });

    void consumeAdminRedirectResult()
      .then((res) => {
        if (!active) return;
        redirectCheckDone = true;
        if (res.user) {
          const gotSheets = res.hasSheetsAccess || Boolean(getWorkspaceSheetsAccessToken());
          setHasSheetsToken(gotSheets);
          applyAuthenticatedUser(res.user, res.wasPending);
          if (res.hasSheetsAccess) {
            onToast('📊', 'เชื่อมต่อสิทธิ์ Google Sheets เรียบร้อยแล้ว กดอัปเดตสถิติได้เลย!');
          }
          return;
        }
        if (res.redirectBlockedOrEmpty) {
          setErrorBanner(
            'เบราว์เซอร์บนมือถือจำกัดการเปลี่ยนหน้าล็อกอินอัตโนมัติ กรุณากดปุ่ม "Sign in with Google (แอดมิน)" ด้านล่างแล้วกด "อนุญาต" (Allow) หรือเปิดลิงก์นี้ใน Google Chrome / Safari ค่ะ'
          );
        }
        if (pendingAuthEvent.received) {
          applyAuthenticatedUser(pendingAuthEvent.user);
        } else {
          setAuthChecking(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        redirectCheckDone = true;
        const formatted = formatAuthOrSheetsError(err, 'ไม่สามารถเข้าสู่ระบบ Google บนมือถือได้');
        if (formatted) setErrorBanner(formatted);
        if (pendingAuthEvent.received) {
          applyAuthenticatedUser(pendingAuthEvent.user);
        } else {
          setAuthChecking(false);
        }
      });

    return () => {
      active = false;
      unsub();
    };
  }, [onToast, refreshAllData]);

  // Hard watchdog: guarantee the auth spinner can NEVER spin indefinitely after sleep or stale network
  useEffect(() => {
    if (!authChecking) {
      setAuthCheckSlow(false);
      return;
    }
    const slowTimer = window.setTimeout(() => {
      setAuthCheckSlow(true);
    }, 3500);
    const hardStopTimer = window.setTimeout(() => {
      authCheckSeqRef.current += 1;
      const current = getAdminCurrentUser();
      setAuthUser(current);
      setAuthChecking(false);
      setAuthCheckSlow(false);
      if (current) {
        const lower = (current.email || '').trim().toLowerCase();
        if ((PRIMARY_ADMIN_EMAILS as readonly string[]).includes(lower) && current.emailVerified) {
          setIsAuthorized(true);
          setAuthCheckResult({ authorized: true, checkedEmail: lower });
          void refreshAllData();
        } else {
          setIsAuthorized(false);
          setAuthCheckResult({
            authorized: false,
            reason: 'error',
            checkedEmail: lower,
            errorDetail: 'หมดเวลาการเชื่อมต่อชั่วคราว กรุณากด "ตรวจสอบสิทธิ์อีกครั้ง"',
          });
        }
      } else {
        setIsAuthorized(false);
        setAuthCheckResult(null);
      }
    }, 8000);

    return () => {
      window.clearTimeout(slowTimer);
      window.clearTimeout(hardStopTimer);
    };
  }, [authChecking, refreshAllData]);

  // Auto-recover session token & live data when returning to an idle backoffice tab or reconnecting online
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const recoverAfterIdle = async () => {
      const current = getAdminCurrentUser();
      if (!current) {
        if (authChecking) {
          setAuthChecking(false);
          setIsAuthorized(false);
        }
        return;
      }
      await refreshAdminSessionToken(4500);
      if (isAuthorized) {
        void refreshAllData();
      } else if (authChecking) {
        const reqSeq = ++authCheckSeqRef.current;
        const result = await checkIsAuthorizedAdminDetailed(current, { forceTokenRefresh: false });
        if (authCheckSeqRef.current !== reqSeq) return;
        setAuthUser(current);
        setAuthCheckResult(result);
        setIsAuthorized(result.authorized);
        setAuthChecking(false);
        if (result.authorized) {
          void refreshAllData();
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        lastHiddenAtRef.current = Date.now();
        return;
      }
      const hiddenDuration = lastHiddenAtRef.current > 0 ? Date.now() - lastHiddenAtRef.current : 0;
      if (hiddenDuration >= 2 * 60 * 1000 || authChecking) {
        void recoverAfterIdle();
      }
    };

    const handleOnline = () => {
      void recoverAfterIdle();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [authChecking, isAuthorized, refreshAllData]);

  function formatAuthOrSheetsError(err: unknown, defaultMsg: string): string {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (
      raw.includes('ADMIN_REDIRECT_STARTED') ||
      raw.includes('popup-closed-by-user') ||
      raw.includes('cancelled-popup-request')
    ) {
      return '';
    }
    if (raw.includes('disallowed_useragent')) {
      return 'เบราว์เซอร์ในแอป LINE / Facebook บล็อกการล็อกอิน Google กรุณาคัดลอกลิงก์แล้วเปิดผ่าน Safari หรือ Google Chrome ค่ะ';
    }
    if (raw.includes('auth/argument-error')) {
      return 'ระบบกำลังรีเฟรชการเชื่อมต่อสิทธิ์ กรุณากดปุ่มอีกครั้งค่ะ';
    }
    if (raw.includes('auth/popup-blocked')) {
      return 'เบราว์เซอร์บนมือถือบล็อกหน้าต่างป๊อปอัป กรุณากดปุ่ม "เข้าสู่ระบบ Google แบบเต็มหน้าจอ (สำหรับมือถือ)" หรือเปิดอนุญาตป๊อปอัปใน Safari / Chrome ค่ะ';
    }
    if (raw.includes('auth/unauthorized-domain')) {
      return 'โดเมนนี้ยังไม่ได้รับอนุญาตให้ล็อกอิน Google กรุณาเปิดผ่านลิงก์แอปหลักของระบบค่ะ';
    }
    if (raw.includes('auth/operation-not-supported-in-this-environment')) {
      return 'เบราว์เซอร์หรือโหมดนี้ไม่รองรับการล็อกอิน Google แบบเปลี่ยนหน้า กรุณาเปิดลิงก์ใน Google Chrome หรือ Safari โดยตรงค่ะ';
    }
    if (raw.includes('auth/network-request-failed')) {
      return 'การเชื่อมต่ออินเทอร์เน็ตขัดข้อง กรุณาตรวจสอบสัญญาณแล้วลองใหม่อีกครั้งค่ะ';
    }
    if (raw.includes('access_denied')) {
      return 'บัญชีนี้ยังไม่ได้รับอนุญาตสิทธิ์เชื่อมต่อ Google Sheets โดยตรง (หากเป็นแอดมินที่เพิ่งเพิ่ม ยังสามารถดูสถิติ ดาวน์โหลด CSV/TSV และจัดการแอดมินได้ทันที ส่วนการเขียน Google Sheets โดยตรงต้องให้เจ้าของโปรเจกต์เพิ่ม Gmail นี้ใน OAuth Test Users ก่อนค่ะ)';
    }
    if (raw.includes('TOKEN_EXPIRED_OR_DENIED:')) {
      return raw.replace('TOKEN_EXPIRED_OR_DENIED:', 'สิทธิ์ Google Sheets หมดอายุหรือถูกปฏิเสธ: ');
    }
    if (raw.startsWith('{') && raw.includes('"operationType"')) {
      try {
        const parsed = JSON.parse(raw) as {
          error?: string;
          path?: string;
          operationType?: string;
        };
        const actionLabel =
          parsed.operationType === 'write' || parsed.operationType === 'create'
            ? 'บันทึกข้อมูล'
            : parsed.operationType === 'delete'
              ? 'ลบข้อมูล'
              : 'อ่านข้อมูล';
        return `ไม่สามารถ${actionLabel} (${parsed.path || 'Firestore'}): ${parsed.error || 'สิทธิ์ไม่เพียงพอ'}`;
      } catch {
        // fallback below
      }
    }
    return raw || defaultMsg;
  }

  const handleGoogleAdminSignIn = async (preferRedirect = false) => {
    setErrorBanner(null);
    const reqSeq = ++authCheckSeqRef.current;
    try {
      const res = await signInAdminWithGoogle({ preferRedirect });
      if ('redirected' in res && res.redirected) {
        return;
      }
      if (authCheckSeqRef.current !== reqSeq) return;
      setAuthUser(res.user);
      setHasSheetsToken(res.hasSheetsAccess);
      setAuthChecking(true);
      const result = await checkIsAuthorizedAdminDetailed(res.user);
      if (authCheckSeqRef.current !== reqSeq) return;
      setAuthCheckResult(result);
      setIsAuthorized(result.authorized);
      setAuthChecking(false);
      if (result.authorized) {
        await refreshAllData();
        onToast('✅', 'เข้าสู่ระบบหลังบ้านสำเร็จ ดึงข้อมูลสดจาก Firebase แล้ว');
      }
    } catch (err) {
      setAuthChecking(false);
      const formatted = formatAuthOrSheetsError(err, 'ไม่สามารถเข้าสู่ระบบ Google ได้');
      if (formatted) setErrorBanner(formatted);
    }
  };

  const handleRecheckAuthorization = async () => {
    if (!authUser) return;
    const reqSeq = ++authCheckSeqRef.current;
    setRecheckingAuth(true);
    setErrorBanner(null);
    try {
      const result = await checkIsAuthorizedAdminDetailed(authUser);
      if (authCheckSeqRef.current !== reqSeq) return;
      setAuthCheckResult(result);
      setIsAuthorized(result.authorized);
      if (result.authorized) {
        await refreshAllData();
        onToast('✅', 'ยืนยันสิทธิ์แอดมินสำเร็จ เข้าสู่ระบบหลังบ้านแล้ว');
      } else {
        onToast('⚠️', 'ยังไม่พบสิทธิ์แอดมินของบัญชีนี้บนฐานข้อมูล');
      }
    } finally {
      setRecheckingAuth(false);
    }
  };

  const handleAuthorizeSheets = async (preferRedirect = false) => {
    setErrorBanner(null);
    try {
      await authorizeWorkspaceSheetsAccess({ preferRedirect });
      setHasSheetsToken(true);
      onToast('📊', 'เชื่อมต่อสิทธิ์ Google Sheets & Google Drive เรียบร้อยแล้ว');
    } catch (err) {
      const formatted = formatAuthOrSheetsError(err, 'ไม่สามารถขอสิทธิ์ Google Sheets ได้');
      if (formatted) setErrorBanner(formatted);
    }
  };

  const handleAdminSignOut = async () => {
    authCheckSeqRef.current += 1;
    clearWorkspaceSheetsAccessToken();
    await signOutAdminFirebase();
    setHasSheetsToken(false);
    setIsAuthorized(false);
    setAuthCheckResult(null);
    setWorkbook(null);
    onToast('👋', 'ออกจากระบบหลังบ้านเรียบร้อยแล้ว');
  };

  const executeConfirmedSheetAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    setSyncingSheets(true);
    setErrorBanner(null);

    const candidateScriptUrl = appsScriptInput.trim() || (config?.appsScriptUrl || '').trim();
    const canFallbackToScript = isValidAppsScriptWebhookUrl(candidateScriptUrl);

    try {
      const targetTitle =
        action.type === 'create'
          ? normalizeBrandSpreadsheetTitle(action.title) || DEFAULT_SPREADSHEET_TITLE
          : normalizeBrandSpreadsheetTitle(action.spreadsheetTitle) || DEFAULT_SPREADSHEET_TITLE;

      // For updating an existing sheet: if Apps Script is explicitly chosen (or no OAuth token is active
      // and Apps Script is already connected), sync directly via Apps Script with zero popup blockers!
      const existingToken = getWorkspaceSheetsAccessToken();
      const shouldStartWithAppsScript =
        action.type === 'update' &&
        canFallbackToScript &&
        (action.viaAppsScript || !existingToken);

      let token = existingToken;
      let useAppsScriptPath = shouldStartWithAppsScript;

      if (!useAppsScriptPath && !token) {
        // Request Google Sheets OAuth IMMEDIATELY inside click gesture so browsers never block the popup
        setSyncStatus({
          type: 'working',
          text: 'กำลังขอสิทธิ์เชื่อมต่อ Google Sheets...',
        });
        try {
          token = await authorizeWorkspaceSheetsAccess();
          setHasSheetsToken(true);
        } catch (oauthErr) {
          if (action.type === 'update' && canFallbackToScript) {
            useAppsScriptPath = true;
          } else {
            throw oauthErr;
          }
        }
      }

      // Renew Firebase admin session token if waking from idle, then pull freshest Firestore data
      setSyncStatus({
        type: 'working',
        text: 'กำลังดึงข้อมูลล่าสุดจาก Firebase...',
      });
      await refreshAdminSessionToken(4500);
      const freshSnapshot = await withAdminTimeout(
        fetchAllFirebaseBackofficeData(),
        25_000,
        'ดึงข้อมูลล่าสุดจาก Firebase ใช้เวลานานเกินไป กรุณาลองกดอัปเดตอีกครั้งค่ะ'
      );
      const freshWorkbook = buildMasterAnalyticsFromFirebase(freshSnapshot);
      setWorkbook(freshWorkbook);

      const syncConfigNonFatal = async (payload: {
        appsScriptUrl: string;
        spreadsheetId: string;
        spreadsheetUrl: string;
        spreadsheetTitle: string;
      }) => {
        try {
          await savePublicAnalyticsConfig(payload);
          const refreshedCfg = await loadPublicAnalyticsConfig();
          if (refreshedCfg) {
            setConfig(refreshedCfg);
          }
        } catch (cfgErr) {
          console.warn('Non-fatal analyticsConfig save warning after Sheets update:', cfgErr);
        }
      };

      if (action.type === 'create') {
        setSyncStatus({
          type: 'working',
          text: 'กำลังสร้างไฟล์ Google Sheets ใหม่และเขียนข้อมูลทั้ง 7 แท็บ...',
        });
        const created = await createMasterAnalyticsSpreadsheet(token, targetTitle, freshWorkbook);
        setSheetInput(created.spreadsheetUrl);
        setExistingSheetTitle(created.title);
        await syncConfigNonFatal({
          appsScriptUrl: candidateScriptUrl,
          spreadsheetId: created.spreadsheetId,
          spreadsheetUrl: created.spreadsheetUrl,
          spreadsheetTitle: created.title,
        });
        const doneMsg = `สร้างไฟล์ "${created.title}" และส่งข้อมูลล่าสุดครบทั้ง 7 แท็บเรียบร้อยแล้ว (${formatThaiDateTime(Date.now())})`;
        setSyncStatus({ type: 'success', text: doneMsg });
        setLastAutoSyncedAt(Date.now());
        onToast('🎉', 'สร้าง Google Sheets ใหม่และส่งข้อมูลล่าสุดครบทั้ง 7 แท็บแล้ว!');
        return;
      }

      // action.type === 'update'
      const runAppsScriptUpdate = async () => {
        setSyncStatus({
          type: 'working',
          text: 'กำลังอัปเดตค่าล่าสุดทั้ง 7 แท็บผ่าน Google Apps Script...',
        });
        const res = await pushWorkbookToAppsScript(candidateScriptUrl, freshWorkbook, targetTitle);
        const fallbackUrl =
          config?.spreadsheetUrl ||
          (action.spreadsheetId
            ? `https://docs.google.com/spreadsheets/d/${action.spreadsheetId}/edit`
            : '');
        await syncConfigNonFatal({
          appsScriptUrl: candidateScriptUrl,
          spreadsheetId: action.spreadsheetId || config?.spreadsheetId || '',
          spreadsheetUrl: fallbackUrl,
          spreadsheetTitle: targetTitle,
        });
        const doneMsg = `${res.message} (${freshWorkbook.summary.totalUsers} บัญชี • อัปเดตเมื่อ ${formatThaiDateTime(Date.now())})`;
        setSyncStatus({ type: 'success', text: doneMsg });
        setLastAutoSyncedAt(Date.now());
        onToast('🔄', doneMsg);
      };

      if (useAppsScriptPath) {
        await runAppsScriptUpdate();
        return;
      }

      setSyncStatus({
        type: 'working',
        text: 'กำลังเขียนสถิติล่าสุดทั้ง 7 แท็บลง Google Sheets...',
      });
      try {
        const updated = await updateExistingAnalyticsSpreadsheet(
          token,
          action.spreadsheetId,
          freshWorkbook,
          targetTitle
        );
        setSheetInput(updated.spreadsheetUrl);
        setExistingSheetTitle(updated.title);
        await syncConfigNonFatal({
          appsScriptUrl: candidateScriptUrl,
          spreadsheetId: updated.spreadsheetId,
          spreadsheetUrl: updated.spreadsheetUrl,
          spreadsheetTitle: updated.title,
        });
        const doneMsg = `อัปเดตค่าล่าสุดลง "${updated.title}" สำเร็จ (${updated.updatedCells.toLocaleString()} ช่อง • ${freshWorkbook.summary.totalUsers} บัญชี • ${formatThaiDateTime(Date.now())})`;
        setSyncStatus({ type: 'success', text: doneMsg });
        setLastAutoSyncedAt(Date.now());
        onToast('🔄', doneMsg);
      } catch (writeErr) {
        const msg = writeErr instanceof Error ? writeErr.message : '';
        if (msg.startsWith('TOKEN_EXPIRED_OR_DENIED:')) {
          clearWorkspaceSheetsAccessToken();
          setHasSheetsToken(false);
        }
        if (canFallbackToScript) {
          await runAppsScriptUpdate();
          return;
        }
        if (msg.startsWith('TOKEN_EXPIRED_OR_DENIED:')) {
          const expiredMsg =
            'สิทธิ์ Google Sheets ชั่วคราวหมดอายุ กรุณากดปุ่ม "เชื่อมต่อสิทธิ์ Google Sheets ใหม่" ด้านล่างแล้วกดอัปเดตอีกครั้งค่ะ';
          setErrorBanner(expiredMsg);
          setSyncStatus({ type: 'error', text: expiredMsg, needsOAuthReconnect: true });
          onToast('⚠️', 'สิทธิ์ Google Sheets หมดอายุ กดเชื่อมต่อสิทธิ์ใหม่ได้เลย');
          return;
        }
        throw writeErr;
      }
    } catch (err) {
      const formatted = formatAuthOrSheetsError(err, 'เกิดข้อผิดพลาดระหว่างอัปเดต Google Sheets');
      if (formatted) {
        setErrorBanner(formatted);
        setSyncStatus({
          type: 'error',
          text: formatted,
          needsOAuthReconnect:
            formatted.includes('สิทธิ์') || formatted.includes('ป๊อปอัป') || formatted.includes('หมดอายุ'),
        });
        onToast('⚠️', formatted);
      } else {
        setSyncStatus(null);
      }
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleLinkManualSheet = async () => {
    const id = parseSpreadsheetIdFromInput(sheetInput);
    if (!id) {
      setErrorBanner(
        'กรุณาวางลิงก์ Google Sheets (https://docs.google.com/spreadsheets/d/...) หรือ Spreadsheet ID ที่ถูกต้องค่ะ'
      );
      return;
    }
    setErrorBanner(null);
    const url = `https://docs.google.com/spreadsheets/d/${id}/edit`;
    const normalizedTargetTitle =
      normalizeBrandSpreadsheetTitle(existingSheetTitle || config?.spreadsheetTitle) ||
      DEFAULT_SPREADSHEET_TITLE;
    try {
      await savePublicAnalyticsConfig({
        appsScriptUrl: config?.appsScriptUrl || '',
        spreadsheetId: id,
        spreadsheetUrl: url,
        spreadsheetTitle: normalizedTargetTitle,
      });
      const updatedCfg = await loadPublicAnalyticsConfig();
      setConfig(updatedCfg);
      setSheetInput(url);
      setExistingSheetTitle(updatedCfg?.spreadsheetTitle || normalizedTargetTitle);
      onToast('🔗', 'ผูกลิงก์ Google Sheets เรียบร้อยแล้ว กดอัปเดตสถิติเข้าชีทได้ทันที');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'ไม่สามารถบันทึกลิงก์ได้');
    }
  };

  const linkedSpreadsheetId =
    parseSpreadsheetIdFromInput(sheetInput) || config?.spreadsheetId || '';
  const configuredAppsScriptUrl = (config?.appsScriptUrl || '').trim();
  const hasAppsScriptConfigured = isValidAppsScriptWebhookUrl(configuredAppsScriptUrl);
  const canAutoSyncWithOAuth = hasSheetsToken && Boolean(linkedSpreadsheetId);
  const canRunAutoSync = canAutoSyncWithOAuth || hasAppsScriptConfigured;

  const runSyncNowSilently = useCallback(async () => {
    if (
      autoSyncInFlightRef.current ||
      syncingSheets ||
      syncingViaScript ||
      loadingData ||
      !isAuthorized
    ) {
      return;
    }
    const token = getWorkspaceSheetsAccessToken();
    const canUseOAuthNow = Boolean(token) && Boolean(linkedSpreadsheetId);
    const scriptUrl = (config?.appsScriptUrl || '').trim();
    const canUseScriptNow = isValidAppsScriptWebhookUrl(scriptUrl);

    if (!canUseOAuthNow && !canUseScriptNow) return;

    autoSyncInFlightRef.current = true;
    setAutoSyncRunning(true);
    try {
      const freshSnapshot = await fetchAllFirebaseBackofficeData();
      const freshWorkbook = buildMasterAnalyticsFromFirebase(freshSnapshot);
      setWorkbook(freshWorkbook);

      const targetTitle =
        normalizeBrandSpreadsheetTitle(existingSheetTitle || config?.spreadsheetTitle) ||
        DEFAULT_SPREADSHEET_TITLE;

      if (canUseOAuthNow && token) {
        try {
          await updateExistingAnalyticsSpreadsheet(
            token,
            linkedSpreadsheetId,
            freshWorkbook,
            targetTitle
          );
          setLastAutoSyncedAt(Date.now());
          return;
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg.startsWith('TOKEN_EXPIRED_OR_DENIED:')) {
            clearWorkspaceSheetsAccessToken();
            setHasSheetsToken(false);
            if (canUseScriptNow) {
              await pushWorkbookToAppsScript(scriptUrl, freshWorkbook, targetTitle);
              setLastAutoSyncedAt(Date.now());
              return;
            }
            setAutoSyncEnabled(false);
            saveAutoSyncSettings(false, autoSyncIntervalMin);
            setNextAutoSyncAt(null);
            onToast(
              '⚠️',
              'สิทธิ์ Google Sheets ชั่วคราวหมดอายุ จึงหยุด Auto-Sync ชั่วคราว (กดเชื่อมต่อใหม่หรือใช้ Apps Script 24 ชม.)'
            );
            return;
          }
          throw err;
        }
      }

      if (canUseScriptNow) {
        await pushWorkbookToAppsScript(scriptUrl, freshWorkbook, targetTitle);
        setLastAutoSyncedAt(Date.now());
      }
    } catch (err) {
      console.warn('Auto-sync skipped due to error:', err);
    } finally {
      autoSyncInFlightRef.current = false;
      setAutoSyncRunning(false);
    }
  }, [
    autoSyncIntervalMin,
    config?.appsScriptUrl,
    config?.spreadsheetTitle,
    existingSheetTitle,
    isAuthorized,
    linkedSpreadsheetId,
    loadingData,
    onToast,
    syncingSheets,
    syncingViaScript,
  ]);

  useEffect(() => {
    if (!isAuthorized || !autoSyncEnabled || !canRunAutoSync) {
      setNextAutoSyncAt(null);
      return;
    }

    const intervalMs = autoSyncIntervalMin * 60 * 1000;
    setNextAutoSyncAt(Date.now() + intervalMs);

    const timerId = window.setInterval(() => {
      setNextAutoSyncAt(Date.now() + intervalMs);
      void runSyncNowSilently();
    }, intervalMs);

    return () => {
      window.clearInterval(timerId);
    };
  }, [autoSyncEnabled, autoSyncIntervalMin, canRunAutoSync, isAuthorized, runSyncNowSilently]);

  const handleToggleAutoSync = () => {
    const nextEnabled = !autoSyncEnabled;
    if (nextEnabled && !canRunAutoSync) {
      setErrorBanner(
        'กรุณาเชื่อมต่อสิทธิ์ Google Sheets พร้อมผูกลิงก์ไฟล์ หรือบันทึกลิงก์ Google Apps Script ด้านล่างก่อนเปิดใช้งานอัปเดตอัตโนมัติค่ะ'
      );
      return;
    }
    setErrorBanner(null);
    setAutoSyncEnabled(nextEnabled);
    saveAutoSyncSettings(nextEnabled, autoSyncIntervalMin);
    if (nextEnabled) {
      onToast(
        '⚡',
        `เปิดอัปเดตสถิติอัตโนมัติทุก ${autoSyncIntervalMin} นาทีเรียบร้อยแล้ว กำลังซิงค์รอบแรก...`
      );
      void runSyncNowSilently();
    } else {
      setNextAutoSyncAt(null);
      onToast('⏸️', 'ปิดการอัปเดตอัตโนมัติระหว่างเปิดหน้าหลังบ้านแล้ว');
    }
  };

  const handleChangeAutoSyncInterval = (nextMin: AutoSyncIntervalMin) => {
    setAutoSyncIntervalMin(nextMin);
    saveAutoSyncSettings(autoSyncEnabled, nextMin);
    if (autoSyncEnabled && canRunAutoSync) {
      setNextAutoSyncAt(Date.now() + nextMin * 60 * 1000);
      onToast('⏱️', `ปรับรอบอัปเดตอัตโนมัติเป็นทุก ${nextMin} นาทีแล้ว`);
    }
  };

  const handleSaveAppsScriptUrl = async () => {
    const trimmed = appsScriptInput.trim();
    if (trimmed && !isValidAppsScriptWebhookUrl(trimmed)) {
      setErrorBanner(
        'ลิงก์ Google Apps Script ไม่ถูกต้อง กรุณาวางลิงก์ Web App ที่ขึ้นต้นด้วย https://script.google.com/macros/s/ และลงท้ายด้วย /exec ค่ะ'
      );
      return;
    }
    const fallbackUrl =
      config?.spreadsheetUrl ||
      (linkedSpreadsheetId ? `https://docs.google.com/spreadsheets/d/${linkedSpreadsheetId}/edit` : '');
    if (!trimmed && !fallbackUrl) {
      setErrorBanner('กรุณามีลิงก์ Google Sheets หรือลิงก์ Apps Script อย่างน้อย 1 รายการค่ะ');
      return;
    }

    setSavingScriptConfig(true);
    setErrorBanner(null);
    try {
      await savePublicAnalyticsConfig({
        appsScriptUrl: trimmed,
        spreadsheetId: linkedSpreadsheetId || config?.spreadsheetId || '',
        spreadsheetUrl: fallbackUrl,
        spreadsheetTitle: config?.spreadsheetTitle || 'Mind Space - Backoffice Analytics',
      });
      const updatedCfg = await loadPublicAnalyticsConfig();
      setConfig(updatedCfg);
      setAppsScriptInput(updatedCfg?.appsScriptUrl || '');
      onToast(
        trimmed ? '✅' : '🗑️',
        trimmed
          ? 'บันทึกลิงก์ Apps Script แล้ว ระบบจะอัปเดต Google Sheets ให้อัตโนมัติ 24 ชม. เมื่อผู้ใช้งานบันทึกข้อมูล'
          : 'ล้างการเชื่อมต่อ Apps Script เรียบร้อยแล้ว'
      );
    } catch (err) {
      const formatted = formatAuthOrSheetsError(err, 'ไม่สามารถบันทึกลิงก์ Apps Script ได้');
      if (formatted) setErrorBanner(formatted);
    } finally {
      setSavingScriptConfig(false);
    }
  };

  const handleSyncViaAppsScriptNow = async () => {
    const candidateUrl = appsScriptInput.trim() || configuredAppsScriptUrl;
    if (!isValidAppsScriptWebhookUrl(candidateUrl)) {
      const msg =
        'กรุณาวางลิงก์ Web App จาก Google Apps Script ที่ลงท้ายด้วย /exec ก่อนกดอัปเดตค่ะ';
      setErrorBanner(msg);
      setSyncStatus({ type: 'error', text: msg });
      onToast('⚠️', msg);
      return;
    }
    setSyncingViaScript(true);
    setErrorBanner(null);
    setSyncStatus({
      type: 'working',
      text: 'กำลังดึงข้อมูลล่าสุดจาก Firebase และส่งผ่าน Apps Script...',
    });
    try {
      await refreshAdminSessionToken(4500);
      const freshSnapshot = await withAdminTimeout(
        fetchAllFirebaseBackofficeData(),
        25_000,
        'ดึงข้อมูลล่าสุดจาก Firebase ใช้เวลานานเกินไป กรุณาลองกดอัปเดตอีกครั้งค่ะ'
      );
      const freshWorkbook = buildMasterAnalyticsFromFirebase(freshSnapshot);
      setWorkbook(freshWorkbook);

      const targetTitle =
        normalizeBrandSpreadsheetTitle(existingSheetTitle || config?.spreadsheetTitle) ||
        DEFAULT_SPREADSHEET_TITLE;

      const res = await pushWorkbookToAppsScript(candidateUrl, freshWorkbook, targetTitle);

      if (candidateUrl !== configuredAppsScriptUrl || targetTitle !== config?.spreadsheetTitle) {
        const fallbackUrl =
          config?.spreadsheetUrl ||
          (linkedSpreadsheetId
            ? `https://docs.google.com/spreadsheets/d/${linkedSpreadsheetId}/edit`
            : '');
        try {
          await savePublicAnalyticsConfig({
            appsScriptUrl: candidateUrl,
            spreadsheetId: linkedSpreadsheetId || config?.spreadsheetId || '',
            spreadsheetUrl: fallbackUrl,
            spreadsheetTitle: targetTitle,
          });
          const refreshedCfg = await loadPublicAnalyticsConfig();
          setConfig(refreshedCfg);
          setAppsScriptInput(refreshedCfg?.appsScriptUrl || candidateUrl);
        } catch (cfgErr) {
          console.warn('Non-fatal config save warning after Apps Script sync:', cfgErr);
        }
      }

      const doneMsg = `${res.message} (${freshWorkbook.summary.totalUsers} บัญชี • อัปเดตเมื่อ ${formatThaiDateTime(Date.now())})`;
      setSyncStatus({ type: 'success', text: doneMsg });
      setLastAutoSyncedAt(Date.now());
      onToast('⚡', doneMsg);
    } catch (err) {
      const formatted = formatAuthOrSheetsError(
        err,
        'ไม่สามารถส่งข้อมูลผ่าน Google Apps Script ได้'
      );
      if (formatted) {
        setErrorBanner(formatted);
        setSyncStatus({ type: 'error', text: formatted });
        onToast('⚠️', formatted);
      } else {
        setSyncStatus(null);
      }
    } finally {
      setSyncingViaScript(false);
    }
  };

  const handleEnableHourlyTriggerInSheet = async () => {
    const candidateUrl = appsScriptInput.trim() || configuredAppsScriptUrl;
    if (!isValidAppsScriptWebhookUrl(candidateUrl)) {
      setErrorBanner(
        'กรุณาวางลิงก์ Web App จาก Google Apps Script ที่ลงท้ายด้วย /exec ก่อนเปิดตั้งเวลาทุก 1 ชั่วโมงค่ะ'
      );
      return;
    }
    setSettingHourlyTrigger(true);
    setErrorBanner(null);
    try {
      if (candidateUrl !== configuredAppsScriptUrl) {
        const fallbackUrl =
          config?.spreadsheetUrl ||
          (linkedSpreadsheetId
            ? `https://docs.google.com/spreadsheets/d/${linkedSpreadsheetId}/edit`
            : '');
        await savePublicAnalyticsConfig({
          appsScriptUrl: candidateUrl,
          spreadsheetId: linkedSpreadsheetId || config?.spreadsheetId || '',
          spreadsheetUrl: fallbackUrl,
          spreadsheetTitle: config?.spreadsheetTitle || 'Mind Space - Backoffice Analytics',
        });
        const refreshedCfg = await loadPublicAnalyticsConfig();
        setConfig(refreshedCfg);
        setAppsScriptInput(refreshedCfg?.appsScriptUrl || candidateUrl);
      }
      const res = await setupAppsScriptHourlyTrigger(candidateUrl);
      onToast('⏰', res.message);
    } catch (err) {
      const formatted = formatAuthOrSheetsError(
        err,
        'ไม่สามารถตั้งเวลาอัปเดตทุก 1 ชั่วโมงใน Google Sheets ได้ (กรุณากดเมนู 🔄 Mind Space > เปิดอัปเดตอัตโนมัติทุก 1 ชม. ในชีทโดยตรง)'
      );
      if (formatted) setErrorBanner(formatted);
    } finally {
      setSettingHourlyTrigger(false);
    }
  };

  const refreshAdminListOnly = async () => {
    setAdminBusy(true);
    setAdminFeedback(null);
    try {
      const admins = await listAdminEmailsFromCloud();
      setAdminList(admins);
      onToast('🔄', `อัปเดตรายชื่อแอดมินแล้ว (${PRIMARY_ADMIN_EMAILS.length + admins.filter((a) => !(PRIMARY_ADMIN_EMAILS as readonly string[]).includes(a.email.toLowerCase())).length} บัญชี)`);
    } catch (err) {
      setAdminFeedback({
        type: 'error',
        text: formatAuthOrSheetsError(err, 'ไม่สามารถโหลดรายชื่อแอดมินได้'),
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAddAdminEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawTokens = newAdminEmail
      .split(/[\s,;]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const uniqueEmails = Array.from(new Set(rawTokens));
    if (uniqueEmails.length === 0) {
      setAdminFeedback({
        type: 'error',
        text: 'กรุณากรอกอีเมล Gmail ที่ต้องการเพิ่มเป็นแอดมินก่อนค่ะ',
      });
      return;
    }

    setAdminBusy(true);
    setErrorBanner(null);
    setAdminFeedback(null);
    const addedRecords: AdminEmailRecord[] = [];
    const failedMessages: string[] = [];

    try {
      for (const candidate of uniqueEmails) {
        try {
          const saved = await addAdminEmailToCloud(candidate);
          addedRecords.push(saved);
        } catch (err) {
          failedMessages.push(
            `${candidate}: ${formatAuthOrSheetsError(err, 'ไม่สามารถเพิ่มอีเมลนี้ได้')}`
          );
        }
      }

      if (addedRecords.length > 0) {
        try {
          const refreshed = await listAdminEmailsFromCloud();
          setAdminList(refreshed);
        } catch {
          setAdminList((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            addedRecords.forEach((rec) => byId.set(rec.id, rec));
            return Array.from(byId.values()).sort((a, b) => a.email.localeCompare(b.email));
          });
        }
      }

      if (addedRecords.length > 0 && failedMessages.length === 0) {
        setNewAdminEmail('');
        const emailListText = addedRecords.map((r) => r.email).join(', ');
        setAdminFeedback({
          type: 'success',
          text: `บันทึกสิทธิ์แอดมินให้ ${emailListText} ลง Firebase เรียบร้อยแล้ว สามารถส่งลิงก์หลังบ้านให้เข้าสู่ระบบด้วย Gmail ได้ทันที`,
        });
        onToast('✅', `เพิ่มแอดมิน ${emailListText} เรียบร้อยแล้ว`);
      } else if (addedRecords.length > 0 && failedMessages.length > 0) {
        setNewAdminEmail('');
        setAdminFeedback({
          type: 'error',
          text: `เพิ่มสำเร็จ ${addedRecords.length} บัญชี (${addedRecords.map((r) => r.email).join(', ')}) แต่ไม่สำเร็จ: ${failedMessages.join(' | ')}`,
        });
      } else {
        setAdminFeedback({
          type: 'error',
          text: failedMessages.join(' | ') || 'ไม่สามารถเพิ่มอีเมลแอดมินได้',
        });
      }
    } finally {
      setAdminBusy(false);
    }
  };

  const handleRemoveAdmin = async (record: AdminEmailRecord) => {
    setAdminBusy(true);
    setErrorBanner(null);
    setAdminFeedback(null);
    try {
      await removeAdminEmailFromCloud(record.id);
      const admins = await listAdminEmailsFromCloud();
      setAdminList(admins);
      setAdminFeedback({
        type: 'success',
        text: `นำสิทธิ์แอดมินของ ${record.email} ออกจากระบบ Firebase เรียบร้อยแล้ว`,
      });
      onToast('🗑️', `นำสิทธิ์แอดมินของ ${record.email} ออกแล้ว`);
    } catch (err) {
      setAdminFeedback({
        type: 'error',
        text: formatAuthOrSheetsError(err, 'ไม่สามารถลบสิทธิ์แอดมินได้'),
      });
    } finally {
      setAdminBusy(false);
    }
  };

  const activeTab = useMemo(() => {
    if (!workbook) return null;
    return workbook.tabs.find((t) => t.key === activeTabKey) || workbook.tabs[0];
  }, [workbook, activeTabKey]);

  const filteredRows = useMemo(() => {
    if (!activeTab) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeTab.rows;
    return activeTab.rows.filter((row) =>
      row.some((cell) => String(cell ?? '').toLowerCase().includes(q))
    );
  }, [activeTab, searchQuery]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-16 py-2 sm:py-0 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Mind Space • ระบบหลังบ้าน
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                สถิติสดจาก Firebase เฉพาะบัญชีที่ล็อกอิน (ไม่รวม Guest)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await copyToClipboardSafe(standaloneAdminUrl);
                onToast('📋', 'คัดลอกลิงก์ระบบหลังบ้านเรียบร้อยแล้ว');
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium whitespace-nowrap transition cursor-pointer"
              title="คัดลอกลิงก์ระบบหลังบ้านแยก"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>คัดลอกลิงก์หลังบ้าน</span>
            </button>
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">กลับหน้าเว็บหลัก</span>
              <span className="sm:hidden">หน้าหลัก</span>
            </button>
            {authUser && (
              <button
                type="button"
                onClick={() => void handleAdminSignOut()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-700 hover:text-rose-700 text-xs font-medium whitespace-nowrap transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">ออกจากระบบ</span>
                <span className="sm:hidden">ออก</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-5 sm:space-y-6">
        {errorBanner && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex flex-wrap items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 flex-1 min-w-[200px]">
              <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
              <div className="flex-1 text-xs sm:text-sm leading-relaxed break-words">{errorBanner}</div>
            </div>
            {authUser && isAuthorized && (
              <button
                type="button"
                disabled={loadingData}
                onClick={() => void refreshAllData()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-100 text-rose-800 text-xs font-semibold whitespace-nowrap transition cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                <span>ลองเชื่อมต่อใหม่</span>
              </button>
            )}
          </div>
        )}

        {/* Loading Auth State */}
        {authChecking ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10 text-center space-y-4">
            <RefreshCw className="w-6 h-6 text-slate-400 animate-spin mx-auto" />
            <p className="text-sm text-slate-600">กำลังตรวจสอบสิทธิ์แอดมิน...</p>
            {authCheckSlow && (
              <div className="pt-2 space-y-2.5">
                <p className="text-xs text-slate-500">
                  การเชื่อมต่อใช้เวลานานกว่าปกติ สามารถกดดำเนินการต่อด้านล่างได้ทันที
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      authCheckSeqRef.current += 1;
                      setAuthChecking(false);
                      setAuthCheckSlow(false);
                      void handleGoogleAdminSignIn(false);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    <span>เข้าสู่ระบบด้วย Google ใหม่</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      authCheckSeqRef.current += 1;
                      const current = getAdminCurrentUser();
                      setAuthUser(current);
                      setAuthChecking(false);
                      setAuthCheckSlow(false);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium transition cursor-pointer"
                  >
                    <span>ไปหน้าเข้าสู่ระบบ</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : !authUser ? (
          /* Unauthenticated Admin Login Card */
          <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 space-y-5 mt-2 sm:mt-6 shadow-sm">
            <div className="space-y-2 text-center">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto text-emerald-700">
                <FileSpreadsheet className="w-8 h-8" />
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                เข้าสู่ระบบหลังบ้าน Mind Space
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                ล็อกอินด้วยบัญชี Gmail แอดมิน เพื่อดูสถิติบัญชีที่สมัครใช้งานจริงจาก Firebase สร้าง/อัปเดต Google Sheets ครบทั้ง 7 แท็บ และจัดการรายชื่อแอดมิน
              </p>
            </div>

            {isInAppBrowser && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Smartphone className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs leading-relaxed">
                    <p className="font-bold text-amber-950">
                      กรุณาเปิดลิงก์นี้ใน Safari หรือ Google Chrome
                    </p>
                    <p className="text-amber-900">
                      เบราว์เซอร์ภายในแอป LINE / Facebook / Instagram บล็อกการล็อกอิน Google ตามนโยบายความปลอดภัย กรุณากดปุ่มด้านล่างหรือแตะจุด 3 จุดมุมขวาบนแล้วเลือก &ldquo;เปิดในเบราว์เซอร์เริ่มต้น&rdquo; ค่ะ
                    </p>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  {isLineBrowser && (
                    <a
                      href={lineExternalAdminUrl}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-xs"
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" />
                      <span>เปิดใน Safari / Chrome ทันที</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await copyToClipboardSafe(standaloneAdminUrl);
                      onToast('📋', 'คัดลอกลิงก์แล้ว นำไปวางเปิดใน Safari หรือ Chrome ได้เลย');
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-950 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>คัดลอกลิงก์ไปเปิดใน Safari / Chrome</span>
                  </button>
                </div>
              </div>
            )}

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 space-y-1.5">
              <p className="font-bold text-slate-900">
                ข้อมูลที่จะถูกดึงเข้า Google Sheets (เฉพาะบัญชีที่ล็อกอินเท่านั้น):
              </p>
              <ul className="list-disc list-inside space-y-1 text-slate-600 pl-1">
                <li>Username + Gmail / อีเมลที่สมัคร, PDPA, อุปกรณ์, พลังใจ และวิธีผ่อนคลาย</li>
                <li>ผลประเมินครบชุดพร้อมคำตอบรายข้อ (T-PSS-10 Pre/Post 10 ข้อ, แบบประเมิน 2, 3, วิจัย 5 ข้อ)</li>
                <li>ประวัติเช็กอินอารมณ์รายครั้ง ความสดใส แท็กสถานการณ์ และบันทึกเพิ่มเติม</li>
                <li>Mind Quest 6 เกม, รอบหายใจพุท-โธ, 21-Day Challenge, เควสรายสัปดาห์ และใบรับรอง</li>
                <li>แบบประเมินการใช้งานจริง (UAT) และคำขอปรึกษา/ส่งต่อรายบุคคล</li>
              </ul>
            </div>

            <div className="space-y-2.5">
              {/* Official-style Sign in with Google button */}
              <button
                type="button"
                onClick={() => void handleGoogleAdminSignIn(false)}
                className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold text-sm transition flex items-center justify-center gap-3 shadow-xs hover:shadow-sm active:scale-[0.99] cursor-pointer"
              >
                <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>Sign in with Google (แอดมิน)</span>
              </button>

              {isMobile && canUseRedirectAuth && !isInAppBrowser && (
                <button
                  type="button"
                  onClick={() => void handleGoogleAdminSignIn(true)}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4 shrink-0" />
                  <span>เข้าสู่ระบบ Google แบบเต็มหน้าจอ (สำหรับมือถือ)</span>
                </button>
              )}
            </div>

            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 text-center space-y-2">
              <p className="break-words">
                แอดมินหลัก:{' '}
                <strong className="text-slate-700">{PRIMARY_ADMIN_EMAILS.join(', ')}</strong>
              </p>
              <div className="flex flex-col items-center gap-1.5">
                <p className="text-[11px] text-slate-400 break-all">
                  ลิงก์ระบบหลังบ้านแยก: <span className="font-mono">{standaloneAdminUrl}</span>
                </p>
                {isViewingDevPreview && (
                  <p className="text-[11px] text-amber-700 leading-relaxed max-w-md">
                    ระบบแปลงลิงก์ส่งต่อเป็น Shared Link (<span className="font-mono">ais-pre-...</span>) ให้อัตโนมัติเพื่อให้ Gmail แอดมินท่านอื่นเปิดเข้าได้ค่ะ
                  </p>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await copyToClipboardSafe(standaloneAdminUrl);
                    onToast('📋', 'คัดลอกลิงก์ระบบหลังบ้านเรียบร้อยแล้ว');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium transition cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>คัดลอกลิงก์หลังบ้าน</span>
                </button>
              </div>
            </div>
          </div>
        ) : !isAuthorized ? (
          /* Signed in but not in admin allowlist */
          <div className="max-w-lg mx-auto bg-white border border-rose-200 rounded-xl p-5 sm:p-8 space-y-4 mt-4 sm:mt-8 shadow-xs">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-2 min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  บัญชีนี้ยังไม่มีสิทธิ์เข้าใช้งานระบบหลังบ้าน
                </h2>
                <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-800 break-all">
                  <span className="text-slate-500">อีเมลที่ล็อกอินอยู่:</span>
                  <strong className="font-mono text-slate-950">
                    {authCheckResult?.checkedEmail || authUser.email || 'ไม่ระบุ'}
                  </strong>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words">
                  {authCheckResult?.reason === 'unverified_email'
                    ? 'อีเมลนี้ยังไม่ได้ยืนยันตัวตนกับ Google กรุณายืนยันอีเมลก่อนเข้าใช้งานค่ะ'
                    : authCheckResult?.reason === 'inactive'
                      ? 'สิทธิ์แอดมินของอีเมลนี้ถูกปิดใช้งานอยู่ กรุณาให้แอดมินหลักเพิ่มอีเมลนี้อีกครั้งค่ะ'
                      : authCheckResult?.reason === 'error'
                        ? `ไม่สามารถตรวจสอบสิทธิ์กับฐานข้อมูลได้ชั่วคราว (${authCheckResult.errorDetail || 'กรุณาลองกดตรวจสอบสิทธิ์อีกครั้ง'})`
                        : 'ยังไม่พบอีเมลนี้ในรายชื่อแอดมินบนฐานข้อมูล กรุณาให้แอดมินหลักตรวจสอบตัวสะกดอีเมลให้ตรงกัน 100% (รวมจุด . ในชื่ออีเมล) แล้วกดเพิ่มอีกครั้ง จากนั้นกดปุ่ม "ตรวจสอบสิทธิ์อีกครั้ง" ด้านล่างค่ะ'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={recheckingAuth}
                onClick={() => void handleRecheckAuthorization()}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap transition disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recheckingAuth ? 'animate-spin' : ''}`} />
                <span>{recheckingAuth ? 'กำลังตรวจสอบ...' : 'ตรวจสอบสิทธิ์อีกครั้ง'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleGoogleAdminSignIn(false)}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium whitespace-nowrap transition cursor-pointer"
              >
                เปลี่ยนบัญชี Google แอดมิน
              </button>
              {(authCheckResult?.checkedEmail || authUser.email) && (
                <button
                  type="button"
                  onClick={async () => {
                    const emailToCopy = authCheckResult?.checkedEmail || authUser.email || '';
                    await copyToClipboardSafe(emailToCopy);
                    onToast('📋', `คัดลอกอีเมล ${emailToCopy} เรียบร้อยแล้ว`);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium whitespace-nowrap transition cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>คัดลอกอีเมลนี้</span>
                </button>
              )}
              <button
                type="button"
                onClick={onExitAdmin}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap transition cursor-pointer"
              >
                กลับหน้าเว็บหลัก
              </button>
            </div>
          </div>
        ) : (
          /* Authorized Admin Backoffice Dashboard */
          <>
            {/* Standalone Backoffice URL Bar */}
            <section className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800">
                    ลิงก์ระบบหลังบ้านแยกสำหรับส่งให้แอดมิน (เปิดได้ทั้งมือถือและคอมพิวเตอร์)
                  </p>
                  <p className="text-xs font-mono text-slate-500 truncate">{standaloneAdminUrl}</p>
                  {isViewingDevPreview && (
                    <p className="text-[11px] text-amber-700 mt-0.5 leading-snug">
                      ใช้ลิงก์นี้ส่งให้แอดมินท่านอื่น (ระบบแปลงจากลิงก์ผู้พัฒนา ais-dev เป็นลิงก์แชร์ ais-pre ให้อัตโนมัติแล้วค่ะ)
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 text-xs">
                <span className="text-slate-500 truncate max-w-full">
                  แอดมิน: <strong className="text-slate-800">{authUser.email}</strong>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await copyToClipboardSafe(standaloneAdminUrl);
                    onToast('📋', 'คัดลอกลิงก์ระบบหลังบ้านส่งให้แอดมินท่านอื่นได้ทันที');
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs transition cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>คัดลอกลิงก์หลังบ้าน</span>
                </button>
              </div>
            </section>

            {/* Hero Action Banner: Dedicated Google Sheets Creation & Sync */}
            <section className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-4 sm:p-7 shadow-lg space-y-5 border border-slate-700">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    ดึงข้อมูลสดจาก Firebase • เฉพาะผู้ที่ล็อกอินด้วยอีเมล/Gmail เท่านั้น
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                    <FileSpreadsheet className="w-6 h-6 text-emerald-400 shrink-0" />
                    <span>สร้างและอัปเดต Google Sheets สถิติ Mind Space ครบ 7 แท็บ</span>
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                    สร้างไฟล์ลง Google Drive โดยตรง หรือกดอัปเดตสถิติล่าสุดเข้าไฟล์เดิม ครบทุกบัญชีที่ล็อกอิน: Username + Gmail, PDPA, แบบประเมินทุกชุดพร้อมคำตอบรายข้อ, อารมณ์, Mind Quest 6 เกม, 21-Day Challenge, UAT และคำขอส่งต่อ
                  </p>
                  {workbook && (
                    <p className="text-[11px] text-slate-400">
                      ดึงข้อมูลจาก Firebase ล่าสุดเมื่อ: {formatThaiDateTime(workbook.generatedAt)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={loadingData || syncingSheets}
                    onClick={() => void refreshAllData()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold whitespace-nowrap transition disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                    <span>รีเฟรชข้อมูล Firebase</span>
                  </button>

                  {!hasSheetsToken ? (
                    <button
                      type="button"
                      disabled={syncingSheets}
                      onClick={() => void handleAuthorizeSheets(false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-sky-400 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap transition shadow-sm cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>เชื่อมต่อสิทธิ์ Google Sheets</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/20 text-emerald-300 text-xs font-semibold whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>สิทธิ์ Google Sheets พร้อม</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Main Action Buttons Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {/* Card 1: Create New Google Sheet */}
                <div className="bg-slate-800/95 border-2 border-emerald-500/40 rounded-xl p-5 flex flex-col justify-between gap-3 shadow-sm hover:border-emerald-400 transition">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                        <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                        สร้าง Google Sheets ใหม่
                      </span>
                      <span className="text-[11px] bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 rounded-md font-medium">
                        7 แท็บละเอียดครบชุด
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      ตั้งชื่อไฟล์แล้วกดปุ่มด้านล่าง ระบบจะสร้าง Google Sheets ใน Google Drive ของคุณพร้อมผูกเป็นไฟล์หลักให้อัตโนมัติ
                    </p>
                    <input
                      type="text"
                      value={newSheetTitle}
                      onChange={(e) => setNewSheetTitle(e.target.value)}
                      placeholder="ตั้งชื่อไฟล์ Google Sheets"
                      className="w-full rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={syncingSheets}
                    onClick={() => {
                      if (!workbook && !loadingData) {
                        void refreshAllData();
                      }
                      setConfirmAction({
                        type: 'create',
                        title:
                          newSheetTitle.trim() ||
                          'Mind Space - สถิติบัญชีผู้ใช้งานทั้งหมด (Live Firebase)',
                      });
                    }}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-600 to-teal-600 hover:from-emerald-600 hover:via-emerald-700 hover:to-teal-700 text-white font-bold text-xs sm:text-sm shadow-md hover:shadow-lg transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
                  >
                    <FileSpreadsheet className="w-5 h-5 shrink-0" />
                    <span>
                      {syncingSheets ? 'กำลังเขียนข้อมูลลงชีท...' : 'สร้าง Google Sheets ใหม่ทันที'}
                    </span>
                  </button>
                </div>

                {/* Card 2: Existing Google Sheet Link & Sync */}
                <div className="bg-slate-800/95 border border-slate-700 rounded-xl p-5 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
                        <RefreshCw className="w-4 h-4 text-sky-400" />
                        อัปเดตสถิติเข้า Google Sheets เดิม
                      </span>
                      {config?.spreadsheetUrl && (
                        <a
                          href={config.spreadsheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] bg-sky-500/20 text-sky-300 hover:text-white px-2 py-0.5 rounded-md font-medium inline-flex items-center gap-1 transition"
                        >
                          <span>เปิดดูไฟล์</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-slate-300">
                      {config?.spreadsheetUrl
                        ? `ไฟล์ที่เชื่อมต่ออยู่: ${normalizeBrandSpreadsheetTitle(config.spreadsheetTitle) || DEFAULT_SPREADSHEET_TITLE}`
                        : 'วางลิงก์ Google Sheets ที่ต้องการเขียนทับด้วยสถิติล่าสุดจาก Firebase'}
                    </p>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={sheetInput}
                        onChange={(e) => setSheetInput(e.target.value)}
                        placeholder="วาง URL หรือ Spreadsheet ID..."
                        className="flex-1 min-w-0 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
                      />
                      <button
                        type="button"
                        disabled={syncingSheets || !sheetInput.trim()}
                        onClick={() => void handleLinkManualSheet()}
                        className="px-3 py-2 rounded-lg border border-slate-600 bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold whitespace-nowrap transition disabled:opacity-50 inline-flex items-center cursor-pointer"
                        title="บันทึกการผูกลิงก์"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline ml-1">ผูกลิงก์</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={existingSheetTitle}
                      onChange={(e) => setExistingSheetTitle(e.target.value)}
                      placeholder="ชื่อไฟล์ Google Sheets (เปลี่ยนชื่อไฟล์ให้อัตโนมัติเมื่ออัปเดต)"
                      className="w-full rounded-lg border border-slate-600/80 bg-slate-900/90 px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={syncingSheets || syncingViaScript}
                      onClick={() => {
                        const targetId =
                          parseSpreadsheetIdFromInput(sheetInput) || config?.spreadsheetId || '';
                        const targetScript =
                          appsScriptInput.trim() || configuredAppsScriptUrl;
                        const hasValidScript = isValidAppsScriptWebhookUrl(targetScript);
                        if (!targetId && !hasValidScript) {
                          const msg =
                            'กรุณาวางลิงก์ Google Sheets ในช่องด้านบน (หรือกดปุ่ม "สร้าง Google Sheets ใหม่ทันที" ฝั่งซ้าย) ก่อนกดอัปเดตค่ะ';
                          setErrorBanner(msg);
                          setSyncStatus({ type: 'error', text: msg });
                          onToast('⚠️', 'กรุณาวางลิงก์ Google Sheets ก่อนกดอัปเดต');
                          return;
                        }
                        setErrorBanner(null);
                        setConfirmAction({
                          type: 'update',
                          spreadsheetId: targetId,
                          spreadsheetTitle:
                            normalizeBrandSpreadsheetTitle(
                              existingSheetTitle || config?.spreadsheetTitle
                            ) || DEFAULT_SPREADSHEET_TITLE,
                          viaAppsScript: !targetId && hasValidScript,
                        });
                      }}
                      className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-4 h-4 shrink-0 ${syncingSheets || syncingViaScript ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {syncingSheets || syncingViaScript
                          ? 'กำลังดึงและอัปเดตค่าล่าสุด...'
                          : 'อัปเดตค่าล่าสุดเข้า Google Sheets นี้'}
                      </span>
                    </button>

                    {config?.spreadsheetUrl && (
                      <a
                        href={config.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs sm:text-sm shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer"
                        title="เปิด Google Sheets ในแท็บใหม่"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span className="hidden sm:inline">เปิดชีท</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Inline Live Sync Status Banner right below the action cards */}
              {syncStatus && (
                <div
                  className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 text-xs ${
                    syncStatus.type === 'success'
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                      : syncStatus.type === 'working'
                        ? 'bg-sky-500/15 border-sky-400/40 text-sky-100'
                        : 'bg-rose-500/15 border-rose-400/40 text-rose-100'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    {syncStatus.type === 'working' ? (
                      <RefreshCw className="w-4 h-4 text-sky-300 animate-spin shrink-0 mt-0.5" />
                    ) : syncStatus.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                    )}
                    <span className="leading-relaxed break-words">{syncStatus.text}</span>
                  </div>
                  {syncStatus.needsOAuthReconnect && (
                    <button
                      type="button"
                      onClick={() => void handleAuthorizeSheets(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap transition cursor-pointer shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>เชื่อมต่อสิทธิ์ Google Sheets ใหม่</span>
                    </button>
                  )}
                </div>
              )}

              {/* Active Sheet Banner if exists */}
              {config?.spreadsheetUrl && (
                <div className="p-3.5 bg-emerald-950/60 border border-emerald-500/40 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-slate-300">Google Sheets ปัจจุบัน:</span>
                    <strong className="text-white truncate max-w-xs sm:max-w-md">
                      {normalizeBrandSpreadsheetTitle(config.spreadsheetTitle) ||
                        DEFAULT_SPREADSHEET_TITLE}
                    </strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (config.spreadsheetUrl) {
                          await copyToClipboardSafe(config.spreadsheetUrl);
                          onToast('📋', 'คัดลอกลิงก์ Google Sheets เรียบร้อยแล้ว');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-[11px] font-medium transition cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>คัดลอกลิงก์</span>
                    </button>
                    <a
                      href={config.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition shadow-xs cursor-pointer"
                    >
                      <span>เปิดดู Google Sheets</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}

              {/* Automatic Sync Panel: In-App Timer + 24/7 Apps Script Webhook */}
              <div className="bg-slate-900/75 border border-slate-700 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-slate-700/80">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                      <h3 className="text-sm font-bold text-white">
                        อัปเดตสถิติ Google Sheets อัตโนมัติ (ขณะเปิดหน้านี้ &amp; ตลอด 24 ชม.)
                      </h3>
                      {autoSyncEnabled && canRunAutoSync && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          {autoSyncRunning ? 'กำลังอัปเดต...' : `ทำงานทุก ${autoSyncIntervalMin} นาที`}
                        </span>
                      )}
                      {hasAppsScriptConfigured && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[11px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          พร้อมอัปเดต 24 ชม. (Apps Script)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      เลือกให้ระบบหลังบ้านซิงค์สถิติเข้าชีทอัตโนมัติตามรอบเวลา หรือเชื่อมต่อ Google Apps Script เพื่อให้ชีทอัปเดตเองทันทีที่ผู้ใช้งานบันทึกข้อมูล แม้จะปิดหน้าหลังบ้านไว้
                    </p>
                  </div>

                  {/* Mode 1: In-App Auto-Sync Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-xs text-slate-200">
                      <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>รอบ:</span>
                      <select
                        value={autoSyncIntervalMin}
                        onChange={(e) =>
                          handleChangeAutoSyncInterval(Number(e.target.value) as AutoSyncIntervalMin)
                        }
                        aria-label="เลือกรอบเวลาอัปเดตอัตโนมัติ"
                        className="bg-slate-900 text-white border border-slate-600 rounded px-1.5 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-amber-400"
                      >
                        <option value={1}>ทุก 1 นาที</option>
                        <option value={3}>ทุก 3 นาที</option>
                        <option value={5}>ทุก 5 นาที</option>
                        <option value={15}>ทุก 15 นาที</option>
                        <option value={60}>ทุก 60 นาที (1 ชม.)</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleAutoSync}
                      className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        autoSyncEnabled && canRunAutoSync
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                          : 'bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-600'
                      }`}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${autoSyncRunning ? 'animate-spin' : ''}`} />
                      <span>
                        {autoSyncEnabled && canRunAutoSync
                          ? 'เปิด Auto-Sync อยู่ (คลิกเพื่อปิด)'
                          : 'เปิด Auto-Sync หน้านี้'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Status line for In-App Auto-Sync */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {!canRunAutoSync ? (
                      <span className="text-amber-300">
                        * เพื่อเริ่มใช้ Auto-Sync: กรุณากด &ldquo;เชื่อมต่อสิทธิ์ Google Sheets&rdquo; + ผูกชีท หรือวางลิงก์ Apps Script ด้านล่างก่อนค่ะ
                      </span>
                    ) : (
                      <span>
                        ช่องทางอัตโนมัติที่พร้อมใช้งาน:{' '}
                        <strong className="text-white">
                          {canAutoSyncWithOAuth && hasAppsScriptConfigured
                            ? 'Google Sheets API + Apps Script (สำรองอัตโนมัติ)'
                            : canAutoSyncWithOAuth
                              ? 'Google Sheets API (ระหว่างเปิดหน้านี้)'
                              : 'Google Apps Script (ไม่ต้องต่อ Token)'}
                        </strong>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-slate-400">
                    {lastAutoSyncedAt && (
                      <span>อัปเดตอัตโนมัติล่าสุด: {formatThaiDateTime(lastAutoSyncedAt)}</span>
                    )}
                    {autoSyncEnabled && nextAutoSyncAt && canRunAutoSync && (
                      <span>รอบถัดไป: {formatThaiDateTime(nextAutoSyncAt)}</span>
                    )}
                  </div>
                </div>

                {/* Mode 2: 24/7 Apps Script Webhook + 1-Hour Trigger (No Backoffice Tab Needed) */}
                <div className="rounded-xl bg-slate-800/80 border border-slate-700/90 p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                        <span>อัปเดตอัตโนมัติทุกๆ 1 ชม. &amp; เรียลไทม์ 24 ชม. โดยไม่ต้องเปิดหน้าหลังบ้าน</span>
                      </p>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        ติดตั้งโค้ด Apps Script ครั้งเดียว: (1) ชีทจะรับข้อมูลทันทีที่ผู้ใช้บันทึกบนเว็บ และ (2) Google Sheets จะตั้งเวลาคำนวณและอัปเดตหน้า <strong className="text-white">ภาพรวม_Overview</strong> ใหม่ให้อัตโนมัติ <strong className="text-emerald-300">ทุกๆ 1 ชั่วโมง</strong> แม้ปิดคอมพิวเตอร์และไม่เปิดหน้าหลังบ้านเลย
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowScriptGuide((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-600 bg-slate-900/80 hover:bg-slate-700 text-sky-200 text-[11px] font-semibold whitespace-nowrap transition cursor-pointer shrink-0 self-start sm:self-center"
                    >
                      <span>{showScriptGuide ? 'ซ่อนวิธีติดตั้ง & โค้ด' : 'วิธีติดตั้ง & คัดลอกโค้ด (ทำครั้งเดียว)'}</span>
                      {showScriptGuide ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="flex flex-col lg:flex-row gap-2">
                    <input
                      type="url"
                      value={appsScriptInput}
                      onChange={(e) => setAppsScriptInput(e.target.value)}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className="flex-1 min-w-0 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400 font-mono"
                    />
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={savingScriptConfig || syncingViaScript || settingHourlyTrigger}
                        onClick={() => void handleSaveAppsScriptUrl()}
                        className="min-h-[38px] px-3.5 py-2 rounded-lg border border-slate-600 bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold whitespace-nowrap transition disabled:opacity-50 cursor-pointer"
                      >
                        {savingScriptConfig ? 'กำลังบันทึก...' : 'บันทึกลิงก์'}
                      </button>
                      <button
                        type="button"
                        disabled={
                          syncingViaScript ||
                          syncingSheets ||
                          settingHourlyTrigger ||
                          !isValidAppsScriptWebhookUrl(appsScriptInput.trim() || configuredAppsScriptUrl)
                        }
                        onClick={() => void handleSyncViaAppsScriptNow()}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap transition disabled:opacity-50 cursor-pointer"
                      >
                        <Zap className={`w-3.5 h-3.5 ${syncingViaScript ? 'animate-pulse' : ''}`} />
                        <span>{syncingViaScript ? 'กำลังส่ง 7 แท็บ...' : 'อัปเดตผ่าน Apps Script ทันที'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          settingHourlyTrigger ||
                          syncingViaScript ||
                          !isValidAppsScriptWebhookUrl(appsScriptInput.trim() || configuredAppsScriptUrl)
                        }
                        onClick={() => void handleEnableHourlyTriggerInSheet()}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap transition disabled:opacity-50 cursor-pointer"
                        title="สั่งให้ Google Sheets ตั้งเวลาอัปเดตภาพรวมอัตโนมัติทุกๆ 1 ชั่วโมงบนเซิร์ฟเวอร์ Google"
                      >
                        <Clock className={`w-3.5 h-3.5 ${settingHourlyTrigger ? 'animate-spin' : ''}`} />
                        <span>
                          {settingHourlyTrigger
                            ? 'กำลังตั้งเวลา...'
                            : 'เปิดอัปเดตทุก 1 ชม. ในชีท'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {showScriptGuide && (
                    <div className="rounded-lg bg-slate-950/90 border border-slate-700 p-3.5 space-y-3 text-xs text-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-emerald-300">
                          ขั้นตอนติดตั้งใน Google Sheets (ใช้เวลา 1 นาที ทำครั้งเดียว):
                        </p>
                        <button
                          type="button"
                          onClick={async () => {
                            await copyToClipboardSafe(appsScriptCode);
                            onToast('📋', 'คัดลอกโค้ด Apps Script เรียบร้อยแล้ว นำไปวางใน Google Sheets ได้เลย');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>คัดลอกโค้ด Apps Script (Code.gs)</span>
                        </button>
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300 leading-relaxed pl-1">
                        <li>
                          เปิดไฟล์ Google Sheets ที่ต้องการ แล้วไปที่เมนู <strong className="text-white">ส่วนขยาย (Extensions) &gt; Apps Script</strong>
                        </li>
                        <li>
                          ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดที่คัดลอกด้านล่างลงไป จากนั้นกดบันทึก (<strong className="text-white">Ctrl+S</strong>)
                        </li>
                        <li>
                          กด <strong className="text-white">ทำให้ใช้งานได้ (Deploy) &gt; การทำให้ใช้งานได้รายการใหม่</strong> เลือกประเภท <strong className="text-white">เว็บแอป (Web app)</strong> &bull; ดำเนินการในชื่อ <strong className="text-white">ฉัน (Me)</strong> &bull; ผู้ที่มีสิทธิ์เข้าถึง <strong className="text-white">ทุกคน (Anyone)</strong> (หากอัปเดตโค้ดใหม่ให้เลือก <em>จัดการการทำให้ใช้งานได้ &gt; เวอร์ชันใหม่</em>)
                        </li>
                        <li>
                          นำ URL ที่ลงท้ายด้วย <span className="font-mono text-sky-300">/exec</span> มาวางในช่องด้านบน กด <strong className="text-white">บันทึกลิงก์</strong> &gt; <strong className="text-white">อัปเดตผ่าน Apps Script ทันที</strong> &gt; แล้วกด <strong className="text-emerald-300">เปิดอัปเดตทุก 1 ชม. ในชีท</strong> (หรือรีเฟรช Google Sheets แล้วกดเมนู <strong className="text-white">🔄 Mind Space &gt; เปิดอัปเดตอัตโนมัติทุก 1 ชม.</strong>)
                        </li>
                      </ol>
                      <pre className="max-h-52 overflow-auto rounded-lg bg-slate-900 border border-slate-800 p-3 text-[11px] font-mono text-slate-300 leading-relaxed whitespace-pre">
                        {appsScriptCode}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* KPI Cards (Strictly Logged-In Accounts Only) */}
            {workbook && (
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>บัญชีที่ล็อกอินทั้งหมด</span>
                    <Users className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums">
                    {workbook.summary.totalUsers}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Gmail: {workbook.summary.gmailUsers} • @bcn.ac.th: {workbook.summary.bcnUsers}
                    {workbook.summary.gmailLinkedUsers > 0
                      ? ` (ผูก Gmail ${workbook.summary.gmailLinkedUsers})`
                      : ''}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>ยินยอม PDPA &amp; กิจกรรมฮีลใจ</span>
                    <ShieldCheck className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums">
                    {workbook.summary.pdpaAcceptedCount} / {workbook.summary.totalUsers}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    PDPA {workbook.summary.pdpaConsentRatePct}% • ฮีลใจรวม{' '}
                    {workbook.summary.totalHealingActivities} ครั้ง
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>T-PSS-10 (Pre → Post &amp; ผลต่าง)</span>
                    <Brain className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums">
                    {workbook.summary.avgPreStress ?? '-'} → {workbook.summary.avgPostStress ?? '-'}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    ผลต่างเฉลี่ย:{' '}
                    {workbook.summary.avgStressReduction !== null
                      ? `${workbook.summary.avgStressReduction > 0 ? '-' : '+'}${Math.abs(workbook.summary.avgStressReduction)} คะแนน`
                      : '-'}{' '}
                    ({workbook.summary.pairedPrePostCount} คู่)
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>ความสดใส, Mind Quest &amp; 21 วัน</span>
                    <HeartPulse className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums">
                    {workbook.summary.avgMoodBrightness ?? '-'} / 5.00
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    เช็กอินอารมณ์ {workbook.summary.totalMoodLogs} • ผ่าน 6 เกม{' '}
                    {workbook.summary.mindQuestFullCompleteCount} • ใบรับรอง 21 วัน{' '}
                    {workbook.summary.certUnlockedCount}
                  </p>
                </div>
              </section>
            )}

            {/* Device & Browser Quick Distribution (Logged-in accounts only) */}
            {workbook &&
              (workbook.summary.deviceBreakdown.length > 0 ||
                workbook.summary.browserBreakdown.length > 0) && (
                <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <Smartphone className="w-4 h-4 text-slate-500" />
                      <span>อุปกรณ์ของบัญชีที่ล็อกอิน</span>
                    </div>
                    <div className="space-y-1.5">
                      {workbook.summary.deviceBreakdown.map((item) => (
                        <div key={item.label} className="flex items-center justify-between text-xs">
                          <span className="text-slate-700">{item.label}</span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {item.count} บัญชี
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <Activity className="w-4 h-4 text-slate-500" />
                      <span>เบราว์เซอร์และกลุ่มเฝ้าระวังความเครียด</span>
                    </div>
                    <div className="space-y-1.5">
                      {workbook.summary.browserBreakdown.map((item) => (
                        <div key={item.label} className="flex items-center justify-between text-xs">
                          <span className="text-slate-700">{item.label}</span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {item.count} บัญชี
                          </span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-100">
                        <span className="text-rose-700 font-medium">
                          บัญชีที่มีระดับความเครียดสูง (ต้องเฝ้าระวัง)
                        </span>
                        <span className="font-bold text-rose-700 tabular-nums">
                          {workbook.summary.highRiskCount} บัญชี
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

            {/* Admin Allowlist Management (Prominent & Live Firestore-Backed) */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      จัดการสิทธิ์แอดมิน (เพิ่ม / ลบ Gmail ผู้ดูแลระบบหลังบ้าน)
                    </h3>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold tabular-nums">
                      ทั้งหมด{' '}
                      {PRIMARY_ADMIN_EMAILS.length +
                        adminList.filter(
                          (adm) =>
                            !(PRIMARY_ADMIN_EMAILS as readonly string[]).includes(
                              adm.email.toLowerCase()
                            )
                        ).length}{' '}
                      บัญชี
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    เพิ่ม Gmail ที่ต้องการให้เข้าใช้งานระบบหลังบ้านนี้ได้จริงทันที (รองรับพิมพ์ทีละอีเมล หรือวางหลายอีเมลคั่นด้วยลูกน้ำ)
                  </p>
                </div>

                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => void refreshAdminListOnly()}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-medium whitespace-nowrap transition disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${adminBusy ? 'animate-spin' : ''}`} />
                  <span>รีเฟรชรายชื่อ</span>
                </button>
              </div>

              <form onSubmit={(e) => void handleAddAdminEmail(e)} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="กรอก Gmail แอดมิน เช่น friend@gmail.com"
                  className="w-full sm:flex-1 min-w-0 min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-emerald-400"
                />
                <button
                  type="submit"
                  disabled={adminBusy || !newAdminEmail.trim()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap transition disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>{adminBusy ? 'กำลังบันทึก...' : 'เพิ่มแอดมินทันที'}</span>
                </button>
              </form>

              {adminFeedback && (
                <div
                  className={`rounded-xl border px-3.5 py-3 text-xs leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    adminFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {adminFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <span className="break-words">{adminFeedback.text}</span>
                  </div>
                  {adminFeedback.type === 'success' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await copyToClipboardSafe(standaloneAdminUrl);
                        onToast('📋', 'คัดลอกลิงก์หลังบ้านแล้ว ส่งให้แอดมินคนใหม่เปิดล็อกอินได้เลย');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap transition cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>คัดลอกลิงก์ส่งให้แอดมิน</span>
                    </button>
                  )}
                </div>
              )}

              {/* Primary + Additional Admins List */}
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {PRIMARY_ADMIN_EMAILS.map((email) => (
                  <div
                    key={email}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{email}</p>
                      <p className="text-slate-500">แอดมินหลักของระบบ (สิทธิ์ถาวร)</p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-200/80 text-slate-700 text-[11px] font-semibold whitespace-nowrap shrink-0">
                      <Lock className="w-3 h-3" />
                      <span>แอดมินหลัก</span>
                    </span>
                  </div>
                ))}

                {adminList
                  .filter(
                    (adm) =>
                      !(PRIMARY_ADMIN_EMAILS as readonly string[]).includes(adm.email.toLowerCase())
                  )
                  .map((adm) => (
                    <div
                      key={adm.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{adm.email}</p>
                        <p className="text-slate-500 truncate">
                          เพิ่มโดย: {adm.addedBy || '-'}
                          {adm.createdAtMs > 0 ? ` • ${formatThaiDateTime(adm.createdAtMs)}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={adminBusy}
                        onClick={() => void handleRemoveAdmin(adm)}
                        className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1.5 rounded-md border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-600 hover:text-rose-700 text-xs font-medium whitespace-nowrap transition cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>ลบสิทธิ์</span>
                      </button>
                    </div>
                  ))}

                {adminList.filter(
                  (adm) =>
                    !(PRIMARY_ADMIN_EMAILS as readonly string[]).includes(adm.email.toLowerCase())
                ).length === 0 && (
                  <div className="px-3.5 py-3 text-xs text-slate-400 text-center bg-white">
                    ยังไม่มีแอดมินเพิ่มเติม — กรอก Gmail ด้านบนแล้วกด &ldquo;เพิ่มแอดมินทันที&rdquo; ได้เลย
                  </div>
                )}
              </div>
            </section>

            {/* 7-Tab Interactive Data Table */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="border-b border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      พรีวิวตารางข้อมูลที่จะส่งเข้า Google Sheets (7 แท็บ • เฉพาะบัญชีที่ล็อกอิน)
                    </h3>
                    {activeTab && (
                      <p className="text-xs text-slate-500 mt-0.5">{activeTab.description}</p>
                    )}
                  </div>

                  {activeTab && (
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <div className="relative w-full sm:w-56">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="ค้นหาชื่อ, Gmail, คะแนน..."
                          className="pl-8 pr-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 w-full focus:outline-none focus:ring-2 focus:ring-slate-300"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          downloadWorkbookTabAsCsv(activeTab);
                          onToast('⬇️', `ดาวน์โหลด CSV แท็บ ${activeTab.title} แล้ว`);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap transition cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>ดาวน์โหลด CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void copyToClipboardSafe(formatTabAsTsv(activeTab));
                          onToast(
                            '📋',
                            `คัดลอกข้อมูลแท็บ ${activeTab.title} แล้ว (วางใน Google Sheets ได้เลย)`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap transition cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>คัดลอก TSV</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Tab Selector Strip */}
                {workbook && (
                  <div className="flex overflow-x-auto gap-1.5 pb-1">
                    {workbook.tabs.map((tab) => {
                      const selected = activeTab?.key === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => {
                            setActiveTabKey(tab.key);
                            setSearchQuery('');
                          }}
                          className={
                            selected
                              ? 'px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold whitespace-nowrap transition cursor-pointer'
                              : 'px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium whitespace-nowrap transition cursor-pointer'
                          }
                        >
                          {tab.title} ({tab.rows.length})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Data Table Body */}
              {loadingData && !workbook ? (
                <div className="p-12 text-center text-sm text-slate-500">
                  กำลังดึงข้อมูลบัญชีผู้ใช้งานจาก Firebase Firestore...
                </div>
              ) : activeTab ? (
                <div className="overflow-x-auto max-h-[540px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100 sticky top-0 z-10 border-b border-slate-200">
                      <tr>
                        {activeTab.headers.map((header, idx) => (
                          <th
                            key={idx}
                            className="px-3 py-2.5 font-semibold text-slate-700 whitespace-nowrap border-r border-slate-200/70 last:border-r-0"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={activeTab.headers.length}
                            className="px-4 py-10 text-center text-slate-500"
                          >
                            {searchQuery
                              ? 'ไม่พบข้อมูลที่ตรงกับคำค้นหา'
                              : 'ยังไม่มีข้อมูลบัญชีที่ล็อกอินในแท็บนี้'}
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50/90 transition-colors">
                            {row.map((cell, cIdx) => {
                              const isNumeric = typeof cell === 'number';
                              return (
                                <td
                                  key={cIdx}
                                  className={`px-3 py-2 text-slate-700 border-r border-slate-100 last:border-r-0 max-w-[300px] truncate ${
                                    isNumeric ? 'tabular-nums font-medium text-slate-900' : ''
                                  }`}
                                  title={String(cell ?? '')}
                                >
                                  {String(cell ?? '-')}
                                </td>
                              );
                            })}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          </>
        )}
      </main>

      {/* Explicit Confirmation Modal before Google Sheets Write */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="space-y-1.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center mb-2">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                {confirmAction.type === 'create'
                  ? 'ยืนยันการสร้าง Google Sheets ใหม่'
                  : 'ยืนยันการอัปเดตสถิติลง Google Sheets'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words">
                {confirmAction.type === 'create'
                  ? `ระบบจะสร้างไฟล์ Google Sheets ชื่อ "${confirmAction.title}" ใน Google Drive ของคุณ และเขียนข้อมูลสถิติล่าสุดจาก Firebase ครบทั้ง 7 แท็บ (เฉพาะบัญชีที่ล็อกอินเท่านั้น)`
                  : `ระบบจะดึงข้อมูลล่าสุดจาก Firebase แล้วเขียนทับข้อมูลทั้ง 7 แท็บ พร้อมอัปเดตชื่อไฟล์เป็น "${confirmAction.spreadsheetTitle}"${confirmAction.spreadsheetId ? ` (${confirmAction.spreadsheetId})` : ' ผ่าน Apps Script'}`}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 space-y-1 tabular-nums">
              {workbook ? (
                <>
                  <p className="font-semibold text-slate-900">
                    สรุปข้อมูลบัญชีที่ล็อกอินที่จะส่งเข้า Google Sheets:
                  </p>
                  <p>
                    • บัญชีผู้ใช้งาน: {workbook.summary.totalUsers} บัญชี (Gmail{' '}
                    {workbook.summary.gmailUsers} / @bcn.ac.th {workbook.summary.bcnUsers})
                  </p>
                  <p>
                    • ประวัติทดสอบความเครียด: {workbook.summary.totalStressLogs} ครั้ง (Pre{' '}
                    {workbook.summary.totalPreTests} / Post {workbook.summary.totalPostTests})
                  </p>
                  <p>• บันทึกเช็กอินอารมณ์: {workbook.summary.totalMoodLogs} รายการ</p>
                  <p>
                    • รายงาน UAT &amp; ส่งต่อดูแลใจ: {workbook.summary.totalFeedbackLogs} รายการ
                  </p>
                </>
              ) : (
                <p className="text-slate-600">
                  กำลังเตรียมดึงข้อมูลล่าสุดจาก Firebase ทั้ง 7 แท็บเข้าสู่ Google Sheets...
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={syncingSheets}
                onClick={() => setConfirmAction(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={syncingSheets}
                onClick={() => void executeConfirmedSheetAction()}
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {syncingSheets ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>กำลังเขียนข้อมูลลงชีท...</span>
                  </>
                ) : confirmAction.type === 'create' ? (
                  'ยืนยันสร้าง Google Sheets ทันที'
                ) : (
                  'ยืนยันอัปเดต Google Sheets ทันที'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
