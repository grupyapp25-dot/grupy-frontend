// screens/LoginScreen.js
import React, { useState, useRef, useEffect, useContext } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Animated, Alert,
  KeyboardAvoidingView, ScrollView, Platform,
} from 'react-native';
import { AuthContext } from '../src/context/AuthContext';

export default function LoginScreen({ navigation }) {
  const { login } = useContext(AuthContext);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [secureTextEntry, setSecureTextEntry] = useState(true);
  const [loading, setLoading] = useState(false);

  const scaleAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(scaleAnim, { toValue: 1.12, duration: 900, useNativeDriver: true }),
        Animated.timing(scaleAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  const togglePasswordVisibility = () => setSecureTextEntry(v => !v);

  const onLoginPress = async () => {
    const uname = String(username || '').trim();
    const pwd = String(password || '');

    if (!uname || !pwd) {
      Alert.alert('Dati mancanti', 'Inserisci username e password.');
      return;
    }
    try {
      setLoading(true);
      await login(uname, pwd); // salva token+user nel contesto
      // Con token presente, App.js ti porterà automaticamente nello stack "privato" (Home)
    } catch (err) {
      Alert.alert('Errore', String(err?.message || 'Problema di rete o server non raggiungibile.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#fff' }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Animated.Image
          source={require('../assets/logo.png')}
          style={[styles.logo, { transform: [{ scale: scaleAnim }] }]}
        />

        <Text style={styles.title}>Login</Text>

        <TextInput
          style={styles.input}
          placeholder="Username"
          placeholderTextColor="#777"
          autoCapitalize="none"
          value={username}
          onChangeText={setUsername}
        />

        <View style={styles.passwordWrapper}>
          <TextInput
            style={styles.passwordInput}
            placeholder="Password"
            placeholderTextColor="#777"
            secureTextEntry={secureTextEntry}
            autoCapitalize="none"
            value={password}
            onChangeText={setPassword}
          />
          <TouchableOpacity onPress={togglePasswordVisibility} style={styles.eyeIcon} activeOpacity={0.7}>
            <Text style={{ fontSize: 18 }}>{secureTextEntry ? '👁️' : '🙈'}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={[styles.button, loading && { opacity: 0.6 }]} onPress={onLoginPress} disabled={loading}>
          <Text style={styles.buttonText}>{loading ? 'Accesso…' : 'Accedi'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.registerButton]}
          onPress={() => navigation.navigate('Register')}
        >
          <Text style={[styles.buttonText, styles.registerButtonText]}>Registrati</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, backgroundColor: '#fff', alignItems: 'center', minHeight: '100%', justifyContent: 'center' },
  logo: { width: 300, height: 300, resizeMode: 'contain', marginBottom: 12 },
  title: { fontSize: 28, fontWeight: 'bold', marginBottom: 22, color: '#000' },
  input: { width: '100%', height: 45, borderWidth: 1, borderColor: '#bbb', borderRadius: 8, paddingHorizontal: 12, fontSize: 16, marginBottom: 16, backgroundColor: '#f7f7f7', color: '#000' },
  passwordWrapper: { width: '100%', position: 'relative', marginBottom: 16, height: 45, justifyContent: 'center' },
  passwordInput: { height: '100%', borderWidth: 1, borderColor: '#bbb', borderRadius: 8, paddingHorizontal: 12, paddingRight: 40, fontSize: 16, backgroundColor: '#f7f7f7', color: '#000' },
  eyeIcon: { position: 'absolute', right: 12, height: 25, justifyContent: 'center', alignItems: 'center', top: 0, bottom: 0 },
  button: { width: '100%', backgroundColor: '#0a84ff', paddingVertical: 14, borderRadius: 8, marginTop: 8 },
  buttonText: { color: '#fff', fontSize: 17, textAlign: 'center', fontWeight: 'bold' },
  registerButton: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#0a84ff' },
  registerButtonText: { color: '#0a84ff' },
});
