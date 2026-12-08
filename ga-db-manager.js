/**
 * Gestion Des Alertes (GA) V1 — Gestionnaire de Base de Données Haute Capacité
 * (IndexedDB + localStorage + Cloud Firestore) & Archivage Automatique GitHub par Année / Mois (archives/AAAA/MM/)
 * Projet Firebase dédié : gestion-des-alertes-8f5ef
 * Dépôt privé d'archivage dédié : FCI-APP/Gestion-des-alertes-archives
 * Collections Firestore : ga_alertes, ga_alertes_partagees, ga_alertes_lues, ga_actions_historique, ga_backups, ga_audit_logs, ga_user_hidden
 */
(function () {
    'use strict';

    const STORAGE_KEY = 'ga_v1_bdd_alertes_store_v4';
    const SHARED_STORAGE_KEY = 'ga_v1_shared_alerts_cache_v1';
    const READ_STORAGE_PREFIX = 'ga_v1_read_shares_';
    const HIDDEN_SHARES_PREFIX = 'ga_v1_hidden_shares_';
    const HIDDEN_PUBLISH_PREFIX = 'ga_v1_hidden_publish_';
    const ACTIONS_LOG_STORAGE_KEY = 'ga_v1_actions_historique_v1';
    const ALERTS_COLLECTION = 'ga_alertes';
    const SHARED_COLLECTION = 'ga_alertes_partagees';
    const READS_COLLECTION = 'ga_alertes_lues';
    const ACTIONS_LOG_COLLECTION = 'ga_actions_historique';
    const BACKUPS_COLLECTION = 'ga_backups';
    const AUDIT_COLLECTION = 'ga_audit_logs';
    const HIDDEN_COLLECTION = 'ga_user_hidden';
    const FETCH_TIMEOUT_MS = 12000;

    // Moteur Haute Capacité IndexedDB (identique à la procédure FCI)
    const IDB_NAME = 'GA_V1_HighCapacity_DB';
    const IDB_VERSION = 1;
    const IDB_STORE_NAME = 'ga_store';
    const IDB_ALERTS_KEY = 'alerts_main';
    const IDB_ACTIONS_KEY = 'actions_log_main';
    // Seuil sûr localStorage (~4 Mo pour éviter QuotaExceededError à 5 Mo)
    const LOCALSTORAGE_SAFE_CHAR_LIMIT = 4000000;
    // Seuil d'auto-partitionnement mensuel GitHub (12 Mo brut -> bien en dessous de la limite GitHub 50/100 Mo)
    const GITHUB_SHARD_MAX_BYTES = 12 * 1024 * 1024;

    const GITHUB_CONFIG_KEY = 'ga_v1_github_archive_config';
    const GITHUB_TOKEN_KEY = 'ga_v1_github_archive_token';
    const GITHUB_PROMPT_DISMISSED_KEY = 'ga_v1_github_prompt_dismissed';

    const DEFAULT_GITHUB_CONFIG = {
        owner: 'FCI-APP',
        repo: 'Gestion-des-alertes-archives',
        branch: 'main',
        archiveFolder: 'archives'
    };

    let memoryAlertsCache = null;
    let memoryActionsCache = null;
    let storedInIndexedDBOnly = false;
    let idbInstancePromise = null;
    let githubWriteQueue = Promise.resolve();
    let broadcastChannel = null;

    try {
        if (typeof BroadcastChannel !== 'undefined') {
            broadcastChannel = new BroadcastChannel('ga_database_sync');
            broadcastChannel.onmessage = (event) => {
                if (event && event.data && event.data.type === 'GA_DB_UPDATED') {
                    hydraterDepuisIndexedDB(true);
                }
            };
        }
    } catch (e) {}

    function openIndexedDB() {
        if (idbInstancePromise) return idbInstancePromise;
        idbInstancePromise = new Promise((resolve) => {
            if (typeof indexedDB === 'undefined') {
                resolve(null);
                return;
            }
            try {
                const req = indexedDB.open(IDB_NAME, IDB_VERSION);
                req.onupgradeneeded = (evt) => {
                    const db = evt.target.result;
                    if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
                        db.createObjectStore(IDB_STORE_NAME);
                    }
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            } catch (e) {
                resolve(null);
            }
        });
        return idbInstancePromise;
    }

    async function idbGet(key) {
        const db = await openIndexedDB();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(IDB_STORE_NAME, 'readonly');
                const store = tx.objectStore(IDB_STORE_NAME);
                const req = store.get(key);
                req.onsuccess = () => resolve(req.result !== undefined ? req.result : null);
                req.onerror = () => resolve(null);
            } catch (e) {
                resolve(null);
            }
        });
    }

    async function idbSet(key, value) {
        const db = await openIndexedDB();
        if (!db) return false;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
                const store = tx.objectStore(IDB_STORE_NAME);
                store.put(value, key);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch (e) {
                resolve(false);
            }
        });
    }

    function getBaseUrl() {
        return (window.GAAuth && window.GAAuth.FIRESTORE_BASE_URL)
            || 'https://firestore.googleapis.com/v1/projects/gestion-des-alertes-8f5ef/databases/(default)/documents';
    }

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

    // Conversion JS <-> Firestore REST Value
    function toFsVal(v) {
        if (v === null || v === undefined) return { nullValue: null };
        if (typeof v === 'boolean') return { booleanValue: v };
        if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
        if (typeof v === 'string') return { stringValue: v };
        if (Array.isArray(v)) {
            return { arrayValue: { values: v.map(toFsVal) } };
        }
        if (typeof v === 'object') {
            const fields = {};
            Object.entries(v).forEach(([k, val]) => {
                if (val !== undefined) fields[k] = toFsVal(val);
            });
            return { mapValue: { fields } };
        }
        return { stringValue: String(v) };
    }

    function fromFsVal(obj) {
        if (!obj || typeof obj !== 'object') return null;
        if ('nullValue' in obj) return null;
        if ('booleanValue' in obj) return Boolean(obj.booleanValue);
        if ('integerValue' in obj) return Number(obj.integerValue);
        if ('doubleValue' in obj) return Number(obj.doubleValue);
        if ('stringValue' in obj) return obj.stringValue;
        if ('timestampValue' in obj) return obj.timestampValue;
        if ('arrayValue' in obj) {
            const vals = obj.arrayValue && Array.isArray(obj.arrayValue.values) ? obj.arrayValue.values : [];
            return vals.map(fromFsVal);
        }
        if ('mapValue' in obj) {
            const out = {};
            const fields = (obj.mapValue && obj.mapValue.fields) || {};
            Object.entries(fields).forEach(([k, v]) => { out[k] = fromFsVal(v); });
            return out;
        }
        return null;
    }

    function docToObject(doc) {
        const out = {};
        const fields = (doc && doc.fields) || {};
        Object.entries(fields).forEach(([k, v]) => { out[k] = fromFsVal(v); });
        if (!out.id && doc && doc.name) {
            out.id = String(doc.name).split('/').pop();
        }
        return out;
    }

    function objectToFields(obj) {
        const fields = {};
        Object.entries(obj || {}).forEach(([k, v]) => {
            if (v !== undefined) fields[k] = toFsVal(v);
        });
        return { fields };
    }

    function sanitizeDocId(id) {
        return String(id || ('al-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)))
            .replace(/[^A-Za-z0-9_-]/g, '_');
    }

    function readLocalStorageAlertsRaw() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && !Array.isArray(parsed) && parsed.__storedInIndexedDB) {
                storedInIndexedDBOnly = true;
                return null;
            }
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return null;
        }
    }

    function readLocalAlerts() {
        if (Array.isArray(memoryAlertsCache)) return memoryAlertsCache;
        const fromLs = readLocalStorageAlertsRaw();
        if (Array.isArray(fromLs)) {
            memoryAlertsCache = fromLs;
            return fromLs;
        }
        return [];
    }

    function writeLocalAlerts(list, notifyBroadcast = true) {
        const arr = Array.isArray(list) ? list : [];
        memoryAlertsCache = arr;

        // 1. Écriture principale haute capacité dans IndexedDB (centaines de Mo / Go)
        idbSet(IDB_ALERTS_KEY, arr).catch(() => {});

        // 2. Miroir localStorage si la taille reste sous le seuil sûr (< 4 Mo)
        try {
            const serialized = JSON.stringify(arr);
            if (serialized.length <= LOCALSTORAGE_SAFE_CHAR_LIMIT) {
                localStorage.setItem(STORAGE_KEY, serialized);
                storedInIndexedDBOnly = false;
            } else {
                storedInIndexedDBOnly = true;
                localStorage.setItem(STORAGE_KEY, JSON.stringify({
                    __storedInIndexedDB: true,
                    count: arr.length,
                    lastSync: new Date().toISOString()
                }));
            }
        } catch (e) {
            // Quota localStorage dépassé -> bascule transparente en mode IndexedDB exclusif sans blocage
            storedInIndexedDBOnly = true;
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify({
                    __storedInIndexedDB: true,
                    count: arr.length,
                    lastSync: new Date().toISOString()
                }));
            } catch (_) {}
        }

        if (notifyBroadcast && broadcastChannel) {
            try { broadcastChannel.postMessage({ type: 'GA_DB_UPDATED', count: arr.length }); } catch (e) {}
        }
    }

    async function hydraterDepuisIndexedDB(forceReplace = false) {
        try {
            const fromIdb = await idbGet(IDB_ALERTS_KEY);
            const fromLs = readLocalStorageAlertsRaw();
            if (Array.isArray(fromIdb) && (forceReplace || !Array.isArray(memoryAlertsCache) || fromIdb.length >= (fromLs ? fromLs.length : 0))) {
                memoryAlertsCache = fromIdb;
                try {
                    window.dispatchEvent(new CustomEvent('ga-db-synced', { detail: { count: fromIdb.length, source: 'indexeddb' } }));
                } catch (e) {}
            } else if (Array.isArray(fromLs) && fromLs.length > 0) {
                memoryAlertsCache = fromLs;
                idbSet(IDB_ALERTS_KEY, fromLs).catch(() => {});
            }

            const actIdb = await idbGet(IDB_ACTIONS_KEY);
            if (Array.isArray(actIdb) && (forceReplace || !Array.isArray(memoryActionsCache))) {
                memoryActionsCache = actIdb;
            }
        } catch (e) {}
        return readLocalAlerts();
    }

    const readyPromise = hydraterDepuisIndexedDB(false);

    async function getAuthHeaders(requireAdmin = false) {
        const token = requireAdmin
            ? await window.GAAuth.ensureValidAdminIdToken()
            : await window.GAAuth.ensureValidUserIdToken();
        if (!token) throw new Error("Session Firebase non authentifiée.");
        return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    }

    async function listCollectionDocs(collectionName, headers) {
        const results = [];
        let pageToken = '';
        do {
            const q = pageToken ? `?pageSize=300&pageToken=${encodeURIComponent(pageToken)}` : '?pageSize=300';
            const resp = await fetchWithTimeout(`${getBaseUrl()}/${collectionName}${q}`, { method: 'GET', headers });
            if (resp.status === 404) return [];
            if (!resp.ok) {
                const err = new Error(`Erreur lecture Firestore (${collectionName} : HTTP ${resp.status})`);
                err.status = resp.status;
                throw err;
            }
            const json = await resp.json();
            const docs = Array.isArray(json.documents) ? json.documents : [];
            docs.forEach(d => results.push(docToObject(d)));
            pageToken = json.nextPageToken || '';
        } while (pageToken);
        return results;
    }

    // Requête structurée pour les comptes régionaux (respecte les règles Firestore côté serveur)
    function computeBddAudienceKey(alertObj) {
        if (!alertObj) return 'SIEGE_ONLY';
        if (Boolean(alertObj.estDiffuseeNationale) || String(alertObj.bddAudienceKey || '').toUpperCase() === 'NATIONALE') {
            return 'NATIONALE';
        }
        const espace = String(alertObj.espaceSaisie || '').toUpperCase().trim();
        const reg = window.GAAuth ? window.GAAuth.normaliserRegion(alertObj.regionConcernee) : String(alertObj.regionConcernee || '').toUpperCase().trim();
        if (espace === 'SIEGE' || !reg || reg === 'SIEGE') {
            return 'SIEGE_ONLY';
        }
        return `REGION_${reg}`;
    }

    async function runAlertsQueryForRegionalUser(user, headers) {
        const baseParent = getBaseUrl().replace(/\/documents$/, '/documents');
        const url = `${baseParent}:runQuery`;
        const region = window.GAAuth.normaliserRegion(user.region);
        const username = user.username;

        // Requêtes mono-champ (aucun index composite Firestore requis) + repli historique isolé
        const queries = [
            // 1. Alertes régionales de sa région concernée (clé mono-champ)
            {
                structuredQuery: {
                    from: [{ collectionId: ALERTS_COLLECTION }],
                    where: {
                        fieldFilter: { field: { fieldPath: 'bddAudienceKey' }, op: 'EQUAL', value: { stringValue: `REGION_${region}` } }
                    }
                }
            },
            // 2. Alertes publiées au réseau national
            {
                structuredQuery: {
                    from: [{ collectionId: ALERTS_COLLECTION }],
                    where: {
                        fieldFilter: { field: { fieldPath: 'bddAudienceKey' }, op: 'EQUAL', value: { stringValue: 'NATIONALE' } }
                    }
                }
            },
            // 3. Alertes créées par le contrôleur (y compris inter-régions)
            {
                structuredQuery: {
                    from: [{ collectionId: ALERTS_COLLECTION }],
                    where: {
                        fieldFilter: { field: { fieldPath: 'creePar' }, op: 'EQUAL', value: { stringValue: username } }
                    }
                }
            },
            // 4. Alertes où il est désigné comme contrôleur
            {
                structuredQuery: {
                    from: [{ collectionId: ALERTS_COLLECTION }],
                    where: {
                        fieldFilter: { field: { fieldPath: 'controleur' }, op: 'EQUAL', value: { stringValue: username } }
                    }
                }
            },
            // 5. Repli historique (anciennes alertes sans bddAudienceKey, isolé en try/catch)
            {
                structuredQuery: {
                    from: [{ collectionId: ALERTS_COLLECTION }],
                    where: {
                        compositeFilter: {
                            op: 'AND',
                            filters: [
                                { fieldFilter: { field: { fieldPath: 'regionConcernee' }, op: 'EQUAL', value: { stringValue: region } } },
                                { fieldFilter: { field: { fieldPath: 'espaceSaisie' }, op: 'EQUAL', value: { stringValue: 'REGIONAL' } } }
                            ]
                        }
                    }
                }
            }
        ];

        const merged = new Map();
        let anySuccess = false;
        let lastError = null;
        for (const body of queries) {
            try {
                const resp = await fetchWithTimeout(url, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify(body)
                });
                if (!resp.ok) {
                    lastError = new Error(`Erreur requête Firestore (${resp.status})`);
                    lastError.status = resp.status;
                    continue;
                }
                anySuccess = true;
                const rows = await resp.json();
                if (Array.isArray(rows)) {
                    rows.forEach(entry => {
                        if (entry && entry.document) {
                            const obj = docToObject(entry.document);
                            if (obj.id) merged.set(obj.id, obj);
                        }
                    });
                }
            } catch (err) {
                lastError = err;
            }
        }
        if (!anySuccess && lastError) throw lastError;
        return [...merged.values()];
    }

    // =========================================================================
    // SYNCHRONISATION PRINCIPALE DES ALERTES (FIRESTORE <-> CACHE LOCAL)
    // =========================================================================
    async function syncFromFirestore(silent = false) {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur) return readLocalAlerts();
        try {
            const headers = await getAuthHeaders(false);
            let remoteAlerts = [];
            if (window.GAAuth.isAdmin(cur) || window.GAAuth.isSiegeUser(cur)) {
                remoteAlerts = await listCollectionDocs(ALERTS_COLLECTION, headers);
            } else {
                remoteAlerts = await runAlertsQueryForRegionalUser(cur, headers);
            }

            // Vérifier les éventuels masques individuels de l'utilisateur
            let hiddenIds = new Set();
            if (cur.uid && !window.GAAuth.isAdmin(cur)) {
                try {
                    const hResp = await fetchWithTimeout(
                        `${getBaseUrl()}/${HIDDEN_COLLECTION}/${encodeURIComponent(cur.uid)}`,
                        { method: 'GET', headers }
                    );
                    if (hResp.ok) {
                        const hObj = docToObject(await hResp.json());
                        if (Array.isArray(hObj.hiddenIds)) {
                            hiddenIds = new Set(hObj.hiddenIds);
                        }
                    }
                } catch (e) {}
            }

            const mergedMap = new Map();
            remoteAlerts.forEach(a => {
                if (a && a.id && !hiddenIds.has(a.id)) {
                    mergedMap.set(a.id, {
                        ...a,
                        regionConcernee: window.GAAuth.normaliserRegion(a.regionConcernee)
                    });
                }
            });

            // Préserver et retenter la synchro des alertes archivées localement en attente de Cloud
            const localPending = readLocalAlerts().filter(a => a && a._pendingCloudSync && a.id && !hiddenIds.has(a.id));
            for (const pending of localPending) {
                if (mergedMap.has(pending.id)) continue;
                const cleanDoc = {
                    ...pending,
                    regionConcernee: window.GAAuth.normaliserRegion(pending.regionConcernee),
                    bddAudienceKey: computeBddAudienceKey(pending)
                };
                delete cleanDoc._pendingCloudSync;
                let pushed = false;
                try {
                    const pResp = await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(sanitizeDocId(pending.id))}`, {
                        method: 'PATCH',
                        headers,
                        body: JSON.stringify(objectToFields(cleanDoc))
                    });
                    if (pResp.ok) pushed = true;
                } catch (e) {}
                mergedMap.set(pending.id, pushed ? cleanDoc : pending);
            }

            const visibleRemote = [...mergedMap.values()].sort((a, b) => {
                const ta = String(a.dateCreation || a.dateMaj || a.dateAlerte || '');
                const tb = String(b.dateCreation || b.dateMaj || b.dateAlerte || '');
                return tb.localeCompare(ta);
            });

            writeLocalAlerts(visibleRemote);
            try {
                window.dispatchEvent(new CustomEvent('ga-db-synced', { detail: { count: visibleRemote.length, source: 'firestore' } }));
            } catch (e) {}
            return visibleRemote;
        } catch (err) {
            if (!silent) {
                console.warn('[GA Firestore sync]', err.message || err);
            }
            return readLocalAlerts();
        }
    }

    async function upsertAlert(alertObj) {
        if (!alertObj) throw new Error('Alerte invalide.');
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        const docId = sanitizeDocId(alertObj.id);
        const normReg = window.GAAuth ? window.GAAuth.normaliserRegion(alertObj.regionConcernee) : alertObj.regionConcernee;
        const normalized = {
            ...alertObj,
            id: docId,
            regionConcernee: normReg,
            bddAudienceKey: computeBddAudienceKey({ ...alertObj, regionConcernee: normReg }),
            firebaseUid: (cur && cur.uid) || alertObj.firebaseUid || '',
            dateMaj: new Date().toISOString()
        };
        delete normalized._pendingCloudSync;

        // Mise à jour immédiate du cache local (en tête de liste)
        const pendingLocal = { ...normalized, _pendingCloudSync: true };
        const local = readLocalAlerts().filter(a => a.id !== docId);
        local.unshift(pendingLocal);
        writeLocalAlerts(local);
        try {
            window.dispatchEvent(new CustomEvent('ga-db-synced', { detail: { id: docId, source: 'local-upsert' } }));
        } catch (e) {}

        // Écriture Cloud Firestore
        const headers = await getAuthHeaders(false);
        const resp = await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(docId)}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(objectToFields(normalized))
        });
        if (!resp.ok) {
            const err = new Error(`Échec sauvegarde Firestore (HTTP ${resp.status}). Vérifiez les règles firestore.rules.`);
            err.status = resp.status;
            throw err;
        }

        // Marquer comme synchronisé dans le cache local
        const latestLocal = readLocalAlerts().filter(a => a.id !== docId);
        latestLocal.unshift(normalized);
        writeLocalAlerts(latestLocal);
        try {
            window.dispatchEvent(new CustomEvent('ga-db-synced', { detail: { id: docId, source: 'firestore-upsert' } }));
        } catch (e) {}

        // Archivage automatique GitHub par Année/Mois (archives/AAAA/MM/) en arrière-plan si token configuré
        if (getGitHubToken()) {
            const ctx = normalized.centreConcerne || normalized.regionConcernee || normalized.reference || docId;
            archiverSurGitHub('GA_ALERTES', ctx, [normalized]).catch(() => {});
        }
        return normalized;
    }

    async function deleteAlert(alertId) {
        const docId = sanitizeDocId(alertId);
        const existingTarget = readLocalAlerts().find(a => a && a.id === docId) || null;
        writeLocalAlerts(readLocalAlerts().filter(a => a.id !== docId));

        const headers = await getAuthHeaders(false);
        const resp = await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(docId)}`, {
            method: 'DELETE',
            headers
        });
        if (!resp.ok && resp.status !== 404) {
            throw new Error(`Échec suppression Firestore (HTTP ${resp.status}).`);
        }
        if (existingTarget && getGitHubToken()) {
            supprimerDeArchiveGitHub('GA_ALERTES', [docId], existingTarget).catch(() => {});
        }
        return true;
    }

    // =========================================================================
    // ADMINISTRATION (ONGLET 2 DE GESTIONACCES.HTML) : SNAPSHOTS, MASQUES & AUDIT
    // =========================================================================
    function extraireDonneesUtilisateur(username) {
        const target = String(username || '').trim().toLowerCase();
        const all = readLocalAlerts();
        const acc = window.GAAuth && window.GAAuth.GA_USERS.find(u => u.username.toLowerCase() === target);
        if (!acc) return [];
        if (acc.role === 'ADMIN' || acc.role === 'DIRECTEUR') return all;
        const reg = window.GAAuth.normaliserRegion(acc.region);
        return all.filter(a => {
            const c1 = String(a.creePar || '').trim().toLowerCase();
            const c2 = String(a.controleur || '').trim().toLowerCase();
            const aReg = window.GAAuth.normaliserRegion(a.regionConcernee);
            if (acc.role === 'CHEF_SERVICE') return c1 === target || c2 === target || a.espaceSaisie === 'SIEGE';
            return c1 === target || c2 === target || (Boolean(reg) && aReg === reg);
        });
    }

    async function restaurerDonneesUtilisateurJson(username, importedAlerts) {
        const headers = await getAuthHeaders(true);
        let count = 0;
        for (const item of importedAlerts) {
            if (!item || typeof item !== 'object') continue;
            const docId = sanitizeDocId(item.id);
            const rec = { ...item, id: docId };
            const resp = await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(docId)}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(objectToFields(rec))
            });
            if (resp.ok) count++;
        }
        await window.GALicenseService.writeAuditEntry('RESTAURATION_JSON', username, `${count} alerte(s) restaurée(s) depuis fichier JSON dans Firestore.`);
        await syncFromFirestore(true);
        return { restored: count };
    }

    async function listerSnapshotsBackup() {
        const headers = await getAuthHeaders(true);
        const docs = await listCollectionDocs(BACKUPS_COLLECTION, headers);
        return docs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }

    async function creerSnapshotBackup(motif, autoTag = false) {
        const headers = await getAuthHeaders(true);
        const all = await listCollectionDocs(ALERTS_COLLECTION, headers);
        const snapId = `SNAP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const alertsJson = JSON.stringify(all);
        const snapObj = {
            id: snapId,
            createdAt: new Date().toISOString(),
            motif: String(motif || '').trim() || (autoTag ? 'Snapshot automatique avant vidage global' : 'Point de sauvegarde manuel'),
            count: all.length,
            cloturees: all.filter(a => a.etatAlerte === 'CLOTUREE').length,
            enCours: all.filter(a => a.etatAlerte === 'EN_COURS').length,
            nonCloturees: all.filter(a => a.etatAlerte === 'NON_CLOTUREE').length,
            suivis: all.filter(a => Boolean(a.estSuivi)).length,
            sizeBytes: alertsJson.length,
            alertsPayload: alertsJson
        };
        const resp = await fetchWithTimeout(`${getBaseUrl()}/${BACKUPS_COLLECTION}/${encodeURIComponent(snapId)}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(objectToFields(snapObj))
        });
        if (!resp.ok) throw new Error(`Échec création snapshot Firestore (HTTP ${resp.status}).`);
        await window.GALicenseService.writeAuditEntry('CREATION_SNAPSHOT', 'GLOBAL', `${snapObj.motif} (${snapObj.count} alerte(s))`);
        return snapObj;
    }

    async function restaurerSnapshotBackup(snapId) {
        const headers = await getAuthHeaders(true);
        const resp = await fetchWithTimeout(`${getBaseUrl()}/${BACKUPS_COLLECTION}/${encodeURIComponent(snapId)}`, { method: 'GET', headers });
        if (!resp.ok) throw new Error(`Snapshot introuvable (HTTP ${resp.status}).`);
        const snap = docToObject(await resp.json());
        const list = snap.alertsPayload ? JSON.parse(snap.alertsPayload) : [];

        // Supprimer les alertes actuelles puis réécrire celles du snapshot
        const current = await listCollectionDocs(ALERTS_COLLECTION, headers);
        for (const a of current) {
            await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(sanitizeDocId(a.id))}`, { method: 'DELETE', headers });
        }
        for (const a of list) {
            const docId = sanitizeDocId(a.id);
            await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(docId)}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(objectToFields({ ...a, id: docId }))
            });
        }
        await window.GALicenseService.writeAuditEntry('RESTAURATION_SNAPSHOT', 'GLOBAL', `Snapshot restauré : ${snap.motif} (${list.length} alerte(s))`);
        await syncFromFirestore(true);
        return { count: list.length, motif: snap.motif };
    }

    async function supprimerSnapshotBackup(snapId) {
        const headers = await getAuthHeaders(true);
        const resp = await fetchWithTimeout(`${getBaseUrl()}/${BACKUPS_COLLECTION}/${encodeURIComponent(snapId)}`, { method: 'DELETE', headers });
        if (!resp.ok && resp.status !== 404) throw new Error(`Échec suppression snapshot (HTTP ${resp.status}).`);
        await window.GALicenseService.writeAuditEntry('SUPPRESSION_SNAPSHOT', 'GLOBAL', `Snapshot ${snapId} supprimé.`);
        return true;
    }

    async function viderBaseDonneesAdmin() {
        const headers = await getAuthHeaders(true);
        const autoSnap = await creerSnapshotBackup('Snapshot automatique avant vidage global Administrateur', true);
        const current = await listCollectionDocs(ALERTS_COLLECTION, headers);
        for (const a of current) {
            await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(sanitizeDocId(a.id))}`, { method: 'DELETE', headers });
        }
        const masks = await listCollectionDocs(HIDDEN_COLLECTION, headers);
        for (const m of masks) {
            await fetchWithTimeout(`${getBaseUrl()}/${HIDDEN_COLLECTION}/${encodeURIComponent(m.id)}`, { method: 'DELETE', headers });
        }
        writeLocalAlerts([]);
        try {
            window.dispatchEvent(new CustomEvent('ga-db-synced', { detail: { count: 0, source: 'admin-clear' } }));
        } catch (e) {}
        await window.GALicenseService.writeAuditEntry('VIDAGE_GLOBAL_BDD', 'GLOBAL', `BDD GA vidée (${autoSnap.count} alerte(s) sauvegardées dans ${autoSnap.id}).`);
        return autoSnap;
    }

    async function masquerAlertesUtilisateurActuel() {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur || !cur.uid) throw new Error('Session utilisateur introuvable.');
        const headers = await getAuthHeaders(false);
        const visibleLocal = readLocalAlerts();
        const existingHidden = new Set();

        try {
            const hResp = await fetchWithTimeout(
                `${getBaseUrl()}/${HIDDEN_COLLECTION}/${encodeURIComponent(cur.uid)}`,
                { method: 'GET', headers }
            );
            if (hResp.ok) {
                const hObj = docToObject(await hResp.json());
                if (Array.isArray(hObj.hiddenIds)) {
                    hObj.hiddenIds.forEach(id => existingHidden.add(id));
                }
            }
        } catch (e) {}

        let newlyMasked = 0;
        visibleLocal.forEach(a => {
            if (a && a.id && !existingHidden.has(a.id)) {
                existingHidden.add(a.id);
                newlyMasked++;
            }
        });

        const payload = {
            username: cur.username,
            region: window.GAAuth.normaliserRegion(cur.region),
            hiddenIds: [...existingHidden],
            updatedAt: new Date().toISOString()
        };

        const resp = await fetchWithTimeout(
            `${getBaseUrl()}/${HIDDEN_COLLECTION}/${encodeURIComponent(cur.uid)}`,
            {
                method: 'PATCH',
                headers,
                body: JSON.stringify(objectToFields(payload))
            }
        );
        if (!resp.ok) {
            throw new Error(`Échec du vidage de votre vue personnelle dans Firestore (HTTP ${resp.status}).`);
        }

        writeLocalAlerts([]);
        try {
            window.dispatchEvent(new CustomEvent('ga-db-synced', { detail: { count: 0, source: 'user-mask' } }));
        } catch (e) {}
        return { newlyMasked, totalMasked: existingHidden.size };
    }

    async function listerMasquesUtilisateurs() {
        const headers = await getAuthHeaders(true);
        const docs = await listCollectionDocs(HIDDEN_COLLECTION, headers);
        return docs.map(d => ({
            uid: d.id,
            username: d.username || '',
            hiddenCount: Array.isArray(d.hiddenIds) ? d.hiddenIds.length : 0
        }));
    }

    async function restaurerMasquesUtilisateur(username) {
        const headers = await getAuthHeaders(true);
        const docs = await listCollectionDocs(HIDDEN_COLLECTION, headers);
        const target = String(username || '').trim().toLowerCase();
        let cleared = 0;
        for (const d of docs) {
            if (String(d.username || '').trim().toLowerCase() === target) {
                cleared += Array.isArray(d.hiddenIds) ? d.hiddenIds.length : 0;
                await fetchWithTimeout(`${getBaseUrl()}/${HIDDEN_COLLECTION}/${encodeURIComponent(d.id)}`, { method: 'DELETE', headers });
            }
        }
        await window.GALicenseService.writeAuditEntry('RESTAURATION_MASQUES', username, `${cleared} masque(s) levé(s).`);
        return { cleared };
    }

    async function listerJournalAudit() {
        const headers = await getAuthHeaders(true);
        const docs = await listCollectionDocs(AUDIT_COLLECTION, headers);
        return docs.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
    }

    // =========================================================================
    // PARTAGE CIBLÉ (TRANSMETTRE), DIFFUSION NATIONALE & ALERTES REÇUES (LU/NON LU)
    // =========================================================================
    function getReadKeyForUser(user) {
        const u = user || (window.GAAuth && window.GAAuth.getCurrentUser());
        const id = (u && (u.uid || u.username)) ? String(u.uid || u.username).toLowerCase() : 'anon';
        return READ_STORAGE_PREFIX + id;
    }

    function readLocalSharedAlerts() {
        try {
            const raw = localStorage.getItem(SHARED_STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function writeLocalSharedAlerts(list) {
        try {
            localStorage.setItem(SHARED_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
        } catch (e) {}
    }

    function getHiddenSharesKeyForUser(user) {
        const u = user || (window.GAAuth && window.GAAuth.getCurrentUser());
        const id = (u && (u.uid || u.username)) ? String(u.uid || u.username).toLowerCase() : 'anon';
        return HIDDEN_SHARES_PREFIX + id;
    }

    function getHiddenPublishKeyForUser(user) {
        const u = user || (window.GAAuth && window.GAAuth.getCurrentUser());
        const id = (u && (u.uid || u.username)) ? String(u.uid || u.username).toLowerCase() : 'anon';
        return HIDDEN_PUBLISH_PREFIX + id;
    }

    function readLocalReadShareIds(user) {
        try {
            const raw = localStorage.getItem(getReadKeyForUser(user));
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function writeLocalReadShareIds(ids, user) {
        try {
            localStorage.setItem(getReadKeyForUser(user), JSON.stringify([...new Set(Array.isArray(ids) ? ids : [])]));
        } catch (e) {}
    }

    function readLocalHiddenShareIds(user) {
        try {
            const raw = localStorage.getItem(getHiddenSharesKeyForUser(user));
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function writeLocalHiddenShareIds(ids, user) {
        try {
            localStorage.setItem(getHiddenSharesKeyForUser(user), JSON.stringify([...new Set(Array.isArray(ids) ? ids : [])]));
        } catch (e) {}
    }

    function readLocalHiddenPublishIds(user) {
        try {
            const raw = localStorage.getItem(getHiddenPublishKeyForUser(user));
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function writeLocalHiddenPublishIds(ids, user) {
        try {
            localStorage.setItem(getHiddenPublishKeyForUser(user), JSON.stringify([...new Set(Array.isArray(ids) ? ids : [])]));
        } catch (e) {}
    }

    async function persistUserShareState(cur, readList, hiddenList, hiddenPublishList) {
        if (!cur || !cur.uid) return;
        try {
            const headers = await getAuthHeaders(false);
            await fetchWithTimeout(`${getBaseUrl()}/${READS_COLLECTION}/${encodeURIComponent(cur.uid)}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(objectToFields({
                    username: cur.username,
                    readIds: [...new Set(readList)],
                    hiddenShareIds: [...new Set(hiddenList)],
                    hiddenPublishIds: [...new Set(hiddenPublishList)],
                    updatedAt: new Date().toISOString()
                }))
            });
        } catch (e) {}
    }

    function canReceiveSharedAlert(share, user) {
        const u = user || (window.GAAuth && window.GAAuth.getCurrentUser());
        if (!share || !u) return false;
        const isSiege = window.GAAuth.isSiegeUser(u);
        const audience = String(share.audienceKey || '').toUpperCase().trim();
        const isNat = audience === 'NATIONALE' || share.portee === 'NATIONALE' || share.typePartage === 'DIFFUSION_NATIONALE';
        if (isNat) {
            if (isSiege) return true;
            const uName = String(u.username || '').trim().toLowerCase();
            const uReg = window.GAAuth.normaliserRegion(u.region);
            const srcCreator = String(share.sourceCreateur || share.creePar || '').trim().toLowerCase();
            const srcCtrl = String(share.controleur || '').trim().toLowerCase();
            const srcReg = window.GAAuth.normaliserRegion(share.sourceRegionOrigine || share.regionOrigine);
            // Le contrôleur créateur et les contrôleurs de sa région disposent déjà de l'alerte
            if (srcCreator && uName === srcCreator) return false;
            if (srcCtrl && uName === srcCtrl && srcReg && srcReg !== 'SIEGE') return false;
            if (srcReg && srcReg !== 'SIEGE' && uReg && uReg === srcReg) return false;
            return true;
        }
        if (isSiege) return true;
        if (audience === 'SIEGE_ONLY' || share.portee === 'SIEGE_UNIQUEMENT') return false;
        const ur = window.GAAuth.normaliserRegion(u.region);
        const orig = window.GAAuth.normaliserRegion(share.regionOrigine);
        return (Boolean(ur) && (audience === `REGION_${ur}` || orig === ur)) ||
               String(share.emetteur || '').toLowerCase() === String(u.username || '').toLowerCase();
    }

    async function runSharedAlertsQueryForRegionalUser(user, headers) {
        const url = `${getBaseUrl()}:runQuery`;
        const reg = window.GAAuth.normaliserRegion(user.region);
        const queries = [
            {
                structuredQuery: {
                    from: [{ collectionId: SHARED_COLLECTION }],
                    where: { fieldFilter: { field: { fieldPath: 'audienceKey' }, op: 'EQUAL', value: { stringValue: 'NATIONALE' } } }
                }
            },
            {
                structuredQuery: {
                    from: [{ collectionId: SHARED_COLLECTION }],
                    where: { fieldFilter: { field: { fieldPath: 'audienceKey' }, op: 'EQUAL', value: { stringValue: `REGION_${reg}` } } }
                }
            },
            {
                structuredQuery: {
                    from: [{ collectionId: SHARED_COLLECTION }],
                    where: { fieldFilter: { field: { fieldPath: 'emetteur' }, op: 'EQUAL', value: { stringValue: user.username } } }
                }
            }
        ];

        const merged = new Map();
        for (const body of queries) {
            const resp = await fetchWithTimeout(url, { method: 'POST', headers, body: JSON.stringify(body) });
            if (!resp.ok) {
                const err = new Error(`Erreur requête alertes reçues Firestore (HTTP ${resp.status})`);
                err.status = resp.status;
                throw err;
            }
            const rows = await resp.json();
            if (Array.isArray(rows)) {
                rows.forEach(entry => {
                    if (entry && entry.document) {
                        const obj = docToObject(entry.document);
                        const sid = obj.shareId || obj.id;
                        if (sid) merged.set(sid, { ...obj, shareId: sid });
                    }
                });
            }
        }
        return [...merged.values()];
    }

    async function syncSharedAlertsFromFirestore(silent = true) {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur) return { shares: [], readIds: [] };
        try {
            const headers = await getAuthHeaders(false);
            let remoteShares = [];
            if (window.GAAuth.isAdmin(cur) || window.GAAuth.isSiegeUser(cur)) {
                remoteShares = (await listCollectionDocs(SHARED_COLLECTION, headers)).map(d => ({ ...d, shareId: d.shareId || d.id }));
            } else {
                remoteShares = await runSharedAlertsQueryForRegionalUser(cur, headers);
            }

            const remoteMap = new Map();
            remoteShares.forEach(s => {
                const sid = s.shareId || s.id;
                if (sid) remoteMap.set(sid, { ...s, shareId: sid });
            });

            // Préserver et retenter la synchro des alertes partagées localement en attente de Cloud
            const localPending = readLocalSharedAlerts().filter(s => s && s._pendingCloudSync);
            for (const pending of localPending) {
                const sid = pending.shareId || pending.id;
                if (!sid || remoteMap.has(sid)) continue;
                const cleanDoc = { ...pending };
                delete cleanDoc._pendingCloudSync;
                let pushed = false;
                try {
                    const pResp = await fetchWithTimeout(`${getBaseUrl()}/${SHARED_COLLECTION}/${encodeURIComponent(sid)}`, {
                        method: 'PATCH',
                        headers,
                        body: JSON.stringify(objectToFields(cleanDoc))
                    });
                    if (pResp.ok) pushed = true;
                } catch (e) {}
                remoteMap.set(sid, pushed ? { ...cleanDoc, shareId: sid } : { ...pending, shareId: sid });
            }

            remoteShares = [...remoteMap.values()]
                .filter(s => canReceiveSharedAlert(s, cur))
                .sort((a, b) => String(b.dateEnvoi || '').localeCompare(String(a.dateEnvoi || '')));

            writeLocalSharedAlerts(remoteShares);

            // Lectures & masques individuels de l'utilisateur connecté (ga_alertes_lues/{uid})
            const localReads = new Set(readLocalReadShareIds(cur));
            const localHidden = new Set(readLocalHiddenShareIds(cur));
            const localHiddenPub = new Set(readLocalHiddenPublishIds(cur));
            if (cur.uid) {
                try {
                    const rResp = await fetchWithTimeout(
                        `${getBaseUrl()}/${READS_COLLECTION}/${encodeURIComponent(cur.uid)}`,
                        { method: 'GET', headers }
                    );
                    if (rResp.ok) {
                        const rObj = docToObject(await rResp.json());
                        if (Array.isArray(rObj.readIds)) {
                            rObj.readIds.forEach(id => localReads.add(id));
                        }
                        if (Array.isArray(rObj.hiddenShareIds)) {
                            rObj.hiddenShareIds.forEach(id => localHidden.add(id));
                        }
                        if (Array.isArray(rObj.hiddenPublishIds)) {
                            rObj.hiddenPublishIds.forEach(id => localHiddenPub.add(id));
                        }
                    }
                } catch (e) {}
            }
            const mergedReadIds = [...localReads];
            const mergedHiddenIds = [...localHidden];
            const mergedHiddenPubIds = [...localHiddenPub];
            writeLocalReadShareIds(mergedReadIds, cur);
            writeLocalHiddenShareIds(mergedHiddenIds, cur);
            writeLocalHiddenPublishIds(mergedHiddenPubIds, cur);

            try {
                window.dispatchEvent(new CustomEvent('ga-shared-synced', { detail: { count: remoteShares.length, readCount: mergedReadIds.length } }));
            } catch (e) {}
            return { shares: remoteShares, readIds: mergedReadIds, hiddenIds: mergedHiddenIds, hiddenPublishIds: mergedHiddenPubIds };
        } catch (err) {
            if (!silent) console.warn('[GA Shared Alerts sync]', err.message || err);
            const fallbackShares = readLocalSharedAlerts().filter(s => canReceiveSharedAlert(s, cur));
            return {
                shares: fallbackShares,
                readIds: readLocalReadShareIds(cur),
                hiddenIds: readLocalHiddenShareIds(cur),
                hiddenPublishIds: readLocalHiddenPublishIds(cur)
            };
        }
    }

    async function markSharedAlertAsRead(shareId) {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur || !shareId) return [];
        const currentIds = new Set(readLocalReadShareIds(cur));
        const already = currentIds.has(shareId);
        currentIds.add(shareId);
        const list = [...currentIds];
        writeLocalReadShareIds(list, cur);
        const hiddenList = readLocalHiddenShareIds(cur);
        const hiddenPublishList = readLocalHiddenPublishIds(cur);

        try {
            window.dispatchEvent(new CustomEvent('ga-shared-synced', { detail: { readId: shareId } }));
        } catch (e) {}

        if (!already && cur.uid) {
            await persistUserShareState(cur, list, hiddenList, hiddenPublishList);
        }
        return list;
    }

    async function purgeAllSharedDocsAdminIfAllowed() {
        let cloudClearedGlobal = false;
        try {
            const headers = await getAuthHeaders(true);
            const remoteDocs = await listCollectionDocs(SHARED_COLLECTION, headers);
            for (const d of remoteDocs) {
                const docId = d.shareId || d.id;
                if (!docId) continue;
                await fetchWithTimeout(`${getBaseUrl()}/${SHARED_COLLECTION}/${encodeURIComponent(docId)}`, {
                    method: 'DELETE',
                    headers
                });
            }
            cloudClearedGlobal = true;
            writeLocalSharedAlerts([]);
        } catch (e) {
            writeLocalSharedAlerts([]);
        }
        return cloudClearedGlobal;
    }

    async function viderAlertesRecuesUtilisateur() {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur) throw new Error('Session utilisateur introuvable.');
        const isAdminUser = window.GAAuth.isAdmin(cur);
        const currentShares = readLocalSharedAlerts().filter(s => canReceiveSharedAlert(s, cur));
        const hiddenSet = new Set(readLocalHiddenShareIds(cur));
        const readSet = new Set(readLocalReadShareIds(cur));
        const hiddenPubList = readLocalHiddenPublishIds(cur);
        let clearedCount = 0;

        currentShares.forEach(s => {
            const sid = s.shareId || s.id;
            if (sid && !hiddenSet.has(sid)) {
                hiddenSet.add(sid);
                readSet.add(sid);
                clearedCount++;
            }
        });

        let cloudClearedGlobal = false;
        if (isAdminUser) {
            cloudClearedGlobal = await purgeAllSharedDocsAdminIfAllowed();
        }

        const hiddenList = [...hiddenSet];
        const readList = [...readSet];
        writeLocalHiddenShareIds(hiddenList, cur);
        writeLocalReadShareIds(readList, cur);
        await persistUserShareState(cur, readList, hiddenList, hiddenPubList);

        try {
            window.dispatchEvent(new CustomEvent('ga-shared-synced', { detail: { cleared: clearedCount, global: cloudClearedGlobal } }));
        } catch (e) {}

        return { clearedCount, global: isAdminUser && cloudClearedGlobal };
    }

    async function viderAlertesPublierSiege() {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur || !window.GAAuth.isSiegeUser(cur)) {
            throw new Error('L\'espace Publier est réservé aux comptes du Siège.');
        }
        const isAdminUser = window.GAAuth.isAdmin(cur);
        const allShares = readLocalSharedAlerts();
        const hiddenPubSet = new Set(readLocalHiddenPublishIds(cur));
        let clearedCount = 0;

        allShares.forEach(s => {
            const sid = s.shareId || s.id;
            if (sid && !hiddenPubSet.has(sid)) {
                hiddenPubSet.add(sid);
                clearedCount++;
            }
        });

        let cloudClearedGlobal = false;
        if (isAdminUser) {
            cloudClearedGlobal = await purgeAllSharedDocsAdminIfAllowed();
        }

        const hiddenPubList = [...hiddenPubSet];
        const readList = readLocalReadShareIds(cur);
        const hiddenList = readLocalHiddenShareIds(cur);
        writeLocalHiddenPublishIds(hiddenPubList, cur);
        await persistUserShareState(cur, readList, hiddenList, hiddenPubList);

        try {
            window.dispatchEvent(new CustomEvent('ga-shared-synced', { detail: { clearedPublish: clearedCount, global: cloudClearedGlobal } }));
        } catch (e) {}

        return { clearedCount, global: isAdminUser && cloudClearedGlobal };
    }

    async function reinitialiserTousLesCompteursUtilisateur() {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur) throw new Error('Session utilisateur introuvable.');
        const isAdminUser = window.GAAuth.isAdmin(cur);
        const allShares = readLocalSharedAlerts();
        const hiddenSet = new Set(readLocalHiddenShareIds(cur));
        const readSet = new Set(readLocalReadShareIds(cur));
        const hiddenPubSet = new Set(readLocalHiddenPublishIds(cur));

        allShares.forEach(s => {
            const sid = s.shareId || s.id;
            if (!sid) return;
            hiddenSet.add(sid);
            readSet.add(sid);
            hiddenPubSet.add(sid);
        });

        let cloudClearedGlobal = false;
        if (isAdminUser) {
            cloudClearedGlobal = await purgeAllSharedDocsAdminIfAllowed();
        }

        const readList = [...readSet];
        const hiddenList = [...hiddenSet];
        const hiddenPubList = [...hiddenPubSet];
        writeLocalReadShareIds(readList, cur);
        writeLocalHiddenShareIds(hiddenList, cur);
        writeLocalHiddenPublishIds(hiddenPubList, cur);
        await persistUserShareState(cur, readList, hiddenList, hiddenPubList);

        try {
            window.dispatchEvent(new CustomEvent('ga-shared-synced', { detail: { resetAll: true, global: cloudClearedGlobal } }));
        } catch (e) {}

        return { reset: true, global: isAdminUser && cloudClearedGlobal };
    }

    async function publishSharedAlert(alertObj, mode) {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur || !alertObj) throw new Error('Données insuffisantes pour le partage.');
        const isSiege = window.GAAuth.isSiegeUser(cur);
        const typePartage = mode === 'DIFFUSION_NATIONALE' ? 'DIFFUSION_NATIONALE' : 'PARTAGEE';

        if (typePartage === 'DIFFUSION_NATIONALE' && !isSiege) {
            throw new Error('La diffusion nationale est strictement réservée aux comptes du Siège.');
        }

        const alertId = sanitizeDocId(alertObj.alertId || alertObj.id);
        const existingLocal = readLocalSharedAlerts();
        if (existingLocal.some(s => s.alertId === alertId && s.typePartage === typePartage)) {
            return { alreadySent: true, typePartage };
        }

        let audienceKey = '';
        let portee = '';
        let regionOrigine = '';
        if (typePartage === 'DIFFUSION_NATIONALE') {
            audienceKey = 'NATIONALE';
            portee = 'NATIONALE';
            regionOrigine = window.GAAuth.normaliserRegion(
                alertObj.sourceRegionOrigine ||
                alertObj.regionOrigine ||
                alertObj.regionCreateur ||
                (String(alertObj.espaceSaisie || '').toUpperCase() === 'SIEGE' ? 'SIEGE' : alertObj.regionConcernee)
            ) || 'SIEGE';
        } else if (isSiege) {
            audienceKey = 'SIEGE_ONLY';
            portee = 'SIEGE_UNIQUEMENT';
            regionOrigine = 'SIEGE';
        } else {
            const uReg = window.GAAuth.normaliserRegion(cur.region);
            audienceKey = `REGION_${uReg}`;
            portee = 'SIEGE_ET_REGION';
            regionOrigine = uReg;
        }
        const sourceCreateur = alertObj.sourceCreateur || alertObj.creePar || alertObj.emetteur || cur.username;
        const sourceRegionOrigine = regionOrigine;

        const nowIso = new Date().toISOString();
        const shareId = sanitizeDocId(`sh-${typePartage === 'DIFFUSION_NATIONALE' ? 'nat' : 'trg'}-${alertId}`);
        const shareDoc = {
            id: shareId,
            shareId,
            alertId,
            reference: alertObj.reference || '',
            typePartage,
            portee,
            audienceKey,
            emetteur: cur.username,
            emetteurFonction: cur.fonction || cur.username,
            emetteurRole: cur.role || '',
            regionOrigine,
            sourceRegionOrigine,
            sourceCreateur,
            dateEnvoi: nowIso,
            // Snapshot complet de la fiche pour consultation directe (même avant archivage en BDD)
            dateAlerte: alertObj.dateAlerte || '',
            regionConcernee: window.GAAuth.normaliserRegion(alertObj.regionConcernee),
            centreConcerne: alertObj.centreConcerne || '',
            controleur: alertObj.controleur || alertObj.emetteur || cur.username,
            creePar: alertObj.creePar || alertObj.emetteur || cur.username,
            etatAlerte: alertObj.etatAlerte || 'NON_CLOTUREE',
            objet: alertObj.objet || '',
            description: alertObj.description || '',
            niveauRisque: alertObj.niveauRisque || 'ELEVE',
            risqueIdentifie: alertObj.risqueIdentifie || '',
            recommandation: alertObj.recommandation || '',
            avisResponsable: alertObj.avisResponsable || '',
            estModifiee: Boolean(alertObj.estModifiee),
            estSuivi: Boolean(alertObj.estSuivi),
            estTransmise: typePartage === 'PARTAGEE' ? true : Boolean(alertObj.estTransmise),
            estDiffuseeNationale: typePartage === 'DIFFUSION_NATIONALE' ? true : Boolean(alertObj.estDiffuseeNationale)
        };

        // Mise à jour immédiate du cache local (non marquée lue afin d'apparaître tout de suite dans « Afficher les alertes »)
        const pendingLocalDoc = { ...shareDoc, _pendingCloudSync: true };
        writeLocalSharedAlerts([pendingLocalDoc, ...existingLocal.filter(s => s.shareId !== shareId)]);
        try {
            window.dispatchEvent(new CustomEvent('ga-shared-synced', { detail: { shareId, typePartage } }));
        } catch (e) {}

        let cloudSynced = false;
        let cloudError = '';
        try {
            const headers = await getAuthHeaders(false);
            const resp = await fetchWithTimeout(`${getBaseUrl()}/${SHARED_COLLECTION}/${encodeURIComponent(shareId)}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(objectToFields(shareDoc))
            });
            if (resp.ok) {
                cloudSynced = true;
                const latestLocal = readLocalSharedAlerts();
                writeLocalSharedAlerts([shareDoc, ...latestLocal.filter(s => s.shareId !== shareId)]);
            } else {
                cloudError = `HTTP ${resp.status}`;
            }
        } catch (err) {
            cloudError = err.message || 'Réseau';
        }

        try {
            window.dispatchEvent(new CustomEvent('ga-shared-synced', { detail: { shareId, typePartage, cloudSynced } }));
        } catch (e) {}

        return { alreadySent: false, shareDoc, cloudSynced, cloudError };
    }

    // =========================================================================
    // HISTORIQUE DES ACTIONS BDD (CRÉATION, MODIFICATION, SUIVI, SUPPRESSION...)
    // =========================================================================
    function readLocalActionsLog() {
        if (Array.isArray(memoryActionsCache)) return memoryActionsCache;
        try {
            const raw = localStorage.getItem(ACTIONS_LOG_STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                memoryActionsCache = parsed;
                return parsed;
            }
            return [];
        } catch (e) {
            return [];
        }
    }

    function writeLocalActionsLog(list) {
        const arr = Array.isArray(list) ? list : [];
        memoryActionsCache = arr;
        idbSet(IDB_ACTIONS_KEY, arr).catch(() => {});
        try {
            const trimmed = arr.slice(0, 500);
            localStorage.setItem(ACTIONS_LOG_STORAGE_KEY, JSON.stringify(trimmed));
        } catch (e) {}
    }

    async function enregistrerActionHistorique(entry) {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur || !entry) return null;
        const nowIso = entry.date || new Date().toISOString();
        const id = sanitizeDocId(`act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
        const doc = {
            id,
            action: String(entry.action || 'Action'),
            par: String(entry.par || cur.username || ''),
            fonctionPar: String(cur.fonction || cur.role || ''),
            regionPar: window.GAAuth.normaliserRegion(cur.region),
            date: nowIso,
            alertId: String(entry.alertId || ''),
            reference: String(entry.reference || ''),
            regionConcernee: window.GAAuth.normaliserRegion(entry.regionConcernee),
            centreConcerne: String(entry.centreConcerne || ''),
            objet: String(entry.objet || ''),
            details: String(entry.details || '')
        };

        const pendingLocal = { ...doc, _pendingCloudSync: true };
        const existing = readLocalActionsLog().filter(x => x && x.id !== id);
        writeLocalActionsLog([pendingLocal, ...existing]);
        try {
            window.dispatchEvent(new CustomEvent('ga-actions-synced', { detail: { id } }));
        } catch (e) {}

        try {
            const headers = await getAuthHeaders(false);
            const resp = await fetchWithTimeout(`${getBaseUrl()}/${ACTIONS_LOG_COLLECTION}/${encodeURIComponent(id)}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(objectToFields(doc))
            });
            if (resp.ok) {
                const latest = readLocalActionsLog().filter(x => x && x.id !== id);
                writeLocalActionsLog([doc, ...latest]);
                try {
                    window.dispatchEvent(new CustomEvent('ga-actions-synced', { detail: { id, cloudSynced: true } }));
                } catch (e) {}
            }
        } catch (e) {}

        if (getGitHubToken()) {
            archiverSurGitHub('GA_HISTORIQUE', `${doc.action} (${doc.par})`, [doc]).catch(() => {});
        }
        return doc;
    }

    async function syncActionsLogFromFirestore(silent = true) {
        const cur = window.GAAuth && window.GAAuth.getCurrentUser();
        if (!cur) return readLocalActionsLog();
        try {
            const headers = await getAuthHeaders(false);
            let remote = [];
            if (window.GAAuth.isAdmin(cur) || window.GAAuth.isSiegeUser(cur)) {
                remote = await listCollectionDocs(ACTIONS_LOG_COLLECTION, headers);
            } else {
                const url = `${getBaseUrl()}:runQuery`;
                const reg = window.GAAuth.normaliserRegion(cur.region);
                const queries = [
                    {
                        structuredQuery: {
                            from: [{ collectionId: ACTIONS_LOG_COLLECTION }],
                            where: { fieldFilter: { field: { fieldPath: 'par' }, op: 'EQUAL', value: { stringValue: cur.username } } }
                        }
                    },
                    {
                        structuredQuery: {
                            from: [{ collectionId: ACTIONS_LOG_COLLECTION }],
                            where: { fieldFilter: { field: { fieldPath: 'regionConcernee' }, op: 'EQUAL', value: { stringValue: reg } } }
                        }
                    }
                ];
                const merged = new Map();
                for (const body of queries) {
                    try {
                        const resp = await fetchWithTimeout(url, { method: 'POST', headers, body: JSON.stringify(body) });
                        if (!resp.ok) continue;
                        const rows = await resp.json();
                        if (Array.isArray(rows)) {
                            rows.forEach(entry => {
                                if (entry && entry.document) {
                                    const obj = docToObject(entry.document);
                                    if (obj.id) merged.set(obj.id, obj);
                                }
                            });
                        }
                    } catch (e) {}
                }
                remote = [...merged.values()];
            }

            const mergedMap = new Map();
            remote.forEach(x => { if (x && x.id) mergedMap.set(x.id, x); });
            const localPending = readLocalActionsLog().filter(x => x && x._pendingCloudSync && x.id);
            for (const pending of localPending) {
                if (mergedMap.has(pending.id)) continue;
                const clean = { ...pending };
                delete clean._pendingCloudSync;
                let pushed = false;
                try {
                    const pResp = await fetchWithTimeout(`${getBaseUrl()}/${ACTIONS_LOG_COLLECTION}/${encodeURIComponent(pending.id)}`, {
                        method: 'PATCH',
                        headers,
                        body: JSON.stringify(objectToFields(clean))
                    });
                    if (pResp.ok) pushed = true;
                } catch (e) {}
                mergedMap.set(pending.id, pushed ? clean : pending);
            }

            const sorted = [...mergedMap.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
            writeLocalActionsLog(sorted);
            try {
                window.dispatchEvent(new CustomEvent('ga-actions-synced', { detail: { count: sorted.length } }));
            } catch (e) {}
            return sorted;
        } catch (err) {
            if (!silent) console.warn('[GA Actions Log sync]', err.message || err);
            return readLocalActionsLog();
        }
    }

    // =========================================================================
    // ARCHIVAGE HAUTE CAPACITÉ GITHUB PAR ANNÉE / MOIS (archives/AAAA/MM/)
    // MÊME PROCÉDURE QUE LA FCI (AUTO-PARTITIONNEMENT > 12 MO & GIT BLOBS API)
    // =========================================================================
    function getGitHubConfig() {
        try {
            const raw = localStorage.getItem(GITHUB_CONFIG_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    return {
                        owner: String(parsed.owner || DEFAULT_GITHUB_CONFIG.owner).trim(),
                        repo: String(parsed.repo || DEFAULT_GITHUB_CONFIG.repo).trim(),
                        branch: String(parsed.branch || DEFAULT_GITHUB_CONFIG.branch).trim(),
                        archiveFolder: String(parsed.archiveFolder || DEFAULT_GITHUB_CONFIG.archiveFolder).replace(/^\/+|\/+$/g, '') || 'archives'
                    };
                }
            }
        } catch (e) {}
        return { ...DEFAULT_GITHUB_CONFIG };
    }

    function setGitHubConfig(cfg = {}) {
        const current = getGitHubConfig();
        const next = {
            owner: String(cfg.owner || current.owner).trim(),
            repo: String(cfg.repo || current.repo).trim(),
            branch: String(cfg.branch || current.branch).trim(),
            archiveFolder: String(cfg.archiveFolder || current.archiveFolder).replace(/^\/+|\/+$/g, '') || 'archives'
        };
        try { localStorage.setItem(GITHUB_CONFIG_KEY, JSON.stringify(next)); } catch (e) {}
        return next;
    }

    function configurerStockageGitHub() {
        const cfg = getGitHubConfig();
        const repoActuel = `${cfg.owner}/${cfg.repo}`;
        const saisieRepo = prompt(
            "Configuration de l'espace d'archivage GitHub GA V1 (Multi-années / Haute capacité)\n\n" +
            "Dépôt cible au format proprietaire/depot :\n" +
            "• Par défaut (recommandé, privé) : FCI-APP/Gestion-des-alertes-archives\n" +
            "• Dépôt applicatif : FCI-APP/Gestion-des-alertes",
            repoActuel
        );
        if (saisieRepo === null) return cfg;
        const cleanRepo = saisieRepo.trim();
        const parts = cleanRepo.split('/').map(s => s.trim()).filter(Boolean);
        if (parts.length !== 2) return cfg;
        const [owner, repo] = parts;

        const saisieBranche = prompt(
            `Branche GitHub pour les archives (${owner}/${repo}) :\n• Par défaut : main`,
            cfg.branch
        );
        if (saisieBranche === null) return cfg;
        const branch = saisieBranche.trim() || 'main';
        return setGitHubConfig({ owner, repo, branch, archiveFolder: 'archives' });
    }

    function getGitHubToken() {
        try {
            return String(localStorage.getItem(GITHUB_TOKEN_KEY) || '').trim();
        } catch (e) {
            return '';
        }
    }

    function setGitHubToken(token) {
        const clean = String(token || '').trim();
        try {
            if (clean) localStorage.setItem(GITHUB_TOKEN_KEY, clean);
            else localStorage.removeItem(GITHUB_TOKEN_KEY);
        } catch (e) {}
        return clean;
    }

    function configurerGitHubToken() {
        const cfg = getGitHubConfig();
        const actuel = getGitHubToken();
        const saisie = prompt(
            `Configuration Archivage GitHub GA V1 (${cfg.owner}/${cfg.repo} — dossier ${cfg.archiveFolder}/AAAA/MM/)\n` +
            "Veuillez coller votre Fine-grained Personal Access Token (droits Contents : Read & Write) :\n" +
            "(Laissez vide pour supprimer le token enregistré)",
            actuel
        );
        if (saisie === null) {
            try { sessionStorage.setItem(GITHUB_PROMPT_DISMISSED_KEY, '1'); } catch (e) {}
            return actuel;
        }
        return setGitHubToken(saisie);
    }

    function encodeBase64UTF8(str) {
        const bytes = new TextEncoder().encode(String(str || ''));
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(binary);
    }

    function decodeBase64UTF8(b64) {
        const clean = String(b64 || '').replace(/\s+/g, '');
        const binary = atob(clean);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return new TextDecoder().decode(bytes);
    }

    function extraireAnneeMois(record) {
        const candidates = [];
        if (record && typeof record === 'object') {
            if (record.dateAlerte) candidates.push(record.dateAlerte);
            if (record.date) candidates.push(record.date);
            if (record.dateCreation) candidates.push(record.dateCreation);
            if (record.dateMaj) candidates.push(record.dateMaj);
            if (record.dateEnvoi) candidates.push(record.dateEnvoi);
        } else if (typeof record === 'string') {
            candidates.push(record);
        }

        for (const raw of candidates) {
            const str = String(raw || '').trim();
            if (!str) continue;
            // Format JJ/MM/AAAA
            if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(str)) {
                const [, m, y] = str.slice(0, 10).split('/');
                const mois = String(m).padStart(2, '0');
                if (Number(mois) >= 1 && Number(mois) <= 12) {
                    return { annee: y, mois, dossier: `${y}/${mois}`, tag: `${y}-${mois}` };
                }
            }
            // Format AAAA-MM-JJ ou ISO
            const isoMatch = str.match(/^(\d{4})-(\d{1,2})/);
            if (isoMatch) {
                const y = isoMatch[1];
                const mois = String(isoMatch[2]).padStart(2, '0');
                if (Number(mois) >= 1 && Number(mois) <= 12) {
                    return { annee: y, mois, dossier: `${y}/${mois}`, tag: `${y}-${mois}` };
                }
            }
        }

        const now = new Date();
        const annee = String(now.getFullYear());
        const mois = String(now.getMonth() + 1).padStart(2, '0');
        return { annee, mois, dossier: `${annee}/${mois}`, tag: `${annee}-${mois}` };
    }

    function buildGitHubHeaders(token, withJsonContent = false) {
        const headers = {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28'
        };
        if (withJsonContent) headers['Content-Type'] = 'application/json';
        return headers;
    }

    function enfilerEcritureGitHub(taskFn) {
        const next = githubWriteQueue.then(taskFn, taskFn);
        githubWriteQueue = next.catch(() => {});
        return next;
    }

    /**
     * Lit un fichier JSON sur GitHub (<= 1 Mo via Contents API, > 1 Mo jusqu'à 100 Mo via Git Blobs API).
     */
    async function lireFichierGitHub(cfg, token, cheminGitHub, knownSha = '') {
        const headers = buildGitHubHeaders(token, false);
        const contentsUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cheminGitHub}?ref=${encodeURIComponent(cfg.branch)}`;

        if (knownSha) {
            const blobUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/blobs/${knownSha}`;
            const blobRes = await fetchWithTimeout(blobUrl, { headers }, 25000);
            if (blobRes.ok) {
                const blobJson = await blobRes.json();
                const text = decodeBase64UTF8(blobJson.content || '');
                return { exists: true, sha: knownSha, json: JSON.parse(text) };
            }
        }

        const res = await fetchWithTimeout(contentsUrl, { headers }, 25000);
        if (res.status === 404) {
            return { exists: false, sha: '', json: null };
        }
        if (res.ok) {
            const fileData = await res.json();
            if (fileData && fileData.content) {
                const text = decodeBase64UTF8(fileData.content);
                return { exists: true, sha: fileData.sha || '', json: JSON.parse(text) };
            }
            if (fileData && fileData.sha) {
                const blobUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/blobs/${fileData.sha}`;
                const blobRes = await fetchWithTimeout(blobUrl, { headers }, 25000);
                if (blobRes.ok) {
                    const blobJson = await blobRes.json();
                    const text = decodeBase64UTF8(blobJson.content || '');
                    return { exists: true, sha: fileData.sha, json: JSON.parse(text) };
                }
            }
        }

        // Repli si le fichier dépasse 1 Mo et que Contents API renvoie 403 too_large
        if (res.status === 403) {
            const parentDir = cheminGitHub.split('/').slice(0, -1).join('/');
            const fileName = cheminGitHub.split('/').pop();
            const dirUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${parentDir}?ref=${encodeURIComponent(cfg.branch)}`;
            const dirRes = await fetchWithTimeout(dirUrl, { headers }, 20000);
            if (dirRes.ok) {
                const entries = await dirRes.json();
                const entry = Array.isArray(entries) ? entries.find(e => e.name === fileName) : null;
                if (entry && entry.sha) {
                    return lireFichierGitHub(cfg, token, cheminGitHub, entry.sha);
                }
            }
        }

        const errData = await res.json().catch(() => ({}));
        throw new Error(`HTTP ${res.status} : ${errData.message || 'Lecture GitHub impossible'}`);
    }

    function cheminFichierMensuel(cfg, typeArchive, infoPeriode, partie = 1) {
        const suffixePartie = partie > 1 ? `_part${partie}` : '';
        return `${cfg.archiveFolder}/${infoPeriode.dossier}/${typeArchive}_${infoPeriode.tag}${suffixePartie}.json`;
    }

    function mergeByIdArrays(existingArr, incomingArr) {
        const map = new Map();
        (Array.isArray(existingArr) ? existingArr : []).forEach(item => {
            if (item && typeof item === 'object' && item.id) {
                map.set(item.id, item);
            }
        });
        (Array.isArray(incomingArr) ? incomingArr : []).forEach(item => {
            if (item && typeof item === 'object' && item.id) {
                const clean = { ...item };
                delete clean._pendingCloudSync;
                map.set(item.id, { ...(map.get(item.id) || {}), ...clean });
            }
        });
        return [...map.values()];
    }

    /**
     * Archive un lot dans archives/AAAA/MM/{TYPE}_AAAA-MM.json
     * avec fusion sans écrasement par ID, gestion des conflits HTTP 409/422 et auto-partitionnement (> 12 Mo).
     */
    async function upsertMensuelGitHub(typeArchive, infoPeriode, donneesEntrantes, commitContext = '', tokenForce = '') {
        const token = tokenForce || getGitHubToken();
        if (!token) {
            return { success: false, reason: 'NO_TOKEN', message: 'Token GitHub non configuré.' };
        }

        const cfg = getGitHubConfig();
        const headers = buildGitHubHeaders(token, true);
        let partie = 1;

        while (partie <= 25) {
            const cheminGitHub = cheminFichierMensuel(cfg, typeArchive, infoPeriode, partie);
            const apiUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cheminGitHub}`;

            for (let tentative = 1; tentative <= 4; tentative++) {
                try {
                    const lecture = await lireFichierGitHub(cfg, token, cheminGitHub);
                    const existantDonnees = lecture.json && Array.isArray(lecture.json.donnees) ? lecture.json.donnees : [];
                    const fusionne = mergeByIdArrays(existantDonnees, donneesEntrantes);

                    const enveloppe = {
                        application: 'Gestion Des Alertes (GA) V1 © 2026 - 2027',
                        organisme: 'Barid Al-Maghrib - Direction Contrôle Générale - Division Contrôle Permanent',
                        formatVersion: '2.0-monthly',
                        typeArchive,
                        periode: infoPeriode.tag,
                        partie,
                        dateArchivage: new Date().toISOString(),
                        nbEnregistrements: fusionne.length,
                        donnees: fusionne
                    };

                    const jsonText = JSON.stringify(enveloppe);

                    // Auto-partitionnement : si le fichier dépasse 12 Mo, basculer sur _part2, _part3...
                    if (lecture.exists && jsonText.length > GITHUB_SHARD_MAX_BYTES) {
                        partie++;
                        break;
                    }

                    const bodyPayload = {
                        message: `[GA Archive ${infoPeriode.dossier}] ${typeArchive}${commitContext ? ' - ' + commitContext : ''} (${enveloppe.nbEnregistrements} élément(s))`,
                        content: encodeBase64UTF8(jsonText),
                        branch: cfg.branch
                    };
                    if (lecture.sha) bodyPayload.sha = lecture.sha;

                    const putRes = await fetchWithTimeout(apiUrl, {
                        method: 'PUT',
                        headers,
                        body: JSON.stringify(bodyPayload)
                    }, 30000);

                    if (putRes.status === 409 || putRes.status === 422) {
                        await new Promise(r => setTimeout(r, 250 * tentative));
                        continue;
                    }

                    if (!putRes.ok) {
                        const err = await putRes.json().catch(() => ({}));
                        throw new Error(`HTTP ${putRes.status} : ${err.message || 'Échec PUT GitHub'}`);
                    }

                    const result = await putRes.json();
                    return {
                        success: true,
                        path: cheminGitHub,
                        url: (result && result.content && result.content.html_url) || '',
                        count: enveloppe.nbEnregistrements
                    };
                } catch (error) {
                    if (tentative === 4) {
                        return { success: false, path: cheminGitHub, error: error.message || String(error) };
                    }
                    await new Promise(r => setTimeout(r, 300 * tentative));
                }
            }
        }

        return { success: false, error: 'Nombre maximal de volumes mensuels atteint (25).' };
    }

    async function archiverSurGitHub(typeArchive, commitContext, records, tokenForce = '') {
        const list = Array.isArray(records) ? records : (records ? [records] : []);
        if (list.length === 0) return { success: true, filesUpdated: 0, paths: [] };
        const byPeriod = new Map();
        list.forEach(item => {
            const info = extraireAnneeMois(item);
            if (!byPeriod.has(info.dossier)) byPeriod.set(info.dossier, { info, rows: [] });
            byPeriod.get(info.dossier).rows.push(item);
        });
        const paths = [];
        for (const bucket of byPeriod.values()) {
            const res = await enfilerEcritureGitHub(() =>
                upsertMensuelGitHub(typeArchive, bucket.info, bucket.rows, commitContext, tokenForce)
            );
            if (res.success && res.path) paths.push(res.path);
        }
        return { success: paths.length > 0, filesUpdated: paths.length, paths };
    }

    async function supprimerDeArchiveGitHub(typeArchive, idsToRemove, refRecord) {
        const token = getGitHubToken();
        if (!token || !Array.isArray(idsToRemove) || idsToRemove.length === 0) return { success: false, reason: 'NO_TOKEN' };
        const idSet = new Set(idsToRemove.map(String));
        const info = extraireAnneeMois(refRecord);
        const cfg = getGitHubConfig();
        const headers = buildGitHubHeaders(token, true);

        return enfilerEcritureGitHub(async () => {
            let updated = 0;
            for (let partie = 1; partie <= 25; partie++) {
                const cheminGitHub = cheminFichierMensuel(cfg, typeArchive, info, partie);
                try {
                    const lecture = await lireFichierGitHub(cfg, token, cheminGitHub);
                    if (!lecture.exists || !lecture.json || !Array.isArray(lecture.json.donnees)) {
                        if (partie === 1) break;
                        break;
                    }
                    const before = lecture.json.donnees.length;
                    const filtered = lecture.json.donnees.filter(x => x && !idSet.has(String(x.id)));
                    if (filtered.length === before) continue;

                    const enveloppe = {
                        ...lecture.json,
                        dateArchivage: new Date().toISOString(),
                        nbEnregistrements: filtered.length,
                        donnees: filtered
                    };
                    const apiUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cheminGitHub}`;
                    const putRes = await fetchWithTimeout(apiUrl, {
                        method: 'PUT',
                        headers,
                        body: JSON.stringify({
                            message: `[GA Archive ${info.dossier}] Suppression ${typeArchive} (${filtered.length} restant(s))`,
                            content: encodeBase64UTF8(JSON.stringify(enveloppe)),
                            sha: lecture.sha,
                            branch: cfg.branch
                        })
                    }, 25000);
                    if (putRes.ok) updated++;
                } catch (e) {
                    break;
                }
            }
            return { success: true, updated };
        });
    }

    /**
     * Liste toutes les archives JSON dans archives/AAAA/MM/ via Git Trees API (récursif, haute capacité).
     */
    async function listerArchivesGitHub(filtre = {}) {
        const token = getGitHubToken();
        if (!token) throw new Error('Token GitHub requis pour lister les archives.');
        const cfg = getGitHubConfig();
        const headers = buildGitHubHeaders(token, false);

        let prefixeCible = `${cfg.archiveFolder}/`;
        if (filtre && filtre.annee) {
            prefixeCible += `${String(filtre.annee).trim()}/`;
            if (filtre.mois) {
                prefixeCible += `${String(filtre.mois).trim().padStart(2, '0')}/`;
            }
        }

        const treeUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/trees/${encodeURIComponent(cfg.branch)}?recursive=1`;
        const res = await fetchWithTimeout(treeUrl, { headers }, 25000);
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(`HTTP ${res.status} : ${err.message || 'Impossible de lister le dépôt d\'archives'}`);
        }
        const data = await res.json();
        const tree = Array.isArray(data.tree) ? data.tree : [];

        return tree
            .filter(item => {
                if (!item || item.type !== 'blob') return false;
                if (!item.path.startsWith(prefixeCible) || !item.path.endsWith('.json')) return false;
                if (filtre && filtre.typeArchive) {
                    const name = item.path.split('/').pop() || '';
                    if (!name.startsWith(`${filtre.typeArchive}_`)) return false;
                }
                return true;
            })
            .map(item => {
                const segs = item.path.split('/');
                const folderOffset = cfg.archiveFolder.split('/').length;
                const annee = segs[folderOffset] || '—';
                const mois = segs[folderOffset + 1] || '—';
                return {
                    name: segs[segs.length - 1],
                    path: item.path,
                    annee,
                    mois,
                    periode: `${annee}-${mois}`,
                    sha: item.sha,
                    size: item.size || 0
                };
            })
            .sort((a, b) => b.path.localeCompare(a.path));
    }

    /**
     * Archive en masse toutes les alertes et l'historique présents en BDD locale vers GitHub
     * en les classant automatiquement par Année / Mois (archives/AAAA/MM/).
     */
    async function archiverTouteLaBDDSurGitHub(onProgress = null) {
        await readyPromise;

        let token = getGitHubToken();
        if (!token) token = configurerGitHubToken();
        if (!token) {
            return { success: false, message: 'Token GitHub requis pour archiver la BDD sur GitHub.' };
        }

        const cfg = getGitHubConfig();
        const allAlerts = readLocalAlerts();
        const allActions = readLocalActionsLog();

        const buckets = new Map();
        const addBucket = (type, item) => {
            if (!item || typeof item !== 'object') return;
            const info = extraireAnneeMois(item);
            const k = `${type}__${info.dossier}`;
            if (!buckets.has(k)) buckets.set(k, { type, info, data: [] });
            buckets.get(k).data.push(item);
        };

        allAlerts.forEach(a => addBucket('GA_ALERTES', a));
        allActions.forEach(h => addBucket('GA_HISTORIQUE', h));

        if (buckets.size === 0) {
            return { success: true, filesUpdated: 0, paths: [], message: 'Aucune alerte ou action en BDD locale à archiver.' };
        }

        const totalBuckets = buckets.size;
        let done = 0;
        const paths = [];
        const erreurs = [];

        for (const bucket of buckets.values()) {
            const res = await enfilerEcritureGitHub(() =>
                upsertMensuelGitHub(bucket.type, bucket.info, bucket.data, 'Archivage complet BDD GA V1', token)
            );
            done++;
            if (typeof onProgress === 'function') {
                try { onProgress(done, totalBuckets, res.path || bucket.info.dossier); } catch (e) {}
            }
            if (res.success && res.path) paths.push(res.path);
            else erreurs.push(`${bucket.type} ${bucket.info.dossier}: ${res.error || 'Erreur'}`);
        }

        if (paths.length === 0 && erreurs.length > 0) {
            return { success: false, filesUpdated: 0, paths, message: `Échec de l'archivage GitHub : ${erreurs[0]}` };
        }

        return {
            success: erreurs.length === 0,
            filesUpdated: paths.length,
            paths,
            message: `${paths.length} fichier(s) mensuel(s) archivé(s) dans ${cfg.owner}/${cfg.repo}/${cfg.archiveFolder}/AAAA/MM/` +
                (erreurs.length > 0 ? ` (${erreurs.length} erreur(s) partielle(s))` : '.')
        };
    }

    /**
     * Restaure les archives GitHub (toutes années/mois ou filtrées par annee/mois)
     * dans le stockage haute capacité IndexedDB + localStorage (et optionnellement Firestore).
     */
    async function restaurerDepuisGitHub(filtre = {}) {
        await readyPromise;

        let token = getGitHubToken();
        if (!token) token = configurerGitHubToken();
        if (!token) {
            return { success: false, message: 'Token GitHub requis pour restaurer les archives.' };
        }

        const cfg = getGitHubConfig();
        const fichiers = await listerArchivesGitHub(filtre);
        if (fichiers.length === 0) {
            return {
                success: true,
                count: 0,
                message: `Aucune archive JSON trouvée dans ${cfg.owner}/${cfg.repo}/${cfg.archiveFolder}/ pour ce filtre.`
            };
        }

        let alertsMerged = readLocalAlerts();
        let actionsMerged = readLocalActionsLog();
        const stats = { fichiers: 0, alertes: 0, historique: 0 };

        for (const f of fichiers) {
            try {
                const lecture = await lireFichierGitHub(cfg, token, f.path, f.sha);
                const archive = lecture.json;
                if (!archive || !Array.isArray(archive.donnees)) continue;

                const typeArch = String(archive.typeArchive || '').toUpperCase();
                if (typeArch === 'GA_HISTORIQUE') {
                    actionsMerged = mergeByIdArrays(actionsMerged, archive.donnees);
                    stats.historique += archive.donnees.length;
                    stats.fichiers++;
                } else {
                    alertsMerged = mergeByIdArrays(alertsMerged, archive.donnees);
                    stats.alertes += archive.donnees.length;
                    stats.fichiers++;
                }
            } catch (e) {
                console.warn(`[GA GitHub] Lecture ignorée pour ${f.path} :`, e);
            }
        }

        writeLocalAlerts(alertsMerged);
        writeLocalActionsLog(actionsMerged);

        // Optionnel : pousser les alertes restaurées vers Firestore si demandé par l'Administrateur
        if (filtre && filtre.pushToFirestore && window.GAAuth && window.GAAuth.isAdmin(window.GAAuth.getCurrentUser())) {
            try {
                const headers = await getAuthHeaders(true);
                for (const a of alertsMerged) {
                    if (!a || !a.id) continue;
                    const docId = sanitizeDocId(a.id);
                    const clean = { ...a, id: docId, bddAudienceKey: computeBddAudienceKey(a) };
                    delete clean._pendingCloudSync;
                    await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(docId)}`, {
                        method: 'PATCH',
                        headers,
                        body: JSON.stringify(objectToFields(clean))
                    }).catch(() => {});
                }
            } catch (e) {}
        }

        try {
            window.dispatchEvent(new CustomEvent('ga-db-synced', { detail: { count: alertsMerged.length, source: 'github-restore' } }));
            window.dispatchEvent(new CustomEvent('ga-actions-synced', { detail: { count: actionsMerged.length, source: 'github-restore' } }));
        } catch (e) {}

        return {
            success: true,
            count: stats.fichiers,
            stats,
            message: `${stats.fichiers} fichier(s) mensuel(s) restauré(s) depuis ${cfg.owner}/${cfg.repo}/${cfg.archiveFolder}/ (${stats.alertes} alerte(s), ${stats.historique} action(s) historique) vers la BDD haute capacité.`
        };
    }

    /**
     * Regroupe les alertes et actions locales par Année / Mois (AAAA/MM) pour affichage instantané.
     */
    function construireResumeArchivesLocales() {
        const allAlerts = readLocalAlerts();
        const allActions = readLocalActionsLog();
        const map = new Map();

        const touch = (info) => {
            if (!map.has(info.dossier)) {
                map.set(info.dossier, {
                    annee: info.annee,
                    mois: info.mois,
                    dossier: info.dossier,
                    tag: info.tag,
                    alertes: 0,
                    cloturees: 0,
                    ouvertes: 0,
                    historique: 0
                });
            }
            return map.get(info.dossier);
        };

        allAlerts.forEach(a => {
            const info = extraireAnneeMois(a);
            const row = touch(info);
            row.alertes++;
            if (String(a.etatAlerte || '').toUpperCase() === 'CLOTUREE') row.cloturees++;
            else row.ouvertes++;
        });

        allActions.forEach(h => {
            const info = extraireAnneeMois(h);
            const row = touch(info);
            row.historique++;
        });

        return [...map.values()].sort((a, b) => b.dossier.localeCompare(a.dossier));
    }

    /**
     * Exporte un fichier JSON haute capacité structuré par Année / Mois (archives/AAAA/MM).
     */
    function exporterBackupJsonParMois() {
        const allAlerts = readLocalAlerts();
        const allActions = readLocalActionsLog();
        const parPeriode = {};

        allAlerts.forEach(a => {
            const info = extraireAnneeMois(a);
            if (!parPeriode[info.dossier]) parPeriode[info.dossier] = { alertes: [], historique: [] };
            parPeriode[info.dossier].alertes.push(a);
        });
        allActions.forEach(h => {
            const info = extraireAnneeMois(h);
            if (!parPeriode[info.dossier]) parPeriode[info.dossier] = { alertes: [], historique: [] };
            parPeriode[info.dossier].historique.push(h);
        });

        const payload = {
            application: 'Gestion Des Alertes (GA) V1 © 2026 - 2027',
            organisme: 'Barid Al-Maghrib - Direction Contrôle Générale',
            formatVersion: '2.0-monthly-bundle',
            dateExport: new Date().toISOString(),
            totaux: { alertes: allAlerts.length, historique: allActions.length, periodes: Object.keys(parPeriode).length },
            archivesParAnneeMois: parPeriode
        };

        const stamp = new Date().toISOString().slice(0, 10);
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `GA_V1_Archives_AnneeMois_${stamp}.json`;
        a.click();
        URL.revokeObjectURL(url);
        return payload.totaux;
    }

    async function getStorageStats() {
        await readyPromise;
        const alertsArr = readLocalAlerts();
        const actionsArr = readLocalActionsLog();
        const sharedArr = readLocalSharedAlerts();
        let bytesApprox = 0;
        try {
            bytesApprox = JSON.stringify(alertsArr).length + JSON.stringify(actionsArr).length + JSON.stringify(sharedArr).length;
        } catch (e) {}

        let quotaBytes = 0;
        let usageBytes = 0;
        try {
            if (navigator.storage && typeof navigator.storage.estimate === 'function') {
                const est = await navigator.storage.estimate();
                quotaBytes = est.quota || 0;
                usageBytes = est.usage || 0;
            }
        } catch (e) {}

        const idbOk = Boolean(await openIndexedDB());
        const engine = idbOk
            ? (storedInIndexedDBOnly ? 'IndexedDB (Haute capacité)' : 'IndexedDB + localStorage')
            : 'localStorage';
        const cfg = getGitHubConfig();

        return {
            engine,
            storedInIndexedDBOnly,
            bytesApprox,
            quotaBytes,
            usageBytes,
            alertsCount: alertsArr.length,
            actionsCount: actionsArr.length,
            sharedCount: sharedArr.length,
            githubRepo: `${cfg.owner}/${cfg.repo}`,
            githubBranch: cfg.branch,
            archiveFolder: cfg.archiveFolder,
            githubConfigured: Boolean(getGitHubToken())
        };
    }

    window.GADatabase = {
        ready: readyPromise,
        STORAGE_KEY,
        SHARED_STORAGE_KEY,
        ACTIONS_LOG_STORAGE_KEY,
        DEFAULT_GITHUB_CONFIG,
        readLocalAlerts,
        writeLocalAlerts,
        hydraterDepuisIndexedDB,
        getStorageStats,
        syncFromFirestore,
        upsertAlert,
        deleteAlert,
        extraireDonneesUtilisateur,
        restaurerDonneesUtilisateurJson,
        listerSnapshotsBackup,
        creerSnapshotBackup,
        restaurerSnapshotBackup,
        supprimerSnapshotBackup,
        viderBaseDonneesAdmin,
        masquerAlertesUtilisateurActuel,
        listerMasquesUtilisateurs,
        restaurerMasquesUtilisateur,
        listerJournalAudit,
        readLocalSharedAlerts,
        readLocalReadShareIds,
        readLocalHiddenShareIds,
        readLocalHiddenPublishIds,
        canReceiveSharedAlert,
        syncSharedAlertsFromFirestore,
        publishSharedAlert,
        markSharedAlertAsRead,
        viderAlertesRecuesUtilisateur,
        viderAlertesPublierSiege,
        reinitialiserTousLesCompteursUtilisateur,
        readLocalActionsLog,
        enregistrerActionHistorique,
        syncActionsLogFromFirestore,
        getGitHubConfig,
        setGitHubConfig,
        configurerStockageGitHub,
        getGitHubToken,
        setGitHubToken,
        configurerGitHubToken,
        extraireAnneeMois,
        archiverSurGitHub,
        supprimerDeArchiveGitHub,
        listerArchivesGitHub,
        archiverTouteLaBDDSurGitHub,
        restaurerDepuisGitHub,
        construireResumeArchivesLocales,
        exporterBackupJsonParMois
    };
})();
