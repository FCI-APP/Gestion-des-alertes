/**
 * Gestion Des Alertes (GA) V1 — Module d'Authentification Firebase Auth, Licences & Cloisonnement
 * Projet Firebase dédié : gestion-des-alertes-8f5ef (totalement indépendant de FCI)
 * Direction Contrôle Générale — Division Contrôle Permanent — Barid Al-Maghrib
 * Session volatile (sessionStorage uniquement) : fermer le navigateur déconnecte automatiquement.
 * Zéro mot de passe en clair dans le code source ou Firestore.
 */
(function () {
    'use strict';

    const SESSION_KEY = 'ga_auth_session_v1';
    const FIREBASE_ADMIN_SESSION_KEY = 'ga_firebase_admin_session_v1';
    const FIREBASE_ADMIN_EMAIL_KEY = 'ga_firebase_admin_email';
    const ACCESS_DENIED_NOTICE_KEY = 'ga_access_denied_msg';

    // Purge systématique de toute session résiduelle dans localStorage
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}

    // Configuration Firebase Web dédiée à Gestion Des Alertes (GA)
    const FIREBASE_CONFIG = {
        apiKey: 'AIzaSyBm5anuCHJ-3Hly3mEVRPifSwHHJQqIgzs',
        authDomain: 'gestion-des-alertes-8f5ef.firebaseapp.com',
        projectId: 'gestion-des-alertes-8f5ef',
        storageBucket: 'gestion-des-alertes-8f5ef.firebasestorage.app',
        messagingSenderId: '576968568704',
        appId: '1:576968568704:web:de726bfce753c7654d5b65'
    };

    const FIREBASE_ADMIN_UIDS = ['CzJ0Rweahke8AZmqN4GXvOS6BWD3'];
    const DEFAULT_ADMIN_EMAIL = 'aitbaba74@gmail.com';
    const LICENSE_COLLECTION = 'access_licenses';
    const USERS_COLLECTION = 'utilisateurs';
    const AUDIT_COLLECTION = 'ga_audit_logs';
    const DEFAULT_COLLAB_ACTIVE = false;
    const LICENSE_CHECK_INTERVAL_MS = 60000;
    const FETCH_TIMEOUT_MS = 10000;

    const BLOCKED_ACCOUNT_MESSAGE = "Votre compte n'est actuellement pas autorisé à accéder à l'application Gestion Des Alertes (GA). Veuillez contacter l'administrateur pour demander son activation.";
    const SERVICE_UNAVAILABLE_MESSAGE = "Le service de vérification des accès Firebase est temporairement indisponible. L'accès ne peut pas être accordé par défaut. Vérifiez votre connexion ou les règles Firestore, puis réessayez.";

    const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents`;
    const IDENTITY_TOOLKIT_SIGNIN_URL = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
    const IDENTITY_TOOLKIT_SIGNUP_URL = `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
    const IDENTITY_TOOLKIT_UPDATE_URL = `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
    const SECURE_TOKEN_REFRESH_URL = `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;

    const REGION_DISPLAY_LABELS = {
        SIEGE: 'Siège',
        CASA: 'Région Casablanca',
        SETTAT: 'Région Settat',
        RABAT: 'Région Rabat',
        TANGER: 'Région Tanger',
        MARRAKECH: 'Région Marrakech',
        AGADIR: 'Région Agadir',
        FES: 'Région Fès',
        MEKNES: 'Région Meknès',
        LAAYOUNE: 'Région Laâyoune',
        OUEJDA: 'Région Oujda'
    };

    // Annuaire officiel des 41 comptes GA V1 (1 Admin + 6 Siège + 34 Contrôleurs régionaux)
    const GA_USERS = [
        // 7 COMPTES SIÈGE
        { username: 'admin-siege',      authEmail: DEFAULT_ADMIN_EMAIL,                 fonction: 'Administrateur',        role: 'ADMIN',        region: 'SIEGE' },
        { username: 'directeur-001',    authEmail: 'directeur-001@ga-alertes.local',    fonction: 'Directeur',             role: 'DIRECTEUR',    region: 'SIEGE' },
        { username: 'chef service-001', authEmail: 'chef_service-001@ga-alertes.local', fonction: 'Chef de service 1',     role: 'CHEF_SERVICE', region: 'SIEGE' },
        { username: 'chef service-002', authEmail: 'chef_service-002@ga-alertes.local', fonction: 'Chef de service 2',     role: 'CHEF_SERVICE', region: 'SIEGE' },
        { username: 'chef service-003', authEmail: 'chef_service-003@ga-alertes.local', fonction: 'Chef de service 3',     role: 'CHEF_SERVICE', region: 'SIEGE' },
        { username: 'chef service-004', authEmail: 'chef_service-004@ga-alertes.local', fonction: 'Chef de service 4',     role: 'CHEF_SERVICE', region: 'SIEGE' },
        { username: 'chef service-005', authEmail: 'chef_service-005@ga-alertes.local', fonction: 'Chef de service 5',     role: 'CHEF_SERVICE', region: 'SIEGE' },

        // 34 COMPTES CONTRÔLEURS RÉGIONAUX
        { username: 'CASA-001',         authEmail: 'casa-001@ga-alertes.local',         fonction: 'Contrôleur Casablanca', role: 'CONTROLEUR',   region: 'CASA' },
        { username: 'CASA-002',         authEmail: 'casa-002@ga-alertes.local',         fonction: 'Contrôleur Casablanca', role: 'CONTROLEUR',   region: 'CASA' },
        { username: 'CASA-003',         authEmail: 'casa-003@ga-alertes.local',         fonction: 'Contrôleur Casablanca', role: 'CONTROLEUR',   region: 'CASA' },
        { username: 'CASA-004',         authEmail: 'casa-004@ga-alertes.local',         fonction: 'Contrôleur Casablanca', role: 'CONTROLEUR',   region: 'CASA' },
        { username: 'CASA-005',         authEmail: 'casa-005@ga-alertes.local',         fonction: 'Contrôleur Casablanca', role: 'CONTROLEUR',   region: 'CASA' },

        { username: 'SETTAT-001',       authEmail: 'settat-001@ga-alertes.local',       fonction: 'Contrôleur Settat',     role: 'CONTROLEUR',   region: 'SETTAT' },
        { username: 'SETTAT-002',       authEmail: 'settat-002@ga-alertes.local',       fonction: 'Contrôleur Settat',     role: 'CONTROLEUR',   region: 'SETTAT' },
        { username: 'SETTAT-003',       authEmail: 'settat-003@ga-alertes.local',       fonction: 'Contrôleur Settat',     role: 'CONTROLEUR',   region: 'SETTAT' },

        { username: 'RABAT-001',        authEmail: 'rabat-001@ga-alertes.local',        fonction: 'Contrôleur Rabat',      role: 'CONTROLEUR',   region: 'RABAT' },
        { username: 'RABAT-002',        authEmail: 'rabat-002@ga-alertes.local',        fonction: 'Contrôleur Rabat',      role: 'CONTROLEUR',   region: 'RABAT' },
        { username: 'RABAT-003',        authEmail: 'rabat-003@ga-alertes.local',        fonction: 'Contrôleur Rabat',      role: 'CONTROLEUR',   region: 'RABAT' },
        { username: 'RABAT-004',        authEmail: 'rabat-004@ga-alertes.local',        fonction: 'Contrôleur Rabat',      role: 'CONTROLEUR',   region: 'RABAT' },
        { username: 'RABAT-005',        authEmail: 'rabat-005@ga-alertes.local',        fonction: 'Contrôleur Rabat',      role: 'CONTROLEUR',   region: 'RABAT' },

        { username: 'TANGER-001',       authEmail: 'tanger-001@ga-alertes.local',       fonction: 'Contrôleur Tanger',     role: 'CONTROLEUR',   region: 'TANGER' },
        { username: 'TANGER-002',       authEmail: 'tanger-002@ga-alertes.local',       fonction: 'Contrôleur Tanger',     role: 'CONTROLEUR',   region: 'TANGER' },
        { username: 'TANGER-003',       authEmail: 'tanger-003@ga-alertes.local',       fonction: 'Contrôleur Tanger',     role: 'CONTROLEUR',   region: 'TANGER' },

        { username: 'MARRAKECH-001',    authEmail: 'marrakech-001@ga-alertes.local',    fonction: 'Contrôleur Marrakech',  role: 'CONTROLEUR',   region: 'MARRAKECH' },
        { username: 'MARRAKECH-002',    authEmail: 'marrakech-002@ga-alertes.local',    fonction: 'Contrôleur Marrakech',  role: 'CONTROLEUR',   region: 'MARRAKECH' },
        { username: 'MARRAKECH-003',    authEmail: 'marrakech-003@ga-alertes.local',    fonction: 'Contrôleur Marrakech',  role: 'CONTROLEUR',   region: 'MARRAKECH' },

        { username: 'AGADIR-001',       authEmail: 'agadir-001@ga-alertes.local',       fonction: 'Contrôleur Agadir',     role: 'CONTROLEUR',   region: 'AGADIR' },
        { username: 'AGADIR-002',       authEmail: 'agadir-002@ga-alertes.local',       fonction: 'Contrôleur Agadir',     role: 'CONTROLEUR',   region: 'AGADIR' },
        { username: 'AGADIR-003',       authEmail: 'agadir-003@ga-alertes.local',       fonction: 'Contrôleur Agadir',     role: 'CONTROLEUR',   region: 'AGADIR' },

        { username: 'FES-001',          authEmail: 'fes-001@ga-alertes.local',          fonction: 'Contrôleur Fès',        role: 'CONTROLEUR',   region: 'FES' },
        { username: 'FES-002',          authEmail: 'fes-002@ga-alertes.local',          fonction: 'Contrôleur Fès',        role: 'CONTROLEUR',   region: 'FES' },
        { username: 'FES-003',          authEmail: 'fes-003@ga-alertes.local',          fonction: 'Contrôleur Fès',        role: 'CONTROLEUR',   region: 'FES' },

        { username: 'MEKNES-001',       authEmail: 'meknes-001@ga-alertes.local',       fonction: 'Contrôleur Meknès',     role: 'CONTROLEUR',   region: 'MEKNES' },
        { username: 'MEKNES-002',       authEmail: 'meknes-002@ga-alertes.local',       fonction: 'Contrôleur Meknès',     role: 'CONTROLEUR',   region: 'MEKNES' },
        { username: 'MEKNES-003',       authEmail: 'meknes-003@ga-alertes.local',       fonction: 'Contrôleur Meknès',     role: 'CONTROLEUR',   region: 'MEKNES' },

        { username: 'LAYOUNE-001',      authEmail: 'layoune-001@ga-alertes.local',      fonction: 'Contrôleur Laâyoune',   role: 'CONTROLEUR',   region: 'LAAYOUNE' },
        { username: 'LAYOUNE-002',      authEmail: 'layoune-002@ga-alertes.local',      fonction: 'Contrôleur Laâyoune',   role: 'CONTROLEUR',   region: 'LAAYOUNE' },
        { username: 'LAYOUNE-003',      authEmail: 'layoune-003@ga-alertes.local',      fonction: 'Contrôleur Laâyoune',   role: 'CONTROLEUR',   region: 'LAAYOUNE' },

        { username: 'OUJDA-001',        authEmail: 'oujda-001@ga-alertes.local',        fonction: 'Contrôleur Oujda',      role: 'CONTROLEUR',   region: 'OUEJDA' },
        { username: 'OUJDA-002',        authEmail: 'oujda-002@ga-alertes.local',        fonction: 'Contrôleur Oujda',      role: 'CONTROLEUR',   region: 'OUEJDA' },
        { username: 'OUJDA-003',        authEmail: 'oujda-003@ga-alertes.local',        fonction: 'Contrôleur Oujda',      role: 'CONTROLEUR',   region: 'OUEJDA' }
    ];

    const SIEGE_ROLES = new Set(['ADMIN', 'DIRECTEUR', 'CHEF_SERVICE']);

    function normaliserRegion(val) {
        let reg = String(val || '').toUpperCase().trim();
        if (reg === 'OUJDA' || reg === 'OUJEDA') reg = 'OUEJDA';
        if (reg === 'LAYOUNE') reg = 'LAAYOUNE';
        if (reg === 'SIÈGE' || reg === 'SIÉGE') reg = 'SIEGE';
        return reg;
    }

    function toLicenseDocId(username) {
        return String(username || '').trim().toLowerCase().replace(/\s+/g, '_');
    }

    function getAffectationLabel(region) {
        const key = normaliserRegion(region);
        return REGION_DISPLAY_LABELS[key] || key || '—';
    }

    function getAccountDisplayLabel(user) {
        const u = user || getCurrentUser();
        if (!u) return 'Compte';
        const r = String(u.role || '').toUpperCase();
        if (r === 'ADMIN') return 'Compte Administrateur';
        if (r === 'DIRECTEUR') return 'Compte Directeur';
        if (r === 'CHEF_SERVICE') return 'Compte Chef de service';
        return 'Compte contrôleur';
    }

    function getSavedFirebaseAdminEmail() {
        try {
            return localStorage.getItem(FIREBASE_ADMIN_EMAIL_KEY) || DEFAULT_ADMIN_EMAIL;
        } catch (e) {
            return DEFAULT_ADMIN_EMAIL;
        }
    }

    function findDirectoryAccount(identifierInput) {
        const clean = String(identifierInput || '').trim().toLowerCase();
        if (!clean) return null;
        const savedAdminEmail = getSavedFirebaseAdminEmail().toLowerCase();
        return GA_USERS.find(u =>
            u.username.toLowerCase() === clean ||
            u.authEmail.toLowerCase() === clean ||
            (u.role === 'ADMIN' && clean === savedAdminEmail)
        ) || null;
    }

    function getManagedAccounts() {
        return GA_USERS
            .filter(u => u.role !== 'ADMIN')
            .map((u, idx) => ({
                num: idx + 1,
                docId: toLicenseDocId(u.username),
                username: u.username,
                authEmail: u.authEmail,
                fonction: u.fonction,
                role: u.role,
                region: normaliserRegion(u.region),
                affectation: getAffectationLabel(u.region),
                isAdminAccount: false
            }));
    }

    function getAllDirectoryAccounts() {
        const savedAdminEmail = getSavedFirebaseAdminEmail();
        return GA_USERS.map((u, idx) => ({
            num: idx + 1,
            docId: toLicenseDocId(u.username),
            username: u.username,
            authEmail: u.role === 'ADMIN' ? savedAdminEmail : u.authEmail,
            fonction: u.fonction,
            role: u.role,
            region: normaliserRegion(u.region),
            affectation: getAffectationLabel(u.region),
            isAdminAccount: u.role === 'ADMIN'
        }));
    }

    function getManagedAccountByUsername(username) {
        const clean = String(username || '').trim().toLowerCase();
        return getManagedAccounts().find(a => a.username.toLowerCase() === clean) || null;
    }

    function getCurrentUser() {
        try {
            const raw = sessionStorage.getItem(SESSION_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return (parsed && parsed.username) ? parsed : null;
        } catch (e) {
            return null;
        }
    }

    function saveUserSessionObject(obj) {
        try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(obj)); } catch (e) {}
    }

    function getFirebaseAdminSession() {
        try {
            const raw = sessionStorage.getItem(FIREBASE_ADMIN_SESSION_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return (parsed && parsed.idToken) ? parsed : null;
        } catch (e) {
            return null;
        }
    }

    function saveFirebaseAdminSession(obj) {
        try {
            sessionStorage.setItem(FIREBASE_ADMIN_SESSION_KEY, JSON.stringify(obj));
            if (obj && obj.email) {
                localStorage.setItem(FIREBASE_ADMIN_EMAIL_KEY, obj.email);
            }
        } catch (e) {}
    }

    function clearFirebaseAdminSession() {
        try { sessionStorage.removeItem(FIREBASE_ADMIN_SESSION_KEY); } catch (e) {}
    }

    function isFirebaseAdminUnlocked() {
        const s = getFirebaseAdminSession();
        return Boolean(s && s.idToken && isAdmin());
    }

    function isSiegeUser(user = getCurrentUser()) {
        if (!user) return false;
        return normaliserRegion(user.region) === 'SIEGE' || SIEGE_ROLES.has(String(user.role || '').toUpperCase());
    }

    function isAdmin(user = getCurrentUser()) {
        if (!user) return false;
        return String(user.role || '').toUpperCase() === 'ADMIN';
    }

    function isDirecteur(user = getCurrentUser()) {
        if (!user) return false;
        return String(user.role || '').toUpperCase() === 'DIRECTEUR';
    }

    function isChefService(user = getCurrentUser()) {
        if (!user) return false;
        return String(user.role || '').toUpperCase() === 'CHEF_SERVICE';
    }

    function isControleur(user = getCurrentUser()) {
        if (!user) return false;
        return String(user.role || '').toUpperCase() === 'CONTROLEUR';
    }

    // Règle de visibilité validée GA : Contrôleur créateur + Région concernée + Siège (Admin + Directeur + 5 Chefs de service)
    function canAccessAlert(alerte, user = getCurrentUser()) {
        if (!alerte || !user) return false;
        if (isSiegeUser(user)) return true;
        if (alerte.espaceSaisie === 'SIEGE') return false;
        const ur = normaliserRegion(user.region);
        const tr = normaliserRegion(alerte.regionConcernee);
        return alerte.creePar === user.username ||
               alerte.controleur === user.username ||
               (Boolean(tr) && tr === ur);
    }

    // =========================================================================
    // UTILITAIRES HTTP, TOKENS JWT & FIRESTORE REST
    // =========================================================================
    async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
            return await fetch(url, {
                ...options,
                signal: controller ? controller.signal : undefined
            });
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async function refreshFirebaseToken(refreshToken) {
        const resp = await fetchWithTimeout(SECURE_TOKEN_REFRESH_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`
        });
        if (!resp.ok) {
            throw new Error("Session Firebase expirée. Veuillez vous reconnecter.");
        }
        const refreshed = await resp.json();
        return {
            idToken: refreshed.id_token,
            refreshToken: refreshed.refresh_token || refreshToken,
            expiresAt: Date.now() + (Number(refreshed.expires_in || 3600) * 1000)
        };
    }

    async function ensureValidUserIdToken() {
        const cur = getCurrentUser();
        if (!cur) return null;
        if (cur.idToken && Date.now() < (cur.expiresAt || 0) - 60000) {
            return cur.idToken;
        }
        if (isAdmin(cur)) {
            const adminSess = getFirebaseAdminSession();
            if (adminSess && adminSess.idToken && Date.now() < (adminSess.expiresAt || 0) - 60000) {
                return adminSess.idToken;
            }
            if (adminSess && adminSess.refreshToken) {
                const ref = await refreshFirebaseToken(adminSess.refreshToken);
                saveFirebaseAdminSession({ ...adminSess, ...ref });
                saveUserSessionObject({ ...cur, ...ref });
                return ref.idToken;
            }
        }
        if (cur.refreshToken) {
            const ref = await refreshFirebaseToken(cur.refreshToken);
            saveUserSessionObject({ ...cur, ...ref });
            return ref.idToken;
        }
        return cur.idToken || null;
    }

    async function ensureValidAdminIdToken() {
        const cur = getCurrentUser();
        if (!cur || !isAdmin(cur)) {
            throw new Error("Accès refusé : opération réservée exclusivement à l'administrateur.");
        }
        const sess = getFirebaseAdminSession();
        if (!sess || !sess.idToken) {
            throw new Error("Session Administrateur Firebase non déverrouillée.");
        }
        if (Date.now() < (sess.expiresAt || 0) - 60000) {
            return sess.idToken;
        }
        if (!sess.refreshToken) {
            clearFirebaseAdminSession();
            throw new Error("Session Firebase expirée. Veuillez vous réauthentifier.");
        }
        try {
            const ref = await refreshFirebaseToken(sess.refreshToken);
            const updated = { ...sess, ...ref };
            saveFirebaseAdminSession(updated);
            saveUserSessionObject({ ...cur, ...ref });
            return updated.idToken;
        } catch (e) {
            clearFirebaseAdminSession();
            throw e;
        }
    }

    function generateStrongPassword(username) {
        const prefix = String(username || 'GA').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'GA';
        const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        const lower = 'abcdefghijkmnopqrstuvwxyz';
        const digits = '23456789';
        const syms = '!@#$%&*';
        const pick = (pool) => {
            if (window.crypto && window.crypto.getRandomValues) {
                const arr = new Uint32Array(1);
                window.crypto.getRandomValues(arr);
                return pool[arr[0] % pool.length];
            }
            return pool[Math.floor(Math.random() * pool.length)];
        };
        return `${prefix}-${pick(upper)}${pick(lower)}${pick(digits)}${pick(syms)}${pick(upper)}${pick(lower)}${pick(digits)}`;
    }

    function parseFirestoreLicenseDoc(docJson) {
        const f = (docJson && docJson.fields) || {};
        return {
            active: Boolean(f.active && f.active.booleanValue === true),
            updatedAt: (f.updatedAt && (f.updatedAt.stringValue || f.updatedAt.timestampValue)) || null,
            updatedBy: (f.updatedBy && f.updatedBy.stringValue) || null
        };
    }

    async function writeAuditEntry(action, targetUser, details, tokenOverride = null) {
        try {
            const token = tokenOverride || await ensureValidAdminIdToken();
            const cur = getCurrentUser();
            const logId = `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${AUDIT_COLLECTION}/${encodeURIComponent(logId)}`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fields: {
                        logId: { stringValue: logId },
                        action: { stringValue: String(action || 'ACTION') },
                        operator: { stringValue: (cur && cur.username) || 'admin-siege' },
                        targetUser: { stringValue: String(targetUser || 'GLOBAL') },
                        details: { stringValue: String(details || '') },
                        timestamp: { stringValue: new Date().toISOString() }
                    }
                })
            });
        } catch (e) {}
    }

    // =========================================================================
    // SERVICES LICENCES, PROVISIONNEMENT & MOTS DE PASSE (FIREBASE AUTH + FIRESTORE)
    // =========================================================================
    async function checkAccountLicense(username, explicitIdToken = null) {
        const cleanUser = String(username || '').trim();
        const userRec = GA_USERS.find(u => u.username.toLowerCase() === cleanUser.toLowerCase());
        if (userRec && userRec.role === 'ADMIN') {
            return { ok: true, active: true, adminExempt: true, exists: true, updatedAt: null, updatedBy: null };
        }
        const docId = toLicenseDocId(userRec ? userRec.username : cleanUser);
        if (!docId) {
            return { ok: true, active: false, exists: false, updatedAt: null, updatedBy: null };
        }
        let token = explicitIdToken;
        if (!token) {
            try { token = await ensureValidUserIdToken(); } catch (e) { token = null; }
        }
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        try {
            const resp = await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${LICENSE_COLLECTION}/${encodeURIComponent(docId)}`, { method: 'GET', headers });
            if (resp.status === 404) {
                return { ok: true, active: DEFAULT_COLLAB_ACTIVE, exists: false, updatedAt: null, updatedBy: null };
            }
            if (resp.ok) {
                const json = await resp.json();
                const parsed = parseFirestoreLicenseDoc(json);
                return { ok: true, active: parsed.active, exists: true, updatedAt: parsed.updatedAt, updatedBy: parsed.updatedBy };
            }
            return { ok: false, active: false, unavailable: true, status: resp.status, message: SERVICE_UNAVAILABLE_MESSAGE };
        } catch (err) {
            return { ok: false, active: false, unavailable: true, message: SERVICE_UNAVAILABLE_MESSAGE };
        }
    }

    async function fetchUserProfileFromFirestore(uid, idToken) {
        if (!uid || !idToken) return null;
        try {
            const resp = await fetchWithTimeout(
                `${FIRESTORE_BASE_URL}/${USERS_COLLECTION}/${encodeURIComponent(uid)}`,
                { method: 'GET', headers: { Authorization: `Bearer ${idToken}` } }
            );
            if (!resp.ok) return null;
            const docJson = await resp.json();
            const f = docJson.fields || {};
            return {
                uid,
                username: f.username?.stringValue || f.identifiant?.stringValue || '',
                fonction: f.fonction?.stringValue || f.nomComplet?.stringValue || '',
                role: f.role?.stringValue || '',
                region: normaliserRegion(f.region?.stringValue || ''),
                authEmail: f.authEmail?.stringValue || '',
                licenseDocId: f.licenseDocId?.stringValue || '',
                actif: f.actif?.booleanValue === true,
                passwordUpdatedAt: f.passwordUpdatedAt?.stringValue || null,
                passwordUpdatedBy: f.passwordUpdatedBy?.stringValue || null
            };
        } catch (e) {
            return null;
        }
    }

    async function ensureAdminProfileInFirestore(uid, email, idToken) {
        try {
            const nowIso = new Date().toISOString();
            const mask = [
                'username', 'identifiant', 'fonction', 'nomComplet',
                'role', 'region', 'espace', 'authEmail', 'actif', 'updatedAt'
            ].map(f => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&');
            await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${USERS_COLLECTION}/${encodeURIComponent(uid)}?${mask}`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fields: {
                        username: { stringValue: 'admin-siege' },
                        identifiant: { stringValue: 'admin-siege' },
                        fonction: { stringValue: 'Administrateur' },
                        nomComplet: { stringValue: 'Administrateur GA' },
                        role: { stringValue: 'ADMIN' },
                        region: { stringValue: 'SIEGE' },
                        espace: { stringValue: 'SIEGE' },
                        authEmail: { stringValue: email },
                        actif: { booleanValue: true },
                        updatedAt: { stringValue: nowIso }
                    }
                })
            });
        } catch (e) {}
    }

    async function signInFirebaseAdmin(emailInput, passwordInput) {
        const email = String(emailInput || '').trim();
        const password = String(passwordInput || '');
        if (!email || !password) {
            throw new Error("Veuillez saisir l'adresse e-mail et le mot de passe Administrateur Firebase.");
        }
        const resp = await fetchWithTimeout(IDENTITY_TOOLKIT_SIGNIN_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, returnSecureToken: true })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.idToken) {
            const errCode = data?.error?.message || '';
            if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/i.test(errCode)) {
                throw new Error("Identifiants Administrateur Firebase incorrects.");
            }
            if (/TOO_MANY_ATTEMPTS/i.test(errCode)) {
                throw new Error("Trop de tentatives. Veuillez patienter quelques instants.");
            }
            throw new Error(`Échec de connexion Firebase (${errCode || resp.status}).`);
        }

        const remoteProf = await fetchUserProfileFromFirestore(data.localId, data.idToken);
        const isAllowedAdmin = FIREBASE_ADMIN_UIDS.includes(data.localId) ||
            (remoteProf && remoteProf.role === 'ADMIN' && remoteProf.actif === true);
        if (!isAllowedAdmin) {
            throw new Error("Ce compte Firebase n'est pas autorisé comme Administrateur GA.");
        }

        const sess = {
            uid: data.localId,
            email: data.email || email,
            idToken: data.idToken,
            refreshToken: data.refreshToken || '',
            expiresAt: Date.now() + (Number(data.expiresIn || 3600) * 1000)
        };
        saveFirebaseAdminSession(sess);
        await ensureAdminProfileInFirestore(sess.uid, sess.email, sess.idToken);
        await writeAuditEntry('ADMIN_UNLOCK', 'admin-siege', `Session Administrateur Firebase déverrouillée (${sess.email})`, sess.idToken);
        return sess;
    }

    async function fetchAllManagedLicenses() {
        const token = await ensureValidAdminIdToken();
        const docsMap = new Map();
        let pageToken = '';
        do {
            const q = pageToken ? `?pageSize=100&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=100';
            const resp = await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${LICENSE_COLLECTION}${q}`, {
                method: 'GET',
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!resp.ok) {
                if (resp.status === 403) {
                    throw new Error("Accès refusé par Firestore (403). Vérifiez que les règles firestore.rules GA sont bien publiées dans la Console Firebase.");
                }
                throw new Error(`Erreur lecture licences Firestore (${resp.status}).`);
            }
            const json = await resp.json();
            const docs = Array.isArray(json.documents) ? json.documents : [];
            docs.forEach(d => {
                const docId = String(d.name || '').split('/').pop();
                if (docId) docsMap.set(docId, parseFirestoreLicenseDoc(d));
            });
            pageToken = json.nextPageToken || '';
        } while (pageToken);

        return getManagedAccounts().map(acc => {
            const existing = docsMap.get(acc.docId) || null;
            return {
                ...acc,
                active: existing ? existing.active : DEFAULT_COLLAB_ACTIVE,
                syncedInFirestore: Boolean(existing),
                updatedAt: existing ? existing.updatedAt : null,
                updatedBy: existing ? existing.updatedBy : null
            };
        });
    }

    async function setAccountLicense(username, targetActive) {
        const acc = getManagedAccountByUsername(username);
        if (!acc) throw new Error("Compte collaborateur introuvable dans l'annuaire GA.");
        const token = await ensureValidAdminIdToken();
        const cur = getCurrentUser();
        const nowIso = new Date().toISOString();
        const payload = {
            fields: {
                username: { stringValue: acc.username },
                fonction: { stringValue: acc.fonction },
                role: { stringValue: acc.role },
                region: { stringValue: acc.region },
                active: { booleanValue: Boolean(targetActive) },
                updatedAt: { stringValue: nowIso },
                updatedBy: { stringValue: (cur && cur.username) || 'admin-siege' }
            }
        };
        const resp = await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${LICENSE_COLLECTION}/${encodeURIComponent(acc.docId)}`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!resp.ok) {
            throw new Error(`Échec mise à jour licence Firestore pour ${acc.username} (${resp.status}).`);
        }
        await writeAuditEntry(
            targetActive ? 'ACTIVATION_COMPTE' : 'DESACTIVATION_COMPTE',
            acc.username,
            targetActive ? 'Compte activé dans Firestore.' : 'Compte désactivé dans Firestore.',
            token
        );
        return { username: acc.username, active: Boolean(targetActive), updatedAt: nowIso, updatedBy: (cur && cur.username) || 'admin-siege' };
    }

    async function initializeMissingLicenses(onProgress) {
        const all = await fetchAllManagedLicenses();
        const missing = all.filter(a => !a.syncedInFirestore);
        let done = 0;
        for (const acc of missing) {
            await setAccountLicense(acc.username, DEFAULT_COLLAB_ACTIVE);
            done++;
            if (typeof onProgress === 'function') {
                try { onProgress(done, missing.length, acc.username); } catch (e) {}
            }
        }
        return { initialized: done };
    }

    async function setAllManagedLicenses(targetActive, onProgress) {
        const accounts = getManagedAccounts();
        let done = 0;
        for (const acc of accounts) {
            await setAccountLicense(acc.username, Boolean(targetActive));
            done++;
            if (typeof onProgress === 'function') {
                try { onProgress(done, accounts.length, acc.username); } catch (e) {}
            }
        }
        return { updated: done };
    }

    async function fetchProvisionedProfiles() {
        const token = await ensureValidAdminIdToken();
        const byUsername = new Map();
        let pageToken = '';
        do {
            const q = pageToken ? `?pageSize=100&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=100';
            const resp = await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${USERS_COLLECTION}${q}`, {
                method: 'GET',
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!resp.ok) {
                throw new Error(`Erreur lecture profils utilisateurs Firestore (${resp.status}).`);
            }
            const json = await resp.json();
            const docs = Array.isArray(json.documents) ? json.documents : [];
            docs.forEach(d => {
                const uid = String(d.name || '').split('/').pop();
                const f = d.fields || {};
                const uname = f.username?.stringValue || f.identifiant?.stringValue || '';
                if (uname) {
                    byUsername.set(uname.toLowerCase(), {
                        uid,
                        authEmail: f.authEmail?.stringValue || '',
                        createdAt: f.createdAt?.stringValue || null,
                        passwordUpdatedAt: f.passwordUpdatedAt?.stringValue || null,
                        passwordUpdatedBy: f.passwordUpdatedBy?.stringValue || null
                    });
                }
            });
            pageToken = json.nextPageToken || '';
        } while (pageToken);

        return getManagedAccounts().map(acc => {
            const found = byUsername.get(acc.username.toLowerCase()) || null;
            return {
                ...acc,
                provisioned: Boolean(found),
                uid: found ? found.uid : null,
                createdAt: found ? found.createdAt : null,
                passwordUpdatedAt: found ? found.passwordUpdatedAt : null
            };
        });
    }

    async function provisionSingleAccount(username, customPassword) {
        const acc = getManagedAccountByUsername(username);
        if (!acc) throw new Error("Compte collaborateur GA introuvable.");
        const adminToken = await ensureValidAdminIdToken();
        const cur = getCurrentUser();
        const password = String(customPassword || '').trim() || generateStrongPassword(acc.username);

        const signUpResp = await fetchWithTimeout(IDENTITY_TOOLKIT_SIGNUP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: acc.authEmail, password, returnSecureToken: true })
        });
        const signUpData = await signUpResp.json().catch(() => ({}));
        if (!signUpResp.ok) {
            const errCode = signUpData?.error?.message || '';
            if (/EMAIL_EXISTS/i.test(errCode)) {
                return { status: 'ALREADY_EXISTS', username: acc.username, authEmail: acc.authEmail, fonction: acc.fonction, affectation: acc.affectation };
            }
            throw new Error(`Erreur création Firebase Auth pour ${acc.username} : ${errCode || signUpResp.status}`);
        }

        const newUid = signUpData.localId;
        const nowIso = new Date().toISOString();
        const profilePayload = {
            fields: {
                username: { stringValue: acc.username },
                identifiant: { stringValue: acc.username },
                fonction: { stringValue: acc.fonction },
                nomComplet: { stringValue: acc.fonction },
                role: { stringValue: acc.role },
                region: { stringValue: acc.region },
                espace: { stringValue: acc.region === 'SIEGE' ? 'SIEGE' : 'REGIONAL' },
                authEmail: { stringValue: acc.authEmail },
                licenseDocId: { stringValue: acc.docId },
                actif: { booleanValue: true },
                createdAt: { stringValue: nowIso },
                createdBy: { stringValue: (cur && cur.username) || 'admin-siege' }
            }
        };

        const profResp = await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${USERS_COLLECTION}/${encodeURIComponent(newUid)}`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(profilePayload)
        });
        if (!profResp.ok) {
            throw new Error(`Compte Auth créé (${newUid}) mais échec écriture profil Firestore (${profResp.status}).`);
        }

        const licCheck = await checkAccountLicense(acc.username, adminToken);
        if (licCheck.ok && !licCheck.exists) {
            await setAccountLicense(acc.username, DEFAULT_COLLAB_ACTIVE);
        }

        await writeAuditEntry('PROVISIONNEMENT_COMPTE', acc.username, `Compte créé dans Firebase Auth (${acc.authEmail})`, adminToken);
        return {
            status: 'CREATED',
            num: acc.num,
            username: acc.username,
            authEmail: acc.authEmail,
            fonction: acc.fonction,
            affectation: acc.affectation,
            uid: newUid,
            password,
            createdAt: nowIso
        };
    }

    async function provisionAllMissingAccounts(onProgress) {
        const list = await fetchProvisionedProfiles();
        const targets = list.filter(a => !a.provisioned);
        const created = [];
        const skipped = [];
        let done = 0;
        for (const acc of targets) {
            const res = await provisionSingleAccount(acc.username);
            if (res.status === 'CREATED') created.push(res);
            else skipped.push(res);
            done++;
            if (typeof onProgress === 'function') {
                try { onProgress(done, targets.length, acc.username, res.status); } catch (e) {}
            }
        }
        return { created, skipped, totalTargets: targets.length };
    }

    async function fetchPasswordManagementStatus() {
        const token = await ensureValidAdminIdToken();
        const byUsername = new Map();
        let pageToken = '';
        do {
            const q = pageToken ? `?pageSize=100&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=100';
            const resp = await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${USERS_COLLECTION}${q}`, {
                method: 'GET',
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!resp.ok) throw new Error(`Erreur lecture statuts mots de passe (${resp.status}).`);
            const json = await resp.json();
            const docs = Array.isArray(json.documents) ? json.documents : [];
            docs.forEach(d => {
                const f = d.fields || {};
                const uname = f.username?.stringValue || f.identifiant?.stringValue || '';
                if (uname) {
                    byUsername.set(uname.toLowerCase(), {
                        passwordUpdatedAt: f.passwordUpdatedAt?.stringValue || null,
                        passwordUpdatedBy: f.passwordUpdatedBy?.stringValue || null
                    });
                }
            });
            pageToken = json.nextPageToken || '';
        } while (pageToken);

        const adminSess = getFirebaseAdminSession();
        return getAllDirectoryAccounts().map(acc => {
            const found = byUsername.get(acc.username.toLowerCase()) || null;
            return {
                ...acc,
                authEmail: acc.isAdminAccount ? ((adminSess && adminSess.email) || acc.authEmail) : acc.authEmail,
                passwordUpdatedAt: found ? found.passwordUpdatedAt : null,
                passwordUpdatedBy: found ? found.passwordUpdatedBy : null
            };
        });
    }

    async function adminChangeAccountPassword(username, oldPassword, newPassword) {
        const curUser = getCurrentUser();
        const adminToken = await ensureValidAdminIdToken();
        const adminSession = getFirebaseAdminSession();
        const acc = findDirectoryAccount(username);
        if (!acc) throw new Error("Compte introuvable dans l'annuaire GA.");

        const oldPwd = String(oldPassword || '').trim();
        const newPwd = String(newPassword || '').trim();
        if (!oldPwd) throw new Error("Veuillez saisir l'ancien mot de passe du compte.");
        if (!newPwd) throw new Error("Veuillez saisir le nouveau mot de passe.");
        if (newPwd.length < 6) throw new Error("Le nouveau mot de passe doit contenir au moins 6 caractères (8+ recommandés).");
        if (newPwd === oldPwd) throw new Error("Le nouveau mot de passe doit être différent de l'ancien mot de passe.");

        const isAdmTarget = acc.role === 'ADMIN' || acc.username.toLowerCase() === 'admin-siege';
        const targetEmail = isAdmTarget
            ? ((adminSession && adminSession.email) || getSavedFirebaseAdminEmail())
            : acc.authEmail;

        const signInResp = await fetchWithTimeout(IDENTITY_TOOLKIT_SIGNIN_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: targetEmail, password: oldPwd, returnSecureToken: true })
        });
        const signInData = await signInResp.json().catch(() => ({}));
        if (!signInResp.ok || !signInData.idToken) {
            const errCode = signInData?.error?.message || '';
            if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|USER_NOT_FOUND/i.test(errCode)) {
                throw new Error(`Ancien mot de passe incorrect pour « ${acc.username} » (ou compte non encore provisionné dans Firebase Auth).`);
            }
            if (/TOO_MANY_ATTEMPTS/i.test(errCode)) {
                throw new Error("Trop de tentatives pour ce compte. Patientez quelques minutes.");
            }
            throw new Error(`Vérification impossible pour « ${acc.username} » (${errCode || signInResp.status}).`);
        }

        const targetUid = signInData.localId;
        const updateResp = await fetchWithTimeout(IDENTITY_TOOLKIT_UPDATE_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: signInData.idToken, password: newPwd, returnSecureToken: true })
        });
        const updateData = await updateResp.json().catch(() => ({}));
        if (!updateResp.ok) {
            const errCode = updateData?.error?.message || '';
            throw new Error(`Échec mise à jour Firebase Auth (${errCode || updateResp.status}).`);
        }

        let activeAdminToken = adminToken;
        if (isAdmTarget && updateData.idToken) {
            const newExpiresAt = Date.now() + (Number(updateData.expiresIn || 3600) * 1000);
            const newRefresh = updateData.refreshToken || (adminSession ? adminSession.refreshToken : '');
            saveFirebaseAdminSession({
                uid: targetUid,
                email: targetEmail,
                idToken: updateData.idToken,
                refreshToken: newRefresh,
                expiresAt: newExpiresAt
            });
            saveUserSessionObject({
                ...curUser,
                idToken: updateData.idToken,
                refreshToken: newRefresh,
                expiresAt: newExpiresAt
            });
            activeAdminToken = updateData.idToken;
        }

        const nowIso = new Date().toISOString();
        if (targetUid && activeAdminToken) {
            const maskQuery = 'updateMask.fieldPaths=passwordUpdatedAt&updateMask.fieldPaths=passwordUpdatedBy';
            await fetchWithTimeout(`${FIRESTORE_BASE_URL}/${USERS_COLLECTION}/${encodeURIComponent(targetUid)}?${maskQuery}`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${activeAdminToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fields: {
                        passwordUpdatedAt: { stringValue: nowIso },
                        passwordUpdatedBy: { stringValue: (curUser && curUser.username) || 'admin-siege' }
                    }
                })
            }).catch(() => {});

            await writeAuditEntry('PASSWORD_CHANGED', acc.username, `Mot de passe modifié par l'administrateur (${targetEmail})`, activeAdminToken);
        }

        return {
            success: true,
            username: acc.username,
            authEmail: targetEmail,
            fonction: acc.fonction,
            affectation: getAffectationLabel(acc.region),
            uid: targetUid,
            updatedAt: nowIso
        };
    }

    // =========================================================================
    // CONNEXION PRINCIPALE (login.html) & GARDE AUTOMATIQUE DES FEUILLES GA
    // =========================================================================
    function createSessionForUser(accountMeta, authData) {
        const region = normaliserRegion(accountMeta.region);
        const espace = (region === 'SIEGE' || SIEGE_ROLES.has(accountMeta.role)) ? 'SIEGE' : 'REGIONAL';
        const expiresAt = authData && authData.expiresIn
            ? Date.now() + (Number(authData.expiresIn) * 1000)
            : Date.now() + 3600000;

        const sessionObj = {
            uid: authData.localId || '',
            username: accountMeta.username,
            authEmail: authData.email || accountMeta.authEmail,
            fonction: accountMeta.fonction,
            accountLabel: getAccountDisplayLabel(accountMeta),
            role: accountMeta.role,
            region,
            espace,
            idToken: authData.idToken || '',
            refreshToken: authData.refreshToken || '',
            expiresAt,
            loginAt: new Date().toISOString()
        };
        saveUserSessionObject(sessionObj);

        if (accountMeta.role === 'ADMIN') {
            saveFirebaseAdminSession({
                uid: sessionObj.uid,
                email: sessionObj.authEmail,
                idToken: sessionObj.idToken,
                refreshToken: sessionObj.refreshToken,
                expiresAt: sessionObj.expiresAt
            });
        }
        return sessionObj;
    }

    async function loginAsync(usernameInput, passwordInput) {
        const cleanUser = String(usernameInput || '').trim();
        const cleanPass = String(passwordInput || '');
        if (!cleanUser || !cleanPass) {
            return { success: false, code: 'INVALID_CREDENTIALS', message: "Identifiant ou mot de passe incorrect." };
        }

        const dirAccount = findDirectoryAccount(cleanUser);
        const candidateEmail = dirAccount ? dirAccount.authEmail : (cleanUser.includes('@') ? cleanUser : '');
        if (!candidateEmail) {
            return { success: false, code: 'INVALID_CREDENTIALS', message: "Identifiant ou mot de passe incorrect." };
        }

        let authData = null;
        try {
            const resp = await fetchWithTimeout(IDENTITY_TOOLKIT_SIGNIN_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: candidateEmail, password: cleanPass, returnSecureToken: true })
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
                const errCode = data?.error?.message || '';
                if (/TOO_MANY_ATTEMPTS/i.test(errCode)) {
                    return { success: false, code: 'TOO_MANY_ATTEMPTS', message: "Trop de tentatives infructueuses. Veuillez patienter quelques instants." };
                }
                if (/USER_DISABLED/i.test(errCode)) {
                    return { success: false, code: 'ACCOUNT_DISABLED', disabled: true, message: BLOCKED_ACCOUNT_MESSAGE };
                }
                return { success: false, code: 'INVALID_CREDENTIALS', message: "Identifiant ou mot de passe incorrect." };
            }
            authData = data;
        } catch (err) {
            return { success: false, code: 'SERVICE_UNAVAILABLE', unavailable: true, message: SERVICE_UNAVAILABLE_MESSAGE };
        }

        const remoteProfile = await fetchUserProfileFromFirestore(authData.localId, authData.idToken);
        const isAdminUid = FIREBASE_ADMIN_UIDS.includes(authData.localId) ||
            (remoteProfile && remoteProfile.role === 'ADMIN' && remoteProfile.actif === true);

        let resolvedAccount = dirAccount;
        if (!resolvedAccount && isAdminUid) {
            resolvedAccount = GA_USERS.find(u => u.role === 'ADMIN');
        } else if (!resolvedAccount && remoteProfile && remoteProfile.username) {
            resolvedAccount = findDirectoryAccount(remoteProfile.username) || {
                username: remoteProfile.username,
                authEmail: authData.email || candidateEmail,
                fonction: remoteProfile.fonction || remoteProfile.username,
                role: remoteProfile.role || 'CONTROLEUR',
                region: remoteProfile.region || 'RABAT'
            };
        }

        if (!resolvedAccount) {
            return { success: false, code: 'INVALID_CREDENTIALS', message: "Ce compte n'est associé à aucun profil GA autorisé." };
        }

        // Exception permanente Administrateur
        if (isAdminUid || resolvedAccount.role === 'ADMIN') {
            if (!isAdminUid) {
                return { success: false, code: 'INVALID_CREDENTIALS', message: "Ce compte n'est pas autorisé comme Administrateur GA." };
            }
            const adminMeta = {
                ...GA_USERS.find(u => u.role === 'ADMIN'),
                authEmail: authData.email || candidateEmail
            };
            const sessionData = createSessionForUser(adminMeta, authData);
            ensureAdminProfileInFirestore(sessionData.uid, sessionData.authEmail, sessionData.idToken);
            return { success: true, user: sessionData, adminExempt: true };
        }

        // Contrôle obligatoire de la licence dans Firestore (fail-closed)
        const licRes = await checkAccountLicense(resolvedAccount.username, authData.idToken);
        if (!licRes.ok) {
            return { success: false, code: 'SERVICE_UNAVAILABLE', unavailable: true, message: licRes.message || SERVICE_UNAVAILABLE_MESSAGE };
        }
        if (!licRes.active) {
            return { success: false, code: 'ACCOUNT_DISABLED', disabled: true, message: BLOCKED_ACCOUNT_MESSAGE };
        }

        const sessionData = createSessionForUser(resolvedAccount, authData);
        return { success: true, user: sessionData, license: licRes };
    }

    function logout(deniedMessage) {
        try {
            sessionStorage.removeItem(SESSION_KEY);
            sessionStorage.removeItem(FIREBASE_ADMIN_SESSION_KEY);
            localStorage.removeItem(SESSION_KEY);
            if (deniedMessage) {
                sessionStorage.setItem(ACCESS_DENIED_NOTICE_KEY, String(deniedMessage));
            }
        } catch (e) {}
        window.location.replace('login.html');
    }

    function consumeAccessDeniedNotice() {
        try {
            const msg = sessionStorage.getItem(ACCESS_DENIED_NOTICE_KEY);
            if (msg) sessionStorage.removeItem(ACCESS_DENIED_NOTICE_KEY);
            return msg || '';
        } catch (e) {
            return '';
        }
    }

    // Garde automatique des pages protégées (sauf login.html et index.html)
    function enforcePageGuard() {
        const path = (window.location.pathname || '').toLowerCase();
        const page = path.split('/').pop() || '';
        if (page === 'login.html' || page === 'index.html' || page === '') {
            return;
        }
        const cur = getCurrentUser();
        if (!cur) {
            window.location.replace('login.html');
            return;
        }
        if (page === 'gestionacces.html' && !isAdmin(cur)) {
            window.location.replace('FichesAlertes.html');
            return;
        }

        // Vérification périodique de la licence pour les 40 comptes collaborateurs
        if (!isAdmin(cur)) {
            const verify = async () => {
                const res = await checkAccountLicense(cur.username);
                if (!res.ok) {
                    // En cas d'indisponibilité réseau temporaire en cours de session, on réessaie au prochain cycle
                    return;
                }
                if (!res.active) {
                    logout(BLOCKED_ACCOUNT_MESSAGE);
                }
            };
            verify();
            setInterval(verify, LICENSE_CHECK_INTERVAL_MS);
        }
    }

    window.GALicenseService = {
        FIREBASE_CONFIG,
        FIRESTORE_BASE_URL,
        getManagedAccounts,
        getAllDirectoryAccounts,
        getManagedAccountByUsername,
        getSavedFirebaseAdminEmail,
        getFirebaseAdminSession,
        clearFirebaseAdminSession,
        isFirebaseAdminUnlocked,
        signInFirebaseAdmin,
        ensureValidUserIdToken,
        ensureValidAdminIdToken,
        checkAccountLicense,
        fetchAllManagedLicenses,
        setAccountLicense,
        initializeMissingLicenses,
        setAllManagedLicenses,
        fetchProvisionedProfiles,
        provisionSingleAccount,
        provisionAllMissingAccounts,
        fetchPasswordManagementStatus,
        adminChangeAccountPassword,
        generateStrongPassword,
        writeAuditEntry
    };

    window.GAAuth = {
        FIREBASE_CONFIG,
        FIRESTORE_BASE_URL,
        GA_USERS,
        getCurrentUser,
        isAdmin,
        isSiegeUser,
        isDirecteur,
        isChefService,
        isControleur,
        normaliserRegion,
        canAccessAlert,
        getAccountDisplayLabel,
        getAffectationLabel,
        loginAsync,
        logout,
        consumeAccessDeniedNotice,
        ensureValidUserIdToken,
        ensureValidAdminIdToken
    };

    enforcePageGuard();
})();
