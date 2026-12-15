/* Automatisk 1-til-1 videochat med Firebase Realtime Database.
   Prototyp: køen bruker kun anonyme Firebase-bruker-ID-er og tilfeldige romkoder internt. */
(() => {
  const $ = id => document.getElementById(id);
  const config = window.FIREBASE_CONFIG;
  let db, auth, pc, localStream, roomRef, roomCode, isHost = false;
  let candidateListener = null, answerListener = null, guestListener = null;
  let pendingCandidates = [], queueRef = null, searching = false;
  let micOn = true, cameraOn = true, searchToken = 0;
  const rtcConfig = { iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]};
  const status = message => { $("status").textContent = message; };
  const roomInfo = message => {
    $("room-info").textContent = message;
    $("room-info").classList.remove("hidden");
  };
  function setActive(active) {
    $("start-chat").disabled = active;
    $("next-chat").disabled = !active;
    $("hangup").disabled = !active;
    $("mic-toggle").disabled = !active;
    $("camera-toggle").disabled = !active;
  }
  async function ensureFirebase() {
    if (!config?.apiKey || !config?.databaseURL) throw new Error("Firebase-konfigurasjonen mangler.");
    if (!firebase.apps.length) firebase.initializeApp(config);
    auth = firebase.auth(); db = firebase.database();
    if (!auth.currentUser) await auth.signInAnonymously();
    return auth.currentUser;
  }
  async function getMedia() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Kamera krever HTTPS og en støttet nettleser.");
    localStream = await navigator.mediaDevices.getUserMedia({video:true,audio:true});
    $("local-video").srcObject = localStream;
  }
  function createPeer() {
    pc = new RTCPeerConnection(rtcConfig);
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    pc.ontrack = event => { $("remote-video").srcObject = event.streams[0]; };
    pc.onconnectionstatechange = () => {
      if (!pc) return;
      if (pc.connectionState === "connected") status("Du er koblet sammen! Ha en hyggelig samtale.");
      if (pc.connectionState === "failed") status("Tilkoblingen feilet. Trykk Neste for å prøve igjen.");
    };
  }
  function listenCandidates(path) {
    const ref = roomRef.child(path), seen = new Set();
    const handler = ref.on("child_added", async snap => {
      if (!snap.exists() || seen.has(snap.key)) return;
      seen.add(snap.key);
      try {
        const candidate = new RTCIceCandidate(snap.val());
        if (pc?.remoteDescription) await pc.addIceCandidate(candidate);
        else pendingCandidates.push(candidate);
      } catch(e) { console.warn("ICE-kandidat:",e); }
    });
    return () => ref.off("child_added",handler);
  }
  async function flushCandidates() {
    if (!pc?.remoteDescription) return;
    for (const candidate of pendingCandidates.splice(0)) {
      try { await pc.addIceCandidate(candidate); } catch(e) { console.warn(e); }
    }
  }
  function addCandidates(path) {
    pc.onicecandidate = event => {
      if (event.candidate && roomRef) roomRef.child(path).push(event.candidate.toJSON());
    };
  }
  async function makeWaitingRoom(user, token) {
    isHost = true;
    roomCode = Math.random().toString(36).slice(2,8).toUpperCase();
    roomRef = db.ref("videoRooms/"+roomCode);
    const claim = await roomRef.child("host").transaction(value => value || user.uid);
    if (!claim.committed || claim.snapshot.val() !== user.uid) throw new Error("Prøv å starte søket på nytt.");
    await roomRef.update({createdAt:firebase.database.ServerValue.TIMESTAMP,state:"waiting"});
    createPeer(); addCandidates("hostCandidates");
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await roomRef.child("offer").set({type:offer.type,sdp:offer.sdp});
    queueRef = db.ref("matchQueue/"+user.uid);
    await queueRef.set({roomCode, createdAt:firebase.database.ServerValue.TIMESTAMP, country:"NO"});
    answerListener = roomRef.child("answer").on("value", async snap => {
      if (snap.exists() && pc && !pc.currentRemoteDescription) {
        await pc.setRemoteDescription(new RTCSessionDescription(snap.val()));
        await flushCandidates();
        if (queueRef) await queueRef.remove().catch(()=>{});
        status("Fant en person! Kobler til …");
      }
    });
    guestListener = roomRef.child("guest").on("value", snap => {
      if (snap.exists() && queueRef) queueRef.remove().catch(()=>{});
    });
    status("Leter etter en person i Norge …");
  }
  async function joinWaitingRoom(entry, user) {
    const code = entry.roomCode;
    const ref = db.ref("videoRooms/"+code);
    // Claim the guest slot first; the room's read rule only allows its participants.
    const claim = await ref.child("guest").transaction(value => value || user.uid);
    if (!claim.committed || claim.snapshot.val() !== user.uid) return false;
    const snap = await ref.once("value"), data = snap.val();
    if (!data?.offer || data.host === user.uid) {
      await ref.child("guest").remove().catch(()=>{});
      return false;
    }
    roomCode = code; roomRef = ref; isHost = false;
    createPeer(); addCandidates("guestCandidates");
    candidateListener = listenCandidates("hostCandidates");
    await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
    await flushCandidates();
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await roomRef.child("answer").set({type:answer.type,sdp:answer.sdp});
    await db.ref("matchQueue/"+data.host).remove().catch(()=>{});
    status("Fant en person! Kobler til …");
    return true;
  }
  async function searchForPartner(token) {
    const user = await ensureFirebase();
    await getMedia();
    const queue = db.ref("matchQueue");
    const snap = await queue.once("value");
    const entries = snap.val() || {};
    const now = Date.now();
    for (const [uid, entry] of Object.entries(entries)) {
      if (token !== searchToken) return;
      if (uid === user.uid || !entry?.roomCode) continue;
      if (entry.createdAt && now - entry.createdAt > 90000) {
        queue.child(uid).remove().catch(()=>{});
        continue;
      }
      try {
        if (await joinWaitingRoom(entry,user)) {
          await queue.child(uid).remove().catch(()=>{});
          return;
        }
      } catch(e) { console.warn("Kunne ikke bli med i kørom:",e); }
    }
    if (token !== searchToken) return;
    await makeWaitingRoom(user,token);
  }
  async function cleanup(removeRoom=true) {
    if (candidateListener) candidateListener(); candidateListener=null;
    if (answerListener && roomRef) roomRef.child("answer").off("value",answerListener); answerListener=null;
    if (guestListener && roomRef) roomRef.child("guest").off("value",guestListener); guestListener=null;
    if (queueRef) { await queueRef.remove().catch(()=>{}); queueRef=null; }
    if (pc) { pc.ontrack=null; pc.close(); pc=null; }
    if (localStream) { localStream.getTracks().forEach(t=>t.stop()); localStream=null; }
    $("local-video").srcObject=null; $("remote-video").srcObject=null;
    if (removeRoom && roomRef && isHost) await roomRef.remove().catch(()=>{});
    else if (removeRoom && roomRef && !isHost && auth?.currentUser) {
      await roomRef.child("guest").remove().catch(()=>{});
      await roomRef.child("answer").remove().catch(()=>{});
    }
    roomRef=null; roomCode=null; isHost=false; pendingCandidates=[];
    $("mic-toggle").textContent="Slå av mikrofon";
    $("camera-toggle").textContent="Slå av kamera";
    micOn=true; cameraOn=true;
  }
  async function startSearch() {
    const token = ++searchToken;
    searching=true; setActive(true); $("room-info").classList.add("hidden");
    status("Starter kamera og søker …");
    try { await searchForPartner(token); }
    catch(e) {
      console.error(e);
      status((e.code ? e.code+": " : "")+(e.message || "Kunne ikke starte. Sjekk Firebase-reglene og kameratilgang."));
      await cleanup(false); searching=false; setActive(false);
    }
  }
  $("start-chat").addEventListener("click",startSearch);
  $("next-chat").addEventListener("click",async()=>{
    ++searchToken; status("Leter etter en ny person …");
    await cleanup(true); searching=true; setActive(true); await startSearch();
  });
  $("hangup").addEventListener("click",async()=>{
    ++searchToken; searching=false; await cleanup(true); setActive(false);
    status("Samtalen er avsluttet.");
  });
  $("mic-toggle").addEventListener("click",()=>{
    if(!localStream)return; micOn=!micOn;
    localStream.getAudioTracks().forEach(t=>t.enabled=micOn);
    $("mic-toggle").textContent=micOn?"Slå av mikrofon":"Slå på mikrofon";
  });
  $("camera-toggle").addEventListener("click",()=>{
    if(!localStream)return; cameraOn=!cameraOn;
    localStream.getVideoTracks().forEach(t=>t.enabled=cameraOn);
    $("camera-toggle").textContent=cameraOn?"Slå av kamera":"Slå på kamera";
  });
  $("check-age").addEventListener("click",()=>{
    const raw=$("birth-year").value.trim(), year=Number(raw), msg=$("age-message");
    if(!/^\d{4}$/.test(raw)||year<1960||year>2008){
      msg.textContent="Du må skrive et fødselsår fra 1960 til 2008 for å fortsette."; return;
    }
    $("age-gate").classList.add("hidden"); $("videochat-content").classList.remove("hidden");
  });
  $("birth-year").addEventListener("keydown",e=>{if(e.key==="Enter")$("check-age").click();});
  window.addEventListener("beforeunload",()=>{
    if(localStream)localStream.getTracks().forEach(t=>t.stop());
    if(pc)pc.close();
  });
})();
