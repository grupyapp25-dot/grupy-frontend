// screens/ConfirmEmailScreen.js
import React from 'react';
import { View, Text, StyleSheet, Button, Linking } from 'react-native';

export default function ConfirmEmailScreen({ route, navigation }) {
  const email = route?.params?.email || '';

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Conferma la tua email</Text>
      {!!email && <Text style={styles.subtitle}>{email}</Text>}
      <Text style={styles.text}>
        Ti abbiamo inviato (o invieremo) un link di conferma. Controlla la tua casella
        di posta e segui le istruzioni.
      </Text>

      <View style={{ height: 12 }} />
      <Button title="Apri app email" onPress={() => Linking.openURL(`mailto:${email}`)} />

      <View style={{ height: 12 }} />
      <Button title="Vai al Login" onPress={() => navigation.navigate('Login')} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, backgroundColor: '#fff', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' },
  subtitle: { fontSize: 16, marginBottom: 12, textAlign: 'center', color: '#555' },
  text: { fontSize: 16, lineHeight: 22, textAlign: 'center', color: '#333' },
});
