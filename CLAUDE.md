# Salairio — Instructions projet

## Contexte
PWA RH personnelle (1 seul utilisateur : headripper666@gmail.com) pour suivi planning, estimation salaire net mensuel et compteur heures supplémentaires — France 2026.
Ce n'est PAS un moteur officiel de fiche de paie. Toujours présenter les calculs comme des estimations.

## Stack
- React 19 + TypeScript + Vite 8 + **npm** (pas pnpm)
- Tailwind CSS v4 (config CSS-first `@theme`, plugin `@tailwindcss/vite`)
- Framer Motion + Lucide React
- Zustand (état global) + React Query v5
- Firebase Auth (email/password) + Firestore (`europe-west1`)
- vite-plugin-pwa (Workbox, offline read-only)
- React Router v7 **Hash routing** (GitHub Pages)
- Vitest pour les tests (`npm test`)

## Règle critique — calcul brut
`hourlyRateGross × 151.67` = brut mensuel (lecture seule, jamais demander à l'utilisateur)

## Déploiement
- Front : GitHub Pages, base URL `/salairio/`
- `npm run deploy` → build + gh-pages
- Pas de backend custom

## Commandes utiles
```bash
npm run dev       # serveur local
npm run build     # build prod (tsc -b && vite build)
npm test          # vitest run
npm run lint      # eslint
npm run deploy    # build + déploiement GitHub Pages
```

## Conventions code
- Composants dans `src/components/<feature>/`
- Hooks dans `src/hooks/`
- Services Firestore dans `src/services/firestore/`
- Moteur de calcul dans `src/engine/`
- Types Firestore dans `src/types/firestore.ts`
- Versionnage : suffixe lettre (V1.3A, V1.3B, V1.3C…) à chaque déploiement pour que Renaud sache quand tester

## Firebase
- Project ID : `salairio`
- Firestore rules : `allow read, write: if request.auth != null && request.auth.uid == uid`
- `VITE_USE_FIREBASE_EMULATOR=false` (utilise Firebase réel, pas l'émulateur)

## Contraintes importantes
- Hash routing obligatoire (GitHub Pages ne supporte pas le routing HTML5)
- Pas de dépendance serveur custom — tout est Firebase
- Mobile-first : tester les vues mobile avant desktop
- Rendez-vous : un seul formulaire (`components/appointments/AppointmentForm.tsx`), utilisé par la page et par la fiche du jour. Toujours enregistrer `{ ...existant, ...valeurs }`, sinon le lien Google Agenda est perdu
- `durationMinutes` absent = durée inconnue, comptée 1 h. `travelMinutes` (aller simple, bloqué avant et après) absent = 45 min, 0 = aucun trajet : `engine/appointments.ts`. TaskFlow lit ces deux champs depuis la 1.4.0, avec les mêmes valeurs par défaut
- Agenda : calcul dans `engine/agenda.ts` (travail d'après `settings.shifts`, jour supp. 8 h – 18 h comme TaskFlow, créneaux libres de 7 h à 22 h, conflits sur 60 jours). « C'est voulu » = clé dans `settings.acceptedConflicts`, qui contient les heures et le trajet
- Sport : `users/{uid}/integrations/muscuflow` (`url`, et `sessions` par date : `title`, `time`, `durationMinutes`, `slot`). MuscuFlow écrit les séances ; Salairio n'y change que l'heure d'une séance choisie, ou un créneau réservé (`slot: true`) en entier
- Ménage : `users/{uid}/integrations/taskflow` (`lien`, `days` écrits par TaskFlow ; `menage` par date écrit par Salairio, une seule plage par jour). `days` = placé par TaskFlow, donc `flexible` : jamais en conflit. `menage` = bloqué, ferme
- Ces deux documents passent par `services/firestore/activities.ts`, toujours en ne touchant que la date voulue. L'adresse ou le lien présent = app reliée : sinon ni ajout ni bouton « Ouvrir ». MuscuFlow donne deux adresses, `url` (maison) et `urlVpn` (WireGuard) : `OpenApp.tsx` ouvre celle qui répond (`lib/openApp.ts`) ; Firefox interdit ce test, il propose alors les deux. `linkOn` y ajoute le jour touché (`#/jour/<date>`, `intent://ouvrir/<date>`)
- `SlotCheck.tsx` (conflit et « Libre à » pendant la saisie) sert aux rendez-vous, au sport et au ménage. Il informe, il ne bloque jamais l'enregistrement
- Rappels programmés une fois pour toute l'app (`AppLayout`), jamais selon le mois affiché

## Commandes autorisées
Tests `npm test` · Revue `/code-review` · Documentation : ce fichier et `recette.html` · Déploiement `npm run deploy`, après la recette
