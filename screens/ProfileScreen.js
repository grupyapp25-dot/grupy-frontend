import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  TextInput,
  ScrollView,
  Alert,
  Modal,
  Button,
  Linking,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { Ionicons, Feather, FontAwesome } from "@expo/vector-icons";
import { apiUploadImage } from "../services/api"; // ⬅️ aggiunto

const API_BASE = "http://localhost:4000"; // ⬅️ aggiunto

// ⬅️ aggiunti helper per auth
async function getAuthToken() {
  const raw = await AsyncStorage.getItem("authToken");
  if (raw) return raw.replace(/"/g, "");
  const creds = await AsyncStorage.getItem("userCredentials");
  if (creds) {
    try { const obj = JSON.parse(creds); return obj?.token || null; } catch {}
  }
  return null;
}
async function authHeaders(extra = {}) {
  const token = await getAuthToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export default function ProfileScreen({ navigation }) {
  const [user, setUser] = useState(null); // userCredentials
  const [profile, setProfile] = useState({
    feedback: { up: 0, down: 0 },
    eventsAttended: 0,
    status: "Nuovo utente",
  });
  const [loading, setLoading] = useState(true);

  // edit mode for bio fields
  const [editing, setEditing] = useState(false);
  const [eta, setEta] = useState("");
  const [citta, setCitta] = useState("");
  const [descrizione, setDescrizione] = useState("");

  // social links
  const [social, setSocial] = useState({ facebook: "", instagram: "", linkedin: "" });
  const [socialModalOpen, setSocialModalOpen] = useState(false);
  const [editingPlatform, setEditingPlatform] = useState(null);
  const [socialInput, setSocialInput] = useState("");

  // posts -> per anteprima eventi a cui ho partecipato
  const [posts, setPosts] = useState([]);

  // ---------- LOAD ----------
  useEffect(() => {
    const load = async () => {
      try {
        // 1) userCredentials first
        let credsRaw = await AsyncStorage.getItem("userCredentials");
        let creds = credsRaw ? JSON.parse(credsRaw) : null;

        // fallback: se non c'è, prova da registeredUsers + loggedUser
        if (!creds) {
          const loggedId = await AsyncStorage.getItem("loggedUser");
          const usersRaw = await AsyncStorage.getItem("registeredUsers");
          const users = usersRaw ? JSON.parse(usersRaw) : [];
          if (loggedId && users.length) {
            const found = users.find((u) => u.id === loggedId);
            if (found) {
              creds = found;
              // opzionale: sincronizza anche userCredentials per coerenza
              await AsyncStorage.setItem("userCredentials", JSON.stringify(found));
            }
          }
        }

        if (!creds) {
          setLoading(false);
          return;
        }

        // normalizza campi
        const normalized = {
          ...creds,
          eta: creds.eta ?? "",
          citta: creds.citta ?? "",
          descrizione: creds.descrizione ?? "",
          profilePhoto: creds.profilePhoto ?? null,
        };
        setUser(normalized);
        setEta(String(normalized.eta || ""));
        setCitta(normalized.citta || "");
        setDescrizione(normalized.descrizione || "");

        // 2) profilo aggregato (feedback/status)
        const profilesRaw = await AsyncStorage.getItem("profiles");
        const profiles = profilesRaw ? JSON.parse(profilesRaw) : {};
        const p = profiles[normalized.username] || {
          feedback: { up: 0, down: 0 },
          eventsAttended: 0,
          status: "Nuovo utente",
        };
        setProfile(p);

        // 3) social links
        const socialRaw = await AsyncStorage.getItem(`social_${normalized.username}`);
        if (socialRaw) setSocial(JSON.parse(socialRaw));

        // 4) posts per anteprima eventi
        const postsRaw = await AsyncStorage.getItem("posts");
        setPosts(postsRaw ? JSON.parse(postsRaw) : []);
      } catch (e) {
        console.log("Errore load profilo:", e);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  // ---------- HELPERS ----------
  const totalVotes = (profile.feedback?.up || 0) + (profile.feedback?.down || 0);
  const positivePct = totalVotes > 0 ? Math.round((profile.feedback.up / totalVotes) * 100) : 0;

  const completionPercent = useMemo(() => {
    if (!user) return 0;
    const parts = [
      !!user.profilePhoto,
      !!eta,
      !!citta,
      !!descrizione,
      !!social.facebook,
      !!social.instagram,
      !!social.linkedin,
    ];
    const done = parts.filter(Boolean).length;
    return Math.round((done / parts.length) * 100);
  }, [user, eta, citta, descrizione, social]);

  const now = new Date();
  const attendedEvents = useMemo(() => {
    // tutti i group post passati a cui partecipo
    return (posts || [])
      .filter((p) => p.type === "group")
      .filter((p) => Array.isArray(p.groupData?.participants) && p.groupData.participants.includes(user?.username))
      .filter((p) => {
        const d = new Date(`${p.groupData?.date}T${p.groupData?.time}:00`);
        return d < now; // evento passato
      })
      .map((p) => ({
        id: p.id,
        name: p.groupData?.name || "Evento",
        coverPhoto: p.groupData?.coverPhoto || null,
      }));
  }, [posts, user, now]);

  // ---------- COMPAT IMAGE-PICKER ----------
  const getImagesMediaTypes = () => {
    if (ImagePicker?.MediaType?.Images) return [ImagePicker.MediaType.Images];
    return ImagePicker.MediaTypeOptions
      ? ImagePicker.MediaTypeOptions.Images
      : undefined;
  };

  // ---------- ACTIONS ----------
  // ⬅️ SOSTITUITA: ora carica la foto su backend e salva l'URL pubblico
  const pickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert(
          "Permesso richiesto",
          "Concedi l’accesso alla galleria per cambiare la foto profilo."
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: getImagesMediaTypes(),
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
        selectionLimit: 1,
      });
      if (result.canceled || !result.assets?.length) return;

      const localUri = result.assets[0].uri;

      // 1) upload verso backend (Render) → URL pubblico
      const up = await apiUploadImage(localUri);
      const publicUrl = up?.url;
      if (!publicUrl) {
        Alert.alert("Errore", "Upload immagine non riuscito.");
        return;
      }

      // 2) PUT /api/users/me per salvare la foto profilo sul server
      const putRes = await fetch(`${API_BASE}/api/users/me`, {
        method: "PUT",
        headers: await authHeaders(),
        body: JSON.stringify({ profilePhoto: publicUrl }),
      });
      if (!putRes.ok) {
        const t = await putRes.text().catch(() => "");
        throw new Error(t || "Aggiornamento profilo non riuscito");
      }
      // opzionale: const saved = await putRes.json();

      // 3) aggiorna AsyncStorage (compat vecchio/nuovo formato)
      const credsRaw = await AsyncStorage.getItem("userCredentials");
      if (credsRaw) {
        try {
          const obj = JSON.parse(credsRaw);
          if (obj.user) obj.user.profilePhoto = publicUrl; // formato nuovo
          obj.profilePhoto = publicUrl; // compat vecchio
          await AsyncStorage.setItem("userCredentials", JSON.stringify(obj));
        } catch {}
      }

      // aggiorna anche registeredUsers se presente
      const usersRaw = await AsyncStorage.getItem("registeredUsers");
      if (usersRaw) {
        try {
          const users = JSON.parse(usersRaw);
          const idx = users.findIndex((u) => u.id === user?.id);
          if (idx >= 0) {
            users[idx] = { ...users[idx], profilePhoto: publicUrl };
            await AsyncStorage.setItem("registeredUsers", JSON.stringify(users));
          }
        } catch {}
      }

      // 4) aggiorna lo stato UI
      setUser((prev) => ({ ...prev, profilePhoto: publicUrl }));

      Alert.alert("Fatto!", "Foto profilo aggiornata.");
    } catch (e) {
      console.warn("pickImage error:", e);
      Alert.alert("Errore", "Impossibile aggiornare la foto profilo.");
    }
  };

  const saveProfile = async () => {
    try {
      const updated = { ...user, eta, citta, descrizione };

      // salva userCredentials
      await AsyncStorage.setItem("userCredentials", JSON.stringify(updated));

      // aggiorna anche registeredUsers (se presente)
      const usersRaw = await AsyncStorage.getItem("registeredUsers");
      if (usersRaw) {
        const users = JSON.parse(usersRaw);
        const idx = users.findIndex((u) => u.id === updated.id);
        if (idx >= 0) {
          users[idx] = { ...users[idx], ...updated };
          await AsyncStorage.setItem("registeredUsers", JSON.stringify(users));
        }
      }

      setUser(updated);
      setEditing(false);
      Alert.alert("Profilo aggiornato", "Le modifiche sono state salvate.");
    } catch (e) {
      console.log("Errore salvataggio profilo:", e);
      Alert.alert("Errore", "Impossibile salvare le modifiche.");
    }
  };

  const openSocialEdit = (platform) => {
    setEditingPlatform(platform);
    setSocialInput(social[platform] || "");
    setSocialModalOpen(true);
  };

  const saveSocial = async () => {
    try {
      const newSocial = { ...social, [editingPlatform]: socialInput.trim() };
      setSocial(newSocial);
      await AsyncStorage.setItem(`social_${user.username}`, JSON.stringify(newSocial));
      setSocialModalOpen(false);
    } catch (e) {
      console.log("Errore salvataggio social:", e);
    }
  };

  const handleLogout = async () => {
    try {
      await AsyncStorage.removeItem("userCredentials");
      await AsyncStorage.removeItem("loggedUser"); // nel caso fosse usato
      navigation.reset({ index: 0, routes: [{ name: "Login" }] });
    } catch (e) {
      navigation.replace("Login");
    }
  };

  // ---------- UI ----------
  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0a84ff" />
        <Text style={{ marginTop: 8 }}>Caricamento profilo…</Text>
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <Text>Non ho trovato i tuoi dati utente.</Text>
        <Button title="Vai al Login" onPress={() => navigation.replace("Login")} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Header */}
      <View style={styles.topNav}>
        <TouchableOpacity onPress={() => navigation.navigate("Home")}>
          <Ionicons name="home-outline" size={28} color="black" />
        </TouchableOpacity>
        <TouchableOpacity onPress={handleLogout}>
          <Feather name="log-out" size={28} color="black" />
        </TouchableOpacity>
      </View>

      {/* Foto profilo */}
      <TouchableOpacity onPress={pickImage} style={styles.photoBox}>
        {user.profilePhoto ? (
          <Image source={{ uri: user.profilePhoto }} style={styles.photo} />
        ) : (
          <Text style={{ color: "#0a84ff" }}>Aggiungi foto profilo</Text>
        )}
      </TouchableOpacity>

      {/* Tasto "Modifica foto" */}
      <TouchableOpacity onPress={pickImage} style={styles.modifyPhotoBtn}>
        <Text style={styles.modifyPhotoBtnText}>Modifica foto</Text>
      </TouchableOpacity>

      {/* Username */}
      <Text style={styles.username}>@{user.username}</Text>

      {/* Feedback */}
      <View style={styles.block}>
        <Text style={styles.blockTitle}>Feedback</Text>
        <View style={styles.progressBg}>
          <View style={[styles.progressFill, { width: `${positivePct}%` }]} />
        </View>
        <Text style={{ marginTop: 4 }}>
          {positivePct}% positivo ({profile.feedback?.up || 0} ↑ / {profile.feedback?.down || 0} ↓)
        </Text>
        <Text style={{ color: "#555", marginTop: 4 }}>Stato: {profile.status}</Text>
      </View>

      {/* Dati profilo + Modifica */}
      <View style={styles.block}>
        <Text style={styles.blockTitle}>Profilo</Text>
        {editing ? (
          <>
            <TextInput
              style={styles.input}
              value={eta}
              onChangeText={setEta}
              placeholder="Età"
              keyboardType="numeric"
            />
            <TextInput
              style={styles.input}
              value={citta}
              onChangeText={setCitta}
              placeholder="Città"
            />
            <TextInput
              style={[styles.input, { height: 90 }]}
              value={descrizione}
              onChangeText={setDescrizione}
              placeholder="Descrizione"
              multiline
            />
            <Button title="Salva" onPress={saveProfile} />
            <View style={{ height: 6 }} />
            <Button title="Annulla" onPress={() => setEditing(false)} />
          </>
        ) : (
          <>
            <Text style={styles.info}>Età: {eta || "-"}</Text>
            <Text style={styles.info}>Città: {citta || "-"}</Text>
            <Text style={styles.info}>Descrizione: {descrizione || "-"}</Text>
            <TouchableOpacity style={styles.editBtn} onPress={() => setEditing(true)}>
              <Text style={styles.editBtnText}>Modifica</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      {/* Social */}
      <View style={styles.block}>
        <Text style={styles.blockTitle}>Social</Text>
        <View style={styles.socialRow}>
          {["facebook", "instagram", "linkedin"].map((platform) => (
            <TouchableOpacity
              key={platform}
              style={styles.socialIcon}
              onPress={() => {
                const url = social[platform];
                if (url) {
                  Linking.openURL(url).catch(() => Alert.alert("Errore", `Impossibile aprire ${platform}`));
                } else {
                  openSocialEdit(platform);
                }
              }}
              onLongPress={() => openSocialEdit(platform)}
            >
              <FontAwesome name={platform} size={26} color="#0a84ff" />
              <Text style={styles.socialLabel}>
                {social[platform] ? "Apri" : "Aggiungi"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Completa profilo */}
      <View style={styles.block}>
        <Text style={styles.blockTitle}>Completamento profilo</Text>
        <View style={styles.progressBgLarge}>
          <View style={[styles.progressFill, { width: `${completionPercent}%` }]} />
        </View>
        <Text style={{ marginTop: 4 }}>{completionPercent}% completato</Text>
        <Text style={{ color: "#666", marginTop: 4, fontSize: 12 }}>
          Suggerimento: aggiungi foto profilo e social per aumentare la fiducia.
        </Text>
      </View>

      {/* Partecipazione eventi */}
      <View style={styles.block}>
        <Text style={styles.blockTitle}>Eventi a cui hai partecipato</Text>
        <Text style={{ marginBottom: 8 }}>
          Totale: {attendedEvents.length}
        </Text>
        {attendedEvents.length === 0 ? (
          <Text style={{ color: "#777" }}>Partecipa a un gruppo: vedrai qui le anteprime dopo l’evento.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {attendedEvents.map((ev) => (
              <View key={ev.id} style={styles.eventCard}>
                {ev.coverPhoto ? (
                  <Image source={{ uri: ev.coverPhoto }} style={styles.eventImg} />
                ) : (
                  <View style={[styles.eventImg, styles.eventPlaceholder]}>
                    <Ionicons name="image-outline" size={24} color="#999" />
                  </View>
                )}
                <Text style={styles.eventTitle} numberOfLines={1}>
                  {ev.name}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      {/* Social edit modal */}
      <Modal visible={socialModalOpen} transparent animationType="fade" onRequestClose={() => setSocialModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Imposta {editingPlatform}</Text>
            <TextInput
              style={styles.input}
              placeholder="https://..."
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={socialInput}
              onChangeText={setSocialInput}
            />
            <Button title="Salva" onPress={saveSocial} />
            <View style={{ height: 8 }} />
            <Button title="Annulla" onPress={() => setSocialModalOpen(false)} />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

// ---------------- STYLES ----------------
const styles = StyleSheet.create({
  container: { padding: 20, backgroundColor: "#fff" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },

  topNav: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
    alignItems: "center",
  },

  photoBox: {
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 2,
    borderColor: "#0a84ff",
    alignSelf: "center",
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
    marginTop: 10,
    marginBottom: 10,
  },
  photo: { width: 130, height: 130 },

  /* Bottone sotto la foto */
  modifyPhotoBtn: {
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#0a84ff",
    marginBottom: 8,
  },
  modifyPhotoBtnText: { color: "#0a84ff", fontWeight: "bold" },

  username: { fontSize: 22, fontWeight: "bold", textAlign: "center", marginBottom: 10 },

  block: { marginTop: 14 },
  blockTitle: { fontWeight: "bold", fontSize: 16, marginBottom: 8 },

  progressBg: { height: 12, backgroundColor: "#eee", borderRadius: 6, overflow: "hidden" },
  progressBgLarge: { height: 14, backgroundColor: "#eee", borderRadius: 7, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: "#0a84ff" },

  input: {
    borderWidth: 1,
    borderColor: "#0a84ff",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    fontSize: 16,
    backgroundColor: "#fff",
  },

  info: { fontSize: 16, marginBottom: 4 },

  editBtn: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#0a84ff",
    marginTop: 6,
  },
  editBtnText: { color: "#0a84ff", fontWeight: "bold" },

  socialRow: { flexDirection: "row", alignItems: "center" },
  socialIcon: { alignItems: "center", marginRight: 18 },
  socialLabel: { fontSize: 12, color: "#333", marginTop: 4 },

  eventCard: { width: 120, marginRight: 10 },
  eventImg: { width: 120, height: 80, borderRadius: 8, backgroundColor: "#f0f0f0" },
  eventPlaceholder: { justifyContent: "center", alignItems: "center" },
  eventTitle: { marginTop: 6, fontSize: 13, fontWeight: "600" },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: { width: "100%", backgroundColor: "#fff", borderRadius: 12, padding: 16 },
  modalTitle: { fontSize: 18, fontWeight: "bold", marginBottom: 8 },
});
