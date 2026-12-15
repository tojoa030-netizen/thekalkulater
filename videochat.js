/* Privat én-til-én videosamtale med WebRTC og Firebase Realtime Database. */
(() => {
  const $ = (id) => document.getElementById(id);
  const status = (message) => { $("status").textContent = message; };
  const roomInfo = (message) => { $("room-info").textContent = message; $("room-info").classList.remove("hidden"); };
  const config = window.FIREBASE_CONFIG;
  let db, auth, pc, localStream, roomRef, roomCode, isHost = false;
  let candidateListener = null, answerListener = null, remoteCandidateListener = null;
  let pendingCandidates = [];
  let micOn = true, cameraOn = true;

  const rtcConfig = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }] };

  function setButtons(active) {
    $("hangup").disabled = !active;
    $("mic-toggle").disabled = !active;
    $("camera-toggle").disabled = !active;
    $("create-room").disabled = active;
    $("join-room").disabled = active;
  }

  async function ensureFirebase() {
    if (!config || !config.apiKey || !config.databaseURL) throw new Error("Firebase-konfigurasjonen mangler. Sjekk firebase-config.js.");
    if (!firebase.apps.length) firebase.initializeApp(config);
    auth = firebase.auth();
    db = firebase.database();
    if (!auth.currentUser) await auth.signInAnonymously();
    return auth.currentUser;
  }

  async function getMedia() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Nettleseren støtter ikke kamera. Åpne siden via HTTPS og prøv igjen.");
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    $("local-video").srcObject = localStream;
    return localStream;
  }

  function createPeer() {
    pc = new RTCPeerConnection(rtcConfig);
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    pc.ontrack = event => { $("remote-video").srcObject = event.streams[0]; };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") status("Tilkoblet! Dere kan snakke sammen nå.");
      if (["failed", "disconnected"].includes(pc.connectionState)) status("Forbindelsen ble brutt. Prøv å koble til igjen.");
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "failed") status("Kunne ikke opprette forbindelse. Prøv et annet nettverk.");
    };
  }

  function listenForCandidates(path) {
    const ref = roomRef.child(path);
    const seen = new Set();
    const handler = ref.on("child_added", async snap => {
      if (!snap.exists() || seen.has(snap.key)) return;
      seen.add(snap.key);
      try {
        const candidate = new RTCIceCandidate(snap.val());
        if (pc.remoteDescription) await pc.addIceCandidate(candidate);
        else pendingCandidates.push(candidate);
      } catch (err) { console.warn("ICE candidate kunne ikke legges til", err); }
    });
    return () => ref.off("child_added", handler);
  }

  async function flushPendingCandidates() {
    if (!pc || !pc.remoteDescription) return;
    const queued = pendingCandidates.splice(0);
    for (const candidate of queued) {
      try { await pc.addIceCandidate(candidate); }
      catch (err) { console.warn("ICE candidate kunne ikke legges til", err); }
    }
  }

  function addLocalCandidates(path) {
    pc.onicecandidate = event => {
      if (event.candidate && roomRef) roomRef.child(path).push(event.candidate.toJSON());
    };
  }

  async function createRoom() {
    try {
      status("Klargjør kamera og mikrofon …");
      const user = await ensureFirebase();
      await getMedia();
      createPeer();
      isHost = true;
      roomCode = Math.random().toString(36).slice(2, 8).toUpperCase();
      roomRef = db.ref("videoRooms/" + roomCode);
      const hostClaim = await roomRef.child("host").transaction(current => current || user.uid);
      if (!hostClaim.committed || hostClaim.snapshot.val() !== user.uid) {
        throw new Error("Romkodekollisjon. Trykk Opprett videosamtale én gang til.");
      }
      await roomRef.update({ createdAt: firebase.database.ServerValue.TIMESTAMP, state: "waiting" });
      addLocalCandidates("hostCandidates");
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await roomRef.child("offer").set({ type: offer.type, sdp: offer.sdp });
      candidateListener = listenForCandidates("guestCandidates");
      answerListener = roomRef.child("answer").on("value", async snap => {
        if (snap.exists() && pc && !pc.currentRemoteDescription) {
          await pc.setRemoteDescription(new RTCSessionDescription(snap.val()));
          await flushPendingCandidates();
          status("Svar mottatt. Kobler til …");
        }
      });
      setButtons(true);
      $("room-code").value = roomCode;
      roomInfo("Del denne romkoden med vennen din: " + roomCode);
      status("Rommet er klart. Venter på at den andre personen blir med …");
    } catch (err) { console.error("Opprett rom-feil:", err); status((err.code ? err.code + ": " : "") + (err.message || "Noe gikk galt. Sjekk kameratilgang og Firebase-oppsett.")); await cleanup(false); }
  }

  async function joinRoom() {
    const code = $("room-code").value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) { status("Skriv inn en gyldig romkode på 6 tegn."); return; }
    try {
      status("Kobler til rommet …");
      const user = await ensureFirebase();
      await getMedia();
      roomCode = code;
      roomRef = db.ref("videoRooms/" + roomCode);
      const claim = await roomRef.child("guest").transaction(current => current || user.uid);
      if (!claim.committed || claim.snapshot.val() !== user.uid) throw new Error("Dette rommet er allerede fullt.");
      const snap = await roomRef.once("value");
      const data = snap.val();
      if (!data || !data.offer) throw new Error("Fant ikke rommet, eller verten er ikke klar ennå. Kontroller romkoden.");
      if (data.host === user.uid) throw new Error("Du kan ikke bli med i ditt eget rom fra samme konto.");
      createPeer();
      isHost = false;
      addLocalCandidates("guestCandidates");
      candidateListener = listenForCandidates("hostCandidates");
      await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
      await flushPendingCandidates();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await roomRef.child("answer").set({ type: answer.type, sdp: answer.sdp });
      setButtons(true);
      roomInfo("Du er med i rom " + roomCode + ".");
      status("Svar sendt. Kobler til den andre personen …");
    } catch (err) { console.error("Bli med-feil:", err); status((err.code ? err.code + ": " : "") + (err.message || "Kunne ikke bli med i rommet.")); await cleanup(false); }
  }

  async function cleanup(removeRoom = true) {
    if (candidateListener) candidateListener();
    candidateListener = null;
    if (answerListener && roomRef) roomRef.child("answer").off("value", answerListener);
    answerListener = null;
    if (remoteCandidateListener) remoteCandidateListener();
    remoteCandidateListener = null;
    if (pc) { pc.ontrack = null; pc.close(); pc = null; }
    if (localStream) { localStream.getTracks().forEach(track => track.stop()); localStream = null; }
    $("local-video").srcObject = null;
    $("remote-video").srcObject = null;
    if (removeRoom && isHost && roomRef) {
      try { await roomRef.remove(); } catch (err) { console.warn("Rommet kunne ikke slettes", err); }
    } else if (removeRoom && !isHost && roomRef && auth?.currentUser) {
      try { await roomRef.child("guest").remove(); } catch (err) { console.warn("Deltakerstatus kunne ikke nullstilles", err); }
    }
    roomRef = null; roomCode = null; isHost = false; pendingCandidates = [];
    setButtons(false);
    $("mic-toggle").textContent = "Slå av mikrofon";
    $("camera-toggle").textContent = "Slå av kamera";
    micOn = true; cameraOn = true;
  }

  // Enkel alderssjekk: tillater fødselsår fra og med 1960 til og med 2008.
  $("check-age").addEventListener("click", () => {
    const year = Number($("birth-year").value);
    const message = $("age-message");
    if (!Number.isInteger(year) || year < 1960 || year > 2008) {
      message.textContent = "Du må skrive et fødselsår fra 1960 til 2008 for å fortsette.";
      return;
    }
    $("age-gate").classList.add("hidden");
    $("videochat-content").classList.remove("hidden");
  });
  $("birth-year").addEventListener("keydown", event => {
    if (event.key === "Enter") $("check-age").click();
  });

  $("create-room").addEventListener("click", createRoom);
  $("join-room").addEventListener("click", joinRoom);
  $("hangup").addEventListener("click", async () => { await cleanup(true); status("Samtalen er avsluttet."); $("room-info").classList.add("hidden"); });
  $("mic-toggle").addEventListener("click", () => {
    if (!localStream) return;
    micOn = !micOn; localStream.getAudioTracks().forEach(track => track.enabled = micOn);
    $("mic-toggle").textContent = micOn ? "Slå av mikrofon" : "Slå på mikrofon";
  });
  $("camera-toggle").addEventListener("click", () => {
    if (!localStream) return;
    cameraOn = !cameraOn; localStream.getVideoTracks().forEach(track => track.enabled = cameraOn);
    $("camera-toggle").textContent = cameraOn ? "Slå av kamera" : "Slå på kamera";
  });
  window.addEventListener("beforeunload", () => {
    if (localStream) localStream.getTracks().forEach(track => track.stop());
    if (pc) pc.close();
  });
})();