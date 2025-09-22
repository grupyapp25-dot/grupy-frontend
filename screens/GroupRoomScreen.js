// ===============================
// File: screens/GroupRoomScreen.js (full optional, no expo-sharing) - with inbox/unread
// ===============================
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, Button, StyleSheet, Image, SafeAreaView,
  TouchableOpacity, Platform, Linking, Share, Modal, Alert
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WebView } from 'react-native-webview';

// --- Mini componente mappa (Leaflet + OSM via WebView, niente chiavi) ---
function RNMapPreview({ lat, lng, height = 220 }) {
  const html = useMemo(() => `
    <!doctype html><html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
        <style>html,body,#map{height:100%;margin:0} .leaflet-container{border-radius:12px;}</style>
      </head>
      <body>
        <div id="map"></div>
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <script>
          const map = L.map('map', { zoomControl:false }).setView([${lat}, ${lng}], 15);
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors'
          }).addTo(map);
          L.marker([${lat}, ${lng}]).addTo(map);
        </script>
      </body>
    </html>
  `, [lat, lng]);

  return (
    <View style={{ width: '100%', height, borderRadius: 12, overflow: 'hidden', marginVertical: 10 }}>
      <WebView originWhitelist={['*']} source={{ html }} style={{ flex: 1 }} />
    </View>
  );
}

// Helpers
const dayKey = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
const formatHM = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// inbox helpers
const inboxKey = (username) => `inbox_${username}`; // array di thread {groupId, groupName, lastText, lastAt, unread}

const GroupRoomScreen = ({ route }) => {
  const { groupId, groupData, participants = [], creator } = route.params || {};
  const STORAGE_KEY = `messages:${groupId || groupData?.name || 'unknown'}`;

  // Chat
  const [messages, setMessages] = useState([]); // {id, text, sender, ts}
  const [newMessage, setNewMessage] = useState('');
  const listRef = useRef(null);

  // Utente corrente (per autore messaggi e inbox personale)
  const [currentUser, setCurrentUser] = useState(null); // {username, ...}

  useEffect(() => {
    (async () => {
      try {
        const meRaw = await AsyncStorage.getItem('userCredentials');
        const me = meRaw ? JSON.parse(meRaw) : null;
        setCurrentUser(me || null);
      } catch {}
    })();
  }, []);

  // === Stato modal profilo ===
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedProfile, setSelectedProfile] = useState(null); // {feedback:{up,down}, eventsAttended, status}

  // === Partecipanti locale (per rimozioni) ===
  const [participantsState, setParticipantsState] = useState(participants);

  // === Mappe profili & ratings (FIX: controlliamo entrambi) ===
  const [profilesMap, setProfilesMap] = useState({}); // {username: profile}
  const [ratingsMap, setRatingsMap] = useState({});   // {username: {up, down}}

  const loadProfilesAndRatings = useCallback(async () => {
    try {
      const [rawProfiles, rawRatings] = await Promise.all([
        AsyncStorage.getItem('profiles'),
        AsyncStorage.getItem('ratings'),
      ]);
      setProfilesMap(rawProfiles ? JSON.parse(rawProfiles) : {});
      setRatingsMap(rawRatings ? JSON.parse(rawRatings) : {});
    } catch {
      setProfilesMap({});
      setRatingsMap({});
    }
  }, []);
  useEffect(() => { loadProfilesAndRatings(); }, [loadProfilesAndRatings]);

  const openParticipantProfile = useCallback(async (username) => {
    try {
      setSelectedUser(username);
      const p = profilesMap?.[username] || { feedback: { up: 0, down: 0 }, eventsAttended: 0, status: 'Nuovo utente' };
      setSelectedProfile(p);
      setProfileModalVisible(true);
    } catch {
      setSelectedProfile({ feedback: { up: 0, down: 0 }, eventsAttended: 0, status: 'Nuovo utente' });
      setProfileModalVisible(true);
    }
  }, [profilesMap]);

  // === RIMOZIONE PARTECIPANTE (solo creatore, e solo se feedback negativo) ===
  const removeParticipant = useCallback(async (username) => {
    if (!username) return;
    if (username === creator) return Alert.alert('Operazione non consentita', 'Non puoi rimuovere il creatore del gruppo.');

    // FIX: consideriamo sia profiles sia ratings
    const downProfiles = profilesMap?.[username]?.feedback?.down || 0;
    const downRatings  = ratingsMap?.[username]?.down || 0;
    const hasNegative = (downProfiles + downRatings) > 0;

    if (!hasNegative) {
      return Alert.alert('Operazione non consentita', 'Questo partecipante non ha feedback negativo.');
    }

    Alert.alert(
      'Rimuovi partecipante',
      `Vuoi rimuovere ${username} dal gruppo?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Rimuovi',
          style: 'destructive',
          onPress: async () => {
            try {
              // 1) Aggiorna AsyncStorage('posts')
              const postsRaw = await AsyncStorage.getItem('posts');
              const posts = postsRaw ? JSON.parse(postsRaw) : [];
              const idx = posts.findIndex(p => p.id === groupId);
              if (idx !== -1 && posts[idx]?.type === 'group') {
                const old = posts[idx];
                const newParticipants = (old.groupData?.participants || []).filter(u => u !== username);
                posts[idx] = {
                  ...old,
                  groupData: { ...old.groupData, participants: newParticipants }
                };
                await AsyncStorage.setItem('posts', JSON.stringify(posts));
              }

              // 2) Aggiorna stato locale
              setParticipantsState(prev => prev.filter(u => u !== username));

              // 3) Ricarica profili/ratings per sicurezza
              loadProfilesAndRatings();

              // 4) Chiudi eventuale modale profilo
              if (selectedUser === username) setProfileModalVisible(false);

              Alert.alert('Fatto', `${username} è stato rimosso dal gruppo.`);
            } catch (e) {
              Alert.alert('Errore', 'Impossibile rimuovere il partecipante. Riprova.');
            }
          }
        }
      ]
    );
  }, [creator, groupId, profilesMap, ratingsMap, selectedUser, loadProfilesAndRatings]);

  // Timer / countdown
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const eventTs = useMemo(() => {
    if (!groupData?.date || !groupData?.time) return null;
    return new Date(`${groupData.date}T${groupData.time}:00`).getTime();
  }, [groupData?.date, groupData?.time]);
  const isPast = eventTs ? now > eventTs : false;
  const mins = eventTs ? Math.max(0, Math.floor((eventTs - now)/60000)) : 0;
  const countdown = eventTs ? (isPast ? 'Evento passato' : `Tra ${Math.floor(mins/60)}h ${mins%60}m`) : '';

  const hasLocation = !!groupData?.location?.lat && !!groupData?.location?.lng;

  // Persistenza chat + azzera non letti al primo render della stanza
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) setMessages(JSON.parse(raw));
      } catch {}
      // azzera unread di questo thread per l'utente corrente
      try {
        const meRaw = await AsyncStorage.getItem('userCredentials');
        const me = meRaw ? JSON.parse(meRaw) : null;
        if (me?.username) {
          const ibRaw = await AsyncStorage.getItem(inboxKey(me.username));
          const ib = ibRaw ? JSON.parse(ibRaw) : [];
          const next = (Array.isArray(ib) ? ib : []).map(t =>
            t.groupId === groupId ? { ...t, unread: 0 } : t
          );
          await AsyncStorage.setItem(inboxKey(me.username), JSON.stringify(next));
        }
      } catch {}
    })();
  }, [STORAGE_KEY, groupId]);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(messages)).catch(()=>{});
  }, [messages, STORAGE_KEY]);

  // Invio messaggio + aggiornamento inbox partecipanti
  const sendMessage = useCallback(async () => {
    if (!newMessage.trim()) return;

    // chi è l’autore
    let author = 'Tu';
    try {
      if (currentUser?.username) author = currentUser.username;
      else {
        const meRaw = await AsyncStorage.getItem('userCredentials');
        const me = meRaw ? JSON.parse(meRaw) : null;
        if (me?.username) author = me.username;
      }
    } catch {}

    const msg = {
      id: Date.now(),
      text: newMessage.trim(),
      sender: author,
      ts: Date.now(),
    };

    const nextMsgs = [...messages, msg];
    setMessages(nextMsgs);
    setNewMessage('');

    // Autoscroll (con inverted, offset 0 = fondo)
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
    });

    // aggiorna INBOX per tutti i partecipanti tranne l’autore
    try {
      const others = (participantsState || []).filter(u => u !== author);
      await Promise.all(
        others.map(async (u) => {
          const raw = await AsyncStorage.getItem(inboxKey(u));
          const list = raw ? JSON.parse(raw) : [];
          let arr = Array.isArray(list) ? list : [];
          const existing = arr.find(t => t.groupId === groupId);
          if (existing) {
            existing.lastText = msg.text;
            existing.lastAt = msg.at || msg.ts;
            existing.groupName = groupData?.name || 'Gruppo';
            existing.unread = (existing.unread || 0) + 1;
          } else {
            arr.unshift({
              groupId,
              groupName: groupData?.name || 'Gruppo',
              lastText: msg.text,
              lastAt: msg.at || msg.ts,
              unread: 1,
            });
          }
          await AsyncStorage.setItem(inboxKey(u), JSON.stringify(arr));
        })
      );

      // per l'autore: aggiorna lastText/lastAt ma unread rimane 0
      if (author) {
        const raw = await AsyncStorage.getItem(inboxKey(author));
        const list = raw ? JSON.parse(raw) : [];
        let arr = Array.isArray(list) ? list : [];
        const existing = arr.find(t => t.groupId === groupId);
        if (existing) {
          existing.lastText = msg.text;
          existing.lastAt = msg.at || msg.ts;
          existing.groupName = groupData?.name || 'Gruppo';
          existing.unread = 0;
        } else {
          arr.unshift({
            groupId,
            groupName: groupData?.name || 'Gruppo',
            lastText: msg.text,
            lastAt: msg.at || msg.ts,
            unread: 0,
          });
        }
        await AsyncStorage.setItem(inboxKey(author), JSON.stringify(arr));
      }
    } catch {}
  }, [newMessage, messages, participantsState, groupId, groupData?.name, currentUser]);

  // Apri indicazioni in app mappe
  const openInMaps = async () => {
    if (!hasLocation) return;
    const { lat, lng } = groupData.location;
    const label = encodeURIComponent(groupData.name || 'Evento');
    const latLng = `${lat},${lng}`;
    const primaryUrl = Platform.select({
      ios: `http://maps.apple.com/?ll=${latLng}&q=${label}`,
      android: `geo:${latLng}?q=${latLng}(${label})`,
      default: `https://www.google.com/maps/search/?api=1&query=${latLng}`
    });
    try {
      const supported = await Linking.canOpenURL(primaryUrl);
      if (supported) return Linking.openURL(primaryUrl);
      return Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${latLng}`);
    } catch {}
  };

  // Aggiungi al calendario
  const addToCalendar = async () => {
    if (!groupData?.date || !groupData?.time) return;
    const start = new Date(`${groupData.date}T${groupData.time}:00Z`);
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);

    const toICSDate = (d) =>
      `${d.getUTCFullYear()}${String(d.getUTCMonth()+1).padStart(2,'0')}${String(d.getUTCDate()).padStart(2,'0')}T${String(d.getUTCHours()).padStart(2,'0')}${String(d.getUTCMinutes()).padStart(2,'0')}00Z`;

    const datesParam = `${toICSDate(start)}/${toICSDate(end)}`;
    const text = encodeURIComponent(groupData.name || 'Evento');
    const details = encodeURIComponent(groupData.description || '');
    const location = encodeURIComponent(`${groupData.address || ''}, ${groupData.city || ''}`);

    const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${datesParam}&details=${details}&location=${location}`;
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) await Linking.openURL(url);
    } catch {}
  };

  // Condividi invito (nativo)
  const shareInvite = async () => {
    try {
      await Share.share({
        title: 'Invito Grupy',
        message: `Unisciti a "${groupData.name}" il ${groupData.date} alle ${groupData.time} – ${groupData.address}, ${groupData.city}`,
      });
    } catch {}
  };

  // Render messaggio (bubble + separatore giorno)
  const renderItem = ({ item, index }) => {
    const prev = messages[index - 1];
    const showDay = !prev || dayKey(prev?.ts) !== dayKey(item.ts);
    const isMine = currentUser?.username
      ? item.sender === currentUser.username
      : item.sender === 'Tu';

    return (
      <>
        {showDay && <Text style={styles.daySep}>{new Date(item.ts).toLocaleDateString()}</Text>}
        <View style={[styles.bubbleRow, isMine ? { justifyContent:'flex-end' } : { justifyContent:'flex-start' }]}>
          {!isMine && (
            <View style={styles.avatar}>
              <Text style={styles.avatarTxt}>{item.sender?.[0]?.toUpperCase() || 'U'}</Text>
            </View>
          )}
          <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleTheirs]}>
            {!isMine && (
              <TouchableOpacity onPress={() => openParticipantProfile(item.sender)}>
                <Text style={styles.senderLink}>{item.sender}</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.msgTxt}>{item.text}</Text>
            <Text style={styles.time}>{formatHM(item.ts)}</Text>
          </View>
        </View>
      </>
    );
  };

  // Header con dettagli + mappa + azioni
  const renderHeader = () => (
    <View>
      <Text style={styles.title}>{groupData.name}</Text>

      {groupData.coverPhoto && (
        <Image source={{ uri: groupData.coverPhoto }} style={styles.coverPhoto} />
      )}

      <Text style={styles.detail}>📍 Città: {groupData.city}</Text>
      <Text style={styles.detail}>🏠 Indirizzo: {groupData.address}</Text>
      <Text style={styles.detail}>📅 Data: {groupData.date} - 🕒 {groupData.time}</Text>
      <Text style={[styles.detail, { fontWeight:'600' }]}>⏱ {countdown}</Text>
      <Text style={styles.detail}>💰 Budget: €{groupData.budget}</Text>
      <Text style={styles.detail}>🎯 Categoria: {groupData.category}</Text>
      <Text style={styles.detail}>📝 Descrizione: {groupData.description}</Text>

      {hasLocation ? (
        <>
          <RNMapPreview lat={groupData.location.lat} lng={groupData.location.lng} height={220} />
          <View style={{ flexDirection:'row', gap:8, flexWrap:'wrap', marginLeft:16, marginBottom:8 }}>
            <TouchableOpacity style={styles.mapBtn} onPress={openInMaps} accessibilityRole="button" accessibilityLabel="Apri indicazioni in Maps">
              <Text style={styles.mapBtnText}>Apri in Maps</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.mapBtn} onPress={addToCalendar} accessibilityRole="button" accessibilityLabel="Aggiungi al calendario">
              <Text style={styles.mapBtnText}>Aggiungi al calendario</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.mapBtn} onPress={shareInvite} accessibilityRole="button" accessibilityLabel="Condividi invito">
              <Text style={styles.mapBtnText}>Condividi</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <Text style={[styles.detail, { fontStyle: 'italic', opacity: 0.7 }]}>
          Nessuna posizione geocodata disponibile.
        </Text>
      )}

      <Text style={styles.subtitle}>👥 Partecipanti:</Text>
      {(participantsState || []).map((u, index) => {
        const downProfiles = profilesMap?.[u]?.feedback?.down || 0;
        const downRatings  = ratingsMap?.[u]?.down || 0;
        const totalDown = downProfiles + downRatings;

        const canRemove = currentUser?.username === creator && totalDown > 0 && u !== creator;

        return (
          <View key={index} style={styles.participantRow}>
            <TouchableOpacity onPress={() => openParticipantProfile(u)} activeOpacity={0.7} style={{ flex: 1, flexDirection:'row', alignItems:'center' }}>
              <Text style={styles.participantLink}>{u}</Text>
              {totalDown > 0 && (
                <Text style={styles.downBadge}>  👎{totalDown}</Text>
              )}
            </TouchableOpacity>

            {canRemove && (
              <TouchableOpacity
                onPress={() => removeParticipant(u)}
                accessibilityRole="button"
                accessibilityLabel={`Rimuovi ${u} dal gruppo`}
                style={styles.removeBtn}
              >
                <Text style={styles.removeBtnText}>Rimuovi</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      <Text style={styles.subtitle}>💬 Chat di gruppo:</Text>
    </View>
  );

  // Dati per FlatList: ordinati crescente, lista inverted = UX chat
  const dataAsc = useMemo(() => [...messages].sort((a,b) => a.ts - b.ts), [messages]);

  return (
    <SafeAreaView style={styles.container}>
      <FlatList
        ref={listRef}
        data={dataAsc}
        inverted
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderItem}
        ListFooterComponent={renderHeader}   // header sopra ai messaggi
        contentContainerStyle={{ paddingBottom: 80 }}
        style={styles.chat}
        onContentSizeChange={() => listRef.current?.scrollToOffset?.({ offset: 0, animated: true })}
      />

      <View style={styles.inputContainer}>
        <TextInput
          value={newMessage}
          onChangeText={setNewMessage}
          placeholder="Scrivi un messaggio…"
          style={[styles.input, { maxHeight: 110 }]}
          multiline
          onSubmitEditing={sendMessage}
          blurOnSubmit={false}
        />
        <Button title="Invia" onPress={sendMessage} />
      </View>

      {/* Modal profilo partecipante */}
      <Modal
        transparent
        visible={profileModalVisible}
        animationType="fade"
        onRequestClose={() => setProfileModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Profilo</Text>
            <Text style={styles.profileName}>{selectedUser || 'Utente'}</Text>

            <View style={styles.profileRow}>
              <Text style={styles.profileLabel}>Stato:</Text>
              <Text style={styles.profileValue}>{selectedProfile?.status ?? 'Nuovo utente'}</Text>
            </View>

            <View style={styles.profileRow}>
              <Text style={styles.profileLabel}>Eventi partecipati:</Text>
              <Text style={styles.profileValue}>{selectedProfile?.eventsAttended ?? 0}</Text>
            </View>

            <View style={styles.profileRow}>
              <Text style={styles.profileLabel}>Feedback:</Text>
              <Text style={styles.profileValue}>
                👍 {selectedProfile?.feedback?.up ?? 0}   |   👎 {selectedProfile?.feedback?.down ?? 0}
              </Text>
            </View>

            <View style={{ height: 12 }} />
            <Button title="Chiudi" onPress={() => setProfileModalVisible(false)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default GroupRoomScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  title: { fontSize: 30, fontWeight: 'bold', margin: 40 },
  coverPhoto: { width: '100%', height: 180, marginBottom: 12, borderRadius: 8 },
  detail: { fontSize: 16, marginHorizontal: 16, marginBottom: 6 },
  subtitle: { fontSize: 18, fontWeight: '600', marginTop: 16, marginHorizontal: 16, marginBottom: 8 },

  participantRow: { flexDirection: 'row', alignItems: 'center', marginLeft: 16, marginRight: 16, marginBottom: 6 },
  participantLink: { fontSize: 16, marginLeft: 8, color: '#0a84ff', textDecorationLine: 'underline' },
  downBadge: { fontSize: 14, color: '#c00' },
  removeBtn: { backgroundColor: '#ff3b30', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  removeBtnText: { color: '#fff', fontWeight: '700' },

  chat: { flex: 1 },
  // Chat bubbles
  daySep:{ alignSelf:'center', backgroundColor:'#eee', paddingHorizontal:10, paddingVertical:4, borderRadius:12, marginVertical:8, fontSize:12 },
  bubbleRow:{ flexDirection:'row', alignItems:'flex-end', marginHorizontal:12, marginVertical:4 },
  avatar:{ width:28, height:28, borderRadius:14, backgroundColor:'#111', alignItems:'center', justifyContent:'center', marginRight:6 },
  avatarTxt:{ color:'#fff', fontSize:12, fontWeight:'700' },
  bubble:{ maxWidth:'75%', borderRadius:12, padding:10 },
  bubbleMine:{ backgroundColor:'#DCF8C6', borderTopRightRadius:4 },
  bubbleTheirs:{ backgroundColor:'#fff', borderTopLeftRadius:4, borderWidth:1, borderColor:'#eee' },
  sender:{ fontWeight:'700', marginBottom:2, fontSize:12 },
  senderLink:{ fontWeight:'700', marginBottom:2, fontSize:12, color:'#0a84ff', textDecorationLine:'underline' },
  msgTxt:{ fontSize:15 },
  time:{ alignSelf:'flex-end', opacity:0.6, fontSize:11, marginTop:4 },

  // Input
  inputContainer: {
    flexDirection:'row', alignItems:'center',
    paddingHorizontal: 16, paddingVertical: 8,
    borderTopWidth: 1, borderColor: '#ddd', backgroundColor: '#fff', marginBottom: 50,
  },
  input: { flex: 1, borderWidth: 1, borderColor: '#ccc', padding: 8, borderRadius: 8, marginRight: 8 },

  // Buttons
  mapBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#111',
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 10, marginRight: 8, marginBottom: 8
  },
  mapBtnText: { color: '#fff', fontWeight: '600' },

  // Modal profilo
  modalBackdrop: { flex:1, backgroundColor:'rgba(0,0,0,0.35)', justifyContent:'center', alignItems:'center', padding:16 },
  modalCard: { width:'90%', backgroundColor:'#fff', borderRadius:12, padding:16 },
  modalTitle: { fontSize:18, fontWeight:'bold', marginBottom:8 },
  profileName: { fontSize:20, fontWeight:'700', marginBottom:12 },
  profileRow: { flexDirection:'row', alignItems:'center', marginBottom:8 },
  profileLabel: { width:160, fontWeight:'600' },
  profileValue: { flexShrink:1 }
});
