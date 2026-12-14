# Oppsett for thekalkulater

## Innhold
- Kalkulator, oversetter, notater og quiz på forsiden.
- Privat én-til-én videosamtale med romkode på `/videochat.html`.
- Videosamtalen bruker WebRTC for lyd/video og Firebase Realtime Database for signalutveksling.

## Firebase-oppsett for videosamtaler
1. Åpne Firebase Console → prosjektet `thekalkulater`.
2. Authentication → Sign-in method → aktiver **Anonymous**.
3. Realtime Database → opprett database i Europa.
4. Kontroller at `firebase-config.js` inneholder Web-app-konfigurasjonen.
5. I Realtime Database → Rules, bruk følgende regler for en første privat romkode-test:

```json
{
  "rules": {
    ".read": "auth != null",
    ".write": "auth != null"
  }
}
```

**Viktig:** Disse reglene er kun egnet for en kort test med personer du stoler på. De gir alle anonymt autentiserte besøkende tilgang til databaseinnholdet. Ikke bruk dem som endelig offentlig sikkerhet. Før bred offentlig bruk må databasen beskyttes med regler som begrenser lesing og skriving til deltakerne i hvert rom, og løsningen må ha rapportering, blokkering, misbruksvern og moderering. Ikke del sensitive opplysninger.

## Bruk
1. Åpne `/videochat.html` på Vercel.
2. Trykk **Opprett videosamtale** og tillat kamera/mikrofon.
3. Del romkoden privat med én person.
4. Den andre personen åpner samme side, skriver inn koden og trykker **Bli med**.
5. Avslutt med **Avslutt samtale**.

Kamera og mikrofon krever HTTPS. Vercel tilbyr HTTPS automatisk. WebRTC bruker STUN; enkelte nettverk kan kreve TURN for å få forbindelse.