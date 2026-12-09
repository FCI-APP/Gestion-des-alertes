/**
 * Gestion Des Alertes (GA) V1 — Données structurées du Guide d'utilisation interactif
 * Direction Contrôle Générale — Division Contrôle Permanent — Barid Al-Maghrib
 * Mode consultation seule : zéro modification de la base de données.
 */
(function () {
    'use strict';

    window.GAGuideData = {
        version: 'Guide GA V1.2 — Illustré & Annoté',
        dateMaj: '2026',

        captureLogin: {
            src: 'guide-assets/01_login.png',
            titre: 'Portail de connexion sécurisé GA V1 (login.html)',
            legende: 'Connexion sécurisée Firebase Authentication : suivez les repères numérotés 1 → 2 → 3 ci-dessous.',
            annotations: [
                { num: 1, label: 'Nom d\'utilisateur', detail: 'Saisissez votre nom d\'utilisateur personnel (« Saisissez votre nom d\'utilisateur », sans exemples affichés).' },
                { num: 2, label: 'Mot de passe', detail: 'Saisissez votre mot de passe confidentiel (le bouton « Voir » permet de vérifier la saisie).' },
                { num: 3, label: 'Se connecter', detail: 'Valide votre session sécurisée Firebase et ouvre automatiquement la Feuille 1 (Fiche des alertes).' }
            ]
        },

        profiles: [
            {
                id: 'ALL',
                label: 'Tous les profils',
                short: 'Tous',
                summary: 'Affiche l\'intégralité du guide illustré & annoté GA V1 (flèches numérotées + captures Admin + exemples Mode démo, Espace Siège, Espace Régions et Administration).'
            },
            {
                id: 'CONTROLEUR',
                label: 'Contrôleur régional',
                short: 'Contrôleur régional',
                summary: '34 comptes répartis sur 10 Directions Régionales (135 centres). Saisie, partage (Siège + région), archivage BDD, consultation des alertes reçues et analyses Centre & Région.'
            },
            {
                id: 'CHEF_SERVICE',
                label: 'Chef de service (Siège)',
                short: 'Chef de service',
                summary: '5 comptes Siège (chef service-001 à chef service-005). Visibilité nationale, publication au réseau national (hors créateur & région d\'origine), analyses Centre, Région et National, archivage Année/Mois.'
            },
            {
                id: 'DIRECTEUR',
                label: 'Directeur (Siège)',
                short: 'Directeur',
                summary: '1 compte Siège (directeur-001). Supervision globale, publication au réseau national, suivi décisionnel multi-niveaux (Centre / Région / National) et exports consolidés.'
            },
            {
                id: 'ADMIN',
                label: 'Administrateur (Siège)',
                short: 'Administrateur',
                summary: '1 compte Siège (admin-siege). Tous les privilèges Siège + accès exclusif à la Feuille 4 (Gestion des accès : licences, sauvegardes Cloud, provisionnement comptes et mots de passe) et gestion globale de l\'archivage.'
            }
        ],

        // =====================================================================
        // RUBRIQUE 1 : INTRODUCTION & PRÉSENTATION GÉNÉRALE
        // =====================================================================
        presentation: {
            introductionStrategique: {
                titre: "Introduction — Pourquoi Gestion Des Alertes (GA) V1 transforme le contrôle permanent à Barid Al-Maghrib",
                accroche: "Passer d'une gestion informelle, dispersée et manuelle à un dispositif institutionnel unifié, sécurisé, traçable et piloté en temps réel au service des Directions Régionales et du Siège.",
                paragraphes: [
                    "Avant la mise en place de Gestion Des Alertes (GA) V1, la remontée et le suivi des alertes de contrôle permanent reposaient essentiellement sur des circuits non unifiés (e-mails, messageries, fichiers tableurs individuels, appels téléphoniques ou supports papier). Cette absence d'organisation centralisée exposait les équipes à des délais de transmission, des informations incomplètes ou hétérogènes, des risques de perte de données, des envois en doublon, une faible visibilité sur l'état de clôture des anomalies et un travail manuel considérable de consolidation tant au niveau régional qu'au Siège.",
                    "Conçue spécifiquement pour répondre aux exigences opérationnelles de la Division Contrôle Permanent (Direction Contrôle Générale — Barid Al-Maghrib), l'application Gestion Des Alertes (GA) V1 marque une véritable avancée organisationnelle et digitale. Elle instaure un cadre de travail unique, structuré et moderne reliant en temps réel les 10 Directions Régionales (140 centres du réseau) et le Siège : chaque anomalie détectée est désormais formalisée selon un référentiel commun de 11 informations, partagée instantanément, publiée intelligemment au réseau sans aucun doublon, centralisée dans une base Cloud sécurisée haute capacité et analysée en un clic sur 3 niveaux (Centre, Région et National).",
                    "Cette nouvelle organisation crée une valeur ajoutée immédiate et mesurable pour tous les acteurs. Au niveau des Directions Régionales, les contrôleurs gagnent un temps précieux, sécurisent leurs constats grâce à des droits d'édition protégés, suivent facilement l'avancement de leurs centres et disposent d'indicateurs locaux clairs. Au niveau du Siège (Direction et Chefs de service), GA V1 garantit une gouvernance globale en temps réel, une traçabilité nominative irréprochable de chaque action, un archivage pérenne classé par Année/Mois et des synthèses décisionnelles prêtes à l'emploi (Excel, Word, PDF) permettant d'anticiper les risques majeurs et de protéger durablement l'ensemble du réseau."
                ],
                highlights: [
                    { valeur: 'Temps réel', libelle: 'Remontée immédiate Région → Siège dès le partage, sans délai ni perte d\'information' },
                    { valeur: '100 % Traçable', libelle: 'Historique nominatif horodaté de chaque action (Archivage, Modification, Suivi, Publication, Suppression)' },
                    { valeur: '3 Niveaux', libelle: 'Pilotage instantané Centre, Région et National couvrant les 10 Directions Régionales (140 centres)' },
                    { valeur: 'Haute capacité', libelle: 'Base Cloud Firestore + stockage local IndexedDB + archivage pérenne organisé par Année / Mois' }
                ],
                conclusion: "En résumé, Gestion Des Alertes (GA) V1 ne se limite pas à digitaliser une fiche : elle dote la Division Contrôle Permanent d'une véritable colonne vertébrale opérationnelle et décisionnelle qui renforce la réactivité des régions, éclaire le pilotage du Siège et élève durablement le niveau de maîtrise des risques au sein de Barid Al-Maghrib."
            },
            comparatifAvantApres: [
                {
                    axe: 'Formalisation & qualité des alertes',
                    avant: 'Saisies hétérogènes par e-mail, fichiers Excel ou comptes rendus libres, avec risques d\'oublis de champs essentiels.',
                    apres: 'Fiche unique normalisée à 11 informations (dont champs obligatoires contrôlés), niveaux de risque harmonisés et synthèse bleue automatique.'
                },
                {
                    axe: 'Partage Région ↔ Siège & diffusion réseau',
                    avant: 'Transmissions manuelles lentes, destinataires oubliés ou rediffusions multiples générant confusion et doublons.',
                    apres: 'Partage instantané vers le Siège et la région d\'origine dès le clic sur « Partager », suivi d\'une publication nationale ciblée par le Siège uniquement vers les régions non encore destinataires.'
                },
                {
                    axe: 'Centralisation & pérennité des archives',
                    avant: 'Fichiers dispersés sur les postes individuels, vulnérables aux suppressions accidentelles ou aux changements de poste.',
                    apres: 'Base Cloud Firestore synchronisée en direct + stockage haute capacité IndexedDB + archivage structuré par Année / Mois (archives/AAAA/MM/) avec restauration sélective.'
                },
                {
                    axe: 'Traçabilité & gouvernance des droits',
                    avant: 'Impossible de savoir rapidement qui a modifié, suivi ou supprimé une alerte et à quelle date ; aucune séparation des droits d\'édition.',
                    apres: 'Traçabilité nominative horodatée visible dans la BDD et l\'Historique ; édition réservée au Siège, au créateur et à sa région, lecture seule sécurisée pour les autres destinataires.'
                },
                {
                    axe: 'Suivi (2e contrôle) & maîtrise des clôtures',
                    avant: 'Relances manuelles chronophages et visibilité limitée sur les anomalies critiques ou non clôturées.',
                    apres: 'Bouton « Suivi » dédié, compteurs temps réel (Clôturées, En cours, Non clôturées, Suivi), codes couleurs immédiats et identification prioritaire des risques majeurs.'
                },
                {
                    axe: 'Analyse & pilotage (Centre / Région / National)',
                    avant: 'Consolidation manuelle fastidieuse sur plusieurs fichiers Excel, retards dans la vision globale et comparaisons difficiles.',
                    apres: 'Tableaux de bord temps réel accessibles à tout moment sur 3 niveaux permanents (Centre, Région, National) : couverture des centres, benchmarks, 4 graphiques, matrice État × Risque et lecture analytique automatique.'
                },
                {
                    axe: 'Restitution & reporting décisionnel',
                    avant: 'Mise en forme répétitive des tableaux, notes de synthèse et rapports pour la hiérarchie.',
                    apres: 'Exports professionnels en un clic (Excel, Word .doc et Imprimer / PDF) directement exploitables en comité de direction et en réunions régionales.'
                },
                {
                    axe: 'Sécurité, administration & prise en main',
                    avant: 'Absence de contrôle centralisé des comptes et apprentissage informel dépendant de la disponibilité des collègues.',
                    apres: 'Authentification sécurisée Firebase, gestion centralisée des comptes/licences/mots de passe par l\'Administrateur, Mode démo intégré (6 scénarios) et Guide interactif illustré & annoté.'
                }
            ],
            intro: "L'application Gestion Des Alertes (GA) V1 est l'outil institutionnel de la Division Contrôle Permanent (Direction Contrôle Générale — Barid Al-Maghrib) dédié à la détection, au partage en temps réel, à la publication ciblée au réseau, à la centralisation haute capacité (Cloud Firestore + IndexedDB + GitHub Année/Mois) et au pilotage analytique des alertes de contrôle permanent.",
            perimetre: [
                {
                    titre: '1. Fiche des alertes (Saisie, Partage & Publication)',
                    badge: 'Feuille 1',
                    description: 'Saisie structurée d\'une alerte avec workflow sécurisé en 2 étapes (1. Partager → 2. Archiver), Mode démo (6 scénarios réalistes), espace « Afficher les alertes » avec bouton « Consulter la fiche », espace « Publier » réservé au Siège et espace de modification/suivi/suppression à droits maîtrisés.'
                },
                {
                    titre: '2. BDD des alertes & Archives Année/Mois',
                    badge: 'Feuille 2',
                    description: 'Base centralisée Cloud Firestore synchronisée en direct (12 colonnes dont l\'Historique des actions avec nom d\'utilisateur), stockage local haute capacité (IndexedDB + localStorage) et archivage automatique GitHub privé séparé par Année / Mois (archives/AAAA/MM/) avec auto-partitionnement (> 12 Mo).'
                },
                {
                    titre: '3. Analyse et pilotage (Centre / Région / National)',
                    badge: 'Feuille 3',
                    description: 'Pilotage décisionnel accessible à tout moment via 3 sous-onglets permanents dans la barre latérale (Analyse par centre, Analyse par région, Analyse nationale Siège), synthèse bleue automatique, benchmarks comparatifs, couverture des 140 centres, 4 graphiques Chart.js, matrice État × Risque et exports Excel/Word.'
                },
                {
                    titre: '4. Gestion des accès & Administration (Admin)',
                    badge: 'Feuille 4',
                    description: 'Espace privé réservé à l\'Administrateur regroupant 4 onglets : activation/suspension des licences, sauvegardes & restauration Cloud/JSON + masques + audit, provisionnement sécurisé Firebase Auth et gestion exclusive des mots de passe.'
                }
            ],
            avantages: {
                siege: {
                    titre: 'Valeur ajoutée — Espace Siège (Admin, Directeur, 5 Chefs de service)',
                    points: [
                        { cle: 'Diffusion nationale intelligente sans doublons', texte: 'Le bouton « Publier » du Siège est alimenté par toutes les alertes partagées et cible uniquement les autres régions n\'ayant pas encore reçu l\'alerte (sans doublonner le contrôleur créateur ni sa région d\'origine).' },
                        { cle: 'Traçabilité nominative intégrale', texte: 'Chaque action (Archivage, Modification, Suivi, Suppression, Partage, Publication) est enregistrée avec le nom d\'utilisateur et l\'horodatage dans la 12e colonne de la BDD et dans la fenêtre Historique.' },
                        { cle: 'Pilotage consolidé sur 3 niveaux', texte: 'Bascule instantanée entre Analyse nationale (140 centres, Top 3 régions), Analyse par région (couverture territoriale du parc) et Analyse par centre (benchmark vs moyenne régionale et nationale).' },
                        { cle: 'Archivage longue durée haute capacité', texte: 'Dépôt privé dédié FCI-APP/Gestion-des-alertes-archives classé automatiquement par archives/AAAA/MM/ avec auto-partitionnement > 12 Mo et restauration sélective par Année/Mois.' }
                    ]
                },
                regions: {
                    titre: 'Valeur ajoutée — Directions Régionales (34 Contrôleurs · 10 Régions)',
                    points: [
                        { cle: 'Partage instantané vers le Siège et la région', texte: 'Dès le clic sur « Partager », l\'alerte apparaît immédiatement dans « Afficher les alertes » du Siège et des contrôleurs de la région, même avant son archivage définitif.' },
                        { cle: 'Protection stricte des droits d\'édition', texte: 'Seuls le Siège, le créateur, le contrôleur concerné et sa région peuvent Modifier, Suivre ou Supprimer une alerte ; pour les autres comptes destinataires d\'une publication nationale, l\'alerte reste consultable en lecture seule.' },
                        { cle: 'Analyses Centre & Région dédiées', texte: 'Chaque contrôleur suit le taux de clôture, les risques majeurs ouverts, la couverture des centres de sa région et le détail de ses interventions, avec exports Excel et Word en un clic.' },
                        { cle: 'Test et prise en main immédiate', texte: 'Le bouton « Mode démo » pré-remplit la fiche avec 6 scénarios postaux réalistes adaptés à la région connectée pour s\'entraîner ou présenter l\'outil rapidement.' }
                    ]
                }
            }
        },

        // =====================================================================
        // RUBRIQUE 2 : PREMIÈRE UTILISATION
        // =====================================================================
        premiereUtilisation: [
            {
                num: '01',
                titre: 'Se connecter avec son compte personnel',
                profils: ['ALL'],
                detail: 'Ouvrez la page de connexion (login.html), saisissez votre nom d\'utilisateur et votre mot de passe personnel. L\'authentification vérifie votre licence active sur Firebase Auth.'
            },
            {
                num: '02',
                titre: 'Vérifier son espace et son périmètre dans la barre latérale',
                profils: ['ALL'],
                detail: 'En bas à gauche de la barre jaune, l\'encadré affiche votre type de compte, votre identifiant et votre périmètre (« Espace Siège » ou « Région X »). La Feuille 4 (Gestion des accès) n\'apparaît que pour l\'Administrateur ; le sous-onglet « Analyse nationale » est réservé à l\'Espace Siège.'
            },
            {
                num: '03',
                titre: 'Découvrir le formulaire avec le bouton « Mode démo »',
                profils: ['ALL'],
                detail: 'Sur la Feuille 1 (Fiche des alertes), cliquez sur « Mode démo » en haut à droite pour pré-remplir automatiquement un scénario réaliste adapté à votre région (6 scénarios disponibles). Vous pouvez ainsi tester librement l\'affichage des couleurs, l\'export Word ou le circuit Partager → Archiver.'
            },
            {
                num: '04',
                titre: 'Configurer l\'archivage Année/Mois GitHub (Siège / Admin)',
                profils: ['ADMIN', 'DIRECTEUR', 'CHEF_SERVICE'],
                detail: 'Dans la Feuille 2 (BDD des alertes) → bouton « Archives Année/Mois » → « Configurer Token GitHub », renseignez le Fine-grained Personal Access Token limité au dépôt privé FCI-APP/Gestion-des-alertes-archives (Contents : Read and write) pour activer l\'archivage automatique dans archives/AAAA/MM/.'
            }
        ],

        // =====================================================================
        // RUBRIQUE 3 : DÉCOUVERTE DE L'INTERFACE & CODES COULEURS
        // =====================================================================
        interfaceGuide: {
            zones: [
                {
                    nom: 'Barre latérale gauche (Navigation permanente)',
                    description: 'Toujours accessible sur toutes les pages. Contient les 5 feuilles de l\'application ainsi que les 3 sous-onglets permanents sous « 3. Analyse et pilotage » (Analyse par centre, Analyse par région, Analyse nationale) et l\'encadré du compte connecté + bouton Déconnexion.'
                },
                {
                    nom: 'Bandeau supérieur d\'actions',
                    description: 'Regroupe les actions rapides de la feuille active : Actualiser, Réinitialiser / Mode démo (Feuille 1), Archives Année/Mois / Historique / Vider BDD (Feuille 2), Exports Excel/Word et Imprimer / PDF.'
                },
                {
                    nom: 'Les 5 compteurs KPI cliquables',
                    description: 'Présents sur les Feuilles 1, 2 et 3 : Total des alertes, Alertes clôturées, Alertes en cours, Alertes non clôturées et Suivi des alertes (2e contrôle). Cliquer sur un compteur filtre instantanément la vue.'
                },
                {
                    nom: 'Espaces de travail & Modales dédiées',
                    description: 'Sur la Feuille 1 : Espace de saisie à gauche (Archiver, Partager, Afficher les alertes, Publier Siège) et Espace de modification à droite (filtres croisés, Charger, Modifier, Suivi, Supprimer).'
                }
            ],
            etats: [
                { label: 'Clôturée', couleur: 'tone-green', sens: 'Action corrective vérifiée et soldée — alerte fermée.' },
                { label: 'En cours', couleur: 'tone-yellow', sens: 'Traitement engagé par l\'entité contrôlée — suivi à poursuivre.' },
                { label: 'Non clôturée', couleur: 'tone-red', sens: 'Anomalie ouverte non encore résolue — vigilance prioritaire.' }
            ],
            risques: [
                { label: 'Critique', couleur: 'tone-red', sens: 'Impact financier, sécuritaire ou réglementaire majeur exigeant une action immédiate.' },
                { label: 'Élevé', couleur: 'tone-orange', sens: 'Risque opérationnel ou de conformité important nécessitant un suivi rapproché.' },
                { label: 'Moyen', couleur: 'tone-yellow', sens: 'Écart modéré à corriger dans les délais standards.' },
                { label: 'Faible', couleur: 'tone-green', sens: 'Anomalie mineure d\'ajustement ou d\'amélioration continue.' }
            ],
            badges: [
                { nom: 'Suivi (2ᵉ contrôle)', sens: 'Alerte issue d\'une vérification de suivi (recontrôle) liée à une alerte initiale.' },
                { nom: 'Modifié', sens: 'Alerte ayant fait l\'objet d\'au moins une mise à jour après son archivage initial.' },
                { nom: 'Partagée', sens: 'Alerte partagée dans « Afficher les alertes » (Siège + région concernée).' },
                { nom: 'Publiée au réseau', sens: 'Alerte diffusée nationalement par le Siège aux autres régions (badge réservé à l\'affichage Siège ; les régions voient « Diffusée par le Siège »).' },
                { nom: 'Non archivée', sens: 'Alerte déjà partagée mais pas encore cliquée sur « Archiver » dans la BDD.' }
            ]
        },

        // =====================================================================
        // RUBRIQUE 4 : GUIDE DÉTAILLÉ PAR FEUILLE (AVEC CAPTURES & FLÈCHES NUMÉROTÉES)
        // =====================================================================
        feuilles: [
            {
                id: 'feuille-1',
                code: 'Feuille 1',
                titre: 'Fiche des alertes (FichesAlertes.html)',
                lien: 'FichesAlertes.html',
                profils: ['ALL'],
                resume: 'Point d\'entrée principal pour créer, partager, archiver, consulter les alertes reçues, publier au réseau (Siège) et gérer les modifications/suivis/suppressions.',
                captures: [
                    {
                        src: 'guide-assets/02_fiche_mode_demo.png',
                        titre: 'Feuille 1 — Fiche des alertes remplie via « Mode démo » (Compte Admin)',
                        legende: 'Repères numérotés 1 à 8 indiquant le flux complet : Mode démo, Partager, Archiver, Afficher les alertes, Publier (Siège), Charger/Modifier, Fiche remplie et Synthèse bleue.',
                        annotations: [
                            { num: 1, label: 'Bouton « Mode démo »', detail: 'Pré-remplit automatiquement les 11 champs avec l\'un des 6 scénarios réalistes.' },
                            { num: 2, label: 'Étape 1 : Partager', detail: 'Envoie l\'alerte dans « Afficher les alertes » sans vider la fiche.' },
                            { num: 3, label: 'Étape 2 : Archiver', detail: 'Enregistre l\'alerte dans la BDD Cloud Firestore et vide automatiquement la fiche.' },
                            { num: 4, label: 'Afficher les alertes', detail: 'Ouvre les alertes partagées/publiées reçues (avec bouton « Consulter la fiche »).' },
                            { num: 5, label: 'Publier (Siège)', detail: 'Diffuse les alertes partagées aux autres régions du réseau national.' },
                            { num: 6, label: 'Espace de modification', detail: 'Bouton « Charger » puis « Suivi », « Modifier » ou « Supprimer » (si habilité).' },
                            { num: 7, label: 'Fiche des alertes (11 champs)', detail: 'Exemple concret rempli (Date, Région CASA, Centre PNC, CASA-001, Critique, Non clôturée...).' },
                            { num: 8, label: 'Synthèse bleue automatique', detail: 'Génère instantanément le résumé de l\'état et du niveau de risque du centre.' }
                        ]
                    },
                    {
                        src: 'guide-assets/03_fiche_afficher_alertes.png',
                        titre: 'Fenêtre « Afficher les alertes » — Bouton « Consulter la fiche » & « Publier »',
                        legende: 'Repères 1 à 4 : onglets Non lues / Historique, vidage personnel, consultation directe et publication Siège.',
                        annotations: [
                            { num: 1, label: 'Onglets Non lues / Historique', detail: 'Suivi individuel des alertes non encore consultées et déjà lues.' },
                            { num: 2, label: 'Bouton « Vider »', detail: 'Vide la liste affichée dans « Afficher les alertes ».' },
                            { num: 3, label: 'Consulter la fiche', detail: 'Présent sous chaque alerte pour tous les comptes ; ouvre la fiche et réduit le compteur.' },
                            { num: 4, label: 'Publier (Siège uniquement)', detail: 'Permet au Siège de diffuser l\'alerte aux autres régions.' }
                        ]
                    },
                    {
                        src: 'guide-assets/04_fiche_publier_siege.png',
                        titre: 'Fenêtre « Publier » — Diffusion au réseau national (Siège uniquement)',
                        legende: 'Repères 1 à 4 : file des alertes partagées à publier, bouton Vider, consultation avant diffusion et publication au réseau.',
                        annotations: [
                            { num: 1, label: 'Onglets À publier / Déjà publiées', detail: 'Alimentés automatiquement par toutes les alertes partagées.' },
                            { num: 2, label: 'Bouton « Vider »', detail: 'Vide l\'espace Publier du Siège et remet le compteur à 0.' },
                            { num: 3, label: 'Consulter la fiche', detail: 'Permet de relire l\'alerte complète avant de la publier au réseau.' },
                            { num: 4, label: 'Publier au réseau', detail: 'Diffuse aux autres régions (hors créateur & région d\'origine) et décrémente le compteur.' }
                        ]
                    }
                ],
                exemplesChamps: [
                    { champ: 'Date *', obligatoire: 'Oui', exemple: '09/12/2026', explication: 'Date du constat ou de l\'émission de l\'alerte (sert aussi au classement automatique dans archives/AAAA/MM/).' },
                    { champ: 'Région *', obligatoire: 'Oui', exemple: 'CASA (Casablanca)', explication: 'Direction Régionale concernée par le centre contrôlé ; filtre automatiquement la liste des centres.' },
                    { champ: 'Centre *', obligatoire: 'Oui', exemple: 'PNC (ou CASA COMPLEXE MOHAMMED 5 CD)', explication: 'Site ou agence contrôlée parmi les 140 centres du référentiel Barid Al-Maghrib.' },
                    { champ: 'Nom contrôleur *', obligatoire: 'Oui', exemple: 'CASA-001', explication: 'Identifiant du contrôleur permanent (ou chef de service) ayant réalisé le contrôle.' },
                    { champ: 'État de l\'alerte *', obligatoire: 'Oui', exemple: 'Non clôturée (Rouge) / En cours (Jaune) / Clôturée (Vert)', explication: 'Statut d\'avancement de la résolution ; colore automatiquement la fiche et met à jour les 5 KPI.' },
                    { champ: 'Objet de l\'alerte *', obligatoire: 'Oui', exemple: 'Écart de caisse non justifié lors du contrôle inopiné des encaisses', explication: 'Titre synthétique clair qui apparaît dans « Afficher les alertes », la BDD et les alertes prioritaires.' },
                    { champ: 'Alerte *', obligatoire: 'Oui', exemple: 'Lors de l\'arrêté inopiné de la caisse principale, un déficit de 14 850,00 DH a été constaté...', explication: 'Description factuelle et chiffrée de l\'anomalie constatée sur le terrain.' },
                    { champ: 'Niveau de risque *', obligatoire: 'Oui', exemple: 'Critique (Rouge) / Élevé (Orange) / Moyen (Jaune) / Faible (Vert)', explication: 'Cotation de gravité utilisée dans la matrice État × Risque et les alertes prioritaires de l\'Analyse.' },
                    { champ: 'Risque *', obligatoire: 'Oui', exemple: 'Risque financier direct (détournement ou erreur d\'imputation), atteinte à la fiabilité des arrêtés...', explication: 'Explication des impacts financiers, opérationnels, sécuritaires ou réglementaires encourus.' },
                    { champ: 'Recommandation *', obligatoire: 'Oui', exemple: 'Procéder à la régularisation immédiate avec PV contradictoire, instaurer un double comptage...', explication: 'Mesure corrective concrète et délai de mise en œuvre demandés à l\'entité contrôlée.' },
                    { champ: 'Avis du responsable', obligatoire: 'Facultatif', exemple: 'Procès-verbal établi sur place ; vérification des opérations de la veille engagée.', explication: 'Réponse, observations ou plan d\'action du responsable du centre (alimente le KPI Taux de réponse entité).' }
                ],
                boutons: [
                    { nom: 'Partager', profils: ['ALL'], role: 'Étape 1 obligatoire : envoie immédiatement l\'alerte dans « Afficher les alertes » (Contrôleur → Siège + sa région ; Siège → comptes Siège) sans vider la fiche.' },
                    { nom: 'Archiver', profils: ['ALL'], role: 'Étape 2 obligatoire (après Partager) : enregistre définitivement l\'alerte dans la BDD Cloud Firestore (visible immédiatement dans la BDD des utilisateurs concernés), déclenche l\'auto-archivage Année/Mois si actif et vide la fiche.' },
                    { nom: 'Afficher les alertes [N]', profils: ['ALL'], role: 'Ouvre les alertes partagées/diffusées reçues (onglets Non lues / Historique). Sous chaque alerte figure le bouton « Consulter la fiche » (tous comptes) + « Publier » (Siège uniquement) + bouton « Vider » en haut.' },
                    { nom: 'Publier [N]', profils: ['ADMIN', 'DIRECTEUR', 'CHEF_SERVICE'], role: 'Réservé strictement au Siège. Alimenté par toutes les alertes partagées ; publier une alerte la diffuse aux autres régions (hors créateur et région d\'origine déjà destinataires) et décrémente automatiquement le compteur. Dispose de son propre bouton « Vider ».' },
                    { nom: 'Mode démo', profils: ['ALL'], role: 'Pré-remplit la fiche avec 1 des 6 scénarios réalistes Barid Al-Maghrib adaptés à votre profil pour tester ou démontrer l\'outil sans polluer la BDD.' },
                    { nom: 'Réinitialiser', profils: ['ALL'], role: 'Remet à zéro tous les compteurs et boutons de la feuille (Afficher les alertes, Publier, Partager, filtres et formulaire).' },
                    { nom: 'Charger / Modifier / Suivi / Supprimer', profils: ['ALL'], role: 'Dans l\'Espace de modification : charge une alerte archivée. Les actions Modifier, Suivi (2e contrôle) et Supprimer sont autorisées uniquement au Siège, au créateur, au contrôleur et à la région de l\'alerte (verrouillées en lecture seule pour les autres).' }
                ],
                astuce: 'Respectez toujours l\'ordre : 1) Remplir la fiche (ou cliquer sur Mode démo) → 2) Cliquer sur Partager (la fiche reste remplie) → 3) Cliquer sur Archiver (l\'alerte passe en BDD et la fiche se vide).'
            },
            {
                id: 'feuille-2',
                code: 'Feuille 2',
                titre: 'BDD des alertes & Archives Année/Mois (BDDAlertes.html)',
                lien: 'BDDAlertes.html',
                profils: ['ALL'],
                resume: 'Tableau consolidé temps réel de toutes les alertes accessibles avec filtres croisés, traçabilité complète des actions et module d\'archivage haute capacité par Année/Mois.',
                captures: [
                    {
                        src: 'guide-assets/05_bdd_alertes.png',
                        titre: 'Feuille 2 — BDD des alertes peuplée avec les exemples démo multi-régions',
                        legende: 'Repères 1 à 6 : état stockage haute capacité, Archives Année/Mois, Historique nominatif, Vider BDD, filtres croisés et tableau 12 colonnes.',
                        annotations: [
                            { num: 1, label: 'Statut stockage haute capacité', detail: 'Affiche le moteur local (IndexedDB + localStorage), le quota Mo, Cloud Firestore et le dépôt GitHub.' },
                            { num: 2, label: 'Archives Année/Mois', detail: 'Ouvre le gestionnaire d\'archivage haute capacité classé dans archives/AAAA/MM/.' },
                            { num: 3, label: 'Historique', detail: 'Affiche le journal complet des actions (y compris suppressions) avec nom d\'utilisateur.' },
                            { num: 4, label: 'Vider BDD', detail: 'Admin : snapshot automatique avant vidage global ; Collaborateur : masquage personnel sécurisé.' },
                            { num: 5, label: 'Filtres croisés', detail: 'Filtre en direct par Date, Région, Centre, Contrôleur, État, Niveau de risque et Recherche.' },
                            { num: 6, label: 'Tableau consolidé 12 colonnes', detail: 'Affiche chaque alerte archivée avec ses badges Suivi / Modifié et l\'Historique des actions.' }
                        ]
                    },
                    {
                        src: 'guide-assets/06_bdd_archives_annee_mois.png',
                        titre: 'Fenêtre « Archives Année/Mois » — Archivage haute capacité (archives/AAAA/MM/)',
                        legende: 'Repères 1 à 5 : configuration IndexedDB/GitHub, archivage complet BDD, configuration du Token, export JSON et classement mensuel.',
                        annotations: [
                            { num: 1, label: 'Moteur local & Dépôt privé', detail: 'Confirme le quota IndexedDB et le dépôt cible FCI-APP/Gestion-des-alertes-archives.' },
                            { num: 2, label: 'Archiver toute la BDD', detail: 'Envoie toutes les alertes et actions dans archives/AAAA/MM/ (auto-partitionnement > 12 Mo).' },
                            { num: 3, label: 'Configurer Token GitHub', detail: 'Enregistre le Fine-grained Token (Contents : Read and write) pour l\'auto-archivage Siège.' },
                            { num: 4, label: 'Exporter Backup JSON', detail: 'Télécharge une sauvegarde JSON structurée par Année/Mois (accessible à tous les comptes).' },
                            { num: 5, label: 'Classement archives/AAAA/MM/', detail: 'Aperçu immédiat des dossiers mensuels (archives/2026/12/, archives/2026/11/...) et volumes.' }
                        ]
                    }
                ],
                boutons: [
                    { nom: 'Archives Année/Mois', profils: ['ALL'], role: 'Ouvre le gestionnaire haute capacité : état IndexedDB + quota, classement local par archives/AAAA/MM/, export Backup JSON (tous comptes), et pour le Siège : configuration dépôt/token GitHub, archivage complet BDD, listing et restauration par Année/Mois.' },
                    { nom: 'Historique', profils: ['ALL'], role: 'Affiche le journal chronologique complet de toutes les actions (Archivage, Modification, Suivi, Suppression, Partage, Publication) avec le nom de l\'utilisateur auteur — y compris les alertes supprimées.' },
                    { nom: 'Vider BDD', profils: ['ALL'], role: 'Pour l\'Administrateur : crée un snapshot Cloud automatique avant vidage global. Pour tout autre compte : masquage strictement personnel sans affecter la BDD des autres utilisateurs.' },
                    { nom: 'Exporter Excel / Imprimer PDF', profils: ['ALL'], role: 'Exporte les lignes filtrées au format Excel (.xlsx / .csv) avec les 12 colonnes (incluant l\'historique des actions) ou prépare une impression propre.' },
                    { nom: 'Filtres croisés & Vider filtres', profils: ['ALL'], role: 'Filtre en direct par Date début/fin, Région, Centre, Contrôleur, État, Niveau de risque et Recherche texte libre.' }
                ],
                astuce: 'La 12e colonne « Historique des actions » affiche directement les dernières opérations et le nom de l\'utilisateur sur chaque ligne ; cliquez sur « Historique » en haut pour consulter également les suppressions.'
            },
            {
                id: 'feuille-3',
                code: 'Feuille 3',
                titre: 'Analyse et pilotage — 3 Niveaux (AnalysePilotage.html)',
                lien: 'AnalysePilotage.html',
                profils: ['ALL'],
                resume: 'Tableau de bord décisionnel structuré en 3 sous-onglets permanents dans la barre latérale (Centre, Région, National) avec benchmarks, graphiques et matrice des risques.',
                captures: [
                    {
                        src: 'guide-assets/07_analyse_national.png',
                        titre: 'Sous-onglet « Analyse nationale » (Espace Siège) — Vue consolidée 140 centres',
                        legende: 'Repères 1 à 6 : sous-onglet National, exports dédiés, Synthèse bleue, Consolidation 140 centres, Graphiques Chart.js et Matrice État × Risque.',
                        annotations: [
                            { num: 1, label: 'Sous-onglet Analyse nationale', detail: 'Réservé à l\'Espace Siège ; verrouille les filtres Région/Centre sur la consolidation nationale.' },
                            { num: 2, label: 'Exports Excel & Note Word', detail: 'Génère un classeur multi-onglets ou une Note Word titrée « Analyse nationale ».' },
                            { num: 3, label: 'Synthèse décisionnelle bleue', detail: 'Lecture automatique consolidée et détection des urgences Critiques / régions prioritaires.' },
                            { num: 4, label: 'Consolidation 140 centres', detail: 'Couverture réseau, Top 3 meilleure clôture, Top 3 plus forte exposition et puces régions cliquables.' },
                            { num: 5, label: 'Graphiques Chart.js adaptatifs', detail: 'État, Risque, Comparatif National par Région et Évolution chronologique.' },
                            { num: 6, label: 'Matrice croisée État × Risque', detail: 'Cliquez sur n\'importe quelle cellule chiffrée pour filtrer instantanément le tableau de bord.' }
                        ]
                    },
                    {
                        src: 'guide-assets/08_analyse_region.png',
                        titre: 'Sous-onglet « Analyse par région » — Focus Région CASA',
                        legende: 'Repères 1 à 4 : sous-onglet Région, filtre Région en focus, couverture du parc régional et synthèse dédiée.',
                        annotations: [
                            { num: 1, label: 'Sous-onglet Analyse par région', detail: 'Verrouille automatiquement le filtre Centre pour isoler l\'analyse d\'une région.' },
                            { num: 2, label: 'Filtre Région en focus', detail: 'Sélection de la région (ex. CASA ; verrouillé sur sa région pour un contrôleur régional).' },
                            { num: 3, label: 'Couverture du parc régional', detail: 'Indique le nombre de centres impactés par rapport au parc total de la région (2 / 26 centres).' },
                            { num: 4, label: 'Synthèse régionale bleue', detail: 'Lecture analytique et points d\'attention propres à la région sélectionnée.' }
                        ]
                    },
                    {
                        src: 'guide-assets/10_analyse_centre.png',
                        titre: 'Sous-onglet « Analyse par centre » — Focus CASA COMPLEXE MOHAMMED 5 CD',
                        legende: 'Repères 1 à 4 : sous-onglet Centre, filtre Centre en focus, KPI risques majeurs et diagnostic ciblé.',
                        annotations: [
                            { num: 1, label: 'Sous-onglet Analyse par centre', detail: 'Active le diagnostic granulaire au niveau d\'un centre / site précis.' },
                            { num: 2, label: 'Filtre Centre en focus', detail: 'Sélection directe du site ciblé (ex. CASA COMPLEXE MOHAMMED 5 CD).' },
                            { num: 3, label: 'Indicateurs du centre', detail: 'Taux de clôture, risques majeurs ouverts, taux d\'avis responsable et contrôleurs intervenants.' },
                            { num: 4, label: 'Diagnostic ciblé du centre', detail: 'Synthèse spécifique et benchmark du centre face aux moyennes régionale et nationale.' }
                        ]
                    }
                ],
                boutons: [
                    { nom: 'Analyse par centre', profils: ['ALL'], role: 'Met le focus sur le filtre Centre, compare le centre sélectionné à la Moyenne Régionale et Nationale (taux de clôture, risques majeurs, avis responsable), affiche les contrôleurs intervenants et adapte le graphique 3 par contrôleur.' },
                    { nom: 'Analyse par région', profils: ['ALL'], role: 'Verrouille le filtre Centre et analyse la région (verrouillée sur la région du compte pour un contrôleur) : couverture du parc de centres (X / Y centres avec puces cliquables), benchmark vs National (ou cible 75 %) et graphique par Centre.' },
                    { nom: 'Analyse nationale', profils: ['ADMIN', 'DIRECTEUR', 'CHEF_SERVICE'], role: 'Réservée à l\'Espace Siège (désactivée pour les contrôleurs). Consolidation des 140 centres, Top 3 régions meilleure clôture, Top 3 régions plus forte exposition, cartographie cliquable et comparatif par Région.' },
                    { nom: 'Matrice croisée État × Risque', profils: ['ALL'], role: 'Chaque cellule chiffrée est cliquable pour filtrer instantanément le tableau de bord sur le croisement choisi (ex. Non clôturée × Critique).' },
                    { nom: 'Exporter Excel / Note Word', profils: ['ALL'], role: 'Génère un classeur Excel multi-onglets ou une Note de Pilotage Word intégrant automatiquement le niveau actif (Centre, Région ou National).' }
                ],
                astuce: 'Les 3 sous-onglets (Centre / Région / National) restent toujours visibles dans le menu latéral gauche, quelle que soit la feuille ouverte, pour accéder en 1 clic au niveau souhaité.'
            },
            {
                id: 'feuille-4',
                code: 'Feuille 4',
                titre: 'Gestion des accès & Administration (GestionAcces.html)',
                lien: 'GestionAcces.html',
                profils: ['ADMIN'],
                resume: 'Espace privé strictement réservé à l\'Administrateur (admin-siege) pour piloter la sécurité, les licences, les sauvegardes Cloud et les mots de passe des 41 comptes GA V1.',
                captures: [
                    {
                        src: 'guide-assets/09_gestion_acces.png',
                        titre: 'Feuille 4 — Espace privé Administrateur (4 onglets de gouvernance)',
                        legende: 'Repères 1 à 3 : déverrouillage Firebase Admin, 4 onglets de gouvernance et pilotage des 40 licences.',
                        annotations: [
                            { num: 1, label: 'Déverrouillage Admin Firebase', detail: 'Authentifie la session Administrateur avant toute modification de licence, snapshot ou mot de passe.' },
                            { num: 2, label: '4 onglets d\'administration', detail: 'Licences & Accès, Sauvegarde & Restauration Cloud, Comptes Firebase Auth et Mots de passe.' },
                            { num: 3, label: 'Pilotage des 40 licences', detail: 'Recherche, filtrage par région et activation/suspension instantanée des comptes collaborateurs.' }
                        ]
                    }
                ],
                boutons: [
                    { nom: 'Onglet 1 — Licences & Accès', profils: ['ADMIN'], role: 'Active ou suspend instantanément n\'importe lequel des 40 comptes collaborateurs (le compte admin-siege est protégé contre toute désactivation).' },
                    { nom: 'Onglet 2 — Sauvegarde, Restauration & Audit', profils: ['ADMIN'], role: 'Crée des snapshots Firestore, restaure un point de sauvegarde ou un fichier JSON par utilisateur, lève les masques « Vider BDD » d\'un collaborateur et consulte le journal d\'audit.' },
                    { nom: 'Onglet 3 — Provisionnement Comptes', profils: ['ADMIN'], role: 'Initialise et synchronise les comptes utilisateurs sur Firebase Authentication.' },
                    { nom: 'Onglet 4 — Gestion des mots de passe', profils: ['ADMIN'], role: 'Modifie de manière sécurisée le mot de passe d\'un compte, génère des mots de passe robustes et exporte le récapitulatif de session.' }
                ],
                astuce: 'Déverrouillez toujours la session Administrateur Firebase en haut de la Feuille 4 avant de modifier une licence, créer un snapshot ou changer un mot de passe.'
            }
        ],

        // =====================================================================
        // RUBRIQUE 5 : PROCÉDURES DE TRAVAIL PAS À PAS
        // =====================================================================
        procedures: [
            {
                titre: 'Procédure A — Créer, partager et archiver une nouvelle alerte',
                profils: ['ALL'],
                etapes: [
                    'Ouvrez « 1. Fiches des alertes » (FichesAlertes.html) et vérifiez que le badge affiche « Nouvelle saisie ».',
                    'Renseignez tous les champs obligatoires : Date, Région, Centre, Nom contrôleur, État, Niveau de risque, Objet, Alerte, Risque et Recommandation (plus l\'Avis du responsable si disponible).',
                    'Cliquez sur « Partager » : l\'alerte est immédiatement transmise dans « Afficher les alertes » du Siège et de la région concernée. La fiche reste remplie à l\'écran.',
                    'Cliquez ensuite sur « Archiver » : l\'alerte est enregistrée dans la BDD Cloud Firestore (visible immédiatement dans la BDD des comptes autorisés), archivée dans archives/AAAA/MM/ si le token GitHub est actif, et la fiche se vide automatiquement.'
                ]
            },
            {
                titre: 'Procédure B — Publier une alerte au réseau national (Siège uniquement)',
                profils: ['ADMIN', 'DIRECTEUR', 'CHEF_SERVICE'],
                etapes: [
                    'Depuis un compte Siège sur « 1. Fiches des alertes », cliquez sur le bouton rouge « Publier [N] » (ou sur « Publier » sous une alerte dans « Afficher les alertes »).',
                    'Dans l\'onglet « À publier », vous pouvez d\'abord cliquer sur « Consulter la fiche » pour relire l\'alerte complète.',
                    'Cliquez sur « Publier au réseau » : l\'alerte est diffusée exclusivement aux autres régions qui ne l\'ont pas encore reçue (sans doublonner le contrôleur créateur ni sa région d\'origine).',
                    'Le compteur « Publier [N] » diminue automatiquement et l\'action « Publiée au réseau » est tracée dans l\'historique BDD avec votre nom d\'utilisateur.'
                ]
            },
            {
                titre: 'Procédure C — Consulter, modifier, suivre (2ᵉ contrôle) ou supprimer une alerte',
                profils: ['ALL'],
                etapes: [
                    'Pour consulter une alerte reçue : ouvrez « Afficher les alertes » et cliquez sur « Consulter la fiche » en dessous de l\'alerte (votre compteur personnel se décrémente).',
                    'Pour travailler sur une alerte déjà archivée en BDD : utilisez les filtres de l\'Espace de modification (à droite) puis cliquez sur « Charger ».',
                    'Si vous êtes habilité (Siège, créateur, contrôleur ou région de l\'alerte), les boutons « Modifier », « Suivi » et « Supprimer » sont actifs ; sinon ils restent verrouillés en lecture seule.',
                    'Après modification ou enregistrement d\'un suivi (2e contrôle), l\'opération est immédiatement tracée avec votre nom d\'utilisateur dans la 12e colonne de la BDD et dans la fenêtre « Historique ».'
                ]
            },
            {
                titre: 'Procédure D — Piloter l\'analyse Centre / Région / National',
                profils: ['ALL'],
                etapes: [
                    'Cliquez directement dans la barre latérale gauche sur « Analyse par centre », « Analyse par région » ou « Analyse nationale » (Siège).',
                    'Ajustez la période (Date début / Date fin) ou les filtres déverrouillés (Centre ou Région selon l\'onglet actif).',
                    'Consultez la Synthèse bleue, le panneau Benchmark & Couverture territoriale, les 4 graphiques et la Matrice État × Risque (cliquez sur une cellule ou une ligne de classement pour zoomer instantanément).',
                    'Cliquez sur « Exporter Excel » ou « Note Word » pour télécharger un rapport déjà titré selon le niveau d\'analyse actif.'
                ]
            },
            {
                titre: 'Procédure E — Archiver ou restaurer par Année / Mois sur GitHub (Siège)',
                profils: ['ADMIN', 'DIRECTEUR', 'CHEF_SERVICE'],
                etapes: [
                    'Ouvrez « 2. BDD des alertes » puis cliquez sur « Archives Année/Mois » en haut à droite.',
                    'Lors de la première utilisation sur un poste, cliquez sur « Configurer Token GitHub » et collez votre Fine-grained Token limité à FCI-APP/Gestion-des-alertes-archives (Contents : Read and write).',
                    'Cliquez sur « Archiver toute la BDD (Année/Mois) » pour envoyer toutes les alertes et l\'historique classés dans archives/AAAA/MM/ (auto-partitionnement automatique au-delà de 12 Mo).',
                    'Pour contrôler ou restaurer : filtrez éventuellement une Année et/ou un Mois, puis cliquez sur « Lister archives GitHub » ou « Restaurer depuis GitHub ».'
                ]
            }
        ],

        // =====================================================================
        // RUBRIQUE 6 : QUESTIONS FRÉQUENTES (FAQ)
        // =====================================================================
        faq: [
            {
                q: 'Pourquoi le bouton « Archiver » me demande-t-il de cliquer sur « Partager » avant ?',
                profils: ['ALL'],
                r: 'C\'est une règle métier de GA V1 : partager d\'abord garantit que le Siège et la région concernée sont informés en temps réel dès la détection. Le clic sur « Partager » conserve la fiche remplie, puis « Archiver » l\'enregistre définitivement dans la BDD et vide la fiche.'
            },
            {
                q: 'Qui peut modifier, faire un suivi ou supprimer une alerte existante ?',
                profils: ['ALL'],
                r: 'Uniquement les comptes du Siège (Admin, Directeur, Chefs de service), le créateur de l\'alerte, le contrôleur désigné et les contrôleurs de la région concernée. Pour les autres régions destinataires d\'une publication nationale, l\'alerte est consultable en lecture seule et les boutons Modifier, Suivi et Supprimer sont verrouillés.'
            },
            {
                q: 'Pourquoi le bouton « Publier » n\'apparaît-il pas sur mon compte contrôleur régional ?',
                profils: ['CONTROLEUR', 'ALL'],
                r: 'La diffusion nationale au réseau (toutes régions) est une prérogative exclusive de l\'Espace Siège. Les contrôleurs régionaux utilisent « Partager » (qui transmet au Siège et à leur région) puis « Archiver ».'
            },
            {
                q: 'Pourquoi le sous-onglet « Analyse nationale » est-il grisé sur un compte régional ?',
                profils: ['CONTROLEUR', 'ALL'],
                r: 'Par cloisonnement des données, les contrôleurs régionaux accèdent à « Analyse par centre » et « Analyse par région » sur leur périmètre. La vue consolidée nationale des 140 centres est réservée aux comptes du Siège.'
            },
            {
                q: 'Comment ouvrir une alerte reçue dans « Afficher les alertes » ?',
                profils: ['ALL'],
                r: 'Cliquez sur le bouton « Consulter la fiche » situé en dessous de chaque alerte dans « Afficher les alertes » (onglet Non lues ou Historique). La fiche complète se charge immédiatement et votre compteur personnel se décrémente.'
            },
            {
                q: 'Quelle est la différence entre « Réinitialiser » et « Vider » sur la Feuille 1 ?',
                profils: ['ALL'],
                r: '« Vider » efface uniquement le formulaire et les filtres de saisie à l\'écran. « Réinitialiser » (en haut à côté d\'Actualiser) remet à zéro l\'ensemble des compteurs et boutons personnels (Afficher les alertes, Publier, Partager, filtres et fiche) sans détruire la BDD globale des autres comptes.'
            },
            {
                q: 'Comment voir qui a modifié, suivi ou supprimé une alerte ?',
                profils: ['ALL'],
                r: 'Dans « 2. BDD des alertes », la 12e colonne « Historique des actions » liste les actions avec le nom d\'utilisateur pour chaque alerte active. Le bouton « Historique » en haut de la page affiche en plus le journal global complet, y compris les alertes supprimées.'
            },
            {
                q: 'Le bouton « Mode démo » enregistre-t-il de fausses alertes dans la base de données ?',
                profils: ['ALL'],
                r: 'Non. « Mode démo » se contente de remplir les champs du formulaire à l\'écran avec un scénario réaliste. Rien n\'est envoyé ni enregistré tant que vous ne cliquez pas volontairement sur « Partager » puis « Archiver ».'
            },
            {
                q: 'Quelle capacité offre le système d\'archivage Année/Mois ?',
                profils: ['ALL'],
                r: 'En local, GA V1 utilise IndexedDB (plusieurs centaines de Mo / Go) avec bascule automatique au-delà de 4 Mo (zéro saturation localStorage). Sur GitHub, le dépôt privé FCI-APP/Gestion-des-alertes-archives classe les données dans archives/AAAA/MM/ avec auto-partitionnement automatique tous les 12 Mo (_part2.json, _part3.json... jusqu\'à 25 volumes par mois) et lecture Git Blobs API jusqu\'à 100 Mo par volume.'
            },
            {
                q: 'Le Guide d\'utilisation modifie-t-il mes données ?',
                profils: ['ALL'],
                r: 'Non, jamais. Cette feuille fonctionne strictement en consultation seule : aucune écriture locale, Firestore ou GitHub n\'est effectuée depuis le Guide.'
            }
        ],

        // =====================================================================
        // RUBRIQUE 7 : RÉSOLUTION DES PROBLÈMES
        // =====================================================================
        depannage: [
            {
                symptome: 'Un nouveau bouton (Mode démo, Archives Année/Mois, Consulter la fiche...) n\'apparaît pas après une mise à jour',
                cause: 'Le navigateur affiche une ancienne version enregistrée en cache.',
                solution: 'Appuyez sur Ctrl + F5 (ou videz le cache puis rechargez) pour charger immédiatement la dernière version publiée.'
            },
            {
                symptome: 'Message « Veuillez d\'abord cliquer sur Partager avant d\'Archiver »',
                cause: 'Tentative d\'archivage direct d\'une nouvelle alerte non encore partagée.',
                solution: 'Cliquez d\'abord sur « Partager » (la fiche reste remplie), puis cliquez immédiatement sur « Archiver ».'
            },
            {
                symptome: 'Les boutons Modifier, Suivi et Supprimer sont verrouillés (grisés)',
                cause: 'Vous consultez une alerte publiée par une autre région et votre compte n\'est ni Siège, ni créateur, ni de la région de l\'alerte.',
                solution: 'Comportement normal de sécurité (lecture seule). Seuls le Siège, le créateur, le contrôleur concerné et sa région peuvent éditer ou supprimer cette alerte.'
            },
            {
                symptome: 'Erreur HTTP 401 / 403 lors de l\'archivage ou du listing GitHub Année/Mois',
                cause: 'Token GitHub absent, expiré ou sans permission Contents : Read and write sur FCI-APP/Gestion-des-alertes-archives.',
                solution: 'Régénérez un Fine-grained Token limité à FCI-APP/Gestion-des-alertes-archives (Contents : Read and write) puis cliquez sur BDD → Archives Année/Mois → Configurer Token GitHub.'
            },
            {
                symptome: 'Une alerte archivée par un collègue n\'apparaît pas encore dans ma BDD',
                cause: 'Délai réseau temporaire ou onglet resté en veille.',
                solution: 'Cliquez sur « Actualiser » (la synchronisation automatique s\'exécute aussi toutes les 10 secondes dès que l\'onglet est actif).'
            },
            {
                symptome: 'Redirection automatique vers la page de connexion',
                cause: 'Session Firebase expirée ou compte suspendu par l\'Administrateur.',
                solution: 'Reconnectez-vous via login.html. Si le message indique une licence désactivée, contactez l\'Administrateur (admin-siege).'
            }
        ],

        // =====================================================================
        // RUBRIQUE 8 : BONNES PRATIQUES & SÉCURITÉ
        // =====================================================================
        bonnesPratiques: [
            {
                titre: 'Sécurité des accès et confidentialité',
                points: [
                    'Ne partagez jamais votre mot de passe personnel ni votre Fine-grained Token GitHub par messagerie ou email.',
                    'Utilisez toujours le bouton « Déconnexion » en bas de la barre latérale sur un poste partagé.',
                    'Limitez toujours le Token GitHub au seul dépôt privé FCI-APP/Gestion-des-alertes-archives avec le droit minimal Contents (Read and write).'
                ]
            },
            {
                titre: 'Qualité des fiches d\'alertes et suivi',
                points: [
                    'Rédigez un objet précis, des faits chiffrés dans « Alerte » et une recommandation actionnable avec délai.',
                    'Renseignez systématiquement l\'« Avis du responsable de l\'entité contrôlée » pour améliorer le taux de réponse suivi dans Analyse et pilotage.',
                    'Lors d\'un recontrôle, utilisez le bouton « Suivi » (et non une nouvelle alerte isolée) afin d\'alimenter correctement le compteur Suivi (2e contrôle) et la traçabilité.'
                ]
            },
            {
                titre: 'Sauvegarde & Gouvernance des données',
                points: [
                    'Effectuez un archivage complet mensuel (« Archiver toute la BDD (Année/Mois) ») depuis un poste Siège pour garantir une copie historique pérenne dans archives/AAAA/MM/.',
                    'Avant toute opération administrative sensible (vidage ou migration), créez un point de sauvegarde Cloud dans Feuille 4 (Gestion des accès → Onglet 2).',
                    'Pour toute démonstration ou formation interne, privilégiez le bouton « Mode démo » sans archiver les fiches fictives.'
                ]
            }
        ]
    };
})();
