# Oppsett for thekalkulater

## Dette er bygget
- Kalkulator som fungerer lokalt i nettleseren.
- Oversetter via MyMemorys offentlige oversettelses-API.
- Separat side for tilfeldig videochat med WebRTC.
- Videochatten bruker Firebase Anonymous Authentication og Realtime Database for å finne en partner og utveksle WebRTC-signaler.

## Viktig: videochat krever Firebase
Videochatten blir ikke tilkoblet før du har opprettet et Firebase-prosjekt og lagt inn konfigurasjonen. Dette er nødvendig for at to nettlesere skal kunne finne hverandre. Bruk HTTPS (Vercel gir dette automatisk).

1. Gå til https://console.firebase.google.com/ og opprett et prosjekt.
2. Legg til en Web-app i prosjektinnstillingene og kopier Firebase-konfigurasjonen.
3. I Authentication → Sign-in method, aktiver **Anonymous**.
4. I Realtime Database, opprett en database. Velg et europeisk område hvis mulig.
5. Lim inn verdiene i `firebase-config.js` i GitHub. Ikke legg inn service account-nøkler eller andre private serverhemmeligheter.
6. I Realtime Database → Rules, bruk reglene nedenfor.

```json
{
  "rules": {
    ".read": "auth != null",
    ".write": "auth != null"
  }
}
```

**Sikkerhetsmerknad:** Reglene over er kun en enkel start for testing. De gir alle anonyme, innloggede klienter tilgang til databasen. Før offentlig lansering bør reglene strammes inn og en serverbasert matchmaking-tjeneste innføres. Ikke bruk dette til å dele sensitive opplysninger.

## Vercel
Importer GitHub-repoet `tojoa030-netizen/thekalkulater` i Vercel. Siden er statisk, så standardinnstillingene for et statisk prosjekt fungerer. Ingen build command eller output directory trengs. Etter deploy åpner du hovedsiden. Videochat-siden ligger på `/videochat.html` og er tilgjengelig via det lille punktet nederst på forsiden.

## Begrensninger i første versjon
- Videochatten bruker STUN for direkte WebRTC-forbindelse. Enkelte nettverk trenger TURN-server for å koble sammen.
- Matchmaking-koden er en enkel prototype, ikke en ferdig moderert OmeTV-tjeneste.
- Legg til rapportering, blokkering, alderskontroller, rate limiting og strammere database-regler før offentlig bruk.
- Oversetteren er avhengig av en ekstern gratistjeneste og kan ha begrensninger.
