// screens/PrivacyPolicyScreen.js
import React from 'react';
import { ScrollView, Text, StyleSheet } from 'react-native';

export default function PrivacyPolicyScreen() {
  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.title}>Privacy Policy & GDPR</Text>

      <Text style={styles.text}>
        Ultimo aggiornamento: 28 agosto 2025{"\n"}
      </Text>

      <Text style={styles.text}>
        La presente Privacy Policy descrive le modalità di raccolta, utilizzo e protezione dei dati personali degli utenti che si registrano e utilizzano l’app ("l’Applicazione").{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>1. Titolare del trattamento</Text>
      <Text style={styles.text}>
        Il titolare del trattamento è [Grupy], con sede in [Via dello Sporgente, Ascea], email: [grupyapp25@gmail.com].{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>2. Dati raccolti</Text>
      <Text style={styles.text}>Durante l’utilizzo dell’Applicazione, possiamo raccogliere:</Text>
      <Text style={styles.bullet}>• Dati identificativi: nome, cognome, username</Text>
      <Text style={styles.bullet}>• Contatti: email</Text>
      <Text style={styles.bullet}>• Informazioni anagrafiche: età, città</Text>
      <Text style={styles.bullet}>• Preferenze: interessi selezionati, descrizione personale</Text>
      <Text style={styles.bullet}>• Foto del profilo (opzionale){"\n"}</Text>

      <Text style={styles.sectionTitle}>3. Finalità del trattamento</Text>
      <Text style={styles.bullet}>• Consentire la registrazione e l’accesso all’app</Text>
      <Text style={styles.bullet}>• Permettere la creazione e partecipazione a gruppi, eventi, cene, viaggi</Text>
      <Text style={styles.bullet}>• Migliorare l’esperienza utente tramite suggerimenti personalizzati</Text>
      <Text style={styles.bullet}>• Comunicare aggiornamenti, avvisi e notifiche (previo consenso){"\n"}</Text>

      <Text style={styles.sectionTitle}>4. Base giuridica</Text>
      <Text style={styles.text}>
        Il trattamento si basa sul consenso espresso dell’utente, necessario per l’uso dell’Applicazione.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>5. Conservazione dei dati</Text>
      <Text style={styles.text}>
        I dati vengono conservati per il tempo necessario a fornire il servizio, e cancellati su richiesta dell’utente o dopo 24 mesi di inattività.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>6. Condivisione dei dati</Text>
      <Text style={styles.text}>
        I dati non vengono venduti né ceduti a terzi. Potremmo condividere informazioni in forma anonima per scopi statistici o analitici.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>7. Diritti dell’utente</Text>
      <Text style={styles.text}>In base al GDPR (UE 2016/679), l’utente ha diritto di:</Text>
      <Text style={styles.bullet}>• Accedere ai propri dati</Text>
      <Text style={styles.bullet}>• Richiederne la modifica o cancellazione</Text>
      <Text style={styles.bullet}>• Revocare il consenso</Text>
      <Text style={styles.bullet}>• Richiedere la portabilità dei dati</Text>
      <Text style={styles.bullet}>• Presentare reclamo al Garante per la protezione dei dati personali{"\n"}</Text>
      <Text style={styles.text}>
        Per esercitare i tuoi diritti, contattaci all’indirizzo: [EMAIL].{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>8. Sicurezza</Text>
      <Text style={styles.text}>
        Adottiamo misure tecniche e organizzative adeguate a garantire la protezione dei tuoi dati.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>9. Modifiche alla policy</Text>
      <Text style={styles.text}>
        Ci riserviamo il diritto di aggiornare questa Privacy Policy. Gli utenti verranno informati in app o via email.{"\n"}
      </Text>

      <Text style={styles.title}>Termini di Servizio</Text>

      <Text style={styles.text}>Ultimo aggiornamento: 28 agosto 2025{"\n"}</Text>

      <Text style={styles.sectionTitle}>1. Accettazione dei termini</Text>
      <Text style={styles.text}>
        Registrandoti e utilizzando l'app, accetti integralmente i presenti Termini di Servizio.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>2. Oggetto del servizio</Text>
      <Text style={styles.text}>
        L’applicazione consente agli utenti di creare o partecipare a gruppi per attività sociali (cene, eventi, viaggi ecc.). Il servizio è gratuito salvo diversa indicazione.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>3. Idoneità</Text>
      <Text style={styles.text}>
        L’uso dell’app è riservato a utenti maggiorenni (18+). L’utente è responsabile della veridicità delle informazioni fornite.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>4. Condotta dell’utente</Text>
      <Text style={styles.bullet}>• Non creare account falsi o impersonare altri</Text>
      <Text style={styles.bullet}>• Non pubblicare contenuti offensivi, discriminatori o illegali</Text>
      <Text style={styles.bullet}>• Rispettare gli altri partecipanti e le finalità dei gruppi{"\n"}</Text>

      <Text style={styles.sectionTitle}>5. Contenuti generati dagli utenti</Text>
      <Text style={styles.text}>
        Se carichi immagini o testi: dichiari di avere i diritti su tali contenuti e concedi all’app una licenza limitata per mostrarli nel contesto d’uso.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>6. Limitazioni di responsabilità</Text>
      <Text style={styles.text}>
        L’app non è responsabile per comportamenti o eventi organizzati dagli utenti. Ogni partecipazione avviene sotto la propria responsabilità.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>7. Sospensione o cancellazione dell’account</Text>
      <Text style={styles.text}>
        Ci riserviamo il diritto di sospendere o cancellare account che violino questi Termini.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>8. Modifiche ai Termini</Text>
      <Text style={styles.text}>
        Ci riserviamo il diritto di aggiornare questi Termini. Sarai avvisato in app o via email in caso di modifiche sostanziali.{"\n"}
      </Text>

      <Text style={styles.sectionTitle}>9. Contatti</Text>
      <Text style={styles.text}>
        Per domande o supporto: [EMAIL]{"\n"}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, backgroundColor: 'white' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 15 },
  sectionTitle: { fontSize: 18, fontWeight: '600', marginTop: 10, marginBottom: 6 },
  text: { fontSize: 16, lineHeight: 24 },
  bullet: { fontSize: 16, lineHeight: 24, marginLeft: 12 },
});
