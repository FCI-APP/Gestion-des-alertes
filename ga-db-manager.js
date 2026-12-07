/**
 * Gestion Des Alertes (GA) V1 — Gestionnaire de Base de Données Cloud Firestore + Cache Local
 * Projet Firebase dédié : gestion-des-alertes-8f5ef
 * Collections Firestore : ga_alertes, ga_backups, ga_audit_logs, ga_user_hidden
 */
(function () {
    'use strict';

    const STORAGE_KEY = 'ga_v1_bdd_alertes_store_v4';
    const ALERTS_COLLECTION = 'ga_alertes';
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
    async function runAlertsQueryForRegionalUser(user, headers) {
        const baseParent = getBaseUrl().replace(/\/documents$/, '/documents');
        const url = `${baseParent}:runQuery`;
        const region = window.GAAuth.normaliserRegion(user.region);
        const username = user.username;

        const queries = [
            // 1. Alertes régionales de sa région concernée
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
            },
            // 2. Alertes créées par le contrôleur (y compris inter-régions)
            {
                structuredQuery: {
                    from: [{ collectionId: ALERTS_COLLECTION }],
                    where: {
                        fieldFilter: { field: { fieldPath: 'creePar' }, op: 'EQUAL', value: { stringValue: username } }
                    }
                }
            },
            // 3. Alertes où il est désigné comme contrôleur
            {
                structuredQuery: {
                    from: [{ collectionId: ALERTS_COLLECTION }],
                    where: {
                        fieldFilter: { field: { fieldPath: 'controleur' }, op: 'EQUAL', value: { stringValue: username } }
                    }
                }
            }
        ];

        const merged = new Map();
        for (const body of queries) {
            const resp = await fetchWithTimeout(url, {
                method: 'POST',
                headers,
                body: JSON.stringify(body)
            });
            if (!resp.ok) {
                const err = new Error(`Erreur requête Firestore (${resp.status})`);
                err.status = resp.status;
                throw err;
            }
            const rows = await resp.json();
            if (Array.isArray(rows)) {
                rows.forEach(entry => {
                    if (entry && entry.document) {
                        const obj = docToObject(entry.document);
                        if (obj.id) merged.set(obj.id, obj);
                    }
                });
            }
        }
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

            const visibleRemote = remoteAlerts
                .filter(a => !hiddenIds.has(a.id))
                .map(a => ({
                    ...a,
                    regionConcernee: window.GAAuth.normaliserRegion(a.regionConcernee)
                }));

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
        const normalized = {
            ...alertObj,
            id: docId,
            regionConcernee: window.GAAuth ? window.GAAuth.normaliserRegion(alertObj.regionConcernee) : alertObj.regionConcernee,
            firebaseUid: (cur && cur.uid) || alertObj.firebaseUid || '',
            dateMaj: new Date().toISOString()
        };

        // Mise à jour immédiate du cache local
        const local = readLocalAlerts();
        const idx = local.findIndex(a => a.id === docId);
        if (idx >= 0) local[idx] = normalized;
        else local.push(normalized);
        writeLocalAlerts(local);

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

    window.GADatabase = {
        STORAGE_KEY,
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
        listerJournalAudit
    };
})();
