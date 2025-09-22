// ===============================
// File: screens/HomeScreen.js
// ===============================
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View, Text, ScrollView, Image, TouchableOpacity, TextInput, Button,
  StyleSheet, Modal, Alert, Pressable, Linking
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Picker } from '@react-native-picker/picker';
import { WebView } from 'react-native-webview';
import { useFocusEffect, CommonActions } from '@react-navigation/native';

// ✅ API centralizzate
import {
  apiUploadImage,
  apiFetchGroups,
  apiCreateGroup,
  apiJoinGroup,
  apiLeaveGroup,
  apiFetchNotifications,
  apiMarkAllNotificationsRead,
  apiMarkOneNotificationRead,
  apiSubmitVotes,
} from '../services/api';

// -------- Leaflet map (via WebView) ----------
function RNMapPreview({ lat, lng, height = 220 }) {
  const html = `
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
  `;
  return (
    <View style={{ width: '100%', height, borderRadius: 12, overflow: 'hidden', marginTop: 8, marginBottom: 10 }}>
      <WebView originWhitelist={['*']} source={{ html }} style={{ flex: 1 }} />
    </View>
  );
}

// -------- Nominatim geocoding (address -> lat/lng) ----------
async function geocodeAddress(address) {
  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', address);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');
    const res = await fetch(url.toString(), {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'GrupyApp/1.0 (contact@example.com)'
      }
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;
    return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
  } catch {
    return null;
  }
}

// -------- Helpers ----------
const MAX_GROUPS_PER_DAY = 5;
const MAX_PARTICIPANTS = 25;

function mapGroupToPost(g) {
  return {
    id: g.id,
    type: 'group',
    text: '',
    username: g.creator,
    profilePhoto: require('../assets/profile-placeholder.png'),
    userId: 'server:' + g.creator,
    createdAt: g.createdAt || new Date().toISOString(),
    groupData: {
      name: g.name,
      category: g.category,
      date: g.date,
      time: g.time,
      city: g.city,
      address: g.address,
      description: g.description,
      budget: g.budget,
      maxParticipants: g.maxParticipants,
      coverPhoto: g.coverPhoto,
      participants: g.participants || [],
      location: g.location,
    },
    hasExpired: !!g.hasExpired,
    attendanceProcessed: !!g.attendanceProcessed,
    voteRequestsSent: g.voteRequestsSent || {},
    likes: 0,
    likedBy: [],
    comments: [],
  };
}

export default function HomeScreen({ navigation }) {
  // ===== User =====
  const [user, setUser] = useState({
    id: '',
    username: '',
    city: '',
    profilePhoto: require('../assets/profile-placeholder.png'),
    isPremium: true,
  });

  // ===== Posts / Notifications / Ratings =====
  const [posts, setPosts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotificationsMenu, setShowNotificationsMenu] = useState(false);
  const [ratings, setRatings] = useState({});

  // ===== Chats badge =====
  const [unreadChats, setUnreadChats] = useState(0);
  const [showChatsMenu, setShowChatsMenu] = useState(false);
  const [unreadByRoom, setUnreadByRoom] = useState({}); // { [groupId]: count }

  // ===== Composer =====
  const [photoUri, setPhotoUri] = useState(null);
  const [caption, setCaption] = useState('');
  const [isCaptionVisible, setIsCaptionVisible] = useState(false);
  const [textPostVisible, setTextPostVisible] = useState(false);
  const [textPostContent, setTextPostContent] = useState('');

  // ===== Group form =====
  const [groupPostVisible, setGroupPostVisible] = useState(false);
  const [groupForm, setGroupForm] = useState({
    name: '', coverPhoto: null, category: '', date: '', city: '', address: '', time: '', description: '', budget: '', maxParticipants: '',
  });
  const [geoLoading, setGeoLoading] = useState(false);
  const [groupLoc, setGroupLoc] = useState(null);

  // ===== Editing / Comments =====
  const [editingPostId, setEditingPostId] = useState(null);
  const [editedText, setEditedText] = useState('');
  const [activeCommentPostId, setActiveCommentPostId] = useState(null);
  const [commentText, setCommentText] = useState('');

  // ===== Filters =====
  const [filterCity, setFilterCity] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterDate, setFilterDate] = useState('');

  // ===== Group room tracking =====
  const [openedGroupRooms, setOpenedGroupRooms] = useState([]);

  // ===== Voting modal =====
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackTargetPost, setFeedbackTargetPost] = useState(null);
  const [voteMap, setVoteMap] = useState({});
  const [votePhotoUri, setVotePhotoUri] = useState(null);

  // ===== Utils =====
  const makeId = () => Date.now() + Math.floor(Math.random() * 1000);

  const saveToStorage = useCallback(async (key, value) => {
    try { await AsyncStorage.setItem(key, JSON.stringify(value)); } catch {}
  }, []);

  // 🔁 Helper robusto per tornare alla Login (evita errori di navigazione)
  const goToLogin = () => {
    // sali fino al root
    let nav = navigation;
    let parent = nav.getParent?.();
    while (parent) {
      nav = parent;
      parent = nav.getParent?.();
    }
    const state = nav.getState?.();
    const availableNames = Array.isArray(state?.routeNames) ? state.routeNames : [];
    const candidates = ['Login', 'SignIn', 'Auth', 'AuthStack', 'AuthNavigator', 'Authentication'];
    const target = candidates.find(name => availableNames.includes(name));

    if (target === 'Login' || target === 'SignIn') {
      nav.dispatch(CommonActions.reset({ index: 0, routes: [{ name: target }] }));
      return;
    }
    if (target) {
      nav.dispatch(CommonActions.reset({ index: 0, routes: [{ name: target }] }));
      return;
    }
    const hasAuth = availableNames.includes('Auth') || availableNames.includes('AuthStack');
    const authContainer = hasAuth ? (availableNames.includes('Auth') ? 'Auth' : 'AuthStack') : null;
    if (authContainer) {
      nav.dispatch(
        CommonActions.reset({ index: 0, routes: [{ name: authContainer, params: { screen: 'Login' } }] })
      );
      return;
    }
    console.warn('goToLogin(): nessuna route di login trovata nel navigator corrente.');
  };

  // ✅ like/dislike locale
  const handleLike = (postId) => {
    setPosts(prev => prev.map(p => {
      if (p.id !== postId) return p;
      const liked = (p.likedBy || []).includes(user.username);
      const likedBy = liked ? p.likedBy.filter(u => u !== user.username) : [...(p.likedBy || []), user.username];
      const likes = Math.max(0, (p.likes || 0) + (liked ? -1 : 1));
      return { ...p, likedBy, likes };
    }));
  };

  // ✅ upload helper (cover/vote photo)
  const uploadIfNeeded = async (maybeUri) => {
    if (!maybeUri) return null;
    if (/^https?:\/\//i.test(maybeUri)) return maybeUri; // già URL
    try {
      const up = await apiUploadImage(maybeUri);
      return up?.url || null;
    } catch (e) {
      console.warn('uploadIfNeeded:', e?.message);
      return null;
    }
  };

  // ---- Chat unread helpers (local-only) ----
  async function computeUnreadChatsCount(userName, postsList){
    try {
      const groupPosts = postsList.filter(p => p.type === 'group' && p.groupData?.participants?.includes(userName));
      let total = 0;
      for (const gp of groupPosts) {
        const msgsRaw = await AsyncStorage.getItem(`messages:${gp.id}`);
        const lastReadRaw = await AsyncStorage.getItem(`chatRead:${gp.id}:${userName}`);
        const msgs = msgsRaw ? JSON.parse(msgsRaw) : [];
        const lastRead = lastReadRaw ? parseInt(lastReadRaw, 10) : 0;
        total += msgs.filter(m => Number(m?.ts) > lastRead && m?.sender !== userName).length;
      }
      return total;
    } catch { return 0; }
  }
  async function markChatRead(groupId, userName){
    try { await AsyncStorage.setItem(`chatRead:${groupId}:${userName}`, String(Date.now())); } catch {}
  }
  async function computeUnreadByRoomMap(userName, postsList){
    try {
      const out = {};
      const groupPosts = postsList.filter(p => p.type === 'group' && p.groupData?.participants?.includes(userName));
      for (const gp of groupPosts) {
        const msgsRaw = await AsyncStorage.getItem(`messages:${gp.id}`);
        const lastReadRaw = await AsyncStorage.getItem(`chatRead:${gp.id}:${userName}`);
        const msgs = msgsRaw ? JSON.parse(msgsRaw) : [];
        const lastRead = lastReadRaw ? parseInt(lastReadRaw, 10) : 0;
        const n = msgs.filter(m => Number(m?.ts) > lastRead && m?.sender !== userName).length;
        out[gp.id] = n;
      }
      return out;
    } catch { return {}; }
  }

  // ---------- FEED: unisci post locali (foto/testo) + gruppi server ----------
  const reloadFeedFromServer = useCallback(async () => {
    try {
      // ⬇️ guard: se non c’è token, niente chiamata server (evita "Missing token")
      const authToken = await AsyncStorage.getItem('authToken');
      if (!authToken) {
        const savedPosts = await AsyncStorage.getItem('posts');
        const localPosts = savedPosts ? JSON.parse(savedPosts) : [];
        setPosts((localPosts || []).filter(p => p.type !== 'group'));
        return;
      }

      const groups = await apiFetchGroups();
      const savedPosts = await AsyncStorage.getItem('posts');
      const localPosts = savedPosts ? JSON.parse(savedPosts) : [];
      const onlyLocal = (localPosts || []).filter(p => p.type !== 'group');
      const serverGroupPosts = (groups || []).map(g => mapGroupToPost(g));
      const merged = [...onlyLocal, ...serverGroupPosts].sort((a, b) => {
        const ta = Date.parse(a.createdAt) || 0;
        const tb = Date.parse(b.createdAt) || 0;
        return tb - ta;
      });
      setPosts(merged);
    } catch (e) {
      console.warn('reloadFeedFromServer:', e.message);
    }
  }, []);

  // ---------- Initial load ----------
  useEffect(() => {
    const loadAll = async () => {
      const userCredentials = await AsyncStorage.getItem('userCredentials');
      const savedFilterCity = await AsyncStorage.getItem('filterCity');

      // === USER === (compat nuovo/vecchio)
      let uiUser = null;
      if (userCredentials) {
        try {
          const parsed = JSON.parse(userCredentials);
          if (parsed?.user?.username) {
            uiUser = {
              id: parsed.user.id,
              username: parsed.user.username,
              profilePhoto: parsed.user.profilePhoto
                ? { uri: parsed.user.profilePhoto }
                : require('../assets/profile-placeholder.png'),
              city: parsed.user.city || '',
            };
          } else if (parsed?.username) {
            uiUser = {
              id: parsed.id,
              username: parsed.username,
              profilePhoto: parsed.profilePhoto
                ? { uri: parsed.profilePhoto }
                : require('../assets/profile-placeholder.png'),
              city: parsed.city || '',
            };
          }
        } catch {}
      }
      if (uiUser) {
        setUser({ ...uiUser, isPremium: true });
      } else {
        // ⬇️ usa helper robusto
        goToLogin();
        return;
      }

      const [savedNotifications, savedRatings, savedRooms] = await Promise.all([
        AsyncStorage.getItem('notifications'),
        AsyncStorage.getItem('ratings'),
        AsyncStorage.getItem('openedGroupRooms'),
      ]);
      if (savedNotifications) setNotifications(JSON.parse(savedNotifications));
      if (savedRatings) setRatings(JSON.parse(savedRatings));
      if (savedRooms) setOpenedGroupRooms(JSON.parse(savedRooms));
      if (savedFilterCity !== null) setFilterCity(JSON.parse(savedFilterCity));

      await reloadFeedFromServer();
    };
    loadAll();
  }, [navigation, reloadFeedFromServer]);

  // ---------- Reload on focus ----------
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const reloadOnFocus = async () => {
        try {
          const [savedNotifications, savedRatings, savedRooms, savedFilterCity] = await Promise.all([
            AsyncStorage.getItem('notifications'),
            AsyncStorage.getItem('ratings'),
            AsyncStorage.getItem('openedGroupRooms'),
            AsyncStorage.getItem('filterCity'),
          ]);
          if (!cancelled) {
            if (savedNotifications) setNotifications(JSON.parse(savedNotifications));
            if (savedRatings) setRatings(JSON.parse(savedRatings));
            if (savedRooms) setOpenedGroupRooms(JSON.parse(savedRooms));
            if (savedFilterCity !== null) setFilterCity(JSON.parse(savedFilterCity));
            await reloadFeedFromServer();
          }
        } catch {}
      };
      reloadOnFocus();
      return () => { cancelled = true; };
    }, [reloadFeedFromServer])
  );

  // ---------- Persist changes ----------
  useEffect(() => { saveToStorage('posts', posts); }, [posts, saveToStorage]);
  useEffect(() => { saveToStorage('notifications', notifications); }, [notifications, saveToStorage]);
  useEffect(() => { saveToStorage('ratings', ratings); }, [ratings, saveToStorage]);
  useEffect(() => { saveToStorage('openedGroupRooms', openedGroupRooms); }, [openedGroupRooms, saveToStorage]);
  useEffect(() => { AsyncStorage.setItem('filterCity', JSON.stringify(filterCity)).catch(()=>{}); }, [filterCity]);

  // ---------- Unread counters ----------
  useEffect(() => {
    setUnreadCount(notifications.filter(n => !n.read).length);
  }, [notifications]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const c = await computeUnreadChatsCount(user.username, posts);
      const map = await computeUnreadByRoomMap(user.username, posts);
      if (!cancelled) {
        setUnreadChats(c);
        setUnreadByRoom(map);
      }
    };
    run();
    const t = setInterval(run, 15 * 1000);
    return () => { cancelled = true; clearInterval(t); };
  }, [posts, user.username]);

  // ---------- Camera/Galleria ----------
  const openCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') return alert('Permesso alla fotocamera negato!');
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 1 });
    if (!result.canceled && result.assets?.length > 0) {
      setPhotoUri(result.assets[0].uri);
      setIsCaptionVisible(true);
    }
  };

  const getImagesMediaTypes = () => {
    if (ImagePicker?.MediaTypeOptions?.Images) return ImagePicker.MediaTypeOptions.Images;
    return undefined;
  };

  const openGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== 'granted') {
        alert('Permesso alla galleria negato!');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        quality: 1,
        mediaTypes: getImagesMediaTypes(),
        selectionLimit: 1,
      });
      if (!result.canceled && result.assets?.length > 0) {
        setPhotoUri(result.assets[0].uri);
        setIsCaptionVisible(true);
      }
    } catch (e) {
      console.warn('openGallery error:', e);
      alert('Impossibile aprire la galleria. Riprova.');
    }
  };

  const selectGroupImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== 'granted') {
        alert('Permesso alla galleria negato!');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        quality: 1,
        mediaTypes: getImagesMediaTypes(),
        selectionLimit: 1,
      });
      if (!result.canceled && result.assets?.length > 0) {
        setGroupForm({ ...groupForm, coverPhoto: result.assets[0].uri });
      }
    } catch (e) {
      console.warn('selectGroupImage error:', e);
      alert('Impossibile aprire la galleria. Riprova.');
    }
  };

  // --- Scegli foto per il feedback post-evento ---
  const pickVotePhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== 'granted') {
        alert('Permesso alla galleria negato!');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        quality: 1,
        mediaTypes: getImagesMediaTypes(),
        selectionLimit: 1,
      });
      if (!result.canceled && result.assets?.length > 0) {
        setVotePhotoUri(result.assets[0].uri);
      }
    } catch (e) {
      console.warn(e);
    }
  };

  // --- Salva i voti + (facoltativo) pubblica una foto dell'evento ---
  const submitVotes = async () => {
    try {
      const compact = {};
      Object.entries(voteMap).forEach(([k,v]) => { if (v === 1 || v === -1) compact[k] = v; });

      const serverImageUrl = votePhotoUri ? await uploadIfNeeded(votePhotoUri) : null;
      await apiSubmitVotes(feedbackTargetPost.id, compact, serverImageUrl);

      if (votePhotoUri) {
        setPosts(prev => ([...prev, {
          id: makeId(),
          type: 'photo',
          text: `Foto evento: ${feedbackTargetPost?.groupData?.name}`,
          image: votePhotoUri,
          likes: 0,
          likedBy: [],
          comments: [],
          username: user.username,
          profilePhoto: user.profilePhoto,
          userId: user.id,
          createdAt: new Date().toISOString(),
        }]));
      }

      setShowFeedbackModal(false);
      const closedPostId = feedbackTargetPost?.id;
      setFeedbackTargetPost(null);

      if (closedPostId) {
        setNotifications(prev =>
          prev.map(n => (n.type === 'vote_request' && n.groupId === closedPostId)
            ? { ...n, read: true }
            : n
          )
        );
      }

      Alert.alert('Grazie!', 'Feedback inviato con successo.');
    } catch (e) {
      console.error(e);
      Alert.alert('Errore', 'Qualcosa è andato storto durante l’invio dei voti.');
    }
  };

  // ---------- Geocoding + preview ----------
  const [groupLocLoading, setGroupLocLoading] = useState(false);
  const handleGeocodePreview = async () => {
    if (!groupForm.address || !groupForm.city) {
      Alert.alert('Indirizzo incompleto', 'Inserisci città e indirizzo.');
      return;
    }
    setGroupLocLoading(true);
    const coords = await geocodeAddress(`${groupForm.address}, ${groupForm.city}`);
    setGroupLocLoading(false);
    if (!coords) {
      Alert.alert('Indirizzo non trovato', 'Controlla e riprova.');
      setGroupLoc(null);
      return;
    }
    setGroupLoc(coords);
  };

  // ---------- Limits ----------
  const groupsCreatedTodayByUser = useMemo(() => {
    const key = (new Date()).toISOString().slice(0,10);
    return posts.filter(p =>
      p.type === 'group' &&
      p.userId === user.id &&
      typeof p.createdAt === 'string' &&
      p.createdAt.slice(0,10) === key
    ).length;
  }, [posts, user.id]);

  const openPaywall = (reason) => Alert.alert('Premium', reason);

  // ---------- Publish handlers ----------
  const publishPhotoPost = () => {
    setPosts(prev => ([...prev, {
      id: makeId(),
      type: 'photo',
      text: caption || '',
      image: photoUri,
      likes: 0,
      likedBy: [],
      comments: [],
      username: user.username,
      profilePhoto: user.profilePhoto,
      userId: user.id,
      createdAt: new Date().toISOString(),
    }]));
    setPhotoUri(null);
    setCaption('');
    setIsCaptionVisible(false);
  };
  const cancelPost = () => { setPhotoUri(null); setCaption(''); setIsCaptionVisible(false); };

  const openTextPost = () => { setTextPostVisible(true); setTextPostContent(''); };
  const publishTextPost = () => {
    if (!textPostContent.trim()) return alert('Inserisci del testo.');
    setPosts(prev => ([...prev, {
      id: makeId(),
      type: 'text',
      text: textPostContent,
      likes: 0,
      likedBy: [],
      comments: [],
      username: user.username,
      profilePhoto: user.profilePhoto,
      userId: user.id,
      createdAt: new Date().toISOString(),
    }]));
    setTextPostVisible(false);
    setTextPostContent('');
  };
  const cancelTextPost = () => { setTextPostVisible(false); setTextPostContent(''); };

  const openGroupPost = () => {
    setGroupPostVisible(true);
    setGroupForm({ name: '', coverPhoto: null, category: '', date: '', city: '', address: '', time: '', description: '', budget: '', maxParticipants: '' });
    setGroupLoc(null);
  };
  const cancelGroupPost = () => setGroupPostVisible(false);

  const publishGroupPost = async () => {
    const { name, category, date, time, description, budget, maxParticipants, address, city } = groupForm;
    if (!name || !category || !date || !time || !description || !budget || !maxParticipants || !address || !city) {
      return alert('Completa tutti i campi (incluso città e indirizzo).');
    }
    const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
    const isValidTime = /^([01]\d|2[0-3]):([0-5]\d)$/.test(time);
    if (!isValidDate) return alert('Inserisci una data valida nel formato YYYY-MM-DD');
    if (!isValidTime) return alert('Inserisci un orario valido nel formato HH:mm');

    const parsedMax = parseInt(String(maxParticipants), 10);
    if (Number.isNaN(parsedMax) || parsedMax <= 0) return alert('Max partecipanti deve essere un numero positivo');

    const parsedBudget = Number(String(budget).replace(',', '.'));
    if (Number.isNaN(parsedBudget) || parsedBudget < 0) return alert('Budget non valido');

    const dateTime = new Date(`${date}T${time}:00`);
    const now = new Date();
    if (dateTime <= now) return alert("La data e l'orario devono essere futuri");

    let loc = groupLoc;
    if (!loc) {
      setGeoLoading(true);
      loc = await geocodeAddress(`${address}, ${city}`);
      setGeoLoading(false);
      if (!loc) {
        Alert.alert('Indirizzo non trovato', 'Fai anteprima mappa o controlla l’indirizzo.');
        return;
      }
    }

    try {
      const coverUrl = groupForm.coverPhoto ? await uploadIfNeeded(groupForm.coverPhoto) : null;

      await apiCreateGroup({
        name, category, date, time, city, address, description,
        budget: parsedBudget,
        maxParticipants: parsedMax,
        coverPhoto: coverUrl,
        location: { lat: loc.lat, lng: loc.lng },
      });
      setGroupPostVisible(false);
      await reloadFeedFromServer();
      Alert.alert('Ok', 'Gruppo creato.');
    } catch (e) {
      console.warn(e);
      Alert.alert('Errore', 'Creazione gruppo non riuscita.');
    }
  };

  const handleJoinGroup = async (postId) => {
    try {
      await apiJoinGroup(postId);
      await reloadFeedFromServer();
    } catch (e) {
      Alert.alert('Errore', 'Impossibile partecipare al gruppo.');
    }
  };
  const handleLeaveGroup = async (postId) => {
    try {
      await apiLeaveGroup(postId);
      await reloadFeedFromServer();
    } catch (e) {
      Alert.alert('Errore', 'Impossibile lasciare il gruppo.');
    }
  };

  const openGroupRoom = (post) => {
    const alreadyOpened = openedGroupRooms.includes(post.id);
    if (user.username === post.username && !alreadyOpened) {
      setNotifications(prev => [
        {
          type: 'info',
          message: `È stata aperta la stanza del gruppo "${post.groupData.name}"`,
          groupId: post.id,
          groupData: post.groupData,
          creator: post.username,
          participants: post.groupData.participants,
          id: makeId(),
          read: false,
          timestamp: new Date(),
        },
        ...prev
      ]);
      setOpenedGroupRooms(prev => [...prev, post.id]);
    }
    markChatRead(post.id, user.username).then(async () => {
      const c = await computeUnreadChatsCount(user.username, posts);
      const map = await computeUnreadByRoomMap(user.username, posts);
      setUnreadChats(c);
      setUnreadByRoom(map);
    });

    const latest = posts.find(p => p.id === post.id) || post;
    navigation.navigate('GroupRoomScreen', {
      groupId: latest.id,
      groupData: latest.groupData,
      creator: latest.username,
      participants: latest.groupData.participants,
    });
  };

  const startEditing = (post) => { setEditingPostId(post.id); setEditedText(post.text); };
  const saveEditedPost = () => {
    setPosts(prev => prev.map(p => p.id === editingPostId ? { ...p, text: editedText } : p));
    setEditingPostId(null); setEditedText('');
  };
  const deletePost = (postId) => {
    Alert.alert('Elimina post', 'Sei sicuro di voler eliminare questo post?', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Elimina', style: 'destructive', onPress: () => setPosts(prev => prev.filter(p => p.id !== postId)) },
    ]);
  };

  const startCommenting = (postId) => { setActiveCommentPostId(postId); setCommentText(''); };
  const submitComment = () => {
    if (!commentText.trim()) return;
    setPosts(prev => prev.map(post => post.id === activeCommentPostId
      ? { ...post, comments: [...post.comments, { id: makeId(), text: commentText.trim(), username: user.username }] }
      : post));
    setActiveCommentPostId(null);
    setCommentText('');
  };
  const cancelComment = () => { setActiveCommentPostId(null); setCommentText(''); };

  const handleLogout = async () => {
    try {
      await AsyncStorage.removeItem('userCredentials');
      await AsyncStorage.removeItem('authToken');
      // ⬇️ usa helper robusto
      goToLogin();
    } catch (err) {
      console.error('Errore durante il logout:', err);
    }
  };

  // ---------- Filters + sort ----------
  const filteredAndSortedPosts = useMemo(() => {
    const applyFilters = (post) => {
      if (filterCity && post.groupData?.city?.toLowerCase().indexOf(filterCity.toLowerCase()) === -1) return false;
      if (filterCategory && post.groupData?.category !== filterCategory) return false;
      if (filterDate && post.groupData?.date !== filterDate) return false;
      return true;
    };
    const filtered = posts.filter(applyFilters);
    const toTs = (p) => {
      if (p.createdAt) {
        const t = Date.parse(p.createdAt);
        if (!Number.isNaN(t)) return t;
      }
      return Number(p.id) || 0;
    };
    return [...filtered].sort((a, b) => toTs(b) - toTs(a));
  }, [posts, filterCity, filterCategory, filterDate]);

  const hasAnyPost = posts.length > 0;
  const isFilteredEmpty = hasAnyPost && filteredAndSortedPosts.length === 0;

  // ---------- Notifiche: polling dal server ogni 30s ----------
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const list = await apiFetchNotifications();
        if (!cancelled) {
          const sorted = [...list].sort((a,b)=> Date.parse(b.timestamp) - Date.parse(a.timestamp));
          setNotifications(sorted);
        }
      } catch {}
    };
    load();
    const t = setInterval(load, 30 * 1000);
    return () => { cancelled = true; clearInterval(t); };
  }, []);

  // ===================== RENDER =====================
  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Grupy</Text>

        {/* Notifiche */}
        <TouchableOpacity style={{ marginLeft: 15 }} onPress={() => setShowNotificationsMenu(true)}>
          <Ionicons name="notifications-outline" size={28} color="black" />
          {unreadCount > 0 && (
            <View style={styles.notificationBadge}>
              <Text style={styles.notificationBadgeText}>{unreadCount}</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Messaggi (badge non letti) */}
        <TouchableOpacity style={{ marginLeft: 15 }} onPress={() => setShowChatsMenu(true)}>
          <Ionicons name="chatbubble-outline" size={28} color="black" />
          {unreadChats > 0 && (
            <View style={styles.notificationBadge}>
              <Text style={styles.notificationBadgeText}>{unreadChats}</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={28} color="black" />
        </TouchableOpacity>
      </View>

      {/* Actions */}
      <View style={styles.actionsRow}>
        <TouchableOpacity style={styles.actionButton} onPress={() => navigation.navigate('Profile')}>
          <Ionicons name="person-circle-outline" size={24} />
          <Text>Profilo</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionButton} onPress={openGroupPost}>
          <Ionicons name="people-outline" size={24} />
          <Text>Gruppo</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionButton} onPress={openCamera}>
          <Ionicons name="camera-outline" size={24} />
          <Text>Fotocamera</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionButton} onPress={openGallery}>
          <Ionicons name="image-outline" size={24} />
          <Text>Galleria</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionButton} onPress={openTextPost}>
          <Ionicons name="create-outline" size={24} />
          <Text>Testo</Text>
        </TouchableOpacity>
      </View>

      {/* Filters */}
      <View style={styles.filterBar}>
        <View style={styles.filterInputWrap}>
          <TextInput
            placeholderTextColor="#666"
            style={styles.filterTextInner}
            placeholder="Filtra per città"
            value={filterCity}
            onChangeText={setFilterCity}
          />
          {!!filterCity && (
            <TouchableOpacity onPress={() => setFilterCity('')} accessibilityLabel="Pulisci filtro città" style={{ paddingLeft: 6 }}>
              <Ionicons name="trash-outline" size={20} color="#333" />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.filterPickerWrap}>
          <Picker selectedValue={filterCategory} onValueChange={setFilterCategory} style={styles.filterPicker}>
            <Picker.Item label="Tutte le categorie" value="" />
            <Picker.Item label="Eventi" value="Eventi" />
            <Picker.Item label="Sport" value="Sport" />
            <Picker.Item label="Cultura" value="Cultura" />
            <Picker.Item label="Arte" value="Arte" />
            <Picker.Item label="Viaggi" value="Viaggi" />
            <Picker.Item label="Musica" value="Musica" />
            <Picker.Item label="Altro" value="Altro" />
          </Picker>
        </View>

        <View style={styles.filterInputWrap}>
          <TextInput
            placeholderTextColor="#666"
            style={styles.filterTextInner}
            placeholder="Filtra per data (YYYY-MM-DD)"
            value={filterDate}
            onChangeText={setFilterDate}
          />
        </View>
      </View>

      {/* Feed */}
      {isFilteredEmpty ? (
        <View style={{ flex: 1, alignItems:'center', justifyContent:'center', padding: 24 }}>
          <Text style={{ textAlign:'center', marginBottom: 10 }}>
            Nessun post corrisponde ai filtri attuali.
          </Text>
          {!!filterCity && (
            <TouchableOpacity
              onPress={() => setFilterCity('')}
              style={{ flexDirection:'row', alignItems:'center', paddingHorizontal:14, paddingVertical:8, borderRadius:20, backgroundColor:'#eee' }}
            >
              <Ionicons name="trash-outline" size={18} style={{ marginRight:6 }} />
              <Text>Pulisci filtro città</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }}>
          {filteredAndSortedPosts.map(post => (
            <View key={post.id} style={styles.postContainer}>
              <View style={styles.postHeader}>
                <Image source={post.profilePhoto} style={styles.profilePhoto} />
                <Text style={styles.username}>{post.username}</Text>
              </View>

              {/* Content */}
              {post.type === 'photo' && (
                <>
                  <Image source={{ uri: post.image }} style={styles.postImage} />
                  {editingPostId === post.id ? (
                    <>
                      <TextInput style={styles.editInput} value={editedText} onChangeText={setEditedText} multiline />
                      <Button title="Salva" onPress={saveEditedPost} />
                    </>
                  ) : (
                    <Text style={styles.postText}>{post.text}</Text>
                  )}
                </>
              )}

              {post.type === 'text' && (
                editingPostId === post.id ? (
                  <>
                    <TextInput style={styles.editInput} value={editedText} onChangeText={setEditedText} multiline />
                    <Button title="Salva" onPress={saveEditedPost} />
                  </>
                ) : (
                  <Text style={styles.postText}>{post.text}</Text>
                )
              )}

              {post.type === 'group' && (
                <>
                  {post.groupData.coverPhoto && (
                    <Image source={{ uri: post.groupData.coverPhoto }} style={{ width: '100%', height: 180, borderRadius: 8, marginBottom: 10 }} />
                  )}
                  <Text style={[styles.postText, { fontWeight: 'bold' }]}>{post.groupData.name} ({post.groupData.category})</Text>
                  <Text>Data: {post.groupData.date} {post.groupData.time} {post.hasExpired ? '• Evento passato' : ''}</Text>
                  <Text>Luogo: {post.groupData.city} - {post.groupData.address}</Text>
                  {post.groupData.location && <RNMapPreview lat={post.groupData.location.lat} lng={post.groupData.location.lng} height={180} />}
                  <Text>Descrizione: {post.groupData.description}</Text>
                  <Text>Budget: {String(post.groupData.budget)}€</Text>
                  <Text>Partecipanti: {post.groupData.participants.length} / {post.groupData.maxParticipants}</Text>

                  {/* Group buttons */}
                  {post.groupData.participants.includes(user.username) ? (
                    <Button title="Lascia gruppo" onPress={() => handleLeaveGroup(post.id)} />
                  ) : (
                    post.groupData.participants.length < post.groupData.maxParticipants ? (
                      <Button title="Partecipa al gruppo" onPress={() => handleJoinGroup(post.id)} />
                    ) : (
                      <Text>Gruppo completo</Text>
                    )
                  )}

                  {(post.groupData.participants.includes(user.username) || user.username === post.username) && (
                    user.username === post.username ? (
                      <Button title={openedGroupRooms.includes(post.id) ? 'Entra' : 'Apri stanza'} onPress={() => openGroupRoom(post)} />
                    ) : (
                      openedGroupRooms.includes(post.id) ? (
                        <Button title="Entra" onPress={() => openGroupRoom(post)} />
                      ) : null
                    )
                  )}
                </>
              )}

              {/* Actions */}
              <View style={styles.postActionsRow}>
                <TouchableOpacity onPress={() => handleLike(post.id)} style={styles.actionIcon}>
                  <Ionicons name={post.likedBy?.includes(user.username) ? 'heart' : 'heart-outline'} size={24} />
                  <Text>{post.likes || 0}</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={() => startCommenting(post.id)} style={styles.actionIcon}>
                  <Ionicons name="chatbubble-ellipses-outline" size={24} />
                  <Text>{post.comments.length}</Text>
                </TouchableOpacity>

                {post.userId === user.id && (
                  <View style={{ flexDirection: 'row' }}>
                    {post.type !== 'group' && (
                      <TouchableOpacity onPress={() => startEditing(post)} style={styles.actionIcon}>
                        <Ionicons name="pencil-outline" size={24} />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity onPress={() => deletePost(post.id)} style={styles.actionIcon}>
                      <Ionicons name="trash-outline" size={24} color="red" />
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {/* Comments list */}
              {post.comments.map(comment => (
                <View key={comment.id} style={styles.commentContainer}>
                  <Text style={styles.commentUsername}>{comment.username}:</Text>
                  <Text>{comment.text}</Text>
                </View>
              ))}

              {/* New comment */}
              {activeCommentPostId === post.id && (
                <View style={styles.commentInputContainer}>
                  <TextInput style={styles.commentInput} placeholder="Scrivi un commento..." value={commentText} onChangeText={setCommentText} multiline />
                  <Button title="Invia" onPress={submitComment} />
                  <Button title="Annulla" onPress={cancelComment} />
                </View>
              )}
            </View>
          ))}
        </ScrollView>
      )}

      {/* Photo composer */}
      {isCaptionVisible && (
        <View style={styles.captionContainer}>
          <Image source={{ uri: photoUri }} style={styles.previewImage} />
          <TextInput style={styles.captionInput} placeholder="Scrivi una didascalia..." value={caption} onChangeText={setCaption} multiline />
          <Button title="Pubblica" onPress={publishPhotoPost} />
          <Button title="Annulla" onPress={cancelPost} />
        </View>
      )}

      {/* Text composer */}
      {textPostVisible && (
        <View style={styles.textPostContainer}>
          <TextInput style={styles.textPostInput} placeholder="Scrivi il tuo post..." value={textPostContent} onChangeText={setTextPostContent} multiline />
          <Button title="Pubblica" onPress={publishTextPost} />
          <Button title="Annulla" onPress={cancelTextPost} />
        </View>
      )}

      {/* Group form */}
      {groupPostVisible && (
        <>
          <ScrollView style={[styles.groupFormContainer, { marginBottom: 140 }]}>
            <Text style={styles.groupFormTitle}>Crea un gruppo</Text>
            <Button title="Carica immagine di copertina" onPress={selectGroupImage} />
            {groupForm.coverPhoto && (
              <Image source={{ uri: groupForm.coverPhoto }} style={{ width: '100%', height: 150, borderRadius: 8, marginVertical: 10 }} />
            )}

            <TextInput style={styles.input} placeholder="Nome gruppo" value={groupForm.name} onChangeText={(text) => setGroupForm({ ...groupForm, name: text })} />
            <Picker selectedValue={groupForm.category} onValueChange={(itemValue) => setGroupForm({ ...groupForm, category: itemValue })} style={styles.picker}>
              <Picker.Item label="Seleziona categoria" value="" />
              <Picker.Item label="Eventi" value="Eventi" />
              <Picker.Item label="Sport" value="Sport" />
              <Picker.Item label="Cultura" value="Cultura" />
              <Picker.Item label="Arte" value="Arte" />
              <Picker.Item label="Viaggi" value="Viaggi" />
              <Picker.Item label="Musica" value="Musica" />
              <Picker.Item label="Altro" value="Altro" />
            </Picker>

            <TextInput style={styles.input} placeholder="Data (YYYY-MM-DD)" value={groupForm.date} onChangeText={(text) => setGroupForm({ ...groupForm, date: text })} />
            <TextInput style={styles.input} placeholder="Orario (HH:mm)" value={groupForm.time} onChangeText={(text) => setGroupForm({ ...groupForm, time: text })} />
            <TextInput style={styles.input} placeholder="Città" value={groupForm.city} onChangeText={(text) => setGroupForm({ ...groupForm, city: text })} />
            <TextInput style={styles.input} placeholder="Indirizzo" value={groupForm.address} onChangeText={(text) => setGroupForm({ ...groupForm, address: text })} />
            <TextInput style={styles.input} placeholder="Descrizione" value={groupForm.description} onChangeText={(text) => setGroupForm({ ...groupForm, description: text })} multiline />
            <TextInput style={styles.input} placeholder="Budget (€)" keyboardType="numeric" value={String(groupForm.budget)} onChangeText={(text) => setGroupForm({ ...groupForm, budget: text })} />
            <TextInput
              style={styles.input}
              placeholder={`Max partecipanti ${user.isPremium ? '' : `(max ${MAX_PARTICIPANTS})`}`}
              keyboardType="numeric"
              value={String(groupForm.maxParticipants)}
              onChangeText={(text) => setGroupForm({ ...groupForm, maxParticipants: text })}
            />

            <View style={{ marginVertical: 6 }}>
              <Button title={geoLoading ? 'Cerco indirizzo…' : 'Anteprima mappa'} onPress={handleGeocodePreview} disabled={geoLoading} />
            </View>
            {groupLoc && <RNMapPreview lat={groupLoc.lat} lng={groupLoc.lng} height={220} />}

            {!user.isPremium && (
              <Text style={{ marginTop: 8, opacity: 0.7 }}>
                Limiti: {MAX_GROUPS_PER_DAY}/giorno, max {MAX_PARTICIPANTS} partecipanti.
              </Text>
            )}
          </ScrollView>
          <View style={styles.fixedButtonContainer}>
            <Button title="Pubblica" onPress={publishGroupPost} />
            <View style={{ marginTop: 10 }} />
            <Button title="Annulla" onPress={cancelGroupPost} />
          </View>
        </>
      )}

      {/* Notifications menu */}
      <Modal
        visible={showNotificationsMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setShowNotificationsMenu(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowNotificationsMenu(false)}>
          <Pressable style={[styles.notificationsMenu, { alignSelf: 'flex-end', marginTop: 60, marginRight: 10 }]} onPress={(e)=>e.stopPropagation()}>
            <View style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'center' }}>
              <Text style={{ fontWeight: 'bold', marginBottom: 10, fontSize: 16 }}>Notifiche</Text>
              <TouchableOpacity onPress={() => setShowNotificationsMenu(false)}>
                <Ionicons name="close" size={22} />
              </TouchableOpacity>
            </View>
            {notifications.length === 0 ? (
              <Text style={{ padding: 10 }}>Nessuna notifica</Text>
            ) : (
              <ScrollView style={{ maxHeight: 260 }}>
                {notifications.map(n => (
                  <TouchableOpacity key={n.id} style={{ padding: 8, borderBottomWidth: 1, borderColor: '#ccc' }}
                    onPress={async () => {
                      try { await apiMarkOneNotificationRead(n.id); } catch {}
                      if (n.type === 'vote_request') {
                        setFeedbackTargetPost({ id: n.groupId, groupData: n.groupData });
                        const others = (n.participants || []).filter(p => p !== user.username);
                        const init = {};
                        others.forEach(name => { init[name] = 0; });
                        setVoteMap(init);
                        setShowFeedbackModal(true);
                      } else if (n.groupId) {
                        const latest = posts.find(p => p.id === n.groupId);
                        if (latest) {
                          navigation.navigate('GroupRoomScreen', {
                            groupId: latest.id,
                            groupData: latest.groupData,
                            creator: latest.username,
                            participants: latest.groupData.participants,
                          });
                          markChatRead(latest.id, user.username).then(async () => {
                            const c = await computeUnreadChatsCount(user.username, posts);
                            const map = await computeUnreadByRoomMap(user.username, posts);
                            setUnreadChats(c);
                            setUnreadByRoom(map);
                          });
                        }
                      }
                      setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, read: true } : x));
                      setShowNotificationsMenu(false);
                    }}>
                    <Text style={{ fontWeight: n.read ? 'normal' : 'bold' }}>{n.message}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            <Button
              title="Segna tutte come lette"
              onPress={async () => {
                try { await apiMarkAllNotificationsRead(); } catch {}
                setNotifications(notifications.map(n => ({ ...n, read: true })));
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Chats menu */}
      <Modal
        visible={showChatsMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setShowChatsMenu(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowChatsMenu(false)}>
          <Pressable style={[styles.notificationsMenu, { alignSelf: 'flex-end', marginTop: 60, marginRight: 10 }]} onPress={(e)=>e.stopPropagation()}>
            <View style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'center' }}>
              <Text style={{ fontWeight: 'bold', marginBottom: 10, fontSize: 16 }}>Chat di gruppo</Text>
              <TouchableOpacity onPress={() => setShowChatsMenu(false)}>
                <Ionicons name="close" size={22} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 320 }}>
              {posts
                .filter(p => p.type === 'group' && p.groupData?.participants?.includes(user.username))
                .sort((a, b) => {
                  const ua = unreadByRoom[a.id] || 0;
                  const ub = unreadByRoom[b.id] || 0;
                  if (ub !== ua) return ub - ua;
                  const ta = Date.parse(a.createdAt) || Number(a.id) || 0;
                  const tb = Date.parse(b.createdAt) || Number(b.id) || 0;
                  return tb - ta;
                })
                .map(gp => (
                  <TouchableOpacity
                    key={gp.id}
                    style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: '#eee' }}
                    onPress={async () => {
                      await markChatRead(gp.id, user.username);
                      const c = await computeUnreadChatsCount(user.username, posts);
                      const map = await computeUnreadByRoomMap(user.username, posts);
                      setUnreadChats(c);
                      setUnreadByRoom(map);
                      setShowChatsMenu(false);
                      navigation.navigate('GroupRoomScreen', {
                        groupId: gp.id,
                        groupData: gp.groupData,
                        creator: gp.username,
                        participants: gp.groupData.participants,
                      });
                    }}
                  >
                    <View style={{ flexDirection:'row', alignItems:'center', justifyContent:'space-between' }}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontWeight: '600' }}>{gp.groupData?.name || 'Gruppo'}</Text>
                        <Text numberOfLines={1} style={{ color:'#555', marginTop: 2 }}>
                          {gp.groupData?.city} • {gp.groupData?.date} {gp.groupData?.time}
                        </Text>
                      </View>
                      {(unreadByRoom[gp.id] || 0) > 0 && (
                        <View style={[styles.notificationBadge, { position:'relative', right: 0, top: 0 }]}>
                          <Text style={styles.notificationBadgeText}>{unreadByRoom[gp.id]}</Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                ))
              }
              {posts.filter(p => p.type === 'group' && p.groupData?.participants?.includes(user.username)).length === 0 && (
                <Text style={{ padding: 10 }}>Nessuna chat disponibile.</Text>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Voting modal */}
      <Modal animationType="slide" transparent visible={showFeedbackModal} onRequestClose={() => setShowFeedbackModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Dai un feedback ai partecipanti</Text>
            <Text style={{ marginBottom: 8 }}>Gruppo: {feedbackTargetPost?.groupData?.name}</Text>

            <ScrollView style={{ maxHeight: 240 }}>
              {Object.keys(voteMap).length === 0 ? (
                <Text>Nessun altro partecipante da votare.</Text>
              ) : (
                Object.keys(voteMap).map(name => (
                  <View key={name} style={styles.voteRow}>
                    <Text style={{ flex: 1 }}>{name}</Text>
                    <TouchableOpacity onPress={() => setVoteMap(v => ({ ...v, [name]: -1 }))} style={styles.voteBtn}><Ionicons name="arrow-down" size={22} /></TouchableOpacity>
                    <TouchableOpacity onPress={() => setVoteMap(v => ({ ...v, [name]: 0 }))} style={styles.voteBtn}><Ionicons name="refresh" size={20} /></TouchableOpacity>
                    <TouchableOpacity onPress={() => setVoteMap(v => ({ ...v, [name]: 1 }))} style={styles.voteBtn}><Ionicons name="arrow-up" size={22} /></TouchableOpacity>
                  </View>
                ))
              )}
            </ScrollView>

            <View style={{ marginTop: 10 }}>
              <Button title={votePhotoUri ? 'Cambia foto evento' : 'Carica foto evento'} onPress={pickVotePhoto} />
              {votePhotoUri && <Image source={{ uri: votePhotoUri }} style={{ width: '100%', height: 140, marginTop: 8, borderRadius: 8 }} />}
            </View>

            <View style={{ marginTop: 12 }}>
              <Button title="Invia feedback" onPress={submitVotes} />
              <View style={{ height: 8 }} />
              <Button title="Annulla" onPress={() => setShowFeedbackModal(false)} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 30, backgroundColor: '#fff' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, marginTop: 30 },
  title: { fontSize: 22, fontWeight: 'bold' },

  notificationBadge: { position: 'absolute', right: -6, top: -6, backgroundColor: 'red', borderRadius: 10, width: 18, height: 18, justifyContent: 'center', alignItems: 'center' },
  notificationBadgeText: { color: 'white', fontSize: 10, fontWeight: 'bold' },

  actionsRow: { flexDirection: 'row', justifyContent: 'space-around', marginVertical: 10 },
  actionButton: { alignItems: 'center' },

  // FILTRI
  filterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    marginBottom: 8,
  },
  filterPickerWrap: {
    flexGrow: 1,
    minWidth: 150,
    borderColor: '#ccc',
    borderWidth: 1,
    borderRadius: 50,
    backgroundColor: '#fff',
    height: 40,
    justifyContent: 'center',
    paddingLeft: 6,
    paddingRight: 6,
  },
  filterPicker: { width: '100%', height: 38 },
  filterInputWrap: {
    flexGrow: 1,
    minWidth: 150,
    height: 40,
    borderColor: '#ccc',
    borderWidth: 1,
    borderRadius: 50,
    paddingHorizontal: 12,
    backgroundColor:'#fff',
    flexDirection:'row',
    alignItems:'center'
  },
  filterTextInner: { flex:1, height: 40, paddingVertical: 6 },

  postContainer: { marginBottom: 15, backgroundColor: '#eee', padding: 10, borderRadius: 10 },
  postHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  profilePhoto: { width: 40, height: 40, borderRadius: 20, marginRight: 10 },
  username: { fontWeight: 'bold' },
  postImage: { width: '100%', height: 200, borderRadius: 10, marginBottom: 5 },
  postText: { fontSize: 16, marginBottom: 5 },

  postActionsRow: { flexDirection: 'row', justifyContent: 'flex-start', marginTop: 10 },
  actionIcon: { flexDirection: 'row', alignItems: 'center', marginRight: 15 },

  commentContainer: { marginLeft: 10, marginTop: 5, backgroundColor: '#ddd', padding: 5, borderRadius: 5 },
  commentUsername: { fontWeight: 'bold' },
  commentInputContainer: { flexDirection: 'row', alignItems: 'center', marginTop: 5 },
  commentInput: { flex: 1, borderWidth: 1, borderColor: '#ccc', borderRadius: 5, padding: 5, marginRight: 5 },

  captionContainer: { position: 'absolute', top: 150, left: 10, right: 10, bottom: 10, backgroundColor: 'white', padding: 10, borderRadius: 10, elevation: 5 },
  previewImage: { width: '100%', height: 200, borderRadius: 10, marginBottom: 10 },
  captionInput: { borderWidth: 1, borderColor: '#ccc', borderRadius: 5, padding: 5, marginBottom: 10 },

  textPostContainer: { position: 'absolute', top: 200, left: 10, right: 10, bottom: 10, backgroundColor: 'white', padding: 10, borderRadius: 10, elevation: 5 },
  textPostInput: { borderWidth: 1, borderColor: '#ccc', borderRadius: 5, padding: 10, minHeight: 100, marginBottom: 10 },

  groupFormContainer: { position: 'absolute', top: 50, left: 10, right: 10, bottom: 10, backgroundColor: 'white', borderRadius: 10, padding: 10 },
  groupFormTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 10 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 5, padding: 8, marginBottom: 10, backgroundColor: '#fff' },
  picker: { height: 50, marginBottom: 10 },
  fixedButtonContainer: { position: 'absolute', bottom: 10, left: 10, right: 10, backgroundColor: '#fff', padding: 10, borderTopWidth: 1, borderColor: '#ddd', borderRadius: 8 },

  notificationsMenu: { width: 280, maxHeight: 320, backgroundColor: 'white', borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, zIndex: 1000, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4, elevation: 5 },

  editInput: { borderWidth: 1, borderColor: '#ccc', borderRadius: 6, padding: 6, backgroundColor: 'white', marginBottom: 6 },

  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modalCard: { width: '100%', backgroundColor: '#fff', borderRadius: 12, padding: 16 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
  voteRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: '#eee' },
  voteBtn: { paddingHorizontal: 10, paddingVertical: 6 },
});
