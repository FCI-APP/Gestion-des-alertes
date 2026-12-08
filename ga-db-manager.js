/**
 * Gestion Des Alertes (GA) V1 — Gestionnaire de Base de Données Cloud Firestore + Cache Local
 * Projet Firebase dédié : gestion-des-alertes-8f5ef
 * Collections Firestore : ga_alertes, ga_backups, ga_audit_logs, ga_user_hidden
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

    function readLocalAlerts() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function writeLocalAlerts(list) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
        } catch (e) {}
    }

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
        return normalized;
    }

    async function deleteAlert(alertId) {
        const docId = sanitizeDocId(alertId);
        writeLocalAlerts(readLocalAlerts().filter(a => a.id !== docId));

        const headers = await getAuthHeaders(false);
        const resp = await fetchWithTimeout(`${getBaseUrl()}/${ALERTS_COLLECTION}/${encodeURIComponent(docId)}`, {
            method: 'DELETE',
            headers
        });
        if (!resp.ok && resp.status !== 404) {
            throw new Error(`Échec suppression Firestore (HTTP ${resp.status}).`);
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
        try {
            const raw = localStorage.getItem(ACTIONS_LOG_STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function writeLocalActionsLog(list) {
        try {
            const trimmed = Array.isArray(list) ? list.slice(0, 500) : [];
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

    window.GADatabase = {
        STORAGE_KEY,
        SHARED_STORAGE_KEY,
        ACTIONS_LOG_STORAGE_KEY,
        readLocalAlerts,
        writeLocalAlerts,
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
        syncActionsLogFromFirestore
    };
})();
