# Oppsett for thekalkulater

## Firebase-oppsett for privat én-til-én videosamtale
1. Firebase Authentication → Sign-in method → aktiver Anonymous.
2. Realtime Database → Rules: bruk reglene nedenfor.
3. Lagre og publiser reglene.
4. Kontroller at firebase-config.js peker på riktig Firebase-prosjekt.

## Realtime Database Rules
Reglene gir tilgang til et rom bare til verten og den ene gjesten som har tatt rommet. Gjester kan bare reservere en ledig gjesteplass. Ikke bruk åpne regler som `.read: true` eller `.write: true`.

```json
{
  "rules": {
    "videoRooms": {
      "$room": {
        ".read": "auth != null && (data.child('host').val() === auth.uid || data.child('guest').val() === auth.uid)",
        ".write": "!newData.exists() && auth != null && data.child('host').val() === auth.uid",
        "host": {
          ".read": "auth != null",
          ".write": "auth != null && !data.exists() && newData.val() === auth.uid"
        },
        "guest": {
          ".read": "auth != null",
          ".write": "auth != null && !data.exists() && newData.val() === auth.uid && root.child('videoRooms').child($room).child('host').exists() && root.child('videoRooms').child($room).child('host').val() !== auth.uid"
        },
        "createdAt": {
          ".write": "auth != null && data.parent().child('host').val() === auth.uid"
        },
        "state": {
          ".write": "auth != null && data.parent().child('host').val() === auth.uid"
        },
        "offer": {
          ".write": "auth != null && data.parent().child('host').val() === auth.uid"
        },
        "answer": {
          ".write": "auth != null && data.parent().child('guest').val() === auth.uid"
        },
        "hostCandidates": {
          ".read": "auth != null && (data.parent().child('host').val() === auth.uid || data.parent().child('guest').val() === auth.uid)",
          ".write": "auth != null && (data.parent().child('host').val() === auth.uid || data.parent().child('guest').val() === auth.uid)"
        },
        "guestCandidates": {
          ".read": "auth != null && (data.parent().child('host').val() === auth.uid || data.parent().child('guest').val() === auth.uid)",
          ".write": "auth != null && (data.parent().child('host').val() === auth.uid || data.parent().child('guest').val() === auth.uid)"
        }
      }
    }
  }
}
```

## Viktig
Dette er en grunnleggende romavgrensning, ikke en fullstendig produksjonssikring. Romkoder er delbare hemmeligheter; bruk dem bare med personer du kjenner. Før bred offentlig bruk bør det legges til tidsbegrenset romutløp, begrensning av forespørsler, rapportering/blokkering og en TURN-tjeneste for nettverk som blokkerer direkte WebRTC-forbindelser.

## Bruk
1. Åpne /videochat.html på Vercel.
2. Trykk Opprett videosamtale og tillat kamera/mikrofon.
3. Del romkoden privat med én person.
4. Den andre åpner samme side, skriver inn koden og trykker Bli med.
5. Avslutt med Avslutt samtale.

Kamera og mikrofon krever HTTPS. Vercel tilbyr HTTPS automatisk.
