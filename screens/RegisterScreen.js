// screens/RegisterScreen.js
import React, { useState } from 'react';
import {
  ScrollView, View, Text, TextInput, TouchableOpacity, Image, Alert, StyleSheet,
  KeyboardAvoidingView, Platform, Modal, Pressable, ActivityIndicator
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import InterestsSelector from '../components/InterestsSelector';

// API centralizzate
import {
  apiRegister,
  apiUpdateMe,
  apiUploadImage,
  apiCheckUsername,
  apiSendConfirmationEmail,
  getAuthToken,
} from '../services/api';

export default function RegisterScreen({ navigation }) {
  const [form, setForm] = useState({
    profilePhoto: null,
    nome: '',
    cognome: '',
    username: '',
    email: '',
    password: '',
    eta: '',
    citta: '',
    interests: [],
    descrizione: '',
  });

  const [acceptedPolicy, setAcceptedPolicy] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);

  // suggeritore username
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestModal, setShowSuggestModal] = useState(false);

  // loading UI
  const [submitting, setSubmitting] = useState(false);

  // regex email
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

  const normalizeUri = async (uri) => {
    try {
      if (uri && uri.startsWith('content://')) {
        const dest = `${FileSystem.cacheDirectory}profile_${Date.now()}.jpg`;
        await FileSystem.copyAsync({ from: uri, to: dest });
        return dest;
      }
    } catch {}
    return uri;
  };

  const pickImage = async () => {
    try {
      if (Platform.OS === 'ios') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permesso richiesto', 'Concedi l’accesso alle Foto per selezionare un’immagine.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        // MediaTypeOptions deprecato → usa MediaType
        mediaTypes: [ImagePicker.MediaType.image],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });
      if (result?.canceled) return;
      if (result?.assets?.length > 0) {
        const rawUri = result.assets[0].uri || result.assets[0].localUri || result.uri;
        const uri = await normalizeUri(rawUri);
        if (uri) setForm(prev => ({ ...prev, profilePhoto: uri }));
      }
    } catch {
      try {
        const doc = await DocumentPicker.getDocumentAsync({
          type: ['image/*'], multiple: false, copyToCacheDirectory: true,
        });
        if (doc?.type === 'cancel') return;
        if (doc?.assets?.length > 0) {
          const uri = await normalizeUri(doc.assets[0].uri || doc.uri);
          if (uri) setForm(prev => ({ ...prev, profilePhoto: uri }));
          return;
        }
        if (doc?.type === 'success' && doc?.uri) {
          const uri = await normalizeUri(doc.uri);
          if (uri) setForm(prev => ({ ...prev, profilePhoto: uri }));
        }
      } catch {
        Alert.alert('Errore', 'Impossibile aprire/leggere l’immagine su questo dispositivo.');
      }
    }
  };

  const toggleInterest = (id) => {
    setForm((prev) => {
      if (prev.interests.includes(id)) {
        return { ...prev, interests: prev.interests.filter((i) => i !== id) };
      } else {
        return { ...prev, interests: [...prev.interests, id] };
      }
    });
  };

  // --- generatori di suggerimenti username ---
  const sanitizeBase = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9_\.]/g, '')
      .slice(0, 16);

  const makeSuggestions = (base, emailLocal, city) => {
    const b = sanitizeBase(base) || 'user';
    const c = sanitizeBase(city);
    const el = sanitizeBase(emailLocal);
    const rand = () => Math.floor(100 + Math.random() * 900); // 3 cifre

    const raw = [
      b,
      `${b}_${rand()}`,
      `${b}.${rand()}`,
      c ? `${b}_${c}` : null,
      c ? `${b}.${c}` : null,
      el ? `${b}_${el}` : null,
      el ? `${b}.${el}` : null,
      `${b}_${new Date().getFullYear() % 100}`,
      `${b}${rand()}`,
      `${b}_${Math.floor(Math.random() * 99) + 1}`,
    ].filter(Boolean);

    return Array.from(new Set(raw)).slice(0, 10);
  };

  const openUsernameSuggestions = (base) => {
    const emailLocal = String(form.email || '').split('@')[0] || '';
    const list = makeSuggestions(base, emailLocal, form.citta);
    setSuggestions(list);
    setShowSuggestModal(true);
  };

  const onRegister = async () => {
    if (submitting) return;

    const username = String(form.username || '').trim();
    const password = String(form.password || '');
    const email = String(form.email || '').trim();
    const etaStr = String(form.eta || '').trim();
    const etaNum = parseInt(etaStr, 10);

    // validazioni base
    if (!username || !password || !etaStr || !email) {
      Alert.alert('Errore', 'Compila username, email, password ed età.');
      return;
    }
    const usernameOk = /^[a-zA-Z0-9_\.]{3,20}$/.test(username);
    if (!usernameOk) {
      Alert.alert('Username non valido', 'Usa 3-20 caratteri (lettere/numeri/underscore/punto), senza spazi.');
      return;
    }
    if (!emailRegex.test(email)) {
      Alert.alert('Email non valida', 'Inserisci un indirizzo email corretto.');
      return;
    }
    if (password.length < 6) {
      Alert.alert('Password non valida', 'La password deve avere almeno 6 caratteri.');
      return;
    }
    if (Number.isNaN(etaNum) || etaNum < 18) {
      Alert.alert('Età non valida', 'Devi avere almeno 18 anni.');
      return;
    }
    if (!acceptedPolicy) {
      Alert.alert('Privacy', 'Devi accettare la privacy policy e la normativa GDPR.');
      return;
    }

    setSubmitting(true);
    try {
      // 0) Controllo username disponibile (non bloccare se endpoint non c'è)
      try {
        const chk = await apiCheckUsername(username); // atteso: { available: boolean }
        if (chk && chk.available === false) {
          openUsernameSuggestions(username);
          return;
        }
      } catch (e) {
        console.warn('apiCheckUsername non disponibile, continuo:', e?.message);
      }

      // 1) REGISTRAZIONE — passiamo ANCHE l'email
      const data = await apiRegister({ username, password, email });

      // 2) token (se la register lo ritorna)
      let token = data?.token || (await getAuthToken?.());
      if (!token) {
        try { token = await AsyncStorage.getItem('authToken'); } catch {}
      }

      // 3) upload foto profilo (facoltativo)
      let profileUrl = null;
      if (form.profilePhoto && !/^https?:\/\//i.test(form.profilePhoto)) {
        try {
          const up = await apiUploadImage(form.profilePhoto);
          profileUrl = up?.url || null;
        } catch (e) {
          console.warn('Upload foto profilo fallito:', e?.message);
        }
      }

      // 4) aggiorna profilo con extra (inclusa email)
      try {
        await apiUpdateMe(token, {
          nome: String(form.nome || '').trim(),
          cognome: String(form.cognome || '').trim(),
          city: String(form.citta || '').trim(),
          email,
          eta: etaNum,
          descrizione: String(form.descrizione || '').trim(),
          interests: Array.isArray(form.interests) ? form.interests : [],
          profilePhoto: profileUrl,
        });
      } catch (e) {
        console.warn('Aggiornamento profilo fallito (continua):', e?.message);
      }

      // 5) invia email di conferma — **FORMA CORRETTA**: oggetto { email }
      try {
        const mailRes = await apiSendConfirmationEmail({ email });
        if (!mailRes?.ok && !mailRes?.sent && !mailRes?.success) {
          console.warn('Invio email non riuscito:', mailRes);
        }
      } catch (e) {
        console.warn('Invio email non riuscito (continua):', e?.message);
      }

      // 6) ALERT + vai al Login (reset stack)
      Alert.alert(
        'Registrazione completata',
        'Ti abbiamo inviato un’email di conferma. Controlla la tua casella di posta (anche spam) e segui le istruzioni.',
        [{
          text: 'Vai al Login',
          onPress: () => {
            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
          }
        }],
        { cancelable: false }
      );
    } catch (e) {
      const msg = String(e?.message || '').toLowerCase();
      if (msg.includes('username') && (msg.includes('exists') || msg.includes('già') || msg.includes('taken') || msg.includes('duplicate'))) {
        openUsernameSuggestions(username);
        return;
      }
      console.error('Register error:', e);
      Alert.alert('Errore registrazione', String(e?.message || 'Server non raggiungibile.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#fff' }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {/* Foto profilo (locale, facoltativa) */}
        <TouchableOpacity onPress={pickImage} style={styles.photoContainer} activeOpacity={0.8} disabled={submitting}>
          {form.profilePhoto ? (
            <Image source={{ uri: form.profilePhoto }} style={styles.photo} />
          ) : (
            <Text style={styles.photoPlaceholder}>Seleziona foto profilo</Text>
          )}
        </TouchableOpacity>

        <TextInput
          placeholder="Nome" placeholderTextColor="#777"
          value={form.nome} onChangeText={(t) => setForm({ ...form, nome: t })} style={styles.input}
          editable={!submitting}
        />
        <TextInput
          placeholder="Cognome" placeholderTextColor="#777"
          value={form.cognome} onChangeText={(t) => setForm({ ...form, cognome: t })} style={styles.input}
          editable={!submitting}
        />

        {/* Username */}
        <TextInput
          placeholder="Username" placeholderTextColor="#777"
          value={form.username}
          onChangeText={(t) => setForm({ ...form, username: t })}
          autoCapitalize="none" style={styles.input}
          editable={!submitting}
        />

        {/* Email */}
        <TextInput
          placeholder="Email" placeholderTextColor="#777"
          value={form.email}
          onChangeText={(t) => setForm({ ...form, email: t })}
          autoCapitalize="none" keyboardType="email-address" style={styles.input}
          editable={!submitting}
        />

        <TextInput
          placeholder="Password" placeholderTextColor="#777"
          value={form.password} onChangeText={(t) => setForm({ ...form, password: t })}
          secureTextEntry style={styles.input}
          editable={!submitting}
        />
        <TextInput
          placeholder="Età" placeholderTextColor="#777"
          value={form.eta} onChangeText={(t) => setForm({ ...form, eta: t })}
          keyboardType="numeric" style={styles.input}
          editable={!submitting}
        />
        <TextInput
          placeholder="Città" placeholderTextColor="#777"
          value={form.citta} onChangeText={(t) => setForm({ ...form, citta: t })} style={styles.input}
          editable={!submitting}
        />

        <Text style={styles.label}>Interessi</Text>
        <InterestsSelector selectedInterests={form.interests} onSelect={toggleInterest} />

        <TextInput
          placeholder="Descriviti in due righe" placeholderTextColor="#777"
          value={form.descrizione}
          onChangeText={(t) => setForm({ ...form, descrizione: t })}
          multiline numberOfLines={3}
          style={[styles.input, { height: 90, textAlignVertical: 'top' }]}
          editable={!submitting}
        />

        {/* Privacy */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
          <Pressable
            onPress={() => setAcceptedPolicy(v => !v)}
            style={[styles.checkbox, { backgroundColor: acceptedPolicy ? '#4A90E2' : '#fff' }]}
            hitSlop={10}
            disabled={submitting}
          >
            {acceptedPolicy && <Text style={{ color: 'white', fontSize: 16 }}>✓</Text>}
          </Pressable>

          <Text style={{ flex: 1, color: '#000' }}>
            Accetto la{' '}
            <Text
              style={{ color: '#4A90E2', textDecorationLine: 'underline' }}
              onPress={() => navigation.navigate('PrivacyPolicy')}
            >
              privacy policy
            </Text>{' '}
            e{' '}
            <Text
              style={{ color: '#4A90E2', textDecorationLine: 'underline' }}
              onPress={() => navigation.navigate('PrivacyPolicy')}
            >
              Termini di servizio
            </Text>
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.button, submitting && { opacity: 0.7 }]}
          onPress={onRegister}
          activeOpacity={0.9}
          disabled={submitting}
        >
          {submitting ? (
            <>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={[styles.buttonText, { marginLeft: 8 }]}>Registrazione…</Text>
            </>
          ) : (
            <Text style={styles.buttonText}>Registrati</Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* Modal Privacy opzionale */}
      <Modal visible={showPolicyModal} animationType="slide" transparent onRequestClose={() => setShowPolicyModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Privacy Policy & GDPR</Text>
            <ScrollView style={{ marginBottom: 20 }}>
              <Text style={{ color: '#000' }}>
                Ultimo aggiornamento: 28 agosto 2025{'\n\n'}
                [Testo privacy/termini come nella tua versione…]
              </Text>
            </ScrollView>
            <Pressable style={styles.modalBtn} onPress={() => setShowPolicyModal(false)}>
              <Text style={{ color: 'white', fontWeight: 'bold' }}>Chiudi</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal suggerimenti username */}
      <Modal visible={showSuggestModal} animationType="fade" transparent onRequestClose={() => setShowSuggestModal(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setShowSuggestModal(false)}>
          <Pressable style={[styles.modalCard, { width: '90%', maxWidth: 420 }]} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Username già in uso</Text>
            <Text style={{ marginBottom: 10, color: '#333' }}>
              Scegli uno dei seguenti username disponibili:
            </Text>
            <ScrollView style={{ maxHeight: 260, marginBottom: 12 }}>
              {suggestions.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => {
                    setForm(prev => ({ ...prev, username: s }));
                    setShowSuggestModal(false);
                  }}
                  style={({ pressed }) => [
                    styles.suggestItem,
                    { opacity: pressed ? 0.7 : 1 }
                  ]}
                >
                  <Text style={{ fontWeight: '600', color: '#111' }}>{s}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable style={styles.modalBtn} onPress={() => setShowSuggestModal(false)}>
              <Text style={{ color: 'white', fontWeight: 'bold' }}>Chiudi</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, backgroundColor: '#fff', alignItems: 'center' },
  photoContainer: {
    width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: '#4A90E2',
    justifyContent: 'center', alignItems: 'center', marginBottom: 20, overflow: 'hidden',
  },
  photo: { width: 120, height: 120 },
  photoPlaceholder: { textAlign: 'center', color: '#777' },
  input: {
    width: '100%', borderWidth: 1, borderColor: '#4A90E2', borderRadius: 25,
    paddingHorizontal: 15, paddingVertical: 10, marginBottom: 15, fontSize: 16, color: '#000', backgroundColor: '#fff',
  },
  label: { fontWeight: 'bold', alignSelf: 'flex-start', marginBottom: 6, fontSize: 16, marginTop: 10, color: '#000' },
  button: {
    backgroundColor: '#4A90E2',
    paddingVertical: 15,
    paddingHorizontal: 24,
    borderRadius: 25,
    marginTop: 20,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center'
  },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 18 },
  checkbox: { width: 24, height: 24, borderWidth: 1, borderColor: '#4A90E2', marginRight: 10, borderRadius: 4, justifyContent: 'center', alignItems: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modalCard: { width: '92%', maxHeight: '80%', backgroundColor: '#fff', borderRadius: 12, padding: 16 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 10, color: '#000' },
  modalBtn: { alignSelf: 'center', backgroundColor: '#4A90E2', paddingHorizontal: 30, paddingVertical: 12, borderRadius: 20 },
  suggestItem: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#dcdcdc',
    backgroundColor: '#f9f9f9',
    marginBottom: 8,
  },
});
